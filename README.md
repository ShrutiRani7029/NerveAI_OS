# NerveAI OS – Autonomous Enterprise Operating System (Hackathon Prototype)

Production-ready full-stack prototype for **ET GenAI Hackathon**: multi-agent autonomous process orchestration, meeting-to-action, real-time health monitoring, and tamper-evident decision audit passports.

## Quickstart (Docker)

1. Create `.env` from the template:

```bash
copy .env.example .env
```

2. Start everything:

```bash
docker compose up --build
```

3. Open:
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000/docs`
- Kibana: `http://localhost:5601`

## Repo structure
- `backend/`: FastAPI, async Postgres, Redis queues, multi-agent orchestration, Socket.IO real-time.
- `frontend/`: Next.js 15 App Router, shadcn/ui, Tailwind v4, Framer Motion dashboards.

## Demo story (seeded)
- Meeting transcript → extracts tasks/decisions → starts onboarding workflow
- Vendor failure → Recovery Agent performs RCA + switches vendor
- Audit page shows Decision Passports + SLA + drift metrics

## ELK Observability (centralized logging)

- Elasticsearch stores structured workflow/agent logs.
- Logstash ingests JSON logs from FastAPI over TCP (`logstash:5000`).
- Kibana visualizes logs and timelines.

### Required fields logged per step

- `workflowId`, `stepName`, `agentName`, `actionPerformed`
- `decisionTaken`, `reason`, `confidenceScore`, `assignedUser`
- `timestamp`, `status`
- Failure context: `errorMessage`, `rootCause`, `recoveryActionTaken`

### UI

- App page: `/logs`
- Features: live logs stream + filters (`agent`, `workflowId`, `status`) + Kibana dashboard launch button
