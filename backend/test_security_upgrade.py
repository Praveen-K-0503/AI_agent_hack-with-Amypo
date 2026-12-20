import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("ENV", "development")
os.environ.setdefault("AUTH_ENABLED", "true")
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_security_upgrade.db")

from app.core.audit_chain import append_security_event, verify_audit_chain
from app.core.auth import _JWT_ALGORITHM, create_access_token, hash_password
from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.models import ActionLog, Operator, PendingApproval, RefreshSession, SecurityEvent

TEST_DB_PATH = os.path.join(os.path.dirname(__file__), "test_security_upgrade.db")
TEST_DB_URL = f"sqlite:///{TEST_DB_PATH}"

engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(scope="module")
def client():
    if os.path.exists(TEST_DB_PATH):
        os.remove(TEST_DB_PATH)
    Base.metadata.create_all(bind=engine)
    app.dependency_overrides[get_db] = override_get_db

    # Seed one operator for each role
    db = TestingSessionLocal()
    try:
        for username, role in [
            ("sec_admin", "admin"),
            ("sec_reviewer", "placement_officer"),
            ("sec_analyst", "security_analyst"),
            ("sec_viewer", "faculty"),
        ]:
            if not db.query(Operator).filter(Operator.username == username).first():
                db.add(
                    Operator(
                        username=username,
                        password_hash=hash_password("StrongPass123!"),
                        role=role,
                        is_active=True,
                    )
                )
        db.commit()
    finally:
        db.close()

    with TestClient(app) as c:
        yield c

    app.dependency_overrides.clear()
    engine.dispose()
    if os.path.exists(TEST_DB_PATH):
        try:
            os.remove(TEST_DB_PATH)
        except PermissionError:
            pass


def login_as(client: TestClient, username: str, password: str = "StrongPass123!"):
    return client.post(
        "/api/v1/operator/login",
        data={"username": username, "password": password},
    )


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ── Authentication & JWT Tests ───────────────────────────────────────────────

def test_valid_login_and_me_permissions(client: TestClient):
    res = login_as(client, "sec_admin")
    assert res.status_code == 200
    body = res.json()
    assert "access_token" in body
    assert body["role"] == "admin"
    assert "approvals:decide" in body["permissions"]
    assert settings.REFRESH_COOKIE_NAME in res.cookies

    me = client.get("/api/v1/operator/me", headers=auth_header(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["username"] == "sec_admin"
    assert me.json()["is_active"] is True


def test_invalid_password_and_unknown_user_generic_message(client: TestClient):
    r1 = login_as(client, "sec_admin", "WrongPassword!")
    r2 = login_as(client, "nonexistent_user", "WrongPassword!")
    assert r1.status_code == 401
    assert r2.status_code == 401
    assert r1.json()["detail"] == r2.json()["detail"]


def test_jwt_validation_edge_cases(client: TestClient):
    # Expired JWT
    expired = create_access_token(
        data={"sub": "some-id", "username": "sec_admin"},
        expires_delta=timedelta(seconds=-10),
    )
    assert client.get("/api/v1/operator/me", headers=auth_header(expired)).status_code == 401

    # Invalid signature
    now = datetime.now(timezone.utc)
    bad_sig = jwt.encode(
        {
            "sub": "some-id",
            "typ": "access",
            "iss": settings.JWT_ISSUER,
            "aud": settings.JWT_AUDIENCE,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "jti": str(uuid.uuid4()),
        },
        "wrong-secret-key-wrong-secret-key-1234",
        algorithm=_JWT_ALGORITHM,
    )
    assert client.get("/api/v1/operator/me", headers=auth_header(bad_sig)).status_code == 401

    # Wrong issuer
    bad_iss = jwt.encode(
        {
            "sub": "some-id",
            "typ": "access",
            "iss": "evil-issuer",
            "aud": settings.JWT_AUDIENCE,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "jti": str(uuid.uuid4()),
        },
        settings.JWT_SECRET_KEY,
        algorithm=_JWT_ALGORITHM,
    )
    assert client.get("/api/v1/operator/me", headers=auth_header(bad_iss)).status_code == 401

    # Wrong audience
    bad_aud = jwt.encode(
        {
            "sub": "some-id",
            "typ": "access",
            "iss": settings.JWT_ISSUER,
            "aud": "evil-audience",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "jti": str(uuid.uuid4()),
        },
        settings.JWT_SECRET_KEY,
        algorithm=_JWT_ALGORITHM,
    )
    assert client.get("/api/v1/operator/me", headers=auth_header(bad_aud)).status_code == 401

    # Malformed JWT
    assert client.get("/api/v1/operator/me", headers=auth_header("not.a.jwt")).status_code == 401

    # Wrong token type (refresh used as access)
    wrong_typ = jwt.encode(
        {
            "sub": "some-id",
            "typ": "refresh",
            "iss": settings.JWT_ISSUER,
            "aud": settings.JWT_AUDIENCE,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "jti": str(uuid.uuid4()),
        },
        settings.JWT_SECRET_KEY,
        algorithm=_JWT_ALGORITHM,
    )
    assert client.get("/api/v1/operator/me", headers=auth_header(wrong_typ)).status_code == 401


def test_refresh_rotation_and_reuse_detection(client: TestClient):
    login_res = login_as(client, "sec_analyst")
    assert login_res.status_code == 200
    old_refresh = login_res.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert old_refresh

    # Rotate once
    ref_res = client.post(
        "/api/v1/operator/refresh",
        cookies={settings.REFRESH_COOKIE_NAME: old_refresh},
    )
    assert ref_res.status_code == 200
    new_refresh = ref_res.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert new_refresh and new_refresh != old_refresh

    # Reuse old rotated refresh token -> must fail & revoke entire family
    reuse_res = client.post(
        "/api/v1/operator/refresh",
        cookies={settings.REFRESH_COOKIE_NAME: old_refresh},
    )
    assert reuse_res.status_code == 401
    assert "reuse" in reuse_res.json()["detail"].lower()

    # Now even the newer token in the same family must be rejected
    after_reuse = client.post(
        "/api/v1/operator/refresh",
        cookies={settings.REFRESH_COOKIE_NAME: new_refresh},
    )
    assert after_reuse.status_code == 401


def test_logout_revokes_refresh_session(client: TestClient):
    login_res = login_as(client, "sec_viewer")
    access = login_res.json()["access_token"]
    refresh = login_res.cookies.get(settings.REFRESH_COOKIE_NAME)

    out_res = client.post(
        "/api/v1/operator/logout",
        headers=auth_header(access),
        cookies={settings.REFRESH_COOKIE_NAME: refresh},
    )
    assert out_res.status_code == 200

    # Refresh token should now be rejected
    ref_res = client.post(
        "/api/v1/operator/refresh",
        cookies={settings.REFRESH_COOKIE_NAME: refresh},
    )
    assert ref_res.status_code == 401


# ── RBAC & Privilege Escalation Tests ────────────────────────────────────────

def test_self_register_ignores_role_elevation(client: TestClient):
    res = client.post(
        "/api/v1/operator/register",
        json={
            "username": "new_user_1",
            "password": "SafePassword123!",
            "email": "new_user_1@campus.edu",
            "role": "admin",
        },
    )
    assert res.status_code == 201
    assert res.json()["role"] == "student"


def test_unauthenticated_sensitive_endpoints_rejected(client: TestClient):
    assert client.get("/api/v1/audit-log").status_code == 401
    assert client.get("/api/v1/approvals/pending").status_code == 401
    assert client.post(
        "/api/v1/actions/simulate",
        json={
            "agent_id": "research_bot",
            "action": "read_file",
            "parameters": {"path": "README.md"},
            "requested_at": datetime.now(timezone.utc).isoformat(),
        },
    ).status_code == 401
    assert client.post("/api/v1/ask", json={"question": "What is attendance?"}).status_code == 401


def test_rbac_role_boundaries(client: TestClient):
    viewer_tok = login_as(client, "sec_viewer").json()["access_token"]
    analyst_tok = login_as(client, "sec_analyst").json()["access_token"]
    reviewer_tok = login_as(client, "sec_reviewer").json()["access_token"]

    # Viewer can read audit logs & incidents, cannot mutate incidents, simulate, or export
    assert client.get("/api/v1/audit-log", headers=auth_header(viewer_tok)).status_code == 200
    assert client.get("/api/v1/incidents", headers=auth_header(viewer_tok)).status_code == 200
    assert client.post(
        "/api/v1/incidents",
        headers=auth_header(viewer_tok),
        json={"title": "Viewer try", "description": "Should fail", "severity": "low"},
    ).status_code == 403
    assert client.get("/api/v1/security/audit/export", headers=auth_header(viewer_tok)).status_code == 403

    # Analyst can export audit logs & simulate, cannot trigger lockdown
    assert client.get("/api/v1/security/audit/export", headers=auth_header(analyst_tok)).status_code == 200
    assert client.post("/api/v1/security/lockdown", headers=auth_header(analyst_tok)).status_code == 403

    # Reviewer can verify audit logs, cannot export or trigger lockdown
    assert client.get("/api/v1/security/audit/verify", headers=auth_header(reviewer_tok)).status_code == 200
    assert client.get("/api/v1/security/audit/export", headers=auth_header(reviewer_tok)).status_code == 403
    assert client.post("/api/v1/security/lockdown", headers=auth_header(reviewer_tok)).status_code == 403


def test_immediate_deactivation_and_role_change(client: TestClient):
    admin_tok = login_as(client, "sec_admin").json()["access_token"]
    viewer_res = login_as(client, "sec_viewer")
    viewer_tok = viewer_res.json()["access_token"]
    viewer_id = client.get("/api/v1/operator/me", headers=auth_header(viewer_tok)).json()["id"]

    # Promote viewer -> placement_officer; existing token immediately gets approvals:decide permission
    role_res = client.patch(
        f"/api/v1/operator/{viewer_id}/role",
        headers=auth_header(admin_tok),
        json={"role": "placement_officer"},
    )
    assert role_res.status_code == 200
    me_after = client.get("/api/v1/operator/me", headers=auth_header(viewer_tok)).json()
    assert me_after["role"] == "placement_officer"
    assert "approvals:decide" in me_after["permissions"]

    # Deactivate account; existing token immediately rejected with 403
    deact = client.patch(
        f"/api/v1/operator/{viewer_id}/status",
        headers=auth_header(admin_tok),
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert client.get("/api/v1/operator/me", headers=auth_header(viewer_tok)).status_code == 403

    # Restore viewer role & active status for subsequent tests
    client.patch(f"/api/v1/operator/{viewer_id}/role", headers=auth_header(admin_tok), json={"role": "faculty"})
    client.patch(f"/api/v1/operator/{viewer_id}/status", headers=auth_header(admin_tok), json={"is_active": True})


# ── Approval Workflow & Self-Approval Tests ──────────────────────────────────

def test_approval_authorization_and_state_guards(client: TestClient):
    admin_tok = login_as(client, "sec_admin").json()["access_token"]
    reviewer_tok = login_as(client, "sec_reviewer").json()["access_token"]
    analyst_tok = login_as(client, "sec_analyst").json()["access_token"]
    viewer_tok = login_as(client, "sec_viewer").json()["access_token"]
    admin_id = client.get("/api/v1/operator/me", headers=auth_header(admin_tok)).json()["id"]

    # Create a pending approval requested by sec_admin
    db = TestingSessionLocal()
    try:
        log = ActionLog(
            agent_id="ops_bot",
            action="restart_service",
            parameters={"service": "worker"},
            risk_level="medium",
            decision="require_human_approval",
            reason="Requires HITL",
            requested_at=datetime.utcnow(),
            requested_by_operator_id=admin_id,
        )
        db.add(log)
        db.flush()
        pending = PendingApproval(action_log_id=log.id, status="pending")
        db.add(pending)
        db.commit()
        approval_id = pending.id

        # Also create an explicitly blocked action linked to a pending row
        blocked_log = ActionLog(
            agent_id="ops_bot",
            action="execute_bash",
            parameters={"cmd": "rm -rf /"},
            risk_level="high",
            decision="block",
            reason="Deterministic block",
            requested_at=datetime.utcnow(),
        )
        db.add(blocked_log)
        db.flush()
        blocked_pending = PendingApproval(action_log_id=blocked_log.id, status="pending")
        db.add(blocked_pending)
        db.commit()
        blocked_approval_id = blocked_pending.id
    finally:
        db.close()

    # Viewer and Analyst cannot approve
    assert client.post(
        "/api/v1/approve-action",
        headers=auth_header(viewer_tok),
        json={"approval_id": approval_id, "status": "approved"},
    ).status_code == 403
    assert client.post(
        "/api/v1/approve-action",
        headers=auth_header(analyst_tok),
        json={"approval_id": approval_id, "status": "approved"},
    ).status_code == 403

    # Self-approval denied for sec_admin
    assert client.post(
        "/api/v1/approve-action",
        headers=auth_header(admin_tok),
        json={"approval_id": approval_id, "status": "approved"},
    ).status_code == 403

    # Explicitly blocked action cannot be approved even by reviewer
    assert client.post(
        "/api/v1/approve-action",
        headers=auth_header(reviewer_tok),
        json={"approval_id": blocked_approval_id, "status": "approved"},
    ).status_code == 403

    # Reviewer approves cleanly
    ok = client.post(
        "/api/v1/approve-action",
        headers=auth_header(reviewer_tok),
        json={"approval_id": approval_id, "status": "approved"},
    )
    assert ok.status_code == 200
    assert ok.json()["resolution"] == "approved"

    # Duplicate / replayed approval rejected with 409
    dup = client.post(
        "/api/v1/approve-action",
        headers=auth_header(reviewer_tok),
        json={"approval_id": approval_id, "status": "rejected"},
    )
    assert dup.status_code == 409


# ── Audit Chain Verification & Tamper Detection ──────────────────────────────

def test_audit_chain_integrity_and_tamper_detection(client: TestClient):
    db = TestingSessionLocal()
    try:
        report = verify_audit_chain(db)
        assert report["valid"] is True
        assert report["events_checked"] > 0

        # Tamper with one record and confirm detection
        evt = db.query(SecurityEvent).first()
        original_desc = evt.description
        evt.description = "TAMPERED_DESCRIPTION"
        db.commit()

        tampered = verify_audit_chain(db)
        assert tampered["valid"] is False
        assert tampered["first_invalid_event_id"] is not None

        # Restore original description
        evt.description = original_desc
        db.commit()
    finally:
        db.close()
