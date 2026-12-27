# T016 · Deliver or cancel individual pieces

[REQ-013](../core/02-requirements.md#req-013--finish-deliver-or-cancel-individual-pieces) · [Roadmap](../core/04-implementation-roadmap.md#4-delivery-and-repeat-work) · Starting commit `3211a8d`

## What shipped

- [Piece progress](../../apps/web/src/features/orders/progress/Editor.tsx) begins after a saved cut, or directly from booking for a no-cut service. The tailor can repeat or skip trials, check applicable finishing work, record a reason for returning Ready work to stitching or trial, and reopen the dated timeline.
- [Handover and cancellation](../../apps/web/src/features/orders/progress/store.server.ts) use the existing order version and command receipt. Handover records the selected ready pieces together. Cancellation preserves the original price agreement and work history, removes the cancelled allocation from active charges and counts the separately agreed fee once. Money and property returns stay available through their existing actions.
- A delivered piece can start a new repair draft for the same wearer. The new draft starts with an alteration, uses ordinary booking and pricing, and links back to the specific delivered item. Existing fitting preferences and fitting-cause capture belong to T017.
- [Schema 19](../../apps/web/drizzle/0019_piece_progress.sql) adds the stage, source link and dated events. Existing bookings, holds and cuts keep their history. The paired archive includes the new facts in the existing order and event tables. [Recovery runbook](T004-operations.md)

The finishing review records each listed check as checked or not applicable. Delivery, trial and cancellation record the studio's current local date. Cancellation records the intended handling of the order deposit. Actual refunds and credits use the money ledger.

## Acceptance evidence

| Case | Observed result |
| --- | --- |
| Festival order | Booked two ₹600 blouses and a ₹1,000 set allocated ₹650/₹350. Confirmed an actual cut record from a checked synthetic blouse sample before stitching. Recorded two trials, finishing and delivery of one blouse. The order reopened partly delivered with ₹1,700 due and property still owed. Cancelling the undelivered ₹600 sibling preserved the first delivery. ₹1,600 active charges, ₹1,500 net cash and ₹100 credit left ₹0 due. Returned the sample separately. A raw database reconciliation matched the four original allocations, one delivered cut, one delivered repair and the same ₹0 balance. |
| Set, fees and stale review | PostgreSQL tests removed only the ₹350 allocation from a separate ₹1,000 set and independently verified ₹650 active charges. Checked a retained fee, scoped denial, double submission, stale handover after a payment, concurrent handover and cancellation, an atomic two-piece handover and refusal when one selected piece was ineligible. |
| Holds, interruption and repair | Exercised reasoned return to stitching, a Ready hold, resuming, dropped submissions before and after commit and reconciliation after reload. The handover appeared once. A linked no-cut repair was booked and delivered. The link reopened the original delivery for the same wearer. |
| Migration and recovery | Fresh migration and repeated migration checks passed. A populated schema 18 database upgraded to 19 with existing order items and events preserved. The paired restore reopened delivered and cancelled work, a linked repair, earlier cuts, payment history and private photos. Source and restored lifecycle records and balances matched. |

The browser journey exercises the handover review at 320, 390, 768 and 1440 CSS px and checks keyboard focus on opening. The existing browser suite also covers narrow layouts, WebKit photo and property controls, media and database interruptions, and immutable re-cuts.

## Checks and handoff

- `pnpm typecheck`, `pnpm lint`, `pnpm test` (88 tests), `pnpm test:integration` (16 tests), and `pnpm build` passed.
- `bash ops/rehearse.sh` passed the populated-schema upgrade, encrypted database and photo restore, and browser reopening on the isolated target.
- The Chromium regression run passed 112 cases. The T015 keyboard-viewport check timed out once and passed two isolated reruns. The T005 rollback case skipped by the regression project's guard passed in its dedicated disposable project.
- The WebKit regression run passed 26 of 27 cases over loopback HTTPS. The T013 simulated keyboard-viewport check remains intermittent on T016 and reproduced on the pre-T016 baseline. An earlier T014 stale-preparation check timed out once, then passed two isolated reruns and the final WebKit run.
- Both T016 browser journeys and the targeted T009 and T011–T015 regression journeys passed in Chromium and WebKit after the final form changes.

Physical phones and screen-reader speech remain unverified. The cut recorded in browser testing used synthetic evidence. See the [T016 browser design review](T016-progress-design.md) for the interaction changes and subsequent checks. T017 / REQ-014 follows the independent T016 review.

## Independent review fixes

- The booking editor and database reject dates after the earliest saved cut or dated progress event. Promised delivery dates can still change. Existing booked dates and work facts are preserved by the migration.
- Cancelling a piece closes any affected estimate in the same transaction. The retained estimate and its original allocations remain stored. A new shared quote covers the active members of the set and leaves confirmed historical shares intact.
- Orders search shows the matched piece’s promised date for active matches. If the matches are closed, the result keeps the next order handover visible and still opens the matching piece.
- [Schema 20](../../apps/web/drizzle/0020_progress_integrity.sql) validates the phase and date of each progress event, including repeated trials. Migration, readiness and archive checks verify the lifecycle triggers, terminal-event indexes and constraints. Archive checks recalculate active charges, retained fees, settlements and pricing coverage from the saved rows.
- The paired recovery rehearsal passed on the populated schema 18–20 path. The restored order retained both recorded trials, delivery, cancellation, linked repair and the separate ₹25 fee. The recovered cut and re-cut history and private photos also passed their existing checks.
- The final Chromium and WebKit regression run covered 72 cases, including 12 T016 runs. Seventy-one passed on the first attempt. The earlier T014 WebKit assertion passed on retry and in an isolated rerun. Two explicit offline T016 handovers and the Chromium customer-copy privacy case passed separately.
- Live Preview checks at phone and desktop widths verified the surviving ₹650 set, both search date labels and opening the cancelled match. Browser Back after sign-out returned to sign-in. The raw festival reconciliation still matched ₹1,600 active charges, ₹1,500 net cash, ₹100 credit and ₹0 due.
- Typecheck, lint, 88 unit tests, 17 PostgreSQL tests and the production image build passed. The four software review findings are resolved. T017 / REQ-014 is the next eligible task.
