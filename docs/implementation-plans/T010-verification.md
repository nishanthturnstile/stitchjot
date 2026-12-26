# T010 · Software verification

[REQ-007](../core/02-requirements.md#req-007--give-the-customer-a-private-order-slip) · [Plan and decisions](T010-customer-copy.md) · [Design](../design/01-design-system.md#private-workspace-and-customer-copy--req-001-007-016)

See the [design review and latest test results](T010-copy-design.md) for the follow-up pass. The command counts below describe the initial implementation.

## Delivered

The [saved order](../../apps/web/src/features/orders/Detail.tsx) opens a [focused preview](../../apps/web/src/features/orders/slip/CustomerCopy.tsx) with the existing task navigation and pending-save gates. The [request](../../apps/web/src/features/orders/slip/request.ts) identifies the order and expected revisions. The [scoped reader](../../apps/web/src/features/orders/store.server.ts) checks those against a single statement covering the booking, contact, wearers, agreements, current allocations, payments and order_money. The [formatter](../../apps/web/src/features/orders/slip/copy.ts) validates the allowlist before producing text. Only status and text leave the successful slip operation. It returns before command processing. The ordinary private order details remain separate.

A first name comes only from a name made of letters, marks and single spaces. Other names use role labels. Check numbered names against the numbered jobs before choosing a recipient. Only exact recognised custom work, design, extra description or cloth values are translated into customer wording. Unrecognised text stays private. Confirmed supply responsibilities come from the price lines. Item counts can be shown with their rate. Measured quantities and arbitrary units stay out.

A preview uses one snapshot until discarded. A workspace change notification clears it conservatively, even if unrelated. Visible previews also check the expected revisions through the authorised read ten seconds after each successful response. As with any snapshot, an unseen commit or revocation can precede detection. No network wait precedes the device gesture. Hiding the document clears the prepared copy, including when switching apps. Back to order, Escape and route changes release it. Already transferred text remains under the device or recipient’s control.

## Acceptance evidence

| Case | Observed on disposable data |
| --- | --- |
| A | Q04 recovered one interrupted ₹500 UPI deposit. Two blouses at ₹600, a single ₹1,000 kurti and pant set with internal ₹650 and ₹350 shares yielded ₹2,200 agreed, ₹0 credits and ₹1,700 due. The kurti trial was 2 Jan and its delivery 4 Jan, the pant 5 Jan. Chromium clipboard UTF-8 bytes and both captured share argument objects matched the preview. |
| B | The database and S01 agreed on 11278 − 10001 − 77 = 1200 paise. The copy kept ₹112.78, ₹100.01 and ₹0.77 and showed ₹12 due. S02 displayed ₹1,23,456.78. |
| C | Direct draft preparation was blocked. Unpriced work with ₹700 received showed an unknown total. F10 excluded the additional ₹125 estimate and showed ₹725 due on agreed work only. Confirmed zero, held and archived work remained readable. Paying the last ₹12 changed the balance to ₹0 without claiming delivery. |
| D | A fully offset ₹500 disappeared and the replacement ₹450 remained. ₹700 against ₹675 showed ₹25 owed back. Only an actual return showed a dated ₹25 refund. A partial refund correction kept the original date and method. The post-exclusion scenario had ₹1,600 active, ₹1,500 net cash, ₹100 credit and ₹0 due. |
| E | Ten pieces with a split, set, multiple lines and extra work retained ₹2,125 agreed and ₹1,473.74 due on agreed work only. An initial test exposed revision-order shares after the second split. The original display sorted shares by item number. The revised message identifies the three pieces covered and leaves the individual amounts in the private ledger. S01 and S03 cleared old text on payment, agreement, date and name changes. The captured earlier copy retained its old balance. |
| F | Strict schema, exact string and marker tests covered free text, notes, reasons, sample and body markers, photos, IDs, links, control characters and names. B06 used a real synthetic private reference. S01 inspected the API response, chooser data, attempted clipboard value, session response, local and session storage and Cache Storage. Only the public offline page was allowed in worker caches. Signed-out and wrong-owner requests returned denied and missing. A search of app logs found no tested customer markers. |
| G | Q04 captured cancellation, rapid clicks, chooser completion, copy, refresh, Escape and focus return. S01–04 covered absent and rejected APIs, manual selection, offline preparation, retry, simulated persisted page transitions, Back, reload, switching orders, sign-out and remote session revocation. M04 and M11 covered receipt reconciliation and failed balance refresh. No money action is needed to prepare a fresh copy. |

[Browser assertions](../../apps/web/tests/slip.ts) compared row counts and sorted whole-row digests for work_order, order_item, item_event, price_quote, price_line, price_allocation, payment, receipt and attachment before and after festival handoffs and failures. No changes. An independent PostgreSQL comparison across 66 orders at inspection summed confirmed allocations without children and signed payments by cash and credit, then compared with order_money. Zero differences. All 57 payments matched distinct commands and their order receipts. Zero slip receipts.

## Commands and results

From the repository root with Node 26.15.0, pnpm 12.23.0 and Bun 1.5.0 on PATH. Docker used the colima-stitchjot context. The existing sjfoundation database was inspected only for its journal and still needs the [T009 upgrade](../../README.md#local-upgrade-through-t009) before using this build. Both browser projects had new volumes. The Chromium journal had eleven entries through 1798264016273 and the [expected 0010 hash](T010-customer-copy.md#evidence-and-scope). No schema or archive change.

```sh
export DOCKER_CONTEXT=colima-stitchjot
export COMPOSE_PROJECT_NAME=sjfoundation-t005-t010-7af928
export APP_PORT=3572 APP_ORIGIN=http://localhost:3572 SJ_DISPOSABLE=1
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm build
docker compose up --build -d
docker compose run --rm owner
curl -fsS "$APP_ORIGIN/health/live"
curl -fsS "$APP_ORIGIN/health/ready"
pnpm test:browser
pnpm test:browser -g 'S0[1234]' --output="$d/retest"
git diff --check
```

Use fresh project names and a temporary directory d for a repeat. Provision the owner only on a fresh stack. Eight implicit-any errors also reproduced in an archive of a3379f7. Moved stale ignored pnpm links targeting a deleted workspace aside and regenerated them with `pnpm install --offline --frozen-lockfile`. No tracked dependency change. Pointed PATH at the installed Bun 1.5.0 after the unconfigured shim prevented local prerendering.

- Typecheck, lint, 52 [unit tests](../../apps/web/src/features/orders/slip/copy.test.ts), 15 [PostgreSQL cases](../../apps/web/tests/scope.test.ts), production build with prerender, live and ready passed.
- The full Chromium run passed 83 cases including existing Clients, Orders, money, storage interruptions, recovery and viewport flows. The final four-case run passed S01–04, including two added after the full run began, for 85 distinct Chromium cases. Corrected test selectors for collapsed charge details and client rows. Checked responsive behaviour at 320, 390, 768 and 1440 CSS px, doubled text, long names, 48 px controls and keyboard return. Inspected the rendered synthetic festival sheet at 390 and 1440.
- WebKit passed five cases with `pnpm -C apps/web exec playwright test --config "$d/wk.cjs" -g 'Q04|F10|S02|M11|B04'`. The temporary configuration used one WebKit worker, a loopback TLS proxy on https://localhost:3574 to a second Compose project on port 3573, certificate errors ignored and service workers blocked. The proxy and temporary configuration are outside the repository.
- The first additional Chromium HTTPS run using Playwright request interception failed the expected payment recovery assertion before reaching preview. Repeated with the proxy dropping the actual payment response after a successful commit. One dropped reply still produced a successful acknowledgement on retry. Dropping all four successful responses for the same deposit forced reconciliation. The temporary Q04 variant ran with `pnpm -C apps/web exec playwright test --config "$d/visual.cjs" -g Q04` and passed on HTTPS, including one deposit, ₹1,700 due, cancellation, repeat, clipboard and unchanged record digests. A raw check on the TLS stack found three festival advances across three distinct orders and three commands.
- Compose configuration, Git whitespace checks, 162 local documentation links and the T009–T011 mappings passed. Disposable browser stacks were removed after verification.

Browser tests simulated the native chooser and explicitly exercised the real headless Chromium clipboard. They did not send a message. Physical Android, iPhone, installed WhatsApp, actual chooser dismissal and app switching, screen readers and OS-managed history restoration need device checks. No image, file, download, QR or public link was created. No production deployment, backup change, delivery, cancellation or workshop qualification. T011 / REQ-008 is next.

## Independent review

### Findings and regression coverage

- **High · Manual copy included private context.** In Chromium, open the preview and use Select All and Copy from its heading, or drag from the private reference into the message. A handler on the message missed copy events originating outside it. The clipboard contained the private reference and both HTML and plain text. Only selected message text belongs on the clipboard. [CustomerCopy](../../apps/web/src/features/orders/slip/CustomerCopy.tsx) now handles document copy events while a message is visible, clips intersecting selections to the paper and writes only plain text. The [festival test](../../apps/web/tests/slip.ts) checks a page selection, a cross-boundary selection ending at the balance, and selection inside the region. A separate Chromium check repeated the original steps and a drag below the message. All four paths returned the expected plain text alone.
- **Medium · Circular test expectations.** Changing the production formatter would previously have changed both sides of the scoped festival comparison. The browser also used preview text as the expected handoff value. [Database tests](../../apps/web/tests/scope.test.ts) now require literal text from a scoped read and check the two successful response keys. The browser fixture fixes the payment day and independently specifies the entire message, including three item rows for four pieces and separate dates. It checks the result envelope, rendered text, both intercepted share arguments, clipboard bytes and manual selection. The first envelope assertion assumed one layer of newline escaping. Inspection showed escaped newlines inside the serialised string value. The corrected test checks those values directly and passed.

### Results on fresh disposable projects

The database cases traced signed payments, original entries and command receipts, checked allocation parents against leaf amounts and quantities, and rejected stale, missing and unauthorised reads. The festival copy showed ₹1,700 due. A separate ₹2,200 job with two intentional ₹500 receipts retained both after retry and showed ₹1,200 due. The linked correction case showed ₹1,750 due. The ₹675 job moved from ₹25 owed back through zero and back to ₹25 owed after correcting the return. ₹500 net received and ₹100 credit left ₹75 due. Correcting ₹40 of that credit left ₹115 due. A pending addition kept the split order at ₹500 due on agreed work. Confirmation rejected the earlier request and raised the fresh balance to ₹625.

An independent SQL comparison during the browser run summed confirmed allocations without children and signed payments by cash and credit. All 22 orders then present agreed with the saved money view. Eighteen payments had eighteen distinct commands and matching receipts. No slip receipts or tested customer markers in app logs were found. The journal had eleven entries through 0010. No schema or archive layout change.

Typecheck, lint, 52 unit cases, 15 integration cases, production Compose build and 12 targeted Chromium cases passed. The browser selection covered both B06 cases, F10, Q04, M04, M11 and S01–06. Q04 also passed with the final literal envelope assertion. The paired encrypted rehearsal passed populated upgrade, refusal, restore, private WebP and copy digest checks. A separate forced-colours and reduced-motion probe measured 48 px minimum button height and no horizontal overflow at 320 × 218, 390 × 800, 768 × 800 and 1440 × 800. These are software observations. Prior WebKit and physical-device limits still apply.
