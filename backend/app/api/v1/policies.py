"""
aura.api.v1.policies
====================
Configurable Permission Policy Management API (PS3 Mandatory Component).
Exposes baseline YAML rules (read-only) and DB-backed custom rules (CRUD).
"""

import os
import yaml
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.auth import require_permission
from app.core.database import get_db
from app.models import Operator, Policy

router = APIRouter()

_YAML_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "policy",
    "rules.yaml",
)

_VALID_DECISIONS = {"allow", "require_human_approval", "block"}
_VALID_RISK_LEVELS = {"low", "medium", "high"}


class PolicyCreateRequest(BaseModel):
    rule_name: str = Field(..., min_length=2, max_length=120)
    agent_id: Optional[str] = None
    action_pattern: str = Field(..., min_length=1, max_length=160)
    decision: str = Field(..., description="allow | require_human_approval | block")
    risk_level: str = Field(default="medium", description="low | medium | high")
    enabled: bool = True
    notes: Optional[str] = ""


class PolicyUpdateRequest(BaseModel):
    rule_name: Optional[str] = None
    agent_id: Optional[str] = None
    action_pattern: Optional[str] = None
    decision: Optional[str] = None
    risk_level: Optional[str] = None
    enabled: Optional[bool] = None
    notes: Optional[str] = None


def _load_yaml_baseline() -> dict:
    try:
        with open(_YAML_PATH, "r", encoding="utf-8") as f:
            return yaml.safe_load(f) or {}
    except Exception:
        return {}


@router.get("/")
def list_policies(
    db: Session = Depends(get_db),
    _: Operator = Depends(require_permission("audit:read")),
):
    rows = db.query(Policy).order_by(Policy.rule_name.asc()).all()
    custom_rules = [
        {
            "id": r.id,
            "agent_id": r.agent_id,
            "rule_name": r.rule_name,
            "rules_json": r.rules_json or {},
            "source": "custom",
        }
        for r in rows
    ]
    return {
        "custom_rules": custom_rules,
        "yaml_baseline": _load_yaml_baseline(),
    }


@router.post("/", status_code=201)
def create_policy(
    body: PolicyCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("agents:manage")),
):
    decision = body.decision.strip().lower()
    risk = body.risk_level.strip().lower()
    if decision not in _VALID_DECISIONS:
        raise HTTPException(status_code=422, detail=f"Invalid decision '{decision}'.")
    if risk not in _VALID_RISK_LEVELS:
        raise HTTPException(status_code=422, detail=f"Invalid risk_level '{risk}'.")

    rules_json = {
        "action_pattern": body.action_pattern.strip(),
        "decision": decision,
        "risk_level": risk,
        "enabled": body.enabled,
        "notes": (body.notes or "").strip(),
    }
    policy = Policy(
        agent_id=(body.agent_id.strip() or None) if body.agent_id else None,
        rule_name=body.rule_name.strip(),
        rules_json=rules_json,
    )
    db.add(policy)
    db.flush()
    append_security_event(
        event_type="policy_created",
        severity="medium",
        source="policy_api",
        description=f"Policy '{policy.rule_name}' created by '{operator.username}' ({decision}).",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"policy_id": policy.id, "agent_id": policy.agent_id, **rules_json},
    )
    db.commit()
    db.refresh(policy)
    return {
        "id": policy.id,
        "agent_id": policy.agent_id,
        "rule_name": policy.rule_name,
        "rules_json": policy.rules_json,
        "source": "custom",
    }


@router.patch("/{policy_id}")
def update_policy(
    policy_id: str,
    body: PolicyUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("agents:manage")),
):
    policy = db.query(Policy).filter(Policy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found.")

    current = dict(policy.rules_json or {})
    if body.rule_name is not None:
        policy.rule_name = body.rule_name.strip()
    if body.agent_id is not None:
        policy.agent_id = body.agent_id.strip() or None
    if body.action_pattern is not None:
        current["action_pattern"] = body.action_pattern.strip()
    if body.decision is not None:
        d = body.decision.strip().lower()
        if d not in _VALID_DECISIONS:
            raise HTTPException(status_code=422, detail=f"Invalid decision '{d}'.")
        current["decision"] = d
    if body.risk_level is not None:
        r = body.risk_level.strip().lower()
        if r not in _VALID_RISK_LEVELS:
            raise HTTPException(status_code=422, detail=f"Invalid risk_level '{r}'.")
        current["risk_level"] = r
    if body.enabled is not None:
        current["enabled"] = body.enabled
    if body.notes is not None:
        current["notes"] = body.notes.strip()

    policy.rules_json = current
    append_security_event(
        event_type="policy_updated",
        severity="medium",
        source="policy_api",
        description=f"Policy '{policy.rule_name}' updated by '{operator.username}'.",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"policy_id": policy.id, **current},
    )
    db.commit()
    db.refresh(policy)
    return {
        "id": policy.id,
        "agent_id": policy.agent_id,
        "rule_name": policy.rule_name,
        "rules_json": policy.rules_json,
        "source": "custom",
    }


@router.delete("/{policy_id}")
def delete_policy(
    policy_id: str,
    request: Request,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("agents:manage")),
):
    policy = db.query(Policy).filter(Policy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found.")
    name = policy.rule_name
    db.delete(policy)
    append_security_event(
        event_type="policy_deleted",
        severity="high",
        source="policy_api",
        description=f"Policy '{name}' deleted by '{operator.username}'.",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"policy_id": policy_id},
    )
    db.commit()
    return {"status": "deleted", "id": policy_id}
