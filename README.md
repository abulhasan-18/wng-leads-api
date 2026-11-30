# GTA Real Estate Leads API

A REST API built with **Next.js (App Router, TypeScript)** and **Supabase (PostgreSQL)** for centralizing Greater Toronto Area real estate leads from website forms, Instagram, Facebook ads, phone calls, and referrals.

---

## Local Setup & Running Tests

### 1. Prerequisites
- Node.js 20+
- A free Supabase project

### 2. Database Setup
Run [supabase/migrations/001_initial_schema.sql](./supabase/migrations/001_initial_schema.sql) in your Supabase **SQL Editor** (or via `supabase db push`). This creates `leads`, `lead_notes`, deduplication & pagination indexes, an `updated_at` trigger, and enables Row Level Security (RLS) so only server-side requests with the service-role/secret key can access tables.

### 3. Environment Variables
```bash
cp .env.example .env.local
```
Fill in `.env.local`:
- `SUPABASE_URL` — your Supabase Project URL
- `SUPABASE_SERVICE_ROLE_KEY` — your Supabase `service_role` / secret key
- `API_KEY` — secret key expected in the `x-api-key` header (supports comma-separated keys for rotation)

### 4. Install, Run & Test
```bash
npm install
npm run dev          # Starts local API at http://localhost:3000
npm test             # Runs Vitest suite (validation, phone, status rules, route handlers)
npm run typecheck    # TypeScript check
npm run build        # Production Next.js build
```

---

## API Reference

All `/api/leads` endpoints require an `x-api-key` header. Errors follow one consistent envelope:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid lead payload.",
    "details": { "phone": ["..."] }
  }
}
```

### 1. Create a Lead — `POST /api/leads`
**Request:**
```bash
curl -X POST http://localhost:3000/api/leads \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY" \
  -d '{
    "name": "Priya Sharma",
    "phone": "(905) 555-0144",
    "email": "PRIYA@example.com",
    "source": "website",
    "budget": 850000,
    "looking_for": "3-bed detached in Brampton",
    "notes": "Requested weekend showing"
  }'
```
**Response (`201 Created`):**
```json
{
  "data": {
    "id": "b6c8c38a-8c2d-4c8d-9b34-1c2a9f4e1001",
    "name": "Priya Sharma",
    "phone": "+19055550144",
    "email": "priya@example.com",
    "source": "website",
    "budget": 850000,
    "looking_for": "3-bed detached in Brampton",
    "status": "new",
    "notes": [
      {
        "id": "a1b2c3d4-0000-4000-8000-000000000001",
        "content": "Requested weekend showing",
        "created_at": "2026-11-30T12:00:01.000Z"
      }
    ],
    "created_at": "2026-11-30T12:00:00.000Z",
    "updated_at": "2026-11-30T12:00:00.000Z"
  }
}
```

### 2. List Leads — `GET /api/leads`
Supports filtering by `status` and `source`, `limit` (`1–100`, default `20`), and either keyset `cursor` (default) or `page`.
```bash
curl "http://localhost:3000/api/leads?status=new&source=website&limit=20" \
  -H "x-api-key: $API_KEY"
```
**Response (`200 OK`):**
```json
{
  "data": [ ... ],
  "pagination": {
    "mode": "cursor",
    "limit": 20,
    "total": 42,
    "has_more": true,
    "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMS0zMFQxMjowMDowMC4wMDBaIiwiaWQiOiIuLi4ifQ"
  }
}
```

### 3. Get Single Lead — `GET /api/leads/:id`
```bash
curl "http://localhost:3000/api/leads/b6c8c38a-8c2d-4c8d-9b34-1c2a9f4e1001" \
  -H "x-api-key: $API_KEY"
```
Returns `200 OK` with `{ "data": { ... } }`, `400` for malformed UUIDs, or `404 NOT_FOUND` if missing.

### 4. Update Status / Add Note — `PATCH /api/leads/:id`
```bash
curl -X PATCH "http://localhost:3000/api/leads/b6c8c38a-8c2d-4c8d-9b34-1c2a9f4e1001" \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY" \
  -d '{
    "status": "contacted",
    "note": "Called buyer, pre-approved up to $900k."
  }'
```
Returns `200 OK` with the updated lead and full chronological `notes` array, or `422 INVALID_STATUS_TRANSITION` if the transition is disallowed.

---

## Key Design Decisions & Assumptions

- **Messy Canadian phone normalization:** Inputs like `(416) 555-0199`, `416.555.0199`, `1-905-555-0123`, and `+1 647 555 0142` are normalized to E.164 (`+1XXXXXXXXXX`) before validation and storage. Non-`+1` international numbers, extensions (`ext`), and invalid area codes (`0`/`1`) are rejected with `400 VALIDATION_ERROR`.
- **Duplicate leads (`409 Conflict`):** `POST /api/leads` deduplicates on normalized `phone` (enforced by a unique index in Postgres) and `email` (when provided). Rather than silently creating a duplicate or overwriting the lead, it returns `409 DUPLICATE_LEAD` with `existing_lead: { id, status, created_at }` so callers know the lead already exists and agents don't follow up twice.
- **Status lifecycle state machine:**
  - `new` → `contacted` | `qualified` | `closed_lost`
  - `contacted` → `qualified` | `closed_won` | `closed_lost`
  - `qualified` → `closed_won` | `closed_lost`
  - `closed_won` → terminal (no transitions out)
  - `closed_lost` → `contacted` (allows re-engaging a past lead)
  - Re-sending the same status alongside a new `note` is treated as valid (idempotent).
- **Notes stored in `lead_notes`:** Using a child table rather than a single `TEXT` column preserves every agent note with its timestamp instead of overwriting history. Adding a note also updates `leads.updated_at`.
- **Pagination at scale (thousands of leads):** Composite indexes on `(created_at DESC, id DESC)` and `(status, source, created_at DESC, id DESC)` back **keyset cursor pagination** (`next_cursor`) by default so deep pages stay fast and immune to row shifts when new leads arrive. `limit` is capped at `100`, and `?page=` offset mode is also supported for simpler clients.
- **Error handling:** `401` for missing/invalid `x-api-key` (timing-safe SHA-256 comparison), `400` for malformed JSON/UUID/input validation, `404` for unknown IDs, `409` for duplicates, `422` for disallowed status transitions, and `500` for unexpected server failures without leaking internals.

---

## What Was Skipped / Next Steps

With more time, I would add:
1. **Per-integration API keys & rate limiting** (e.g., separate keys for website vs. Zapier/Facebook webhooks, plus Upstash/Vercel rate limiting).
2. **Duplicate merge / activity-log endpoint** (`POST /api/leads/:id/inquiries`) if ad tools want repeat form fills automatically attached to an existing lead's timeline.
3. **Search & agent assignment** (`?q=` search across name/looking_for, `assigned_agent_id`, and role-based permissions).
4. **Live integration tests** against an ephemeral Supabase branch in CI alongside the fast unit/handler suite.

---

## AI Tools Used & Corrections Made

I used AI coding assistance to scaffold boilerplate, draft Zod validation schemas, and generate initial test cases. Two concrete issues I caught and corrected during implementation:
1. **Over-strict phone regex & international prefix handling:** The initial NANP regex rejected exchange digits starting with `1` (which breaks common synthetic test numbers like `416-123-4567`) and stripped `+` before checking the country code (risking `+44...` numbers being misread if 10 digits remained). I changed `normalizeCanadianPhone` to inspect leading `+` prefixes before stripping punctuation and validate area code `[2-9]`.
2. **`updated_at` gap on note-only updates:** Because `lead_notes` is a separate table, inserting a note in `PATCH /api/leads/:id` without changing `leads.status` did not fire the `leads` `BEFORE UPDATE` trigger—meaning `lead.updated_at` stayed stale. I updated `updateLead` to explicitly refresh `leads.updated_at` whenever a note is appended.
