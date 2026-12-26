# T007 · Family order design review

[REQ-004](../core/02-requirements.md#req-004--book-a-family-order-or-a-set) · [Booking rules](T007-family-order.md) · [T006 review](T006-orders-design.md) · [Selvedge](../design/01-design-system.md)

## At the counter

A beginner home tailor is usually listening to the next request while entering this one on a phone. Let her check three things at any time. Who will wear this? What is different about this piece? Which date have I promised? Keep one screen for the current job and a way to see the complete order without losing work.

In Chromium at 390 × 844 the original four-piece detail spent almost the entire viewport on selectors. The first garment’s title reached the bottom navigation before its promised date or actions appeared. Only one of four repeated summaries fit on the first review screen. At 1280 px the long selectors left a gap between each wearer and date. The search result had a generic count as its title, four lines of jobs and one date with no garment attached. A quantity of five produced one row, so item and piece counts have to stay distinct.

## Alternatives

| Layout | One blouse | Ten pieces or interruption | Decision |
| --- | --- | --- | --- |
| Form per garment, expanded in sequence | Familiar | Long page, repeated contact and date controls, easy to edit a neighbour | Reject |
| Next and previous wizard | Extra steps | Hard to compare promises or return to one mistake | Reject |
| Permanent list beside the form | Empty space | Competing scroll areas on phones and tablets | Reject |
| One active item and a shared order list | Ordinary single-job form | Jump directly by number, wearer or design and return to the same row | Use |

## Interaction model

| Before | After | Why |
| --- | --- | --- |
| Every family result lists every item | Lead with the contact and count, preview matching work and identify the next date. Keep profile results wearer-specific with saved positions. | A search for the tenth garment should explain the match. |
| All items precede every edit | Show the current garment and wearer with a compact switcher. Expand the list only to change items. | Keep one hand on the phone and one form in view. |
| Repeated wearer and ambiguous Change | Distinguish the shared contact from the current wearer. Changing family warns before clearing other assignments. | A mother may also be a wearer. |
| Quantity and set precede the first delivery date | Pair quantity with work, provide one-step increments and reveal grouping on request. Offer a previous delivery date explicitly. | Five identical blouses need one entry. A second wearer can have a different date. |
| Add, copy and split look interchangeable | Add blank work, copy one design as new work, or preview splitting a saved quantity without increasing it. Identify what stays on the original. | A change to one sleeve must never add an accidental third blouse. |
| Set appears as a suffix | Show a shared set heading and preserve individual numbered rows. Offer an explicit next member with the same wearer. | Kurti, pant and dupatta can be checked as a group and held separately. |
| Review repeats the entire calendar and contact | Confirm shared facts once. Show each wearer, design, trial and promise with a direct way to correct that item. | Corrections stay in the current form until explicitly saved. |
| Selected garment follows a long stack | Open on the full order with dated rows. Selecting one moves focus to its actions. Return to the chosen row in one step. | The tailor can check a held pant, its private reference and history, then resume the conversation. |
| Feedback can lose its target | Link errors to the exact item and field, retain unresolved issues and edits, and show an explicit route back after errors or interruptions. | Keep receipt reconciliation, stale comparison, consent and owner scope intact. |

Use the existing Source Sans 3 hierarchy, tabular dates, indigo current selection and amber pause text. Keep the form within 640 px. Use available width for aligned dates, collapse rows at the actual content width, retain 48 px targets and support enlarged text. Keep keyboard navigation immediate and remove motion under reduced motion. Preserve saved item identities and order even when displaying set members together. No pricing, new persistence, permission changes or changes to unrelated screens.

Verify the seven counter scenarios, contact and wearer changes, incomplete drafts, errors, keyboard and phone focus, a large order, 200% text, responsive widths, stale changes, interrupted saves, restricted photos and existing T005/T006 paths. Record observed outcomes in [verification](T007-verification.md).

## Reading and focus order

**Find work.** Search on Orders keeps the active filter. Each result previews at most two jobs and shows the remaining item count. When a wearer or work name matches, scope the date to matching work. Name the item beside the date. The linked order still contains the full family. The selected result is kept in the current tab’s component state. A reload returns to the overview. A profile shows only the wearer’s own work and uses the same saved numbers as the order.

**Take the order.** Enter through the directory or a profile. Keep the shared booking date distinct from each item’s calendar. Reusing a previous delivery date takes an explicit tap. Selecting a new contact clears incompatible wearers after a warning. One wearer change leaves the other assignments intact. A design copy starts at one and leaves private notes, fit, instructions, photos and holds behind. Add and Copy on saved work open the same form as the in-editor actions. Nothing is committed until the relevant save or confirmation succeeds.

**Review.** Read the contact, booking date, pieces and promises in order. Set labels link related rows visually. Stable numbers identify individual pieces even when a set brings nonconsecutive entries together. Design appears on the row. Expand optional instructions and private notes only when needed. Editing a review row preserves work on the other pieces. The final button distinguishes a first booking from additions to an existing booking.

**Return to work.** The overview shows the aggregate stage and held count. Activating a row focuses the selected item’s heading above its dates, reason and actions. Back to items focuses that numbered row. Hold and reference capture repeat the item and wearer. Split shows the resulting counts inline and starts focus on Cancel. Escape cancels it. The new single piece becomes selected after acknowledgement.

**Recover.** Keep the search and empty results distinct from a read failure. Retain the existing loading placeholders, retry controls and pending receipt check. Validation links switch to the correct item and focus the field. Unsaved item removal renumbers remaining errors. A stale comparison keeps the saved records and current form available. Reopen after incompatible changes. A failed attachment never undoes the saved booking.
