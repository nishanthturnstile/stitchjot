# T001–T010 browser review

26 December 2026 · [Roadmap and mapping](../core/04-implementation-roadmap.md#requirement-mapping) · [Shared rules](../core/02-requirements.md#4-shared-rules-and-edge-cases)

The review covered SYS-001, REQ-001 through REQ-007 and the recovery work delivered for REQ-016. T001 and T002 are included in T003. All records were synthetic. The checks used separate, disposable Compose projects with the production Bun build, PostgreSQL and SeaweedFS.

## Findings and retests

| Reproduction | Change and observed result |
| --- | --- |
| On Android, open Clients from Dashboard, start a client and use system Back. The directory was skipped. | [Clients](../../apps/web/src/features/clients/Clients.tsx) now closes the current task first. Back returned to the directory on both simulators. Declining discard kept the edited wearer name. Accepting it restored the saved profile. |
| Open a wearer picker or review step and go Back. A local step could be skipped, or focus could be lost during the session check. | [Orders](../../apps/web/src/features/orders/Orders.tsx) shares step handling between Back and Escape. [Focus restoration](../../apps/web/src/ui/viewport.ts) waits for visibility when needed. The booking, wearer, rate, quote and payment controls keep their own return behavior. The customer copy retains its separate history entry. Returning to the list no longer pulls focus away from an active search. |
| In iPhone Safari the delivery and trial controls overlapped and the booking field extended into the card margin. | The [date layout](../../apps/web/src/styles.css) stacks narrow fields and controls native sizing. Opened the iOS calendar, selected 30 December and verified the distinct delivery date on review and the saved job. |
| Android Chrome painted parts of the account and dashboard screens twice, obscuring controls. | Isolated the decorative SVG in its own rendering layer. Compared the same sign-in page before and after, then checked registration, sign-in and the dashboard in the rebuilt app. |
| A mobile preview test tried to select the hidden Clients navigation. | [S02](../../apps/web/tests/orders.spec.ts) now exits the preview with Back on phones, checks the private text has cleared and continues to Clients. Desktop still exercises navigation directly from the preview. |

## Direct device evidence

- **iPhone 18 Pro simulator, iOS 27.2, Safari.** Registered, completed setup, added Meena, saved a churidar draft and reopened it from Orders. The one-week shortcut gave 2 January 2027. Set a separate trial, booked with measurements missing, opened the customer copy and cancelled the iOS share sheet. The ledger still showed no payments. After sign-out, Back showed sign-in.
- **Android 17 emulator, Chrome.** Registered, completed setup, added Meena and a second wearer Priya, and booked a blouse for Priya. Back returned from review with the wearer and date intact. Back also retained ₹500 and UPI before confirmation. Recorded the advance before pricing, returned from quote review with ₹600 intact, then confirmed. The Android share sheet displayed the customer copy. Cancelling left ₹100 due in the order and list.
- **Desktop browser.** Started with an empty studio, checked required contact fields, saved a contact, retried order history after a service restart, booked a kurti, opened an unpriced customer copy and returned without a payment.

## Repeatable checks

Use the [project instructions](../../README.md) and a fresh project with a name starting with `sjfoundation-t005-` for the destructive fault cases. Run `pnpm test:browser` with the disposable flag, origin, port and project exported. [Client tests](../../apps/web/tests/clients.spec.ts) cover family identity, privacy, photos, interrupted saves and navigation. [Order tests](../../apps/web/tests/orders.spec.ts) cover drafts, holds, sets, prices, corrections, customer copies and responsive controls.

- All 89 Chromium cases passed, with no skips. The suite exercises desktop, tablet and phone layouts, enlarged text, keyboard focus, service-worker fallback, database interruption and media failure. The festival scenario checks two ₹600 blouses and one ₹1,000 set. Retrying the interrupted ₹500 advance leaves one receipt and ₹1,700 due.
- Mobile WebKit passed 17 selected cases using a temporary loopback HTTPS proxy, a 393 × 852 starting viewport, touch enabled, certificate errors ignored and service workers blocked. The selection covered C02, B04, B09, B10, F03, F10, Q04, Q13, Q14, M05, M06, M11, S02, S05, S06 and both new Back tests.
- Typecheck, repository lint, Biome formatting check, 52 unit tests, 15 database integration tests and the production build passed. The encrypted backup rehearsal passed upgrade, assistance, restore and private photo checks.

No message was sent and no payment was transferred. The simulators exercised OS choosers. WhatsApp delivery, physical device performance on a mobile network, screen-reader use and observation of a working tailor remain unverified. No qualification for physical work is implied. T011 / REQ-008 remains the next implementation step.
