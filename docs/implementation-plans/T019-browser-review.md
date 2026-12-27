# T019 browser review · Prompt 2

**Requirement** [REQ-016](../core/02-requirements.md#req-016--recover-work-and-honour-a-privacy-request)

**Review state** Working tree on `21d23eeeead068eb2bfe47cdc5fed1ce6b61d03b`, including the uncommitted T019 implementation from Prompt 1. The refinements are in the Clients Privacy panel, its profile entry and return paths, and the browser and restore-rehearsal checks. The rehearsal used schema 23 and the `stitch-v23` paired archive format.

## Findings and refinements

| Route and state | Observed issue | Refinement and retest |
| --- | --- | --- |
| Clients → linked wearer → Privacy → Review erasure, 320 × 520 | The confirmation was appended below export. Activating Review left focus on the page body. | Confirmation has a dedicated step with the selected person’s role, consequences and initial focus on the review heading. A wrong name keeps confirmation disabled. Escape and Keep this record return focus to Review erasure. |
| Clients → Privacy → Back, 320 px and desktop | Returning went to the top of the profile and focused its heading. Completing erasure could send the owner back to an unavailable profile. | Back restores focus to the original Privacy button. A missing or erased record returns to the Clients directory. |
| Clients → Privacy after archive or erasure in a second tab | The open panel retained the earlier name and controls until the server rejected a later action. Linked wearers did not see the family’s archive state in Privacy. | A refreshed revision or missing record replaces the old panel. Archive status is visible before download. The server version check still guards the write. |
| Clients → Private export during navigation or access loss | The export prepared the download after buffering the response, with no second cancellation check. | Export checks cancellation after buffering and returns to sign-in when the session has ended. The same private file can be requested again after a connection failure. |

## Evidence

- Shared-browser observations used a disposable family with synthetic names and a shared phone number. Tested 320, 390, 768 and 1440 CSS px, a 390 × 460 short viewport, and 200% text at 320 px. The review had no horizontal overflow and its visible standalone buttons measured at least 48 CSS px. Archive and reactivation, empty export, wrong-name confirmation and the return from completed erasure were also exercised.
- The browser tests compare the two subjects’ JSON, optional photo bytes and their order allocations. They exercise archived and denied access, a failed export and retry, a stale review, an unconfirmed command and a lost acknowledgement. A storage interruption leaves erasure pending and retryable across reload. The family fixtures retain the other person’s photo, editable order and ₹700 balance. The broader planning and custody checks use the existing T018 and order tests.
- The isolated recovery rehearsal passed with a paired database and photo archive made before the two erasures. The browser could open neither the saved profile nor its attachment while replay was pending. After replay, the recovered owner saw the surviving wearer and could open her order, exact balance and private photo. The erased profiles and photo were unavailable. The rehearsal separately verified journal refusals, interrupted replay, media checksums, and SQL balances and history.
- All five final T019 cases passed in Chromium and WebKit. Chromium passed the 11 selected T016–T019 regression cases. WebKit ran over local HTTPS. Its handover, custody, fitting and retained-fee cases passed. Three T018 WebKit checks failed at the existing network-interruption assertions for forecast, monthly figures and planning save. The simulated outage did not reach the expected UI states. Those same assertions passed in Chromium.
- Real-device browsers, a screen reader and deployment with a versioned media bucket still need direct verification. See the [Prompt 1 verification](T019-verification.md) for operational retention decisions and the two inherited browser assertions.
