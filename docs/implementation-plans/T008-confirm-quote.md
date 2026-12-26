# T008 · Confirm a quote

Pre-implementation plan for [REQ-005](../core/02-requirements.md#req-005--agree-a-price-once), after REQ-001–004. Apply the [shared rules](../core/02-requirements.md#4-shared-rules-and-edge-cases), [write protocol](../core/03-architecture-and-tech-stack.md#the-write-protocol) and [Selvedge](../design/01-design-system.md). The [roadmap](../core/04-implementation-roadmap.md#requirement-mapping) leaves money movements and customer copies to T009 and T010.

## Decisions at the counter

A beginner may hear “same as last time”, “I’ll bring lining”, “how much for both?” and “can you do ₹675?” in one conversation. Usual rates vary with work and studio. Start with an empty rate list. Never infer a price from an example, a previous client, a garment name or a note. English labels, rupees with Indian grouping, decimals for paise and metres, and the shop’s time zone apply. An unanswered question must survive a phone call. A commitment needs a deliberate review.

| Conversation | Journey and decision |
| --- | --- |
| One blouse | Save the job, choose its quote, start with the studio’s ₹600 stitching rate, add tailor lining ₹150, discount ₹50. Show ₹750 and ₹700. Enter ₹675 and “Festival price agreed on phone”. Review wearer and breakdown, confirm once and reopen. No amount received is implied. |
| Cloth already at home | Record customer fabric without charging. Show tailoring or handling as separate work. Tailor-supplied lining can be priced by length, included at explicit zero, or left incomplete until the shop calls back. Supply describes responsibility only. |
| Saree fall or alteration | A service is a full T007 item. Price labour independently, including custom work. A per-job rate can cover several pieces. A metre quantity must never change the piece count. |
| Family with one phone | Quote Meena’s two blouses at 2 × ₹600. Select Priya’s kurti and quote the whole suit once, with ₹650 and ₹350 shares. Both members show their own share. ₹2,200 belongs to the order. Meena’s profile shows ₹1,200, Priya’s ₹1,000. A set can span wearers. |
| Price changed or design copied | Editing the usual rate to ₹750 changes future choices. Already entered numbers stay as entered. A copy starts unpriced. A new design or date on a priced piece leaves the original agreement visible. |
| Extra embroidery after booking | Select the priced piece and start additional work with a fresh description and amount. Review it as incremental and link it to the original. A later T007 addition is a new identity with its own initial price. Never add negative work to correct a mistake. |
| Three pieces, one round price | A line override can quote ₹1,000 for three. Split one at a time before divergent work. Keep the first item and append each new ID. The original quantity and agreement remain readable. |

## Existing paths and risks

The [T006 review](T006-verification.md#independent-review-and-fixes) found missing database checks, indefinite uncertainty and stale profile history. The [T007 review](T007-verification.md#independent-review) found grant drift, stale comparisons and incorrect focus after recovered additions. Retain the [single-job](T006-orders-design.md) and [family](T007-family-order-design.md) interaction patterns, [T006 plan](T006-single-job.md) and [T007 invariants](T007-family-order.md).

- One order revision covers every item. The order store checks receipt first, saves a complete ordered array, appends item events only on changes and splits one selected quantity atomically. Its joins group after filtering profile work. Joining lines or history directly would multiply pieces and money. Aggregate leaves per item before summing. Never add the agreement header to its shares.
- Set number is a mutable display group. At booking a set contains at least two singleton IDs, even if separated in display order. Support either individual pricing or one agreement for exactly all current members. A pending estimate reserves its scope until edited, confirmed or explicitly discarded. A shared quote locks that membership including attempted new members. Individual pricing never becomes a shared charge through grouping.
- Preserve the original wearer, work type and custom name for priced work. Guard these identity changes, including indirect contact changes, in normal order editing. Keep holds, notes, design, appointments and promises independent. Require clearing an affected estimate before a structural change or split. Preserve archived history and refuse new pricing for archived families.
- A blank price is unknown. Explicit zero can mean included work. Neither saving a draft nor booking confirms money. Permit estimates on saved named work before a date is promised. Require a booked job before agreement. Confirmation is per item, quantity or set, so a family can be partially priced. Allow pricing while on hold. Show outstanding estimates separately even after the base price is confirmed.

## Screens and recovery

Orders → Usual rates → add or edit a named category, unit and rate. Use names such as “Cotton blouse” or “Dupatta finishing”. Choose a rate explicitly in a line to copy its values into the estimate. Changes stay local. New order → save draft or book → select a numbered item → quote item or set. Keep a single focused task with contact, named wearers, counts, work and supply context. Keep add, remove, discount and final price alongside a running calculation. Allow returning from review without losing input. Show the original calculation, final replacement, reason and allocation per item during review and in dated agreement history. Split preview explains what happens to agreed amounts.

Use the existing Orders task shell, Query refresh, Form state, 48 px field/button variants, error focus, discard warning and pending receipt controls. Use one action bar with a normal-flow fallback at short heights and increased text size. Show incomplete, estimated, partly confirmed and confirmed pricing in the ledger, detail and wearer-filtered results. Keep the original order of numbered pieces. Payment and cut status remain absent.

## Calculation contract

1. Validate bounded plain decimal strings. No signs, exponent, floats, hidden rounding, negatives or unbounded multiplication. Convert rupees to integer paise and positive pricing quantities to integer thousandths. Money fits signed PostgreSQL bigint (0 to 9223372036854775807 paise), fractional counts fit positive int4 thousandths. Send large values as decimal strings. Use bigint intermediates. Keep garment counts as T007 positive integers.
2. For stitching, fabric, lining, padding, accessories and decoration, customisation and alteration, and other charges, keep description, supplier where applicable, unit, quantity, rate and optional override. Customer supply is uncharged. Missing rate can pause an estimate. Material lines need an explicit supplier before confirmation.
3. Round a calculated line with floor((thousandths × paise + 500) / 1000). Substitute any explicit line override including zero. Reject overflow before and after summing. Subtract a fixed discount in [0, subtotal] once. A final price with a nonblank explanation replaces that result in full. Reject dangling reasons at confirmation. No proportional discount distribution across unrelated quotes.
4. Assign a single target the full amount. For sets show editable shares in saved order, offer an even division giving one remaining paise at a time to earlier positions. Require exact sum even after a negotiated change. Never round totals again.
5. At split partition each active allocation separately, including additions. Divide by the locked piece count. The new last position takes the floor share, the original keeps the difference and earlier position. Repeat on the remaining group. Check both quantity and paise conservation for every parent before commit. Never allocate again from the original quote total.

## Records and transitions

Forward Drizzle migration 0008 advances schema 8 to 9. Add scoped relationships and indexes without backfilling prices or modifying any historical row. Retain existing booking checks and grants. An empty price projection means unpriced. Refresh operations grants, migrate with old writers drained and take a fresh paired archive. Use matching releases for older backups.

- Usual rate belongs to a workspace, with its own ID, revision, category, label, unit and bigint amount. No live foreign-price lookup when recalculating a quote.
- Price quote belongs to an order and revision. Append a snapshot on save. A unique predecessor link replaces only a current estimate, including explicit discard. Confirmed snapshots are terminal. Keep time, scope, link for extra work, discount, final override, reason and exact result. Distinguish initial pricing on a later-added item from incremental work on an already priced piece.
- Price lines belong to a snapshot in position order. Store monetary columns as bigint, fractional quantity as integer, optional fields as null. Never mutate accepted lines. Allocation rows reference the same workspace, order, quote, stable item and original wearer. Keep quantity and paise. Roots freeze the membership. Replacement siblings identify their parent within the same quote. Only leaves of current confirmed quotes contribute. Protect against duplicate base coverage, orphan additions, missing shares, unequal totals and forged cross-order references.
- No quote → editable estimate → revised estimate, discard or agreement. Complete work can go directly through review. Confirmation cannot be undone by editing. Later work opens a separate estimate. Review itself writes nothing.

## Authority and failure boundaries

Extend the authenticated POST Orders operations for rate reads and writes, saving/discarding estimates and confirming prices. Reject unknown fields. Use session identity, the same scoped connection, live session and onboarding checks, forced owner RLS, workspace-first composite keys and restricted grants. Keep history insert-only. Check receipt visibility, operation and fingerprint under the workspace lock before expected revision. Re-read scope, membership, previous agreements and active allocations. Recalculate server-side and reject conflicting targets, sums and stale revisions before writing. Insert quote, lines, allocations, advance order revision and insert one receipt in that transaction. Append replacements in the existing split transaction. Use database constraints as a second boundary.

No optimistic confirmation. On fail or timeout retain inputs, reconcile by command, retry identical payload only after a miss. Keep only opaque pending references across reload. Fence abandoned commands. On conflict compare saved and local work and prevent blind overwrite. Broadcast invalidation to Orders and Clients without details. No offline submission or persisted private data. Extend archive policy checks, table allowlist, counts, version marker and isolated restore verification with all four records. Attachment count stays last for manifest verification.

## Later readers

T009 can aggregate active allocations once and join separately aggregated settlements per order. Reductions will need credits. Neither a refund nor cancellation can be inferred from this slice. T010 must allowlist only customer-facing details. Supply never proves receipt or suitability. Cutting needs a single booked and separately checked piece. Later delivery and cancellation can use the leaf for that identity, retaining siblings and original facts. Attribute booked value by booking date, never by rate edit, split or payment. Future erasure must account for copied labels and reasons. None of those operations ship here.

## Acceptance matrix

| ID | Test and boundary | Expected result |
| --- | --- | --- |
| Q01 | ₹600 + ₹150 − ₹50 then ₹675, zero override and missing reason | ₹700 before negotiation, ₹675 agreed, exact breakdown retained, invalid confirmation refused |
| Q02 | Fractional quantities, half-paise, repeated lines, malformed and too-large inputs | Integer rounding per line, no float drift, invalid line and aggregate rejected |
| Q03 | All categories, supplier choice, custom service, draft and incomplete price | No implicit charge, reopen incomplete, draft never agreed |
| Q04 | Four pieces, two wearers, non-equal shares, overlapping scope and wrong members | ₹1,200 + ₹1,000 once, wearer totals scoped, overlap and bad sums refused |
| Q05 | Change rate, stale rate edit and copy | Old price unchanged, fresh choice updated, copy unpriced |
| Q06 | Three for ₹1,000, repeated split, same command race, forced failure | ₹333.34 + ₹333.33 + ₹333.33, history preserved and rollback atomic |
| Q07 | Extra work, second agreement attempt, holds, dates, set changes | Add only linked charges, immutable base, independent promises |
| Q08 | Lost responses, duplicate IDs, changed payload, different commands at same version | Receipt before stale check, one winner, comparison and safe retry |
| Q09 | Different workspace, absent scope, revoked session, mismatched order/item, grants | Refusal without disclosure, no partial writes |
| Q10 | Fresh, repeated, populated migrations, fault injection and encrypted paired restore | Unpriced T006/T007 intact, pricing rows match and recovered owner reopens |
| Q11 | Browser review, keyboard, errors, 320/390/768/1440, earlier flows | Legible totals and controls, named wearer, safe focus and recovery |
| Q12 | Type, lint, unit, PostgreSQL, build and browser suites | Record actual results separately and leave physical evidence unchanged |
| Q13 | Slow and failed rate reads, first rate, long name and a large price, search by keyboard, change a copy | Retry without losing the screen. Keep ₹1,23,456.78 together. Return focus to the amount and preserve the saved rate. |
| Q14 | Mixed supplies, missing supplier in a closed charge, fractional metre, short viewport, reduced motion and forced colours | Focus the affected charge. Preserve ₹747.78 through review and reload. Keep controls reachable above the footer with 48 px targets. |
| Q15 | Two half-paise lines, interrupted estimate, duplicate confirmation and denied access | Display ₹0.02, preserve the original command and one agreement, deny another owner and a visitor. |
| Q16 | Negotiate a price with only customer-supplied materials | Block a positive price until work is entered separately. Allow a free material and a ₹600 stitching charge. |
| Q17 | Largest legal rupee amount on one piece in a set | Keep both paise digits visible and mark the other piece unpriced. |
| Q18 | Pause confirmation while another tab changes the design or splits the quantity | Show the saved work alongside the original quote. Refuse stale confirmation. |
| Q19 | Hold a ₹600 blouse, change its usual rate to ₹750, copy it and price the copy | Retain the original price and hold. Start the copy unpriced and show ₹1,350 after a separate confirmation. |

## Implementation notes

A quote accepts up to 60 lines. A flat override can stand alone with a unit and quantity. Customer supply requires empty monetary fields on that line. A saved estimate can retain unfinished shares or a missing negotiation reason. Its summary stays incomplete until all required values agree. Pending amounts never contribute to confirmed totals. The database retains previous estimate revisions and discards. The interface shows current estimates, every agreement and their allocation histories.

The independent review added [migration 0009](../../apps/web/drizzle/0009_pricing_integrity.sql) after 0008. It keeps schema 9's archive layout and enforces booked identity, monotonic order revisions and monetary consistency for both agreements and completed estimates. Readiness checks require the additional triggers and both views' `security_invoker` setting. Apply both migrations before accepting new writes.

A positive negotiated amount requires a separate work or tailor-supplied charge when the customer provides all materials. Earlier agreements retain their exact recorded amounts. If a quantity added after booking is split before pricing, the two split events at the same order revision identify the source. Both pieces retain the addition label when priced. A split of an original booking remains original work.

See the [quotation design review](T008-quote-design.md), [software verification and remaining limits](T008-verification.md) and the [recovery runbook](T004-operations.md#encrypted-backup).
