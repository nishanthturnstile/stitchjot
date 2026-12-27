# T015 · Cut review and recovery

Prompt 2 started at `1402d526640fb7056c69927ca2ad57ff1765100b`, with Prompt 1’s changes in the working tree and an empty index. The four local prompt files were preserved. The [implementation handoff](T015-verification.md) describes REQ-012, the data model and the first-pass verification.

## Phone walkthrough

The first walkthrough used the live synthetic Meena and Priya family order at 390 × 720 CSS px. Priya’s straight pant was held for lining and had a confirmed hip reading past its remeasurement date. The original review showed those three reasons together. The markings form began below the list, and each outside action required closing the review and locating the relevant part of the order sheet. The baseline Chromium run passed both original T015 journeys, including the BODY cut, SAMPLE cut and linked re-cut.

## Refinements

- The [cut review](../../apps/web/src/features/cuts/Cuts.tsx) puts the wearer, item and garment immediately under the title. It groups the shared [validation messages](../../apps/web/src/features/cuts/model.ts) by action. A tailored shortcut returns focus to booking, quantity, Resume work, price, preparation or Customer property for the selected piece. The tailor performs the underlying action in its existing control. The [feature layout](../../apps/web/src/features/cuts/cuts.css) stacks the checklist and form at phone widths and places them side by side when the viewport fits both.
- Confirmation names the hand-drafted method, actual date, BODY or SAMPLE basis, actual cloth and verified markings. Cancel and Escape return to the review action. The saved result remains readable if a live refresh fails. The [history](../../apps/web/src/features/cuts/History.tsx) identifies the original, current and linked predecessor and lets the tailor open the exact predecessor. Switching to history preserves an in-progress review for the same evidence.
- A pending entry now opens on its own receipt screen, restores the affected piece on reload and removes the actual-cut button from the accessible view while checking. A check with no receipt or original inputs can lead to the existing review flag. No payload is persisted in browser storage. Successful reconciliation focuses the acknowledged cut.
- The short-viewport audit exposed competing page and dialog scroll attempts on keyboard resize. The [shared measurement dialog](../../apps/web/src/features/measurements/Measurements.tsx) now scrolls the focused field inside the modal and the [shell keyboard helper](../../apps/web/src/ui/viewport.ts) leaves that native dialog to manage its own scroll. Browser Back restores launcher focus after the workspace session mask clears. Adjacent BODY, SAMPLE and preparation dialogs were included in the regression run.

## Observed states

| State | Observation |
| --- | --- |
| Held, required lining, stale reading | Each reason survived independently. The hold shortcut focused Resume work for Priya. On return the lining remained listed and its shortcut focused Customer property. The preparation shortcut focused Prepare measurements before the hip retake. |
| Draft, unsplit quantity, no-cut service | Confirm was disabled. Review of Meena’s other piece did not expose Priya’s cut history. |
| Loading, unavailable, denied | Opening had a status cue. Chromium request interruption exposed Try again and reopened the draft. Removing authorisation returned an access-denied state. Integration covered wrong item, wearer and workspace. |
| Confirmation, saved, history | Keyboard order reached Cancel confirmation before the actual-cut action. Escape restored the review action. A later 965 mm hip correction left the 960 mm cut readable. Returning a checked sample left the 36½″ target readable in history and blocked its later use. |
| Saving, offline, lost reply, stale basis | Pending recovery exposed a receipt check and no actual-cut action. Chromium simulated offline confirmation, a dropped request before commit, byte-identical retry, a commit with a lost reply, and reload to the precise cut. A later material return that committed before confirmation left only the two previous cuts and requested reconciliation. |

## Verification

- `pnpm typecheck`, `pnpm lint`, `pnpm test` and `git diff --check` passed. Vitest ran 87 unit tests. `DOCKER_CONTEXT=colima-stitchjot pnpm test:integration` ran 15 tests on a fresh isolated schema. `docker compose up --build -d --no-deps app` ran the production build and the ready endpoint returned `ready`.
- `pnpm test:browser orders.spec.ts -g 'T015' --repeat-each 2` passed all six Chromium cases. `pnpm test:browser --config <isolated-HTTPS-config> --browser webkit orders.spec.ts -g 'T015'` passed all three WebKit cases. Chromium ran the network failure harness and the visual-viewport keyboard simulation. WebKit verified normal acknowledgement, Back and Escape focus, real denial, and a return in another tab.
- Reflow was checked at 320, 390, 768 and 1440 CSS px, including a 310 px high screen and a simulated 245 px visual viewport with a field focused. The draft case used a long wearer name, 200% root text, forced colours and reduced motion. The standalone Close button measured at least 48 × 48 CSS px. The shared 8 px gap was measured in the review header. A throwaway Chromium profile set actual browser zoom to 400% through the browser zoom API. A 1440 CSS px viewport became 360 CSS px, with a single-column 342 px dialog, 342 px scroll width and an 8 px action gap. Browser zoom and synthetic visual-viewport resize are separate observations.
- `pnpm test:browser orders.spec.ts clients.spec.ts viewport.spec.ts -g 'T015|T014|T013|T012|T011|C02–08|Q04,|M12:|S01:|B06:|F10:|B04:|viewport'` passed 33 Chromium cases. This covered the adjacent family order, pricing, payment, customer copy, property, BODY, SAMPLE, preparation and shell viewport workflows.
- `DOCKER_CONTEXT=colima-stitchjot bash ops/rehearse.sh` passed on disposable services, including the populated upgrade, archive checks, isolated restore and browser reopening of the original cut and linked re-cut. The restored database preserved the original source links and command receipts.

## Carry forward to independent review

- The pre-existing discrepancy flag stops later cut entries on that piece. The product needs a decision about how a tailor resolves a physically disputed entry against the original workshop evidence. Prompt 2 only improves how that state is reached and read.
- The cut review follows Prompt 1’s current BODY or compatible checked SAMPLE rules and the same server-side checks. Existing unsupported constructions can still be booked. A returned sample is historical evidence, and its missing BODY checks stay missing. T016 and generated-cut qualification belong to their mapped tasks.
- Actual iPhone and Android use, on-device keyboards, screen-reader navigation and a supervised workshop walkthrough remain pending. Browser resizing, forced colours and zoom did not provide physical qualification.

The [independent review fixes](T015-verification.md#independent-review-fixes) add per-piece supply readiness, a reconciliation for confirmed no-cut entries, named preparation blockers and clearer design and drafting evidence.
