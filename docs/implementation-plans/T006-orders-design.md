# T006 · Orders design review and redesign

[REQ-003](../core/02-requirements.md#req-003--book-one-job-with-incomplete-information) · [Selvedge](../design/01-design-system.md) · [Booking plan](T006-single-job.md). Keep the T005 directory and private write protocol. No change to eligibility, ownership, dates, holds, photo policy or T007.

## Walkthrough before changes

In a synthetic family, a customer can be the contact while someone else wears the garment. A counter conversation starts with “Who is it for? What work? When do you need it?” and often ends before design details are known.

| Observed in Chromium | Consequence | Decision |
| --- | --- | --- |
| At 390 × 844 the blank form took 1,743 px. Optional notes occupied most of a second screen. | A beginner has to decide what can wait. | One short core form, optional groups that open when populated. Show the difference between saving and promising. |
| New order followed all profile sections. The picker said contact in one place and wearer in another. | Hard to start quickly or check a family selection. | Start beside the profile identity. Search the existing directory and show both roles after picking. |
| Orders had filters but no search. One held row used roughly 230 px at 768 px. No column headings on desktop. | Finding the right order requires scanning and paging. | Search before pagination. A single ledger aligns names, dates, holds and next actions. |
| The detail repeated the job, contact and wearer before showing delivery below the phone fold. Review was a flat list. | The most consequential date had the same weight as a note. | Share a compact identity and date summary across review and detail. Proposed is never promised. |
| Hold and capture lost the date context. Fixing one error cleared all other error messages. | Easy to pause the wrong job or miss a second issue. | Keep identity and dates in view, retain unresolved errors, preserve edits and report uncertain writes distinctly. |

## Information architecture

Someday a family may have multiple garments. Today the unit of navigation is one job. A permanent master/detail split would leave an empty pane on first use and two competing reading orders on a phone. Use a full ledger and one focused job at a time instead.

```text
Orders                         + New order
Search name / phone / work     All  Drafts  Booked  On hold
Wearer & work         Dates       Status           Action
  ↓ open, then back to the same result
Job for wearer                    Edit / Resume
Contact                         Draft / Booked
Delivery (proposed or promised)   Trial
Missing facts or hold reason → instructions → private notes
References → dated history

New order → choose wearer → work & dates → optional details
          ↘ Save draft → resume        ↘ Review → Book order
```

- Keep search in memory and use bounded POST matching on wearer, contact, phone digits, job and custom work. Never send private notes into a search result. Reset page on filter changes; distinguish no matches, no work, loading and retry.
- Use the phone’s own calendar. Offer explicit one/two-week shortcuts from shop-local today, never auto-select a promise. Show actual dates. Keep trial optional. Show inconsistent proposed dates in a saved draft without losing the draft, and allow an archived assignment to be cleared from a draft. Mobile navigation labels scale with system text size. Group garments and services, preserving custom names. Let the tailor use the client profile or the directory without retyping. Keep draft saving available before completing these choices.
- Review names the job and date before **Book order**. Back keeps the edit. The detail links to the exact wearer. Show hold independently; put resume first for held work. Capture requires permission before selecting a file; show preview, replacement and cancel, not a false save.
- Recover errors in place: inline messages and linked summary, old versus edited values on conflict, receipt check before retry, sign-out cleanup. Suppress duplicate actions. Return focus to the invoking row or control.
- Use Source Sans 3, left-aligned 28/32 px titles, 18–20 px section heads, 16 px controls and tabular dates. Reuse paper #F5F7FA, sheet #FFFFFF, ink #172438, muted #526176, indigo #3347A3 and amber #814A06 via semantic tokens. Carry the Clients monogram and selected edge into the ledger. No decorative metrics. Use short colour transitions and respect reduced motion.
- Phone: stack search above filters, prioritise dates in the first viewport, use a single safe-area-aware action bar on focused forms. Disable sticking in short or enlarged layouts. Tablet: adapt to actual work width after the rail. Desktop: labelled columns and paired fields within a readable sheet, no empty panels.
- Verify the rendered flow at 320, 390, 768 and 1440, including long names, 200% text, keyboard focus and scroll, interrupted submissions, conflicts, minor restrictions and no cross-wearer history. Record results in [verification](T006-verification.md).
