# T004 · Recover access without exposing records

25 December 2026 · [Roadmap and mapping](../core/04-implementation-roadmap.md#requirement-mapping) · [REQ-001](../core/02-requirements.md#req-001--open-and-recover-a-private-workspace) · [REQ-016](../core/02-requirements.md#req-016--recover-work-and-honour-a-privacy-request)

## Outcome and limits

An owner keeps a printed sheet away from the phone, can remove a lost device and can reset a forgotten password without email delivery. On returning, the same studio and units are there. Losing the sheet **and** password requires independent verification, not a second registration. An operator can rehearse recovery of all studios on a separate host without restoring access from the snapshot.

REQ-001 has no upstream requirement. Build on the [T003 implementation](T003-verification.md#registration-and-dashboard), not its superseded registration plan. Its physical installation checks remain open. REQ-016 starts now for PostgreSQL only; 014/015 concern its later full journey. No photo set until T005, person export/erasure until T019, full installed journey until T020. No OTP, mail, staff, trusted person designation, scheduler, cloud destination or production cutover. [Shared rules](../core/02-requirements.md#4-shared-rules-and-edge-cases) apply; this grants no physical qualification.

## Baseline and evidence

The existing SPA checks access in the shared layout, primes Query, and masks history/resume. The worker only saves the offline page. The HTTP allowlist limits Better Auth to login, registration, logout and a boolean check. Normalised unique email and a registration trigger establish a separate workspace. Registration already binds Drizzle to one checked-out client; **login currently creates a session through the pool before owner checks**. The workspace store locks writes, scopes via local actor/workspace settings and records receipts. Version 2, the optional empty-install bootstrap and private media check stay intact.

| Evidence reviewed | Decision and rejected alternative |
| --- | --- |
| [Better Auth sessions](https://better-auth.com/docs/concepts/session-management), [security](https://better-auth.com/docs/reference/security), [passwords](https://better-auth.com/docs/authentication/email-password), [adapter](https://better-auth.com/docs/adapters/drizzle), [source](https://github.com/better-auth/better-auth/tree/v1.7.32/packages/better-auth/src) | Context7 returned nearby 1.7 guidance; installed 1.7.32 wins. Its email flow expects a verification token; don't manufacture one or expose that endpoint. Use the typed auth context's password and internal adapter methods, not raw password writes in HTTP handlers. These internals are version-sensitive: recheck on upgrade. Session endpoints use bearer tokens or freshness checks; use bounded owner projections and adapter deletion server-side instead of forwarding their results. |
| [Start](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions), [Router](https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes), [Query](https://tanstack.com/query/latest/docs/reference/QueryClient), [Form](https://tanstack.com/form/latest/docs/framework/react/guides/validation) | Keep explicit CSRF and full origin checks, POST secrets, private no-store; navigation isn't authorisation. Router 1.172.1 / Start 1.170.3 keep the shared layout. Query 5.108.9 caches only safe summaries; no mutations with secret variables, automatic retries or offline queues. Form 1.33.6 field validators plus server Zod parsing, never echo parser inputs. |
| [PostgreSQL 18 locks](https://www.postgresql.org/docs/18/explicit-locking.html), [RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html), [Drizzle migrations](https://orm.drizzle.team/docs/migrations), [transactions](https://orm.drizzle.team/docs/transactions) | Use existing Read Committed row lock and forced policies, not process locks. Drizzle 0.45.4 on a pg client uses that connection. Installed adapter updateMany/deleteMany issue DML on supplied db; adapter transaction option defaults off. Verify with a failure after credential change, not just a mock. |
| OWASP [authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [forgot password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [NIST saved recovery codes](https://pages.nist.gov/800-63-4/sp800-63b.html) | Reauthenticate consequential changes, rate limit independently, equalise failed paths, random single-use material above 64 bits, no automatic login. Email identifies, never proves identity. |
| [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html), [age](https://github.com/FiloSottile/age/blob/main/doc/age.1) | Custom archive streams, authenticated encryption to public recipient; verify before load. age doesn't prove sender: protect custody and independently retain checksum. Prefer explicit data allowlist over importing obsolete credentials then scrubbing. |
| [History](https://developer.mozilla.org/en-US/docs/Web/API/Window/pageshow_event), [print](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Printing), [accessible feedback](https://www.w3.org/WAI/tutorials/forms/notifications/), [Base UI registry](https://ui.shadcn.com/r/styles/base-nova/alert-dialog.json) | Hide before history restore and recheck; no-store alone isn't a history control. Isolate printed content; prefer an inline confirmation with visible consequences and password over a modal in a phone keyboard viewport. |

## Transaction and disclosure design

**Review amendment.** [Migration 0003](../../apps/web/drizzle/0003_sheet_generation.sql) raises readiness to v4. The eight new verifiers share an independent random generation marker. A check returns only whether the full generation is active, including after a signed-out reset. Existing codes remain redeemable. Backgrounding, history navigation and two minutes of inactivity dismiss the sheet. The print action requires a fresh online check; native shortcuts alone cannot print codes. The tab retains only the pending command UUID for receipt reconciliation, never the marker, sheet or password. See the [revised runbook](T004-operations.md) for same-snapshot checks and single-transaction restore locking.

1. Add reviewed migration 0002 with a workspace security revision independent of preference versions, scoped recovery verifiers and use/revocation/expiry instants, restricted operator audit, policies, narrow grants and readiness v3. Preserve existing rows; exercise both upgrade and empty paths. Keep the [write protocol](../core/03-architecture-and-tech-stack.md#the-write-protocol) for profile and units.
2. **Settings → Security.** One bounded read for count, revision and active sessions. Require live database session and active owner, never accept actor/workspace. Send only opaque session IDs, coarse browser labels, creation/expiry and current marker. Confirm password under existing Argon2id limits (64 MiB, t=3, p=1, two concurrent); check session again after locking. Revoke one owned non-current session or all others. Never expose bearer tokens, raw user agent or addresses. Resolve bulk at commit, preserve current. Recheck protected writes inside the scope; serialize sign-in completion against reset and reject if credential changed during verification.
3. **Generate or replace.** Eight independent 16-byte random codes, grouped hex for easy transcription and a single legible page. Eight is a usability choice, not a standard: a small set of spare copies; using any one retires the sheet. Store only SHA-256 verifiers of uniform 128-bit secrets, not reversible encryption or fast hashes of passwords. Expire after one year. Verify scoped owner and revision; under lock retire old rows, insert the set, advance revision and receipt together. Match command ID and non-secret intent before version; never fingerprint password. Replay acknowledges but cannot disclose. Lost result: reload status, deliberately replace if needed. No pending secret or replay queue. A stale replace cannot overwrite a later set.
4. **Forgot password.** Signed-out form → normalised email, code, new password and confirmation → throttled POST → lookup auth identity only → scoped transaction → consume matching live verifier conditionally, invalidate siblings, update credential via Better Auth, remove every session, issue new sheet → commit → show once → sign in. Hash outside workspace lock. Use equal work for plausible missing accounts and bad codes, uniform denial, no existence signal in body. Separate HMAC buckets for source and login identifier, including failed attempts; trust overwritten X-Real-IP only behind configured proxy. Limit before expensive work. Never log bodies, token URLs or credentials.
5. **Atomicity.** Use one pg client from BEGIN to COMMIT, bind identity(drizzle(client)) to it. No pool auth writes inside reset. Confirm exact credential row affected and no sessions survive. A thrown write rolls back even consumption. The one-use verifier is the public command guard: duplicate or uncertain resets cannot read a receipt or regenerate secrets. Try signing in with the new password after uncertainty, then replace the sheet; otherwise retry the original code. No false acknowledgement.
6. **Operator.** After separate approved verification, supply exact stable actor, workspace, matching email and unique opaque approval reference via protected input. A dedicated role can execute only a fixed-search-path function, never read studios or bootstrap. Lock, disable credential, delete sessions, retire codes and issue only a short-lived single-use verifier. No default password or new identity. Deliver the corresponding code privately, not via job logs. Duplicate approval fails; investigate uncertain outcomes before reauthorising. Owner chooses password through the normal form. Keep a minimal reference and timestamp, not proof documents. No production use before operator, handoff and evidence policy are approved.

## Screens, lifecycle and performance

Preserve [Selvedge](../design/01-design-system.md) and [mobile insets](../design/02-mobile-viewport.md): Source Sans 3, paper #f5f7fa, sheet #ffffff, ink #172438, indigo #3347a3, muted #526176. Keep one left-aligned column, not additional rail links or dashboard tiles.

```text
Settings → units → Security → remaining codes / replace → password → sheet
                            → devices / remove one or others → password
Sign in → Forgot password? → reset form → fresh sheet → return to sign in
```

Focus the confirmation field, announce errors, return focus on cancel, wrap labels, allow paste and 48 px controls. Use the existing shell, shared controls and keyboard clearance. Print or deliberately save only the sheet (print to PDF); warn about shared printers/files. Keep disclosure in local component memory, dismiss on navigation/history, no cache or storage. Clear Query and forms on session change. Recheck on history, foreground and protected calls; poll visible private tabs for remote loss. An already delivered page cannot be remotely erased while disconnected. Keep old editor state masked on uncertain resume. Use field subscriptions and scoped summary invalidation; check traffic while typing and navigation identity.

## Operations, release and rollback

Manual Compose profile, separate short-lived backup, restore and operator identities. Provision from reviewed role grants; no extra extension required on PG18. Stream custom-format data for user identities, workspace, owner and receipts through age with pipe failure detection. Exclude account, session, verification, throttle and recovery material; recreate disabled credential rows only. Keep operational approvals independently controlled. Restore to a new isolated project, empty migrated schema, no app, fresh role and signing secrets. Check ownership, counts, preferences, policies and denied access before independently re-establishing each owner's access. Reject corrupt, wrong-key or partial sets; discard failed disposable targets, never overlay production.

Propose daily encrypted off-host copies, 30 daily generations pending retention approval, separate offline identity custody and monthly timed isolated rehearsals. Up to a day of loss may be unacceptable: agree loss, downtime, retention, key escrow and destination first. Do not schedule or upload. Release migration and matching server together; drain old writers. On failure stop access, preserve encrypted evidence and forward-fix; never roll credentials back by running an old app or restoring over the source.

## Sequence, acceptance and completion

Implement in order: reviewed schema and settings operations, reset and session lifecycle, operator, encrypted restore, then full regression and handoff. Test each at its real seam. Software completion requires built Bun and isolated PostgreSQL results, not just source review.

| ID | Required demonstration | Method |
| --- | --- | --- |
| R01 | Generate, print/save only codes, dismiss, reload, no persistent plaintext | Browser / print media |
| R02 | Confirm replacement, reject stale/replayed requests, old sheet fails | DB + browser |
| R03 | Valid reset retains profile/units, new password and fresh sheet work | Browser + DB |
| R04 | Used code, siblings, expiry, malformed input and concurrent reuse fail | DB + unit |
| R05 | Unknown/wrong generic, repeated attempts limited by account/source | HTTP + DB |
| R06 | Old password and all old sessions fail; revoke one/all others, keep current | Independent contexts |
| R07 | Wrong owner, expired/anonymous direct calls and foreign origin denied | DB + HTTP |
| R08 | Back/Forward, reload, resume, offline and cross-tab clearing | Browser; installed hardware separately |
| R09 | Lost replies and injected post-change failure never disclose twice or partially commit | DB + network |
| R10 | Operator refuses wrong target/replay, temporary code only, no broad access | Disposable jobs |
| R11 | Encrypted multi-studio restore, bad key/corruption/nonempty refusal | Disposable jobs |
| R12 | Pre-reset backup cannot authenticate, preferences and isolation survive | Restored DB + login |
| R13 | Fresh and prior migrations, readiness and outage | Compose |
| R14 | Registration through Settings, mobile navigation, keyboard, zoom, no typing requests | Chromium/WebKit, 320/390/744/820/desktop |
| R15 | Frozen install, strict types, lint, unit, build, formatting, links and exclusions | Project scripts and diff |
| R16 | Background and idle expiry clear both private and signed-out disclosures | Browser |
| R17 | Replace from another device; the earlier sheet cannot print | Independent contexts |
| R18 | Reconcile a lost replacement response after reload by opaque ID | Browser + DB |
| R19 | Slow Back and failed Forward cannot leave a blank or private screen | Browser |
| R20 | Old-password sign-in racing a reset cannot survive commit | PostgreSQL barrier |
| R21 | Unmapped identity, lost visibility or mismatched counts fail closed | Disposable jobs |
| R22 | Both restore jobs wait for the target lock, exactly one commits | PostgreSQL barrier |

Record actual results separately. No roadmap tick for an unmet software case. Pending physical checks, production identity verification and key custody are not inferred from synthetic rehearsal.
