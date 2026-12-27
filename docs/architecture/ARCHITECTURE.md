# DayPilot AI — System Architecture & Security Design

## 1. Modular Monolith Architecture
DayPilot AI follows Section 11.3 of the project blueprint: a cleanly separated modular monolith so domain boundaries stay crisp without premature microservice overhead.

| Module | Path | Responsibilities |
|---|---|---|
| Core | `backend/app/core/` | Config (`pydantic-settings`), Argon2id + JWT + Fernet encryption, structured redacted JSON logging, rate limiting, exception formatting, audit helper |
| Database | `backend/app/database/` | SQLAlchemy 2.0 ORM models (all 14 required tables + `revoked_tokens` & assistant history), PostgreSQL/SQLite platform-independent types (`GUID`, `UTCDateTime`, `JSONType`), Alembic migrations |
| Auth | `backend/app/modules/auth/` | Register, login, refresh token rotation, logout revocation, bearer dependency |
| Users | `backend/app/modules/users/` | Profile & preferences CRUD, timezone recalculation trigger, JSON data export, account deletion |
| Tasks | `backend/app/modules/tasks/` | Task CRUD, priorities/categories/deadlines, daily/weekly/custom recurrence engine, single vs. all_future scope updates, cancellation of future jobs on delete/archive |
| Scheduling | `backend/app/modules/scheduling/` | **Pure deterministic scheduling engine** (`engine.py`), availability blocks, overlap detection, break buffers, fixed commitment protection (BR-03), pending proposals + transactional approve/reject |
| Reminders | `backend/app/modules/reminders/` | Reminder rules, unique `idempotency_key` jobs (BR-05), quiet-hours deferral (BR-10), snoozing, timezone recalculation (TC-14), retry backoff, mockable Expo Push adapter |
| Check-ins | `backend/app/modules/checkins/` | Task verification (`completed`, `partially_completed`, `missed`, `skipped`, `no_response`), reason codes, MIME/size-validated evidence uploads, grace-window unanswered detection |
| AI Assistant | `backend/app/modules/assistant/` | Isolated agent layer with 8 controlled tools, prompt-injection guard, OpenAI-compatible adapter + deterministic local fallback adapter, conversation persistence |
| Insights | `backend/app/modules/insights/` | Daily/weekly reports, completion rates, outcome verification breakdown, consistency streaks, missed-task reason analytics, behavioral recommendations |
| Integrations | `backend/app/modules/integrations/` | Fernet-encrypted external calendar tokens + mockable sync adapter with retry handling |
| Workers | `backend/app/workers/` | Celery app + Celery Beat periodic tasks (`dispatch_due_reminders_task`, `detect_unanswered_checkins_task`) |

## 2. Separation of AI and Deterministic Scheduling
- The AI Assistant **never** executes raw SQL, shell commands, or direct schedule table updates.
- Every AI action passes through `execute_controlled_tool()` in `backend/app/modules/assistant/tools.py`, scoped strictly to the authenticated `user`.
- Schedule generation (`propose_schedule`) and missed-task recovery (`reschedule_task`) invoke the deterministic engine and create a `pending` `ScheduleProposal`.
- `apply_schedule_proposal` refuses execution unless `user_confirmed=True` and re-runs `validate_proposed_changes_against_fixed()` inside the backend transaction before persisting changes.

## 3. Security Controls Implemented
- **Password Hashing**: Argon2id (`argon2-cffi`, memory 64 MiB, time cost 2, parallelism 2).
- **Session Management**: Short-lived JWT access tokens + rotating refresh tokens; logout revokes JTIs in `revoked_tokens`.
- **Authorization**: Every entity lookup validates `entity.user_id == current_user.id` and returns `403 Forbidden` on cross-user access attempts.
- **Rate Limiting**: Sliding-window rate limiter (Redis-backed when configured, in-memory fallback locally) on authentication endpoints.
- **Secret Protection**: External OAuth tokens encrypted at rest via Fernet; structured logs automatically redact `password`, `token`, `authorization`, `api_key`, `description`, and `notes`.
- **Notification Privacy**: Generic lock-screen notification copy enabled by default (`generic_lockscreen_notifications=True`).
- **Evidence Validation**: Allow-listed MIME types (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`), 5 MiB max size, filename sanitization, and SHA-256 checksums.
- **User Data Rights**: Full JSON export (`GET /api/v1/users/me/export`) and cascading account deletion (`DELETE /api/v1/users/me`).

## 4. Documented Mockable Adapters
| Adapter | Production Mode | Local / Test Mockable Mode |
|---|---|---|
| Database | `postgresql+psycopg://...` (PostgreSQL 16 via Docker) | `sqlite:///./daypilot_dev.db` / `:memory:` |
| Broker / Rate Limit | Redis 7 + Celery worker & beat | `USE_IN_MEMORY_BROKER=true` (in-memory sliding window & eager Celery) |
| LLM Provider | `AI_PROVIDER_MODE=openai` + `AI_PROVIDER_API_KEY` | `LocalFallbackLLMAdapter` (auto-selected when key absent or remote errors) |
| Push Notifications | `PUSH_PROVIDER_MODE=expo` (Expo Push API) | `MockPushNotificationAdapter` (in-memory capture & failure injection) |
| Calendar Sync | `CALENDAR_PROVIDER_MODE=google` | `MockCalendarAdapter` (deterministic busy block import & failure simulation) |
