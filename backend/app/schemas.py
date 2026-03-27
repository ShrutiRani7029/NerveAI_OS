from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models import AgentRole, StepStatus, WorkflowStatus, WorkflowType


class WorkflowStepOut(BaseModel):
    id: uuid.UUID
    key: str
    title: str
    status: StepStatus
    order: int
    assigned_agent: AgentRole | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class WorkflowOut(BaseModel):
    id: uuid.UUID
    type: WorkflowType
    status: WorkflowStatus
    title: str
    owner_email: str | None = None
    sla_seconds: int
    started_at: datetime
    updated_at: datetime
    context: dict[str, Any] = Field(default_factory=dict)
    steps: list[WorkflowStepOut] = Field(default_factory=list)


class WorkflowCreateIn(BaseModel):
    type: WorkflowType
    title: str
    owner_email: str | None = None
    context: dict[str, Any] = Field(default_factory=dict)


class AgentLogOut(BaseModel):
    id: uuid.UUID
    workflow_id: uuid.UUID
    role: AgentRole
    level: Literal["debug", "info", "warn", "error"]
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class DecisionPassportOut(BaseModel):
    id: uuid.UUID
    workflow_id: uuid.UUID
    decision_key: str
    summary: str
    reasoning: str
    confidence: int = Field(ge=0, le=100)
    human_required: bool
    inputs: dict[str, Any] = Field(default_factory=dict)
    outputs: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class MeetingParseIn(BaseModel):
    transcript: str = Field(min_length=1)


class MeetingParseOut(BaseModel):
    decisions: list[dict[str, Any]] = Field(default_factory=list)
    tasks: list[dict[str, Any]] = Field(default_factory=list)
    owners: list[str] = Field(default_factory=list)


class ObservabilityLogOut(BaseModel):
    workflowId: str
    stepName: str | None = None
    agentName: str | None = None
    actionPerformed: str
    decisionTaken: str | None = None
    reason: str | None = None
    confidenceScore: int | None = None
    assignedUser: str | None = None
    timestamp: datetime
    status: str
    errorMessage: str | None = None
    rootCause: str | None = None
    recoveryActionTaken: str | None = None

