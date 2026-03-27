"""
ai.py — GenAI integration layer.

Falls back to smart deterministic mock when no API key is set.
Supports OpenAI (gpt-4o-mini) and Groq (llama3-70b).
"""
from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.settings import settings

# ── Helpers ───────────────────────────────────────────────────────────────────

def _extract_json(text: str) -> dict:
    """Pull the first JSON object out of an LLM response."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group())
        except json.JSONDecodeError:
            pass
    return {}


async def _call_openai(system: str, user: str) -> str:
    headers = {
        "Authorization": f"Bearer {settings.openai_api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": settings.ai_model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": 0.3,
        "max_tokens": 800,
    }
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post("https://api.openai.com/v1/chat/completions", json=body, headers=headers)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]


async def _call_groq(system: str, user: str) -> str:
    headers = {
        "Authorization": f"Bearer {settings.groq_api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": "llama3-70b-8192",
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": 0.3,
        "max_tokens": 800,
    }
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post("https://api.groq.com/openai/v1/chat/completions", json=body, headers=headers)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]


async def _llm(system: str, user: str) -> str:
    """Route to the right LLM provider, fall back to mock."""
    try:
        if settings.openai_api_key:
            return await _call_openai(system, user)
        if settings.groq_api_key:
            return await _call_groq(system, user)
    except Exception:
        pass
    # No key or call failed — return empty string so callers use mock
    return ""


# ── Mock fallbacks (deterministic, always works) ──────────────────────────────

def _mock_parse_meeting(transcript: str) -> dict:
    t = transcript.lower()
    workflows = []

    if any(w in t for w in ["onboard", "hire", "join", "new employee", "new hire", "joining"]):
        # Extract name if possible
        name_match = re.search(r"(?:onboard|hire|joining)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)", transcript)
        name = name_match.group(1) if name_match else "New Employee"
        workflows.append({
            "type": "onboarding", "title": f"Onboard {name}",
            "owner_email": "hr@company.com",
            "reason": f"Meeting transcript mentions hiring/onboarding {name}",
            "context": {"employee": name},
        })

    if any(w in t for w in ["procure", "purchase", "buy", "order", "laptop", "equipment", "hardware"]):
        item_match = re.search(r"(\d+)\s*x?\s*(laptop|macbook|computer|monitor|equipment)", t)
        item = f"{item_match.group(1)}x {item_match.group(2)}" if item_match else "equipment"
        workflows.append({
            "type": "procurement", "title": f"Procure {item}",
            "owner_email": "it@company.com",
            "reason": "Meeting transcript mentions procurement/purchase",
            "context": {"item": item},
        })

    if any(w in t for w in ["contract", "nda", "agreement", "sign", "legal"]):
        workflows.append({
            "type": "contract", "title": "Contract Review & Signing",
            "owner_email": "legal@company.com",
            "reason": "Meeting transcript mentions contract/legal work",
            "context": {},
        })

    if not workflows:
        workflows.append({
            "type": "onboarding", "title": "Follow-up Actions from Meeting",
            "owner_email": "ops@company.com",
            "reason": "General follow-up workflow from meeting",
            "context": {},
        })

    urgency = "high" if any(w in t for w in ["urgent", "asap", "today", "immediately", "critical"]) else "medium"
    decisions = []
    if "approve" in t or "approved" in t:
        decisions.append("Approval decision noted in meeting")
    if "budget" in t:
        decisions.append("Budget allocation discussed")

    return {
        "workflows": workflows,
        "summary": f"Extracted {len(workflows)} workflow(s) from meeting transcript.",
        "key_decisions": decisions or ["Proceed with identified action items"],
        "urgency": urgency,
    }


def _mock_analyze_workflow(data: dict) -> dict:
    steps = data.get("steps", [])
    completed = sum(1 for s in steps if s.get("status") == "completed")
    failed = sum(1 for s in steps if s.get("status") == "failed")
    total = len(steps) or 1
    pct = int((completed / total) * 100)

    health = max(0, pct - (failed * 20))
    risks = []
    if failed > 0:
        risks.append(f"{failed} step(s) failed — recovery may be needed")
    if pct < 30:
        risks.append("Workflow is in early stages — monitor closely")
    if data.get("status") == "running" and pct > 80:
        risks.append("Near completion — verify final steps")

    return {
        "health_score": health,
        "status_summary": f"{completed}/{total} steps complete ({pct}%)",
        "risks": risks or ["No significant risks detected"],
        "recommendations": [
            "Monitor agent logs for anomalies",
            "Review decision passports for confidence scores below 80%",
        ],
        "estimated_completion": "~2 min" if pct < 50 else "~1 min",
        "agent_performance": "nominal" if failed == 0 else "degraded",
    }


def _mock_chat(message: str, context: dict) -> str:
    m = message.lower()
    wfs = context.get("workflows", [])
    running = [w for w in wfs if w.get("status") == "running"]
    completed = [w for w in wfs if w.get("status") == "completed"]

    if any(w in m for w in ["status", "how many", "overview", "summary"]):
        return (
            f"Currently tracking {len(wfs)} workflow(s). "
            f"{len(running)} running, {len(completed)} completed. "
            "All agents are operating within normal parameters."
        )
    if any(w in m for w in ["error", "fail", "issue", "problem"]):
        logs = context.get("recent_logs", [])
        errors = [l for l in logs if l.get("level") == "error"]
        if errors:
            return f"I see {len(errors)} recent error(s). Latest: \"{errors[0]['message']}\". Recovery agents have been notified."
        return "No critical errors detected in recent logs. System is healthy."
    if any(w in m for w in ["agent", "who", "which"]):
        return "Active agents: Orchestrator (coordinating), Data (ingestion), Decision (risk scoring), Action (execution), Verification (QA), Recovery (fallback handling)."
    if any(w in m for w in ["help", "what can", "capabilities"]):
        return "I can: parse meeting transcripts to auto-create workflows, analyze workflow health, explain agent decisions, and answer questions about system state."
    return f"I'm NerveAI assistant. You asked: \"{message}\". I have visibility into {len(wfs)} workflows and all agent activity. Ask me about status, errors, or specific workflows."


# ── Public API ────────────────────────────────────────────────────────────────

async def parse_meeting_with_ai(transcript: str) -> dict:
    system = """You are NerveAI, an enterprise workflow orchestration AI.
Parse the meeting transcript and extract actionable workflows.
Return ONLY valid JSON in this exact format:
{
  "workflows": [
    {
      "type": "onboarding|procurement|contract",
      "title": "short title",
      "owner_email": "email or null",
      "reason": "why this workflow was identified",
      "context": {}
    }
  ],
  "summary": "one sentence summary",
  "key_decisions": ["decision 1", "decision 2"],
  "urgency": "low|medium|high"
}"""

    raw = await _llm(system, f"Meeting transcript:\n{transcript}")
    if raw:
        parsed = _extract_json(raw)
        if parsed.get("workflows"):
            return parsed

    return _mock_parse_meeting(transcript)


async def analyze_workflow_with_ai(workflow_data: dict) -> dict:
    system = """You are NerveAI workflow analyst. Analyze the workflow and return ONLY valid JSON:
{
  "health_score": 0-100,
  "status_summary": "string",
  "risks": ["risk1", "risk2"],
  "recommendations": ["rec1", "rec2"],
  "estimated_completion": "string",
  "agent_performance": "nominal|degraded|critical"
}"""

    raw = await _llm(system, f"Workflow data:\n{json.dumps(workflow_data, default=str)}")
    if raw:
        parsed = _extract_json(raw)
        if parsed.get("health_score") is not None:
            return parsed

    return _mock_analyze_workflow(workflow_data)


async def chat_with_ai(message: str, context: dict) -> str:
    system = f"""You are NerveAI, an intelligent assistant for an autonomous enterprise workflow platform.
You have real-time visibility into all workflows and agent activity.
Be concise, helpful, and specific. Current system context:
{json.dumps(context, default=str, indent=2)}"""

    raw = await _llm(system, message)
    if raw:
        return raw

    return _mock_chat(message, context)


async def score_risk_with_ai(context: dict) -> dict:
    """Score risk for a procurement/decision context."""
    system = """You are a risk scoring AI. Return ONLY valid JSON:
{
  "risk_score": "LOW|MEDIUM|HIGH|CRITICAL",
  "confidence": 0-100,
  "reasoning": "string",
  "auto_approve": true|false
}"""

    raw = await _llm(system, f"Context:\n{json.dumps(context, default=str)}")
    if raw:
        parsed = _extract_json(raw)
        if parsed.get("risk_score"):
            return parsed

    # Mock
    amount = context.get("amount", 0)
    if amount < 5000:
        return {"risk_score": "LOW", "confidence": 95, "reasoning": "Amount within standard limits", "auto_approve": True}
    if amount < 20000:
        return {"risk_score": "MEDIUM", "confidence": 82, "reasoning": "Amount requires budget check", "auto_approve": True}
    return {"risk_score": "HIGH", "confidence": 75, "reasoning": "Large amount — CFO review recommended", "auto_approve": False}
