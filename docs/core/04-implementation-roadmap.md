# StitchJot — Implementation roadmap

**First command: implement T003 — sign in and save the owner’s units.** Build the real application, database and Compose runtime as part of that feature. T001 (workspace) and T002 (runtime) are retained for traceability inside T003, not separate commands or prerequisites.

Follow the [product plan](./01-product-plan.md) for priorities, the [requirements](./02-requirements.md) for behaviour and acceptance, the [architecture](./03-architecture-and-tech-stack.md) for technical decisions and the [design system](../design/01-design-system.md) for interface behaviour. This roadmap defines **what to build next and how to show it works**. All work below is planned, not completed.

## Sequence at a glance

| Phase | Tasks | What the tailor can do |
| --- | --- | --- |
| 1. [Private access](#1-private-access) | T003–T004 | Sign in, save preferences and recover access to the private workspace. |
| 2. [Booking and money](#2-booking-and-money) | T005–T010 | Book a family order, agree a price, take an advance and share a safe slip. |
| 3. [Cut preparation](#3-cut-preparation) | T011–T015 | Use body or sample measurements, check cloth and record a hand-drafted cut. |
| 4. [Delivery and repeat work](#4-delivery-and-repeat-work) | T016–T020 | Finish, deliver, reconcile, repeat, restore and launch the order book from the home screen. |
| 5. [One generated pattern](#5-one-generated-pattern) | T021–T029 | Draft, compare, approve and transfer a pattern, record evidence and see whether a cut is permitted. |
| 6. [Core collection](#6-core-collection) | T030–T032 | Use the same workflow for four styles, each with independent checks and use limits. |
| 7. [Optional improvements](#7-optional-improvements) | T033–T035 | Prepare a shopping list, estimate cloth or discuss a style in 3D. |

## How to execute one task

Implement only the step the user requests. Build directly in the application, run the relevant checks and fix issues in that step. Report the result and wait for the next command. Do not schedule separate prototypes, compatibility exercises, trial runs or sign-off phases.

Read the task’s [REQ mapping](#requirement-mapping), prerequisites, acceptance cases and [shared rules](./02-requirements.md#4-shared-rules-and-edge-cases) before editing. For UI work, consult the [interactive examples](../design/preview.html) and design rules. The task owns the entire user action: interface, validation, server operation, data changes, reopening the result and checking failures. A finished screen over mock data, or an endpoint with no usable journey, is not a finished feature. For requirements delivered across multiple tasks, demonstrate the current action now and run the combined acceptance case when its last dependency lands.

- Work in order unless a task explicitly describes an alternative. The short check in each task is a demonstration, not a replacement for the full REQ. If a task needs smaller changes, split it by observable outcome, not frontend versus backend.
- Add only what the current slice uses. Follow the [project structure](./03-architecture-and-tech-stack.md#3-code-organisation-and-application-boundaries): routes and feature actions under `apps/web/src`, server-only access under `server/` there, shared calculation packages only when needed. Use synthetic fixtures, not archived prototypes, for product checks.
- Before ticking a box, verify the happy path, a failure or boundary case and affected earlier behaviour. For saved work, reopen it, retry an interrupted submission and check denied access. For schema changes, migrate an empty database and the prior schema when one exists. For UI work, check phone and desktop widths, keyboard focus and recovery. Use synthetic records for development.
- Report the task and REQ IDs, changed paths, checks run, results, outstanding physical evidence and next task. Mark software complete only on demonstrated results. A checkbox tracks software delivery only. Missing workshop evidence restricts actual use, not development of the next feature. Never put customer records or identifiable fitting evidence in this document.

## 1. Private access

**Design:** [application stack](./03-architecture-and-tech-stack.md#2-stack-and-library-choices) · [Compose runtime](./03-architecture-and-tech-stack.md#compose-runtime-contract) · [write protocol](./03-architecture-and-tech-stack.md#the-write-protocol) · [access and recovery](./03-architecture-and-tech-stack.md#7-access-privacy-and-recovery).

- [ ] **T003 · Sign in and remember units — REQ-001.** Bootstrap the owner with the restricted operations command. Use Better Auth with email/password, no public registration, throttled sign-in, protected Settings, inches/centimetres selection and sign-out with private-state cleanup. Save the preference using session-derived workspace access, row policies, request protection, validation, command receipts and stale-edit handling.
  - **Application (includes T001):** in the existing repository, create the pinned pnpm workspace, lockfile and `apps/web` with strict TypeScript, React, Start SPA as an installable PWA, Router, Query, Form, Zod and Vite/Nitro targeting Bun 1.5.0. Use pnpm for packages and scripts, Node for build tooling and Bun for the deployed server. Use Tailwind v4, shadcn/ui with Base UI (`base-nova`), [Selvedge](../design/selvedge.css) and the local font on the actual sign-in and Settings screens. Include the manifest, icons, session-aware launch and data-free offline fallback. Include ignore rules, a secret-free environment example, setup instructions and root development, build, type, lint and test scripts.
  - **Persistence (includes T002):** add the multi-stage Dockerfile, `compose.yaml`, opt-in development override and PostgreSQL 18 volume. Provision separate credentials, reviewed Drizzle migrations for Better Auth, owner mapping, preferences and receipts, ordered startup, liveness and schema readiness. Document secret provisioning. Use isolated databases for checks.
  - **Acceptance:** the built app starts with `docker compose up --build`. Sign in on the built Bun server, save units, restart and confirm the choice survives in Settings. Check browser and installed launch over HTTPS; signed-out and offline launches reveal no private data. Deny public sign-up, unauthenticated access and cross-workspace access. Reject stale writes and never report a save when the database is unavailable. Check the actual controls for keyboard focus and 48 px targets.
- [ ] **T004 · Recover access without exposing records — REQ-001, REQ-016.** Add printable one-use codes, Better Auth session revocation, restricted operator reset and recovery throttling. Establish encrypted backup and isolated restore through the manual operations profile. **Acceptance:** a consumed code and revoked session fail, browser Back reveals no private screen, and a restored test workspace retains the preference without reviving old sessions.

Extend backup coverage with each new record type from here on.

## 2. Booking and money

Use the [family-order scenarios](./02-requirements.md#2-user-scenarios-and-acceptance) as a running example. Keep one repeatable fixture so later tasks can continue the same story.

- [ ] **T005 · Find the right wearer — REQ-002, REQ-016 (photo recovery).** Create, search, edit and archive a contact with multiple wearers. Introduce private, permission-based reference photos with the first attachment, including sanitisation and minor restrictions. Keep consent and attachment references in PostgreSQL and sanitised bytes in private SeaweedFS via S3. Extend encrypted backup and restore to both stores. **Acceptance:** one phone number finds Meena and Priya without merging their histories. Reject prohibited photos and anonymous reads. Retry an interrupted upload without duplicates. Verify a permitted photo survives private restore without location metadata and media downtime does not block saving a wearer.
- [ ] **T006 · Book a single job — REQ-003.** Save an incomplete draft, explicitly book a garment or service, set trial and delivery dates, then hold and resume it. **Acceptance:** a draft is not a promise; a booked churidar remains valid without a generated pattern.
- [ ] **T007 · Build a family order — REQ-004.** Copy a blouse, split quantities and group a kurti and pant under one set. **Acceptance:** four pieces can have independent wearers and dates; changing the pant leaves the other three untouched.
- [ ] **T008 · Confirm a quote — REQ-005.** Add rates, price lines, material responsibility, discounts, overrides and set allocations. Freeze the agreement. **Acceptance:** two ₹600 blouses plus one ₹1,000 suit total ₹2,200. Splitting a piece or editing a usual rate does not reprice old work.
- [ ] **T009 · Take an advance — REQ-006.** Post receipts, refunds, credits and reversals through the same ledger. **Acceptance:** interrupt the response to a ₹500 advance and retry. One receipt exists and ₹1,700 remains due. Separately reverse a mistaken receipt and reject a second reversal.
- [ ] **T010 · Share the customer copy — REQ-007.** Preview an allowlisted text or image slip, share it by user action and provide a fallback. **Acceptance:** no measurements, private notes or photos appear. Cancelling or repeating the share never moves money.

## 3. Cut preparation

- [ ] **T011 · Receive and return customer property — REQ-008.** Tag cloth and samples, record condition, usable dimensions, direction, permissions and missing supplies. **Acceptance:** received but too-narrow cloth remains unsuitable; returning a sample does not return the saree.
- [ ] **T012 · Capture a sitting — REQ-009.** Introduce the shared [measurement rules](../engineering/01-measurement-specification.md) through guided entry, corrections and dated history. **Acceptance:** 34½″ round-trips through centimetres. For 400, 409 and 401 mm length readings, resolve to 401 mm, not the mean of all three.
- [ ] **T013 · Copy a well-fitting sample — REQ-010.** Tie finished measurements to the correct wearer and intake. **Acceptance:** 36″ plus a requested ½″ gives 36½″, never extra ease. A returned sample is unavailable for a new manual copy.
- [ ] **T014 · Prepare a repeat item — REQ-011.** Compare sittings, select compatible readings and request only missing or stale additions. **Acceptance:** a changed hem calls for its new round; switching wearers clears the previous selection. An estimate is not permission to cut.
- [ ] **T015 · Record a hand-drafted cut — REQ-012.** Show every unmet [cut condition](./02-requirements.md#one-cut-decision-two-drafting-methods), verify the tailor’s own markings and freeze the actual basis on confirmation. **Acceptance:** a hold blocks cutting; a double tap creates one cut. Later readings cannot change it. A genuine re-cut keeps both records.

## 4. Delivery and repeat work

- [ ] **T016 · Deliver or cancel individual pieces — REQ-013.** Support stitching, optional repeated trial, finishing, partial delivery, cancellation and a linked post-delivery repair. **Acceptance:** deliver one blouse while money and a sample remain outstanding. Cancel its undelivered sibling without reopening the first. Separately cancel a ₹350 allocation in a ₹1,000 set without a fee and verify ₹650 remains. A no-cut service can finish normally.
- [ ] **T017 · Remember why a fitting changed — REQ-014.** Record the issue, cause, adjustment, charge and outcome against the correct cut or service. Start repeat work from a chosen garment, its cut and final feedback, not just the newest measurements. **Acceptance:** Meena can keep, change or ignore her confirmed ½″ preference next time. A sewing error creates no suggestion for either wearer.
- [ ] **T018 · Plan today’s work — REQ-015.** Build Overview from the records above: due dates, trials, blocked work, capacity, collections, property and monthly figures. Show the projected workload and buffer when booking or moving a promise. **Acceptance:** adding a fifth piece to a four-piece week at capacity warns before booking. Moving a promise does not double-count it. Held work still counts; a delivered unpaid piece leaves sewing but not collections. Next month’s receipt does not change the booking month.
- [ ] **T019 · Export, erase and restore — REQ-016.** Implement person-scoped export, archive, confirmed erasure and deletion replay on isolated restore, covering photos, cuts and payments. **Acceptance:** export one wearer without exposing the other. Cover erasure of a wearer and of a shared contact separately. After restoring an older database and photo backup, erased details and objects stay absent; the other wearer’s history and order balance survive.
- [ ] **T020 · Open the private order book from the home screen — REQ-001–016.** Extend the [T003 PWA](./03-architecture-and-tech-stack.md#7-access-privacy-and-recovery) to the full order book. Verify Overview for the signed-in owner and sign-in otherwise. **Acceptance:** no private flash on launch or Back, no queued offline writes. Cover the [family journey](./02-requirements.md#2-user-scenarios-and-acceptance) through repeat work in the installed flow. After cancellation, ₹1,600 active charges minus ₹1,500 net cash and ₹100 credit leaves ₹0.

**Private order book:** no drafting engine is required. Sole-record use still depends on working recovery and an acceptable backup interval.

## 5. One generated pattern

Build the [Studio workflow](./03-architecture-and-tech-stack.md#6-measurements-drafts-and-physical-cuts) with the [drawing contract](../engineering/02-pattern-engine-specification.md) for one [style](#6-core-collection). Default to a plain cotton darted blouse and A4. T025 and T026 are independent after T024. The default order is A4 then guided marking, one command at a time. T027–T029 need only one implemented route. Neither route requires a workshop session to build.

- [ ] **T021 · Configure the garment in Pattern Studio — REQ-017 + selected style.** Open a booked or trial-only item. Show its wearer and fabric, save the supported construction, grain, opening and other style choices, and list missing inputs using the [measurement matrix](../engineering/01-measurement-specification.md#requirement-matrix). **Acceptance:** reopening restores the choices. Unsupported variants stay orderable by hand without substituting a different pattern.
- [ ] **T022 · Generate and inspect the draft — REQ-017 + chosen style.** From an order item or a trial-only unbooked item, resolve inputs, draft in a worker and inspect labelled pieces in SVG. Use synthetic data in development. **Acceptance:** zoom changes no dimensions; unsupported inputs explain the refusal without losing the order. A trial item creates no promise, bill or production cut. No cutting output yet.
- [ ] **T023 · Show drawing checks and explain failures — REQ-018 + chosen style.** Check actual paths, joined segments, closed dimensions, openings and allowances independently. **Acceptance:** deliberately move a notch while preserving total seam length, then cross a cut line. Both failures are caught. Include the chosen style’s specific negative cases.
- [ ] **T024 · Save, compare and approve — REQ-019.** Recompute on the server, preserve the exact source snapshot, drawing and report, and compare revisions. Extend T019 to saved drawings. **Acceptance:** results match across the worker and the deployed Bun runtime on 100 fixed requests. An older preview cannot replace a newer choice. Editing an approved design requires fresh review.
- [ ] **T025 · Generate a full-size tiled A4 PDF — REQ-020.** Use the [calibration sheet](../engineering/assets/a4-calibration-sheet.pdf) and [tiling rules](../engineering/03-pattern-transfer-specification.md#3-tile-geometry-and-assembly) to produce the approved A4 tiles and assembly guide. Save profile, page inventory, actual readings and pass or failure against the approval. **Acceptance:** detect missing, duplicate, clipped and mixed-revision pages independently. Enforce [calibration limits](../engineering/03-pattern-transfer-specification.md#2-a4-calibration) on recorded readings and invalidate proof after a profile change. Export alone never verifies paper.
- [ ] **T026 · Guide marking without a printer — REQ-021.** Generate the [chalk steps](../engineering/03-pattern-transfer-specification.md#4-guided-marking-without-printing) from the approved drawing. Show baselines, curve points, folds, grain and final checks. Save readings, overlay results and the tailor’s own acceptance separately. **Acceptance:** failed or missing evidence blocks customer use; completing the guide alone does not verify a transfer.
- [ ] **T027 · Record trial evidence — REQ-022.** Record paper results, attempts, refusals, fitting outcomes and assistance separately from billed work using the [trial record](../engineering/04-physical-validation-guide.md#5-record-and-review). **Acceptance:** without a full-size paper pass, refuse progression to a supervised toile. A failed trial changes neither the order stage nor the balance. A refit is not another garment; 12 unchanged out of 15 meets 80%, but one re-cut still fails R3. Evidence for a different fabric, method version or variation cannot silently qualify this one.
- [ ] **T028 · Confirm a generated cut — REQ-022.** Extend T015 with the approved revision, matching transfer proof and permitted use. **Acceptance:** race a design change against confirmation. The obsolete transfer fails; a permitted synthetic case pins the exact drawing once. Deny R2 for customer cotton and R3 alone for precious cloth. A re-cut needs a fresh approval. Use synthetic cases to test permissions, never to grant them.
- [ ] **T029 · Show a pattern’s permitted use and evidence history — REQ-022 + selected style.** Show the current evidence level, contributing attempts, failed checks and missing evidence for the selected method, fabric, route and wearer. Link to the relevant [trial records](../engineering/04-physical-validation-guide.md#5-record-and-review). Read the same decision used at cut time; do not add a manual unlock. **Acceptance:** changing scope removes inapplicable evidence from the decision without deleting history. A new method starts at R0.

Apply the [physical-use rules](./02-requirements.md#one-cut-decision-two-drafting-methods) at runtime. Software completion grants no permission to use cloth. Extend T019 coverage as drawings, transfer proofs, trial records and cuts are saved.

## 6. Core collection

Implement one additional style per command using the existing Studio, transfer, evidence and cut workflows. Include style-specific inputs, geometry, refusals and regression checks. Earlier orders must reopen unchanged. Each new method starts unqualified; never copy another style’s fit or transfer evidence.

| Style implemented first | T030 | T031 | T032 |
| --- | --- | --- | --- |
| Darted blouse (023), default | Straight pant (024) | Straight kameez (025) | A-line kurti (026) |
| Straight pant (024) | Darted blouse (023) | Straight kameez (025) | A-line kurti (026) |
| Straight kameez (025) | Darted blouse (023) | Straight pant (024) | A-line kurti (026) |

- [ ] **T030 · Add the second style.** Implement the next construction in the table. For the straight pant, build the rise, waistband and leg shapes from the confirmed readings, with hip and foot passage checks. **Acceptance:** adding 20 mm to crotch length changes the sewn path by 20 ± 2 mm or produces a refusal.
- [ ] **T031 · Add the third style.** Implement the remaining construction. For the straight kameez, build the balanced top with side slits and checks for nape balance, dart closure, neck passage and slit origin. **Acceptance:** the top and pant can share one set price while keeping separate transfers, fittings and deliveries.
- [ ] **T032 · Add the A-line kurti.** Extend the unchanged parts of the straight kameez with flare, sweep and optional slits. **Acceptance:** hip clearance remains mandatory without slits. Reject a panel wider than the usable cloth.

When the table substitutes the blouse or pant, use its own REQ instead of the default example. For a blouse, implement the dart layout, sleeve joins and shoulder coverage. Straight-grain evidence never qualifies cross-cut or fitted-band variants.

## 7. Optional improvements

Implement these only when requested. The dependencies below are software capabilities, not workshop assignments.

- [ ] **T033 · Prepare the week — REQ-027, after T018.** Derive a shopping list and private work summary. Customer-supplied lining is a follow-up, not a purchase; receiving it never changes the price.
- [ ] **T034 · Estimate cloth — REQ-028, once T024 can save a complete, checked drawing for the style.** Use its cut outlines, proposed usable width, grain, direction and shrinkage before purchase. No physical cut or transfer required. Reject a blocked drawing and an impossible layout; an estimate override cannot grant cut permission.
- [ ] **T035 · Discuss style in 3D — REQ-029, after T029 and the relevant style implementation.** Enable the view only when the selected style has R2 or higher. Keep “Style preview — not a fitting” visible. Viewing it never changes approval, trial status or cut permission.

## Requirement mapping

The table uses the default first style. If the user requests another first garment, use the [collection table](#6-core-collection) to move its evidence to the right task, without renumbering requirements. Each entry links to the detailed acceptance criteria. T003 introduces PWA installation; T020 verifies the installed journey across REQ-001–016. The [first style workflow](#5-one-generated-pattern) needs one transfer implementation; the other retains its own task.

| Requirement | Tasks | Evidence of completion |
| --- | --- | --- |
| [REQ-001](./02-requirements.md#req-001--open-and-recover-a-private-workspace) | T003 (includes T001 and T002), T004, T020 | Sign-in, saved units, revocation, recovery and private PWA launch |
| [REQ-002](./02-requirements.md#req-002--find-the-right-wearer) | T005 | Separate wearers on one phone; private photo retry and restore |
| [REQ-003](./02-requirements.md#req-003--book-one-job-with-incomplete-information) | T006 | Draft versus confirmed booking |
| [REQ-004](./02-requirements.md#req-004--book-a-family-order-or-a-set) | T007 | Four independently progressing pieces |
| [REQ-005](./02-requirements.md#req-005--agree-a-price-once) | T008 | One allocation per piece, total conserved |
| [REQ-006](./02-requirements.md#req-006--record-money-received-credited-or-returned) | T009 | One receipt after retry |
| [REQ-007](./02-requirements.md#req-007--give-the-customer-a-private-order-slip) | T010 | Customer-safe slip without a ledger change |
| [REQ-008](./02-requirements.md#req-008--account-for-cloth-samples-and-missing-supplies) | T011 | Receipt, suitability and return history |
| [REQ-009](./02-requirements.md#req-009--take-and-correct-body-measurements) | T012 | Original readings and resolved correction |
| [REQ-010](./02-requirements.md#req-010--work-from-a-sample-garment) | T013 | Finished sample size used once |
| [REQ-011](./02-requirements.md#req-011--prepare-the-right-measurements-for-this-item) | T014 | Compatible reuse and remeasurement reasons |
| [REQ-012](./02-requirements.md#req-012--record-an-actual-hand-drafted-cut) | T015 | Immutable manual cut and linked re-cut |
| [REQ-013](./02-requirements.md#req-013--finish-deliver-or-cancel-individual-pieces) | T016 | Partial delivery and cancellation reconciliation |
| [REQ-014](./02-requirements.md#req-014--learn-from-a-fitting-without-rewriting-the-past) | T017 | Confirmed, wearer-specific suggestion |
| [REQ-015](./02-requirements.md#req-015--decide-what-to-work-on-today) | T018 | Due work, workload and monthly totals |
| [REQ-016](./02-requirements.md#req-016--recover-work-and-honour-a-privacy-request) | T004–T005, T019–T020, T024, T027–T028 | Database and photo restore, scoped export and erasure replay |
| [REQ-017](./02-requirements.md#req-017--inspect-the-first-made-to-measure-draft) | T021–T022 | Saved configuration and inspectable or explicitly refused draft |
| [REQ-018](./02-requirements.md#req-018--understand-why-a-draft-passes-or-fails) | T023 | Independent failure report |
| [REQ-019](./02-requirements.md#req-019--adjust-compare-and-approve-a-revision) | T024 | Version comparison and stale approval rejection |
| [REQ-020](./02-requirements.md#req-020--assemble-a-full-size-paper-pattern-at-home) | T025 | Tiled PDF and recorded calibration checks |
| [REQ-021](./02-requirements.md#req-021--mark-the-same-drawing-without-a-printer) | T026 | Guided marking and recorded contour checks |
| [REQ-022](./02-requirements.md#req-022--use-a-proven-drawing-for-the-right-cloth) | T027–T029 | Evidence recorded and cut restricted to its scope |
| [REQ-023](./02-requirements.md#req-023--make-a-darted-saree-blouse) | First workflow (T021–T024, T025 or T026, T027–T029) | Blouse geometry, joins and independent use limits |
| [REQ-024](./02-requirements.md#req-024--make-a-straight-pant) | T030 | Pant passage, length response and independent use limits |
| [REQ-025](./02-requirements.md#req-025--make-a-straight-kameez-with-side-slits) | T031 | Kameez balance, slit checks and independent use limits |
| [REQ-026](./02-requirements.md#req-026--make-an-a-line-kurti) | T032 | Flare, hip, width and independent use limits |
| [REQ-027](./02-requirements.md#req-027--prepare-for-the-week) | T033 | Purchase versus customer follow-up |
| [REQ-028](./02-requirements.md#req-028--estimate-cloth-before-purchase) | T034 | Advisory layout with infeasible case |
| [REQ-029](./02-requirements.md#req-029--discuss-a-style-in-3d) | T035 | Labelled preview with no permission change |

## First implementation command

> Implement T003 only, including its application and persistence work. Deliver owner sign-in, saved units and sign-out in the installable PWA. Fix issues as you build, run the relevant checks, report the result and stop before T004.
