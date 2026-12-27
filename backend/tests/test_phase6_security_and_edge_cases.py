from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.rate_limit import rate_limiter
from tests.conftest import register_and_auth_headers


def test_auth_login_rate_limiting_returns_429(client: TestClient):
    rate_limiter.reset()
    register_and_auth_headers(client, email="ratelimit@daypilot.ai")
    rate_limiter.reset()

    limit = get_settings().RATE_LIMIT_AUTH_PER_MINUTE
    statuses = []
    for _ in range(limit + 2):
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "ratelimit@daypilot.ai", "password": "WrongPassword!"},
        )
        statuses.append(resp.status_code)

    assert statuses[:limit] == [401] * limit
    assert 429 in statuses[limit:]


def test_cross_user_isolation_across_proposals_reminders_and_checkins(client: TestClient):
    headers_a, _ = register_and_auth_headers(client, email="iso_a@daypilot.ai")
    headers_b, _ = register_and_auth_headers(client, email="iso_b@daypilot.ai")

    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    task_a = client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={
            "title": "Confidential Strategy",
            "scheduled_start": f"{tomorrow}T10:00:00Z",
            "scheduled_end": f"{tomorrow}T11:00:00Z",
        },
    ).json()
    occ_a = task_a["occurrences"][0]["id"]

    rem_a = client.post(
        "/api/v1/reminders",
        headers=headers_a,
        json={"occurrence_id": occ_a, "offset_minutes": 15},
    ).json()

    # User B cannot access/mutate User A's reminder, check-in, or reschedule options
    assert (
        client.patch(
            f"/api/v1/reminders/{rem_a['id']}",
            headers=headers_b,
            json={"offset_minutes": 5},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/occurrences/{occ_a}/check-ins",
            headers=headers_b,
            json={"outcome": "completed"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/occurrences/{occ_a}/reschedule-options",
            headers=headers_b,
            json={"create_proposal": True},
        ).status_code
        == 403
    )

    # User A creates a proposal; User B cannot approve or reject it
    prop_a = client.post(
        f"/api/v1/occurrences/{occ_a}/reschedule-options",
        headers=headers_a,
        json={"preferred_date": tomorrow, "create_proposal": True},
    ).json()["proposal"]
    assert prop_a is not None
    assert (
        client.post(
            f"/api/v1/schedule/proposals/{prop_a['id']}/approve",
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/schedule/proposals/{prop_a['id']}/reject",
            headers=headers_b,
        ).status_code
        == 403
    )
