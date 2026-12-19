# RMA production comes first

- **RMA has its own Hostinger VDS. Always deploy to `rma-vps` (`31.97.105.52`, `srv2077538.hstgr.cloud`).**
- **Never deploy RMA to `takevps` / `187.127.219.106`. That is the TAKE Auto server, not an RMA host, database, backup target, or runtime dependency.**
- Public URL: `https://crm.rma.network` → this VDS. App: `/opt/rma-crm/platform`, systemd `rma-crm`, Next.js port `3003`, Caddy reverse proxy. PostgreSQL and OTP mail are local Docker containers `rma-platform-db` (loopback port `5434`) and `rma-mail`.
- Before any production action, verify `ssh rma-vps 'hostname'` returns `srv2077538`. Keep `.env*` and server credentials out of git and deploy logs.

# TARS is reachable only from inside the UAE

- **`tars.rta.ae` does not answer the RMA server directly** (the VDS is in Jakarta; the connection just times out). Do not debug that as a login, cookie, OTP or TLS problem.
- TARS works from exactly two places: **a local computer in the UAE** (the operator Mac), and **the RMA server only through the UAE gateway** (`rma-tars-gateway.service` → Tailscale exit node `parrot`, fallback `zamtek-pi`; local proxy `127.0.0.1:1056`).
- Anything on the server that must reach TARS has to opt into that proxy. A plain `curl`, `fetch`, Playwright or agent-browser call from the server without it will hang.
- If the scheduled sync fails with "TARS unreachable through the gateway", check that `parrot` is online first.
- Verified 2026-11-30. Details are in the dated notes at the end of `rma/AGENTS.md`.

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

---

# RMA CRM — Agent Handoff

## Current client identity (owner clarification, 2026-10-21)

**MyCRM** is the underlying CRM. **TAKE Auto** was the previous client it was built for. This workspace is adapting that same MyCRM as **RMA CRM** for a new client named **RMA**. The historical TAKE Auto notes below describe the inherited implementation; they do not identify the current client or rename the underlying product.

**Last updated:** 2026-05-30  
**Branch:** `claude/rental-lease-automation-platform-xsaiy`

## What This Is

TAKE Auto is a vertical SaaS for car rental operations in MENA. It replaces Bitrix24 + Kaiten for rental companies. TAKE Auto is the next-generation **Rental Booster** (a product by Pilot Telematics). The platform consolidates CRM, fleet tracking, AI messaging, collections, and workshop ops into one system.

- **Customer Zero:** TAKE Auto (Dubai)
- **Target market:** 960 UAE rental companies already on Pilot telematics billing
- **Revenue target:** AED 30-60k MRR by month 12

## Current State (Week 2 Mid)

### Built ✅

| Module | Status | Files |
|---|---|---|
| Multi-tenancy | **Live** — shared schema + Postgres RLS (`tenant_id` + `SET LOCAL app.tenant_id`) | `platform/tenancy/rls.ts` |
| Boot guard | **Live** — `verifyRlsAtBoot()` fails deploy if any tenant table lacks RLS triad | `platform/db/startup-check.ts`, `instrumentation.ts` |
| Schema helper | **Live** — `tenantTable()` wraps `pgTable()` with auto RLS + policy + index | `platform/db/tenant-table.ts` |
| Auth | **Stub** — Auth.js v5 with credentials provider (JWT strategy). No magic links yet. | `platform/auth/index.ts` |
| CRM | **Read views** — leads, deals, pipeline board | `modules/crm/`, `components/crm/` |
| Fleet | **DB + Live Pilot merge** — DB vehicles merged with live GPS from Pilot API | `modules/fleet/queries.ts`, `components/fleet/` |
| Customers | **Live** — directory with source tracking | `modules/crm/customer-queries.ts`, `customers/page.tsx` |
| Messaging | **Live** — inbox with heuristic AI classification + draft replies | `modules/messaging/`, `messages/page.tsx` |
| pg-boss jobs | **Live** — queue + tenant-scoped workers | `platform/jobs/` |
| Pilot GPS | **Live** — fleet fetch, engine block/unblock | `platform/integrations/pilot/` |
| Navigation | **Live** — desktop sidebar, mobile bottom navigation and full-menu drawer | `app/(tenant)/[tenantSlug]/layout.tsx`, `components/layout/Sidebar.tsx` |

### Database Schema (13 tables)

| Table | Type | Notes |
|---|---|---|
| `tenant` | Root | Slug unique |
| `user` | Auth.js global | Email unique |
| `tenant_member` | Junction | `roles text[]` |
| `account`, `session`, `verification_token` | Auth.js | Standard v5 tables |
| `audit_event` | Spine | Who/why/intent log |
| `integration_event` | Spine | Raw external events before projection |
| `lead` | CRM | Source, status, assignedTo |
| `deal` | CRM | Pipeline: ref, type, status, stage, value, balanceDue |
| `vehicle` | Fleet | **New** — make, model, plate, status, odometer, dailyRate, imei, gpsBlocked |
| `customer` | CRM | **New** — name, phone, email, division, source, notes |
| `message` | Messaging | **New** — channel, body, status, classification JSON, aiReply, aiReplyApprovedAt |

### Migrations Applied

- `0000` — core tenant tables (hand-written RLS)
- `0001` — Auth.js tables
- `0002` — CRM deal table + lead enhancements
- `0003` — vehicle, customer, message (using `tenantTable()` — auto RLS)

All tables verified by boot guard.

## Architecture Rules (READ BEFORE CODING)

1. **Every tenant-scoped query MUST use `withDrizzleTenant(tenantId, fn)`** — never query without setting `SET LOCAL app.tenant_id`.
2. **New tenant tables MUST use `tenantTable()` from `platform/db/tenant-table.ts`** — not raw `pgTable()`. This auto-emits RLS policy + index.
3. **Post-migration: always run `npm run migrate`** — since 2026-07-25 this is the repo's own runner (`scripts/migrate-sql.ts`), not drizzle-kit, and it still applies `tighten-rls.sql` (FORCE RLS). It keeps its own journal, so a database that already has the schema needs `npm run migrate:baseline` **once** before the first run; it refuses rather than replaying 0000 onward. `npm run migrate:status` shows applied vs pending.
4. **Boot guard is live** — if you add a table with `tenant_id` but skip `tenantTable()`, the app will crash on startup with a clear error.
5. **Server Actions for mutations, API routes for webhooks** — no tRPC, no GraphQL.
6. **Module layout:** `modules/<name>/queries.ts` (reads), `actions.ts` (mutations), `policies.ts` (authz).
7. **Event-sourced integrations** — every external webhook writes raw payload to `integration_event` FIRST, then a worker projects it to business tables.
8. **Any `"use server"` export taking `tenantId` MUST authorize THAT tenant, as its first statement.** A server action is invoked by POSTing any app URL with a `Next-Action` header, so a caller-supplied `tenantId` handed to `withDrizzleTenant` lets any logged-in user reach any tenant's data — RLS scopes to whatever id was passed. Use `canManage*ForTenant(tenantId)`, **never** the unbound `canManage*()`, which checks the caller's own first membership and not the id passed in. Enforced by `src/platform/auth/action-guards.test.ts`, which fails the build on any unguarded export. Helpers that are not UI actions must not carry `"use server"` at all.
9. **There is exactly ONE instrumentation file: `src/instrumentation.ts`.** Under Turbopack a project-root `instrumentation.ts` shadows it and the `src/` one is never compiled — that is how pg-boss and every job worker silently never ran in production until 2026-07-25. Do not add one back.
10. **New pg-boss queues must be declared in `src/platform/jobs/queues.ts`.** v10+ requires an explicit `createQueue`; both `send()` and the worker loop throw for a queue that was never created, so an undeclared queue fails silently at runtime rather than loudly at boot.
11. **Bound every outbound `fetch` with `AbortSignal.timeout()`.** Node's undici has no total-response timeout, and inside a worker a hang means pg-boss expires the job and starts a duplicate against the same remote.

## What's Next (Priority Order)

### 1. Auth — Magic Links + Real Tenant Binding
- **Problem:** Auth.js is on JWT strategy with a credentials stub. No real password validation. Tenant IDs are hardcoded in some API routes.
- **Decision to make:** Better Auth spike (2 days, native org/tenant support) OR stay with Auth.js + Resend EmailProvider.
- **Files to touch:** `platform/auth/index.ts`, `platform/middleware.ts`, API routes in `app/api/pilot/`, `app/api/pilot/block/`.
- **Success criteria:** User signs up with magic link → auto-creates tenant → every route resolves tenant dynamically from session.

### 2. AI Reply Engine — "Kimberly"
- **Problem:** Message inbox has heuristic classification only. The "AI Reply" panel generates static canned responses.
- **Goal:** Connect Claude (or demo's existing `@ai-sdk/anthropic`) to draft contextual replies based on message content + vehicle availability + pricing.
- **Files to touch:** `modules/messaging/classify.ts`, `modules/messaging/actions.ts`, `components/messaging/MessageInbox.tsx`.
- **Success criteria:** Click "Classify & route" → AI drafts a personalized reply considering the customer's request and available vehicles.

### 3. CallGear Webhook + Twenty Relay
- **Status:** webhook live (`platform/integrations/callgear/webhook.ts` + `app/api/integrations/callgear/[token]/route.ts`): verify signature → write to `integration_event` → return 200.
- **Projector live:** `platform/integrations/callgear/twenty-relay.ts` projects queued `call.finished` events into Twenty (person deduped by phoneTail9 + opportunity keyed `callgear:<callId>`); runs on the box as pm2 `callgear-relay` (`scripts/run-callgear-twenty-relay.ts`, 30s poll). Tenant routing: default→sales :3001, rental brands→rental :3002; the dialed number must be mapped in `tenant.callgear_virtual_number` (comma-separated) or the event fails+retries in the `rls-tenant-a` bucket forever.
- **WhatsApp→Twenty (2026-08-22):** `run-wa-twenty-sync.ts` (1-min detached beat) projects messages as ONE aggregated note per customer per day (`WhatsApp · +<phone> · <date>`, append+dedupe via `day-note.ts`), with client media uploaded as attachments (`media-attachment.ts`). History replay: `scripts/backfill-wa-media-to-twenty.ts` (`--create-notes --commit`, resumable). Outbound observer rows store the resolved customer phone in `to` (`fix-outbound-wa-to.ts` healed history). See `docs/HANDOFF-2026-08-22-twenty-daynotes-media-mlx.md`.
- **WhatsApp→Twenty (2026-08-24):** most outbound rows now carry a WhatsApp `@lid` in `from`; the projector resolves unknown tails via a batch `wa_identity` lookup before dropping as `noPerson` (without it agent replies vanished from cards — the "chats cut off" incident). `attachWaMediaToTwenty` dedupes by (basename + targetPersonId) so re-walks/replays never file a file twice; checkpoint rewinds are therefore safe but must pause the beat first (`pm2 stop sync-heartbeat`) to avoid read-modify-write races on note bodies. Known cost: the sales people-index rebuild (~73k people, ~1 page/sec) makes each sales pass ~25 min. See `docs/HANDOFF-2026-08-24-wa-lid-reply-drop.md`.
- **Calls (2026-08-26):** the observer now logs incoming WhatsApp CALL events into the JSONL (one `📞 incoming WhatsApp voice/video call` line per call, deduped by call id) — they flow through importer → day note like any message. The protocol gives a linked device NO call audio, so WA calls can never be recorded; the event line is all we get. CallGear recordings, however, ARE files now: the transcriber (`callgear/transcriber.ts`) uploads the cached recording as a Twenty attachment on the opportunity + person + transcript note (dedupe by name + opportunity, best-effort — an attach failure never fails the call's pipeline), because the CallGear recording URL expires.
- **Agent availability: phone override + one row per agent (2026-09-19):** `agent_availability.phone` (migration 0077) is the manager-set WhatsApp override from the /availability Edit card; rule everywhere (display AND the assignment pings) is DB override ?? env roster phone, via the pure `applyPhoneOverrides` / `mergeRosterAgents` in `modules/rental/rotation.ts` — applied per pass in `run-rental-distributor.ts` and at roster build in `run-wa-lead-relay.ts`. /availability renders ONE row per agent_key (Ali/Abdullah sit in both rotations and doubled); the Edit phone field edits the override only (empty = back to env), and setSchedule/setAvailability keep the never-wipe discipline both directions. The bare hub pages share `components/hub-nav.tsx` ("My availability" for agents, "Lines" for managers).

- **Meta DMs (2026-09-15):** Instagram DM + Messenger ingest via `app/api/webhooks/meta/route.ts` (GET handshake vs META_WEBHOOK_VERIFY_TOKEN, POST HMAC vs META_APP_SECRET — unset secret = 500, never silent accept) → `integrations/meta/webhook.ts` → `message` rows (`channel` instagram/messenger, `from` = `ig:<scopedId>`/`fb:<scopedId>` — the prefix is load-bearing, scoped ids are pure digits and must never parse as phones; extid `igmsg|fbmsg:<accountSlug>:<mid>`, ON CONFLICT DO NOTHING). Media downloads AFTER the 200 into MEDIA_ROOTS `ig`. The wa-lead relay reads the two new channels: phone-less threads key on the prefixed id, cards are `ig-lead:`/`fb-lead:` externalIds found via metaCardMatch (no phoneTail9), no whatsapp link, girls' round-robin + closer pings apply on sales exactly like whatsapp. Account slugs ig-takeauto/fb-takeauto were mapped in lines.ts + owners.ts BEFORE the webhook went live.
- **WhatsApp Cloud API (2026-09-23):** the same `/api/webhooks/meta` route now also ingests the `whatsapp_business_account` object — `integrations/meta/whatsapp-cloud.ts`: channel `whatsapp`, from=wa_id, extid=wamid, 👍 reactions into `wa_reaction`, media into WA_MEDIA_ROOT after the 200. Routing is `META_WA_LINES="phoneNumberId:tenantSlug[:lineSlug],…"`; unknown phone_number_id → 500, a lineSlug unknown to lines.ts throws at parse. First line: **971505375594** = `takeauto-meta-main` (WABA 495592020296971, phone_number_id 475692462294687, portfolio 1007076759922548, app "TAKE CRM" id 1421974836569868, system-user token in META_WA_TOKEN, App Secret in META_APP_SECRET — with the secret unset EVERY Meta POST 500s). The real main line 971567235539 is stuck on WABA 3003654496655900 (a spare portfolio this account can't access) and stays on the Baileys observer until reclaimed. Verified live 2026-09-23 via a signed self-test POST (row written, then deleted).
- **JivoChat (2026-09-19):** IG/FB + website widget via Jivo, ONE account per board, ingest via `app/api/webhooks/jivo/route.ts` (+ `[token]/` for the Bot API's token-in-path) → `integrations/jivo/webhook.ts` → `message` rows. Both dialects parsed: Webhooks API (`event_name`: offline_message + chat_finished's visitor log lines) and Bot API (`event`: CLIENT_MESSAGE — the only surface with per-message text in real time). Auth is a shared `JIVO_WEBHOOK_TOKEN` in query or path (Jivo signs nothing; unset = 500). Routing is `JIVO_LINES="siteId:tenantSlug,…"`; an unknown site_id THROWS (500), never defaults. Identity: `from` = `jivo:<site_id>:<client>` (phone-less → thread keys on the prefixed id, card `jivo-lead:<tenant>:<site>:<client>` via metaCardMatch); a visitor with a phone carries it in `from_pn` and stitches onto the tail9 thread like any WhatsApp contact. Channel metadata (real channel, email, agent, chat id) lives in `message.source_meta` (0076). Auto-ack sender `integrations/jivo/sender.ts` (BOT_MESSAGE to bot.jivosite.com) is gated by JIVO_AUTOREPLY, default OFF.

- **Notes are CONTINUOUS now (2026-08-27, owner: "one continuous note not hundreds").**
  Two separate producers were each multiplying notes on a card:
  - `day-note.ts` keyed on `(person, DAY)` → ~180 notes for a six-month customer.
    The key is now the person alone (`WhatsApp · +<digits>`), with the date moved
    into the body as a `dayHeader()` separator so the chronology survives.
  - `wa-lead-relay.ts` was far worse — its title carried `N msg` and a
    last-activity timestamp, so **every pass minted a brand-new note**. The title
    is now stable (`WhatsApp direct · …<key>`) and lines append.
  Both go through `ensureContinuousNote()`, which appends only lines not already
  present and rolls into `· #2` past `NOTE_MAX_CHARS` (60k) so a chatty customer
  cannot produce a card the editor refuses to open.
- **ONE note per customer, really (2026-08-27, owner: Ayham's #539 photo — the
  card showed `WhatsApp · +…` AND `WhatsApp direct · …`, same messages twice).**
  `wa-lead-relay.buildThreadNote` now folds DIRECT WhatsApp threads into the
  day-note identity itself — same title (`WhatsApp · +<digits>`) and same
  `HH:MM ← text` line format, so the line-level dedupe merges both producers
  into one note whichever lands first. Groups, Telegram and marketplace-origin
  threads keep the relay title (`WhatsApp group: …` / `Telegram · …`) because
  the day-note pipe does not cover those streams. The legacy duplicates were
  merged by `scripts/merge-wa-direct-notes.ts` (dry-run default; `--instance
  both --commit`): appends any line the day note lacks, carries noteTargets
  over, soft-deletes the relay note; retitles instead when no day note exists
  yet. Ran 2026-08-27: 925 soft-deleted, 386 retitled, 1213 orphan lines
  rescued, 39 skipped (no day note + no wa.me digits — left untouched).
- **ONE note per card, final (2026-08-29, Ayham: card #593 carried the same
  chat THREE times — day note + "💬 Chat transcript (auto)" + a relay
  "Dubizzle · …" note).** The day note (push-message.ts, both directions +
  media attachments) is the single owner of the conversation:
  - `buildThreadNote` folds ALL direct WhatsApp threads into the day-note
    identity, marketplace-origin included (only groups/Telegram keep the
    relay title — the day-note pipe can't see those streams);
  - the QC transcript beat is RETIRED in sync-heartbeat.js (runner kept for
    manual passes);
  - `scripts/merge-wa-conversation-notes.ts` (dry-run default, `--commit`,
    rental by default) merged every retired stream — incl. the pre-08-26
    per-day titles (`WhatsApp · +<digits> · <date>`) and per-pass relay
    titles — into the canonical note: parses all three historic body formats,
    re-sorts chronologically, dedupes across renderings (media-prefix/link
    aware), carries noteTargets + attachment targetNoteIds over, soft-deletes
    the rest; retitles when no day note exists; rolls into `· #2` past 60k.
    Ran 2026-08-29: 4074 notes merged away, 434 retitled, 344 cards, 0
    skipped, re-run is a no-op.
- **Notes READ like WhatsApp now (2026-08-29 PM, owner reviewed merged
  cards).** `scripts/merge-wa-conversation-notes.ts` gained a phase-2
  normalization pass over every conversation note:
  - every line re-rendered as a chat bubble — `HH:MM ← ClientName: text` /
    `HH:MM → OfficerName: text` (officer = the line in use at that moment via
    `modules/board/owners.ts`; outbound rows carry no line slug, so the
    officer is inferred from the conversation's line timeline — nearest in
    time);
  - MISSING OUTBOUND lines backfilled from the platform `message` table
    (the source of truth; same tail9 identity rule as the relay's
    loadRecentTwoWay, groups and `[no message]` excluded);
  - media compacted to one line per item by `twenty/chat-line.ts`
    (`🎙 Voice — transcript · 🔗 Listen`, `📷 Photo — desc≤80 · 🔗 View`) —
    links only when the file is on disk (re-minted via media/token.ts), and
    disk files with no Twenty attachment get uploaded+attached; fileless,
    transcriptless media becomes `🎙 Voice note (unrecoverable — line was
    offline)` for the 08-26→08-29 dead window, `(unrecoverable)` otherwise;
  - pure rendering/parsing lives in `src/platform/integrations/twenty/
    chat-line.ts` (vitest-covered); the merge script is the runner.
  Note: a stale pm2 God resurrected the retired QC writer for a few hours
  (17 "💬 Chat transcript (auto)" notes, 13:15–15:06 UTC) — folded back by
  this pass. One God, ever.
- **Media already works** — images, documents and audio (`.ogg`/`.opus`/`mp3`/
  `m4a`/`wav`) upload as attachments; video is deliberately skipped. When "the
  audio stopped working", suspect the projector, not `media-attachment.ts`: a
  drizzle `sql` template with an interpolated ARRAY binds as ONE text param, so
  `ANY(${lids})` reached Postgres as `ANY(($1))` and killed the whole wa→twenty
  push for every tenant from 2026-08-24 until 08-25, silently.

### 4. Overview Dashboard
- **Goal:** Manager KPIs page showing real counts: new leads, open deals, unread messages, fleet status, today's returns.
- **Files to create:** `app/(tenant)/[tenantSlug]/page.tsx`, `components/dashboard/OverviewDashboard.tsx`.
- **Data source:** Count queries from existing tables (no new schema needed).

### 5. Booking / Rental Table
- **Goal:** Core rental operations. A customer books a vehicle → rental record created → vehicle status changes to `on_rent`.
- **Files to create:** `modules/rental/schema.ts` (or add to main schema), `modules/rental/queries.ts`, `modules/rental/actions.ts`.
- **Schema:** `rental` table with tenant_id, vehicle_id, customer_id, start_date, return_date, status (active/due_today/overdue/completed), balance_due.

## Common Pitfalls

- **`returning()` in Drizzle 0.45 with node-postgres** returns `any[] | QueryResult<never>`. Always do:
  ```ts
  const rows = await tx.insert(table).values({ ... }).returning();
  const row = Array.isArray(rows) ? rows[0] : rows;
  ```
- **`__dirname` doesn't work** in ESM (`"module": "esnext"`). Use `import.meta.filename` or `import.meta.dirname`.
- **Pg-boss v12 API:** `boss.work(name, async (jobs) => { const job = jobs[0]; ... })` — receives an array, not a single job.
- **Port conflicts:** If `npm run dev` fails on port 3000, another Next.js app is running. Use `npm run dev -- --port 3001`.
- **Neon SSL warning:** Harmless — `sslmode=require` is treated as `verify-full` in pg v8.

## Environment Variables

Required in `.env.local`:
```
DATABASE_URL=postgresql://... (Neon pooled connection)
DATABASE_URL_DIRECT=postgresql://... (Neon direct connection for pg-boss)
AUTH_SECRET=...
AUTH_URL=http://localhost:3000
PILOT_USERNAME=... (optional — falls back to mock)
PILOT_PASSWORD=...
```

Optional (feature enablement):
```
ANTHROPIC_API_KEY=...        (Claude AI; without it the heuristic provider is used)
RESEND_API_KEY=...           (email delivery; without it emails log to console)
AUTH_EMAIL_FROM="TAKE Auto <noreply@yourdomain.ae>"  (verified Resend sender)
PLATFORM_ADMIN_EMAILS=a@x.com,b@x.com   (promoted to platform_admin on boot)
DB_APP_ROLE=app_runtime      (enforce RLS via non-bypass role; run npm run db:app-role first)
```

## How to Start Working

```bash
cd platform
npm install          # if new deps needed
npm run migrate      # apply any pending migrations + FORCE RLS
npx tsx scripts/seed-rental-booster.ts   # reset demo data if needed
npm run dev          # starts on localhost:3000
```

**Demo URLs:**
- `http://localhost:3000/take-auto/crm`
- `http://localhost:3000/take-auto/messages`
- `http://localhost:3000/take-auto/customers`
- `http://localhost:3000/take-auto/fleet`

## Decision Log

| Decision | Status | File |
|---|---|---|
| Supabase for production DB | **REJECTED** — vendor lock-in contradicts Goal 5 | ADR-001 v2 §23.3 |
| Neon for CI, Hetzner for prod | **Locked** | ADR-001 v2 §23 |
| pg-boss over BullMQ | **Locked** | ADR-001 v2 §12 |
| Auth.js v5 + Better Auth spike | **In progress** — spike due Week 2 | ADR-001 v2 §24 |
| SSE over WebSockets | **Locked** for v1 | ADR-001 v2 §5 |
- **Fines & Salik hub page (2026-09-19):** `/fines` (hub route group) renders the RTA-fines + Salik table WITHOUT Google creds on the box: `scripts/update-fines-tab.mjs` (hourly launchd on the office Mac, where the Google login lives) rewrites the Google "Fines" tab, then PUSHES the same `{header, rows}` to `POST /api/webhooks/fines?token=` (FINES_PUSH_TOKEN, unset = 500) → `fines_snapshot` single-row mirror (0078). The page's `/fines/api` reads the DB only. Push failure never fails the sheet run (config `scripts/.fines-push.json`, gitignored). "Notes" edits still happen in the Google sheet — it stays the source of truth.

## RMA rental operations (2026-11-18)

- `0086_rental_operations.sql` adds reviewed customer-document OCR data, whole-paid-term mileage operations, return/extension state, a deduplicated `rental_charge` ledger (fine/Salik/Parkin/Parkonic), charge-linked payments and audited charge-linked engine blocks. Do not apply it before `0083`, `0084`, and fleet migration `0085`.
- `/operations` is the per-car manager screen. `/charges` is the operational fines/tolls/parking screen; the older `/fines` RTA lookup remains available.
- Mileage allowance is `rental.total_days × daily_mileage_limit_km` (RMA default 150), not elapsed return days and not a separate daily cap.
- Pricing comes from the RMA Google Sheet via `vehicle.daily_rate` / `weekly_rate` / `monthly_rate` for B2C; legacy `price_tier` remains for B2B and deposits. `rentalPeriodSubtotal()` uses the weekly total for whole weeks, the monthly total for 28–31 days and daily rates otherwise; manual manager rates still win. `rental.rental_subtotal` (migration `0096`) stores the agreed amount so it is not rebuilt from daily rates later. `rentalPricingDays()` still normalizes 28–31 days for daily-rated extensions; `rental.total_days` remains the actual duration for calendar and mileage.
- The fine debt clock starts from `wa_outbox.sent_at`, never queue time. `scripts/run-rental-operations.ts` is dry-run unless `--commit`; RTA sync needs `--sync-fines`, Salik needs `--sync-salik`; blocking additionally needs `--block-overdue-fines` and fresh stopped/ignition-off Pilot telemetry belonging to the current rental.
- The restored Salik connector is `src/platform/integrations/salik/client.ts`; its account JSON is gitignored. `src/modules/rental-charges/salik.ts` imports exact decimal tolls by Dubai event time. Hourly RTA/Salik/Parkin/Parkonic timer units are in `deploy/rma-rental-operations.*`, and `/charges` has selected-car sync buttons. Standalone operations scripts must run with `npx tsx --conditions=react-server` so the `server-only` package resolves to its server build. Automatic customer notifications require both `RMA_OPERATIONS_NOTIFICATIONS_ENABLED=true` and a valid `RMA_OPERATIONS_NOTIFICATIONS_AFTER`; the timer defaults them OFF so imports never send backlog notices.
- `PARKING-FEEDS.md` documents the authenticated Parkin/Parkonic JSON connector, scheduled CSV fallback and exact operator access still required. Feed and CSV imports are idempotent and never bulk-notify customers; no official operator credentials/schema were available, so live operator pulls remain unverified.
- `0090_tars_automatic_submission.sql` adds reviewed automatic TARS submission state. `TARS_AUTO_SUBMIT_ENABLED=true` enables the manager review → separate confirm flow; `TARS_AUTO_SUBMIT_DRY_RUN` defaults to true. The runner reconciles an existing agreement before every attempt, retries transient failures, audits every attempt and never presses final Submit in dry-run. Production automatic submission stays disabled until an authenticated TARS browser session and a dry-run on test data are approved; manual handoff remains available.
- `TARS_AUTO_CLOSE_ENABLED=true` enables return review/closure through the exact TARS `rentals/:did/close` form; `TARS_AUTO_CLOSE_DRY_RUN` defaults to true. `scripts/tars-close.ts` validates the document number and VIN, reconciles an already-closed contract without a duplicate, and a dry-run leaves the CRM rental active. Production stays disabled until its authenticated browser dry-run is approved.
- **TARS OTP belongs to the agent workflow, not the owner.** On the Send OTP screen, explicitly select the small email radio dot `input[name="sfaChoice"][value="mail"]`; mobile is preselected, so clicking Send OTP alone is wrong. Retrieve the fresh code from `ruslan@rma.network` using the existing `scripts/tars-otp-poller.py` and the Infisical mailbox credential. Never ask the owner to read or paste OTP. Never print or commit the password or OTP. This is the established mailbox workflow and must survive handoffs.
- Real closure requires the existing TARS PDF to be synced and downloaded for review, plus the exact server-side confirmation `CLOSE`. A confirmed closure queues `tars.contract.sync` five minutes later to store the final closed PDF as a new document and point the rental at it; the earlier PDF remains in document history. TARS session paths use `process.cwd()`, because `import.meta.dirname` is unavailable in the Next.js runtime.
- `rental.customer_type='owner'` means owner/internal vehicle use. Both daily rate and deposit are forced to zero by the server; the rental card shows internal use instead of a daily rate.
- `0091_contract_source_data.sql` adds the reviewed RMA contract fields. New PDFs keep the one-page TARS-accepted form in `src/lib/pdf/assets/rma-contract-template.png`, require reviewed customer data plus contract start odometer, and never regenerate an already-linked TARS contract. The contract card syncs the existing PDF from TARS attachments; `scripts/tars-sync.ts --commit` also backfills missing PDFs. Customer WhatsApp media can be imported for OCR with staff review; vehicle Mulkiya OCR updates VIN/plate/colour/registration only after the same review.
- Full implementation/release notes: `RENTAL-OPERATIONS-2026-11-18.md`.
- `0089_rental_onboarding.sql` adds the six-stage rental onboarding pipeline and Taqeeq signing state. The manager kanban is `/{tenant}/onboarding`; the original first-run workspace wizard is now `/{tenant}/onboarding/setup`. Taqeeq uses an RMA-specific `DOCUSEAL_API_TOKEN`, `DOCUSEAL_TEMPLATE_ID`, optional `DOCUSEAL_SUBMITTER_ROLE` (default `Client`) and `DOCUSEAL_URL` (default `https://app.taqeeq.ae`). `FLEET_HOME_SLUG=rma` is required for the standalone RMA database. Signature confirmation re-fetches Taqeeq before marking a rental signed. TARS automatic submission is separately feature-flagged and defaults to dry-run; production keeps it disabled until its authenticated browser session is validated.
- Fleet **Delete** now means confirmed permanent deletion: `deleteVehiclePermanently()` requires `DELETE`, removes the vehicle and linked operational history in one transaction, preserves customers/deals, and leaves an audit event. **Mark as Sold** keeps the vehicle in the Sold filter and blocks live `reserved`/`on_rent` handoffs. The older `deleteVehicle()` soft-delete and Deleted/Restore view remain for archived rows.
- `0090_rental_long_term.sql` makes active `extension_status='long_term'` rentals open-ended in calendar/availability queries and unbounded in `rental_no_overlap_active`. `markRentalAsLongTerm()` is manager-only; confirming a fixed return date switches the rental back to `extension_confirmed`. Long-term rentals do not get old-date return reminders or overdue flags, and vehicle finder/creation/extension guards treat them as occupied.

## RMA go-live decisions (owner, 2026-11-30)

- **Parkin/Parkonic are out of scope.** RMA has no operator access; the UI controls and the hourly `--sync-parking` flag are removed. The connector code and the `parkin`/`parkonic` ledger kinds stay only so historic rows validate — do not re-add them to the timer or screens. Charge sources are RTA fines and Salik.
- **No blocking for Salik.** Engine blocking exists only for overdue RTA fines and stays opt-in (`--block-overdue-fines`, not in the timer).
- **One bill at car return.** `sendDueChargeStatements` sends only the final statement; interim 15-day statements are off.
- **Actual renter inside one TARS contract** (`0092`, `rental_actual_renter`): TARS keeps one contract holder, the CRM records who really had the car per period (`ActualRenterPanel` on the rental page). `responsibleCustomerId()` in `modules/rental-charges/actual-renter.ts` assigns each charge by event timestamp to that person, else the contract holder; adding/removing a period re-assigns open charges (paid/void keep history).
- **Rent board cards for rentals:** the board renders `deal` rows, and TARS-imported rentals had none, so Signed / Uploaded to TARS / Active rental were empty. `reconcileRentalDealCards()` (`modules/rental/deal-cards.ts`) runs in the hourly `rma-rental-operations` job: one card per rental, column derived from rental state. Cards without a lead take name/phone from `deal.customer_id`.
- TARS sync now sets `onboarding_stage='tars'`; before this, imports sat in "New lead" on the onboarding board.
- Nightly DB backup: `deploy/rma-db-backup.{service,timer}` → `/root/rma-backups/nightly-*.sql.gz`, 30-day retention. Same-disk only; an offsite copy is still missing.
- **TARS state colour (`0093`, 2026-11-30):** `rental.tars_status` holds the raw TARS status as last verified (sync or confirmed closure); `tarsState()` in `modules/rental/tars-state.ts` drives `TarsStateBadge`: red = open, purple = closed in CRM but not confirmed in TARS, green = TARS says CLOSED. `closeTarsContract` now also accepts a rental already `returned` in the CRM.
- **RTA OTP mail (2026-11-30):** since 2026-11-27 13:26 UTC `mail2.rta.ae` reset every STARTTLS handshake with `mail.rma.network`, so TARS OTP mail never arrived (the mailbox itself was fine). Workaround inside the `rma-mail` container: `smtpd_discard_ehlo_keyword_address_maps = cidr:/etc/postfix/rta_discard_ehlo.cidr` (`213.42.51.0/24 starttls`), so RTA delivers without TLS. It is NOT persistent: recreating the container drops it. Proper fix still open: the mail certificate is ECDSA on Let's Encrypt's new YE2 → Root YE chain, which older trust stores reject.
- TARS contract search `rentals/100?q=<documentNumber>` can return nothing for dashed agency numbers. `scripts/tars-close.ts` now falls back to an exact document-number match in the full paged rental list and includes the contract kind (`B2C`/`B2B`) in the close-form route. Real submission also requires `TARS_CLOSE_CONFIRMATION=CLOSE`.
- **TARS is unreachable from the RMA VDS** (the VDS is outside the UAE; `tars.rta.ae` drops its connections, `login.rta.ae` answers). Any TARS login/export must run from a machine inside the UAE. `scripts/run-tars-sync-from-operator.sh [--dry-run]` does the whole cycle unattended from the operator Mac: Playwright login, email OTP read from the mailbox maildir on the VDS over SSH (`scripts/tars-otp-maildir.py`), read-only export, `tars-sync.ts --from-samples --commit` on the VDS, Rent-board refresh, cleanup. Verified end to end in dry-run on 2026-11-30. That operator script stays as a manual fallback.
- TARS vehicles list: `/vehicles/500` answers 200 with an empty list; the bare `/vehicles` endpoint pages 10 at a time with `?p=` (fixed in `TarsClient.listVehicles`).
- A vehicle permanently deleted in the CRM that still exists in TARS (e.g. the old G 580 EQG that shared plate G 5902) is re-inserted by the next TARS sync; there is no tombstone yet.
- **TARS is the legal record (owner, 2026-11-30).** Where the CRM and TARS disagree on a legal fact (who holds the car, contract dates, return date, odometer, fuel), TARS wins and the CRM is updated from the latest TARS data. The TARS sync writes `actual_return_date`, `final_odometer` and `fuel_level` from the TARS close form for CLOSED contracts (`mapTarsReturn`). `crossReferenceTarsRentals()` (`modules/rental/tars-cross-reference.ts`, hourly job + after every sync) folds a CRM-only open rental into the ACTIVE TARS contract on the same car — payments, charges, documents and the lead card move, the CRM customer becomes the actual renter when they are not the TARS holder, the CRM row is cancelled — and makes each car's `on_rent`/`available` status follow its active rentals. Money, payments and the customer-facing return date stay CRM facts (TARS carries no prices). Cars with more than one candidate on either side are reported as `ambiguousVehicles`, never guessed.
- **TARS sync now runs on the VDS (2026-11-30, owner decision):** `rma-tars-gateway.service` is a userspace Tailscale node (`rma-vps-tars`, `--shields-up`, exit node `parrot`, fallback `zamtek-pi`, both UAE) that exposes only `127.0.0.1:1055` (SOCKS5) and `127.0.0.1:1056` (HTTP); host routing and firewall are untouched. `rma-tars-sync.timer` runs `scripts/run-tars-sync-on-server.sh` every 3 h (04,07,10,13,16,19:05 UTC): Playwright login through the proxy, OTP from the local maildir, `tars-sync.ts --commit`, then the rental-operations job. Credentials: root-only `/etc/rma-crm-tars.env`. First service run 2026-11-30 13:27 UTC succeeded. In-app TARS browser submission supports `TARS_BROWSER_PROXY` (production: `http://127.0.0.1:1056`); keep automatic submission in dry-run until its authenticated browser test is approved.

## WhatsApp → documents pipeline state (2026-12-01)

- **Document reading runs on DeepSeek** when no `ANTHROPIC_API_KEY` is set: `modules/documents/deepseek-vision.ts`, model `deepseek-flash` (the only DeepSeek model that reads images; `deepseek-v4-pro` silently ignores them). Photos only, no PDF. Staff review stays mandatory.
- **The RMA WhatsApp observer now saves inbound photos/PDFs** (≤10 MB) to `/opt/rma-crm/wa-observer/media/<line>/`; the app reads them through `WA_MEDIA_ROOT` (drop-in `rma-crm.service.d/wa-media.conf`). Before this, RMA stored only the text placeholder `[image]` — 0 of 632 inbound messages had a file.
- The observer import never sets `message.customer_id`; the document picker matches a customer's messages by phone tail (last 9 digits).
- The observer must take the protocol version from `fetchLatestWaWebVersion()`; the list bundled with Baileys went stale and WhatsApp closed every connect with 405 on 2026-12-01.
- **Identity photos file themselves (2026-12-01):** `rma-wa-document-intake.timer` runs `scripts/run-wa-document-intake.ts --commit` every minute. Each new inbound WhatsApp photo is read once with DeepSeek (`modules/documents/whatsapp-intake.ts`); an ID, licence or passport is attached to the sender's customer card — created when the phone is new, named from the document — with `recognition_status='review_required'`. Staff only confirm the recognised fields. Every message is marked in `message.source_meta.documentIntake` so nothing is read twice; photos that are not documents are marked `not_a_document`. Every inbound photo is therefore sent to DeepSeek.
- Still NOT automatic: creating a rental from the chat, sending the contract to Taqeeq, uploading to TARS.
- **Taqeeq:** the DocuSeal instance runs on the owner's machine `parrot` (`100.120.159.116:3000`, healthy), but the public `https://app.taqeeq.ae` returned Cloudflare 525 on 2026-12-01, so signing links do not open. There is no RMA account or RMA contract template in it yet, and no `DOCUSEAL_*` variables on the VDS.

## Document reading must not be wrong (owner, 2026-12-01: "there is a big fine for mistakes")

- A single reading of a phone screenshot misread `Muhammetmyrat` as `Muhammedmyrat` and licence `1960811` as `1980811`. Never ship a one-pass reading of an identity document.
- `readIdentityDocument()` (`modules/documents/deepseek-vision.ts`) makes three readings at 2×, 3× and 2.5×+contrast enlargement with `thinking` disabled (with it on, `deepseek-flash` burns the token budget and returns an empty answer), then `reconcileIdentityReadings()` assigns each field a trust level stored in `recognized_data._verification`: `mrz` (machine-readable zone, check digit matched, every reading of the zone agrees), `consistent` (all readings identical), `uncertain` (any disagreement, a missed reading or a failed check digit).
- The machine-readable zone (`modules/documents/mrz.ts`) is the authority for name, Emirates ID number, birth date and expiry. Names are stored in upper case as the zone prints them. The Emirates ID number is also Luhn-checked.
- Invariant: a value may be wrong only if it is flagged `uncertain`. On the owner's two test photos: 60 of 60 field reads correct over 5 runs each, 0 wrong and unflagged. Two photos is not a benchmark; re-measure when changing the prompt, the model or the enlargement.
- The review form shows the photo beside the fields, the trust badge per field, only the fields that document type is the authority for (a licence never rewrites the name), and requires the "compared character by character" tick before saving.

## UI layout rules (owner, 2026-12-01)

- Content must fit its card at desktop widths: shrink or truncate, never push a column or a button out of view while empty space exists.
- Wide list tables use `<Table fixed>` with a `<colgroup>` of widths and `truncate` + `title` on cells. `max-w-*` on a `<td>` does nothing in an auto-layout table, and `truncate`/`whitespace-nowrap` there force the column to the longest value.
- Button rows inside cards use `flex-wrap`; three buttons do not fit a narrow fleet card on one line.
- Use theme tokens (`bg-surface`, `bg-sunken`, `border-line`, `text-ink*`), never fixed `slate-*`/`white`, or the element renders as a light box in the dark theme.

## Contract signing lives inside the CRM (owner decision, 2026-12-01)

- Taqeeq/DocuSeal is no longer part of the RMA flow. `0094_rental_signature.sql` + `modules/rental/signing.ts`: the manager presses **Send for signature** on the rental's contract card, which creates a one-time link `https://crm.rma.network/sign/<token>` (7 days; only the SHA-256 of the token is stored; a new link cancels the old one). The link is shown once with Copy and a `wa.me` button.
- The public page `app/sign/[token]` shows the generated contract PDF, a name field, a finger signature pad and a consent tick. `POST /api/sign/[token]` claims the request atomically, then `signRentalContractPdf()` (`lib/pdf/sign-contract.ts`) draws the signature, the signer's name, the officer's name, the RMA stamp (`lib/pdf/assets/rma-stamp.png`) and a signing record (name, Dubai time, IP, reference) on the contract; the signed PDF replaces `rental.contract_url`, `rental.taqeeq_signed_at` is set (column name is historical) and `onboarding_stage` becomes `signed`.
- `/sign` is in the middleware's public prefixes; the token is the only credential and every signing endpoint goes through `verifySigningToken()` and a per-IP rate limit. Deleting the current rental contract clears its signed timestamp, returns onboarding to document review and cancels all signing requests for the deleted PDF so a new contract is never treated as already signed and can always be sent again.
- `pdf-lib` rewrites a PDF's dates on `load()` unless `{ updateMetadata: false }` is passed.

## Look at the screen before reporting UI work (owner, 2026-12-01)

- The owner works on a 13-inch laptop. Three defects reached him because UI was shipped unseen: the booking dialog's Confirm button was below the fold, the signing page showed a broken PDF frame on a phone, and the rental page did not advance after an action.
- Local visual check: `AUTH_SECRET=<random> AUTH_URL=http://localhost:3055 AUTH_TRUST_HOST=true npx next dev --port 3055` in `rma/` (uses the development database in `.env.local`, tenant `rma`; run `npm run migrate` first), sign in at `/login/admin` with a local-only user, then drive it with `agent-browser --session rma-qa` at `set viewport 1280 720` (laptop) and `390 844` (phone). Measure, don't eyeball: check that the primary button's bounding box is inside the viewport.
- Rules learned: dialogs scroll inside a plain `div` and `ModalFooter` is sticky (sticky does not work against a `<fieldset>` scrollport); `RentalDetail` keeps the rental in client state, so actions on that page must `window.location.reload()`; phones do not render a PDF in an iframe, so show `renderPdfFirstPage()` (needs `poppler-utils` on the VDS, installed 2026-12-01).
- `RentalNextStep` at the top of the rental page is the single guide for a new rental: documents → odometer & fuel → contract → signature → TARS, one primary button per step.
- The customer booking proposal marks `Returning client` from any non-cancelled rental and preselects `repeat_client`. It answers Can rent only after document review, with a driving licence and at least one of Emirates ID/passport valid through the return date; otherwise it shows the reasons and blocks booking. These are database checks, not AI guesses.
- **Contract form rules (owner, 2026-12-01):** values are centred in their row at the label baseline (`VEHICLE_RULES` / `LESSEE_RULES` in `lib/pdf/rental-contract.ts`, measured from the template; the old left-aligned positions sat on the row rules and the owner expects TARS to refuse such a form). Dates print as `YYYY-MM-DD`. Order type is `daily` under 7 days, `weekly` from 7 (rate = 7 × daily), `monthly` from 28 (rate = 30 × daily, whatever the month length) — `contractTerm()`. "Home Address" is the delivery / drop-off area and defaults to `Dubai`. Car colour comes from TARS (`vehicle.colour`, filled by the sync). Bookings carry a Dubai handover time; a date-only booking printed 04:00.
- An unsigned contract can be thrown away and created again from the rental page ("Recreate contract" → `discardUnsignedContract`); signed or TARS-registered contracts cannot.
- **Agreement number (`0095`, owner 2026-12-01):** `rental.agreement_number` in RMA's own format `YYYY-MMDD-N` — contract start date in Dubai plus the order of the contract that day. `nextAgreementNumber()` (`modules/rental/agreement-number.ts`) counts both CRM numbers and the hand-written TARS variants of the same day (`2026-1105-02`, `2026-11-27-2`). It is assigned under an advisory lock when the contract PDF is first created, printed as "Order No", used as the signing reference and pre-filled as the TARS agreement number.
- **My account (2026-12-01):** `/account` (outside the tenant layout, like `/account/password`) lets a signed-in person edit their own name, email and phone (`app/account/actions.ts`, session is the only identity). The email is the sign-in name: changing it needs the current password and must be unique. The JWT `update()` branch now also refreshes name and email. The sidebar "My account" link points here; the password form is linked from it.
- Database-backed tests share the development database and occasionally fail once in a full run (`permanent-delete.test.ts`, `reply-context.test.ts`) while passing alone; rerun before treating one as a regression.
- **TARS step on the rental page (owner decision, 2026-12-12):** try automatic submission when enabled, but always keep a manual fallback: **Download filled PDF → Open TARS → upload manually → record the TARS number**. With automatic submission off (production today), `TarsSection` shows the exact handoff values and those links after the customer signs; `confirmTarsUpload` enforces the signature server-side for CRM-made contracts. The developer-only JSON package flow is removed. Generated contracts keep the exact one-page TARS-accepted layout on the new RMA letterhead; values are centred and shrunk inside their cells, with horizontal underlines but no added vertical grid. Rate contains only the contract-term rate from the stored `rental_subtotal`, never the deposit. The officer signature and RMA stamp are preprinted on every generated contract, including the blank form; only the client signature is added at signing. `public/forms/rma-rental-contract-blank.pdf` is the printable fallback with 31 interactive text fields, linked beside Download filled PDF and Open TARS; regenerate it with `scripts/render-sample-contract.ts` after changing the template. Never invent the uncollected "License Issued by" value.
- **Deploy without a broken window (2026-12-01):** building in place rewrote `.next` under the running server, so for ~2 minutes of every deploy pages failed with "client reference manifest does not exist" (the owner hit it on a live page). Deploy only with `rma/scripts/deploy-rma.sh [--migrate]`: it builds into `.next-build` (`NEXT_DIST_DIR`, read by `next.config.ts`), then stops the service, swaps the directories and starts it (~10 s). The previous build stays in `.next-old` for an instant rollback. Production app output is in `/var/log/rma-crm.log`, not the journal.
- **One pipeline (2026-12-01, agent decision after the owner asked what the page was for; not yet confirmed by him):** the separate "Rental onboarding" board is retired — it repeated the Rent board and still carried Taqeeq buttons. `/{tenant}/onboarding` redirects to the Rent board; `/onboarding/setup` (first-run wizard) stays. The Rent board shows the stage, the rental page's "Next step" guide does the work.
- **Website car photos are framed, not cropped blind (2026-12-11):** 12 of the 19 live photos are tall phone shots and both the CRM and `rma.network` cut a fixed centre strip (bumpers and roofs missing). Each photo in `vehicle.photos` may now carry `frame: { x, y, zoom }` (`modules/fleet/website.ts`; default centred, zoom 0.5–3, below 1 shows more of the photo over a blurred backdrop). `frameWindow()` is the single maths used by both the adjust dialog (`PhotoFrameEditor`, drag + zoom) and `/site-cars/card/<file>?x=&y=&z=`, which renders the 1200×900 card with sharp and caches it in `public/site-cars/.cards/`. The public feed's `photo` is that card URL, so the marketing site needs no framing code. Original files are never modified. The first photo is the website photo ("star" button moves one to the front).
- **Deploy excludes must be anchored (2026-12-11):** the unanchored rsync exclude `public/site-cars/` (uploaded photos) also matched `src/app/api/public/site-cars/`, so the public car feed's code was silently never deployed after its first copy (production served a weeks-old route without weekly/monthly rates). Excludes for top-level data folders in `scripts/deploy-rma.sh` now start with `/`. After a deploy that changes an API route, check the live response, not only the build result.

## Company mail: webmail and mailbox management (2026-12-19)

- **Webmail:** `https://mail.rma.network` is Roundcube in container `rma-webmail` (`/opt/rma-crm/webmail/docker-compose.yml`, SQLite in `./db`, settings in `./config/rma.php`: Russian, short login names get `@rma.network`, Dubai time). Caddy proxies `mail.rma.network` → `127.0.0.1:8090`. It talks to `rma-mail` over IMAP 993 / SMTP 465 via `host-gateway`, so the certificate name matches. Verified: login, receive, send.
- **Mailboxes from the CRM:** Settings → Mail (`settings/mail`, tenant admins of `rma` only). `platform/integrations/mailserver/` runs `docker exec rma-mail setup email list|add|update|del`; the CRM service runs as root on the VDS. Enabled only by the drop-in `rma-crm.service.d/mail.conf` (`MAILSERVER_CONTAINER=rma-mail`, `MAILSERVER_PROTECTED=ruslan@rma.network`). Passwords are generated, shown once and never stored; every change writes `audit_event` (`entity_type='mailbox'`, address in `intent`).
- `ruslan@rma.network` cannot be deleted from the screen: TARS login codes arrive there and the server-side sync reads them from its maildir.
- **Mail certificate:** docker-mailserver uses a manual copy of Caddy's certificate and nothing renewed it (it would have expired 2027-01-17). `deploy/rma-mail-cert-sync.{sh,service,timer}` copies Caddy's renewed certificate daily at 03:40 UTC, waits for the container's own copy in `/etc/dms/tls`, then reloads Postfix and Dovecot. Install the unit files into `/etc/systemd/system/` by hand; the deploy script only copies `deploy/`.
- Staff instruction: `docs/RMA-POCHTA.pdf`.
- This Mac's Starlink connection (Azerbaijan, Dec 2026) cannot reach any Hostinger VDS; the owner's `Happ` VPN (`scutil --nc start Happ`) gives a route. The Hostinger API token that works is in `~/.config/rma/hostinger.env`; `~/.config/hostinger/api-cli/credentials.json` expired on 2026-11-24.
