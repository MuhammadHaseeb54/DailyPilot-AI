from fastapi.testclient import TestClient

from app.core.logging import redact_value
from app.core.security import decrypt_secret, encrypt_secret, hash_password, verify_password
from tests.conftest import register_and_auth_headers


def test_health_and_readiness(client: TestClient):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert "database" in ready.json()


def test_security_helpers_argon2_encryption_and_redaction():
    hashed = hash_password("SecretPass!2026")
    assert hashed.startswith("$argon2")
    assert verify_password("SecretPass!2026", hashed)
    assert not verify_password("WrongPass", hashed)

    cipher = encrypt_secret("oauth-token-xyz")
    assert cipher != "oauth-token-xyz"
    assert decrypt_secret(cipher) == "oauth-token-xyz"

    redacted = redact_value("payload", {"password": "abc", "authorization": "Bearer secret123", "ok": 1})
    assert redacted["password"] == "[REDACTED]"
    assert redacted["authorization"] == "[REDACTED]"
    assert redacted["ok"] == 1


def test_tc01_tc02_auth_register_login_refresh_logout(client: TestClient):
    headers, reg_data = register_and_auth_headers(
        client, email="student@daypilot.ai", display_name="Student One", timezone="Asia/Karachi"
    )
    assert reg_data["user"]["email"] == "student@daypilot.ai"
    assert reg_data["user"]["timezone"] == "Asia/Karachi"

    # Duplicate registration rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "student@daypilot.ai",
            "password": "StrongPass123!",
            "display_name": "Dup",
            "timezone": "UTC",
        },
    )
    assert dup.status_code == 409

    # Login with valid credentials
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "student@daypilot.ai", "password": "StrongPass123!"},
    )
    assert login_resp.status_code == 200
    tokens = login_resp.json()

    # Login with wrong password
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "student@daypilot.ai", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # Refresh rotates token
    ref_resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert ref_resp.status_code == 200
    new_tokens = ref_resp.json()
    assert new_tokens["access_token"] != tokens["access_token"]

    # Reusing rotated refresh token fails
    reuse_resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert reuse_resp.status_code == 401

    # Logout revokes access token
    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {new_tokens['access_token']}"},
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert logout_resp.status_code == 200

    revoked_me = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {new_tokens['access_token']}"},
    )
    assert revoked_me.status_code == 401


def test_user_profile_preferences_export_and_delete(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="exportuser@daypilot.ai")

    me_resp = client.get("/api/v1/users/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["preferences"]["workday_start"] == "09:00"

    patch_resp = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={
            "display_name": "Updated Pilot",
            "timezone": "America/New_York",
            "workday_start": "08:30",
            "workday_end": "17:30",
            "quiet_hours_start": "23:00",
            "quiet_hours_end": "06:30",
            "break_buffer_minutes": 10,
        },
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["display_name"] == "Updated Pilot"
    assert updated["timezone"] == "America/New_York"
    assert updated["preferences"]["workday_start"] == "08:30"

    export_resp = client.get("/api/v1/users/me/export", headers=headers)
    assert export_resp.status_code == 200
    exported = export_resp.json()
    assert exported["user"]["email"] == "exportuser@daypilot.ai"
    assert "tasks" in exported and "check_ins" in exported

    del_resp = client.delete("/api/v1/users/me", headers=headers)
    assert del_resp.status_code == 200

    after_del = client.get("/api/v1/users/me", headers=headers)
    assert after_del.status_code == 401
