from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient

from tests.conftest import register_and_auth_headers


def test_tc03_task_crud_and_br02_validation(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="tasks@daypilot.ai")

    # BR-02: end <= start rejected
    bad = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Invalid window task",
            "scheduled_start": "2026-12-28T11:00:00Z",
            "scheduled_end": "2026-12-28T10:00:00Z",
        },
    )
    assert bad.status_code == 422

    # Valid task creation
    create_resp = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Study Machine Learning",
            "description": "Chapter 4 gradient descent",
            "category": "Study",
            "priority": "high",
            "estimated_minutes": 90,
            "due_at": "2026-12-30T18:00:00Z",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    task = create_resp.json()
    assert task["title"] == "Study Machine Learning"
    assert task["priority"] == "high"

    # List & filter
    list_resp = client.get("/api/v1/tasks?priority=high&search=Machine", headers=headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    # Patch
    patch_resp = client.patch(
        f"/api/v1/tasks/{task['id']}",
        headers=headers,
        json={"priority": "urgent", "estimated_minutes": 120},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["priority"] == "urgent"

    # Archive / delete
    del_resp = client.delete(f"/api/v1/tasks/{task['id']}", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "archived"

    list_after = client.get("/api/v1/tasks", headers=headers)
    assert len(list_after.json()) == 0


def test_tc04_recurring_task_unique_occurrences_and_single_scope_update(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="rec@daypilot.ai", timezone="UTC")

    resp = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Morning Workout",
            "category": "Health",
            "priority": "medium",
            "estimated_minutes": 45,
            "scheduled_start": "2026-12-28T07:00:00Z",
            "recurrence": {
                "frequency": "daily",
                "interval": 1,
                "max_occurrences": 5,
            },
        },
    )
    assert resp.status_code == 201, resp.text
    task = resp.json()
    occs = task["occurrences"]
    assert len(occs) == 5
    keys = {o["occurrence_key"] for o in occs}
    assert len(keys) == 5  # BR-04 unique occurrences

    # Single-occurrence update does not alter other occurrences
    first_occ_id = occs[0]["id"]
    second_occ_start = occs[1]["scheduled_start"]
    patch_single = client.patch(
        f"/api/v1/tasks/{task['id']}",
        headers=headers,
        json={
            "update_scope": "single",
            "occurrence_id": first_occ_id,
            "scheduled_start": "2026-12-28T08:00:00Z",
            "scheduled_end": "2026-12-28T08:45:00Z",
        },
    )
    assert patch_single.status_code == 200
    updated_occs = {o["id"]: o for o in patch_single.json()["occurrences"]}
    assert updated_occs[first_occ_id]["scheduled_start"].startswith("2026-12-28T08:00:00")
    assert updated_occs[occs[1]["id"]]["scheduled_start"] == second_occ_start


def test_tc05_overlap_detection_and_smart_scheduling_with_fixed_commitments(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="sched@daypilot.ai", timezone="UTC")
    target = "2026-12-29"

    # Add a fixed commitment 10:00 - 11:00
    av = client.post(
        "/api/v1/schedule/availability",
        headers=headers,
        json={
            "title": "University Lecture",
            "block_type": "fixed_commitment",
            "start_time": f"{target}T10:00:00Z",
            "end_time": f"{target}T11:00:00Z",
        },
    )
    assert av.status_code == 201

    # Add two overlapping tasks manually to verify TC-05 conflict detection
    t1 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Overlapping A",
            "scheduled_start": f"{target}T13:00:00Z",
            "scheduled_end": f"{target}T14:30:00Z",
        },
    )
    t2 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Overlapping B",
            "scheduled_start": f"{target}T14:00:00Z",
            "scheduled_end": f"{target}T15:00:00Z",
        },
    )
    assert t1.status_code == 201 and t2.status_code == 201

    day = client.get(f"/api/v1/schedule/day?date={target}", headers=headers)
    assert day.status_code == 200
    day_data = day.json()
    assert any(c["conflict_type"] == "overlap" for c in day_data["conflicts"])

    # Now create two unscheduled tasks (urgent + low) and run deterministic planner
    t_low = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={"title": "Low priority reading", "priority": "low", "estimated_minutes": 45},
    ).json()
    t_urgent = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={"title": "Urgent FYP Milestone", "priority": "urgent", "estimated_minutes": 60},
    ).json()

    plan_resp = client.post(
        "/api/v1/schedule/plan",
        headers=headers,
        json={"target_date": target, "task_ids": [t_low["id"], t_urgent["id"]]},
    )
    assert plan_resp.status_code == 201, plan_resp.text
    proposal = plan_resp.json()
    assert proposal["status"] == "pending"
    assert len(proposal["proposed_changes"]) == 2
    # Urgent task should be scheduled first at 09:00-10:00 (avoiding 10:00-11:00 fixed commitment)
    first_change = proposal["proposed_changes"][0]
    second_change = proposal["proposed_changes"][1]
    assert first_change["task_id"] == t_urgent["id"]
    assert first_change["proposed_start"].startswith(f"{target}T09:00:00")
    assert second_change["task_id"] == t_low["id"]
    assert second_change["proposed_start"].startswith(f"{target}T11:00:00")

    # Approve proposal
    approve = client.post(
        f"/api/v1/schedule/proposals/{proposal['id']}/approve",
        headers=headers,
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "approved"

    # Day schedule now contains both newly scheduled tasks
    day_after = client.get(f"/api/v1/schedule/day?date={target}", headers=headers).json()
    titles = [item["task_title"] for item in day_after["items"]]
    assert "Urgent FYP Milestone" in titles
    assert "Low priority reading" in titles


def test_tc10_tc11_reschedule_options_and_reject_preserves_schedule(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="reject@daypilot.ai", timezone="UTC")
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()

    created = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Deep Learning Session",
            "estimated_minutes": 60,
            "scheduled_start": f"{tomorrow}T11:00:00Z",
            "scheduled_end": f"{tomorrow}T12:00:00Z",
        },
    ).json()
    occ_id = created["occurrences"][0]["id"]
    original_start = created["occurrences"][0]["scheduled_start"]

    # Request reschedule options + create proposal
    opts_resp = client.post(
        f"/api/v1/occurrences/{occ_id}/reschedule-options",
        headers=headers,
        json={"preferred_date": tomorrow, "create_proposal": True},
    )
    assert opts_resp.status_code == 200
    opts = opts_resp.json()
    assert len(opts["candidate_slots"]) >= 1
    assert opts["proposal"] is not None
    prop_id = opts["proposal"]["id"]

    # TC-11: Reject proposal -> original schedule preserved
    rej = client.post(f"/api/v1/schedule/proposals/{prop_id}/reject", headers=headers)
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    task_check = client.get(f"/api/v1/tasks/{created['id']}", headers=headers).json()
    assert task_check["occurrences"][0]["scheduled_start"] == original_start


def test_tc12_unauthorized_cross_user_access_denied(client: TestClient):
    headers_a, _ = register_and_auth_headers(client, email="usera@daypilot.ai")
    headers_b, _ = register_and_auth_headers(client, email="userb@daypilot.ai")

    task_a = client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={"title": "Private User A Task"},
    ).json()

    resp = client.get(f"/api/v1/tasks/{task_a['id']}", headers=headers_b)
    assert resp.status_code == 403

    patch_resp = client.patch(
        f"/api/v1/tasks/{task_a['id']}",
        headers=headers_b,
        json={"title": "Hacked"},
    )
    assert patch_resp.status_code == 403


def test_insufficient_time_conflict_explained_not_forced(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="full@daypilot.ai", timezone="UTC")
    target = date(2026, 12, 30).isoformat()

    # Block entire workday 09:00-18:00
    client.post(
        "/api/v1/schedule/availability",
        headers=headers,
        json={
            "title": "All-day Hackathon",
            "block_type": "fixed_commitment",
            "start_time": f"{target}T09:00:00Z",
            "end_time": f"{target}T18:00:00Z",
        },
    )
    t = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={"title": "Write Thesis", "estimated_minutes": 120},
    ).json()

    plan = client.post(
        "/api/v1/schedule/plan",
        headers=headers,
        json={"target_date": target, "task_ids": [t["id"]]},
    ).json()
    assert len(plan["proposed_changes"]) == 0
    assert any(c["conflict_type"] == "insufficient_time" for c in plan["conflicts"])
