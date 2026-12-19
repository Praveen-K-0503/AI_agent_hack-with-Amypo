import logging
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.schemas import (
    OperatorLoginResponse,
    OperatorRoleUpdate,
    OperatorStatusUpdate,
)
from app.core.audit_chain import append_security_event
from app.core.auth import (
    VALID_OPERATOR_ROLES,
    create_access_token,
    create_refresh_token,
    decode_and_verify_token,
    get_current_operator,
    get_permissions_for_role,
    hash_password,
    hash_token,
    oauth2_scheme,
    require_permission,
    revoke_refresh_family,
    verify_password,
)
from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.models import Operator, RefreshSession

logger = logging.getLogger("aura.operator")
router = APIRouter()


class RegisterRequest(BaseModel):
    username: str
    password: str


def _cookie_secure() -> bool:
    return bool(settings.REFRESH_COOKIE_SECURE or settings.ENV == "production")


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=_cookie_secure(),
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        max_age=settings.JWT_REFRESH_EXPIRE_DAYS * 86400,
        path="/api/v1/operator",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path="/api/v1/operator",
        httponly=True,
        secure=_cookie_secure(),
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def _enforce_rate_limit(key: str, limit: int, window_seconds: int, action_label: str) -> None:
    try:
        redis = get_redis()
        pipe = redis.pipeline(transaction=False)
        pipe.incr(key)
        pipe.expire(key, window_seconds)
        current_count = int(pipe.execute()[0])
        if current_count > limit:
            logger.warning("%s rate limit exceeded for key=%s", action_label, key)
            raise HTTPException(
                status_code=429,
                detail=f"Too many {action_label} attempts. Please try again later.",
                headers={"Retry-After": str(window_seconds)},
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Redis failure during %s rate limiting: %s", action_label, e)
        if settings.ENV == "development":
            logger.warning("Redis is offline. Bypassing %s rate limiter in development environment.", action_label)
        else:
            raise HTTPException(status_code=503, detail="Service unavailable")


# ── Register (Always assigns least-privilege 'viewer' role) ──────────────────
@router.post("/register", status_code=201)
async def register_operator(
    body: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    _enforce_rate_limit(
        f"rate_limit:register:{ip_address}",
        settings.AUTH_REGISTER_RATE_LIMIT_REQUESTS,
        settings.AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS,
        "registration",
    )

    username = body.username.strip()
    if len(username) < 3 or len(username) > 64:
        raise HTTPException(status_code=422, detail="Username must be between 3 and 64 characters.")
    if len(body.password) < settings.PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Password must be at least {settings.PASSWORD_MIN_LENGTH} characters.",
        )

    existing = db.query(Operator).filter(Operator.username == username).first()
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken. Please choose a different username.")

    role = "viewer"
    new_op = Operator(username=username, password_hash=hash_password(body.password), role=role, is_active=True)
    db.add(new_op)
    db.flush()
    append_security_event(
        event_type="operator_registered",
        severity="info",
        source="operator_api",
        description=f"Operator '{username}' self-registered with least-privilege role '{role}'.",
        db=db,
        operator_id=username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address, "role": role},
    )
    db.commit()
    db.refresh(new_op)
    logger.info("New operator registered: %s (role=%s)", new_op.username, role)
    return {
        "id": new_op.id,
        "username": new_op.username,
        "role": new_op.role,
        "is_active": new_op.is_active,
    }


# ── Login (Issues short-lived access JWT + HttpOnly refresh cookie) ──────────
@router.post("/login", response_model=OperatorLoginResponse)
async def login_operator(
    request: Request,
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    username = form_data.username.strip()

    _enforce_rate_limit(
        f"rate_limit:login:{ip_address}:{username}",
        settings.AUTH_LOGIN_RATE_LIMIT_REQUESTS,
        settings.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        "login",
    )
    _enforce_rate_limit(
        f"rate_limit:login_ip:{ip_address}",
        settings.AUTH_LOGIN_RATE_LIMIT_REQUESTS * 3,
        settings.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        "login",
    )

    operator = db.query(Operator).filter(Operator.username == username).first()
    password_ok = bool(operator and verify_password(form_data.password, operator.password_hash))

    # Generic error message prevents username enumeration and account-status leakage
    if not operator or not password_ok or not operator.is_active:
        reason = "account_deactivated" if (operator and password_ok and not operator.is_active) else "invalid_credentials"
        append_security_event(
            event_type="login_failure",
            severity="medium",
            source="operator_api",
            description=f"Failed login attempt for '{username}' ({reason}).",
            db=db,
            operator_id=username if operator else None,
            request_id=request.headers.get("X-Request-ID"),
            metadata_json={"ip_address": ip_address, "reason": reason},
        )
        db.commit()
        raise HTTPException(status_code=401, detail="Invalid username or password")

    access_token = create_access_token(
        data={"sub": operator.id, "username": operator.username, "role": operator.role}
    )
    refresh_token, _ = create_refresh_token(
        operator=operator,
        db=db,
        ip_address=ip_address,
        user_agent=request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, refresh_token)

    append_security_event(
        event_type="login_success",
        severity="info",
        source="operator_api",
        description=f"Operator '{operator.username}' signed in.",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address, "role": operator.role},
    )
    db.commit()

    return OperatorLoginResponse(
        access_token=access_token,
        role=operator.role,
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
        permissions=sorted(get_permissions_for_role(operator.role)),
    )


# ── Refresh (Rotation + Reuse Detection) ─────────────────────────────────────
@router.post("/refresh", response_model=OperatorLoginResponse)
async def refresh_operator_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(status_code=401, detail="Missing refresh token")

    payload = decode_and_verify_token(raw_refresh, expected_type="refresh")
    token_digest = hash_token(raw_refresh)
    session = db.query(RefreshSession).filter(RefreshSession.token_hash == token_digest).first()

    if not session:
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Invalid refresh session")

    # Reuse detection: if already revoked, compromise suspected → kill entire token family
    if session.revoked_at is not None:
        revoked_count = revoke_refresh_family(db, session.family_id, reason="reuse_detected")
        append_security_event(
            event_type="refresh_token_reuse_detected",
            severity="critical",
            source="operator_api",
            description=(
                f"Revoked refresh token reused for operator_id='{session.operator_id}'. "
                f"Revoked {revoked_count} active session(s) in family '{session.family_id}'."
            ),
            db=db,
            operator_id=session.operator_id,
            request_id=request.headers.get("X-Request-ID"),
            metadata_json={"ip_address": ip_address, "family_id": session.family_id},
        )
        db.commit()
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Refresh token reuse detected. Please sign in again.")

    now = datetime.utcnow()
    if session.expires_at <= now:
        session.revoked_at = now
        session.replaced_by = "expired"
        db.commit()
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Refresh token has expired")

    operator = db.query(Operator).filter(Operator.id == session.operator_id).first()
    if not operator or not operator.is_active:
        revoke_refresh_family(db, session.family_id, reason="account_deactivated")
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=403, detail="Operator account is deactivated")

    # Issue new rotated refresh token & revoke old one
    new_refresh, new_session = create_refresh_token(
        operator=operator,
        db=db,
        family_id=session.family_id,
        ip_address=ip_address,
        user_agent=request.headers.get("user-agent"),
    )
    session.revoked_at = now
    session.replaced_by = new_session.jti
    db.add(session)

    access_token = create_access_token(
        data={"sub": operator.id, "username": operator.username, "role": operator.role}
    )

    append_security_event(
        event_type="token_refreshed",
        severity="info",
        source="operator_api",
        description=f"Access and refresh tokens rotated for operator '{operator.username}'.",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"family_id": session.family_id},
    )
    db.commit()

    _set_refresh_cookie(response, new_refresh)
    return OperatorLoginResponse(
        access_token=access_token,
        role=operator.role,
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
        permissions=sorted(get_permissions_for_role(operator.role)),
    )


# ── Logout (Revokes active refresh session + access JTI + clears cookie) ─────
@router.post("/logout")
async def logout_operator(
    request: Request,
    response: Response,
    token: str = Depends(oauth2_scheme),
    current_operator: Operator = Depends(get_current_operator),
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    payload = decode_and_verify_token(token, expected_type="access")
    jti = payload.get("jti")
    exp = payload.get("exp")

    # Revoke access token in Redis (fail closed in prod, warn in dev)
    if jti and exp:
        ttl = int(exp) - int(time.time())
        if ttl > 0:
            try:
                redis = get_redis()
                redis.setex(f"revoked_jwt:{jti}", ttl, "revoked")
            except Exception as e:
                logger.error("Error revoking access JWT in Redis during logout: %s", e)
                if settings.ENV != "development":
                    raise HTTPException(status_code=503, detail="Service unavailable")

    # Revoke refresh session family from cookie
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw_refresh:
        session = db.query(RefreshSession).filter(RefreshSession.token_hash == hash_token(raw_refresh)).first()
        if session:
            revoke_refresh_family(db, session.family_id, reason="logout")

    _clear_refresh_cookie(response)
    append_security_event(
        event_type="logout",
        severity="info",
        source="operator_api",
        description=f"Operator '{current_operator.username}' logged out and session revoked.",
        db=db,
        operator_id=current_operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address},
    )
    db.commit()

    return {"status": "ok", "message": "Logged out successfully"}


# ── Profile ───────────────────────────────────────────────────────────────────
@router.get("/me")
async def get_operator_me(current_operator: Operator = Depends(get_current_operator)):
    return {
        "id": current_operator.id,
        "username": current_operator.username,
        "role": current_operator.role,
        "is_active": current_operator.is_active,
        "permissions": sorted(get_permissions_for_role(current_operator.role)),
    }


# ── Admin Operator Management ────────────────────────────────────────────────
@router.get("/list")
async def list_operators(
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
):
    ops = db.query(Operator).order_by(Operator.created_at.asc()).all()
    return [
        {
            "id": o.id,
            "username": o.username,
            "role": o.role,
            "is_active": o.is_active,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }
        for o in ops
    ]


@router.patch("/{operator_id}/status")
async def update_operator_status(
    operator_id: str,
    body: OperatorStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
):
    target = db.query(Operator).filter(Operator.id == operator_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Operator not found")
    if target.id == admin.id and not body.is_active:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own active admin account")

    target.is_active = body.is_active
    if not body.is_active:
        # Immediately revoke all refresh sessions for deactivated operator
        active_sessions = db.query(RefreshSession).filter(
            RefreshSession.operator_id == target.id,
            RefreshSession.revoked_at.is_(None),
        ).all()
        now = datetime.utcnow()
        for s in active_sessions:
            s.revoked_at = now
            s.replaced_by = "account_deactivated"

    append_security_event(
        event_type="operator_status_changed",
        severity="high" if not body.is_active else "info",
        source="operator_api",
        description=f"Operator '{target.username}' is_active set to {body.is_active} by '{admin.username}'.",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"target_operator_id": target.id, "target_username": target.username, "is_active": body.is_active},
    )
    db.commit()
    return {"id": target.id, "username": target.username, "is_active": target.is_active}


@router.patch("/{operator_id}/role")
async def update_operator_role(
    operator_id: str,
    body: OperatorRoleUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
):
    if body.role not in VALID_OPERATOR_ROLES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid role '{body.role}'. Must be one of: {', '.join(sorted(VALID_OPERATOR_ROLES))}.",
        )
    target = db.query(Operator).filter(Operator.id == operator_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Operator not found")
    old_role = target.role
    target.role = body.role

    append_security_event(
        event_type="operator_role_changed",
        severity="high",
        source="operator_api",
        description=f"Operator '{target.username}' role changed from '{old_role}' to '{body.role}' by '{admin.username}'.",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={
            "target_operator_id": target.id,
            "target_username": target.username,
            "old_role": old_role,
            "new_role": body.role,
        },
    )
    db.commit()
    return {"id": target.id, "username": target.username, "role": target.role}
