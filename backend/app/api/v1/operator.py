import logging
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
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
from app.core.database import SessionLocal, get_db
from app.core.redis import get_redis, mark_redis_offline
from app.models import Operator, PasswordResetToken, RefreshSession

logger = logging.getLogger("aura.operator")
router = APIRouter()


class RegisterRequest(BaseModel):
    username: str
    password: str
    full_name: str = ""
    email: str = ""
    department: str = ""
    phone: str = ""
    account_type: str = "student"  # self-registration allows only 'student' or 'faculty'
    tenant_id: str = "amypo-default"


class ForgotPasswordRequest(BaseModel):
    identifier: str  # username or email


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class UpdateProfileRequest(BaseModel):
    full_name: str = ""
    email: str = ""
    department: str = ""
    phone: str = ""


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def _cookie_secure() -> bool:
    return bool(settings.REFRESH_COOKIE_SECURE or settings.ENV == "production")


def _cookie_samesite() -> str:
    val = (settings.REFRESH_COOKIE_SAMESITE or "lax").strip().lower()
    # Cross-origin SPA deploys (e.g. Vercel -> Render) require SameSite=None + Secure over HTTPS
    if settings.ENV == "production" and val == "lax":
        return "none"
    return val


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=_cookie_secure(),
        samesite=_cookie_samesite(),
        max_age=settings.JWT_REFRESH_EXPIRE_DAYS * 86400,
        path="/api/v1/operator",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path="/api/v1/operator",
        httponly=True,
        secure=_cookie_secure(),
        samesite=_cookie_samesite(),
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
        mark_redis_offline()
        logger.error("Redis failure during %s rate limiting: %s", action_label, e)
        if settings.ENV == "development" or not settings.REDIS_REQUIRED:
            logger.warning("Redis is offline. Bypassing %s rate limiter (REDIS_REQUIRED=false).", action_label)
        else:
            raise HTTPException(status_code=503, detail="Service unavailable")


# ── Register (Allows only least-privilege 'student' or 'faculty' roles) ───────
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

    full_name = body.full_name.strip() or None
    email = body.email.strip().lower() or None
    department = body.department.strip() or None
    phone = body.phone.strip() or None

    if not email or ("@" not in email or "." not in email.split("@")[-1]):
        raise HTTPException(status_code=422, detail="A valid email address is required.")

    existing = db.query(Operator).filter(Operator.username == username).first()
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken. Please choose a different username.")

    if email:
        existing_email = db.query(Operator).filter(Operator.email == email).first()
        if existing_email:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

    # Never allow privilege escalation via self-registration
    role = body.account_type.strip().lower()
    if role not in ("student", "faculty"):
        role = "student"

    # Resolve active college tenant (defaults to amypo-default)
    from app.models import Tenant
    req_tid = (body.tenant_id or "amypo-default").strip().lower()
    tenant = db.query(Tenant).filter(Tenant.id == req_tid, Tenant.is_active == True).first()  # noqa: E712
    resolved_tid = tenant.id if tenant else "amypo-default"

    new_op = Operator(
        tenant_id=resolved_tid,
        username=username,
        password_hash=hash_password(body.password),
        full_name=full_name,
        email=email,
        department=department,
        phone=phone,
        role=role,
        is_active=True,
    )
    db.add(new_op)
    db.flush()
    append_security_event(
        event_type="operator_registered",
        severity="info",
        source="operator_api",
        description=f"User '{username}' registered as '{role}'.",
        db=db,
        operator_id=username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address, "role": role, "email": email, "department": department},
    )
    db.commit()
    db.refresh(new_op)
    logger.info("New operator registered: %s (role=%s)", new_op.username, role)
    return {
        "id": new_op.id,
        "tenant_id": new_op.tenant_id or "amypo-default",
        "username": new_op.username,
        "full_name": new_op.full_name,
        "email": new_op.email,
        "department": new_op.department,
        "phone": new_op.phone,
        "role": new_op.role,
        "is_active": new_op.is_active,
    }


def _bg_log_login_success(username: str, ip_address: str, role: str, request_id: str | None) -> None:
    """Write login_success hash-chain audit event asynchronously off the login critical path."""
    bg_db = SessionLocal()
    try:
        append_security_event(
            event_type="login_success",
            severity="info",
            source="operator_api",
            description=f"Operator '{username}' signed in.",
            db=bg_db,
            operator_id=username,
            request_id=request_id,
            metadata_json={"ip_address": ip_address, "role": role},
        )
        bg_db.commit()
    except Exception as exc:
        bg_db.rollback()
        logger.warning("Background login audit event failed: %s", exc)
    finally:
        bg_db.close()


# ── Login (Issues short-lived access JWT + HttpOnly refresh cookie) ──────────
@router.post("/login", response_model=OperatorLoginResponse)
async def login_operator(
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    identifier = form_data.username.strip()

    _enforce_rate_limit(
        f"rate_limit:login:{ip_address}:{identifier.lower()}",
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

    operator = (
        db.query(Operator)
        .filter((Operator.email == identifier.lower()) | (Operator.username == identifier))
        .first()
    )
    username = operator.username if operator else identifier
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
    db.commit()

    # Offload SHA-256 audit-chain write to background task for much faster sign-in
    background_tasks.add_task(
        _bg_log_login_success,
        operator.username,
        ip_address,
        operator.role,
        request.headers.get("X-Request-ID"),
    )

    perms = sorted(get_permissions_for_role(operator.role))
    return OperatorLoginResponse(
        access_token=access_token,
        role=operator.role,
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
        permissions=perms,
        operator={
            "id": operator.id,
            "tenant_id": operator.tenant_id or "amypo-default",
            "username": operator.username,
            "full_name": operator.full_name,
            "email": operator.email,
            "department": operator.department,
            "phone": operator.phone,
            "role": operator.role,
            "is_active": operator.is_active,
            "permissions": perms,
        },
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
    perms = sorted(get_permissions_for_role(operator.role))
    return OperatorLoginResponse(
        access_token=access_token,
        role=operator.role,
        expires_in=settings.JWT_EXPIRE_MINUTES * 60,
        permissions=perms,
        operator={
            "id": operator.id,
            "tenant_id": operator.tenant_id or "amypo-default",
            "username": operator.username,
            "full_name": operator.full_name,
            "email": operator.email,
            "department": operator.department,
            "phone": operator.phone,
            "role": operator.role,
            "is_active": operator.is_active,
            "permissions": perms,
        },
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
                if settings.ENV != "development" and settings.REDIS_REQUIRED:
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


# ── Password Reset (Forgot / Reset) ──────────────────────────────────────────
@router.post("/forgot-password")
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    identifier = body.identifier.strip()
    if not identifier:
        raise HTTPException(status_code=422, detail="Please enter your username or email address.")

    _enforce_rate_limit(
        f"rate_limit:forgot:{ip_address}",
        5,
        300,
        "password reset",
    )

    operator = (
        db.query(Operator)
        .filter((Operator.username == identifier) | (Operator.email == identifier.lower()))
        .first()
    )

    # Generic response prevents user enumeration
    resp: dict = {
        "status": "ok",
        "message": "If an active account matches that username or email, a reset code has been generated.",
    }

    if operator and operator.is_active:
        raw_token = secrets.token_urlsafe(24)
        token_hash = hash_token(raw_token)
        expires_at = datetime.utcnow() + timedelta(minutes=15)

        # Invalidate previous unused reset tokens for this account
        db.query(PasswordResetToken).filter(
            PasswordResetToken.operator_id == operator.id,
            PasswordResetToken.used_at.is_(None),
        ).update({"used_at": datetime.utcnow()})

        db.add(PasswordResetToken(
            operator_id=operator.id,
            token_hash=token_hash,
            expires_at=expires_at,
        ))
        append_security_event(
            event_type="password_reset_requested",
            severity="info",
            source="operator_api",
            description=f"Password reset requested for '{operator.username}'.",
            db=db,
            operator_id=operator.username,
            request_id=request.headers.get("X-Request-ID"),
            metadata_json={"ip_address": ip_address},
        )
        db.commit()

        # In development (no SMTP configured), return token directly for testing
        if settings.ENV == "development":
            resp["reset_token"] = raw_token
            resp["expires_in_minutes"] = 15

    return resp


@router.post("/reset-password")
async def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ip_address = request.client.host if request.client else "unknown"
    raw_token = body.token.strip()
    if not raw_token:
        raise HTTPException(status_code=422, detail="Reset code is required.")
    if len(body.new_password) < settings.PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Password must be at least {settings.PASSWORD_MIN_LENGTH} characters.",
        )

    token_hash = hash_token(raw_token)
    now = datetime.utcnow()
    record = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
        )
        .first()
    )
    if not record or record.expires_at < now:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code. Please request a new one.")

    operator = db.query(Operator).filter(Operator.id == record.operator_id).first()
    if not operator or not operator.is_active:
        raise HTTPException(status_code=400, detail="Account is not active.")

    operator.password_hash = hash_password(body.new_password)
    record.used_at = now

    # Revoke all active refresh sessions after password reset
    db.query(RefreshSession).filter(
        RefreshSession.operator_id == operator.id,
        RefreshSession.revoked_at.is_(None),
    ).update({"revoked_at": now, "replaced_by": "password_reset"})

    append_security_event(
        event_type="password_reset_completed",
        severity="medium",
        source="operator_api",
        description=f"Password reset completed for '{operator.username}'; active sessions revoked.",
        db=db,
        operator_id=operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address},
    )
    db.commit()

    return {"status": "ok", "message": "Password updated successfully. You can now sign in."}


# ── Profile ───────────────────────────────────────────────────────────────────
@router.get("/me")
async def get_operator_me(
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    from app.models import Tenant
    tid = current_operator.tenant_id or "amypo-default"
    t = db.query(Tenant).filter(Tenant.id == tid).first()
    return {
        "id": current_operator.id,
        "tenant_id": tid,
        "tenant_name": t.name if t else "AMYPO Institute of Technology",
        "username": current_operator.username,
        "full_name": current_operator.full_name,
        "email": current_operator.email,
        "department": current_operator.department,
        "phone": current_operator.phone,
        "role": current_operator.role,
        "is_active": current_operator.is_active,
        "permissions": sorted(get_permissions_for_role(current_operator.role)),
    }


@router.patch("/me")
async def update_operator_me(
    body: UpdateProfileRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    full_name = body.full_name.strip() or None
    email = body.email.strip().lower() or None
    department = body.department.strip() or None
    phone = body.phone.strip() or None

    if full_name and len(full_name) < 2:
        raise HTTPException(status_code=422, detail="Full name must be at least 2 characters.")
    if not email or ("@" not in email or "." not in email.split("@")[-1]):
        raise HTTPException(status_code=422, detail="A valid email address is required.")
    if email and email != (current_operator.email or "").lower():
        conflict = db.query(Operator).filter(Operator.email == email, Operator.id != current_operator.id).first()
        if conflict:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

    current_operator.full_name = full_name
    current_operator.email = email
    current_operator.department = department
    current_operator.phone = phone

    append_security_event(
        event_type="operator_profile_updated",
        severity="info",
        source="operator_api",
        description=f"User '{current_operator.username}' updated profile information.",
        db=db,
        operator_id=current_operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"email": email, "department": department},
    )
    db.commit()
    db.refresh(current_operator)

    return {
        "id": current_operator.id,
        "username": current_operator.username,
        "full_name": current_operator.full_name,
        "email": current_operator.email,
        "department": current_operator.department,
        "phone": current_operator.phone,
        "role": current_operator.role,
        "is_active": current_operator.is_active,
        "permissions": sorted(get_permissions_for_role(current_operator.role)),
    }


@router.post("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    ip_address = request.client.host if request.client else "unknown"
    if not verify_password(body.current_password, current_operator.password_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect.")
    if len(body.new_password) < settings.PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"New password must be at least {settings.PASSWORD_MIN_LENGTH} characters.",
        )
    if body.new_password == body.current_password:
        raise HTTPException(status_code=422, detail="New password must be different from your current password.")

    current_operator.password_hash = hash_password(body.new_password)
    now = datetime.utcnow()
    # Revoke active refresh sessions except the one matching the caller's cookie if present
    current_cookie = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    current_hash = hash_token(current_cookie) if current_cookie else None
    q = db.query(RefreshSession).filter(
        RefreshSession.operator_id == current_operator.id,
        RefreshSession.revoked_at.is_(None),
    )
    if current_hash:
        q = q.filter(RefreshSession.token_hash != current_hash)
    revoked_count = q.update({"revoked_at": now, "replaced_by": "password_changed"}, synchronize_session=False)

    append_security_event(
        event_type="password_changed",
        severity="medium",
        source="operator_api",
        description=f"User '{current_operator.username}' changed password; {revoked_count} other session(s) revoked.",
        db=db,
        operator_id=current_operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"ip_address": ip_address, "revoked_sessions": revoked_count},
    )
    db.commit()
    return {
        "status": "ok",
        "message": "Password changed successfully.",
        "revoked_other_sessions": revoked_count,
    }


@router.get("/sessions")
async def list_my_sessions(
    request: Request,
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    now = datetime.utcnow()
    current_cookie = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    current_hash = hash_token(current_cookie) if current_cookie else None
    rows = (
        db.query(RefreshSession)
        .filter(
            RefreshSession.operator_id == current_operator.id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > now,
        )
        .order_by(RefreshSession.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "ip_address": r.ip_address or "Unknown",
            "user_agent": r.user_agent or "Browser session",
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            "is_current": bool(current_hash and r.token_hash == current_hash),
        }
        for r in rows
    ]


@router.post("/sessions/revoke-all")
async def revoke_all_my_sessions(
    request: Request,
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    now = datetime.utcnow()
    current_cookie = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    current_hash = hash_token(current_cookie) if current_cookie else None
    q = db.query(RefreshSession).filter(
        RefreshSession.operator_id == current_operator.id,
        RefreshSession.revoked_at.is_(None),
    )
    if current_hash:
        q = q.filter(RefreshSession.token_hash != current_hash)
    revoked_count = q.update({"revoked_at": now, "replaced_by": "user_revoked_all"}, synchronize_session=False)
    append_security_event(
        event_type="sessions_revoked",
        severity="info",
        source="operator_api",
        description=f"User '{current_operator.username}' revoked {revoked_count} other active session(s).",
        db=db,
        operator_id=current_operator.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"revoked_sessions": revoked_count},
    )
    db.commit()
    return {"status": "ok", "revoked_sessions": revoked_count}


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
            "full_name": o.full_name,
            "email": o.email,
            "department": o.department,
            "phone": o.phone,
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
