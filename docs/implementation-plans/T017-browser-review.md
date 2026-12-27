# T017 · Browser workflow review

[REQ-014](../core/02-requirements.md#req-014--learn-from-a-fitting-without-rewriting-the-past) · [Prompt 1 verification](T017-verification.md)

Reviewed the local T017 changes above `53c384198fec22b13d638ccaebf2279eafc42a82` in a disposable Compose workspace. The review used synthetic Meena and Priya records, a family order, private SeaweedFS objects and actual first-cut and re-cut records entered through the software. Changes are left in the working tree for Prompt 3.

## Findings and fixes

| Workflow | Observed before | Retested |
| --- | --- | --- |
| Return to the fitting history | Back from **Like last time** focused **Record fitting** on the same piece. The correction and photo actions also shared the generic return path. | Back restores the action that opened the editor. Corrections and photos use the exact fitting row. Confirmed in Chromium and WebKit for **Like last time** and **Correct record**. |
| Enter and review a fitting at the counter | At 320 × 340 CSS px and 200% root text, the fitting form scrolled horizontally to 339 px. Saved half-inch amounts read `0½″`. | The form fits the 320 px viewport at 200% root text and the amount reads `½″`. The re-cut fitting accepted `1 1/4` and reopened as `1¼″`. The editor has format examples for inches and metric. |
| Pick the correct cut | Re-cuts used a generic label. Two re-cuts of the same piece on the same day could carry the same description. An unknown cut was implicit in the saved history. | The selector and saved evidence identify **First cut** and **Re-cut 2**. A correction preserves that re-cut link. Unknown cut is visible on the service history. |
| Decide the included fix | The form showed the period end. The tailor had to compare it to the entered visit date. | The repair fitting shows handover, the inclusive end and where the visit falls. The agreed handling remains explicit. The historical policy stays with corrected records. |
| Review an incompatible repeat | The message mentioned construction, tape level and support even when the tailor reported a change in the wearer’s body. | Preparation explains why the adjustment is unavailable when a body change has been reported. Keep and Change are disabled for the changed construction, mark or body evidence. Ignore stays available. |

## Browser evidence

- T3 Preview opened the family order from Orders and Meena’s wearer history. It distinguished the blouse from Priya’s service, recorded and corrected a Re-cut 2 fitting, and reopened the first cut with its confirmed preference. The history showed both versions of the correction. Handover left ₹600 due and two articles awaiting return. Back after sign-out returned to sign-in with the fitting hidden. Reflow was checked at 320, 390, 768 and 1440 CSS px. Fitting controls were at least 48 px tall at their default text size.
- Playwright exercised the linked repair with known and unknown original cuts, feedback after handover, the included fix and the separately agreed ₹125 charge. The original delivery and balance were preserved. It also tested rejected photo selection and a successful private photo, offline submission, lost acknowledgement, stale correction, and the customer-copy selection fallback.
- The repeat cases used four fresh drafts. Keep added exactly 12.7 mm, Change used the replacement, Ignore left the target unchanged, and the checked sample with the adjustment already included recorded zero added change. A disputed sample could not supply a target until it was checked again. The source garment stayed unchanged. A different wearer and sewing error yielded no suggestion. The saved preparations reopened with their decisions. The T016 cases covered partial delivery, cancellation, set splits and pricing, property and settlement.

## Verification and handoff

- `pnpm typecheck`, `pnpm lint`, `pnpm test` (91 tests), `pnpm test:integration` (18 tests) and the production Compose image build passed.
- The broader selection passed 11 Chromium tests and 10 WebKit tests. After adding the disputed sample case, the three T017 tests passed again in both engines. The older S01 direct-HTTP assertion passed in Chromium. In the WebKit HTTPS loopback setup the server returned `Forbidden` before that request could exercise S01’s application-level denial assertion. The T017 UI copy fallback and wrong-workspace browser check passed in both engines.
- Physical-device keyboard behavior, screen-reader speech, the native share sheet and workshop fit remain open. The short viewport and enlarged root text were simulated in the browser. The software evidence leaves T018 unchanged.

## Independent review follow-up

- A linked repair now offers only cuts belonging to its original delivery item, including any re-cuts. The same check applies when saving. The tailor can leave the original cut unknown. A previously saved reference to a different garment still appears in history with a warning and is excluded from new fittings and corrections.
- Repeat preparation selects the latest eligible fitting by visit date. Saved revision order breaks same-day ties. Entering the older ¼″ visit after the newer ½″ visit leaves the newer suggestion in place. A 36″ base saved and reopened at 927.1 mm in both browser engines.
- Cancelled pieces retain their fitting records and the history view omits the correction action. Photo access continues to follow the existing consent and eligibility rules.
- The T016 and T017 regression selection passed 11 checks in Chromium and 10 in WebKit. Both engines also passed the two focused checks for visit order, cancelled corrections, the mismatched write and prior repair history. Preview checked the repaired workflow at all four widths, including 200% text at 320 × 340 px. Typecheck, lint, production build, 91 unit tests, 18 integration tests, and the schema 21 upgrade and paired restore passed.
