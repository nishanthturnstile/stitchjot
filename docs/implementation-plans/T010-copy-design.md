# T010 · Reviewing the customer copy

## Before implementation

[REQ-007](../core/02-requirements.md#req-007--give-the-customer-a-private-order-slip) · [Projection and business rules](T010-customer-copy.md) · [Selvedge](../design/01-design-system.md#private-workspace-and-customer-copy--req-001-007-016)

Baseline is the working T010 on a3379f7, on fresh synthetic volumes. Chromium ran 15 selected journeys plus probes for same-day blouses, ₹0 work, ₹500 before pricing and a combined ten-item booking. WebKit ran Q04 and S02. Money history, refunds, credits, corrections and holds worked. Both paths to Priya’s order showed one household balance. A cancelled chooser and a retry were read-only. No issue with the existing server allowlist warranted a wider projection.

At 390 × 800, with one payment history expanded, the preview trigger started at document y=955. On opening, the message started at 317. After the introduction and similar-looking rows of work, charges and shares, the amount due was at 872 and Copy text at 970. Even at 1440 × 800 both were below the fold. At 320 with double text the amount was at 3103. The fallback selected the correct bytes but moved focus away from its explanation. Removing a stale message also removed the focused element. Two jobs with the same contact and dates lacked a common distinguishing reference between list and order.

From the chat side, the ₹650 and ₹350 internal shares look like two more charges adjacent to ₹1,000. A date wrapped after a separator can appear to belong to the next garment. The first screen of a pasted message should answer whose order, how much, and who owes whom. These are review findings on rendered synthetic data, not customer interviews.

## Alternatives and information order

~~~text
Inline       Order → payments → [message] → private work
Focused      Order → [contact / amount / dated pieces] → app or copy
Device       App chooser → chosen conversation → check recipient
~~~

Inline saves a return step but puts private details within the selection area and pushes a ten-item message into an already long ledger. A modal sheet would need another scroll surface and constrained keyboard focus. Use a focused page with one document scroll. A chooser alone gives no reliable review and may be absent. Offer it after the exact preview, with text copy and manual selection independent of it. No image path exists. A raster copy would add crop, scaling, file retention and capability checks and lose selectable text. The accepted text route covers these jobs.

| Before | After | Why |
| --- | --- | --- |
| Trigger follows refunds, credit and history | Outline preview at the whole-order balance, distinct from Record payment. Match the private reference from the list. | Find the booking without implying a money change. Keep draft and unresolved-save gates. |
| Recipients reconcile distant item numbers with prices | Contact and booking, one balance, agreed and received amounts, then spaced numbered pieces with trial and delivery on separate lines. Keep a combined price together with its covered items. | A pasted copy must work without alignment or colour. Omit internal shares and zero reductions. Preserve quantities, suppliers, calendar dates and paise. |
| Share and recovery below the entire message | One primary chooser or copy action, reachable at the bottom while reading where space allows. Return to normal flow on short screens or oversized controls. | Keep the chooser deliberate. The tailor picks the app and chat. Show only observed outcomes. |
| Stale content vanishes, focus can be lost | Clear the message and actions together, focus a recovery prompt, require a fresh read. Restore selection, trigger and reading position on return. | Honour a changed promise or new payment without swapping text during review. |

Use Source Sans 3, tabular figures, 1rem message text, larger direction and medium-weight item headings. Preserve Selvedge paper #ffffff, canvas #f5f7fa, ink #172438, muted #526176, action #3347a3 and ring #173ecb via semantic tokens. Use rules and whitespace, 48 px minimum targets and no entrance animation. One live status should work without motion or colour.

The authenticated POST compares order, contact and wearer revisions inside the scoped read. Only status and the formatted string cross the copy boundary. Apply emphasis to literal substrings, never rebuild figures in React. Test against the actual clipboard, selection, device argument and database rows. Keep the private reference, instructions, free-form notes, links and photo data outside the message. Visibility, offline and observed changes must clear it even during a slow response. No outbound send, QR, receipt or progress change.

## What changed

Use the private booking date and short reference to match an Orders result, contact history or wearer history to its whole-order detail. Sharing always starts there. A draft explains when a copy becomes available. No preview action can bypass an unconfirmed payment. A known failed balance refresh disables the preview and explains how to recover.

**Preview customer copy** opens the focused screen. An outlined action distinguishes this read from **Record payment**. A single paper surface contains the [exact text](T010-customer-copy.md#decisions-and-calculation). The colour and weight on the balance are only emphasis. Blank lines, numbering and explicit labels carry the grouping in chat. There is no empty slot or repeated warning for an unscheduled trial. Each shared charge lists the items together. Internal shares remain available to the tailor.

**Share via…** invokes the system chooser with just text. **Copy text** becomes primary when the chooser does not accept the message. **Select text** works with neither API. A denied write selects the message and explains the remaining manual step. Select all in the focused region stays within it. A manual copy from that region writes plain text to avoid browser-generated HTML or a private source URL. Other apps and the device still control their own clipboard history and rendering.

On normal connected entry a history step carries a fragment, never the preview. Browser Back, Escape or **Back to order** returns to the saved garment. Reload or Forward cannot reissue a message. The session check must finish before the first preparation read. Otherwise, interrupting that read can take down the surrounding workspace. This race was caught in S02 and fixed. The fresh preparation path clears the prior snapshot, reloads the saved order and returns focus to the heading. No action is available while preparing. A change or error removes both text and actions and focuses the explanation above **Prepare again**.

## Measured results

Chromium, synthetic festival order, page at the top, chooser capability supplied. Values are rounded CSS px. Message is the top edge of the selectable area. Due is the top of a text range over the rupee sign. Copy is the upper edge of the actual button at that viewport. Each pair shows baseline → revised.

| CSS viewport | Message | Due | Copy | Document height |
| --- | ---: | ---: | ---: | ---: |
| 320 × 800 | 339 → 246 | 971 → 310 | 1125 → 742 | 1470 → 1003 |
| 390 × 800 | 317 → 226 | 872 → 292 | 970 → 742 | 1237 → 963 |
| 768 × 800 | 323 → 226 | 878 → 298 | 976 → 742 | 1224 → 950 |
| 1440 × 800 | 311 → 230 | 866 → 308 | 964 → 742 | 1221 → 968 |
| 390 × 420 | 302 → 211 | 857 → 277 | 955 → 842 | 1206 → 932 |
| 320 × 800, double text | 969 → 696 | 3103 → 918 | 3457 → 2963 | 4372 → 3239 |

At 390 × 800 the order trigger moved from y=955 to 388 with the same payment history expanded. All message lines through the ₹1,000 charge fit above the controls. A 320 px phone still scrolls. The footer stays in the document flow on short screens or when enlarged text leaves too little width. None of these layouts required horizontal scrolling. Copy was 48 px high at normal size, 96 px at double text. S01 checks both target dimensions. The real clipboard text was also rendered at a 244 px chat measure with ordinary 16 px sans-serif. UPI wrapped below the payment on that narrow measure. Garments, separate trial and delivery lines and the one shared charge remained grouped.

A temporary extension in an isolated Chromium profile set tab zoom to 400%. Measured 320 × 218 CSS px with a 320 px document and pixel ratio 4. With forced colours and reduced motion, Tab reached the visible action with a solid 2 px outline. Escape returned focus. Token contrast ratios were 15.60:1 for ink on paper, 8.17:1 for the balance and primary button text, 5.88:1 for hints on the canvas and 7.56:1 for the focus colour on the canvas. The Impeccable detector flagged only the existing 3 px rule in the separate quote editor. No change to that editor.

## Journey checks

| Journey | Synthetic evidence |
| --- | --- |
| 1. Find Meena’s order | Q04 reconciled the lost ₹500 UPI reply once. Searching for pant selected item 3, Priya’s history selected item 2. Both previews included Meena’s two blouses and Priya’s set, one ₹1,700 balance and one ₹1,000 charge. |
| 2. Similar orders | S05 used two blouses for Priya on the same booking day. The private reference led back to the 7 Jan job without the 3 Jan promise or free price. The baseline Back probe left the detail. The new tests cover browser Back, keyboard entry, Tab, Escape and the original scroll offset. |
| 3. Single and long work | F10 exercised separate trial and delivery, ten rows and an excluded estimate. A separate ten-item variant before and after combined a three-part set, a quantity split, ₹33 of agreed lace, a pending ₹125 estimate and ₹500 received. ₹1,358 due on agreed work only. |
| 4. Pricing states | S05 distinguishes no charge from ₹500 before any agreement. F10 covers partial pricing. S06 showed ₹675 settled, then a hold and an archived contact. Neither hold reason nor archive state left the studio. Draft preparation remains blocked. |
| 5. Money | M01 showed ₹25 owed back, then the actual ₹25 refund and corrected history. M10 replaced an offset ₹500 with ₹450. S01 kept ₹100.01 and a ₹0.77 reduction. S02 covered ₹1,23,456.78 and M09 the maximum ₹92,23,37,20,36,85,47,758.07. |
| 6. Privacy | B06 used a real synthetic private photo. S01 inspected the response and both outgoing paths. The formatter tests include body and sample markers, metadata, links, Unicode names, rejected controls and safe catalogue matches. A first name or recognised term may still be sensitive. Check the recipient. |
| 7. Handoff | Q04 compared both captured chooser objects, a real Chromium clipboard write, manual selection and the keyboard clipboard. The manual clipboard exposed only text/plain. No send was made. S01 and S04 covered denied or missing APIs, cancellation, repeat taps and device failure. S02 interrupted the read. |
| 8. Concurrent changes | S01, S03 and S06 cleared previews for a new payment, date, quote, name and additional work. S04 revoked the session. M04 and M11 checked unresolved writes and failed refreshes. |
| 9. Reissue | Q04 confirmed extra embroidery and reopened ₹125 due. S06 added ₹75 of piping in another tab. Recovery required a new review, and the captured old message stayed unchanged. Corrections and refunds were checked through fresh reads. |

## Verification and limits

Use the [disposable stack instructions](T010-verification.md#commands-and-results) and the tests in [orders.spec.ts](../../apps/web/tests/orders.spec.ts), [slip.ts](../../apps/web/tests/slip.ts), [scope.test.ts](../../apps/web/tests/scope.test.ts) and [reopen-restore.mjs](../../apps/web/tests/reopen-restore.mjs). The size, mixed-order, clipboard rendering and zoom probes used temporary Playwright fixtures outside the repository.

- Typecheck, lint, 52 unit tests, 15 PostgreSQL integration cases, production build with prerender, live and ready checks passed. Schema 10, no migration, new permission, storage format or dependency. Integration exercised isolated migrations. The upgrade and paired encrypted restore rehearsal passed with the existing private photo checks. The source and recovered message had identical SHA-256 digests. Only the temporary rehearsal directory held the comparison digest.
- The clean Chromium run passed all 86 cases then present with `pnpm test:browser`. After adding S06 and the short-screen selection fix, `pnpm test:browser -g 'Q04|S0[123456]|B06: private'` passed eight cases, giving 87 distinct Chromium cases across runs. The final WebKit run passed nine cases with the temporary loopback TLS configuration, one worker and service workers blocked. It covered B04, F10, Q04, M01, M11, S02 and S04–06. Live and ready returned 200. Disposable volumes were removed.
- An independent read-only transaction on the first stack compared confirmed terminal allocations and signed cash and credit entries to the balance view. All 100 orders matched. All 106 payments had distinct commands and matching receipts. The clean rerun stack also matched for 64 orders and 52 payments. There were no slip receipts. Browser checks compared whole-row digests including photos, prices, order events, receipts and payments across chooser cancellation, retry, manual copy, device failure and reissue. The direct operation rejected wrong owners, missing access, stale revisions and drafts.
- Additional probes disabled BroadcastChannel and observed the ten-second server check clear a stale copy. The refreshed balance was ₹175 after a ₹500 payment. Another checked permitted Lehenga, Round neck and Customer supplies fabric against a real clipboard while excluding an instruction containing a measurement and link.
- Select text initially left the selection above the screen at 320 × 218. The focused region now scrolls just enough to reveal its last 64 px. Forced-colour checks at that size, 390 × 420, 320 × 800 and double text retained the exact selection. S04 includes a viewport assertion.
- Early browser checks exposed a test that selected every matching pant and a WebKit keystroke that raced save feedback. Search now matches the private booking reference as well as the work. Money assertions wait for an enabled control. Keyboard opening, Tab order, Escape and scroll restoration remain independently exercised in S05.

These checks used local synthetic data. The platform share function was simulated. No message went to a recipient. A request resolving cannot confirm delivery. An unseen commit may precede the next check. Device clipboard history and a message already passed to another app cannot be recalled. Firefox could not find its temporary profile even with another profile location and installed revisions. Physical Android and iPhone, installed WhatsApp and actual recipient selection, chooser cancellation and backgrounding, screen readers, OS history and device clipboard behaviour remain open. No file, image, QR, invoice, link, payment processing, delivery or cancellation was introduced. T011 remains outside this change.

## Manual selection across the paper boundary

The initial heading receives focus on entry. Select All there can include the private booking reference, and a drag may start in that reference. Both gestures bypassed the handler inside the message. For a selection intersecting the message, copy only the selected part of the message as plain text. Preserve a deliberate partial selection. The surrounding controls, reference and rich HTML must stay out. [Independent clipboard results](T010-verification.md#independent-review) cover keyboard and drag selection.
