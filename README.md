# ShiftCare Referral Service

This repository runs a **Windows/Docker-hosted API service** for NDIS referral processing: accept a validated `ShiftCareReferralPayload` from the upstream **mail-clone** orchestrator (n8n), map the referral fields to an **EspoCRM Lead** request, and create the Lead via the EspoCRM REST API.

The service is **deployed separately** from the orchestrator. It receives HTTP requests, maps data, calls EspoCRM, and returns a structured result. It does not poll mailboxes, parse PDFs, or call LLMs — all of that happens upstream in n8n.

**Service release:** version in `package.json` (`0.0.1`). Bump via `npm version patch|minor|major`.

---

## Business outcome

| Goal | How this service contributes |
|------|------------------------------|
| Automate referral intake into CRM | Receives structured referral data and creates a Lead in EspoCRM automatically |
| No manual data entry | Field mapping happens in code — participant name, NDIS number, plan dates, budget, and notes flow into the Lead record |
| Idempotent processing | Duplicate payloads (same email re-processed) return the cached result without creating a second Lead |
| Safe hand-off | API key auth, payload validation (Zod), and structured error responses |
| Dry-run mode | Test the full mapping pipeline without calling EspoCRM |

---

## System context

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│              n8n (Docker) — mail-clone / document-gateway-clone              │
│  Email → PDF → Claude → Validate → ShiftCareReferralPayload                │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │  POST /api/referrals
                                       │  X-API-Key  +  X-Idempotency-Key
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│            shiftcare-referral-service — this repository                      │
│                                                                              │
│  1. Validate payload (Zod schema)                                            │
│  2. Check idempotency (JSONL ledger)                                         │
│  3. Map referral fields → EspoCRM Lead                                       │
│  4. POST /api/v1/Lead to EspoCRM                                             │
│  5. Record result + return response                                          │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │  POST /api/v1/Lead
                                       │  X-Api-Key
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                EspoCRM (Docker or hosted instance)                            │
│                Lead management via REST API                                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Components**

| Piece | Role | Where it runs |
|-------|------|---------------|
| **n8n orchestrator** (mail-clone) | Email polling, PDF extraction, classification, payload building | Docker (separate repo) |
| **shiftcare-referral-service** | Accepts payload; maps to EspoCRM Lead; calls API | Node.js or Docker (this repo) |
| **EspoCRM** | Lead / CRM management | Docker or hosted |

---

## Request flow

When the service receives `POST /api/referrals`:

1. **Validate** — Payload validated against `ShiftCareReferralPayload` Zod schema. Returns `400` with issue details if invalid.
2. **Idempotency check** — Looks up `processing.idempotencyKey` in the JSONL ledger. If a previous **successful** result exists, returns `200` with `duplicate: true` and the cached `leadId`. Failed attempts allow retry.
3. **Map to EspoCRM Lead** — `mapReferralToLead()` transforms the referral payload:

   | Referral field | EspoCRM Lead field | Notes |
   |---------------|-------------------|-------|
   | `participantFirstName` | `firstName` | Split upstream by n8n |
   | `participantLastName` | `lastName` | `(unknown)` for single-word names |
   | `emailMetadata.sender` | `emailAddress` | Sender of the referral email |
   | `ndisNumber` | `accountName` | `(not provided)` if null |
   | _(fixed)_ | `status` | Always `New` |
   | _(fixed)_ | `source` | Always `Other` |
   | `sum(budgetLineItems.amount)` | `opportunityAmount` | Total budget as string |
   | plan dates + support type + categories + notes + budget breakdown | `description` | Human-readable multi-line text |

4. **Create Lead** — `POST` to EspoCRM `/api/v1/Lead` with `X-Api-Key` header. 15-second timeout with abort controller.
5. **Record result** — Outcome (success or failure) appended to `data/processed-referrals.jsonl`. Successful results cached in memory for idempotency.
6. **Respond** — Returns `200` with `{ success, leadId, duplicate, processingTimeMs }` on success, or `502` with error details on EspoCRM failure.

---

## API reference

### `POST /api/referrals`

Accepts a `ShiftCareReferralPayload` and creates an EspoCRM Lead.

**Headers**

| Header | Required | Description |
|--------|----------|-------------|
| `Content-Type` | Yes | `application/json` |
| `X-API-Key` | Yes | Must match `API_KEY` in `.env` |
| `X-Idempotency-Key` | No | Passed by upstream; idempotency uses `processing.idempotencyKey` from body |
| `X-Correlation-ID` | No | Forwarded from n8n for log correlation |

**Request body** — `ShiftCareReferralPayload`:

```json
{
  "emailMetadata": {
    "messageId": "AAMkADQ2...",
    "subject": "TEST POC Referral - John Doe",
    "sender": "coordinator@provider.com.au",
    "receivedAt": "2026-04-15T09:15:00.000Z"
  },
  "attachment": {
    "filename": "Referral-JohnDoe.pdf",
    "index": 0,
    "sizeBytes": 32100,
    "contentType": "application/pdf"
  },
  "referral": {
    "participantFirstName": "John",
    "participantLastName": "Doe",
    "ndisNumber": "431234567",
    "planStartDate": "2026-04-15",
    "planEndDate": "2026-04-25",
    "supportType": "Core Supports",
    "categories": ["Daily Activities", "Community Participation"],
    "budgetLineItems": [
      { "category": "Daily Activities", "amount": 350, "description": "Morning support" }
    ],
    "notes": "Participant prefers morning visits"
  },
  "processing": {
    "idempotencyKey": "AAMkADQ2..._0",
    "extractionConfidence": "high",
    "exceptions": [],
    "validationErrors": [],
    "status": "READY"
  }
}
```

**Success response** (`200`):

```json
{
  "success": true,
  "duplicate": false,
  "leadId": "65f1a2b3c4d5e6f7",
  "processingTimeMs": 1200
}
```

**Duplicate response** (`200`):

```json
{
  "success": true,
  "duplicate": true,
  "leadId": "65f1a2b3c4d5e6f7",
  "processedAt": "2026-04-15T09:15:30.000Z"
}
```

**Validation error** (`400`):

```json
{
  "success": false,
  "error": "VALIDATION_FAILED",
  "details": [{ "code": "invalid_type", "path": ["referral", "participantFirstName"], "message": "Required" }]
}
```

**EspoCRM error** (`502`):

```json
{
  "success": false,
  "error": "EspoCRM returned 500: Internal Server Error",
  "processingTimeMs": 850
}
```

### `GET /api/health`

No authentication required.

```json
{
  "status": "ok",
  "service": "shiftcare-referral-service",
  "version": "0.0.1",
  "uptime": 3600,
  "timestamp": "2026-04-15T10:00:00.000Z"
}
```

---

## Docker and runtime configuration

`docker-compose.yml` runs the service as a single container:

| Setting | Purpose |
|---------|---------|
| **Port mapping `3300:3300`** | Service API at **`http://localhost:3300`** |
| `extra_hosts: host.docker.internal` | Reach EspoCRM on the host machine |
| **Volumes** | `referral_logs` for log files; `referral_data` for idempotency ledger |
| **Health check** | `wget` to `/api/health` every 30s |

Environment variables:

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `PORT` | No | `3300` | Server listening port |
| `API_KEY` | **Yes** | — | API key for `X-API-Key` header validation |
| `LOG_LEVEL` | No | `info` | Winston log level (`debug`, `info`, `warn`, `error`) |
| `ESPOCRM_URL` | **Yes** | `http://localhost:8070` | EspoCRM base URL |
| `ESPOCRM_API_KEY` | **Yes** | — | EspoCRM REST API key (from Admin → API Keys) |
| `DRY_RUN` | No | `false` | `true` = log the mapped Lead payload without calling EspoCRM |

---

## Prerequisites

- **Node.js** 20+ (or Docker)
- Network path to **EspoCRM** (firewall allows outbound HTTP to the EspoCRM port)
- **EspoCRM API key** — created in EspoCRM Admin → Integrations or API Users
- **API key** for this service — generated via `npm run generate-key`

---

## Quick start

### 1. Install dependencies

```bash
npm install
```

### 2. Generate an API key

```bash
npm run generate-key
```

This outputs a 256-bit hex key (64 characters). You will set this in two places:
- This service's `.env` → `API_KEY`
- n8n credential → **Referral Service Auth** (Header Auth, `X-API-Key`)

### 3. Environment file

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | What to set |
|----------|------------|
| `API_KEY` | The key from step 2 |
| `ESPOCRM_URL` | Your EspoCRM instance URL (e.g. `http://localhost:8070`) |
| `ESPOCRM_API_KEY` | API key from EspoCRM Admin |
| `DRY_RUN` | `true` to test without calling EspoCRM |

Never commit `.env`; it is listed in `.gitignore`.

### 4. Start the service

**Development (auto-reload):**

```bash
npm run dev
```

**Production:**

```bash
npm run build
npm start
```

**Docker:**

```bash
docker compose up -d
```

### 5. Verify

```bash
curl http://localhost:3300/api/health
```

Expected: `{ "status": "ok", ... }`

---

## Dry-run mode

Set `DRY_RUN=true` in `.env` to test the full pipeline without creating actual EspoCRM Leads. The service will:

- Accept and validate the payload normally
- Map referral fields to the Lead request body
- **Log** the mapped Lead payload instead of calling EspoCRM
- Return `success: true` with a synthetic `leadId` (`dry-run-{timestamp}`)

Check logs for the `[DRY_RUN] Would create EspoCRM Lead` entry to verify the mapping.

---

## Idempotency

The service prevents duplicate Lead creation using a file-backed JSONL ledger at `data/processed-referrals.jsonl`.

| Behaviour | Detail |
|-----------|--------|
| **Key** | `processing.idempotencyKey` from the request body (format: `{messageId}_{attachmentIndex}`) |
| **On duplicate** | If a previous attempt **succeeded**, returns the cached `leadId` with `duplicate: true` |
| **On failed retry** | If the previous attempt **failed**, allows retry (does not cache failures) |
| **Storage** | In-memory `Map` (loaded from JSONL on startup) + append-only JSONL file on disk |
| **Location** | `data/processed-referrals.jsonl` |

---

## Tests

```bash
npm test              # Run all tests (21 total)
npm run test:watch    # Watch mode
```

| Suite | Tests | What it covers |
|-------|-------|---------------|
| `field-mapper.test.ts` | 10 | All field mappings, null fallbacks, budget summation, description formatting |
| `referrals.route.test.ts` | 5 | Route integration: success, validation error, duplicate, EspoCRM failure, idempotency recording |
| `referral.schema.test.ts` | 6 | Zod schema: valid payloads, null optionals, invalid dates, negative budget, unknown exception types |

---

## Repository layout

```text
shiftcare-referral-service/
├── README.md                       # This file
├── package.json                    # Dependencies, scripts, version
├── tsconfig.json                   # TypeScript config (ES2022, CommonJS, strict)
├── vitest.config.ts                # Test runner config
├── Dockerfile                      # Multi-stage build (builder + runtime)
├── docker-compose.yml              # Single-service container definition
├── .env.example                    # Template — copy to .env
├── .gitignore
├── scripts/
│   └── generate-api-key.js         # Generates 256-bit hex API key
├── src/
│   ├── server.ts                   # Express app bootstrap
│   ├── config.ts                   # Env var loading + validation
│   ├── contracts/                  # Inlined Zod schemas (from shared contracts)
│   │   ├── index.ts                # Subset re-exporter
│   │   ├── common.ts               # EmailMetadata, AttachmentDescriptor
│   │   └── referral.ts             # ShiftCareReferralPayload, EspoCRMLeadRequest
│   ├── routes/
│   │   ├── health.ts               # GET /api/health (no auth)
│   │   └── referrals.ts            # POST /api/referrals (main endpoint)
│   ├── services/
│   │   ├── field-mapper.ts         # mapReferralToLead() — payload → Lead mapping
│   │   └── espocrm-client.ts      # EspoCRM REST API client (POST /api/v1/Lead)
│   ├── middleware/
│   │   ├── auth.ts                 # X-API-Key validation
│   │   └── error-handler.ts        # Global error handler
│   └── utils/
│       ├── logger.ts               # Winston (console + daily rotate files)
│       └── idempotency-store.ts    # JSONL-backed dedup store
├── __tests__/
│   ├── field-mapper.test.ts        # Field mapping unit tests
│   ├── referrals.route.test.ts     # Route integration tests (mock EspoCRM)
│   └── referral.schema.test.ts     # Zod schema validation tests
├── data/                           # Created at runtime
│   └── processed-referrals.jsonl   # Idempotency ledger
└── logs/                           # Created at runtime
    ├── referral-YYYY-MM-DD.log     # All logs (daily rotate, 5 files, 10MB max)
    └── referral-error-YYYY-MM-DD.log
```

---

## Connectivity checklist

1. **EspoCRM** is running and reachable at the configured `ESPOCRM_URL`
2. **EspoCRM API key** is valid (test: `curl -H "X-Api-Key: <key>" http://<espocrm>/api/v1/Lead?maxSize=1`)
3. `ESPOCRM_URL` resolves from inside the container (`host.docker.internal` on Docker Desktop; otherwise use LAN IP)
4. **API key** in this service's `.env` matches the **Referral Service Auth** credential in n8n
5. **Firewall** allows the n8n container to reach this service on port 3300
6. `data/` directory is writable (for idempotency ledger)

---

## Operations tips

- **Logs** — `docker compose logs -f referral-service` or check `logs/` directory
- **Idempotency reset** — Delete `data/processed-referrals.jsonl` and restart (allows full reprocessing)
- **Dry-run testing** — Set `DRY_RUN=true`, send a test payload, check logs for the mapped Lead body
- **Secret rotation** — Update `API_KEY` in `.env` and the matching n8n credential simultaneously; update `ESPOCRM_API_KEY` in `.env` when EspoCRM keys rotate
- **Monitoring** — Check `logs/referral-error-*.log` for EspoCRM failures; 502 responses indicate EspoCRM is down or returning errors

---

## Security notes

- Treat `API_KEY` and `ESPOCRM_API_KEY` as production secrets — never commit `.env`
- This service receives PII (participant names, NDIS numbers) — restrict network access to trusted callers only
- NDIS numbers are logged only at `debug` level; `info`-level logs redact to first name / last name only
- Restrict the service port (3300) to internal networks; do not expose to the public internet without TLS
- The idempotency ledger (`data/processed-referrals.jsonl`) contains Lead IDs and timestamps — treat as operational data

---

## Related projects

| Project | Repo | Purpose |
|---------|------|---------|
| **mail-clone** (document-gateway-clone) | Sibling directory | n8n orchestrator — polls email, classifies, extracts via Claude, dispatches here |
| **regency-po-service** | Sibling directory | Purchase order processing — Odoo via Playwright |
| **EspoCRM** | External | Lead management CRM — this service's downstream target |
