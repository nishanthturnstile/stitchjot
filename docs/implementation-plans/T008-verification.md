# T008 · Confirm a quote · Software verification

26 December 2026 · [REQ-005](../core/02-requirements.md#req-005--agree-a-price-once) · [Implementation plan and acceptance matrix](T008-confirm-quote.md#acceptance-matrix) · [Using quotes](../../README.md#rates-and-quotes)

## What shipped

- [Pricing](../../apps/web/src/features/orders/quote/pricing.ts) handles the seven categories, integer amounts, estimates, agreed shares and split rules. [Usual rates](../../apps/web/src/features/orders/quote/Rates.tsx) are workspace-specific starting values. A selected rate is copied into the line. There is no automatic price lookup on reopening.
- The [editor](../../apps/web/src/features/orders/quote/Editor.tsx) keeps booking and price review separate. A named draft can carry an unfinished estimate. A booked item can be priced while held. A current estimate reserves its items. Finish or discard it before splitting. Discard an estimate before changing its scope. A shared agreement freezes the set members. A copy starts without a price.
- The [breakdown](../../apps/web/src/features/orders/quote/Breakdown.tsx) identifies the wearer and garment, the original calculation, any negotiated reason, included shares, linked additions and replaced allocations. The [ledger and profile history](../../apps/web/src/features/orders/find/OrderList.tsx) sum the selected items’ current shares. No cash is implied.
- The [order transaction](../../apps/web/src/features/orders/store.server.ts) and [pricing store](../../apps/web/src/features/orders/quote/store.server.ts) use one scoped connection, workspace lock, command receipt and expected revision. Each estimate save appends a revision. A confirmed price_quote is the agreement. A new agreement can link extra work to its base. No reduction command exists.
- [Migration 0008](../../apps/web/drizzle/0008_pricing.sql) advances schema 8 to 9. It introduces four workspace-scoped tables, two invoker views and checks for sealed revisions, membership and conservation. Active shares are leaves. Restore defers self-references and validates constraints before importing objects. The data-only dump warns about circular references on these tables. The isolated restore succeeded with constraints enabled.

## Results by scenario

| Case | Observed outcome |
| --- | --- |
| Q01 · Simple blouse | ₹600 stitching plus ₹150 lining gave ₹750. A ₹50 discount gave ₹700. The reasoned final replacement was ₹675 after confirmation and reload. Missing reason focused the error and linked field. |
| Q02–03 · Service and supplies | A flat service override worked without a unit rate. Customer fabric measured as 2.125 metres was uncharged. An incomplete estimate reopened and could be discarded. A held service retained its price across a date change. |
| Q04 · Festival order | Two blouses gave Meena ₹1,200. The kurti and pant shared ₹1,000 as ₹650 and ₹350 for Priya. Invalid shares blocked review. The four-piece order showed ₹2,200 once. |
| Q05 · Rate change and copy | A separate 320 px browser check confirmed a blouse for ₹600, edited the usual rate to ₹750 and reopened the ₹600 agreement. Its copy started unpriced. Choosing the new rate and confirming brought the order to ₹1,350. Stale rate edits failed in PostgreSQL. |
| Q06 · Split | Two splits of three for ₹1,000 gave ₹333.34, ₹333.33 and ₹333.33. Earlier shares remained readable. Separately linked ₹50 work was also partitioned and conserved in the database test. |
| Q07 · Additional work | A separate ₹125 embroidery agreement was marked “Added after booking”. The family total became ₹2,325. The original set and the new work were both available in history. |
| Q08–09 · Failure and isolation | Concurrent confirmation had one effective result. A matching retry resolved by receipt. A changed payload, foreign workspace, duplicate base, stale writer and attempts to extend sealed lines were refused. Simulated failures checked rollback, retry with identical input, lost acknowledgement after commit, reload and comparison with another tab. |
| Q10 · Existing records | A populated upgrade preserved prior job and family rows, events, assignments, quantities, dates, holds and references. No quote rows were generated. After new pricing, backup and isolated restore, the recovered owner reopened the split, set, held job, draft and private photos. |

## Original implementation checks

All checks used synthetic records and isolated local services.

| Check | Result |
| --- | --- |
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | Passed, including the production bundle and prerender. |
| `pnpm test` | 39 tests in 8 files passed. [Arithmetic coverage](../../apps/web/src/features/orders/quote/pricing.test.ts) includes 2,500 thousandth inputs, 29,700 split steps, half-paise boundaries, explicit zero, invalid decimals and bigint limits. |
| `pnpm test:integration` | 6 [PostgreSQL 18 integration tests](../../apps/web/tests/scope.test.ts) passed, including earlier owner, client, photo and job checks. |
| `pnpm -C apps/web exec drizzle-kit check`, `docker compose config --quiet`, `sh ops/faults.sh` | Passed. Exercised clean migration, bootstrap race, migration failure and recovery. Revoking pricing insertion permission failed readiness and migration verification. |
| `bash ops/rehearse.sh` | Passed. [Rehearsal](../../ops/rehearse.sh) checked populated upgrades through schema 9, grants, encrypted paired backup, corruption rejection and isolated restore. Compared counts and row digests for all four pricing tables, including a superseded estimate, two confirmations and two replacement shares. [Browser reopening](../../apps/web/tests/reopen-restore.mjs) rejected the old cookie and password and verified owner recovery and restored access. |
| Q11–12 · `SJ_DISPOSABLE=1 pnpm test:browser` | 61 Chromium tests passed across T003–T008, including the [Orders flows](../../apps/web/tests/orders.spec.ts), media outage, offline launch, keyboard and recovery. |
| Additional WebKit run | 23 Orders cases passed over loopback HTTPS with a temporary test certificate and service workers blocked. The media outage and offline launch cases ran in Chromium only. A grid fieldset retained the old legend width when resized to 320 px in WebKit. Changed its layout and repeated the suite with the original width check. |

An extra boundary check on PostgreSQL 18 found that numeric division could round up before floor at bigint scale. The database check now uses exact integer division via div on a numeric product. The integration test saved ₹92,233,720,368,547,758.06 plus 0.005 × ₹1 and read back exactly 9223372036854775807 paise. Repeated integration, migration faults, restore, build and all four Chromium pricing cases with this constraint.

For the full Chromium suite, provision the synthetic test owner before self-registration as described in [setup](../../README.md#start-a-disposable-workspace). A run without this fixture failed eight sign-in dependent cases. The fixture is unnecessary for the separate pricing checks.

Responsive checks exercised 320, 390, 768 and 1440 CSS pixels and enlarged text at 320 px. Reviewed synthetic phone and desktop renders, error focus, Escape from review and return to saved work. No physical handset, assistive technology, production upgrade or live backup was tested. Unsaved field values survive recoverable errors on the open screen. A reload can reconcile a submitted command but cannot recover unsaved typing.

## Quotation redesign checks

The [design review](T008-quote-design.md) records the original screens, alternative approaches, chosen layout and measured differences. The redesign retains the pricing calculation, database, permission and receipt contracts above. It changes presentation and validation wording. All records used in these checks were synthetic.

| Journey | Observations and repeatable coverage |
| --- | --- |
| 1–2 · Look up a blouse and agree the usual price | The empty rate book opened directly to the first rate. Search and the named shortcut both worked. Selected ₹600, reviewed, confirmed and reopened the booked blouse at ₹600. Q13 also changed a copy to ₹650.50 without changing the ₹600 usual rate. |
| 3 · Negotiate | Q01 followed ₹750 → ₹700 → ₹675, required a reason, corrected the lining directly from review, then confirmed and recovered a lost acknowledgement. |
| 4 · Mixed supplies | Q14 used customer fabric at no charge, tailor lining at 1.125 metres × ₹100.25, padding at ₹35 and stitching at ₹600. The reopened agreement was ₹747.78. The supplier error opened the right closed charge and focused the dropdown. |
| 5–6 · Five blouses and different sleeves | F09 showed ₹3,000. Separating one left ₹2,400 with the four short sleeves. The puffed sleeve piece showed ₹700 after separate ₹100 work. |
| 7 · Festival order | Q04 checked the ₹650 and ₹350 shares, Meena and Priya’s separate histories and the single ₹2,200 combined amount. |
| 8–9 · Three-piece set in a ten-item order | F10 divided ₹1,000 as ₹333.34, ₹333.33 and ₹333.33. Edit shares returned to the first field. A ₹225 charge on item 10 made the order partly agreed at ₹1,225. Returning to the item list restored keyboard focus. |
| 10–11 · Split and add | Q06 and Q11 preserved ₹1,000 across repeated splits and a retry. Q07 kept the separate ₹125 addition and original set readable at ₹2,325 overall. |
| 12–13 · Rate changes, interruptions and resuming | Q01, Q03, Q05, Q08 and Q13 covered a draft estimate with unfinished lining, save and reload, no confirmation while a draft, conflicting tab input retained, interrupted confirmation, loading and retry, search without a match and declined discard. The ₹750 rate was available for a copy while the negotiated price stayed ₹675. |
| 14 · Pre-pricing orders | Q10 and the repeated restore rehearsal checked previous orders, histories and access. Pricing remains absent until entered. |

Repeated typecheck, lint, production build, 39 unit tests, 6 PostgreSQL integration tests and the encrypted backup and isolated restore rehearsal successfully. The full Chromium suite passed 63 cases. Repeated the nine affected cases in Chromium after the sizing changes. The Orders suite passed 25 cases in WebKit with the loopback HTTPS setup and exclusions described above.

On one WebKit run, Q06 showed the calculated ₹1,050 after splitting instead of the intended fixed ₹1,000. Moving focus on the next animation frame could interrupt fast entry. The editor now focuses newly mounted fields in the same React commit. Q06 checks the override input immediately, the live estimate, both amounts on review and the split after reload. The full WebKit run and five further repetitions of Q06 passed. A separate rapid-entry run retained 30 of 30 different fixed prices through opening, changing and closing details. These checks exercised synthetic records only.

Inspected rendered phone, tablet and desktop screens from 320 to 1,440 CSS px. B11 exercised long names and 200% text. Q13 measured the actual number of text lines occupied by ₹1,23,456.78 beside a long rate name. A separate Chromium run at 400% browser zoom reduced 1,280 × 960 to 320 × 240 CSS px. Entry and review both had a 320 px document width and preserved the grouped amount. Q14 checked visible controls at 48 px or more, forced colours, reduced motion, eight consecutive Tab stops above the footer, and the footer returning to normal flow at 390 × 370. Checked decimal input hints, accessible names, field errors, status roles and the polite total region. The browser suite also simulates a visual viewport resize.

These are browser and code checks. No physical mobile keyboard, VoiceOver or TalkBack session, production data or observed tailor study was involved. Save an estimate before leaving the page to retain unfinished work through a reload.

## Handoff

Follow the [operations runbook](T004-operations.md#encrypted-backup) for a fresh paired archive after migrating and refreshing existing grants. Restore an older backup with its matching release. No payment, credit, customer copy, material intake, cutting, cancellation or delivery operation was added. T009 / REQ-006 is next. Physical qualification is unchanged.

## Independent review against the T007 baseline

Reviewed the T007 commit `899d1af`, the previous T006 single-job changes and the complete T008 working tree. T007's stable item IDs, ordered rows, paired split events, independent holds, family relationship and versioned order remain the basis for quoting. No price was backfilled. All exercises used synthetic data and separate Compose projects. The checks below supersede the earlier test counts.

### Findings and corrections

| Severity | Reproduction and observed failure | Expected behaviour, cause and evidence after correction |
| --- | --- | --- |
| High if database settings drift | In an isolated database, remove `security_invoker` from the pricing views. The unscoped app role saw a quote and then its share. Migration verification still succeeded. | Only the caller's scoped records should be visible. Read privileges alone did not verify view security. [Runtime and migration checks](../../apps/web/src/server/pricing-access.ts) now reject either view setting, extra destructive grants and disabled pricing guards. [Fault checks](../../ops/faults.sh) verify failed readiness and recovery. The supplied migration already configured both views correctly. |
| High for direct database writes | Using the scoped application role, lower a confirmed order's version, insert another line and restore its version. Separately clear its booking timestamp or change its job or custom name. All four attempts passed on 0008. | The agreement must stay sealed against its original work. The revision check trusted a mutable order header and the membership check omitted job and name. [0009](../../apps/web/drizzle/0009_pricing_integrity.sql) guards those writes immediately. [PostgreSQL tests](../../apps/web/tests/scope.test.ts) now get SQLSTATE 23514 in all four cases. Ordinary order commands already rejected those changes. |
| Medium | Insert a complete estimate with mismatched line or share totals, or mask a calculation above bigint range with a small fixed amount. The original deferred check considered only confirmed totals and the effective line amount. | A stated estimate total must match the lines and shares. The [updated trigger](../../apps/web/drizzle/0009_pricing_integrity.sql) checks completed estimates, replacement scope, intermediate overflow and agreed order limits. The database regression rejects forged values and verifies that no facts or receipts survive. Unfinished estimates can still omit totals. |
| Medium | Mark the only lining charge customer-supplied, then negotiate a positive final price. The original calculator cleared the line but still allowed the final price to replace zero. | Require chargeable work before confirming a positive amount. Q16 checks the explanation, a free material and separate ₹600 stitching. The calculator, server and database guard agree. Prior recorded agreements remain immutable. |
| Medium | Price one member of a set separately and select the other. The original text said the total included the unpriced piece. A maximum-size rupee input at 320 px could hide the final digits. | Distinguish separate item prices from a shared agreement and show the paise. [Q17](../../apps/web/tests/orders.spec.ts) checks both the unpriced piece and ₹92,23,37,20,36,85,47,758.07 at entry and review. |
| Medium | Pause confirmation while a second tab changes the design. The stale comparison showed the garment identity but omitted the changed design and cloth source. | [Q18](../../apps/web/tests/orders.spec.ts) now shows the saved design, retains the local amount, disables confirmation and requires reopening. A second race verifies a split cannot accept the earlier price. |
| Low | Add two identical garments after booking, split them before quoting and price the new singleton. The original code looked only for an add event on that singleton, whose first event is a split. | The [shared calculation](../../apps/web/src/features/orders/quote/pricing.ts) uses the matching split revision to identify the original addition. The PostgreSQL regression verifies the saved addition label without copying an agreement. |

### Independent totals and recovery

The [unit cases](../../apps/web/src/features/orders/quote/pricing.test.ts) compare integer quotient and remainder against per-line rounding. An exhaustive small-value check covers every total from zero through four paise per piece for quantities 2 through 25, in addition to the existing bigint cases. [Database checks](../../apps/web/tests/scope.test.ts) compare literal expected paise with the base tables. The [restore check](../../ops/rehearse.sh) derives leaves by excluding parents in raw allocation rows and separately compares the application view. [Browser checks](../../apps/web/tests/orders.spec.ts) assert rendered figures, including values after reload.

| Scenario | Independent expected result and observation |
| --- | --- |
| A | 60,000 + 15,000 − 5,000 = 70,000 paise. The saved estimate kept 70,000. The confirmation and its sole allocation both held 67,500. The two original line amounts stayed unchanged. |
| B | Two blouses at 60,000 each plus 65,000 and 35,000 gave 220,000 paise. The profile projections showed ₹1,200 and ₹1,000. The set header was excluded from the order sum. |
| C | 0.499 × one paise rounded to zero. Each 0.5 × one paise became one paise before summing. The service reopened at ₹0.02. A second case rounded 1.125 × ₹100.25 to ₹112.78. A Chromium walkthrough using all seven categories matched the stored line amounts of 60,000, 0, 11,278, 3,500, 0, 2,551 and 1,530 paise, totaling ₹788.59. |
| D | Three pieces for 100,000 paise retained the root and the intermediate 66,667 + 33,333. The second split produced current amounts of 33,334, 33,333 and 33,333. Replayed commands left five historical allocation rows, three current shares and three garments. |
| E | A ₹600 agreement survived a usual-rate edit to ₹750. The held original kept its price and hold. Its fresh copy started unpriced, then received its own ₹750 agreement. |
| F | ₹125 additional work increased ₹2,200 to ₹2,325 once. A separate three-piece case conserved both the ₹1,000 base and ₹50 addition across repeated splits. |
| G | Negative, zero or malformed quantities, excess decimals, non-finite values, bigint overflow, invalid discounts, missing reasons, duplicate shares, foreign items, altered totals, stale commands and historical changes were refused. A zero rate remains valid for included work. Failed transactions left the earlier state intact. |

### Upgrade, backup and release checks

- The [paired rehearsal](../../ops/rehearse.sh) compared populated T006 and T007 data, order and item events, receipts and private photo references. It then migrated an existing 0008 agreement and a pending addition through 0009 without changing their digests. Apply both migrations even on a local database already reporting archive schema 9. A clean database has ten journal rows through 0009. Follow the [upgrade instructions](../../README.md#rates-and-quotes) and [grant refresh](T004-operations.md#encrypted-backup).
- The encrypted archive restored five quote revisions and two replacement allocations in a separate project. The confirmed leaves before and after restore were 35,000, 60,000, 60,000, 65,000 and 67,500 paise across two orders. Their sum was 287,500. The 11,278-paise estimate remained separate. The rehearsal rejected corrupted sets and a missing allocation policy. Concurrent restore had one winner. The recovered owner reopened the history and private photos. Another workspace saw no pricing, and the old cookie and password failed.
- Typecheck, lint, 41 unit tests, nine PostgreSQL 18 integration tests, Drizzle check, Compose configuration, migration faults, encrypted paired rehearsal and production build passed. Host prerender initially failed because the Bun shim had no selected version. Selecting Bun 1.5.0 and pnpm 12.23.0 for the process allowed the complete build and prerender to pass.
- Reviewed 320, 390, 768 and 1,440 CSS px layouts including ten garments, long names, large amounts, 200% text, keyboard focus, decimal input, 48 px targets and interrupted saves. The browser tests use synthetic records. No physical handset, screen reader, production upgrade, off-host backup or observed home-tailor session was verified.

T009 can read confirmed leaves by stable item identity and aggregate settlements separately by order. Pending estimates, replaced allocations and header totals must stay out of that sum. Delivery, cancellation, cutting, reporting and customer-safe copies still need their own rules. No payment or customer sharing operation was introduced.

### Final browser and acceptance result

All 68 Chromium cases passed, including older workflows, outages and offline launch. All 30 selected Orders cases passed in WebKit over loopback HTTPS with a test certificate exception and service workers blocked. Independent SQL checks on 24 Chromium and 18 WebKit agreements found zero mismatches between current allocations and confirmed amounts, and zero quantity or amount mismatches in replacement groups.

**T008 / REQ-005 passed its software acceptance checks.** T009 / REQ-006 is eligible for a separate implementation command. Workshop qualification is unchanged.
