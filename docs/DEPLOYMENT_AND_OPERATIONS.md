# DayPilot AI — Deployment, Operations & Backup Guide

## 1. Local Development Setup

### Backend (FastAPI + SQLAlchemy + Alembic)
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy ..\.env.example ..\.env   # Configure environment variables
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
OpenAPI interactive docs: `http://localhost:8000/docs`

### Mobile App (React Native + Expo + TypeScript)
```bash
cd mobile
npm install --legacy-peer-deps
# Point to your machine's LAN IP when testing on a physical device:
# EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000/api/v1
npm start
```

## 2. Containerized Production / Staging Deployment (Docker Compose)
Requires Docker Engine + Docker Compose v2:
```bash
cp .env.example .env
# Edit .env: set strong JWT_SECRET_KEY, TOKEN_ENCRYPTION_KEY, POSTGRES_PASSWORD, AI_PROVIDER_API_KEY, etc.
docker compose -f infrastructure/docker/docker-compose.yml up -d --build
```
Services started:
- `daypilot-postgres` (PostgreSQL 16 with persistent volume & healthcheck)
- `daypilot-redis` (Redis 7 with healthcheck)
- `daypilot-backend` (Runs `alembic upgrade head` then launches Uvicorn on port 8000)
- `daypilot-celery-worker` (Executes async reminder & check-in jobs)
- `daypilot-celery-beat` (Triggers periodic 1-minute reminder dispatch and 5-minute unanswered check-in detection)

Place an HTTPS reverse proxy (e.g., Caddy, Nginx, or managed ingress) in front of port `8000` in staging/production.

## 3. Mobile Production Builds (Expo EAS)
```bash
cd mobile
npm install -g eas-cli
eas login
eas build --platform android --profile preview
eas build --platform ios --profile preview
```
Store submission requires Apple Developer / Google Play Console accounts, app signing keys, and privacy disclosures.

## 4. Recommended CI/CD Pipeline Steps
1. Checkout repository.
2. Backend lint & tests: `ruff check app tests && pytest -v`
3. Migration roundtrip verification: `alembic upgrade head && alembic downgrade base && alembic upgrade head`
4. Mobile checks: `npm run typecheck && npm test`
5. Build backend Docker image (`infrastructure/docker/Dockerfile.backend`).
6. Deploy to staging and verify `GET /health` and `GET /health/ready`.
7. Manual approval gate -> promote image to production.

## 5. Rollback Procedure
1. **Application rollback**: Redeploy previous tagged Docker image (`docker compose up -d --no-deps backend celery-worker celery-beat`).
2. **Database migration rollback** (only when schema downgrade is required and backup taken):
   ```bash
   docker compose -f infrastructure/docker/docker-compose.yml exec backend alembic downgrade -1
   ```

## 6. Database Backup & Restoration (PostgreSQL)

### Automated Daily Backup
```bash
pg_dump "$DATABASE_URL" --format=custom --compress=9 --file="backup_$(date +%Y%m%d_%H%M%S).dump"
```
Store encrypted backups in private object storage with retention policies (e.g., 30 days daily, 12 months monthly).

### Restoration Test Procedure
```bash
createdb daypilot_restore_verify
pg_restore --dbname=daypilot_restore_verify --clean --if-exists backup_YYYYMMDD_HHMMSS.dump
psql daypilot_restore_verify -c "SELECT count(*) FROM users; SELECT count(*) FROM tasks;"
```

## 7. Health & Monitoring Endpoints
- `GET /health` — Liveness probe
- `GET /health/ready` — Database connectivity & active adapter mode check
- `GET /health/metrics` — Request count, error rate, average latency, AI calls/errors, notification sent/failed counters
