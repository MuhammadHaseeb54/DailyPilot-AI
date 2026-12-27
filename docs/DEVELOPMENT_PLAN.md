# DayPilot AI — Phased Development Plan

This plan operationalizes the DayPilot AI Complete Project Documentation (v1.0) into six incremental, testable phases.

## Environment Discovery Summary
- **Workspace**: `d:\University\Development\DailyPilotAI` (initialized fresh git repository)
- **Available local runtime tools**: Python 3.12.9, Node.js v24.17.0, npm 11.13.0, Git
- **Unavailable local services**: Docker, PostgreSQL, Redis are not installed on the local Windows host.
- **Architectural Strategy**:
  - Target **PostgreSQL + Redis + Celery + Expo Push + OpenAI-compatible LLM** as first-class production adapters (with complete Docker Compose manifests and Alembic migrations).
  - Provide clearly documented, mockable local adapters (`SQLite` dialect compatibility for local/CI tests, in-memory rate-limit/broker fallback when Redis is absent, `MockPushNotificationAdapter`, `LocalFallbackLLMAdapter`, and `MockCalendarAdapter`) so every feature and end-to-end test runs deterministically without fabricating external integrations.

## Phase Roadmap

### Phase 1 — Foundation (Vertical Slice)
- Repository layout matching Section 21.1 (`backend/`, `mobile/`, `docs/`, `infrastructure/docker/`).
- FastAPI application skeleton with `/api/v1` prefix, structured JSON logging with secret redaction, rate limiting, and `/health` + `/health/ready` endpoints.
- SQLAlchemy 2.0 models covering all **14 normalized tables** (Section 13.1): `users`, `user_preferences`, `tasks`, `recurrence_rules`, `task_occurrences`, `availability_blocks`, `schedule_items`, `schedule_proposals`, `reminder_rules`, `notification_jobs`, `check_ins`, `evidence_files`, `calendar_connections`, `audit_events` + `revoked_tokens` and `assistant_conversations`/`assistant_messages` for stateful sessions and token revocation.
- Alembic migration setup verified against database upgrade/downgrade.
- Argon2id password hashing, JWT access/refresh tokens with logout revocation, user profile & preferences CRUD, data export & account deletion.
- Mobile Expo + React Native + TypeScript foundation with Expo Router, design system, AuthContext, API client with token refresh, and Login/Register screens.
- Phase 1 unit & API tests.

### Phase 2 — Task Management & Smart Scheduling
- Task CRUD (`/tasks`, `/tasks/today`, `/tasks/upcoming`), categories, priorities (`low|medium|high|urgent`), deadlines, duration estimates, fixed commitment flag, soft-archive/delete (cancelling future jobs).
- Recurrence engine (`daily`, `weekly`, `custom`) generating unique, deduplicated `task_occurrences` and clarifying single vs. series updates.
- Availability blocks CRUD and user working hours/break preferences.
- Deterministic Scheduling Engine (`modules/scheduling/engine.py`): evaluates priority, deadline, duration, fixed commitments, availability windows, buffers/breaks, detects overlaps, explains conflicts when no slot exists.
- Schedule Proposals (`/schedule/day`, `/schedule/plan`, `/schedule/proposals`, `/schedule/proposals/{id}/approve`, `/schedule/proposals/{id}/reject`, `/occurrences/{id}/reschedule-options`) with transactional apply and audit events.
- Mobile Home Dashboard, Tasks, and Smart Schedule screens.
- Phase 2 unit & API tests.

### Phase 3 — Reminder Engine & Accountability System
- Reminder rules CRUD (`/reminders`, `/reminders/{id}/snooze`), notification job creation with unique `idempotency_key`, quiet-hours deferral, timezone recalculation, retry policy, and failure tracking.
- Celery worker & beat task definitions (`workers/celery_app.py`, `workers/tasks.py`) + Expo Push adapter (real HTTP & mockable adapter).
- Accountability check-in endpoints (`/occurrences/{id}/check-ins`, `/check-ins`, `/check-ins/{id}/evidence`), status state machine (`planned`, `in_progress`, `completed`, `partially_completed`, `missed`, `skipped`, `cancelled`, plus explicit `no_response` policy).
- Evidence metadata upload & validated private local storage adapter.
- Missed/partial task adaptive recovery linking check-ins directly to deterministic alternative slot calculation and proposal generation.
- Mobile Check-in modal/flow and reminder management controls.
- Phase 3 unit & integration tests.

### Phase 4 — AI Assistant & Controlled Tool Calling
- Isolated AI Agent module (`modules/assistant/`) with strict boundary: no SQL/shell access, every mutation validated by backend services, schedule changes always produce an unapplied `schedule_proposal` requiring user approval.
- All 8 documented tools (Section 15.5): `create_task`, `list_tasks`, `get_day_schedule`, `propose_schedule`, `reschedule_task`, `apply_schedule_proposal`, `record_check_in`, `get_productivity_insights`.
- OpenAI-compatible LLM adapter + deterministic `LocalFallbackLLMAdapter` (supports multi-task NL extraction, clarifying questions for missing durations, missed-task recovery, and conversational queries even when external LLM API is unavailable).
- Conversation persistence (`/assistant/messages`, `/assistant/conversations`, `/assistant/conversations/{id}`).
- Mobile AI Assistant chat screen with structured proposal cards (Approve / Reject) and quick prompt chips.
- Phase 4 tests (tool calls, prompt injection safety, LLM fallback mode, approval gate).

### Phase 5 — Productivity Analytics, Integrations & Mobile Polish
- Analytics endpoints (`/insights/daily`, `/insights/weekly`, `/insights/completion-rate`, `/insights/missed-tasks`) distinguishing `completed`, `completed_with_evidence`, `partially_completed`, `missed`, `skipped`, and `no_response`, with reason breakdowns, streak tracking, and actionable behavioral insights.
- Encrypted Calendar Connections API (`/integrations/calendar`) with mockable sync adapter and error/retry flow.
- Mobile Analytics screen, Profile & Settings screen (preferences, quiet hours, timezone update, push token registration, calendar mock integration, JSON data export, account deletion), and offline caching + mutation queue with explicit offline/error/loading/empty states.
- Phase 5 tests.

### Phase 6 — End-to-End QA, Security Hardening & Handover Deliverables
- Automated tests covering TC-01 through TC-15 plus complete E2E journey (`Register -> Create Task -> Generate Schedule -> Receive Reminder -> Submit Check-in -> Missed Task -> AI Proposal -> User Approval -> Updated Schedule`), timezone recalculation, recurring tasks, notification failures, offline queue, and authorization/rate-limiting security checks.
- Mobile TypeScript typecheck and Jest component/service tests.
- OpenAPI specification export (`docs/api/openapi.json`).
- Editable Mermaid diagrams A1–A9 + ERD in `docs/diagrams/`.
- Complete README, architecture docs, deployment & backup/restore guide, and final progress & known-limitations report.
