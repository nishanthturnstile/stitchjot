# StitchJot — Requirements

**One tailor, one private order book, from the first booking to the next garment that fits.** This document defines what the tailor can do and what counts as correct. The [product plan](./01-product-plan.md) explains why.

## 1. Scope and reading order

Follow the [roadmap](./04-implementation-roadmap.md#sequence-at-a-glance) for build order and its [mapping](./04-implementation-roadmap.md#requirement-mapping) for acceptance. **REQ** numbers identify outcomes, not a second task sequence. “Needs” lists functional dependencies; style requirements are read alongside the Studio workflow. Apply the [shared rules](#4-shared-rules-and-edge-cases) from the first slice they affect. Do not build a separate set of screens, data structures or services and call that a finished slice.

| Priority                   | Slices                                            | Usable outcome                                                                                       |
| -------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| P1 · Private order book    | 001–016                                           | Run real orders, including garments drafted entirely by hand. No pattern generator needed.           |
| P1 · First pattern         | 017–019, 020 or 021, 022 + one style from 023–025 | Inspect, check and transfer one pattern; record workshop evidence and enforce limits on actual cuts. |
| P2 · Core collection       | Remaining styles through 026                      | Extend the same journey to the other three styles, one at a time.                                    |
| P3 · Optional improvements | 027–029                                           | Save preparation time or clarify a style. None is a condition for using the core product.            |

**For each slice:** implement the requested action directly, including saving, reopening and failure handling. Run its acceptance and regression checks and fix issues in that same step. The physical examples below specify what the application must capture and enforce. They are not separate implementation tasks. Synthetic records can test the rules but cannot qualify a real print, marking route or garment.

**Working assumptions:** one owner per workspace, adult women’s woven garments, English first, rupees and shop-local dates (initially India). Use the [measurement specification](../engineering/01-measurement-specification.md) for tape units and terminology.

**Default sequence:** start with [T003](./04-implementation-roadmap.md#1-private-access) and complete the private order book (001–016). Implement Studio (017–019) for the darted blouse (023), A4 (020), guided marking (021) and evidence-based cutting (022). One implemented transfer route is enough for 022. Add straight pant (024), straight kameez (025) and A-line kurti (026) individually. See [alternate style orders](./04-implementation-roadmap.md#6-core-collection) and [optional features](./04-implementation-roadmap.md#7-optional-improvements).

### SYS-001 · Bootstrap and verify the private workspace

_Needs: none. Delivered in [T003](./04-implementation-roadmap.md#1-private-access) alongside the first part of [REQ-001](#req-001--open-and-recover-a-private-workspace). This is a system requirement, not an additional tailoring workflow._

- From a clean checkout with documented local secrets, an operator can build and start a single Compose project. Bootstrap the React application with the official TanStack CLI. Use the actual Selvedge shadcn/Base UI controls, Start server, Better Auth database sessions, PostgreSQL and private SeaweedFS. Self-registration creates a new, isolated workspace, never access to an existing one. No separate API or public storage endpoint.
- **Owner check:** sign in, change units in Settings, save, sign out, restart the stack with its volumes and sign back in. The saved choice returns on phone and desktop. A lost reply can be reconciled without a second write. Reject unauthorised or stale edits; a database outage must not produce a false save.
- **Storage check:** use the application's server-side S3 client with synthetic bytes. Verify read-back across restart, deletion and denial of anonymous and out-of-scope access. A media outage fails the storage check but not sign-in or the units save. The [acceptance matrix](../implementation-plans/T003-workspace-foundation.md#acceptance-matrix) must pass for the first system to be complete.
- This proves storage connectivity and privacy, not permission to collect photos. Recovery and database backup start in T004; customer attachments, consent, sanitisation and paired restore start in T005.

## 2. User scenarios and acceptance

These examples use fictional customers. The festival order and change of plan form one running example. Use separate copies for boundary tests so corrections do not change the baseline.

| Priority                        | Given                                                                              | When                                                                            | Then                                                                                                                                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1 · First visit                | Meena books for herself and her adult daughter Priya using one phone number.       | She leaves a sample blouse but Priya is absent.                                 | The tailor can book both jobs. Only Meena has a sample; Priya still needs measurements.                                                                                                                 |
| P1 · Festival order             | Two blouses cost ₹600 each. A kurti and pant together cost ₹1,000.                 | Meena pays ₹500, collects one blouse and leaves the other three pieces.         | Four items, one set price, ₹2,200 agreed, ₹1,700 due, partly delivered. Any unreturned sample is still visible.                                                                                         |
| P1 · Change of plan             | Continuing the festival order, the second ₹600 blouse is cancelled without charge. | The tailor accepts another ₹1,100, grants ₹100 credit and refunds ₹100 in cash. | ₹1,600 still agreed, ₹1,500 net cash, ₹100 non-cash credit, zero balance. The first delivery stays intact.                                                                                              |
| P1 · Repeat fitting             | Meena liked an extra ½″ around the blouse waist after a trial.                     | She orders another blouse with a different neckline.                            | The tailor selects the earlier garment, sees its actual cut and fitting, chooses whether to keep the waist change and confirms the new design. Neither the measured waist nor the previous cut changes. |
| P1 · Changed transfer           | A drawing has been approved and printed or marked.                                 | The tailor changes a neckline or pant opening before cutting.                   | The old transfer is historical. Recheck, approve and verify the replacement; all other cut conditions still apply.                                                                                      |
| P1 for chalk-first · No printer | A supported style has an approved drawing and a tested marking route.              | The tailor marks it with a ruler and chalk.                                     | She can verify the marked pieces against the drawing without printing. A failed check stops the guided cut.                                                                                             |
| P3 · Style discussion           | The customer wants to compare sleeves.                                             | The tailor shows a preview.                                                     | They can discuss appearance without changing approval, trial or cutting eligibility.                                                                                                                    |

## 3. Functional requirements

### P1 · Run the order book without generated patterns

#### REQ-001 · Open and recover a private workspace

_Needs: none._

- Register with email and password only. Trim and lowercase email for system-wide uniqueness. No OTP or verification mail. Concurrent duplicate attempts cannot overwrite credentials or create a second workspace.
- On first access, collect the owner’s name and studio or shop name, then inches or centimetres. Save each step; resume unfinished setup at login. Keep any previously saved unit available for confirmation. Finished accounts open the dashboard, with bottom navigation on phones and left navigation on iPad and desktop. Studio details and units remain editable.
- The owner can sign out, sign back in and revoke other sessions. Offer printable, single-use recovery codes and a [restricted operator reset](./03-architecture-and-tech-stack.md#7-access-privacy-and-recovery) after independent owner verification if all codes are lost. No email verification or social sign-in. OTP sign-in is deferred and is not a dependency for initial access or recovery.
- **Check:** change units, sign out and recover access. The choice survives; the used code and revoked session fail. Repeated failed attempts are limited. A signed-out visitor cannot reopen private work through history, a saved link or the installed app. An offline launch shows no records and offers a retry.

#### REQ-002 · Find the right wearer

_Needs: 001._

- Create, find by name or partial phone, edit and archive a client. Keep name and phone, optional address, email, WhatsApp number, preferences, instructions and permitted references. The client may pay for herself or several named wearers. Flag minors for the photo restriction in §4. Show each wearer’s own history as work accumulates.
- **Check:** find Meena and Priya by the shared number. Selecting Priya never shows Meena’s measurements as Priya’s. Archiving hides a client from the usual list without erasing previous work.

#### REQ-003 · Book one job with incomplete information

_Needs: 002._

- Save and resume a draft even with items in it. Only explicit booking makes a commitment. Confirm the contact and booking date for the order, and the wearer, garment or service and promised delivery date for each item. Record an optional separate trial date, occasion, design, fit, cloth source, instructions and private notes. Allow a reference picture with permission.
- Place booked work on hold with a reason and resume at the same stage. A hold blocks forward progress, not resolving missing information, taking payment, returning property or cancelling work.
- **Check:** book a churidar before measurements arrive. It appears in the wearer’s orders with the missing information visible. Do not offer a straight pant pattern instead. An alteration or saree fall can be booked without a pattern.

#### REQ-004 · Book a family order or a set

_Needs: 003._

- Add or copy items, group tops, bottoms and dupattas into a set and allow different wearers, designs, dates and progress. Split a quantity before pieces diverge or the first physical cut. A copy starts as fresh work: no inherited approval, cut, payment or delivery.
- **Check:** copy one blouse and add a two-piece suit. Changing one sleeve or delaying the pant leaves the other three items unchanged. Splitting two identical pieces never creates a third.

#### REQ-005 · Agree a price once

_Needs: 004._

- Start from editable usual rates. Quote stitching, fabric, lining, padding, accessories/decoration, customisation/alteration and other charges as applicable. Show who supplies materials. Allow quantity, rate, line override, discount and a reasoned final agreed price. Allocate a set price across its items exactly once.
- Confirm the agreement and preserve it. Later additions are separately agreed, linked work marked “added after booking”; reductions use credits. Changing the rate card never reprices a confirmed job.
- **Check:** ₹600 stitching + ₹150 lining − ₹50 discount = ₹700. A final agreement of ₹675 replaces ₹700; the discount is not taken again. A ₹1,000 suit split ₹650/₹350 still totals ₹1,000.

#### REQ-006 · Record money received, credited or returned

_Needs: 005._

- Record dated advances, partial and final payments with method (including cash and UPI), refunds, credits and reversals. Correct mistakes with linked entries, not edits. Show the order’s agreed amount, net cash, credits and balance separately.
- **Check:** replay the festival deposit in §2. A repeated submission records it once. An overpayment shows a credit or refund due, not zero. Correct a mistaken ₹500 receipt by reversing it and recording ₹450. Net receipts are ₹450; a second reversal of the original is refused. Receiving money alone never changes garment progress.

#### REQ-007 · Give the customer a private order slip

_Needs: 006._

- Preview the customer’s copy with item descriptions, agreed details, trial and delivery dates, price breakdown, payments and balance. Let the tailor choose the recipient and share text or an image via WhatsApp, or copy the text. A static UPI QR is optional.
- **Check:** private notes, measurements, reference images and public tracking links are absent. Cancelling sharing, showing a QR or reissuing the slip never records payment.

#### REQ-008 · Account for cloth, samples and missing supplies

_Needs: 003._

- Tag each customer’s cloth, saree, sample and leftovers with the owner, item, received date, condition and optional permitted photo. Record usable length and width, direction, border, shrinkage or pre-wash decision and who provides lining and other essentials. Distinguish received, still needed and not needed.
- **Check:** cloth in hand but too narrow is not usable. Record the customer’s permission before detaching a saree piece or substituting material. Return a sample with date and condition; other property remains outstanding. A later intake of the same sample is a new receipt.

#### REQ-009 · Take and correct body measurements

_Needs: 002._

- Choose a wearer and intended garment, with or without a booking. Guide each reading with a picture, tape landmarks, side, method and unit. Save partial dated sessions, distinguishing measured, reported, missing and declined values. Preserve the original entry, including fractions to ⅛″ or ¹⁄₁₆″. A correction keeps the original; a new sitting is a new observation.
- Follow the [measurement dictionary](../engineering/01-measurement-specification.md), §§2–4 and 7, for required readings, repeats and rechecks. A single reading is provisional. Ask about suspicious combinations in familiar units. Never silently double, replace or reject an unusual body measurement. Keep calculated estimates separate from observations.
- **Check:** 34½″ displays as 87.63 cm and returns to 34½″ without drift. A disputed pair calls for another reading. If none agree, keep the notes but withhold cut readiness. A blank is not zero.

#### REQ-010 · Work from a sample garment

_Needs: 008, 009._

- Link the specific _alavu_ to the wearer. Record whether it still fits, its condition, how each finished dimension was taken, and what to copy or change. Keep flat widths, full rounds, body measurements and design choices distinct.
- **Check:** a finished 36″ sample round requested ½″ looser gives 36½″, with no extra allowance for movement. A photo or a flat width alone cannot establish that round. A returned sample is not available for a new manual copy. Missing body-only checks still block guided drafting.

#### REQ-011 · Prepare the right measurements for this item

_Needs: 003, 009, 010._

- Compare any two sittings and show the latest compatible reading for each relevant value, its source and date. Ask what changed. Let the tailor reuse confirmed values selectively, retake stale or uncertain ones and collect only missing additions. Show design choices such as neck depth, opening, sleeve, length and slit separately.
- Distinguish **incomplete**, **enough to estimate** and **measurements complete** using the [dictionary](../engineering/01-measurement-specification.md), §§2–3 and 5–7. Recheck changed support, body, style or measurement level immediately. Reconfirmation does not change the original date. Completeness alone never authorises cutting.
- **Check:** a new bust reading leaves the previous shoulder marked “not retaken”. An uncertain new bust is not hidden by an older confirmed one. Moving the blouse hem calls for a new round at that level. Reassigning an uncut item to another wearer clears prior selections and approvals.

#### REQ-012 · Record an actual hand-drafted cut

_Needs: 005, 008, 011._

- On a booked garment, show what is missing from the cut decision in §4. For her own draft, the tailor confirms her measured basis or checked sample in hand and verifies the actual markings. Only her explicit confirmation that she cut the cloth records **Cut**.
- Preserve the wearer, exact readings and sources, confirmed design, fit choices, cloth and date as used. Identify the method as hand-drafted; never invent a generated drawing or certify the tailor’s method.
- **Check:** a missing lining that is needed, an unresolved hold or a stale required reading prevents confirmation. Once resolved, record the cut and change the client’s measurements. The cut still shows the old values. A second tap does not create a re-cut.

#### REQ-013 · Finish, deliver or cancel individual pieces

_Needs: 006, 012._

- Follow the item states in §4. Repeat or skip an optional trial and check applicable finishing work: seams, lining, closures, hems, final measurements, pressing and property to return. Services that need no cut can go straight to stitching.
- Hand over selected ready pieces and offer settlement and property return separately. Cancel undelivered work with a reason, agreed retained charges, deposit disposition and property still owed. Preserve work already done. Never reopen a delivered or cancelled piece.
- **Check:** replay the partial delivery and cancellation in §2. In a separate ₹1,000 suit split ₹650/₹350, cancelling only the ₹350 piece without a fee leaves ₹650. An unpaid delivered item and a sample not yet returned remain actionable. A later repair is a new linked service for that wearer, not a change to the delivery.

#### REQ-014 · Learn from a fitting without rewriting the past

_Needs: 013._

- Record each customer fitting against the actual cut: area, issue, amount and direction of change, cause, action, charge, outcome and optional permitted photo. For an alteration without a new cut, attach the fitting to the service and reference the original cut if known. Never invent one. Record optional feedback after handover. Let the tailor set her free-fix period and distinguish an included fix from a newly agreed charge.
- Start “like last time” from a specific earlier garment, not just the latest sitting. Show its cut basis, design, subsequent changes and final feedback. Copy only selected choices into fresh work and recheck current measurements. Offer only confirmed pattern corrections or preferences to the same wearer on a compatible future style. Show the source and let the tailor keep, change or ignore them. A sewing slip, measurement error, fabric change or changed body is not a reusable adjustment.
- **Check:** repeat Meena’s blouse from §2. Keeping the ½″ change affects that new garment exactly once; ignoring it leaves the target unchanged. Never add it again if the chosen sample already includes it. Priya receives no suggestion.

#### REQ-015 · Decide what to work on today

_Needs: 013._

- Show overdue and upcoming promises, trial appointments, missing measurements or supplies, stitching, held work, ready collections, money due and unreturned property. Open the relevant item or order from each result. Let the tailor set weekly capacity in pieces and a delivery buffer in days. Show the effect of proposed dates before she books or reschedules, without counting the same job twice. Flag promises inside the buffer so she can plan time for corrections.
- Show monthly order count, confirmed booked value and net receipts separately. Use the local date: due today is not overdue until tomorrow. Count each unfinished booked piece against the week of its promised date, including held work. Show trial appointments separately. Exclude drafts and cancelled pieces from workload. Count each booked order with at least one non-cancelled item once. Keep actual cash movements and any agreed cancellation fees visible even after full cancellation. Ready pieces await pickup rather than sewing. Count the quantity of an unsplit item, not just its row.
- **Check:** with four unfinished pieces due in a week and capacity four, a fifth proposed piece shows one over capacity without changing bookings. Hold one of four pieces for lining. It remains in the week’s commitments and identifies whom to contact. Deliver another with money due. It leaves the sewing list, not the collections list. A payment next month changes that month’s cash, not the original booking.

#### REQ-016 · Recover work and honour a privacy request

_Needs: 014, 015 for the full order-book workflow. Protect private data from the first saved record._

- The owner can export one selected person’s records privately and distinguish ordinary archive from confirmed erasure. Cover related measurements, photos, saved copies and later pattern history. Protect other wearers on a shared number. Explain any records that must be retained and why.
- **Check:** restore a protected backup into an empty workspace and reconcile an order, cut, photo and balance. Export and then erase one wearer on a family order. Exclude the other wearer’s private data from the export; after restoring an older backup, the erased details stay absent while the other history and order balance survive. Rehearse recovery before relying on the product as the only order book.

### P1 · Take one garment from measurements to cloth

A **pattern method** is the set of drafting rules for a particular construction. A **revision** is one saved drawing for one garment. A drawing can pass its checks while the method is still untested on people. Keep those two judgments separate throughout.

#### REQ-017 · Inspect the first made-to-measure draft

_Needs: 011. Implement the selected style’s input rules here, starting with the darted blouse by default._

- Open Pattern Studio from an order item or an unbooked trial item for a consenting adult. A trial item uses the same measurement and revision steps but creates no promise, charge or production cut. Show its wearer, style, fabric, missing inputs and supported choices. Use the selected style’s requirements below. Generate the pieces from confirmed inputs and label the method’s actual evidence level, initially **untested**. An estimate is never a cutting template.
- For each finished dimension choose one source: body plus agreed room, a compatible finished sample plus the requested change, or a design target. Show which one was used. Add seam and hem allowances separately. Allow sample-based drafting only where the method explicitly supports it; never infer missing body readings.
- Inspect the whole pattern or a piece, zoom, pan, read a point or measure between points. Distinguish stitching, cutting, allowances, folds, grain, darts, notches, piece names, quantities and mirrored pieces. Explain unfamiliar marks. Only claim life-size display after calibration.
- **Check:** the same inputs and method give the same drawing and dimensions at any zoom. Unsupported cloth, construction or missing required evidence explains what cannot be drawn safely. The booking remains usable by hand.

#### REQ-018 · Understand why a draft passes or fails

_Needs: 017._

- Show planned versus drawn finished sizes after darts close, room for movement, allowance coverage, valid outlines, matching seams and notch intervals. For tops, check armhole depth and measured round, front and back sleeve joins, shoulders and openings. Check each side independently. Use the [pattern checks](../engineering/02-pattern-engine-specification.md#3-calculation-and-independent-checks), §§2–4 and 6, and the [measurement stop rules](../engineering/01-measurement-specification.md#7-stop-and-ask-again).
- Show the affected piece, actual difference, reason and next action. A failed or unavailable **required** check blocks approval. Warnings and unavailable **optional** checks require review. “Checked” means the stated checks passed, never “fits”.
- **Check:** reject a crossing cut line and shifted matching notches even when total seam lengths match. For a sleeved blouse, also reject a too-small armhole and unequal dart legs beyond tolerance. Apply the chosen style’s own negative cases. Recheck after correction. Do not treat research examples as approved patterns.

#### REQ-019 · Adjust, compare and approve a revision

_Needs: 014, 018._

- Change supported design, fit or allowance choices, undo or redo preview edits and see affected pieces. Save a new revision with the exact measurements, source dates, choices, adjustments, method version, finished drawing and report. Reopen past revisions from the item or Studio. Compare changed inputs, dimensions and overlaid shapes. Review warnings explicitly before approval.
- **Check:** change a neckline or pant opening after approval. The older drawing and report remain viewable as originally saved, including after a drafting-rule change. The new result needs fresh checks, approval and transfer. A late preview cannot replace a newer choice. A blocked revision cannot be approved.

#### REQ-020 · Assemble a full-size paper pattern at home

_Needs: 019._

- From the approved revision produce a tiled A4 PDF at actual size. Include calibration and margin checks, assembly map, page and piece identifiers, revision, overlap, trim and alignment marks, grain and internal markings. Show how to print without scaling, assemble and measure. Use the [transfer specification](../engineering/03-pattern-transfer-specification.md) and [calibration sheet](../engineering/assets/a4-calibration-sheet.pdf) for the paper test before cloth use.
- **Check:** accept a new printer profile only with three recorded calibration samples and all four margins checked. Require 99.5–100.5 mm on both axes of the printed 100 mm square and 498–502 mm across the assembled 500 mm reference. A missing interior page, duplicate, clipped marking, mixed revision or failed scale check prevents transfer confirmation. Recheck after printer or scaling changes.

#### REQ-021 · Mark the same drawing without a printer

_Needs: 019._

- Follow the [guided marking procedure](../engineering/03-pattern-transfer-specification.md#4-guided-marking-without-printing): preparation, grain and fold, baseline, measured points, curves, seam and hem allowances, then diagonal and distance checks in the tailor’s units. Show one step at a time, with the corresponding point on the approved drawing. Include piece count, mirrored sides and the difference between stitch and cut lines.
- **Check:** require recorded comparisons of two paper attempts against a trusted full-size master for each applicable curve (neckline, armhole and sleeve for tops; crotch for pants). The provisional experienced-marker target is at most 3 mm deviation along each contour, plus the tailor’s acceptance. Record her own attempts separately. Until demonstrated for the chosen style, or if the actual markings fail verification, withhold this route for customer cuts. Offer a corrected transfer or paper template. Hand marking a generated draft is still generated work.

#### REQ-022 · Use a proven drawing for the right cloth

_Needs: 012, 019 and one implemented transfer route (020 or 021). Actual use requires verified evidence for the selected route._

- Record a paper check, trial, failure or refusal without advancing a customer order or changing its bill. Link the outcome to the method version, construction, fabric, wearer, transfer route and revision if one exists. Record corrections, help needed, fit and movement results. Show the [permitted use](#one-cut-decision-two-drafting-methods) and evidence still missing. Count each garment once across refits, never count a corrected garment as unchanged, and show failed and pending attempts separately.
- For a real order, apply both the common cut decision and the physical-use limits in §4. Only the actual cut establishes which approved revision and measurements were used on cloth.
- **Check:** a paper-tested drawing can support a supervised cotton trial, not a customer silk cut. R2 alone cannot authorise customer cotton; R3 alone cannot authorise precious cloth. A mismatched wearer, item, version, transfer or material blocks use. With valid evidence, confirm the cut, reopen it and retrieve the same drawing. A subsequent re-cut preserves both histories.

### Style requirements · P1 for the first choice, P2 for the rest

Read the selected style alongside 017–019, the chosen transfer (020 or 021) and 022, not as an extra task after those slices. Implement each style’s draft, checks, transfer and evidence handling. A style can be implemented at R0. The [physical-use levels](#one-cut-decision-two-drafting-methods) govern cloth use, not when the next style can be coded. Use [garment-specific readings](../engineering/01-measurement-specification.md) and [garment-specific checks](../engineering/02-pattern-engine-specification.md#6-garment-specific-construction-and-checks). Support for one style never qualifies another.

#### REQ-023 · Make a darted saree blouse

_Needs: 011. Default first style._

- Confirm dart layout, opening and overlap, neckline, sleeve, fit, lining and grain. Check the closed bust and hem, matched dart legs, shoulder coverage, arm movement and front and back sleeve joins. Use a scale-checked A4 pattern or a verified marking route.
- **Check:** a front cut on the bias (cross-cut) is a variation, not another base pattern. It cannot inherit straight-grain approval. A fitted lower band (patti) also needs its own readings and trial. Until proven, keep these as order choices only.

#### REQ-024 · Make a straight pant

_Needs: 011. Guided marking is the preferred transfer._

- Confirm tie level, seated depth, full crotch length, leg room, waistband, closure and foot opening. Check the closed waist, hip passage, front and back rise, inseams and outside seams.
- **Check:** a pull-on waist that cannot pass the hip is blocked. Increasing measured crotch length by 20 mm changes the drawn path by 20 ± 2 mm or produces a refusal. A straight pant does not qualify a palazzo or gathered churidar.

#### REQ-025 · Make a straight kameez with side slits

_Needs: 011. Guided marking is the preferred transfer._

- Confirm front and back balance, neck and head passage, sleeve, bust, hip, hem, length and where the slit begins. Check the back waist from the nape and compare the slit and hip from a common reference.
- **Check:** a slit measured up from the hem is not read as a distance down from the shoulder. A mismatched bust dart or an opening the wearer cannot get through prevents approval.

#### REQ-026 · Make an A-line kurti

_Needs: the straight kameez construction in 025, not its physical qualification._

- Choose flare, finished sweep, length and optional slits. Recheck balance, hip room, hem and usable fabric width. Reuse unchanged kameez geometry, never its qualification.
- **Check:** removing slits does not remove the hip check. If the flared panel exceeds usable width, explain the shortfall instead of scaling the drawing down.

### P3 · Optional improvements

#### REQ-027 · Prepare for the week

_Needs: 015._

- Turn missing materials into a weekly shopping list grouped by item and supplier responsibility. Offer a printable private work summary separate from the customer slip.
- **Check:** lining promised by the customer appears as a follow-up, not a purchase. Receiving it removes the outstanding task without changing the bill.

#### REQ-028 · Estimate cloth before purchase

_Needs: 019 for a supported style with a complete, checked drawing. This estimate precedes purchase; it needs neither a transfer nor an actual cut._

- Estimate length from the proposed cloth’s usable width, folds, grain, mirrored quantities, direction, shrinkage and placement. Show assumptions and allow the tailor to record a different estimate. Label it advice, not a purchase guarantee.
- **Check:** reject an impossible width or bias placement. A longer length alone cannot make an over-wide piece fit; an estimate never replaces measuring the actual cloth.

#### REQ-029 · Discuss a style in 3D

_Needs: 022 and the selected style’s drawing. Enable the view only at R2 or higher for that style._

- Show the selected revision’s silhouette, neckline and sleeves from several angles. Keep “Style preview — not a fitting” visible on screen and on any shared view. No fit prediction or simulated cloth behaviour.
- **Check:** viewing a preview never clears a warning, replaces a trial or changes cut permission. If users mistake it for fit evidence, withdraw the preview.

## 4. Shared rules and edge cases

### Records and progress

- **Client** means the contact or payer. **Wearer** means the person being fitted. An **order** groups independently progressing **items**. A **measurement session** records one sitting; an **item snapshot** preserves the selected values, sources and choices used for one job. A **revision** belongs to that item and snapshot. A **cut** records a physical event, not an approval or print.
- **Booked → Cut → Stitching ↔ Trial/alteration → Ready → Delivered.** Trial is optional and repeatable. Return Ready work to stitching or trial with a reason. Hold and resume without losing progress. Only a service needing no cut can bypass Cut. No ordinary edit moves a real cut back to Booked.
- Derive order status, never type it. Until explicitly booked, an order is Draft even with items. Drafts do not count as commitments, booked value or monthly orders. After booking, all cancelled means Cancelled. Otherwise ignore cancelled items and take the first match: all delivered, partly delivered, all ready, partly ready, all booked, otherwise in progress. Show holds, balances and property separately.
- **Balance = active agreed charges − net cash − net non-cash credits.** Net cash is receipts (including UPI) less refunds; a linked reversal offsets the original entry in its own category. Never reverse more than remains unreversed. Exclude cancelled allocations; retain an agreed cancellation fee once. Cancelling is not itself a refund. Round each line to the nearest paise before summing. Attribute booked value to the booking date and cash movements to their own business dates.

### One cut decision, two drafting methods

For every production cut, require a single booked piece that needs cutting and is neither delivered nor cancelled. Check **current confirmed measurements or an approved sample basis, agreed design, required materials ready, actual cloth measured and suitable, price confirmed, transfer scale or direct markings verified, and no hold**. Show every unmet condition. Recheck at confirmation. These are checks, not extra progress stages.

For a generated pattern also require the current approved revision for this item, verified transfer from that revision and permission for the intended use below. A changed input invalidates dependent checks. Switching to hand drafting means using the tailor’s own work, not bypassing a failed generated check.

Apply these levels **cumulatively** within the tested construction, method and rule versions, material, body range and transfer route. Workshop trials use the separate trial record, not the production cut action.

| Evidence for this scope                                                                                                                                                  | Permitted use                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| R0 · Digital checks only                                                                                                                                                 | Inspect; only after drawing approval, test on paper. No cloth.   |
| R1 · Full-size paper verified, closed sizes, seams and folded darts match                                                                                                | Supervised trial garments in inexpensive cotton only.            |
| R2 · Three different wearers spanning small, medium and plus sizes pass cotton trials with at most one correction each and verified final fit                            | Low-risk family cotton garments within the tested range.         |
| R3 · R2 plus supervised results on at least 10 different wearers **or** 15 garments, at least 80% of garments needing no pattern change, no re-cut, alterations recorded | Everyday customer cotton within the tested range.                |
| R4 · R3 plus a previous good fit for this wearer and evidence for the intended fabric and style                                                                          | Consider precious cloth only after the tailor’s explicit review. |

Follow the [physical validation guide](../engineering/04-physical-validation-guide.md) for trial records and verification. For trials, compare planned and sewn girths (within 8 mm) and lengths (within 5 mm). Check balance, openings, breathing, sitting and the wearer’s acceptance; discomfort or rejection overrides a numerical pass. Also check reaching and raising arms for tops, squatting and leg movement for bottoms. These are **provisional workshop criteria**, not a fit guarantee. A changed method version, new fabric, unfamiliar style or body outside the tested range cannot automatically inherit prior approval. Keep earlier evidence visible and require fresh trials for the changed scope.

If the save is interrupted after a physical cut, reconcile the original command and evidence before any further work. Never prompt a second cut to resolve a failed save. After cutting, record an alteration against the actual cut. For a genuine re-cut, record why and how much extra cloth was used, repeat the checks with a fresh snapshot and, if generated, a newly approved revision. Link both cuts. Never change the first one to look like the second.

### Quality and privacy from the first slice

- **Usability:** follow the [design system](../design/01-design-system.md) across phone, tablet and desktop. Organise work under Overview, Clients, Orders, Pattern Studio and Settings as those tasks become available. Use clear labels, pictures for tape placement and text as well as colour for warnings. Build an installable [progressive web app](./03-architecture-and-tech-stack.md#7-access-privacy-and-recovery) that also works in a normal browser. Installation does not enable offline records, edits or queued submissions.
- **Reliability:** a saved action survives reopening. If interrupted, keep unsaved input on the open screen and [reconcile the command](./03-architecture-and-tech-stack.md#the-write-protocol) before retry. Do not promise unsaved edits survive reload or sign-out. A stale edit cannot silently replace newer work. Never duplicate a charge, payment, cut or delivery. Protect backups from the first real record and extend restore tests as new records appear.
- **Privacy:** restrict records, exports, images and recovery to the owner’s workspace. Ask separately before taking and before sharing photos; exclude location metadata, reject invalid images and block photos of flagged minors. No personal details in public links or diagnostic logs. Archive is not erasure.
- **Device targets:** on a modest Android phone over throttled 4G, aim for the overview’s main content within 2.5 seconds, draft recalculation under 50 ms and a first-pattern PDF under 2 seconds without a crash. Check the main journeys on iPhone Safari and the tailor’s computer too. Record measured results separately from targets.

## 5. Success criteria and boundaries

These measures describe outcomes in real use. They are not roadmap actions or prerequisites for the next implementation command.

| Decision                               | Evidence to collect                                                                                                                                                                                                                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can the tailor rely on the order book? | Complete the family order in §2 unaided, reconcile every rupee, find outstanding property and recover the saved work. No duplicate or lost work after a retry.                                                                                                                                                                    |
| Can she repeat a successful garment?   | Unaided, select the previous garment, review its fitting, accept or decline a change, and finish the new order without altering the old record.                                                                                                                                                                                   |
| Does the pattern help in practice?     | From the first R2 checkpoint, track eight consecutive weeks of real orders without a parallel notebook. Count only garments from the first tested method: at least 15 garments, at least 80% without a pattern change, no re-cut and no ruined customer cloth. Track time, assistance, failed attempts and unsupported cases too. |
| Is printing dependable?                | For the print route, record at least ten real prints with the 100 mm reference within 1 mm on both axes. This monitoring target does not loosen the stricter calibration check in 020.                                                                                                                                            |

These are [product evaluation targets](./01-product-plan.md#7-how-we-will-judge-success), not results or a substitute for the cumulative R0–R4 checks. **No pattern has yet passed physical trials.** Failure to qualify a pattern does not prevent the tailor from using the private order book.

Outside this document: subscriptions, staff roles, customer portals, stock management, accounting, payment processing, automatic body measurement, AI-generated patterns, drape simulation and fit certification. Additional constructions, offline editing and regional-language expansion require separate scope. See the [architecture](./03-architecture-and-tech-stack.md) and [implementation roadmap](./04-implementation-roadmap.md) for delivery decisions.
