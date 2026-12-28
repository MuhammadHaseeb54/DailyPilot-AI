from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.modules.reminders.email_adapter import mock_email_adapter
from app.modules.reminders.push_adapter import mock_push_adapter
from tests.conftest import register_and_auth_headers


def test_tc06_tc14_tc15_reminders_quiet_hours_snooze_retry_timezone_and_delete(client: TestClient):
    mock_push_adapter.reset()
    headers, _ = register_and_auth_headers(client, email="rem@daypilot.ai", timezone="UTC")

    # Schedule a task at 14:00 UTC tomorrow (outside default 22:00-07:00 quiet hours)
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date()
    start_dt = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 14, 0, tzinfo=timezone.utc)
    end_dt = start_dt + timedelta(hours=1)

    task = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Submit Lab Report",
            "scheduled_start": start_dt.isoformat(),
            "scheduled_end": end_dt.isoformat(),
        },
    ).json()
    occ_id = task["occurrences"][0]["id"]

    # Create pre_start reminder (15m before -> 13:45 UTC)
    rem_resp = client.post(
        "/api/v1/reminders",
        headers=headers,
        json={
            "occurrence_id": occ_id,
            "reminder_type": "pre_start",
            "offset_minutes": 15,
            "channel": "push",
        },
    )
    assert rem_resp.status_code == 201, rem_resp.text
    rem = rem_resp.json()
    assert len(rem["jobs"]) == 1
    assert rem["jobs"][0]["status"] == "pending"

    # TC-14: Change timezone so 13:45 UTC becomes 22:45 in Asia/Tokyo (inside 22:00-07:00 quiet hours)
    tz_patch = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={"timezone": "Asia/Tokyo"},
    )
    assert tz_patch.status_code == 200
    rems_after_tz = client.get("/api/v1/reminders", headers=headers).json()
    job_after_tz = rems_after_tz[0]["jobs"][0]
    assert job_after_tz["status"] == "deferred_quiet_hours"

    # Switch back to UTC for dispatch & retry testing
    client.patch("/api/v1/users/me", headers=headers, json={"timezone": "UTC"})

    # Simulate notification provider failure -> retry backoff -> eventually fails after max_attempts
    mock_push_adapter.simulate_failure = True
    dispatch_1 = client.post(
        "/api/v1/reminders/dispatch-due",
        headers=headers,
        params={"as_of": (start_dt + timedelta(minutes=1)).isoformat()},
    )
    assert dispatch_1.status_code == 200
    assert dispatch_1.json()["failed"] == 1

    # Recover provider -> dispatch succeeds on retry (TC-06)
    mock_push_adapter.simulate_failure = False
    dispatch_2 = client.post(
        "/api/v1/reminders/dispatch-due",
        headers=headers,
        params={"as_of": (start_dt + timedelta(minutes=10)).isoformat()},
    )
    assert dispatch_2.status_code == 200
    assert dispatch_2.json()["sent"] == 1
    assert len(mock_push_adapter.sent_messages) == 1
    # Generic lockscreen message enabled by default (Section 16.5)
    assert "Submit Lab Report" not in mock_push_adapter.sent_messages[0]["body"]

    # Snooze reminder -> creates new pending job
    snooze_resp = client.post(
        f"/api/v1/reminders/{rem['id']}/snooze",
        headers=headers,
        json={"snooze_minutes": 10},
    )
    assert snooze_resp.status_code == 200
    assert any(j["status"] == "pending" for j in snooze_resp.json()["jobs"])

    # TC-15: Deleting/archiving task cancels related future notification jobs
    del_resp = client.delete(f"/api/v1/tasks/{task['id']}", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["cancelled_notification_jobs"] >= 1


def test_tc07_tc08_tc09_checkins_evidence_and_no_response_policy(client: TestClient):
    headers, _ = register_and_auth_headers(client, email="checkin@daypilot.ai", timezone="UTC")
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date()

    # Task 1: Completed with evidence (TC-07)
    t1 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Finish Algorithm Homework",
            "scheduled_start": f"{tomorrow.isoformat()}T09:00:00Z",
            "scheduled_end": f"{tomorrow.isoformat()}T10:00:00Z",
        },
    ).json()
    occ1 = t1["occurrences"][0]["id"]

    ci1 = client.post(
        f"/api/v1/occurrences/{occ1}/check-ins",
        headers=headers,
        json={"outcome": "completed", "note": "All 5 problems solved"},
    )
    assert ci1.status_code == 201
    assert ci1.json()["outcome"] == "completed"
    assert ci1.json()["completion_percent"] == 100

    # Upload valid evidence -> verification_level upgrades to evidence_attached
    ev_resp = client.post(
        f"/api/v1/check-ins/{ci1.json()['id']}/evidence",
        headers=headers,
        files={"file": ("proof.txt", b"Completed homework proof", "text/plain")},
    )
    assert ev_resp.status_code == 201, ev_resp.text
    assert ev_resp.json()["filename"] == "proof.txt"

    # Malicious / disallowed file type rejected (Section 16.5)
    bad_ev = client.post(
        f"/api/v1/check-ins/{ci1.json()['id']}/evidence",
        headers=headers,
        files={"file": ("malware.exe", b"MZ...", "application/x-msdownload")},
    )
    assert bad_ev.status_code == 400

    # Task 2: Partially completed (TC-08)
    t2 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Draft Research Paper",
            "scheduled_start": f"{tomorrow.isoformat()}T11:00:00Z",
            "scheduled_end": f"{tomorrow.isoformat()}T12:00:00Z",
        },
    ).json()
    occ2 = t2["occurrences"][0]["id"]
    ci2 = client.post(
        f"/api/v1/occurrences/{occ2}/check-ins",
        headers=headers,
        json={
            "outcome": "partially_completed",
            "completion_percent": 60,
            "reason_code": "underestimated_duration",
            "note": "Finished intro and methods",
        },
    )
    assert ci2.status_code == 201
    assert ci2.json()["outcome"] == "partially_completed"
    assert ci2.json()["completion_percent"] == 60

    # Task 3: Missed with reschedule request -> generates recovery proposal (TC-09)
    t3 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "FYP Development Session",
            "scheduled_start": f"{tomorrow.isoformat()}T13:00:00Z",
            "scheduled_end": f"{tomorrow.isoformat()}T14:00:00Z",
        },
    ).json()
    occ3 = t3["occurrences"][0]["id"]
    ci3 = client.post(
        f"/api/v1/occurrences/{occ3}/check-ins",
        headers=headers,
        json={
            "outcome": "missed",
            "reason_code": "unexpected_commitment",
            "note": "Emergency advisor meeting",
            "request_reschedule": True,
        },
    )
    assert ci3.status_code == 201
    assert ci3.json()["outcome"] == "missed"
    assert ci3.json()["reschedule_proposal"] is not None
    assert ci3.json()["reschedule_proposal"]["status"] == "pending"

    # Task 4: Unanswered past task -> marked no_response, NEVER falsely completed (Section 17.1)
    past_start = datetime.now(timezone.utc) - timedelta(hours=4)
    past_end = past_start + timedelta(hours=1)
    t4 = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "Past Unanswered Task",
            "scheduled_start": past_start.isoformat(),
            "scheduled_end": past_end.isoformat(),
        },
    ).json()
    detect = client.post("/api/v1/check-ins/detect-unanswered", headers=headers)
    assert detect.status_code == 200
    assert detect.json()["marked_no_response"] == 1
    occ4_checkins = client.get(
        f"/api/v1/occurrences/{t4['occurrences'][0]['id']}/check-ins", headers=headers
    ).json()
    assert occ4_checkins[0]["outcome"] == "no_response"
    assert occ4_checkins[0]["outcome"] != "completed"


def test_email_channel_reminders_dispatched_to_user_login_email(client: TestClient):
    mock_email_adapter.reset()
    mock_push_adapter.reset()
    headers, _ = register_and_auth_headers(
        client, email="pilot.mail@gmail.com", display_name="Mail Pilot", timezone="UTC"
    )

    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date()
    start_dt = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 15, 0, tzinfo=timezone.utc)
    end_dt = start_dt + timedelta(hours=1)

    # Create task with default email reminder channel
    task = client.post(
        "/api/v1/tasks",
        headers=headers,
        json={
            "title": "FYP Defense Practice",
            "scheduled_start": start_dt.isoformat(),
            "scheduled_end": end_dt.isoformat(),
            "create_default_reminder": True,
            "reminder_channel": "email",
        },
    ).json()
    assert len(task["occurrences"]) == 1

    # Dispatch due reminders -> email sent specifically to logged-in user's email
    dispatch = client.post(
        "/api/v1/reminders/dispatch-due",
        headers=headers,
        params={"as_of": (start_dt + timedelta(minutes=1)).isoformat()},
    )
    assert dispatch.status_code == 200
    assert dispatch.json()["sent"] == 1
    assert dispatch.json()["emails_sent"] == 1
    assert len(mock_email_adapter.sent_emails) == 1
    assert mock_email_adapter.sent_emails[0]["to"] == "pilot.mail@gmail.com"
    assert "FYP Defense Practice" in mock_email_adapter.sent_emails[0]["subject"]

    # Test immediate /reminders/test-email endpoint
    test_mail = client.post("/api/v1/reminders/test-email", headers=headers)
    assert test_mail.status_code == 200
    assert test_mail.json()["success"] is True
    assert test_mail.json()["recipient_email"] == "pilot.mail@gmail.com"
    assert len(mock_email_adapter.sent_emails) == 2
