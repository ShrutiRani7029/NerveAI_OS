"""
demo.py — Automated demo runner for hackathon presentation.

POST /api/demo/reset  → wipe all data
POST /api/demo/run    → seed rich data + simulate agent execution with realistic delays
GET  /api/demo/status → current simulation state
"""
from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models import (
    AgentLog, AgentRole, DecisionPassport, StepStatus,
    Workflow, WorkflowStep, WorkflowStatus, WorkflowType,
)
from app.observability import emit_event
from app.schemas import AgentLogOut, DecisionPassportOut
from app.socket import socket_server

router = APIRouter(prefix="/api/demo", tags=["demo"])

_sim_running = False
_sim_progress: dict[str, Any] = {"phase": "idle", "message": ""}


def _steps_for(wf_type: WorkflowType) -> list[tuple[str, str, AgentRole]]:
    if wf_type == WorkflowType.onboarding:
        return [
            ("hire_record", "Create hire record in HRMS", AgentRole.data),
            ("email",       "Provision corporate email",  AgentRole.action),
            ("laptop",      "Request laptop from vendor", AgentRole.action),
            ("access",      "Grant SSO & app access",     AgentRole.action),
            ("verify",      "Verify all assets delivered", AgentRole.verification),
        ]
    if wf_type == WorkflowType.procurement:
        return [
            ("request", "Capture purchase request",       AgentRole.data),
            ("approve", "Risk scoring & approval",        AgentRole.decision),
            ("vendor",  "Select vendor (fallback-ready)", AgentRole.action),
            ("pay",     "Execute payment",                AgentRole.action),
            ("verify",  "Reconcile & verify",             AgentRole.verification),
        ]
    return [
        ("draft",   "Draft contract clauses",    AgentRole.action),
        ("review",  "Review risks & compliance", AgentRole.decision),
        ("sign",    "Route for e-signature",     AgentRole.action),
        ("archive", "Archive + set renewals",    AgentRole.action),
        ("verify",  "Final verification checks", AgentRole.verification),
    ]


async def _emit_log(db: AsyncSession, wf_id: uuid.UUID, role: AgentRole, message: str,
                    level: str = "info", payload: dict | None = None) -> None:
    rec = AgentLog(workflow_id=wf_id, role=role, level=level, message=message, payload=payload or {})
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    emit_event("agent_log", workflow_id=str(wf_id), step_name=(payload or {}).get("stepName"),
               agent_name=role.value, action=message, status="failure" if level == "error" else "success",
               extra={"timestamp": datetime.now(timezone.utc).isoformat()})
    await socket_server.emit_workflow(
        str(wf_id), "agent:log",
        AgentLogOut.model_validate(rec, from_attributes=True).model_dump(mode="json"),
    )


async def _emit_passport(db: AsyncSession, wf_id: uuid.UUID, key: str, summary: str,
                         reasoning: str, confidence: int, human_required: bool,
                         inputs: dict, outputs: dict) -> None:
    p = DecisionPassport(workflow_id=wf_id, decision_key=key, summary=summary,
                         reasoning=reasoning, confidence=confidence,
                         human_required=human_required, inputs=inputs, outputs=outputs)
    db.add(p)
    await db.commit()
    await db.refresh(p)
    await socket_server.emit_workflow(
        str(wf_id), "audit:passport",
        DecisionPassportOut.model_validate(p, from_attributes=True).model_dump(mode="json"),
    )


async def _set_step_status(db: AsyncSession, step: WorkflowStep, status: StepStatus) -> None:
    step.status = status
    db.add(step)
    await db.commit()


async def _simulate_onboarding(db: AsyncSession, wf: Workflow, steps: list[WorkflowStep]) -> None:
    wf_id = wf.id
    sorted_steps = sorted(steps, key=lambda s: s.order)

    await _emit_log(db, wf_id, AgentRole.orchestrator,
                    "Orchestrator initialised — dispatching onboarding pipeline",
                    payload={"stepName": "bootstrap"})
    await asyncio.sleep(1.2)

    # Step 0 — data agent creates hire record
    s = sorted_steps[0]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.data, "Pulling employee data from intake form",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.0)
    await _emit_log(db, wf_id, AgentRole.data, "Hire record created in HRMS (ID: EMP-2847)",
                    payload={"stepName": s.key, "employeeId": "EMP-2847"})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.6)

    # Step 1 — provision email
    s = sorted_steps[1]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Calling Google Workspace API to provision email",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.4)
    await _emit_log(db, wf_id, AgentRole.action, "Email provisioned: priya.sharma@company.com",
                    payload={"stepName": s.key, "email": "priya.sharma@company.com"})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.5)

    # Step 2 — laptop request with vendor failure + recovery
    s = sorted_steps[2]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Contacting VendorA for laptop procurement",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.0)
    await _emit_log(db, wf_id, AgentRole.action, "VendorA API returned HTTP 503 — retrying (1/3)",
                    level="error", payload={"stepName": s.key, "rootCause": "VendorA upstream timeout"})
    await asyncio.sleep(0.8)
    await _emit_log(db, wf_id, AgentRole.recovery,
                    "Recovery agent activated — switching to AltVendorB after 3 failures",
                    level="warn",
                    payload={"stepName": s.key, "decisionTaken": "Vendor fallback",
                             "confidenceScore": 91, "recoveryActionTaken": "Switched to AltVendorB"})
    await _emit_passport(db, wf_id, "recovery.vendor_switch",
                         "Switched to AltVendorB after VendorA failures",
                         "VendorA returned HTTP 503 three consecutive times. SLA risk detected. "
                         "Fallback policy selects AltVendorB with 91% confidence based on historical reliability.",
                         91, False,
                         {"vendor_primary": "VendorA", "retries": 3, "error": "HTTP 503"},
                         {"vendor_selected": "AltVendorB", "eta_days": 2})
    await asyncio.sleep(1.0)
    await _emit_log(db, wf_id, AgentRole.action, "Laptop order confirmed via AltVendorB (Order #LT-9921)",
                    payload={"stepName": s.key})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.5)

    # Step 3 — SSO access
    s = sorted_steps[3]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Granting Slack, Jira, GitHub, Notion access via SSO",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.2)
    await _emit_passport(db, wf_id, "access.permissions",
                         "Access permissions granted for new hire",
                         "Role-based access control applied. Standard engineering onboarding template used. "
                         "No elevated privileges required — confidence 95%.",
                         95, False,
                         {"role": "engineer", "apps": ["Slack", "Jira", "GitHub", "Notion"]},
                         {"access_granted": True, "groups_added": 4})
    await _emit_log(db, wf_id, AgentRole.action, "SSO provisioning complete — 4 apps activated",
                    payload={"stepName": s.key})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.5)

    # Step 4 — verification
    s = sorted_steps[4]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.verification, "Running verification checklist across all steps",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.5)
    await _emit_log(db, wf_id, AgentRole.verification,
                    "All checks passed ✓ — onboarding complete for Priya Sharma",
                    payload={"stepName": s.key, "checksRun": 7, "checksPassed": 7})
    await _set_step_status(db, s, StepStatus.completed)

    # Mark workflow complete
    wf.status = WorkflowStatus.completed
    db.add(wf)
    await db.commit()
    await _emit_log(db, wf_id, AgentRole.orchestrator,
                    "Workflow completed successfully — all 5 steps verified",
                    payload={"duration_seconds": 12})


async def _simulate_procurement(db: AsyncSession, wf: Workflow, steps: list[WorkflowStep]) -> None:
    wf_id = wf.id
    sorted_steps = sorted(steps, key=lambda s: s.order)

    await _emit_log(db, wf_id, AgentRole.orchestrator,
                    "Procurement pipeline started — 5 agents dispatched",
                    payload={"stepName": "bootstrap"})
    await asyncio.sleep(1.0)

    # Step 0 — capture request
    s = sorted_steps[0]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.data, "Parsing purchase request: 5x MacBook Pro M3",
                    payload={"stepName": s.key, "items": 5, "estimated_cost": "$12,500"})
    await asyncio.sleep(1.0)
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.4)

    # Step 1 — risk scoring
    s = sorted_steps[1]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.decision, "Risk agent scoring purchase — checking budget limits",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.3)
    await _emit_passport(db, wf_id, "procurement.approval",
                         "Purchase approved — within Q4 budget envelope",
                         "Amount $12,500 is within the $15,000 quarterly hardware budget. "
                         "Risk score: LOW. No CFO escalation required. Auto-approved with 89% confidence.",
                         89, False,
                         {"amount": 12500, "budget_remaining": 15000, "risk_score": "LOW"},
                         {"approved": True, "escalation_required": False})
    await _emit_log(db, wf_id, AgentRole.decision, "Approved — risk LOW, within budget envelope",
                    payload={"stepName": s.key, "confidenceScore": 89})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.5)

    # Step 2 — vendor selection
    s = sorted_steps[2]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Querying 3 vendors for best price + delivery SLA",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.5)
    await _emit_log(db, wf_id, AgentRole.action, "Selected: Apple Direct — best price $12,200, 3-day delivery",
                    payload={"stepName": s.key, "vendor": "Apple Direct", "price": 12200})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.4)

    # Step 3 — payment
    s = sorted_steps[3]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Initiating payment via corporate card (masked: ****4821)",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.2)
    await _emit_log(db, wf_id, AgentRole.action, "Payment confirmed — TXN#PAY-20240327-8821",
                    payload={"stepName": s.key, "txn": "PAY-20240327-8821"})
    await _set_step_status(db, s, StepStatus.completed)
    await asyncio.sleep(0.4)

    # Step 4 — reconcile
    s = sorted_steps[4]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.verification, "Reconciling payment against PO and invoice",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.0)
    await _emit_log(db, wf_id, AgentRole.verification, "Reconciliation complete — all amounts match ✓",
                    payload={"stepName": s.key})
    await _set_step_status(db, s, StepStatus.completed)

    wf.status = WorkflowStatus.completed
    db.add(wf)
    await db.commit()
    await _emit_log(db, wf_id, AgentRole.orchestrator,
                    "Procurement workflow completed — 5 MacBook Pro M3 ordered",
                    payload={"total_paid": 12200})


async def _simulate_contract(db: AsyncSession, wf: Workflow, steps: list[WorkflowStep]) -> None:
    wf_id = wf.id
    sorted_steps = sorted(steps, key=lambda s: s.order)

    await _emit_log(db, wf_id, AgentRole.orchestrator, "Contract pipeline initiated",
                    payload={"stepName": "bootstrap"})
    await asyncio.sleep(0.8)

    s = sorted_steps[0]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.action, "Drafting NDA using standard template v3.2",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.2)
    await _set_step_status(db, s, StepStatus.completed)

    s = sorted_steps[1]
    await _set_step_status(db, s, StepStatus.running)
    await _emit_log(db, wf_id, AgentRole.decision, "Reviewing clauses for compliance risks",
                    payload={"stepName": s.key})
    await asyncio.sleep(1.5)
    await _emit_passport(db, wf_id, "contract.review",
                         "Contract approved with minor clause amendment",
                         "Clause 7.3 (liability cap) amended from $50K to $100K per legal policy. "
                         "All other clauses compliant. Human review not required — confidence 87%.",
                         87, False,
                         {"clauses_reviewed": 12, "amendments": 1},
                         {"approved": True, "amended_clause": "7.3"})
    await _emit_log(db, wf_id, AgentRole.decision, "Review complete — 1 amendment applied to clause 7.3",
                    payload={"stepName": s.key})
    await _set_step_status(db, s, StepStatus.completed)

    for i in [2, 3, 4]:
        s = sorted_steps[i]
        await asyncio.sleep(0.8)
        await _set_step_status(db, s, StepStatus.running)
        await _emit_log(db, wf_id, AgentRole.action, f"Executing step: {s.title}",
                        payload={"stepName": s.key})
        await asyncio.sleep(1.0)
        await _set_step_status(db, s, StepStatus.completed)

    wf.status = WorkflowStatus.completed
    db.add(wf)
    await db.commit()
    await _emit_log(db, wf_id, AgentRole.orchestrator, "Contract workflow completed and archived")


@router.post("/reset")
async def demo_reset(db: AsyncSession = Depends(get_db)) -> dict:
    global _sim_running, _sim_progress
    _sim_running = False
    _sim_progress = {"phase": "idle", "message": "Reset complete"}
    await db.execute(delete(AgentLog))
    await db.execute(delete(DecisionPassport))
    await db.execute(delete(WorkflowStep))
    await db.execute(delete(Workflow))
    await db.commit()
    return {"ok": True, "message": "All demo data cleared"}


@router.post("/run")
async def demo_run(db: AsyncSession = Depends(get_db)) -> dict:
    global _sim_running, _sim_progress
    if _sim_running:
        return {"ok": False, "message": "Simulation already running"}

    # Check if already has data
    existing = (await db.execute(select(Workflow.id))).first()
    if existing:
        return {"ok": False, "message": "Data exists — reset first"}

    # Create 3 workflows
    wf1 = Workflow(type=WorkflowType.onboarding,  title="Onboard Priya Sharma (Engineering)",
                   owner_email="hr@company.com",   context={"employee": "Priya Sharma", "role": "Senior Engineer"})
    wf2 = Workflow(type=WorkflowType.procurement,  title="Procure 5x MacBook Pro M3",
                   owner_email="it@company.com",   context={"items": 5, "model": "MacBook Pro M3"})
    wf3 = Workflow(type=WorkflowType.contract,     title="NDA — TechPartner Inc.",
                   owner_email="legal@company.com", context={"partner": "TechPartner Inc."})
    db.add_all([wf1, wf2, wf3])
    await db.commit()
    for wf in [wf1, wf2, wf3]:
        await db.refresh(wf)

    # Create steps for all
    all_steps: dict[str, list[WorkflowStep]] = {}
    for wf in [wf1, wf2, wf3]:
        step_defs = _steps_for(wf.type)
        wf_steps = []
        for idx, (key, title, agent) in enumerate(step_defs):
            st = WorkflowStep(workflow_id=wf.id, key=key, title=title, order=idx, assigned_agent=agent)
            db.add(st)
            wf_steps.append(st)
        await db.commit()
        for st in wf_steps:
            await db.refresh(st)
        all_steps[str(wf.id)] = wf_steps

    _sim_running = True
    _sim_progress = {"phase": "running", "message": "Simulation started"}

    async def run_all() -> None:
        global _sim_running, _sim_progress
        try:
            # Run all 3 concurrently with slight offsets
            await asyncio.gather(
                _simulate_onboarding(db, wf1, all_steps[str(wf1.id)]),
                _simulate_procurement(db, wf2, all_steps[str(wf2.id)]),
                _simulate_contract(db, wf3, all_steps[str(wf3.id)]),
            )
            _sim_progress = {"phase": "complete", "message": "All 3 workflows completed"}
        except Exception as e:
            _sim_progress = {"phase": "error", "message": str(e)}
        finally:
            _sim_running = False

    asyncio.create_task(run_all())
    return {
        "ok": True,
        "message": "Simulation started — 3 workflows running concurrently",
        "workflows": [str(wf1.id), str(wf2.id), str(wf3.id)],
    }


@router.get("/status")
async def demo_status() -> dict:
    return {"running": _sim_running, **_sim_progress}
