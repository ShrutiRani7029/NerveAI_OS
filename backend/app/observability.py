from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

logger = logging.getLogger("nerveai.observability")
logger.setLevel(logging.INFO)


def configure_observability() -> None:
    """No-op: ELK stack removed. Logs go to stdout only."""
    pass


def emit_event(
    event_type: str,
    *,
    workflow_id: str,
    step_name: str | None,
    agent_name: str | None,
    action: str,
    decision: str | None = None,
    reason: str | None = None,
    confidence_score: int | None = None,
    assigned_user: str | None = None,
    status: str = "success",
    error_message: str | None = None,
    root_cause: str | None = None,
    recovery_action: str | None = None,
    extra: dict[str, Any] | None = None,
) -> None:
    payload: dict[str, Any] = {
        "eventType": event_type,
        "workflowId": workflow_id,
        "stepName": step_name,
        "agentName": agent_name,
        "actionPerformed": action,
        "decisionTaken": decision,
        "reason": reason,
        "confidenceScore": confidence_score,
        "assignedUser": assigned_user,
        "status": status,
        "errorMessage": error_message,
        "rootCause": root_cause,
        "recoveryActionTaken": recovery_action,
        "@timestamp": datetime.now(timezone.utc).isoformat(),
        "source": "nerveai-backend",
        **(extra or {}),
    }
    logger.info(payload)
