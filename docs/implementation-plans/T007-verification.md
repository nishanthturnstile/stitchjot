# T007 · Family order verification

26 December 2026 · [REQ-004](../core/02-requirements.md#req-004--book-a-family-order-or-a-set) · [Plan and matrix](T007-family-order.md#acceptance-matrix)

All records and images were synthetic. Checks ran locally against isolated Compose projects. No deployed workspace was changed.

## Meena and Priya

Meena’s two blouses and Priya’s kurti and straight pant reopened as four pieces in one draft. The kurti and pant shared Set 1. Review identified the missing pant delivery date and focused that field. The tailor confirmed all four together. Dropping the response and checking the receipt recovered the booking.

Changing the second blouse to elbow sleeves left the first blouse, kurti and pant intact. Moving the pant delivery to 8 January left the kurti due on 3 January. The [database tests](../../apps/web/tests/scope.test.ts) compared the complete three unaffected item records after each change, including their histories. Holding the pant for lining showed one held piece on a booked order. Resuming retained the new promise.

## Acceptance evidence

| Case | Checks and observations |
| --- | --- |
| F01 · validation and copying | [Model tests](../../apps/web/src/features/orders/model.test.ts) exercised nonpositive and fractional counts, saved identities, proposed dates, invalid bookings and incomplete sets. A copy started with quantity one, retained the proposed design and dates and omitted the source identity, private fields, photos, set and prior progress. |
| F02 · family booking | [Orders browser cases](../../apps/web/tests/orders.spec.ts) covered the four-piece draft, reload, keyboard selection, error recovery, review, booking, separate edits and item histories. A separate case added dupatta finishing to booked work through explicit review. |
| F03 · split | A draft pair became two individual blouses after reload. Two concurrent copies of the same split command against a held pair returned one result. Both pieces retained the hold. The new piece had only its split event. A singleton split and direct replacement of booked quantity failed. Replay after subsequent edits still returned the original receipt. |
| F04 · access and recovery | Tests covered unscoped row access, another owner, foreign wearer and item, dropped items, stale revision, abandoned writes and rollback. Two browser tabs edited different pieces. The stale form retained the local sleeve change and showed the newer pant date before reconfirmation. Structural conflicts require reopening the current order. |
| F05 · finding work | Searching for the pant with the hold filter returned one order. The ledger paginates orders. A wearer’s profile showed only that person’s work. Search excluded private notes. The profile uses saved order positions so the item numbers match the full order. |
| F06 · references | A synthetic reference on Meena’s first blouse remained absent on her second blouse after reload. [Clients tests](../../apps/web/tests/clients.spec.ts) and the single-job cases exercised consent, denied access, reassignment, minor restrictions, interrupted upload, object cleanup and booking while the media store was down. |
| F07 · persistence | [Migration 0007](../../apps/web/drizzle/0007_family_orders.sql) ran on fresh and populated PostgreSQL 18. Repeated and concurrent migration checks passed. Direct writes breaking the second item’s work, wearer, promise, trial or set failed at the deferred constraint. See recovery evidence below. |
| F08 · interface | Phone and desktop renders were inspected. Automated checks included 320, 390, 768 and 1440 CSS px, doubled text, keyboard navigation, error links, focus return, offline launch recovery and a database interruption. |

## Recovery evidence

The [fault checks](../../ops/faults.sh) rejected invalid migration SQL and incompatible schema readiness and exercised concurrent bootstrap and resume. The [paired rehearsal](../../ops/rehearse.sh) upgraded through versions 2, 4, 5, 6 and populated 7 to 8. The original single item received position and quantity one with no set. Its note, booking event, ID and private reference survived.

The encrypted restore compared complete item and event rows against the source, including a family order with a quantity, set and held pant. [Reopening the restored app](../../apps/web/tests/reopen-restore.mjs) verified owner recovery, denial of old credentials, Priya’s photos and churidar, Meena’s filtered history and the pant hold. The rehearsal also rejected corrupt and incomplete backups, a wrong key, count mismatches and repeated restore attempts. Use the [schema 8 operations instructions](T004-operations.md#encrypted-backup) to refresh grants and take a new paired backup. Older archives require their matching release.

## Checks and limits

- Passed `pnpm typecheck`, `pnpm lint`, `pnpm test` (34 tests), `pnpm test:integration` (5 PostgreSQL tests), `pnpm build`, `pnpm -C apps/web exec drizzle-kit check` and `docker compose config --quiet`.
- Passed `sh ops/faults.sh` and `bash ops/rehearse.sh`. Use a fresh disposable project for the [browser checks](../../README.md#develop-and-verify) with the guarded outage and upload rollback fixtures enabled.
- An intermittent Back navigation failure showed that the session check could still hide the Clients directory when focus returned. Clients and Orders now wait for the workspace to become visible. Both return-focus cases passed four consecutive runs each.
- Playwright ran the built Bun app. All 50 Chromium tests passed, including the T005 and T006 regressions. All 12 selected Orders tests passed in WebKit over temporary loopback TLS with a local certificate exception and service workers blocked. The media outage and offline launch cases ran in Chromium only.
- Physical phones, camera capture on a device, assistive technology and production infrastructure remain unverified. No workshop qualification follows from these checks.

T007 ends at Draft or Booked with holds recorded per item. A counted row shares details until split. Split before different work or cutting. Pricing, payments, measurements, cutting, fitting and delivery actions remain outside this slice.

## Family order redesign

See the [counter walkthrough, alternatives and decisions](T007-family-order-design.md). The [Orders tests](../../apps/web/tests/orders.spec.ts) exercise the built application using synthetic families. The redesign keeps the existing order API, scoped writes, migration and photo policy.

| Counter scenario | Observation |
| --- | --- |
| One blouse | The form starts with one piece. The wearer and contact have separate controls. No item switcher or set selector is open. Review shows one delivery promise. |
| Five identical blouses | F09 increased quantity from one to five, reviewed and booked one job. Escape from split returned focus to its trigger. The preview conserved the count. |
| Separate sleeves | F03 split a pair into two singles. F09 separated one from five and changed only its sleeve. F02 independently edited two copied blouses. |
| Mother and daughter | F02 showed Meena’s two blouses and Priya’s suit under one contact, with separate profile results and private photos. |
| Three-piece suit | F10 started a set on the kurti, added a straight pant and dupatta, reused a proposed delivery explicitly and changed just the pant’s trial and delivery from review. |
| Ten pieces | F10 kept one editor open, used Escape to close the switcher, reopened ten pieces, returned focus to item 10 and found it by custom work. Its search result showed the matched date. |
| One garment on hold | F02 checked the reason and dates, refreshed the order, verified unaffected siblings and resumed the pant. The order stayed booked. |

### Rendered checks

Inspected Chromium renders at 390 × 844, 768 × 950 and 1440 × 950. The original phone review showed one item before the action bar. The revised example fit two blouses with sleeve descriptions and a three-piece suit before the bar. Longer text, trials and instructions can extend the page. The saved order keeps stable item numbers when grouping a set. A row moves focus to the garment and its actions. A return control restores the originating row.

The first pass showed a wrapping contact action, an unclear boundary after a set, and a search result with two competing delivery dates. Adjusted the contact layout, repeated the set number on members and scoped the result’s date to matching work. The final rendered samples showed no page-width overflow or visible standalone buttons, inputs, links or selectors smaller than 48 × 48 CSS px. The order checks also covered 320 px, sticky controls, 200% text, long unbroken names, reduced motion and forced colours. The reduced-motion test checks the absence of transitioning properties because the global fallback uses a tiny nonzero duration.

### Regression checks after redesign

Typecheck, lint, formatting of affected UI files, 34 unit tests, 5 PostgreSQL integration tests, production build, Compose configuration and the encrypted restore rehearsal passed. The Impeccable detector returned no findings for the changed Orders components and stylesheet.

An initial Chromium run passed Orders and Clients but returned HTTP 429 during the Studio duplicate-email check. The expanded tests were creating an owner per scenario. The four family-order cases now share one synthetic studio and create separate contacts in isolated browser contexts. The fixture keeps its test session in memory. The production rate limit and credential checks are unchanged.

Final rerun passed all 52 Chromium cases, including the Studio credential race, Clients, Orders and outage tests. All 14 selected Orders cases passed in WebKit over temporary localhost TLS with a test certificate exception and service workers blocked. Offline launch and media outage were exercised in Chromium. These browser and layout checks used synthetic records. Physical phone keyboards, camera hardware, assistive technology and usability sessions with a tailor remain unverified.

## Independent review

Reviewed the T006 baseline and the working tree against REQ-004, the shared rules and the write protocol. Reproduced the following issues before the fixes. The [browser regressions](../../apps/web/tests/orders.spec.ts) use isolated synthetic families.

| Severity | Reproduction and observed failure | Correction and evidence |
| --- | --- | --- |
| Medium | F11 interrupted a committed copy and split. Reload and check the receipt. The order had the correct total, but the selected row was the first garment or the split source. | [Orders](../../apps/web/src/features/orders/Orders.tsx) uses the receipt version and creation event to find the new row. The copy reopened on item 3 and the split on item 4. One pair became two singles, leaving four pieces total. An addition interrupted before commit also succeeded once on retry. |
| Medium | F13 renamed custom work in one tab and changed the work type to Kurti in another. The stale comparison hid the edited name and left an incompatible type and name in the form. | The [editor](../../apps/web/src/features/orders/book/Editor.tsx) compares the job choice and custom name together. The saved Kurti was visible for comparison and the local name remained editable. Reconfirmation preserved the sibling pant. |
| Medium | F15 opened **Review hold** on a wearer with two pieces. The active item opened instead of the held second item. | The profile opens the first held item for that wearer and retains the selection after resume. |
| Medium | In a twelve-item order, a long wearer name reduced the work column to 0 px at 390 and 768 px. | [Ledger styles](../../apps/web/src/styles.css) reserve width for both work and date. F15 checks the work column at phone, tablet and desktop sizes. |
| Medium | Revoking update permission for quantity or set number still gave a healthy readiness response. | [Fault checks](../../ops/faults.sh) revoke each grant independently. Readiness returns 503, migration reports the missing access and restoring the grant recovers readiness. |
| Low | F12 attempted booking with a singleton set and missing delivery date. Adding a second set member left the resolved set error visible. | Validation follows the current collection. The missing date stayed visible and focus moved to the correct row. The saved set grouped items 1 and 3, keeping the pant on hold while the kurti date changed. |
| Low | A profile showing one member of a larger order dropped the item number. | [Order history](../../apps/web/src/features/orders/find/OrderList.tsx) displays its saved position. F15 shows item 3 without mentioning either sibling. |
| Low | A direct SQL insert accepted a split event with no quantity. | [Migration 0007](../../apps/web/drizzle/0007_family_orders.sql) requires counts on split and add events and rejects nonpositive counts. [PostgreSQL tests](../../apps/web/tests/scope.test.ts) also force rollback during splitting and race identical retries. |

F14 rejected zero, negative, fractional and out-of-range quantities. Replacing only the second wearer in the outgoing booking with a wearer linked to another contact failed. A valid booking succeeded. After reassignment within the family and reload, neither the reassigned pant nor the original wearer’s kurti showed the pant’s old private reference.

The [paired rehearsal](../../ops/rehearse.sh) compared complete legacy order, item and event fields, attachment metadata and a linked receipt before and after the populated T006 upgrade. The held job retained its photo and history. An unassigned draft retained its note. The encrypted restore into a separate project matched the order data including the new family, then [Chromium reopened the recovered work](../../apps/web/tests/reopen-restore.mjs) and verified the old credentials failed.

Migration 0007 was uncommitted and treated as unreleased. A database that already ran an earlier draft of 0007 will not apply its revised event constraint on a rerun. Use a fresh database for disposable tests. For retained data on such an intermediate build, apply a reviewed forward correction before relying on that constraint.

A separate Chromium walkthrough with twelve items checked review, switcher, detail and ledger at 320, 390, 480, 768, 1024 and 1440 CSS px. Visible standalone controls met the 48 px target and the pages had no horizontal overflow. Playwright WebKit passed all 19 selected Orders cases over loopback TLS with a test certificate exception and service workers blocked. This does not establish physical phone, camera or assistive technology results.

The order and item identities support T008. Freeze set allocations against the confirmed member IDs and conserve the allocation on a later split. The current set label alone cannot identify a historical agreement. Payment, measurement, cutting and delivery records remain future work.

### Final checks after independent review

- All 57 Chromium tests passed in a fresh disposable Compose project, including 21 Orders tests, media and database outages, interrupted uploads, recovery, setup, session checks and offline launch. All 19 selected WebKit Orders tests passed.
- Typecheck, lint, 34 unit tests, five PostgreSQL tests, production build, Drizzle check, Compose configuration, migration fault checks and encrypted restore rehearsal passed. Checked the T007 document links and the T007 and T008 roadmap mappings.
- T007 / REQ-004 meets its software acceptance criteria. T008 / REQ-005 is next. No pricing or physical-use approval is included.

### Local upgrade before handoff

Upgraded the two test stacks using this checkout from schema 2 and schema 6 to schema 8 in place. Before creating additional browser fixtures, the populated stack retained 102 orders, 102 items and 201 item events. Every original item had position one, quantity one and no set. All 102 orders passed the database integrity check.

Both migration journals matched all eight SQL files. Rerunning the migrator added no entries. Both stacks passed liveness, readiness, column grant, index and event constraint checks. The first private storage probe ran during storage startup and failed to connect. Both stacks subsequently passed the write, read, access denial and deletion probe.

The production image build, typecheck, lint, Drizzle check, 34 unit tests and five isolated PostgreSQL tests passed. All nine family-order Chromium cases passed against the upgraded populated stack.
