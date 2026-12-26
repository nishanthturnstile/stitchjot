# T010 · Share the customer copy

[Design review and measured changes](T010-copy-design.md) · [REQ-007](../core/02-requirements.md#req-007--give-the-customer-a-private-order-slip) · [Shared rules](../core/02-requirements.md#4-shared-rules-and-edge-cases) · [Architecture](../core/03-architecture-and-tech-stack.md#7-access-privacy-and-recovery) · [Selvedge](../design/01-design-system.md).

## Evidence and scope

Clean a3379f7 includes [booking](T006-single-job.md), [family work](T007-family-order.md), [agreements](T008-confirm-quote.md) and [advances](T009-take-an-advance.md). The journal ends at 0010_payments, timestamp 1798264016273, SHA-256 5dfffcc060a05b3c3239e8cab5e638193ae4b217ac20f9b9dbfd3fdcd6655245. This is archive layout 10 with eleven journal entries. The running sjfoundation journal still ends at 0009. Leave it untouched. Use new isolated volumes for acceptance. No migration, grant, dependency, archive, or write protocol change.

Required by REQ-003–007 are explicit booking, distinct people and pieces, one conserved agreement, corrected whole-order money, a preview of agreed details, a deliberate recipient choice, a fallback and zero writes. The festival scenario includes later delivery. Its change of plan includes cancellation. Test the resulting active arithmetic independently without creating either transition. A family order summary for the booking contact differs from the future single-person data export. Never start sharing from the filtered wearer ledger. Explain the audience before handoff. The contact may wear nothing.

Product choices below follow the text option in REQ-007 and the roadmap. Canvas is an image implementation option. Selectable text plus Copy text covers fallback without a download, screenshot, QR, temporary URL, worker, third-party call or file metadata. No public lookup or delivery receipt.

## At the counter

1. Open the booking from Orders or Priya’s profile. Keep the selected item. Beside the order balance choose **Preview customer copy**, separate from Record payment and confirming prices. Check Meena, each wearer, dates, ₹2,200 agreed, ₹500 UPI and ₹1,700 due. The selectable sheet contains exactly the message. Guidance and actions stay outside it.
2. Choose **Share via…**, then WhatsApp if installed and Meena in the device flow. A closed chooser proves nothing about receipt. On a laptop copy the same text and paste it in the chosen conversation. If permission fails select it manually. Explain that clearing the preview cannot recall copies on a device.
3. After a late change to Priya’s trial or another payment, discard the old preview. Reopen the latest copy and read it again. Back or Escape returns to the selected piece. No changes to holds or money.

## Allowlist at the server

| Output | Saved source and transformation |
| --- | --- |
| Order for, booked | Contact first name and booking calendar date. No UUID, truncated reference, studio identity, phone, WhatsApp, address or email. |
| Wearer | First name from the assigned person only. Accept a simple Unicode name, otherwise use a role. Distinguish duplicate names with order-local numbers by first appearance, including the contact. Show no other family members. |
| Item, count, set | Saved position, positive whole quantity and set number. Use garment/service enum. For custom work match an exact catalogue entry or use the generic category and item number. |
| Details | Map only exact known design terms to fixed wording. Only an exact Customer or Tailor cloth source conveys fabric responsibility. Confirmed line suppliers take precedence. No raw job, occasion, design, instructions, cloth, fitting, sample or measurement text. Tell the tailor why private detail may need separate discussion. |
| Dates and hold | Format the saved delivery and optional trial as calendar days with year, no local instant conversion. Omit the trial line when no trial is scheduled. Include a hold flag without reason. |
| Pricing | Current confirmed snapshots in agreement order. Identify active item positions and shared set. Name the items charged together, keep the internal shares private and print one combined charge after the final covered piece. Use line category, known extra description, supplier enum, effective line amount and safe pricing count/rate where useful. Do not export unrestricted descriptions, units, rate labels, negotiation reasons or estimates. Label discount and final negotiated amount. |
| Additions | Use the saved added flag and extra link classification, never the link itself. Show each confirmed addition once. Indicate unpriced work or pending additional prices separately. |
| Payments | From original entries after linked offsets, show surviving amount, method enum and business day in date order. Omit exhausted entries. Label actual refunds and price reductions separately. Exclude notes, actor, receipt keys, audit instants, source IDs and correction reasons. |
| Whole order | Use order_money with T009 totals and direction. Distinguish settled and no charge. Show one dated receipt directly, summarise multiple entries and show their dated detail below the work. Omit unused zero reductions. Never infer progress. |

Never project photo bytes, references, metadata, minors’ flags, links, tokens, internal comments or arbitrary saved strings. A catalogue match returns the canonical literal, with no substring extraction from notes. A strict typed projection precedes deterministic formatting. The only successful response fields are status and text. Preview, native share data and Copy text take that single string. Manual selection may take a substring. Clip selections crossing into the message at either edge and allow only plain text. Check both full and partial selections against literal expected text from the synthetic booking.

## Decisions and calculation

| Saved state | Customer copy |
| --- | --- |
| Draft, even priced provisionally | No control, direct preparation refused. |
| Held or archived | Existing booked terms remain available. Omit private reasons and archive flag. |
| No agreed charges | Price pending, balance unknown, still show actual payments. |
| Partial agreement or pending extra | Mark open items. Only confirmed charges count. Describe due, covered or ahead on agreed work only. |
| Confirmed zero or paid in full | Show explicit price and zero due. No delivery claim. |
| Negative final balance | Owed back until an actual return or correction changes it. Never manufacture a credit. |
| Last payment uncertain or stale detail | Keep T009 receipt check and retry in charge. Disable preparation until reconciliation and successful refresh. |

Use bigint paise, T008 per-line rounding (thousandths × rate + 500 divided by 1000, floor), line override, one discount and final replacement. Check each confirmed total against active leaves and their sum against the order view. Parents remain private history. Payments count once across all items. Subtract corrected receipts less actual refunds, then corrected non-cash credits. Format en-IN grouping and two fractional digits when needed.

Example text for a four-piece order (one quantity and one shared set)

```text
Order for Meena
Booked 25 Dec 2026
₹1,700 due
Agreed ₹2,200
26 Dec 2026 · Received ₹500 · UPI

1. Saree blouse × 2 · Meena
Delivery 3 Jan 2027
Stitching · 2 × ₹600 = ₹1,200

2. Kurti · Priya · Set 1
Trial 2 Jan 2027
Delivery 4 Jan 2027

3. Straight pant · Priya · Set 1
Delivery 5 Jan 2027

Set 1 · Items 2 + 3 together
Stitching · ₹1,000
```

Example without prices

```text
Order for Meena
Booked 25 Dec 2026
Total not agreed yet
26 Dec 2026 · Received ₹500 · Cash

1. Alteration · Priya
Delivery 3 Jan 2027
Price pending
```

## Authorisation, freshness and recovery

Extend the existing POST Orders function with a strict read discriminator. Identify the database session, resolve the active owner, check live access and onboarding, then use the existing scoped read transaction and single-statement load with workspace predicates and RLS. Refuse missing or foreign work without disclosure. Return before receipt lookup or mutation. Keep private no-store and the service worker’s navigation-only public fallback. Log only the existing operation and random failure reference.

Bind preparation to order, contact and ordered wearer revisions. Recheck on the server, invalidate on observed changes across tabs and periodically recheck while visible. Fail closed on stale or failed reads, offline, page hide and lost access. Clear transient output, ignore late replies and require fresh review. Reissue with a new read. Preserve workspace masking and sign-out across tabs. A snapshot cannot promise live synchronisation with an unobserved concurrent commit. Never update part of an open message.

Check secure context, navigator.share and optional canShare with the actual text. Invoke the chosen API directly during the explicit gesture, without a network await. Lock competing taps until settlement. Abort can also mean no targets. Announce preparation, readiness, chooser outcome, copy acknowledgement or recovery without browser error details. See [Web Share](https://www.w3.org/TR/web-share/), [share exceptions](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) and [clipboard activation](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API).

## Acceptance matrix

| Case | Evidence to collect |
| --- | --- |
| A | Festival deposit after lost reply, dated pieces, one set and matching preview, chooser argument and clipboard. |
| B | 11278 − 10001 − 77 = 1200 paise. Preserve ₹1,23,456.78 and fractional components. |
| C | Compare draft refusal, unpriced receipt, partial family, free, paid, held and archived. |
| D | ₹500 reversed then ₹450. ₹700 against ₹675 then ₹25 returned. Separate real credit. Check change-of-plan arithmetic after exclusion. |
| E | Ten pieces, same and long names, quantity splits, set, multiple charges, later agreement and pending extras. Reissue after intervening changes. |
| F | Inject private markers, check exact API fields and UTF-8 output, cross-workspace and signed-out denial, caches and raw records before and after. |
| G | Cancel chooser, rapid taps, unsupported APIs, denied clipboard, offline preparation, recovery, navigation, reload, access loss, pending payment. Verify keyboard and 320/390/768/1440 layouts. |
| Regression | Run repository type, lint, unit, integration, build and browser checks. Report actual browser simulations and physical gaps separately. Stop before T011. |
