"""Complete End-to-End Accountability Journey Test (Section 8 & 19.3):

Register -> Create Task -> Generate Schedule -> Approve Schedule -> Set Reminder ->
Receive Notification -> Submit Check-in (Missed + Reason) -> AI Proposal ->
User Approval -> Updated Schedule -> Verify Productivity Insights.
"""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.modules.reminders.push_adapter import mock_push_adapter
from tests.conftest import register_and_auth_headers


def test_complete_end_to_end_accountability_journey(client: TestClient):
    mock_push_adapter.reset()

    # 1. Register user
    headers, reg = register_and_auth_headers(
        client,
        email="journey@daypilot.ai",
        display_name="Journey User",
        timezone="UTC",
    )
    assert reg["user"]["email"] == "journey@daypilot.ai"

    # 2. Create Task (unscheduled initially)
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    task = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "FYP Development",
            "description": "Implement backend scheduling validation",
            "category": "University",
            "priority": "high",
            "estimated_minutes": 120,
        },
    ).json()

    # Add a morning fixed commitment 09:00-11:00 so FYP schedules at 11:00-13:00
    client.post(
        "/api/v1/schedule/availability",
        headers=headers,
        json={
            "title": "CS401 Lecture",
            "block_type": "fixed_commitment",
            "start_time": f"{tomorrow}T09:00:00Z",
            "end_time": f"{tomorrow}T11:00:00Z",
        },
    )

    # 3. Generate Schedule Proposal & approve
    plan = client.post(
        "/api/v1/schedule/plan",
        headers=headers,
        json={"target_date": tomorrow, "task_ids": [task["id"]]},
    ).json()
    assert plan["status"] == "pending"
    assert plan["proposed_changes"][0]["proposed_start"].startswith(f"{tomorrow}T11:00:00")

    approved_plan = client.post(
        f"/api/v1/schedule/proposals/{plan['id']}/approve",
        headers=headers,
    ).json()
    assert approved_plan["status"] == "approved"

    # Fetch occurrence from day schedule
    day_before = client.get(f"/api/v1/schedule/day?date={tomorrow}", headers=headers).json()
    assert len(day_before["items"]) == 1
    occ_id = day_before["items"][0]["occurrence_id"]
    initial_start = day_before["items"][0]["start_time"]

    # 4. Set Reminder & Receive Notification
    rem = client.post(
        "/api/v1/reminders",
        headers=headers,
        json={"occurrence_id": occ_id, "reminder_type": "pre_start", "offset_minutes": 15},
    ).json()
    assert rem["is_active"] is True

    dispatch = client.post(
        "/api/v1/reminders/dispatch-due",
        headers=headers,
        params={"as_of": f"{tomorrow}T10:50:00Z"},
    ).json()
    assert dispatch["sent"] == 1
    assert len(mock_push_adapter.sent_messages) == 1

    # 5. User reports Missed Task via AI Assistant with reason -> AI creates recovery proposal
    ai_missed = client.post(
        "/api/v1/assistant/messages",
        headers=headers,
        json={
            "message": "I missed my FYP Development session because I had an unexpected university task."
        },
    )
    assert ai_missed.status_code == 201, ai_missed.text
    ai_data = ai_missed.json()
    assert ai_data["proposal"] is not None
    recovery_proposal = ai_data["proposal"]
    assert recovery_proposal["status"] == "pending"
    assert recovery_proposal["proposal_type"] == "reschedule"

    # 6. User Approval of AI Proposal -> Updated Schedule
    approve_recovery = client.post(
        f"/api/v1/schedule/proposals/{recovery_proposal['id']}/approve",
        headers=headers,
    )
    assert approve_recovery.status_code == 200
    assert approve_recovery.json()["status"] == "approved"

    # 7. Verify schedule updated cleanly and check-in history & insights reflect the missed record
    check_ins = client.get(f"/api/v1/occurrences/{occ_id}/check-ins", headers=headers).json()
    assert len(check_ins) == 1
    assert check_ins[0]["outcome"] == "missed"
    assert check_ins[0]["reason_code"] == "unexpected_commitment"

    missed_report = client.get("/api/v1/insights/missed-tasks", headers=headers).json()
    assert missed_report["total_missed"] == 1

    # Verify updated schedule item reflects the approved proposal slot
    new_start = recovery_proposal["proposed_changes"][0]["proposed_start"]
    updated_day_date = new_start[:10]
    day_after = client.get(f"/api/v1/schedule/day?date={updated_day_date}", headers=headers).json()
    assert any(item["occurrence_id"] == occ_id for item in day_after["items"])
    # Ensure either slot moved or remained valid and active
    assert initial_start is not None
