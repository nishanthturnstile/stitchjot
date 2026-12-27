# T014 · Preparation design audit

[REQ-011](../core/02-requirements.md#req-011--prepare-the-right-measurements-for-this-item) · [Prompt 1 implementation and persistence evidence](T014-verification.md)

## Starting point

Prompt 2 started at `625d5193cbaa4f0aecd0a775348ee8de97477a1c`. The index was empty and Prompt 1 was in the working tree, including its migration and recovery scripts. The initial three T014 browser journeys passed on isolated, synthetic data. The phone comparison at 390 CSS px used almost its first screen on context and controls. Construction fields opened above the action on the preparation screen. The guide sent the tailor back to the dialog title even when they came from one specific path.

## Changes

- [Preparation](../../apps/web/src/features/preparation/Preparation.tsx) shows the wearer, piece and active view together. Display units carry across all three views. The readiness panel distinguishes selected sources, paths needing BODY readings and separate cutting checks. Save and retake actions sit ahead of construction fields. Escape and browser Back return to Prepare from the comparison or history. Pending writes reserve their existing recovery controls.
- [Comparison](../../apps/web/src/features/preparation/Comparison.tsx) shows one path at a time, with the same two sitting columns at wider widths. Each side shows the observation date, revision, value, state and any mark or setup. A disclosure retains the instrument increment, original readings and method. Omitted readings belong to the later sitting even when the tailor reverses the display order. Incompatible marks, sides, setups or methods and unresolved observations suppress the numerical difference.
- [Preparation fields and sources](../../apps/web/src/features/preparation/Fields.tsx) group construction and changed marks in a disclosure and let the tailor narrow the checklist to what needs a reading or what can be reused. A changed hem explains the missing round and shows the current mark beside the affected row. Returned intakes remain visible with their tag, date and reason for being unavailable. Saved preparations identify earlier revisions as historical. BODY, DESIGN, SAMPLE and calculated sample targets retain their original source labels.
- The [BODY editor](../../apps/web/src/features/measurements/Editor.tsx) opens the requested tape path immediately when exactly one path is handed in by T014. A saved reading or confirmed discard returns focus to that reading in Prepare. A bulk session returns to the action group. Existing BODY and SAMPLE entry points keep their existing path selection, repeat and save behaviour.
- [Selvedge layout](../../apps/web/src/features/preparation/preparation.css) keeps the comparison in one column on the phone and two at wider widths. Navigation and form controls use existing Base UI buttons and native select labels. The active view has a selected affordance in forced colours as well.

## Journey and state evidence

| State | Observed behaviour |
| --- | --- |
| Loading, unavailable, denied | A delayed response showed Opening preparation. A failed open showed Try again and could reopen the same piece. A session without credentials showed denial and exposed no wearer history. |
| Confirmed, provisional, not retaken, incompatible | Meena's dated 15½″ shoulder remained eligible with reconfirmation. The new 35⅛″ bust remained provisional with no numeric comparison against its confirmed predecessor and no use action. Two different hem marks showed incompatible evidence without a calculated difference. |
| Changed, missing, saved | A new hem level required a new round. The guide showed the current mark and closed-loop path. Keyboard entry, an invalid reading, accessible fraction names and the blank independent repeat were exercised. Saving the 36″ round returned to that path. The next preparation kept the shoulder and new hem. Selecting revision 1 still showed the original hem. |
| Offline, saving, reply lost, stale | The offline attempt retained the draft note. The delayed write showed a saving status and disabled Save. The server committed the write and the dropped reply triggered receipt recovery. Checking reopened the exact acknowledged result and focused its heading. A design edit in another tab blocked a later stale save. |
| Other wearer, no history, returned sample | Priya had separate empty BODY and preparation history. Copy, split and reassignment started without the earlier wearer’s active selection. A returned sample in the T013 family fixture remained visible in Prepare as history and was absent from the selectors for a new finished target. |
| Readiness | A straight pant progressed through Incomplete, Enough to estimate and Measurements complete. The saved evidence kept its DESIGN dimensions and separate cutting checks. |

## Pre-existing issues and remaining evidence

- Comparisons use the existing qualified-path and protocol rules. A changed mark produces two separately qualified observations and can appear as two entries under the same dimension. Each entry now shows its mark and why the other observation was excluded. Observe whether tailors need those incompatible entries associated more closely in a workshop trial.
- The online-first workflow keeps unsubmitted inputs in the open screen. Only the opaque receipt ID survives a reload after an interrupted write. Prompt 2 exercised offline recovery on the same screen. The earlier implementation handoff covers restored backup provenance and database scope.
- The tested viewports represent browser behaviour. Check native iOS and Android keyboard and select controls, physical screen reader output, and interpretation of the tape path and finished mark in a workshop.

## Checks

- `pnpm typecheck`, `pnpm lint`, `pnpm test` (81 tests) and the production `pnpm build` in the isolated Docker stack passed.
- `pnpm test:integration` passed all 15 cases on isolated PostgreSQL. The populated schema 15 to 16 migration and paired archive and restore evidence are from Prompt 1.
- `pnpm test:browser orders.spec.ts clients.spec.ts viewport.spec.ts -g 'T014|T013|T012|T011|C02–08|Q04,|M12:|S01:|B06:|F10:|B04:|viewport'` passed 29 Chromium cases. Two focused WebKit cases, draft reassignment, copy and split and the three straight-pant readiness states, passed over loopback HTTPS.
- Chromium comparison reflow was checked at 320, 390, 768 and 1440 CSS px. Guided entry was checked at 390 × 300 CSS px and with a simulated visual viewport reduced to 205 CSS px. Prepare was tested at 320 × 256 CSS px with doubled root text, forced colours and reduced motion. Controls in the open design disclosure and navigation met the 48 CSS px check, navigation gaps measured at least 8 CSS px, and the focused save action remained reachable.
- A one-off Playwright check used Chromium’s browser page zoom at 400%. A 1280 × 937 CSS px starting viewport reflowed to 320 × 234 CSS px. Compare, Escape, keyboard save and focus on the saved revision passed. The temporary browser profile and extension stayed outside the checkout.
