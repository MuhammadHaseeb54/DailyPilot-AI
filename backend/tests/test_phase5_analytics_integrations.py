from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from tests.conftest import register_and_auth_headers


def test_daily_weekly_completion_and_missed_analytics(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="insights@daypilot.ai", timezone="UTC")
    today = datetime.now(timezone.utc).date()

    # Create 3 tasks scheduled today: 1 completed, 1 partial, 1 missed
    t1 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Morning Review",
            "scheduled_start": f"{today.isoformat()}T09:00:00Z",
            "scheduled_end": f"{today.isoformat()}T09:30:00Z",
        },
    ).json()
    t2 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Backend Refactor",
            "scheduled_start": f"{today.isoformat()}T10:00:00Z",
            "scheduled_end": f"{today.isoformat()}T11:00:00Z",
        },
    ).json()
    t3 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Thesis Writing",
            "scheduled_start": f"{today.isoformat()}T14:00:00Z",
            "scheduled_end": f"{today.isoformat()}T15:00:00Z",
        },
    ).json()

    client.post(
        f"/api/v1/occurrences/{t1['occurrences'][0]['id']}/check-ins",
        headers=headers,
        json={"outcome": "completed"},
    )
    client.post(
        f"/api/v1/occurrences/{t2['occurrences'][0]['id']}/check-ins",
        headers=headers,
        json={"outcome": "partially_completed", "reason_code": "underestimated_duration"},
    )
    client.post(
        f"/api/v1/occurrences/{t3['occurrences'][0]['id']}/check-ins",
        headers=headers,
        json={"outcome": "missed", "reason_code": "unexpected_commitment"},
    )

    daily = client.get(f"/api/v1/insights/daily?date={today.isoformat()}", headers=headers)
    assert daily.status_code == 200
    d_data = daily.json()
    assert d_data["total_scheduled"] == 3
    assert d_data["completed_count"] == 1
    assert d_data["partial_count"] == 1
    assert d_data["missed_count"] == 1
    assert d_data["completion_rate"] == 33.3
    assert len(d_data["recommendations"]) >= 1

    weekly = client.get("/api/v1/insights/weekly", headers=headers)
    assert weekly.status_code == 200
    w_data = weekly.json()
    assert w_data["total_completed"] == 1
    assert w_data["consistency_streak_days"] >= 1
    assert len(w_data["daily_trends"]) == 7

    comp = client.get("/api/v1/insights/completion-rate?days=7", headers=headers)
    assert comp.status_code == 200
    assert comp.json()["completed_total"] == 1

    missed = client.get("/api/v1/insights/missed-tasks?days=30", headers=headers)
    assert missed.status_code == 200
    assert missed.json()["total_missed"] == 1
    assert len(missed.json()["reason_distribution"]) >= 1


def test_calendar_connection_encrypt_sync_failure_retry_and_disconnect(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="cal@daypilot.ai", timezone="UTC")

    conn = client.post(
        "/api/v1/integrations/calendar/connect",
        headers=headers,
        json={
            "provider": "google",
            "external_account_email": "pilot@gmail.com",
            "access_token": "mock-oauth-access-token-123",
            "refresh_token": "mock-oauth-refresh-token-456",
        },
    )
    assert conn.status_code == 201
    assert conn.json()["status"] == "connected"

    # Simulated failure (Section 17 edge case)
    fail_sync = client.post(
        "/api/v1/integrations/calendar/google/sync",
        headers=headers,
        json={"simulate_failure": True},
    )
    assert fail_sync.status_code == 502

    # Retry succeeds and imports busy availability block
    ok_sync = client.post(
        "/api/v1/integrations/calendar/google/sync",
        headers=headers,
        json={"simulate_failure": False},
    )
    assert ok_sync.status_code == 200
    assert ok_sync.json()["imported_busy_blocks"] == 1

    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    day = client.get(f"/api/v1/schedule/day?date={tomorrow}", headers=headers).json()
    assert len(day["availability_blocks"]) == 1

    # Disconnect
    disc = client.delete("/api/v1/integrations/calendar/google", headers=headers)
    assert disc.status_code == 200
    assert disc.json()["status"] == "disconnected"
