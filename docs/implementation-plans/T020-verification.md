# T020 · Private order book launch and festival journey

Prompt 1 baseline `4df906997bdae2ab36aad92ba282961968a6d62e`. See the [T020 roadmap](../core/04-implementation-roadmap.md#4-delivery-and-repeat-work), [REQ-001–016 mapping](../core/04-implementation-roadmap.md#requirement-mapping), and [T020 prompts](T020-prompts.md).

## Implementation

- The [service worker](../../apps/web/public/sw.js) recognises a saved route with a trailing slash and keeps the same public fallback cache. The existing manifest identity and launch path still open Overview for the signed-in owner, the saved step for unfinished onboarding, and sign-in when access is absent.
- The [workspace session layout](../../apps/web/src/features/access/session/Workspace.tsx) checks the privacy queue before revealing a previously displayed workspace on resume or history restoration. The [queue](../../apps/web/src/features/clients/privacy/api.ts) retains the last confirmed result if a foreground polling request fails. This preserves the open form during a database outage. A fresh entry or resume still requires a successful check before exposing private content. T019 retains its distinct actions for database redaction and photo cleanup.
- The [festival case](../../apps/web/tests/orders.spec.ts) uses one family order from the manifest’s launch URL. It records Meena’s waist, saves a checked sample and first cut, records the fitting, hands over one blouse, leaves the sample outstanding, and cancels the other blouse. The four payment and credit facts survive a lost acknowledgement and reload. The order and customer slip reconcile to ₹1,600 active charges minus ₹1,500 net cash minus ₹100 credit, leaving ₹0. Overview retains the booked value, net cash and unreturned sample. Repeat work tests keeping and ignoring the ½″ choice on a changed neckline and reopening both results. The original cut and waist reading stay in Meena’s history. Priya receives no fitting suggestion.

## Verification

- The Chromium baseline reproduced the failed offline saved link and the open Settings edit disappearing on the first unavailable privacy poll. Both passed after the changes. The [database outage case](../../apps/web/tests/outage.spec.ts) waits for the failed poll before checking that the edited units and explicit retry remain.
- Chromium passed 21 targeted cases across the main run and reruns. They include T016–T019, lost and uncommitted money writes, revoked sessions, navigation, viewport insets, and the new festival, launch and offline tests. WebKit passed all three T020 cases on the production build over a loopback TLS proxy with a test certificate. Six T019 privacy cases also passed in WebKit.
- The [launch and offline cases](../../apps/web/tests/pwa.spec.ts) check unfinished setup, a returning owner, sign-out in another tab, Back, and a different owner opening the saved link while access verification is delayed. They check private response cache headers, browser storage, the public Retry page and the offline cache contents. A separate Chromium check served an alternate build of the same worker. The new worker stayed waiting while an edit was open. The edit saved, reopened in a new window, and the new worker took control.
- In the shared browser, the signed-in launch opened Overview at 390 CSS px with no horizontal overflow. The saved Orders route returned to sign-in after logout.
- On the iPhone SE (3rd generation) simulator with iOS 27.2, Safari installed StitchJot with **Open as Web App**. Tapping the Home Screen icon opened standalone sign-in without Safari’s toolbar. This was a simulator check on loopback. The device runner reported “XCTest recorded a failure while executing type,” and the form still did not receive valid credentials after retry. Authenticated standalone use remains unverified.
- The Compose production build, `pnpm typecheck`, `pnpm lint`, `pnpm test` (93 cases) and `pnpm test:integration` (19 cases) passed. Fresh disposable schema 23 was used. There was no migration change. The paired restore and prior-schema evidence carries forward from [T019](T019-verification.md).

## Follow-up for Prompt 2

Verify the authenticated installed journey on a trusted HTTPS device and record device and assistive-technology results separately from browser checks. The inherited B14 navigation zoom and Settings forced-colours focus assertions both failed again at the same checkpoints. The cut and fit in the browser fixture are synthetic.

The [Prompt 2 browser review](T020-browser-review.md) records the subsequent installed Chromium journey, confirmed relaunch behavior, and the fix for stale records after a remote erasure.
