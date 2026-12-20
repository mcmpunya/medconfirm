# MedConfirm — Medication Adherence & Confirmation App

Track scheduled medications, confirm doses via voice/API (Xiaozhi MCP bridge), and give
caregivers read-only adherence visibility without hovering.

**Scope boundary:** adherence logging and schedule reminders only. MedConfirm does not
provide medical diagnosis, dosing adjustments, or "should I double up?" advice.

## Stack

- **Next.js 16** (App Router, TypeScript, Tailwind CSS 4)
- **PostgreSQL** + **Prisma ORM** (`prisma/schema.prisma`)
- **Auth.js / NextAuth v5** — Google & GitHub OAuth (+ gated demo email login for dev)
- **Device-bound API keys** — `mk_…` prefix, SHA-256 hashed at rest, scoped, bound to `device_id`

## Local development

```bash
npm install
npx prisma db push        # apply schema (embedded PostgreSQL on :5433)
node scripts/seed.mjs     # demo user demo@medconfirm.app + 7 days of sample data
bash scripts/start-all.sh # starts embedded PostgreSQL + next dev on :3000
```

The sandbox/dev environment runs PostgreSQL via `embedded-postgres` (`scripts/db-start.mjs`,
data persisted in `.pgdata/`). For production point `MEDCONFIRM_DB_URL` at any hosted
PostgreSQL (Railway, Neon, RDS…).

Environment variables (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `MEDCONFIRM_DB_URL` | PostgreSQL connection string |
| `AUTH_SECRET` | Auth.js session secret |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth (activates the Google button) |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | GitHub OAuth (activates the GitHub button) |
| `ENABLE_DEMO_LOGIN` | `true`/`false`; auto-enabled when no OAuth provider is configured |

When neither OAuth provider is configured, the app falls back to a clearly-labelled demo
email login so the UI is testable. Set `ENABLE_DEMO_LOGIN=false` in production.

## Web UI

| Route | Description |
| --- | --- |
| `/login` | Google & GitHub OAuth buttons (+ demo email login in dev) |
| `/` | Today's slots (morning/afternoon/evening/bedtime), one-click "Confirm taken" (source: `web`), overdue indicators |
| `/medications` | CRUD: name, spoken aliases (comma-separated), dose, slot, scheduled time, grace window, notes reminder id |
| `/caregiver` | Read-only 7/30-day adherence matrix with exact `taken_at` times and which device confirmed each dose |
| `/settings/keys` | Create/revoke device-bound API keys, view `device_id` & `last_used_at`, copy setup snippets; account timezone |

## REST API (`/api/v1/*`)

Authentication: **device-bound API key** via `Authorization: Bearer mk_…` **or**
`X-API-Key: mk_…`. If `X-Device-Id` is sent it must match the key's bound `device_id`
(mismatch → 401, uniform messages that never leak account existence). Every request
updates `last_used_at`. Rate limit: 60 req/min per key (429 with `Retry-After`).

| Endpoint | Scope | Notes |
| --- | --- | --- |
| `GET /api/v1/me` | `med:read` | User + `auth.method: "api_key"` + bound device metadata |
| `GET /api/v1/medications` | `med:read` | Active medications incl. aliases (`?all=true` for archived) |
| `POST /api/v1/medications` | `med:manage` | Create schedule entry (`name`, `slot`, `aliases`, `dose`, `scheduledTime` HH:MM, `graceMinutes`) |
| `PATCH /api/v1/medications/[id]` | `med:manage` | Partial update; 404 if not owned |
| `POST /api/v1/medications/confirm` | `med:confirm` | See below |
| `GET /api/v1/medications/status?date=YYYY-MM-DD` | `med:read` | Per-medication `taken`, `takenAt`, `deviceId`, `overdue` (in the **user's timezone**) |
| `GET /api/v1/medications/history?days=7` | `med:read` | Adherence percentage, streaks, missed slots |
| `GET /api/health` | public | DB readiness check (`SELECT 1`) |

### Confirm semantics (PRD §4)

```jsonc
// request
{ "query": "metformin", "scheduledDate": "2026-12-20", "takenAt": "…ISO…",
  "source": "xiaozhi", "note": "with breakfast" }
// or: { "medicationId": "…" } / { "slot": "morning" }
```

- Matching: `medicationId`, or case-insensitive **name/alias** match, or slot.
- **Multiple matches → 409** `{ error: { code: "ambiguous_match", ambiguous: [...] } }` —
  the bridge should ask a one-line clarification, never guess.
- **Idempotent retries:** unique constraint `(user_id, medication_id, scheduled_date, slot)`;
  a repeat confirmation returns `200 { alreadyLogged: true, log }`. Fresh → `201`.
- `scheduledDate` defaults to **today in the user's timezone** (never UTC rollover).
- `message` is a concise 1–2 sentence line suitable for TTS.

All errors use the envelope `{ "error": { "code", "message", … } }` with 400/401/403/404/409/429/500.

## Xiaozhi MCP bridge integration

Add to the Railway (or other host) environment of the MCP bridge:

```
MED_API_BASE_URL=https://your-app.example.com
MED_API_KEY=mk_…            # created in /settings/keys, bound to the bridge's device_id
MED_DEVICE_ID=xiaozhi-living-room
```

- `confirm_medication` tool → `POST /api/v1/medications/confirm`; speak the returned `message`.
- `medication_status` tool → `GET /api/v1/medications/status`; speak the returned `message`
  (e.g. "2 of 4 doses taken today; amlodipine (evening) is overdue.").
- On a **409 ambiguous match**, ask a one-line clarification instead of guessing.
- `notes_reminder_id`: MedConfirm **never auto-clears external reminders**; the field only
  documents the link. Clearing remains the responsibility of the notes service unless you
  explicitly build that into the bridge.

## Security notes

- API keys: SHA-256 hashed at rest, raw token shown exactly once, revocable, scoped (`med:read`,
  `med:confirm`, `med:manage`), device-bound.
- Secrets are never logged (only `keyPrefix` appears in logs/responses).
- Rate limiting on `/api/v1/*` (per key + per IP); HTTPS enforced at the hosting layer.
- `medication_logs` is an append-only ledger: each row records `taken_at`, `source`, and
  `device_id` for caregiver verification; medications with logged history cannot be deleted
  (only archived) to preserve the audit trail.

## Timezone correctness

`scheduled_date` and overdue checks always use `users.timezone` (default
`Asia/Kuala_Lumpur`), computed via `Intl.DateTimeFormat` — never UTC date rollover.
`grace_minutes` extends the on-time window after `scheduled_time`.
