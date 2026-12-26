# T009 · Software verification

26 December 2026 · [REQ-006](../core/02-requirements.md#req-006--record-money-received-credited-or-returned) · [Plan and product choices](T009-take-an-advance.md) · [Local upgrade](../../README.md#local-upgrade-through-t009) · [Paired recovery](T004-operations.md#encrypted-backup)

The starting checkout was clean at a6d5943. The running sjfoundation journal matched the SHA-256 hashes of 0008 and 0009 at timestamps 1798251019558 and 1798260071249. The older T006 preview contained neither. Only migration metadata was checked there. All writes, failures, backup and restoration exercises used disposable projects with synthetic records.

## What changed

[Order commands](../../apps/web/src/features/orders/store.server.ts) use the existing authenticated workspace transaction and receipt check. The [payment write](../../apps/web/src/features/orders/payment/store.server.ts) verifies the payer, stable item IDs and person revisions against the locked booking. Clients uses the same [order list](../../apps/web/src/features/orders/find/OrderList.tsx) with wearer filtering. A payer who wears none of the garments can see the financial history without acquiring another wearer's work. No cash is apportioned.

The [migration](../../apps/web/drizzle/0010_payments.sql) adds payment facts, not opening entries. The invoker view aggregates allocation leaves and signed payment categories separately. Corrections retain the source kind and link. A negative receipt correction and a negative refund have different meanings. Checks run in both the [calculator](../../apps/web/src/features/orders/payment/ledger.ts) and PostgreSQL. The order revision changes, item events do not. A database guard ties the payment and its command receipt in both directions. The app cannot supply the audit instant or update a payment.

The [entry and review](../../apps/web/src/features/orders/payment/Editor.tsx) and [history](../../apps/web/src/features/orders/payment/Money.tsx) use the saved contact, order, wearer and work. A payment may arrive before pricing. Unknown charges stay unknown. Pending additions qualify the displayed difference. Refunds cannot exceed remaining actual receipts. Credits cannot exceed confirmed charges less prior credits, even if cash has already been taken. A correction offsets only the remaining original amount on its original shop date. An erroneous correction can be compensated by a new entry with a note. No correction chains.

## Evidence against the acceptance matrix

| Case | Observed result |
| --- | --- |
| A | Two ₹600 blouses and ₹650 + ₹350 set allocations gave ₹2,200. Discarded the response after commit. Check and retry sent no second payment. Reopened one ₹500 UPI receipt, ₹0 credits and ₹1,700 due. Meena and Priya retained ₹1,200 and ₹1,000 shares with that same whole-order balance. |
| B | ₹700 cash and ₹1,000 UPI completed ₹2,200. An intentional second identical entry prompted a reminder and could still be confirmed. |
| C | ₹500, −₹500 and ₹450 left ₹1,750 due. Replaying the old command succeeded without posting. Further offsets of the first receipt and offsets of an offset failed. Two competing ₹250 corrections against ₹450 had one winner. Another ₹250 failed and the remaining ₹200 succeeded. |
| D | ₹700 before pricing showed an unknown total. Confirming ₹675 gave ₹25 owed back. Returning ₹25 gave zero. Correcting the refund restored ₹700 net cash. |
| E | ₹500 net cash plus ₹100 credit left ₹75. Reversing the credit left ₹175. The saved ₹675 agreement was identical. An excessive credit, refund or mismatched method was refused. |
| F | With ₹1,600 already active, the two receipts less ₹100 refunded gave ₹1,500 net cash. A ₹100 credit gave zero balance. Calculation only. |
| G | Held quantity three for ₹1,000 split into ₹333.34, ₹333.33 and ₹333.33. The sole ₹500 receipt survived. A ₹125 estimate left ₹500 due on agreed work. Confirming it gave ₹625. Rate and delivery changes and an unpriced copy retained the payment. |
| H | ₹112.78 less ₹100.01 and ₹0.77 gave ₹12. A one-paise receipt on a held job left it held. Tested January booking and February cash, Kolkata midnight, date before booking, future rejection, zero-priced work, invalid decimals and the maximum ₹92,23,37,20,36,85,47,758.07. Both server and database rejected a receipt subtotal above bigint capacity even when a refund masked the excess. |
| I | Rejected signed-out and foreign access, forged fields, wrong payer, item and correction links, direct edits, orphan acknowledgements and conflicting command reuse. Forced rollback after the write left no payment or receipt. Addition versus payment produced one winner. A missing precommit request retried byte-for-byte. Reload after commit recovered once. Reload before commit kept the order inert until Stop attempt fenced the command. A stale review retained input for explicit comparison. |
| J | Repeated and concurrent empty migrations and populated upgrades passed. The archive restored four payment facts including a partial credit reversal, with matching row digests and links. ₹450 net cash plus ₹50 credits left ₹1,700 due. Another studio saw no rows. Old cookie and password failed. The recovered owner reopened the history and both sanitised photo references. |

A separate comparison on the Chromium database found 32 facts, 32 distinct commands and six correction links at inspection. There were zero unmatched receipts for those facts and zero differences between the view and independently summed raw confirmed allocations excluding parents, signed cash and signed credits. This count includes additional synthetic walkthroughs.

## Commands and results

Used Node 26.15.0 with the existing Colima StitchJot profile. Selected installed tool versions for the process only. Ran these commands from the repository root.

```sh
export DOCKER_CONTEXT=colima-stitchjot MISE_PNPM_VERSION=12.23.0 MISE_BUN_VERSION=1.5.0
pnpm -C apps/web exec drizzle-kit generate --name payments
pnpm typecheck
pnpm lint
pnpm test
pnpm -C apps/web exec drizzle-kit check
docker compose config --quiet
pnpm build
pnpm test:integration
sh ops/faults.sh
bash ops/rehearse.sh
git diff --check
```

All passed after corrections. Reviewed the generated migration and added deferred checks, scoped policies, grants and the view. Generation is a development step, never an upgrade instruction. Production build and prerender passed. [Unit tests](../../apps/web/src/features/orders/payment/ledger.test.ts) passed as part of 46 in nine files. All 13 [PostgreSQL tests](../../apps/web/tests/scope.test.ts) passed on PostgreSQL 18. [Faults](../../ops/faults.sh) covered bad SQL, bootstrap, grants, unsafe views, trigger drift, RLS, missing journal entry and incompatible version. [Rehearsal](../../ops/rehearse.sh) exercised populated data through 0008, 0009 and 0010, corrupted archives, missing policies, a concurrent restore and [browser reopening](../../apps/web/tests/reopen-restore.mjs). The data-only dump warns about self-referencing foreign keys. Restore succeeded with constraints enabled.

For the [browser suite](../../apps/web/tests/orders.spec.ts) the project and port below were disposable. Choose a fresh project and free loopback port for each repetition. Use the existing [synthetic setup](../../README.md#start-a-disposable-workspace) and provision the test owner before registration.

```sh
export COMPOSE_PROJECT_NAME=sjfoundation-t005-t009-30931507 APP_PORT=36871 APP_ORIGIN=http://localhost:36871 SJ_DISPOSABLE=1
docker compose up --build -d
docker compose run --rm owner
pnpm test:browser
pnpm -C apps/web exec playwright test orders.spec.ts -g M04 --output=/tmp/sjt9-m04
```

The full Chromium run passed 71 cases across T003–T009. The additional M04 case passed separately, bringing the total to 72 distinct cases. Six selected WebKit cases passed on another loopback project with a temporary TLS certificate, certificate errors ignored and service workers blocked. The temporary Playwright configuration used one worker and the command `pnpm -C apps/web exec playwright test --config "$d/wk.cjs" -g 'M0[123]|Q04|Q06|Q17'`. This covered money, the festival order, splitting and large amounts.

## Findings and limits

- The old upgrade helper assumed ten migrations meant archive version 10. Explicitly tested that 0009 still reports version 9. The migrator now compares installed journal entries and hashes to the reviewed files.
- PostgreSQL attempted to check locking privileges on restore even inside a conditional expression. Moved the restore branch ahead of the runtime row lock. The isolated loader keeps restricted grants and deferred integrity checks.
- Initially the history reused a quote selector and the additional summary pushed lazy photos below the viewport. Separated history selectors and scrolled into the photo section before checking display and reload. Targeted the linked validation summary separately from each field alert. The pending order remains visible and inert while reconciliation is required.
- Inspected phone and desktop entry, review and saved views. Moved the saved balance first and included the confirmed entry in feedback. Browser checks covered 320, 390, 768 and 1440 CSS px, long names, 200% text, grouped paise, 48 px targets, decimal input, focus, Escape, reduced motion and reload.
- No live payment processing, production upgrade, physical handset, screen reader, field study or off-host backup was exercised. Unsaved typing stays only on the open screen. No workshop qualification changed. T010 / REQ-007 remains separate.

## Independent review

Compared the uncommitted T009 implementation and redesign with committed T008 at `a6d5943`. Read the installed baseline’s journal only. Schema 9 contained `0008_pricing` at `1798251019558` with SHA-256 `54ff3f1d157116f9ebd92d8084c4a6d36300e5465d88477b51d0c4b414b50f63` and `0009_pricing_integrity` at `1798260071249` with SHA-256 `6308097e8617dd7ce41670508c8b97d83845f816ef2711db79e70b61f67a8233`. Shared-price and split amounts come from confirmed allocation leaves. Rates, sealed agreements, quantity replacements, booking events, older receipts, user identities and photo references survive upgrade. Operational tests used disposable databases and media volumes. The migration SQL was preserved byte for byte.

### Findings, corrections and regressions

| Severity | Reproduction, expected and observed behaviour | Cause, correction and regression |
| --- | --- | --- |
| High | Commit ₹500 on a ₹675 order, drop the response, sign out, then sign back in. The earlier build showed no attempt to reconcile despite an unclear outcome. The tailor should be able to confirm the saved entry before collecting again. | Sign-out erased the generic pending-order reference. Keep an opaque payment reference for that workspace in tab storage and validate the recovered acknowledgement against its order and operation. M12 checks that a different workspace cannot use the marker and the original owner sees the ₹175 balance and one settlement. |
| High | Commit the same ₹500 and return the acknowledgement, then fail the detail fetch. The earlier build left Record payment and Give credit available next to the old balance. A usable balance requires a refreshed order. | Cached detail survived the query failure with active money buttons. Preserve the acknowledgement, show the refresh failure and disable money actions until a successful read. M11 checks the denial and recovery. |
| Medium | Set the browser clock two days ahead. The prior build proposed 28 December while the shop date was 26 December. A valid entry should start on the shop’s current day. | The form consulted the device clock after the server supplied the workspace date. Use the fresh order response for the default, input ceiling and projection. M11 exercises the same skew. |
| Medium | In two tabs prepare different payments or corrections. Save the first. The earlier review stayed actionable until its submission was rejected. When refreshed data already shows changed work, show comparison before the next confirmation. | Query invalidation refreshed the details but the editor only received the result of an explicit conflict. Use the latest order in review and preserve the entered amount, date and note. M02 and M08 check the comparison, repeat warning and exhausted correction. The locked server check still covers contention before refresh. |
| Medium | Resend the same payment ID with `500.00` in place of `500`. The earlier implementation treated equal payment amounts as different intents. A changed amount still must conflict. | The digest used raw decimal spelling. Normalize magnitudes to integer paise in new payment fingerprints while accepting exact legacy fingerprints. PostgreSQL integration exercises both forms and changes to the amount, method, order, operation, date and source. |
| Medium | On isolated PostgreSQL replace the payment policy’s write predicate with `false` or grant `BYPASSRLS` to the app role. The earlier readiness endpoint returned 200. Readiness must flag access drift before work resumes. | The probe checked policy presence, but not both definitions or effective role flags. Check reviewed payment and receipt predicates, applicable role policies, runtime role attributes and receipt immutability. The fault suite checks missing and changed policy, inherited policy, grants, invoker views and disabled triggers. |
| Low | Terminate the disposable 0010 migration connection after table creation but before commit. The transaction rolled back, but the migrator emitted an unhandled client error stack. The migration should fail through its normal redacted error path. | The PostgreSQL client emitted a connection event outside the awaited query’s error handler. Handle the event without exposing connection details. The populated rehearsal requires a nonzero exit, redacted error, unchanged journal and data, and a successful retry. |
| Low · Test fixture | In a full Chromium run, the first photo tests after C17 intermittently saw unavailable storage. They passed when run on a stable disposable stack. The outage fixture must restore a writable bucket before the next browser test begins. | C17 returned immediately after starting the SeaweedFS container. Reuse the existing private object round-trip probe from the Orders outage test to wait for storage. C17, C25 and C26 exercise restoration and the succeeding upload paths. |

### Independent financial and recovery evidence

The integration fixtures derive charges from raw confirmed allocation rows without children. They sum payment amounts by signed category and verify original and correction relationships, then compare those results with `order_money` and the scoped server response. Expected values are literal paise and use no production ledger calculator. The browser checks compare the same outcomes after reconciliation and reopening.

| Case | Evidence in paise |
| --- | --- |
| Festival and repeats | 220000 agreed and 50000 received gave 170000 due. The interrupted UPI command had one fact. A separate equal receipt added another 50000. A replay after a newer write added nothing. |
| Corrections and races | 50000, −50000 and 45000 left 45000 net cash and 175000 due. The original and both later facts remained. Two partial offsets of 20000 and 30000 exhausted a fresh 50000 receipt. Excess and cross-order offsets failed. A competing excessive correction could not create a second over-limit fact. |
| Refund and credit | 67500 agreed and 70000 cash showed −2500. A 2500 return gave zero and its correction restored −2500. In a separate credit case, 50000 cash with 10000, 6000 and 0 net credits left 7500, 11500 and 17500 due. Cash stayed constant. |
| Worked change | With 160000 active charges, 50000 + 110000 − 10000 gave 150000 cash. A separate 10000 credit gave zero. This fixture starts after exclusion of the 60000 allocation and does not produce another movement. |
| Split, additions and wearers | Current shares 33334, 33333 and 33333 conserved 100000 through repeated splits. One 50000 advance left 50000 due. Confirming 12500 extra work raised due to 62500. A mixed family with set shares, superseded parents and multiple settlements gave 212500 agreed, 60101 cash, 5025 credit and 147374 due on agreed work. Pending and copied work remained unpriced. A held item kept its status and historical agreement. |
| Exact amounts, unknown charges and dates | 11278 − 10001 − 77 gave 1200. Two independently rounded half-paise lines produced 2, and a 1 advance left 1. Maximum signed bigint, checked aggregates, explicit zero, pending prices and month boundaries had separate assertions. Cash and credits followed their own saved shop dates. A correction used the source’s business date and retained its separate audit instant. |
| Encrypted paired recovery | Populated T008 preserved its earlier jobs, agreements and private references. A late interruption in 0010 rolled back its schema and journal changes, and a subsequent run created an empty payment table. The paired archive restored four signed facts, their links, 220000 agreed, 45000 cash, 5000 credit and 170000 due. Raw totals, view totals, row digests and both reopened photo references matched. Old credentials and wrong-workspace reads failed. |

Refunds are allowed up to net cash already received, and credits up to agreed charges less earlier credits. These gates support receiving money before the final price, preserve unknown totals and avoid unintended negative cash. The later cancellation workflow will have to supply active leaves and retained fees while preserving existing settlements. Sharing, cancellation, delivery and reporting were outside this review’s implementation scope.

A raw query on a Chromium database independently compared charge leaves and signed payment sums for 68 orders. Among 81 facts and 15 corrections, it found 81 distinct command keys, zero view disagreements, zero invalid correction links or excessive offsets, and zero unmatched receipts. It also found a festival fixture at 220000 agreed, 50000 received, 170000 due and one command. Another fixture, after the final instalments and 12500 of additional work, had 232500 agreed, 220000 received, 12500 due and three distinct commands.

### Independent checks and handoff

Typecheck, lint, production build with prerender, Drizzle check, Compose configuration and `git diff --check` passed. The unit suite passed 47 tests, including 270 exhaustive small correction combinations. PostgreSQL passed 15 integration tests, including receipt versus price/addition, receipt versus split, competing corrections, denial of forged facts and rollback without an orphan receipt. The operations checks passed 22 fault and drift cases plus bootstrap, migration journal and paired encrypted restore rehearsals. The complete Chromium rerun passed 80 cases. Dedicated C14 requires a `sjfoundation-t005-` project and passed separately. The new money interruption test covered both sides of commit for refund, credit and correction and sent the same command on retry. The paired restore reached the order and both sanitised photos in an isolated browser session.

The independent Chromium and WebKit walkthroughs covered 320, 390, 768 and 1440 CSS px layouts, long names, maximum amounts and paise, 200% text, a short keyboard viewport, focus return, visible errors, announcements, forced colours and reduced motion. At 400% Chromium tab zoom, entry, review and history each stayed within 320 CSS pixels, with a 48 px minimum on measured controls. Fourteen selected WebKit cases passed on loopback HTTPS. The standard Chromium failure injection used loopback HTTP. A temporary HTTPS proxy also cut the real Chromium response after payment commit, and reauthentication recovered one receipt despite repeated transport attempts. Physical Android and iPhone keyboards, TalkBack and VoiceOver speech, outdoor legibility, an incoming call or OS eviction, and field observation with the tailor remain unverified. No production data was upgraded and no workshop authorisation changed.

Local deployment follows the [T009 upgrade procedure](../../README.md#local-upgrade-through-t009). Quiesce old writers, preserve the known-good paired backup, apply 0010 over the two verified pricing migrations, refresh operations grants and confirm readiness before recording money. An earlier archive needs the matching release. T010 / REQ-007 is the next eligible implementation task.
