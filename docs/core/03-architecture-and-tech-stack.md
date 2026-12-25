# StitchJot — Architecture and technology decisions

**Decision:** one installable progressive web app (PWA) for phones, tablets and desktops. Run TanStack Start on **Bun 1.5.0**, manage the workspace with **pnpm**, and use **Better Auth** for owner sign-in. One Docker Compose project hosts the app, PostgreSQL for records and private **SeaweedFS** storage for photos over S3. Organise the code by tailoring task. Keep pattern calculations independent of the web framework so the browser can preview them and the server can verify them.

This is the design for the [product plan](./01-product-plan.md) and [29 vertical-slice requirements](./02-requirements.md). It specifies the target system, not a claim that the product exists. Use the [roadmap](./04-implementation-roadmap.md#sequence-at-a-glance) for when each decision first applies. No hosting provider, deployment target or implementation schedule is assumed.

**Reading guide:** [system decisions](#1-high-level-design) · [libraries](#2-stack-and-library-choices) · [slice ownership](#3-code-organisation-and-application-boundaries) · [request protocol](#4-request-state-and-failure-model) · [PostgreSQL](#5-postgresql-design) · [pattern and cut design](#6-measurements-drafts-and-physical-cuts) · [privacy](#7-access-privacy-and-recovery) · [verification](#8-verification-and-operational-signals) · [implementation defaults](#9-implementation-defaults) · [open decisions](#decisions-before-real-use)

## 1. High-level design

A tailor should be able to book and deliver an entire order even if no pattern is available. Conversely, a saved pattern must still be reproducible after the wearer, design or drafting method changes. Those needs determine the two main boundaries: **order management does not depend on automatic drafting**, and **a preview cannot authorise a cut**.

```text
Phone, tablet or desktop                     Docker Compose

Browser or installed PWA ── same origin ──► app · TanStack Start on Bun
  ├─ React + Router: public shell             ├─ Better Auth → owner → workspace
  ├─ Query: saved data                        ├─ Server functions and HTTP routes
  ├─ Form: unsaved input                      ├─ Use cases and pattern verification
  ├─ Studio: SVG ↔ drafting worker            ├─ Drizzle + pg → PostgreSQL 18
  └─ Print: PDF worker                        │   Records, auth, photo metadata, cuts
       │                                      └─ S3 client → SeaweedFS (T005)
       ▼                                          Private sanitised photos only
  Paper or guided chalk marking
```

### Decisions and trade-offs

| ID | Decision | Why, and when to revisit |
| --- | --- | --- |
| A01 | Modular monolith, one origin, one long-running app process | One transaction can cover the cut, snapshot, transfer and order. No separate frontend release, API service, Redis, queue or event bus. Revisit only for measured isolation or throughput problems. |
| A02 | Start in SPA mode with a public, data-free shell and a Bun server | The app is private and interaction-heavy. No need to render client records into HTML. A static-only build would lose the server functions. |
| A03 | Start server functions for application operations; Start server routes for raw HTTP. **No Hono initially.** | Neither files nor health endpoints require another router. If a separate client needs a stable, versioned HTTP API, mount Hono under one reserved prefix in the same process. Do not duplicate business logic. |
| A04 | PostgreSQL in T003 with the first private write, Drizzle ORM with node-postgres, reviewed SQL migrations | Avoid a future port. Use real transactions, constraints and workspace isolation in development and tests. |
| A05 | Better Auth with email, password and database sessions; one owner per workspace | Better Auth establishes identity. The application resolves workspace access and PostgreSQL enforces it again. No public registration or staff roles. |
| A06 | Private SeaweedFS bucket for sanitised photo bytes; PostgreSQL for consent, ownership and object references | The browser sees only the app. A photo is optional; a storage outage must not stop bookings or payments. Back up and restore both stores together. |
| A07 | Current operational state plus immutable facts, not full event sourcing | Read today’s work directly. Preserve actual observations, agreements, ledger entries, drawings and cuts without reconstructing every screen from a log. |
| A08 | Pure TypeScript drafting in a browser worker and on Bun; SVG for inspection; PDFKit in a separate on-demand worker | Fast private previews without trusting browser results. One saved drawing supplies every output. Move PDF rendering to an authenticated synchronous server route only if device tests require it. |
| A09 | Installable, online-first PWA from T003; edits stay in memory | Failed saves remain visible and retryable. No persisted sensitive query cache, offline payment queue or silent last-write-wins. |

### Compose runtime contract

| Service | Responsibility | Start and failure behaviour |
| --- | --- | --- |
| `db` | Official `postgres:18-bookworm`, named volume `pgdata:/var/lib/postgresql`, private network port 5432. | Health check with `pg_isready` against the configured database. No published database port by default. A volume is not a backup. |
| `migrate` | Same source and lockfile as the app, dedicated image target with migration runner and committed SQL. Separate schema-owner credentials. | Wait for `db: service_healthy`, acquire a PostgreSQL advisory lock on the migration connection, apply pending migrations, exit. Failure prevents app startup. |
| `app` | Build on Node with pnpm, then run the Nitro `bun` output as a non-root user in a pinned Bun 1.5.0 Linux image: `bun run ./.output/server/index.mjs`. Publish only the app, local default `127.0.0.1:3000`. | Wait for healthy database and `migrate: service_completed_successfully`. Readiness checks connectivity and expected schema; liveness only checks the process. On shutdown drain requests and close the pool. |
| `media` (from T005) | Single-node SeaweedFS (`weed mini -dir=/data`), persistent `media-data:/data`; internal S3 endpoint `http://media:8333`. No published ports. | Require credentials before launch, provision a private bucket and verify anonymous access is denied. Check media health separately. If unavailable, fail photo operations with a retry, not app readiness. |
| `ops` (manual profile) | Run owner bootstrap/reset, protected backup, restore rehearsal and erasure operations as explicit commands. | Not a permanent service. Give each job only its required credentials. Restore into an isolated empty database and, from T005, a separate private bucket, never over live work. |

Keep Vite and source mounts in an explicitly selected development file (e.g. `compose.dev.yaml`), not an automatically loaded override. Plain `docker compose up --build` must exercise the built package. Pin reviewed image digests when producing the runnable project. Never reuse host native modules in Linux images. Keep the PostgreSQL 18 volume at the parent path, not the older `/var/lib/postgresql/data` mount. Supply `APP_ORIGIN` and non-secret settings as configuration; mount passwords and keys as service-specific secret files. Database initialisation provisions distinct roles; the app never receives owner credentials. Check for a partially initialised database on restart rather than assuming init scripts run again.

**Operational contract:** `docker compose up --build` should bring up a fresh project in dependency order. Starting another process against an incompatible schema must fail readiness. An unavailable database after startup yields a retryable error, never a false “saved”. Use a new migration for every change; generate with Drizzle Kit, inspect constraints, policies and data conversions, commit SQL and journal, test both empty and previous schemas. Never use schema push on customer data.

## 2. Stack and library choices

The following is a **candidate pin set checked 25 December 2026**. Exact package names and versions are given to make the choice reproducible, not to promise that every combination has been tested in the finished product. Commit exact direct versions and a frozen pnpm lockfile when scaffolding. Add packages only with their consuming slice. In T003 pin the linter, required types and control dependencies alongside the sign-in application. Resolve any build or peer conflicts in the feature that encounters them and document necessary changes.

| Area | Selected packages / runtime | Responsibility |
| --- | --- | --- |
| Runtime and tooling | Bun 1.5.0 server; Node 26 LTS (26.15.0) for tooling; pnpm 12.23.0 workspaces; `typescript` 7.1.2 | pnpm alone manages dependencies, scripts and `pnpm-lock.yaml`. Strict TypeScript, ESM, checked indexed access and exact optional properties. No separate task runner. |
| App and build | `react` + `react-dom` 19.3.1, `@tanstack/react-start` 1.170.3, `@tanstack/react-router` 1.172.1, `vite` 8.4.6, `@vitejs/plugin-react` 6.4.0, `nitro` 3.0.26122300 | Start owns the file router. Vite plugin order: Tailwind, Start, Nitro (`preset: "bun"`), React. No second router plugin. |
| Data and input | `@tanstack/react-query` 5.108.9, `@tanstack/react-form` 1.33.6, `zod` 4.6.7, `@js-temporal/polyfill` 0.5.1 | Query owns fetched data; Form owns in-progress values. Shared input validation, server revalidation and calendar-safe shop dates. |
| Interface | shadcn/ui (CLI `shadcn` 4.24.1, `base-nova`), `@base-ui/react` 1.10.0, `tailwindcss` + `@tailwindcss/vite` 4.3.5, `lucide-react` 1.96.0, `tw-animate-css` 1.5.0, `@fontsource-variable/source-sans-3` 5.3.2 | Own the generated Base UI wrappers in the app. Use [Selvedge](../design/01-design-system.md) for semantic tokens, interaction and responsive behaviour; native SVG for measurement guides and patterns. Ordinary lists first; add Table or Virtual only for measured needs. |
| Persistence | PostgreSQL 18, `pg` 8.23.1, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11 | One bounded pool, typed SQL and transactions. Use parameterised SQL where reporting and constraints are clearer than ORM helpers. |
| Identity | `better-auth` and `@better-auth/drizzle-adapter` 1.7.32, `@node-rs/argon2` 2.2.2 | Self-hosted email/password and database sessions. Configure Argon2id explicitly. App-owned printable recovery codes in T004. |
| Media (T005) | SeaweedFS 4.59, `@aws-sdk/client-s3` 3.1197.0, `sharp` 0.35.6 | Server-only S3 client with explicit endpoint, bucket and path-style addressing. Decode and sanitise locally. No AWS account or public file service. |
| Studio and output | Browser module workers, `pdfkit` 0.21.0, SVG, Canvas for slip images, Web Share | Typed worker messages, vector A4 output and user-initiated sharing. `qrcode` 1.5.4 only if the optional static payment QR is enabled. |
| Geometry and optional visuals | Owned line/cubic geometry and recipe code; `clipper2-ts` 3.0.1 for independent checks and later layout; `three` 0.188.0 for 029 only | No third-party pattern runtime, AI geometry, external avatar or physics engine. |
| Verification | `vitest` 5.1.2, `fast-check` 5.0.1, `@playwright/test` 1.66.1, `pdfjs-dist` 6.5.438 | Domain and property tests, real browsers, independent PDF parsing/rendering. Integration tests use isolated PostgreSQL 18, not a SQLite substitute. |

**Runtime compatibility.** [TanStack Start](https://tanstack.com/start/latest/docs/framework/react/guide/hosting) and [Bun](https://bun.com/guides/ecosystem/tanstack-start) document production hosting with [Nitro’s Bun preset](https://nitro.build/deploy/runtimes/bun). Target [Bun 1.5.0](https://github.com/oven-sh/bun/releases/tag/bun-v1.5.0), not Bun’s package manager. Use Node for pnpm, Vite development/build, tests and migration tooling. Match the builder and runtime Linux architecture and libc. Verify the built image with Better Auth, Argon2id and `pg` in T003, then Sharp and S3 in T005. If a reproducible incompatibility remains, report it before switching to the Nitro Node preset; do not silently change runtime or lockfile.

**UI integration:** use the [shadcn CLI](https://ui.shadcn.com/docs/cli) with `base-nova` and the [Base UI controls](https://ui.shadcn.com/docs/components/base/button) throughout. Configure the app’s `components.json` with `rsc: false`, `aliases.ui` → `@/ui`, `aliases.utils` → `@/lib/utils` and `src/styles.css`. Follow the [design implementation contract](../design/01-design-system.md#2-implementation-contract) for imports, shared 48 px targets and focus. Use the [Vite plugin](https://tailwindcss.com/docs/installation/using-vite) and [semantic theme mapping](https://tailwindcss.com/docs/theme) from [selvedge.css](../design/selvedge.css). Keep generated source and dependencies under review; use Base UI’s [render composition](https://base-ui.com/react/handbook/composition). The [interactive reference](../design/preview.html) is a design sample, not a runtime package or a source of business rules.

## 3. Code organisation and application boundaries

Keep one deployable application. Extract a package when the same behaviour must run in more than one execution environment. Do not create empty packages ahead of their slices.

```text
apps/web/src/
  routes/              File routes, navigation, page composition and HTTP endpoints
  features/            One folder per capability; subfolders by end-to-end action
    orders/book/       Form, input schema, server function, use case and tests
    payments/record/   Same shape, with ledger-specific rules and queries
    studio/            Inspector, controls, revision comparison, worker entry points
  server/              Session, scoped transactions, migrations, schema and operations
  ui/                  Shared controls and visual tokens, no business decisions
packages/
  measurements/        Dictionary, units, repeats, reuse, evidence and input selection
  pattern-engine/      Document types, geometry, independent checks and comparison
  recipes/             Versioned garment construction methods and approved rule sets
  transfer/            A4 plan, PDF renderer, calibration and guided marking
```

**Import direction:** routes → features → shared domain packages. Recipes use measurements and geometry. Transfer reads the published document, not recipe internals. No DOM, Bun or Node APIs, database, locale or current clock inside drafting calculations. Pass the date and policy explicitly to freshness checks. Keep database, secrets, image processing and session code in server-only modules. Browser-safe schemas contain no server imports.

| Requirements | Feature owner | Representative operations and observable result |
| --- | --- | --- |
| 001, 016 | Access and privacy | Set up owner, revoke session, export a person, erase and rehearse recovery. |
| 002–004 | People and orders | Find a wearer, save a draft, explicitly book, copy or split pieces and manage holds. |
| 005–007 | Agreements and payments | Seal item prices, allocate a set, post a settlement and read a customer-safe slip. |
| 008 | Customer property | Receive, measure, assign and return an article. Supplies inform readiness, not stock accounting. |
| 009–011 | Measurements | Capture a sitting, compare like readings and resolve an item’s intended dimensions. |
| 012–014 | Making and fitting | Confirm a manual cut, progress items, deliver or cancel, record a fitting and offer a correction. |
| 015, 027 | Overview | Read actions, capacity and monthly figures; derive a shopping list and private work summary. |
| 017–019, 023–026 | Studio and recipes | Preview, validate, save, compare and approve the chosen style. |
| 020–022 | Transfer and cutting | Produce an approved transfer, record proof and enforce physical-use limits at cut time. |
| 028–029 | Optional consumers | Estimate fabric or show a labelled style view. Neither writes approval or cut evidence. |

**Example slice — 006, record an advance.** Open the order with its current balance → enter amount and method → validate and submit one command → append a settlement and return the authoritative balance → refresh the order, slip and monthly totals. The slice includes its migration, denied-access and duplicate-submit tests, and reopening the order after a lost response. It does not wait for a separate “backend phase”.

## 4. Request, state and failure model

### Browser and server

- File routes cover sign-in, Overview, Clients, Orders, item Studio and Settings. Use opaque IDs in paths. Keep names, phone searches, notes and measurements out of URLs. A protected route checks the session for navigation; it is not an authorisation boundary.
- Construct a QueryClient in the router factory, pass it through router context and use `defaultPreloadStaleTime: 0`. Define shared `queryOptions` per read. Loaders await `queryClient.query(options)` for required data; components subscribe with `useSuspenseQuery`. Do not return a duplicate record cache from loaders. Never share one server QueryClient across requests.
- Keys include workspace and resource identity, for example `[workspaceId, 'order', orderId]`. Keep live data invalidatable. Use zero stale time for mutable order/readiness records, a short window for lists, and versioned keys for immutable drawings. Do not overwrite a dirty form on refetch. Keep canvas selection, pan, zoom and undo in a local reducer, not Query.
- Use `createServerFn` with `.validator(...)` and session middleware. Use POST for commands and searches with personal input; GET only for safe reads without sensitive request data. Authenticate and authorise every call, including direct requests. Commands return the committed IDs, versions and affected summaries. Update or invalidate related queries only after success. No optimistic payment, delivery, qualification or cut.
- Mount Better Auth’s GET/POST handler at `/api/auth/$` in a Start server route. Use its client for sign-in and sign-out. Allow only the auth operations the current slice needs. Resolve the session from request headers on the server, never from a browser-supplied user or workspace ID.
- Other server routes: `GET /health/live`, `GET /health/ready`, `POST /api/attachments`, `GET /api/attachments/$id` and authenticated export downloads. Except for minimal health replies, apply the same workspace checks as server functions. No public file URLs.

### The write protocol

Every retryable business action has a random **command ID** created once per user intent, the expected version of each edited record, and a validated payload. Identity and workspace come from the server session. For example:

```text
RecordPayment { commandId, orderId, expectedOrderVersion, kind, amountPaise,
                method, businessDate, reversesPaymentId? }
ConfirmCut    { commandId, itemId, expectedItemVersion, basisVersion, mode,
                actualCutDate, materialId, markingsConfirmed, actualCutConfirmed,
                revisionId?, transferProofId?, priorCutId?, reason?, extraClothMm? }
Result        = committed { ids, versions } | invalid { fields }
              | blocked { reasons, nextActions } | conflict { currentVersion }
              | unauthenticated | notFound | retryable { requestId }
```

**Concurrency decision:** use PostgreSQL Read Committed and serialise short business writes per workspace by locking its row with `SELECT ... FOR UPDATE`. For one tailor this is simpler than coordinating independent locks on measurements, samples, evidence and payments. Reads do not take this lock. No printing, image decoding, password hashing, drafting, network calls or human confirmation while holding it. If measured contention grows, narrow the lock only after defining an equivalent order for all affected records.

1. Authenticate and validate the command envelope. For expensive preparation, first check for a committed receipt in a scoped read so a retry cannot fail on a later change to the source or method. Apply the same identity, payload and visibility checks as in step 2. On a miss, prepare outside the write lock and capture source versions. Never accept browser-computed totals, reports or geometry as authoritative.
2. In one scoped transaction, acquire the workspace lock, recheck access and find the command receipt **before** testing stale versions. Same actor, ID, operation and canonical payload: return the committed reference without reapplying it. Same ID with different content: conflict. Recheck visibility before returning any result.
3. Check expected versions and reread every dependency the decision uses. Re-evaluate the relevant rules against current records and shop time. Reject a stale edit without losing the user’s input. On a fresh edit after conflict, issue a new command ID.
4. Write the facts, update current pointers and affected versions, and insert a unique receipt in the same transaction. Commit before reporting success. Return only safe references on replay; fetch the current summary separately. Roll back all changes on failure.
5. If the response is lost, retry the same intent and ID. Disable parallel submission. Keep pending IDs and opaque record references, never payloads, in tab session storage until reconciled. After reload, check the receipt and refresh history. An absent receipt may mean the first request is still in flight. Reuse the ID only for the same confirmed intent; if the original input is gone, reconcile before accepting a replacement. Do not silently replay an unknown cash or physical action.

Use field errors for bad input, actionable reasons for blocked work, and a reload/compare choice for conflicts. A missing or inaccessible object gives the same response. A technical failure exposes a request ID, not a stack trace. If cloth was physically cut while a save was interrupted, reconcile against the actual revision and evidence; never instruct the tailor to cut again. When the original basis can no longer be confirmed, flag the discrepancy for review without granting retroactive approval or substituting a new snapshot.

## 5. PostgreSQL design

### 5.1 Data ownership and access

Use UUIDs, `date` for promises and shop business dates, `timestamptz` for instants and a workspace IANA zone (default `Asia/Kolkata`). Use whole paise in `bigint` and bounded integer thousandths for fractional quantities. Transfer large integers as decimal strings; calculate with integer arithmetic. Preserve measurement text and units alongside exact decimal or rational millimetres, including means of fractional readings. The 0.001 mm geometry rounding rule is not a storage rule for observations. Use relational columns for identity, state, money, dates and joins; use schema-versioned `jsonb` for variable design choices, copied evidence, reports and drawings. Validate JSON at write and read boundaries.

Every business row carries `workspace_id`. Use composite unique keys and foreign keys including workspace, and wearer/item where identity matters. A UUID alone is not permission. The runtime role is neither table owner nor superuser and has no `BYPASSRLS`. Enable and force row-level security (RLS) on scoped tables. Use both `USING` and `WITH CHECK`. The application also scopes queries explicitly.

```sql
-- Illustrative policy predicate, used for both reads and writes:
workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid

-- First statement inside every scoped transaction; $1 comes from the session:
SELECT set_config('app.workspace_id', $1, true);
```

Use the **same Drizzle transaction handle** for context and every query, including reads. No pool-level context, no unscoped convenience query and no client-supplied workspace. An absent context matches nothing. Authentication must work before the workspace is known: restrict pre-scope access to Better Auth tables and the active owner-to-workspace lookup. Never infer ownership from email or expose business records through the auth adapter. Use invoker-security views or ordinary scoped queries for summaries. RLS guards accidental scope mistakes; it does not make a compromised application role trustworthy.

### 5.2 Logical records and constraints

These are ownership and integrity decisions, not a mandate to create every table in the first migration. Add the records with the feature that needs them.

| Records | Key facts and rules |
| --- | --- |
| Better Auth `user`, `account`, `session`, `verification` | Library-managed identity, credential and session schema. Generate from the actual configuration and include it in reviewed Drizzle migrations. No second password or session store. |
| `workspace`, `workspace_owner`, `recovery_code` | Units, zone, capacity, buffer, free-fix period and rates. Unique owner mapping in both directions by stable auth user ID and workspace ID. Store only a verifier, owner reference and expiry/use/revocation facts for each recovery code. |
| `person` | Contact is also the default wearer; other wearers reference that contact. Phone is searchable, not a unique identity. Archive and minor flags are independent. |
| `work_order`, `order_item` | Payer, local booking date, explicit booking timestamp, version. Per item: wearer, set ID, optional source item for repeat work or repair, construction, choices, quantity, stage, hold, cancellation, dates, materials, current cut and draft basis version. Enforce wearer under the selected contact. No stored order status. |
| `customer_property`, `attachment` | One receipt per physical intake, owner, linked item, condition, actual dimensions, consent and return facts. Track required supplies, responsible party and readiness independently of receipts and pricing. Image belongs to a person and optional related item, property or fitting. Store a unique opaque object key, media type, byte count, SHA-256 checksum and lifecycle state, not photo bytes or a public URL. |
| `measurement_session`, `measurement_value` | One sitting per wearer with dictionary version, one observation per qualified key (landmark, side, level, method and basis), original readings, resolved value, confidence, sample reference and correction lineage. No edits to accepted history. |
| `price_line`, `price_agreement`, `price_allocation`, `payment` | Editable estimate lines; immutable accepted item or set breakdown; allocation per piece; append-only signed settlements per order with a link to the entry being corrected. |
| `measurement_snapshot`, `pattern_revision`, `pattern_approval` | Immutable, numbered per item. A revision pins one snapshot, source version, parent, method/build, request, drawing, report and fingerprints. A separate approval binds reviewer, acknowledged findings and time without mutating the saved revision. |
| `transfer_proof`, `trial_observation` | Proof binds approval, item, route, material and print profile or marking checks. Each trial attempt has its own ID, stable garment and wearer codes, optional prior attempt, consent, scope, route, readings, outcome, corrections, re-cut, help and time. A refusal may predate a drawing. |
| `garment_cut`, `item_event` | One physical cut per snapshot. Freeze actual date, method, cloth, marking checks and, for generated work, approval, transfer and the permitted use with its supporting evidence at confirmation. A re-cut also stores predecessor, reason and extra cloth. Timeline records stage changes, holds, alterations and fittings. Link each fitting to its actual cut or service, including cause, signed adjustment, charge reference, outcome and feedback. Service fittings can reference a parent cut but need no fabricated cut. |
| `command_receipt` | Unique (workspace, actor, command ID), operation, request fingerprint, committed resource IDs and versions. No free text, photos or complete response bodies. |

**Enforce critical relationships in PostgreSQL as well as in the use case:**

- Keep a stable item identity even if the wearer changes before cutting. Bind historical snapshots to their original wearer, not a mutable current-wearer key. Clear current selections and invalidate approval and transfer eligibility on reassignment; reject reassignment after cutting.
- A body reading cannot cite a sample. A sample reading must refer to the same wearer’s intake. Corrections preserve wearer, key and original source. A new visit is not a correction.
- A generated cut references an approval for the **same workspace, item, snapshot and revision**, and a transfer proof for that approval. Use composite foreign keys with matching unique targets. Require all generated references together; hand-drafted cuts require none of them. Never depend on a nullable foreign key alone.
- A re-cut names the current cut of this item, uses a fresh snapshot and records a reason and extra cloth used. A partial unique index admits one original cut per item; a unique predecessor prevents branching. The item’s current cut pointer can only reference its own cut. No ordinary update/delete grants on historical facts. Privacy erasure is a separate privileged action.
- An allocation belongs to the same order as the agreement and piece. On split, append a replacement allocation group referencing the superseded allocation. Sum current leaf allocations only. Validate that each replacement group exactly conserves the original paise in the same locked transaction.
- Start indexes with workspace: open items by promised date, active trials by trial date, outstanding property by return state, readings by wearer/key/date, revisions by item/number, payments by order/date and events by item/time. Search normalised names and phone digits with bounded results. Add `pg_trgm` for substring search only if measured plans warrant it.

### 5.3 Booking, progress and payments

**Order state.** Saving a draft never sets the booking timestamp. Confirm the payer and local booking date, and require at least one item, each with a wearer, type and promised date. After booking, derive status in the exact precedence of [requirements §4](./02-requirements.md#4-shared-rules-and-edge-cases). Keep holds orthogonal: they prevent progression but not payment, return or cancellation. Only a no-cut service can skip cutting. Delivered and cancelled items stay closed. Append a timeline entry and update current state in one command.

**Quantities and sets.** Use positive whole piece counts, distinct from fractional price quantities. Split into separate item IDs before progress diverges or any piece is cut. Split the original quantity and allocated price without changing the total or duplicating a payment. For an already confirmed group, preserve the original agreement and partition its allocation, not its history. Allocate any rounding remainder deterministically by stable item order. Copying a design is a new job, never a copy of approval, settlement or delivery. A later repair references the delivered item; the delivery remains closed. A repeat order references the chosen garment and its fitting history. Record keep/change/ignore against each proposed adjustment on the new item. Apply accepted deltas only once and never if already reflected in the selected sample.

**Pricing.** Use the seven categories in [REQ-005](./02-requirements.md#req-005--agree-a-price-once). For non-negative lines, amount = explicit override or `floor((quantityThousandths × ratePaise + 500) / 1000)`. Sum rounded lines, apply a valid discount once, then replace with a reasoned final override if present. On agreement freeze the breakdown and reject allocations that do not sum to the agreed paise. New charges use linked agreed work; reductions use credit. For cancellation remove the cancelled allocation once and retain only separately agreed fees. Do not rewrite receipts.

**Ledger.** Store receipts and non-cash credits as positive settlements, cash refunds as negative. A correction references the original settlement in the same order, retains its cash or credit category and offsets its sign. Validate the type and remaining reversible amount under the lock. A real refund is a cash movement, not a correction to a valid receipt. Balance = active agreed allocations plus retained fees minus signed settlements. A negative balance remains visible. Aggregate agreements and payments independently before joining to orders. Never sum a payment once per garment.

**Regression example:** ₹2,200 agreed − ₹600 cancelled = ₹1,600 active. Cash is ₹500 + ₹1,100 − ₹100 refunded = ₹1,500. A further ₹100 non-cash credit leaves ₹0 due. There are still four historical items and one prior delivery. Replaying any command changes none of these figures.

**Read models.** Compute today’s lists and weekly workload in scoped SQL. Sum unfinished booked quantities by promised week, including holds; separate fittings and ready pickups. Preview proposed dates against weekly piece capacity. Show the target finish date (promise minus the buffer in local calendar days) and flag a target already in the past. On reschedule, remove the current contribution before adding the proposed one. Show the impact before confirmation; a preview writes nothing. Count each booked, non-fully-cancelled order once. Attribute active agreed value to the local booking date, not draft creation or payment. Net cash includes signed cash movements and their corrections by business date, excluding non-cash credits. Use local half-open date ranges. Outstanding money and property survive delivery and cancellation.

## 6. Measurements, drafts and physical cuts

### 6.1 Resolve the input before drawing

The [measurement dictionary](../engineering/01-measurement-specification.md) owns landmarks, garment bundles, conditional fields, repeat rules and freshness. Each method declares a supported construction, fabric, options, required inputs and checks. Never infer support from the catalogue. An incomplete sitting is useful and savable; it is not a cutting basis.

1. Parse the original unit and fraction once. Store `34½″` as entered and 876.3 mm as its value. Never feed rounded display numbers back into the draft. Missing, zero, declined and unknown are distinct.
2. Resolve each compatible key, not an entire latest sitting. Show the newest uncertain value instead of silently falling back. Stable readings require reconfirmation and normally expire at 24 months; volatile readings at six months, or three for fitted blouses/recent issues. Changed levels, support, body or method can invalidate earlier. Reconfirmation does not reset the date.
3. Follow the provisional repeat classes: point/drop 4 mm, lengths, widths, arcs, flat readings, short passages, seam walks and armhole loop 5 mm, remaining whole girths 8 mm. One reading is provisional. For two agreeing readings take their mean. If they disagree, confirm units and landmarks, take a third and use the median only if a pair agrees. Otherwise require remeasurement. Preserve all readings and the resolution rule.
4. Resolve each target exactly once: body plus approved room, finished sample plus an agreed delta, or a chosen design dimension. Seam, hem and letting-out allowances come later. A flat sample is not automatically a circumference. A sample cannot supply unobserved body-only checks. A changed hem level requires its own round.
5. Return missing, remeasure, confirm, trial-only and blocked reasons separately. An unusual shape is not an error by itself. Make fit corrections explicit proposals scoped to wearer and compatible method; never learn from a sewing error or add a preference already present in a sample.

**Regression case:** follow the [repeat and freshness policy](../engineering/01-measurement-specification.md#3-one-repeat-and-staleness-policy), not a mean or full-spread test for a disputed triple. For length readings 400, 409 and 401 mm, the first pair disagrees, the first and third agree and the result is **401 mm**, not 403.33 mm. Both the resolver and independent validator must implement the dictionary’s rule. Retain this counterexample as a regression test.

### 6.2 Drafting and revision lifecycle

Use the [PatternDocument v2 contract](../engineering/02-pattern-engine-specification.md) for geometry. The application adds source versions, approval identity and physical evidence around it. No arbitrary formulas from users. Each versioned garment method supplies a draft function and a separately maintained set of checks.

```text
Confirmed sources + design + chosen adjustments
    → DraftRequest (all defaults resolved, method and dictionary versions)
    → recipe → geometry → published PatternDocument OR refusal with reasons
    → independent RuleSet → report with findings and omissions
    → immutable snapshot + revision → explicit approval → transfer proof
    → physical-use decision + order checks → actual cut
```

**Geometry.** Millimetres, double precision, x right/y down, lines and cubic Bézier segments. Give pieces, edges, joins and marks stable IDs. Generate stitch paths first, derive outward cut paths once including edge-specific seam/inlay, corners and folded darts. Zero allowance at a fold. Reject non-finite values, self-crossings, doubled-back edges and unsupported constructions. Use bounded subdivision and independent checks, not screen pixels, for distances. Round published geometry once to 0.001 mm before validation and persistence.

**Validation.** Independently walk actual paths, closed darts, paired seams and each notch interval, including planned ease. Recalculate target sizes and check allowance coverage on short as well as long edges. The drawing cannot supply its own tolerances. Required failure or missing mandatory evidence blocks approval. Optional omissions and warnings require explicit acknowledgement by finding ID. A clean report claims only the named checks.

| Style | Specific rejection / trial cases |
| --- | --- |
| 023 · Darted blouse | Measure armhole depth and round independently, derive sleeve cap from the drawn armhole, check front/back separately and reject dart legs differing by more than 0.25 mm. Cross-cut grain and fitted patti need separate evidence. |
| 024 · Straight pant | Close waist darts before comparing; check pull-on and foot passage, rise, inseams and leg room. A 20 mm crotch-length increase changes the drawn path by 20 ± 2 mm or refuses. |
| 025 · Straight kameez | Use nape for back balance, compare slit and hip in the same frame, match darts, shoulders, sides and sleeve. Do not assume a hem-up slit value is shoulder-down. |
| 026 · A-line kurti | Reuse the kameez construction with explicit flare. Recheck sweep, hip clearance without slits and usable width; never shrink the pattern to fit fabric. |

**Preview.** Post a typed message containing request ID, item ID, basis version and resolved request to a module worker. Accept only the newest matching response; changing items or logging out discards pending work. SVG uses the document’s millimetre viewBox, with separate stitch, allowance, cut, marking and comparison layers. Invert the screen transform for inspection; calculate dimensions from geometry. Zoom never means calibrated life size.

**Save and approve.** On save the server loads trusted sources, resolves choices and reruns the pinned method outside the lock. Compare with the preview the tailor saw. On mismatch, show the authoritative differences and require review. Under the write protocol recheck dependencies, then append snapshot and revision together. A preview edit is not a persisted revision. A refusal has reasons but no usable outlines. Retain a failed check report with its drawing for diagnosis, never as an approved template or estimator input. Approval separately rechecks currentness, checks and acknowledgements. An approval of the drawing permits paper review, not automatic use on cloth.

**Identity and history.** Store the complete request, input sources and dates, method, dictionary, engine/build, rule and document versions, parent, report and finished drawing. Use the contract’s canonical sorted input and whole-micrometre output SHA-256 fingerprints (`sha256-um-1`), never a database JSON string or PDF byte stream. Preserve semantic array order. Reopen from the stored document, not the current recipe. A differing new draft calls for comparison; a saved document failing its own integrity check blocks transfer pending recovery. Neither overwrites the original.

A basis change (wearer, selected reading, relevant design, adjustment, allowance, material or rule version) invalidates current approval and transfer eligibility without deleting prior facts. A new sitting prompts review, not silent substitution. Payment or note changes do not redraw geometry. A printer change invalidates print proof, not the drawing.

### 6.3 Transfer is a measurable step

Both routes consume the **same stored, approved drawing**, including the original cut paths. Do not reconstruct allowances in a renderer. Identify every transfer by revision ID, drawing fingerprint, route and exporter or guide version. Mark obsolete versions as history. A reprint does not create a fresh cut or imply that the pages were checked.

**A4 printing (020).** Follow the [calibration](../engineering/03-pattern-transfer-specification.md#2-a4-calibration) and [tiling and assembly rules](../engineering/03-pattern-transfer-specification.md#3-tile-geometry-and-assembly). For a new profile, measure three samples and check all four margins. Use the actual printable rectangle after measured margins. For each piece, place overlapping tiles with stride = printable span − overlap (start with 10 mm). Cover the whole bounding grid initially; do not skip apparently empty interior tiles. Convert mm to points by `mm × 72 / 25.4`, clip consistently, and print piece, row, column, revision, alignment marks, map and calibration references. Keep personal details off pages. Package the browser PDF build only in the print worker.

- Independently derive expected page cells and neighbours from the source bounds. Reject missing, duplicate or mixed cells; test rendered seams, clipped lines, notches and internal marks against the source. A manifest generated by the same exporter cannot be its own proof.
- Confirm actual-size print settings, 99.5–100.5 mm in both directions for the 100 mm square and at most 2 mm error across a 500 mm assembly. Record printer/profile, paper, scaling and measurements. Invalidate proof on a profile change. The software verifies the file; the tailor checks the physical pages.

**Guided marking (021).** Follow the [marking procedure](../engineering/03-pattern-transfer-specification.md#4-guided-marking-without-printing). Generate ordered steps from the piece frame: grain/fold, origin, perpendicular baseline, measured points, curve stations, joins, allowances and final checks. Use full-precision coordinates until display; verify diagonal spans and contours. Test each applicable curve twice against a paper master. Keep the provisional experienced-marker limit of 3 mm and record the tailor’s own acceptance separately. A failed or unproven route cannot qualify customer work. Guided chalk marking is not hand drafting.

### 6.4 Qualification and the irreversible cut

Use the [physical validation guide](../engineering/04-physical-validation-guide.md) to record the evidence. Keep four independent answers: **are the measurements complete, is this drawing approved, was this transfer verified, and is this method supported for this use?** Show every unmet condition. Material readiness and commercial agreement are additional order facts, not pattern findings.

- Use an explicitly trial-only, unbooked item for workshop work. Reuse the same wearer, measurement, revision, approval and transfer relationships. Exclude it from billing, promises, production cuts and customer slips. Record a supervised toile only after the paper checks; preserve refusals and failed attempts at any level.
- Group attempts by method and rule versions, construction/variation, material, body range and route. Count distinct wearers and garments separately. A refit is not another garment; a corrected garment is not unchanged. Keep failures, assistance and pending outcomes visible. Derive permission from evidence, not a writable “qualified” flag. A print profile change requires recalibration, not a different fit history.
- Apply the [physical-use table](./02-requirements.md#one-cut-decision-two-drafting-methods) cumulatively. Digital only → paper. Verified paper → supervised trial cotton. Three passing wearers across sizes → low-risk family cotton. R2 plus supervised evidence on ≥10 distinct wearers or ≥15 garments with ≥80% unchanged, recorded alterations and no re-cut → everyday customer cotton within scope. Precious cloth additionally needs that wearer’s previous good fit, relevant fabric/style evidence and explicit review. No automatic inheritance across changed methods or untested variations.
- The preview and the final command call the same decision function. The final check always uses current server data. A printer proof, a style preview, a new client measurement or a newer revision alone cannot move an item to Cut.

```text
ConfirmCut, inside the scoped write protocol:
  Load current item, wearer, selected sources, property, price and holds.
  Require one booked production piece needing a cut, not held, delivered or cancelled.
  Require Booked stage for the first cut, or the current cut as re-cut predecessor.
  Recheck measurement/sample basis, design, cloth, supplies, agreement and markings.
  If hand-drafted:
      require the tailor's own verified markings and any relied-on sample in hand;
      prepare a new manual snapshot.
  If generated (printed OR guided):
      require matching current snapshot, approved revision, verified transfer
      and permitted use for this wearer, method, material and style.
  If blocked: return every reason; change no stage or evidence.
  If the tailor confirms actual cutting:
      persist the manual snapshot if needed, append cut, attach its exact proof references, advance current cut and stage,
      append timeline entry and command receipt; commit together.
```

An alteration refers to the cut it changes. A re-cut also requires the previous cut, reason, additional cloth, a new snapshot and, for generated work, a new approval and proof. A delivered item stays closed. For a later alteration, create a linked service; attach fittings to the service and optionally the original cut. A confirmed preference can influence the next garment only through an explicit choice.

## 7. Access, privacy and recovery

**Owner identity (T003).** Bootstrap the one owner through a restricted one-time operation using Better Auth, never a public setup route. Enable email/password, disable public sign-up and require neither email delivery nor social login. Configure the same Argon2id hash and verify functions for setup, sign-in and reset, with a library-generated salt. Start at 64 MiB, three iterations and one lane; benchmark and cap concurrency. Rate-limit login and recovery by account and source, use generic denials and never log credentials or request bodies.

**Sessions.** Use Better Auth’s PostgreSQL sessions and signed, host-only `HttpOnly; Secure; SameSite=Lax` cookie, path `/`, no Domain. Set a seven-day maximum without sliding refresh; shorten on shared devices. Disable session cookie caching so a revoked session fails on the next protected request. Create a fresh session on sign-in and revoke it on sign-out. The [Better Auth session schema](https://better-auth.com/docs/concepts/database) stores a session token, not just a verifier. Restrict access to those rows and keep the signing secret separate from database backups.

**Recovery (T004).** Let the owner revoke other sessions. Generate high-entropy printable recovery codes, show them once and consume each atomically. Reset credentials through Better Auth, revoke all previous sessions and codes, then issue fresh codes. A partial reset must not restore old access or allow code reuse. With no codes left, require independent owner verification by the restricted operator. No public reset bypass.

**Installable PWA (T003).** Serve the same app in a normal browser and a standalone window over trusted HTTPS. Link a web manifest with stable ID, name, short name, scope, data-free start URL, standalone display, 192 px and 512 px icons and a maskable icon. Provide an Apple touch icon. Support the browser’s install or Add to Home Screen flow without requiring installation. The loopback Compose binding is for the host only.

- Show the public shell until the server verifies the session. Open sign-in if signed out, Settings initially for the owner, then Overview once available. Recheck on resume and history restoration before revealing records.
- The service worker may cache only explicitly listed public, versioned assets and a generic offline page with **Retry**. Never cache application responses, auth, customer data, photos, exports or server functions. Bypass non-GET requests. No background write replay. Keep interrupted work on the open screen and use [receipt reconciliation](#the-write-protocol) after reconnecting. Don’t force an update or reload over unsaved work.

**Request protection.** Set Better Auth’s base URL and trusted origin from `APP_ORIGIN`, keep its origin and CSRF protections enabled and mount its secret only where needed. With a custom Start configuration, explicitly register `createCsrfMiddleware` for server functions. Enforce the full configured origin on every unsafe browser request, including uploads, login and recovery. Do not trust a client-supplied host or rely on route guards. Use private no-store responses, a restrictive content policy compatible with workers, and no third-party analytics containing customer data. Cache only public static assets. On logout, session loss or account change, clear Query and form state, pending IDs, worker buffers and object URLs across tabs. Recheck the session before revealing restored history pages.

**Photos and sharing.** Require a known subject and separate permission for capture and sharing; block photos of flagged minors. Accept JPEG, PNG or WebP only after checking decoded content. Initial limits: 10 MiB input, 25 megapixels, one frame. Auto-orient with Sharp, resize to a maximum 2,048 px long side and re-encode without metadata. Store only the result, capped at 2 MiB; give a clear retry if it cannot fit. Use encrypted storage for PostgreSQL and SeaweedFS and encrypt backups separately; a Compose volume alone supplies neither guarantee.

**Attachment lifecycle (T005).** Use bucket-scoped application credentials, separate from administration and backup credentials. Never expose keys or the S3 endpoint to the browser. A single-node volume survives a restart, not loss of the host.

1. Check the session, scope, subject, permission and command receipt before processing. Upload only the sanitised result to a fresh, immutable random key. Do not include names or original filenames. Verify the stored size and checksum outside the database lock.
2. Under the [write protocol](#the-write-protocol), recheck access, consent, minor status, versions and receipt, then commit the attachment reference and receipt together. Only committed, active references are readable. Never claim that an S3 write and a PostgreSQL transaction are atomic.
3. On a lost response, reconcile the same command ID before retrying. Clean up failed or duplicate uploads after checking for committed references and excluding in-flight uploads. Never delete on an uncertain commit. On read, re-authorise by workspace and relationship, resolve the key server-side and stream through the private route with `Cache-Control: private, no-store`. A missing or corrupt object is a recovery error, not a new empty photo.

**Customer slip.** Build the slip from an allowlist, never a screenshot of the private order. Include only agreed item descriptions and supply responsibilities, dates, price breakdown, settlements and balance. Prepare the text or image before the share gesture, check device support and offer copy/download if file sharing is unavailable. The tailor chooses WhatsApp and the recipient. Sending, cancelling or displaying a QR does not change the ledger.

**Backup and erasure.** A host scheduler invokes the short-lived `ops` backup command. It streams `pg_dump -Fc` with a dedicated all-records backup role into `age` encryption. Keep the encrypted copy off the primary host and the decryption identity separately. Provision roles and required extensions from reviewed configuration before restore. Start with daily backups and a monthly isolated restore rehearsal; these are proposed operating defaults, not a promise of zero data loss.

From T005, pair each dump with an encrypted manifest of referenced objects from the **same database snapshot** and encrypted copies of those immutable objects. Coordinate deletion with the copy or fail the backup if a referenced object disappears. Verify counts, sizes and checksums before marking a set complete. Never use a live bucket listing as the restore manifest.

1. Export only the requested person’s records, censoring other wearers in shared orders. Archive is reversible hiding. Confirmed erasure enumerates references including copied inputs, drawings, photos, logs of fitting outcomes, exports and cached copies. Do not cascade deletion from a shared contact to another wearer. Where a relationship or retained transaction must survive, replace personal fields with a non-identifying reference and remove identifying copied content. Keep only justified financial facts and disclose the retention reason. Recompute affected qualification from surviving evidence.
2. Before reporting successful erasure, durably record an opaque deletion instruction in a protected journal independent of restorable backups. Immediately deny access to affected attachments and retain their opaque keys in durable deletion work. A repeatable operation removes affected records and deletes the objects, including retained versions if enabled. Verify removal before reporting completion. Keep pending work retryable and inaccessible; retain instructions until no older backup can return the data. External copies already shared by the tailor cannot be recalled.
3. Restore the matching database and object set in isolation. Replay later erasures against both stores **before** permitting reads, verify every surviving reference and checksum, invalidate restored sessions and old recovery codes, and re-establish owner access. At T004 verify the owner and saved units. As each feature arrives, extend the rehearsal to a historical cut and drawing, a photo, a payment balance, a shared-family order and an erased person’s absence. A failed rehearsal is a recovery defect, not a successful backup check.

## 8. Verification and operational signals

Run the relevant software checks as part of the implementation that introduces or changes the behaviour. Use the [pattern regression cases](../engineering/02-pattern-engine-specification.md#7-regression-cases-for-the-first-implementation) as each style arrives. Report missing physical evidence separately; it limits real use, not software delivery.

| Boundary | Required evidence before relying on it |
| --- | --- |
| Every vertical slice | A user can perform, save and reopen the action. Test the named acceptance case, invalid input, unauthorised access and an interrupted save. Include migrations and regressions in the same slice. |
| PostgreSQL | Fresh and upgrade migrations; two workspaces sharing a reused pool connection; absent scope denies access; cross-workspace references fail. Race two tabs posting the same payment, cutting, returning property or cancelling. One fact per intent, no stale overwrite. |
| Identity and PWA | In the Bun image, deny direct sign-up and invalid origins; test expiry, revocation and signed-out relaunch. Check installed and browser launch on Android and iPhone, desktop browser fallback, cold offline launch, interrupted edits and an update with a dirty form. Inspect caches for private data. |
| Media | Deny anonymous S3 and cross-workspace reads. Interrupt upload before and after the database commit; verify one visible photo and safe orphan cleanup. Stop media and still save a booking. Reject incomplete backups and restore an erased-photo case. |
| Order book | Replay the family order and cancellation in §5. Verify partial delivery, no-cut services, repeat fitting, a hold across the due date, month rollover, a credit and a refund. |
| Measurements and geometry | Unit and property tests for fractions, levels, third readings, stale observations, sample double-counting, asymmetry and malformed values. Compare 100 fixed requests in the worker and the deployed Bun runtime. Check refused inputs as well as valid outputs. Use independently reviewed geometry and real garments, not defective prototype drawings as correctness fixtures. |
| Transfer and physical use | Parse and render generated PDFs independently; deliberately remove an interior tile, mix revisions and clip a mark. Enforce separate evidence for printer calibration, hand overlays and sewn trials. Revoke an approval’s eligibility after an input change and attempt to use the old print. |
| Browser and recovery | Test a modest Android device on throttled 4G, iPhone Safari and desktop. Targets: main overview ≤2.5 s, recalculation <50 ms, first-pattern PDF <2 s without a crash. Measure cold/warm paths and worker memory. Test offline interruption, logout/back navigation, backup restore and erasure replay. |

Log operation name, random request ID, duration, result code and non-identifying failure category. Track conflicts, refusals, worker failures, database wait time and last successful restore. Never log names, search terms, body dimensions, photos, tokens or raw drawing payloads. A system error must be distinguishable from a method correctly refusing a draft.

### Optional consumers, not prerequisites

- **027:** shopping and private work summaries read material requirements and receipts; separate tailor purchases from customer follow-ups. Neither mutates agreed prices.
- **028:** for a complete, checked drawing, use the [fabric estimation rules](../engineering/03-pattern-transfer-specification.md#5-fabric-and-release-checks) with the saved revision’s cut paths (not a production cut record), all physical copies, grain, fold, nap, shrinkage and usable width. Start with conservative row placement, reject impossible spans and show assumptions. An override is advice, never cut clearance.
- **029:** lazy-load Three.js for a labelled style approximation built from an approved or clearly marked draft revision. At runtime require R2 or higher for the style. Keep “Style preview — not a fitting” visible, including exports. No path from this view to changing qualification.

## 9. Implementation defaults

- **First feature:** [T003](./04-implementation-roadmap.md#1-private-access) owns the application and runtime from the first sign-in. Use the real Settings route, database and migrations. Do not build a separate compatibility project.
- **Measurement entry:** English labels, illustrated landmarks, fractional inches and centimetres. Preserve the original units and method.
- **First construction:** plain cotton darted blouse, A4 first unless directed otherwise. New styles and routes start without physical qualification. Actual fit decisions use [workshop evidence](../engineering/04-physical-validation-guide.md#2-permitted-use), never a software task’s completion status.

### Decisions before real use

| When | What still needs a decision | Recommended starting point |
| --- | --- | --- |
| T003 sessions | Is verifier-only storage of session tokens a firm requirement? | Use Better Auth’s standard database sessions rather than a custom adapter unless that earlier constraint is mandatory. Recovery codes remain verifier-only. |
| Phone access | Home network only, or also away from home? Which host and trusted HTTPS origin? | Keep the database and S3 private. Expose only the app through HTTPS; use private remote access if needed. |
| T004 recovery | Who can verify the owner after all codes are lost, and who holds the recovery material? | Name a trusted operator, document independent verification and keep the backup key separate from the backups. |
| Before sole-record use | How much work can be lost, how quickly must service return, and how long should backups be retained? | Daily encrypted off-host copies risk a day’s work. Rehearse monthly, time the restore and shorten the interval if that loss is unacceptable. |
| T019 erasure | Which financial facts must survive erasure and for how long? | Set the retention period with the owner against applicable obligations. Remove personal details that are not needed. |

### Sources for maintainers

- Local authority: [product intent](./01-product-plan.md), [requirements](./02-requirements.md) and [delivery sequence](./04-implementation-roadmap.md). For workshop rules use the [measurement dictionary](../engineering/01-measurement-specification.md), [pattern engine](../engineering/02-pattern-engine-specification.md), [transfer specification](../engineering/03-pattern-transfer-specification.md) and [physical validation guide](../engineering/04-physical-validation-guide.md).
- Application: [Start SPA mode](https://tanstack.com/start/latest/docs/framework/react/guide/spa-mode), [server functions](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions), [server routes](https://tanstack.com/start/latest/docs/framework/react/guide/server-routes), [authentication boundaries](https://tanstack.com/start/latest/docs/framework/react/guide/authentication-server-primitives), [PWA installability](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [Hono fetch handler](https://hono.dev/docs/api/hono), [QueryClient](https://tanstack.com/query/latest/docs/framework/react/reference/classes/QueryClient), [Form validation](https://tanstack.com/form/latest/docs/framework/react/guides/validation).
- Identity: [Better Auth with Start](https://better-auth.com/docs/integrations/tanstack), [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [password configuration](https://better-auth.com/docs/authentication/email-password), [session management](https://better-auth.com/docs/concepts/session-management), [adapter peer versions](https://github.com/better-auth/better-auth/blob/v1.7.32/packages/drizzle-adapter/package.json).
- Media: [SeaweedFS 4.59](https://github.com/seaweedfs/seaweedfs/releases/tag/4.59), [single-node storage and default S3 access](https://github.com/seaweedfs/seaweedfs/wiki/Quick-Start-with-weed-mini), [S3 client](https://github.com/aws/aws-sdk-js-v3/tree/v3.1197.0/clients/client-s3).
- Data: [Drizzle PostgreSQL](https://orm.drizzle.team/docs/get-started-postgresql), [transactions](https://orm.drizzle.team/docs/transactions), [migrations](https://orm.drizzle.team/docs/migrations), [connection affinity](https://node-postgres.com/features/transactions), [PostgreSQL policies](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [transaction-local context](https://www.postgresql.org/docs/18/functions-admin.html), [row locks](https://www.postgresql.org/docs/18/explicit-locking.html), [database dumps](https://www.postgresql.org/docs/18/app-pgdump.html).
- Runtime and output: [Node releases](https://nodejs.org/en/about/previous-releases), [Compose dependency conditions](https://docs.docker.com/compose/how-tos/startup-order/), [secrets](https://docs.docker.com/compose/how-tos/use-secrets/), [PostgreSQL image and volume path](https://hub.docker.com/_/postgres), [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [Sharp metadata](https://sharp.pixelplumbing.com/api-output/), [PDFKit](https://pdfkit.org/docs/getting_started.html), [Web Share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), [age](https://github.com/FiloSottile/age).
