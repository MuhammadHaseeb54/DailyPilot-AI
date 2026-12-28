# DayPilot AI — Personal AI Daily Planner & Accountability Agent

> **Plan → Remind → Verify → Analyze → Adapt → Improve**

### Live Production Deployment (Vercel + Neon Postgres)
- **Live App (Frontend):** https://dailypilot-ai-frontend.vercel.app
- **Live Backend API:** https://dailypilot-ai-backend.vercel.app
- **Live Swagger / OpenAPI Docs:** https://dailypilot-ai-backend.vercel.app/docs

DayPilot AI is an intelligent full-stack mobile productivity and accountability application built with **React Native (Expo + TypeScript)**, **FastAPI (Python)**, **PostgreSQL**, **Redis + Celery**, a **Deterministic Smart Scheduling Engine**, and a **Controlled Tool-Calling AI Assistant**.

## Core Capabilities
- **Task & Recurrence Management**: Full CRUD, priorities (`low|medium|high|urgent`), categories, deadlines, duration estimates, fixed commitments, daily/weekly/custom recurrence generating unique occurrences, and single vs. all-future editing.
- **Deterministic Smart Scheduling**: Evaluates priorities, deadlines, durations, working hours, break buffers, and fixed commitments; detects schedule conflicts; explains unschedulable tasks without forcing unrealistic timelines; enforces explicit user approval via `ScheduleProposal`.
- **Reliable Reminder Engine**: Idempotent notification jobs (`idempotency_key`), quiet-hours deferral, snoozing, timezone-change recalculation, exponential retry backoff, privacy-safe generic lock-screen text by default, Celery Beat scheduling, and an Expo Push adapter (with mockable local/test mode).
- **Accountability Check-ins**: Records `completed`, `partially_completed`, `missed`, `skipped`, and explicit `no_response` (never falsely marking unanswered tasks completed), collects missed-task reasons, supports MIME/size-validated evidence uploads, and generates validated alternative slot proposals.
- **Controlled AI Assistant**: Strictly separated from the scheduling engine with 8 backend-validated tools (`create_task`, `list_tasks`, `get_day_schedule`, `propose_schedule`, `reschedule_task`, `apply_schedule_proposal`, `record_check_in`, `get_productivity_insights`), natural-language multi-task extraction with clarifying questions, prompt-injection safeguards, OpenAI-compatible LLM adapter, and deterministic offline-safe fallback.
- **Productivity Analytics**: Daily/weekly completion rates, verification breakdown, consistency streak, missed-task reason distribution, and actionable recommendations.
- **Security & Privacy**: Argon2id password hashing, JWT access/refresh token rotation + logout revocation, server-side ownership enforcement, sliding-window rate limiting, Fernet-encrypted integration tokens, redacted JSON logs, JSON data export, and full account deletion.

## Repository Structure
```text
DailyPilotAI/
├── backend/                  # FastAPI + SQLAlchemy 2.0 + Alembic + Celery + Pytest
│   ├── app/
│   │   ├── api/v1/           # Versioned /api/v1 router
│   │   ├── core/             # Config, Argon2id/JWT/Fernet security, rate limit, audit, logging
│   │   ├── database/         # 14 core tables + auth revocation & assistant history
│   │   ├── modules/          # auth, users, tasks, scheduling, reminders, checkins, assistant, insights, integrations
│   │   └── workers/          # Celery app & Beat tasks
│   ├── migrations/           # Alembic migrations
│   └── tests/                # Unit, API, security, and E2E journey tests
├── mobile/                   # React Native + Expo Router + TypeScript + Jest
│   ├── app/                  # login, register, (tabs)/[home,tasks,schedule,assistant,profile], analytics, checkin/[occurrenceId]
│   ├── src/                  # components, context, services (apiClient, offlineQueue, notifications), theme, types
│   └── __tests__/            # Offline cache, mutation queue, and JWT refresh tests
├── infrastructure/docker/    # Dockerfile.backend & docker-compose.yml (Postgres, Redis, API, Celery)
├── docs/                     # Architecture, Mermaid diagrams (A1-A9 + ERD), OpenAPI JSON, Deployment, Handover
└── .env.example              # Environment configuration template
```

## Quick Start

### 1. Run Backend Locally
```bash
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
- Swagger / OpenAPI UI: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

### 2. Run Mobile App Locally
```bash
cd mobile
npm install --legacy-peer-deps
npm start
```

### 3. Run Full Stack with Docker Compose
```bash
cp .env.example .env
docker compose -f infrastructure/docker/docker-compose.yml up -d --build
```

## Running Tests & Quality Checks
```bash
# Backend tests & lint
cd backend
pytest -v
ruff check app tests

# Mobile TypeScript check & Jest tests
cd mobile
npm run typecheck
npm test
```

## Documentation Index
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
- [Architecture & Security](docs/architecture/ARCHITECTURE.md)
- [System Diagrams A1–A9 & ERD](docs/diagrams/SYSTEM_DIAGRAMS.md)
- [OpenAPI Specification](docs/api/openapi.json)
- [Deployment, Backup & Operations](docs/DEPLOYMENT_AND_OPERATIONS.md)
- [Handover & Traceability Matrix](docs/HANDOVER.md)
- [Progress & Known Limitations](docs/PROGRESS_AND_LIMITATIONS.md)
