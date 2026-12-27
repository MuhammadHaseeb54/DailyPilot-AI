# DayPilot AI — System Diagrams (Appendix A: A1–A9 & Database ERD)

All diagrams below reflect the implemented DayPilot AI architecture.

## A1 — System Context Diagram

```mermaid
flowchart TD
    User["Individual User (Mobile App)"] -->|"Tasks, schedules, check-ins, AI chat"| Mobile["DayPilot AI Mobile App (React Native + Expo)"]
    Mobile -->|"HTTPS REST + JWT (/api/v1)"| API["FastAPI Backend (Modular Monolith)"]
    API -->|"SQLAlchemy + Alembic"| DB[("PostgreSQL Database")]
    API -->|"Celery Tasks / Rate Limits"| Redis[("Redis Broker & Cache")]
    API -->|"Controlled Tool Calling"| LLM["LLM Provider Adapter (OpenAI-Compatible / Local Fallback)"]
    API -->|"Push Tickets"| Push["Expo Push Adapter (Expo API / Mock Adapter)"]
    API -->|"Encrypted OAuth Sync"| Cal["External Calendar Adapter (Google / Mock Adapter)"]
```

## A2 — High-Level System Architecture

```mermaid
flowchart TB
    subgraph Mobile["Mobile Application (React Native + Expo + TypeScript)"]
        UI["Screens: Home, Tasks, Schedule, AI Chat, Check-in, Analytics, Profile"]
        Offline["Offline Cache & Mutation Queue (AsyncStorage)"]
        ExpoNotif["Expo Notifications"]
    end

    subgraph Backend["FastAPI Modular Monolith (/api/v1)"]
        Auth["Auth & Users Module (Argon2id + JWT + Revocation)"]
        Tasks["Task & Recurrence Module"]
        Sched["Deterministic Smart Scheduling Engine"]
        Rem["Reminder Engine (Quiet Hours + Idempotency)"]
        CheckIn["Accountability Check-ins & Evidence"]
        Agent["AI Assistant Module (8 Controlled Tools)"]
        Insights["Productivity Analytics Module"]
        CalMod["Calendar Integration Adapter"]
    end

    subgraph Workers["Background Processing"]
        CeleryW["Celery Worker"]
        CeleryB["Celery Beat (1m Reminder Dispatch / 5m No-Response Check)"]
        Redis[("Redis")]
    end

    subgraph Data["Persistence & External Services"]
        PG[("PostgreSQL (14 Core Tables + Auth/Chat)")]
        Storage["Private Evidence Storage"]
        Ext["LLM API / Expo Push / Calendar"]
    end

    UI --> Offline
    Offline --> Backend
    Agent -->|"Validated Calls Only"| Tasks
    Agent -->|"Proposal Only (No Direct Apply)"| Sched
    Agent --> CheckIn
    Agent --> Insights
    Rem --> CeleryW
    CeleryB --> Redis --> CeleryW
    Backend --> PG
    CheckIn --> Storage
    Backend --> Ext
```

## A3 — User Use Cases

```mermaid
flowchart LR
    Actor["Individual User"]
    Actor --> UC1["Register / Log In / Refresh / Logout"]
    Actor --> UC2["Manage Tasks, Priorities & Recurrence"]
    Actor --> UC3["Generate & Review Daily Smart Schedule"]
    Actor --> UC4["Receive Reminders & Snooze"]
    Actor --> UC5["Submit Task Completion Check-in & Evidence"]
    Actor --> UC6["Explain Missed Tasks & Approve Reschedule Proposals"]
    Actor --> UC7["Chat with AI Productivity Assistant"]
    Actor --> UC8["View Daily & Weekly Productivity Analytics"]
    Actor --> UC9["Configure Preferences, Quiet Hours, Export & Delete Data"]
```

## A4 — Adaptive Scheduling Activity Diagram

```mermaid
flowchart TD
    Start["Task Scheduled Window Ends"] --> CheckIn["User Submits Check-in (Missed / Partially Completed)"]
    CheckIn --> Reason["Record Reason Code & Optional Note"]
    Reason --> Inspect["Deterministic Engine Inspects Remaining Working Hours, Fixed Commitments & Breaks"]
    Inspect --> Free{"Valid Conflict-Free Slot Available?"}
    Free -->|"Yes"| Propose["Create PENDING Schedule Proposal"]
    Free -->|"No"| Conflict["Explain Conflict (insufficient_time) & Ask User to Adjust Priorities"]
    Propose --> Approval{"User Approves Proposal?"}
    Approval -->|"Yes"| Apply["Transactional Update: TaskOccurrence + ScheduleItem + Recalculate Reminders + AuditEvent"]
    Approval -->|"No"| Keep["Mark Proposal Rejected & Preserve Existing Schedule"]
    Apply --> End["End"]
    Keep --> End
    Conflict --> End
```

## A5 — Sequence Diagram: Task Rescheduling

```mermaid
sequenceDiagram
    participant U as Mobile User
    participant API as FastAPI API
    participant AI as AI Assistant
    participant ENG as Deterministic Scheduler
    participant DB as PostgreSQL

    U->>API: POST /api/v1/assistant/messages ("Missed FYP session")
    API->>AI: run_turn(user, message)
    AI->>API: execute_controlled_tool("record_check_in", missed + request_reschedule)
    API->>DB: Insert CheckIn & update TaskOccurrence
    API->>ENG: find_reschedule_options(occurrence_id)
    ENG->>DB: Query ScheduleItems + AvailabilityBlocks + Preferences
    ENG-->>API: Ranked conflict-free slots
    API->>DB: Insert ScheduleProposal (status=pending)
    API-->>U: Assistant reply + ProposalCard (Approve / Reject)
    U->>API: POST /api/v1/schedule/proposals/{id}/approve
    API->>ENG: validate_proposed_changes_against_fixed()
    API->>DB: Transactionally update ScheduleItem, TaskOccurrence, ReminderJobs, AuditEvent
    API-->>U: 200 OK (proposal status=approved)
```

## A6 — Deployment Topology

```mermaid
flowchart LR
    Mobile["Android / iOS App (Expo EAS)"] -->|HTTPS| Proxy["HTTPS Reverse Proxy / Ingress"]
    Proxy --> FastAPI["Docker: FastAPI Backend (Uvicorn)"]
    FastAPI --> PG[("Docker / Managed PostgreSQL 16")]
    FastAPI --> Redis[("Docker / Managed Redis 7")]
    Worker["Docker: Celery Worker"] --> PG
    Worker --> Redis
    Beat["Docker: Celery Beat"] --> Redis
```

## A7 — Task State Machine

```mermaid
stateDiagram-v2
    [*] --> planned
    planned --> in_progress : Start task
    planned --> completed : Check-in completed
    planned --> partially_completed : Check-in partial
    planned --> missed : Check-in missed / grace timeout
    planned --> skipped : Check-in skipped
    planned --> cancelled : Archive or delete task
    in_progress --> completed : Check-in completed
    in_progress --> partially_completed : Check-in partial
    in_progress --> missed : Check-in missed
    in_progress --> cancelled : Cancel task
    partially_completed --> planned : Approved reschedule proposal
    missed --> planned : Approved reschedule proposal
    completed --> [*]
    skipped --> [*]
    cancelled --> [*]
```

## A8 — Future ML Lifecycle (Post-MVP Roadmap)

```mermaid
flowchart TD
    Consent["Consented User Activity History"] --> Prep["Feature Preparation (Duration & Completion Logs)"]
    Prep --> Baseline["Baseline Heuristic / Regression Models"]
    Baseline --> Train["Offline Evaluation (MAE / Calibration)"]
    Train --> Deploy["Shadow / Opt-in Deployment"]
    Deploy --> Monitor["Drift & Privacy Monitoring"]
    Monitor --> Prep
```

## A9 — AI Agent Pipeline

```mermaid
flowchart TD
    Msg["User Message"] --> Guard["Prompt Injection & Safety Guard"]
    Guard --> Intent["Intent & Structured Task Extraction"]
    Intent --> Complete{"Details Complete?"}
    Complete -->|"No"| Clarify["Return Clarifying Questions + Safe Defaults"]
    Complete -->|"Yes"| Tool["Select Controlled Tool (8 Allowed Tools)"]
    Tool --> Validate["Backend Ownership & Business-Rule Validation"]
    Validate --> Engine["Deterministic Scheduling Engine (if schedule action)"]
    Engine --> Gate{"Schedule Mutation?"}
    Gate -->|"Yes"| Pending["Persist PENDING Proposal -> Require User Approval"]
    Gate -->|"No"| Persist["Persist Result + AuditEvent"]
    Pending --> Audit["Record AuditEvent & AssistantMessage"]
    Persist --> Audit
```

## Database Entity-Relationship Diagram (14 Core Tables + Auth/Chat)

```mermaid
erDiagram
    USERS ||--|| USER_PREFERENCES : has
    USERS ||--o{ TASKS : owns
    USERS ||--o{ AVAILABILITY_BLOCKS : defines
    USERS ||--o{ SCHEDULE_PROPOSALS : receives
    USERS ||--o{ CALENDAR_CONNECTIONS : connects
    USERS ||--o{ AUDIT_EVENTS : records
    USERS ||--o{ REVOKED_TOKENS : revokes
    USERS ||--o{ ASSISTANT_CONVERSATIONS : chats
    ASSISTANT_CONVERSATIONS ||--o{ ASSISTANT_MESSAGES : contains
    TASKS ||--o| RECURRENCE_RULES : has
    TASKS ||--o{ TASK_OCCURRENCES : generates
    TASK_OCCURRENCES ||--o{ SCHEDULE_ITEMS : scheduled_as
    TASK_OCCURRENCES ||--o{ REMINDER_RULES : has
    REMINDER_RULES ||--o{ NOTIFICATION_JOBS : creates
    TASK_OCCURRENCES ||--o{ CHECK_INS : receives
    CHECK_INS ||--o{ EVIDENCE_FILES : attaches
```
