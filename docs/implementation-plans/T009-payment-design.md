# T009 · Talking through a payment

[REQ-006](../core/02-requirements.md#req-006--record-money-received-credited-or-returned) · [Business decisions](T009-take-an-advance.md) · [Original evidence](T009-verification.md)

## Strategy before implementation

The first answer Meena needs is the amount still due on her family order. First identify her by contact, work, date and order. Keep the agreed price separate from what she has handed over. After the tailor checks her own UPI app, let her enter 500 once, select UPI, review ₹1,700 due and explicitly acknowledge receipt. Only a server response makes that balance real. No automatic collection, notification or garment change.

On a synthetic ₹675 blouse in Chromium with 844 px height, the balance began at y=764 on a 320 px screen and y=704 at 390. At 320 the review confirmation started at 820 and continued off screen. The amount began at 440 and 394 respectively. Method took opening a menu then choosing an option. Each family row added more text before entry. A full correction was prefilled without explaining the residual amount. Two independent assessments covered source design and Impeccable detection on orders/payment (no static findings or ignores). Browser inspection revealed the reach problems.

| Before or alternative | After or decision | Trade-off |
| --- | --- | --- |
| Inline form inside order | Keep only the answer and launch actions inline | Easy to find near the thumb. An expanded editor would compete with quote controls and move focus through garment history. |
| Dedicated screen with repeated context | Keep a focused screen, fold long lists, expose methods and offer the exact balance when fully known | One transition buys a clear tab order. Shortcuts avoid retyping. Keep actions in flow above the keyboard by scrolling. |
| Direct undo or wizard | Start from the dated original, choose an amount, show what remains and review in place | One more deliberate choice for full undo avoids confusing the replacement with the amount to remove. No nested dialogs. |
| Refund and credit as unexplained peers | Explain actual returns, reductions and typing fixes at the choice | Spend a line to prevent a fictitious cash movement. |

## Interaction contract

Orders and wearer histories show one order result per booking. Keep item shares and quote history in their existing context. Held and free jobs remain identifiable. An estimate cannot establish a final zero. Do not suggest returning an excess on incomplete prices. Distinguish a settled account from sewing progress. Keep entries individually numbered even for identical amounts. Preserve the command and input while checking an uncertain result. Recheck the current balance on conflict. Return to the originating control on cancel. Never move keyboard focus onto confirmation automatically.

## Rendered comparison

Same synthetic ₹675 blouse, ₹500 UPI preview, Chromium, 844 CSS px high. Numbers are element top edges relative to the viewport, measured after price confirmation, then entry and review. They describe one example, not a guarantee for every name or browser.

| Element and width | Before | After |
| --- | ---: | ---: |
| Saved balance at 320 | 764 | 667 |
| Saved balance at 390 | 704 | 607 |
| Saved balance at 768 | 627 | 573 |
| Saved balance at 1440 | 566 | 511 |
| Amount input at 320 / 390 | 440 / 394 | 385 / 362 |
| Review balance at 320 / 390 | 637 / 591 | 425 / 403 |
| Confirmation at 320 / 390 | 820 / 718 | 640 / 618 |
| Method selection | Open and choose | One press |
| Final payment amount | Type again | Use balance, when confirmed and positive |
| Correction | Full amount prefilled | Blank, explicit Undo all, remaining amount in preview |

The shortcut wraps under the input on a narrow phone. Entry can still require scrolling, especially with the keyboard open. Normal flow keeps every field reachable. The review heading receives focus and confirmation stays disabled for the first 400 ms to absorb a fast second tap. The submit lock and command receipt remain authoritative.

## Review by journey

- **1–2**. Existing bookings have no assumed payment history. The unpriced and estimate paths show a pending total and permit advances. A confirmed ₹600 shows what is due. Existing draft actions still require booking first. Historical compatibility uses the populated upgrade rehearsal plus an equivalent unpriced booking in the browser.
- **3–5 and 14**. ₹200 cash leaves a deliberate ₹475 shortcut. Choosing UPI alone saves nothing. After receipt the hold and promised date remain visible. Payment completion has its own wording. Meena's festival order retains a single ₹500 receipt after a lost response. The two profiles show their own charges and the same ₹1,700 household balance.
- **6–8**. History numbers survive corrections. Cancel reopens the source and returns focus. A linked correction jumps back to the original. Partial undo shows the residual on the entry separately from the order balance. Real returns and reductions explain whether money moved. Check ₹25 owed back, ₹75 due after credit and ₹175 after correcting it in M01.
- **9–10**. The split path checks ₹500 due twice then ₹625. Ten pieces with a shared set, a pending addition and ₹1,225 agreed show ₹725 due on agreed work after ₹500. The compact disclosure preserves access to every wearer, set and quantity. Existing quote history stays with the selected garment.
- **11–13**. Check paise, grouped values through the maximum, a short viewport, long names and mixed dates. Six equal receipts across two days remain individually identifiable in ten entries with refunds, credit and corrections. A second tab cannot offset an exhausted receipt. The first unconfirmed attempt must be resolved before an alternative can be saved.

Loading, empty search, no matches, lost access and outage recovery retain the existing Orders and session controls. Review, conflict and Escape preserve in-memory input until explicitly discarded. Reopening after an interruption checks the opaque reference. A refresh cannot recover unsubmitted typing. No financial data was added to browser storage.

The [independent review](T009-verification.md#independent-review) tested a skewed clock, a failed balance refresh, and signing in again after a lost acknowledgement. The entry now starts with the server’s shop date. A known change in another tab disables confirmation and offers the latest order for comparison. When a committed payment is acknowledged but its balance cannot be loaded, its confirmation stays visible and money actions require a successful refresh. Signing in again to the same workspace in the original tab offers the saved-command check before reopening the ledger.

## Verification and limits

Used a separate synthetic Compose project, local Chromium and a disposable WebKit project over loopback HTTPS. No existing installation was upgraded. No change to the schema, authorisation, allocation calculations, posting protocol or archive format in this design pass.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm -C apps/web exec drizzle-kit check
pnpm test:integration
bash ops/rehearse.sh
docker compose up --build -d
docker compose run --rm owner
pnpm test:browser
pnpm -C apps/web exec playwright test orders.spec.ts -g 'M0[1-9]|M10:|F10:|Q04' --output=/tmp/sjd-last
git diff --check
```

The type, lint, build, prerender and journal checks passed. All 46 unit and 13 PostgreSQL tests passed. The paired encrypted rehearsal exercised populated upgrade, integrity failures, restricted recovery, conflicting restores, reopening history with corrections and both private photos. The restore test now selects the visible UPI button. Run the rehearsal from the repository root. An initial run from the app directory failed to locate the operations scripts.

The complete Chromium run passed 72 existing cases. The final 12-case Chromium run passed M01–M10, F10 and Q04, including six new cases, for 78 distinct Chromium tests. M10 confirms that undoing the entire ₹500 before recording ₹450 leaves ₹150 due on the ₹600 agreement. WebKit passed nine selected cases with a temporary local certificate, certificate errors ignored and service workers blocked, using the [previous verification setup](T009-verification.md) and filter `M0[123567]|Q04|Q06|Q17`. M05 originally matched a hidden directory date before the visible garment date. Scoped that assertion to the job sheet and repeated the test.

Temporary measurement probes exercised the real app. At 400% Chromium tab zoom a 1280 px viewport yielded 320 CSS px and device pixel ratio 4. Document width remained 320 in entry, review and reopened history. Every measured form control was 48 CSS px tall. The short-screen test reduced the visual viewport to 195 px on a 320 × 400 layout and verified the focused amount stayed visible. The 200% type checks, forced colours, reduced motion, tab focus, pressed state, Enter, Escape, error links, announcements and focus return use browser behaviour and accessibility semantics. Computed colours against white gave contrast of 15.6 to 1 for text, 6.31 to 1 for hints and 8.17 to 1 for indigo. The UPI check and action labels also convey meaning without colour.

Still pending are physical Android and iPhone keyboards, an incoming call and OS eviction, TalkBack and VoiceOver speech, outdoor legibility and observation with a practising tailor. Browser testing cannot establish those results. The brief supplied the product choices for this review.
