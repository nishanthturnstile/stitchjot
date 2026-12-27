# T016 · Browser review of progress and handover

[REQ-013](../core/02-requirements.md#req-013--finish-deliver-or-cancel-individual-pieces) · [Implementation verification](T016-verification.md) · Starting commit `3211a8d` with T016 implementation in the working tree.

## Findings and changes

| Browser evidence | Change and retest |
| --- | --- |
| At 320 CSS px, **Review handover** began 1,435 px down Meena's four-piece order. Item 1 showed both **Ready** and **Cut**. | Moved the order-level handover action above the piece list. In the same fixture it began at 357 px. Added shortcuts to the selected piece and order balance, and kept the piece's current stage in its row. |
| Handover initially checked the active piece. The confirmation was immediately enabled even though the tailor had made no selection. | All choices open unchecked. The full row is a touch target, the selection count is announced, and confirmation becomes available after a selection. Loading a changed order clears any previous handover selection. |
| Submitting an empty cancellation left focus on the confirmation and displayed a combined reason and fee message, even with a valid zero fee. The first invalid field was above the viewport. | Field-specific messages are associated with their controls and focus goes to the first invalid field. An order with cash received requires an explicit deposit decision. A separate balance preview shows the effect of cancellation before confirmation. |
| A linked repair appeared as an ordinary alteration in wearer history. Progress acknowledgements after a lost response used a generic saved message. | Added the linked-repair label in the order list and wearer history, kept the exact source link on a 48 px touch target, and kept the action name in recovered acknowledgements. |

The handover review includes the order balance and names the owners of outstanding property. Repair, return and payment were exercised through their existing screens. Recovery uses the existing order version and command receipt.

## Browser evidence

- Live browser, synthetic Meena and Priya order at 320 CSS px. Handed over the ready blouse with ₹1,700 due and the sample still owed. Cancelled the ₹350 set share and saw ₹1,350 due on that order. Started a linked repair, found it under Meena, and checked that Back after sign-out returned to sign-in without showing the order.
- The browser regressions cover the full festival reconciliation to ₹0, a separate ₹1,000 set remaining at ₹650, multiple ready pieces, a two-tab hold that invalidates an open review, an unchecked sibling, a slow submit, interruption before and after commit, reload and exactly one recorded handover. They also exercise repeated trials, skipped trial, finishing checks, a reasoned return from Ready, linked no-cut repair, and the customer copy.
- Viewports of 320, 390, 768 and 1440 CSS px passed overflow checks. The suite exercised a 330 px-high viewport, 200% text, long names and reasons, emulated forced colours and reduced motion, Enter, Space, Escape and focus return. On macOS WebKit, Option-Tab traversed both native checkboxes using the browser's full keyboard navigation. Actual 400% browser zoom, physical phone keyboards and screen-reader speech remain unverified.

## Checks

- Chromium 161.0.8219.4 passed 37 targeted cases. The revised cross-browser keyboard case passed again in isolation.
- WebKit 27.2 passed all 31 targeted cases after the keyboard check used the browser's full navigation setting. The first run exposed macOS WebKit's default Tab behaviour, which skips native checkboxes unless full keyboard navigation is enabled.
- All six final T016 runs passed over HTTPS, three per browser. The interruption test used the browser’s native request, verified the committed receipt, then dropped the reply before the order client saw it.
- Typecheck, lint, 88 unit tests, 16 PostgreSQL tests, the production build and the paired restore rehearsal passed. The restore reopened the delivered and cancelled work and the linked repair.

Ready for Prompt 3, the independent code and browser review.
