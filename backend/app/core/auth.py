"""
aura.core.auth
==============

Agent authentication via shared-secret API key (X-Agent-Key header).
Operator authentication via strengthened JWT Bearer access tokens +
SHA-256-hashed rotating refresh sessions.
Centralized RBAC permission matrix and FastAPI dependencies.
"""

import hashlib
import logging
import secrets
import sys
import uuid
from datetime import datetime, timezone, timedelta
from typing import FrozenSet, Iterable, Optional, Set, Tuple

import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, Request, WebSocket
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis, mark_redis_offline
from app.models import Agent, AgentCredential, Operator, RefreshSession

logger = logging.getLogger("aura.auth")

_KEY_PREFIX = "aura-"
_SECRET_BYTES = 32
_JWT_ALGORITHM = "HS256"
_ALLOWED_JWT_ALGORITHMS = [_JWT_ALGORITHM]

_DEFAULT_INSECURE_SECRETS = {
    "super-secret-jwt-key-replace-in-production",
    "dev-only-change-me-use-32-plus-random-chars-in-prod",
    "replace-with-at-least-32-character-random-secret",
}

if settings.AUTH_ENABLED and settings.ENV == "production":
    if settings.JWT_SECRET_KEY in _DEFAULT_INSECURE_SECRETS:
        print("[AURA] FATAL: Default JWT_SECRET_KEY used in production. Refusing to start.", file=sys.stderr)
        sys.exit(1)
    if len(settings.JWT_SECRET_KEY) < 32:
        print("[AURA] FATAL: JWT_SECRET_KEY must be at least 32 characters in production.", file=sys.stderr)
        sys.exit(1)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/operator/login")

# ── Centralized RBAC Permission Matrix ───────────────────────────────────────
ROLE_PERMISSIONS: dict[str, FrozenSet[str]] = {
    "admin": frozenset({
        "audit:read",
        "audit:verify",
        "audit:export",
        "approvals:read",
        "approvals:decide",
        "agents:read",
        "agents:manage",
        "actions:simulate",
        "incidents:read",
        "incidents:write",
        "models:read",
        "models:manage",
        "security:lockdown",
        "operators:manage",
        "qa:ask",
    }),
    "placement_officer": frozenset({
        "audit:read",
        "audit:verify",
        "approvals:read",
        "approvals:decide",
        "agents:read",
        "incidents:read",
        "incidents:write",
        "models:read",
        "qa:ask",
    }),
    "security_analyst": frozenset({
        "audit:read",
        "audit:verify",
        "audit:export",
        "approvals:read",
        "agents:read",
        "actions:simulate",
        "incidents:read",
        "incidents:write",
        "models:read",
        "qa:ask",
    }),
    "faculty": frozenset({
        "audit:read",
        "approvals:read",
        "agents:read",
        "incidents:read",
        "models:read",
        "qa:ask",
    }),
    "student": frozenset({
        "audit:read",
        "approvals:read",
        "agents:read",
        "incidents:read",
        "models:read",
        "qa:ask",
    }),
}

VALID_OPERATOR_ROLES: FrozenSet[str] = frozenset(ROLE_PERMISSIONS.keys())


def get_permissions_for_role(role: str) -> Set[str]:
    return set(ROLE_PERMISSIONS.get(role, frozenset()))


def has_permission(role: str, permission: str) -> bool:
    return permission in ROLE_PERMISSIONS.get(role, frozenset())


# ── API Key Helpers (Agent Auth) ─────────────────────────────────────────────
def generate_api_key() -> tuple[str, str, str]:
    """Generate a new cryptographically secure API key.
    Returns: (plaintext_key, key_id, secret_hash)
    """
    key_id = secrets.token_hex(8)
    secret = secrets.token_hex(_SECRET_BYTES)
    plaintext_key = f"{_KEY_PREFIX}{key_id}.{secret}"
    secret_hash = bcrypt.hashpw(secret.encode(), bcrypt.gensalt(rounds=12)).decode()
    return plaintext_key, key_id, secret_hash


def hash_api_key(plaintext: str) -> str:
    """Used for legacy Phase 2 key generation and seeding."""
    return bcrypt.hashpw(plaintext.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_api_key(plaintext_secret: str, hashed: str) -> bool:
    """Constant-time bcrypt check."""
    try:
        return bcrypt.checkpw(plaintext_secret.encode(), hashed.encode())
    except Exception:
        return False


def hash_password(plaintext: str) -> str:
    return bcrypt.hashpw(plaintext.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(plaintext: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plaintext.encode(), hashed.encode())
    except Exception:
        return False


def hash_token(token: str) -> str:
    """SHA-256 hex digest for storing refresh tokens without persisting raw values."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_authenticated_agent(
    x_agent_key: str = Header(default=None, alias="X-Agent-Key"),
    db: Session = Depends(get_db),
) -> Agent:
    if not settings.AUTH_ENABLED:
        return None  # type: ignore[return-value]

    if not x_agent_key:
        logger.warning("AUTH_MISSING_KEY: request had no X-Agent-Key header")
        raise HTTPException(
            status_code=401,
            detail="Missing X-Agent-Key header. Register your agent first.",
            headers={"WWW-Authenticate": "X-Agent-Key"},
        )

    if not x_agent_key.startswith(_KEY_PREFIX):
        logger.warning("AUTH_INVALID_PREFIX: key does not start with expected prefix")
        raise HTTPException(
            status_code=401,
            detail="Invalid API key format.",
            headers={"WWW-Authenticate": "X-Agent-Key"},
        )

    key_body = x_agent_key[len(_KEY_PREFIX):]
    if "." in key_body:
        key_id, secret = key_body.split(".", 1)
        cred = db.query(AgentCredential).filter(AgentCredential.id == key_id).first()
        if cred and cred.is_active and verify_api_key(secret, cred.secret_hash):
            agent = cred.agent
            if not agent.is_active:
                raise HTTPException(status_code=403, detail="Agent account is deactivated.")
            return agent
        raise HTTPException(status_code=401, detail="Invalid API key.")
    else:
        agents = db.query(Agent).filter(
            Agent.api_key_hash.isnot(None),
            Agent.is_active == True,
        ).all()
        for candidate in agents:
            if candidate.api_key_hash and verify_api_key(x_agent_key, candidate.api_key_hash):
                return candidate
        raise HTTPException(status_code=401, detail="Invalid API key.")


# ── JWT Creation & Strict Validation ─────────────────────────────────────────
def create_access_token(
    data: dict,
    expires_delta: Optional[timedelta] = None,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.JWT_EXPIRE_MINUTES))
    to_encode = data.copy()
    if "sub" not in to_encode or not str(to_encode["sub"]).strip():
        raise ValueError("JWT subject ('sub') is required.")
    to_encode.update({
        "sub": str(to_encode["sub"]),
        "typ": "access",
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "jti": str(uuid.uuid4()),
    })
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=_JWT_ALGORITHM)


def create_refresh_token(
    operator: Operator,
    db: Session,
    family_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> Tuple[str, RefreshSession]:
    """Create a signed refresh JWT and persist its SHA-256 hash in refresh_sessions."""
    now = datetime.now(timezone.utc)
    expire = now + timedelta(days=settings.JWT_REFRESH_EXPIRE_DAYS)
    jti = str(uuid.uuid4())
    fam = family_id or str(uuid.uuid4())

    payload = {
        "sub": str(operator.id),
        "typ": "refresh",
        "fam": fam,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "jti": jti,
    }
    raw_token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=_JWT_ALGORITHM)
    session = RefreshSession(
        operator_id=operator.id,
        family_id=fam,
        jti=jti,
        token_hash=hash_token(raw_token),
        expires_at=expire.replace(tzinfo=None),
        ip_address=ip_address,
        user_agent=(user_agent[:255] if user_agent else None),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return raw_token, session


def decode_and_verify_token(token: str, expected_type: str = "access") -> dict:
    """Strictly verify signature, algorithm allowlist, issuer, audience, expiration, iat, jti, sub, and typ."""
    if not token or not isinstance(token, str):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    alg = header.get("alg")
    if alg not in _ALLOWED_JWT_ALGORITHMS:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=_ALLOWED_JWT_ALGORITHMS,
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
            options={"require": ["sub", "exp", "iat", "iss", "aud", "typ", "jti"]},
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if payload.get("typ") != expected_type:
        raise HTTPException(status_code=401, detail="Invalid token type")
    if not payload.get("sub") or not payload.get("jti"):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    return payload


def _check_jti_revoked(jti: str) -> None:
    try:
        redis = get_redis()
        if redis.get(f"revoked_jwt:{jti}"):
            raise HTTPException(status_code=401, detail="Token has been revoked")
    except HTTPException:
        raise
    except Exception as e:
        mark_redis_offline()
        logger.error("Redis failure during JWT revocation check: %s", e)
        if settings.ENV == "development":
            logger.warning("Redis is offline. Bypassing JWT revocation check in development environment.")
        else:
            raise HTTPException(status_code=503, detail="Service unavailable")


def resolve_operator_from_token(token: str, db: Session) -> Operator:
    """Decode an access JWT, verify revocation, and return active Operator from DB."""
    payload = decode_and_verify_token(token, expected_type="access")
    _check_jti_revoked(payload["jti"])

    sub = str(payload["sub"])
    operator = db.query(Operator).filter(Operator.id == sub).first()
    if operator is None:
        raise HTTPException(status_code=401, detail="Operator not found")
    if not operator.is_active:
        raise HTTPException(status_code=403, detail="Operator account is deactivated")
    return operator


def revoke_refresh_family(db: Session, family_id: str, reason: str = "reuse_detected") -> int:
    now = datetime.utcnow()
    sessions = db.query(RefreshSession).filter(
        RefreshSession.family_id == family_id,
        RefreshSession.revoked_at.is_(None),
    ).all()
    for s in sessions:
        s.revoked_at = now
        if not s.replaced_by:
            s.replaced_by = reason
    db.commit()
    return len(sessions)


# ── FastAPI Dependencies ─────────────────────────────────────────────────────
def get_current_operator(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Operator:
    return resolve_operator_from_token(token, db)


def require_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    def _dependency(
        request: Request,
        operator: Operator = Depends(get_current_operator),
        db: Session = Depends(get_db),
    ) -> Operator:
        if operator.role not in allowed:
            try:
                append_security_event(
                    event_type="rbac_denied",
                    severity="medium",
                    source="rbac",
                    description=(
                        f"Operator '{operator.username}' (role={operator.role}) denied access "
                        f"to {request.method} {request.url.path}. Required roles: {sorted(allowed)}."
                    ),
                    db=db,
                    operator_id=operator.username,
                    request_id=request.headers.get("X-Request-ID"),
                    metadata_json={
                        "required_roles": sorted(allowed),
                        "actual_role": operator.role,
                        "method": request.method,
                        "path": request.url.path,
                    },
                )
                db.commit()
            except Exception as e:
                logger.error("Failed to audit RBAC denial: %s", e)
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return operator

    return _dependency


def require_permission(permission: str):
    def _dependency(
        request: Request,
        operator: Operator = Depends(get_current_operator),
        db: Session = Depends(get_db),
    ) -> Operator:
        if not has_permission(operator.role, permission):
            try:
                append_security_event(
                    event_type="rbac_denied",
                    severity="medium",
                    source="rbac",
                    description=(
                        f"Operator '{operator.username}' (role={operator.role}) denied permission "
                        f"'{permission}' on {request.method} {request.url.path}."
                    ),
                    db=db,
                    operator_id=operator.username,
                    request_id=request.headers.get("X-Request-ID"),
                    metadata_json={
                        "required_permission": permission,
                        "actual_role": operator.role,
                        "method": request.method,
                        "path": request.url.path,
                    },
                )
                db.commit()
            except Exception as e:
                logger.error("Failed to audit RBAC denial: %s", e)
            raise HTTPException(
                status_code=403,
                detail=f"Insufficient permissions (requires '{permission}')",
            )
        return operator

    return _dependency


def require_admin_operator(operator: Operator = Depends(require_roles("admin"))) -> Operator:
    return operator


def authenticate_websocket(websocket: WebSocket, db: Session, permission: str = "approvals:read") -> Optional[Operator]:
    """Authenticate WebSocket using ?token=<access_jwt> or Authorization header."""
    token = websocket.query_params.get("token")
    if not token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
    if not token:
        return None
    try:
        operator = resolve_operator_from_token(token, db)
    except HTTPException:
        return None
    if not has_permission(operator.role, permission):
        return None
    return operator
