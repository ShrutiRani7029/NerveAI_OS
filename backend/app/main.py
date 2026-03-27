from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import engine, get_db
from app.models import AgentLog, AgentRole, Base, DecisionPassport, StepStatus, Workflow, WorkflowStep, WorkflowType
from app.observability import configure_observability, emit_event
from app.settings import settings
from app.schemas import (
    AgentLogOut,
    DecisionPassportOut,
    MeetingParseIn,
    MeetingParseOut,
    ObservabilityLogOut,
    WorkflowCreateIn,
    WorkflowOut,
)
from app.socket import socket_server
from app.demo import router as demo_router
from app.ai import parse_meeting_with_ai, analyze_workflow_with_ai, chat_with_ai, score_risk_with_ai


app = FastAPI(title="NerveAI OS Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def _startup() -> None:
    configure_observability()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

app.include_router(demo_router)


@app.get("/health")
async def health() -> dict:
    return {"ok": True}


def _workflow_steps_for_type(wf_type: WorkflowType) -> list[tuple[str, str, AgentRole]]:
    if wf_type == WorkflowType.onboarding:
        return [
            ("hire_record", "Create hire record", AgentRole.data),
            ("email", "Provision email account", AgentRole.action),
            ("laptop", "Request laptop from vendor", AgentRole.action),
            ("access", "Grant tool access (SSO/apps)", AgentRole.action),
            ("verify", "Verify access + assets", AgentRole.verification),
        ]
    if wf_type == WorkflowType.procurement:
        return [
            ("request", "Capture purchase request", AgentRole.data),
            ("approve", "Approval & risk scoring", AgentRole.decision),
            ("vendor", "Select vendor (fallback-ready)", AgentRole.action),
            ("pay", "Execute payment", AgentRole.action),
            ("verify", "Reconcile & verify", AgentRole.verification),
        ]
    return [
        ("draft", "Draft contract", AgentRole.action),
        ("review", "Review clauses & risks", AgentRole.decision),
        ("sign", "Route for signature", AgentRole.action),
        ("archive", "Archive + set renewals", AgentRole.action),
        ("verify", "Verification checks", AgentRole.verification),
    ]


async def _log(db: AsyncSession, wf_id: uuid.UUID, role: AgentRole, message: str, level: str = "info", payload: dict | None = None) -> AgentLog:
    rec = AgentLog(workflow_id=wf_id, role=role, level=level, message=message, payload=payload or {})
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    emit_event(
        "agent_log",
        workflow_id=str(wf_id),
        step_name=(payload or {}).get("stepName"),
        agent_name=role.value,
        action=message,
        decision=(payload or {}).get("decisionTaken"),
        reason=(payload or {}).get("reason"),
        confidence_score=(payload or {}).get("confidenceScore"),
        assigned_user=(payload or {}).get("assignedUser"),
        status="failure" if level == "error" else "success",
        error_message=message if level == "error" else None,
        root_cause=(payload or {}).get("rootCause"),
        recovery_action=(payload or {}).get("recoveryActionTaken"),
        extra={"timestamp": datetime.now(timezone.utc).isoformat()},
    )
    await socket_server.emit_workflow(str(wf_id), "agent:log", AgentLogOut.model_validate(rec, from_attributes=True).model_dump(mode="json"))
    return rec


async def _passport(
    db: AsyncSession,
    wf_id: uuid.UUID,
    decision_key: str,
    summary: str,
    reasoning: str,
    confidence: int,
    human_required: bool,
    inputs: dict,
    outputs: dict,
) -> DecisionPassport:
    p = DecisionPassport(
        workflow_id=wf_id,
        decision_key=decision_key,
        summary=summary,
        reasoning=reasoning,
        confidence=confidence,
        human_required=human_required,
        inputs=inputs,
        outputs=outputs,
    )
    db.add(p)
    await db.commit()
    await db.refresh(p)
    emit_event(
        "decision_passport",
        workflow_id=str(wf_id),
        step_name=decision_key,
        agent_name="decision",
        action=summary,
        decision=summary,
        reason=reasoning,
        confidence_score=confidence,
        status="success",
        extra={"timestamp": datetime.now(timezone.utc).isoformat(), "humanRequired": human_required},
    )
    await socket_server.emit_workflow(
        str(wf_id),
        "audit:passport",
        DecisionPassportOut.model_validate(p, from_attributes=True).model_dump(mode="json"),
    )
    return p


@app.post("/api/workflows", response_model=WorkflowOut)
async def create_workflow(payload: WorkflowCreateIn, db: AsyncSession = Depends(get_db)) -> WorkflowOut:
    wf = Workflow(type=payload.type, title=payload.title, owner_email=payload.owner_email, context=payload.context)
    db.add(wf)
    await db.commit()
    await db.refresh(wf)

    steps = _workflow_steps_for_type(payload.type)
    for idx, (key, title, agent) in enumerate(steps):
        db.add(WorkflowStep(workflow_id=wf.id, key=key, title=title, order=idx, assigned_agent=agent))
    await db.commit()

    await _log(db, wf.id, AgentRole.orchestrator, f"Workflow created: {wf.type} ({wf.title})")
    await _passport(
        db,
        wf.id,
        decision_key="orchestrator.bootstrap",
        summary="Initialized workflow plan",
        reasoning="Selected a standard template with dynamic recovery hooks and SLA timers.",
        confidence=92,
        human_required=False,
        inputs={"workflow_type": wf.type, "context_keys": list((wf.context or {}).keys())},
        outputs={"steps": [s[0] for s in steps]},
    )

    q = await db.execute(select(Workflow).where(Workflow.id == wf.id))
    wf_full = q.scalar_one()
    await db.refresh(wf_full, attribute_names=["steps"])
    return WorkflowOut.model_validate(wf_full, from_attributes=True)


@app.get("/api/workflows", response_model=list[WorkflowOut])
async def list_workflows(db: AsyncSession = Depends(get_db)) -> list[WorkflowOut]:
    q = await db.execute(select(Workflow).order_by(Workflow.updated_at.desc()))
    items = q.scalars().all()
    for wf in items:
        await db.refresh(wf, attribute_names=["steps"])
    return [WorkflowOut.model_validate(w, from_attributes=True) for w in items]


@app.get("/api/workflows/{workflow_id}", response_model=WorkflowOut)
async def get_workflow(workflow_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> WorkflowOut:
    q = await db.execute(select(Workflow).where(Workflow.id == workflow_id))
    wf = q.scalar_one_or_none()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    await db.refresh(wf, attribute_names=["steps"])
    return WorkflowOut.model_validate(wf, from_attributes=True)


@app.get("/api/workflows/{workflow_id}/logs", response_model=list[AgentLogOut])
async def get_logs(workflow_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> list[AgentLogOut]:
    q = await db.execute(select(AgentLog).where(AgentLog.workflow_id == workflow_id).order_by(AgentLog.created_at.asc()))
    return [AgentLogOut.model_validate(x, from_attributes=True) for x in q.scalars().all()]


@app.get("/api/workflows/{workflow_id}/passports", response_model=list[DecisionPassportOut])
async def get_passports(workflow_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> list[DecisionPassportOut]:
    q = await db.execute(
        select(DecisionPassport).where(DecisionPassport.workflow_id == workflow_id).order_by(DecisionPassport.created_at.desc())
    )
    return [DecisionPassportOut.model_validate(x, from_attributes=True) for x in q.scalars().all()]


@app.get("/api/observability/logs", response_model=list[ObservabilityLogOut])
async def get_observability_logs(
    workflow_id: str | None = None,
    agent: str | None = None,
    status: str | None = None,
    limit: int = 200,
    db: AsyncSession = Depends(get_db),
) -> list[ObservabilityLogOut]:
    query = select(AgentLog).order_by(AgentLog.created_at.desc()).limit(max(10, min(limit, 500)))
    if workflow_id:
        query = query.where(AgentLog.workflow_id == uuid.UUID(workflow_id))
    if agent:
        query = query.where(AgentLog.role == AgentRole(agent))
    if status == "failure":
        query = query.where(AgentLog.level == "error")
    if status == "success":
        query = query.where(AgentLog.level != "error")

    rows = (await db.execute(query)).scalars().all()
    output: list[ObservabilityLogOut] = []
    for row in rows:
        p = row.payload or {}
        output.append(
            ObservabilityLogOut(
                workflowId=str(row.workflow_id),
                stepName=p.get("stepName"),
                agentName=row.role.value,
                actionPerformed=row.message,
                decisionTaken=p.get("decisionTaken"),
                reason=p.get("reason"),
                confidenceScore=p.get("confidenceScore"),
                assignedUser=p.get("assignedUser"),
                timestamp=row.created_at,
                status="failure" if row.level == "error" else "success",
                errorMessage=row.message if row.level == "error" else None,
                rootCause=p.get("rootCause"),
                recoveryActionTaken=p.get("recoveryActionTaken"),
            )
        )
    return output


@app.post("/api/meetings/parse", response_model=MeetingParseOut)
async def parse_meeting(payload: MeetingParseIn) -> MeetingParseOut:
    """Legacy endpoint — kept for compatibility."""
    result = await parse_meeting_with_ai(payload.transcript)
    tasks = [{"title": w["title"], "workflow_type": w["type"], "owner": w.get("owner_email"), "deadline": "today"} for w in result.get("workflows", [])]
    decisions = [{"decision": d, "confidence": 0.9} for d in result.get("key_decisions", [])]
    owners = list({w.get("owner_email") for w in result.get("workflows", []) if w.get("owner_email")})
    return MeetingParseOut(tasks=tasks, decisions=decisions, owners=sorted(owners))


# ── Pydantic models for AI endpoints ─────────────────────────────────────────

from pydantic import BaseModel as _BM  # noqa: E402

class SmartIntakeIn(_BM):
    transcript: str

class SmartIntakeOut(_BM):
    workflows: list[dict]
    summary: str
    key_decisions: list[str]
    urgency: str
    created_workflow_ids: list[str] = []

class ChatIn(_BM):
    message: str

class ChatOut(_BM):
    reply: str
    model_used: str

class WorkflowAnalysisOut(_BM):
    health_score: int
    status_summary: str
    risks: list[str]
    recommendations: list[str]
    estimated_completion: str
    agent_performance: str


# ── AI Endpoints ──────────────────────────────────────────────────────────────

@app.post("/api/ai/smart-intake", response_model=SmartIntakeOut)
async def smart_intake(payload: SmartIntakeIn, db: AsyncSession = Depends(get_db)) -> SmartIntakeOut:
    """Parse a meeting transcript with AI and auto-create workflows."""
    result = await parse_meeting_with_ai(payload.transcript)
    created_ids: list[str] = []

    for wf_data in result.get("workflows", []):
        try:
            wf_type = WorkflowType(wf_data["type"])
        except (ValueError, KeyError):
            continue

        wf = Workflow(
            type=wf_type,
            title=wf_data.get("title", f"Auto: {wf_type}"),
            owner_email=wf_data.get("owner_email"),
            context={**wf_data.get("context", {}), "ai_created": True, "reason": wf_data.get("reason", "")},
        )
        db.add(wf)
        await db.commit()
        await db.refresh(wf)

        steps = _workflow_steps_for_type(wf_type)
        for idx, (key, title, agent) in enumerate(steps):
            db.add(WorkflowStep(workflow_id=wf.id, key=key, title=title, order=idx, assigned_agent=agent))
        await db.commit()

        await _log(db, wf.id, AgentRole.orchestrator,
                   f"AI-created workflow: {wf.title} (urgency: {result.get('urgency', 'medium')})")
        await _passport(db, wf.id, "orchestrator.bootstrap",
                        "AI-initialized workflow plan",
                        f"Workflow extracted from meeting transcript by NerveAI. Reason: {wf_data.get('reason', 'N/A')}",
                        88, False,
                        {"source": "smart_intake", "urgency": result.get("urgency")},
                        {"steps": [s[0] for s in steps]})
        created_ids.append(str(wf.id))

    return SmartIntakeOut(
        workflows=result.get("workflows", []),
        summary=result.get("summary", ""),
        key_decisions=result.get("key_decisions", []),
        urgency=result.get("urgency", "medium"),
        created_workflow_ids=created_ids,
    )


@app.post("/api/ai/chat", response_model=ChatOut)
async def ai_chat(payload: ChatIn, db: AsyncSession = Depends(get_db)) -> ChatOut:
    """Chat with the AI assistant about current system state."""
    wf_rows = (await db.execute(select(Workflow).order_by(Workflow.updated_at.desc()).limit(10))).scalars().all()
    for wf in wf_rows:
        await db.refresh(wf, attribute_names=["steps"])
    log_rows = (await db.execute(
        select(AgentLog).order_by(AgentLog.created_at.desc()).limit(20)
    )).scalars().all()

    context = {
        "workflows": [
            {"id": str(w.id), "title": w.title, "type": w.type, "status": w.status,
             "steps": [{"title": st.title, "status": st.status} for st in w.steps]}
            for w in wf_rows
        ],
        "recent_logs": [{"agent": l.role, "message": l.message, "level": l.level} for l in log_rows[:10]],
        "total_workflows": len(wf_rows),
    }

    reply = await chat_with_ai(payload.message, context)
    model = settings.ai_model if settings.openai_api_key else "mock (set OPENAI_API_KEY for real AI)"
    return ChatOut(reply=reply, model_used=model)


@app.get("/api/ai/analyze/{workflow_id}", response_model=WorkflowAnalysisOut)
async def analyze_workflow(workflow_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> WorkflowAnalysisOut:
    """AI analysis of a specific workflow."""
    q = await db.execute(select(Workflow).where(Workflow.id == workflow_id))
    wf = q.scalar_one_or_none()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    await db.refresh(wf, attribute_names=["steps"])
    log_rows = (await db.execute(
        select(AgentLog).where(AgentLog.workflow_id == workflow_id).order_by(AgentLog.created_at.desc()).limit(10)
    )).scalars().all()

    data = {
        "id": str(wf.id), "title": wf.title, "type": wf.type, "status": wf.status,
        "started_at": wf.started_at,
        "steps": [{"key": s.key, "title": s.title, "status": s.status, "agent": s.assigned_agent} for s in wf.steps],
        "recent_logs": [{"agent": l.role, "message": l.message, "level": l.level} for l in log_rows],
    }

    result = await analyze_workflow_with_ai(data)
    return WorkflowAnalysisOut(**result)


@app.post("/api/seed")
async def seed(db: AsyncSession = Depends(get_db)) -> dict:
    # idempotent-ish: if any workflows exist, do nothing
    existing = await db.execute(select(Workflow.id))
    if existing.first():
        return {"ok": True, "seeded": False}

    wf1 = Workflow(type=WorkflowType.onboarding, title="Onboard Rani L", owner_email="hr@company.com", context={"employee": "Rani L"})
    wf2 = Workflow(type=WorkflowType.procurement, title="Procure laptops (x3)", owner_email="it@company.com", context={"amount": 7800, "currency": "USD"})
    db.add_all([wf1, wf2])
    await db.commit()
    await db.refresh(wf1)
    await db.refresh(wf2)

    for wf in [wf1, wf2]:
        for idx, (key, title, agent) in enumerate(_workflow_steps_for_type(wf.type)):
            status = StepStatus.running if idx == 0 else StepStatus.pending
            db.add(WorkflowStep(workflow_id=wf.id, key=key, title=title, order=idx, assigned_agent=agent, status=status))
        await db.commit()
        await _log(db, wf.id, AgentRole.orchestrator, f"Seeded workflow {wf.title}")

    # Simulate a recovery scenario on procurement
    await _log(
        db,
        wf2.id,
        AgentRole.action,
        "Vendor API request failed (HTTP 500)",
        level="error",
        payload={
            "vendor": "VendorA",
            "stepName": "vendor",
            "rootCause": "VendorA unstable upstream",
            "recoveryActionTaken": "Switch to AltVendorB",
        },
    )
    await _log(
        db,
        wf2.id,
        AgentRole.recovery,
        "RCA: VendorA API unstable. Retrying 3x then switching vendor.",
        level="warn",
        payload={
            "stepName": "vendor",
            "reason": "Primary vendor unhealthy",
            "decisionTaken": "Fallback policy activated",
            "confidenceScore": 88,
            "recoveryActionTaken": "Switched to AltVendorB",
        },
    )
    await _passport(
        db,
        wf2.id,
        decision_key="recovery.vendor_switch",
        summary="Switched vendor after repeated 500s",
        reasoning="VendorA returned HTTP 500 three times. Fallback policy selects AltVendorB for continuity and SLA protection.",
        confidence=88,
        human_required=False,
        inputs={"vendor_primary": "VendorA", "retries": 3, "error": "HTTP 500"},
        outputs={"vendor_selected": "AltVendorB", "action": "switch_vendor"},
    )

    return {"ok": True, "seeded": True, "workflows": [str(wf1.id), str(wf2.id)], "ts": datetime.now(timezone.utc).isoformat()}


# Mount Socket.IO ASGI app under /socket.io
app.mount("/socket.io", socket_server.app)

