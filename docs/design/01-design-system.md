# Selvedge · StitchJot design system

**The first screen should tell the tailor whose work needs attention, what is missing and what she can do next.** At the cutting table, the same system must make it hard to mistake the wrong wearer, a stale drawing or an untested fit for permission to cut.

[Open the visual reference](./preview.html) · [Use the theme tokens](./selvedge.css) · [Workshop screens](#6-workshop-screens) · [Pattern Studio and cutting](#7-pattern-studio-and-the-cut-decision) · [Verification](#8-verification)

This is a design contract for [one vertical slice at a time](../core/04-implementation-roadmap.md), not a second backlog or a claim that screens have shipped. The [product plan](../core/01-product-plan.md) defines the audience, the [requirements](../core/02-requirements.md) own behaviour and the [architecture](../core/03-architecture-and-tech-stack.md) owns data and runtime decisions. Examples use fictional records. **No generated construction is physically qualified at the outset.**

**Try it in the [offline preview](./preview.html).** The reference menu switches specimens, not application routes. Select a task in Overview, enter **401** or **418** as the third shoulder reading, hide the stitch line in Pattern Studio or try the sample payment dialog in Components. Foundations lets you copy a colour token. These are independent examples with fictional data; reset or reload to clear them. The Studio illustration is not a printable pattern. The product navigation is defined in §4.

## 1. Working principles

- **Start with the job.** A beginner home tailor in South India may have a tape in one hand and a customer waiting. Show “Priya’s kurti needs lining by Friday” before monthly figures. Show the tape path at the reading, not in a separate manual.
- **Keep the wearer in view.** A phone number identifies a contact, not a body. Use “For Priya” and “Contact: Meena” together when they differ. Repeat wearer, item and revision at irreversible steps.
- **Make the record legible.** Borrow the order book’s aligned dates, entries and amounts. A slender indigo line marks the current row or piece, like the finished edge of cloth. Reserve stitch-like dashed lines for actual drawing semantics. No decorative rulers, textures, gradients or grids of summary cards.
- **Let incomplete work survive.** “Save draft” is different from “Book order”. A missing reading can stop cutting without stopping a booking. A refusal explains what remains possible, including genuinely independent hand drafting.
- **Let each check say only what it proves.** “Seams checked” is useful. “Perfect fit” is not. Neither payment nor approval means a piece was delivered or cut.

## 2. Implementation contract

Use **shadcn/ui with Base UI**, the **base-nova** preset and Lucide icons. Do not mix in Radix components or copy its trigger APIs. The [candidate pins](../core/03-architecture-and-tech-stack.md#2-stack-and-library-choices) checked 25 December 2026 are Tailwind CSS and its Vite plugin **4.3.5** (latest stable at review), shadcn CLI **4.24.1**, `@base-ui/react` **1.10.0**, `lucide-react` **1.96.0**, `tw-animate-css` **1.5.0** and `@fontsource-variable/source-sans-3` **5.3.2**. Pin reviewed versions and the pnpm lockfile at scaffold; review upgrades rather than floating production builds to latest.

| Owner in the planned app  | Contract                                                                                                                                                                                                                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/styles.css` | Import Tailwind v4 once via the Vite setup. Merge [Selvedge](./selvedge.css) in place of conflicting generated theme values. Keep CSS variables, font, focus and shared sizing here, not in route-specific themes.                                                                                         |
| `apps/web/src/ui`         | Own the generated React source. Configure `components.json` with `rsc: false`, `aliases.ui` → `@/ui`, `aliases.utils` → `@/lib/utils`, CSS variables on and the global stylesheet above. Check actual imports and Base UI selection after generation. Keep the local class helper at the configured alias. |
| `apps/web/src/features`   | Compose shared controls into a measurement field, order item row, transfer checklist or evidence panel. Pass in findings from the domain; never calculate eligibility, price or measurement policy inside a badge or button.                                                                               |
| `apps/web/src/routes`     | Own shell, navigation, focus on route changes and page composition. Keep private data out of the public boot shell, page titles, URLs and diagnostics.                                                                                                                                                     |

When scaffolding the Start workspace, register the Tailwind Vite plugin as specified in the architecture. Use the following import order at the top of the app's global stylesheet, then include the supplied theme body **once**. Remove conflicting starter variables and automatic dark-mode rules. Import the variable font package at app entry.

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
/* Replace the generated theme here with the contents of selvedge.css. */
```

In **T003** apply the theme to the data-free shell, sign-in and Settings. Implement shared controls as the screens need them. Inspect generated changes before replacing local variants; correct compact defaults **once** in shared source, including a 32 px button that must become a 48 px touch target. Set size and focus in the shared variant itself, not only a `[data-slot=button]` selector: a dialog trigger can replace that slot. Use `cn` for conditional classes, static maps for variants and page-level classes for layout. No raw palette classes, competing form library or second router.

Use the [shadcn theme contract](https://ui.shadcn.com/docs/theming), [Tailwind theme variables](https://tailwindcss.com/docs/theme), [Base UI composition](https://base-ui.com/react/handbook/composition) and [TanStack Form field patterns](https://ui.shadcn.com/docs/forms/tanstack-form). A custom trigger uses `render={<Button />}`, not `asChild`; forward props and the ref to **one** interactive element. Test the rendered result, not just the wrapper.

## 3. Visual tokens

### Colour

The working surface is light: cool paper under white sheets, dark ink, indigo for actions. In the stylesheet, a root variable such as `--primary` maps through `@theme inline` to `--color-primary: var(--primary)`. Use the resulting semantic utilities. Sidebar tokens reuse sheet, ink, selection, rule and focus colours; avoid a second navigation palette. Do not invert the Studio or print artwork when the device changes theme.

| Role                         | Value                             | Use                                                                                                                |
| ---------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Paper / ink                  | `#F5F7FA` / `#172438`             | `bg-background text-foreground`                                                                                    |
| Sheet / floating surface     | `#FFFFFF` with ink                | `bg-card text-card-foreground`; same pair for popovers                                                             |
| Quiet fill / supporting text | `#EEF2F7` / `#526176`             | `bg-muted text-muted-foreground`; secondary actions use ink on that fill                                           |
| Rule / control boundary      | `#D7DEE8` / `#728095`             | `border-border` for grouping only; `border-input` where a control needs an edge                                    |
| Thread / on thread / hover   | `#3347A3` / `#FFFFFF` / `#293A86` | `bg-primary text-primary-foreground hover:bg-primary-hover`                                                        |
| Selection / label            | `#E9EDFF` / `#3347A3`             | `bg-accent text-accent-foreground` with selection mark and semantic state                                          |
| Focus                        | `#173ECB`                         | `outline-ring` at full opacity, separate from selection                                                            |
| Review / warning             | `#FFF2D7` / `#814A06`             | `bg-warning text-warning-foreground` · triangle + “Check the tape level”                                           |
| Stop / error                 | `#FDECEE` / `#A42636`             | `bg-danger text-danger-foreground` · stop icon + “Scale failed”; destructive button uses white on `bg-destructive` |
| Verified fact                | `#E6F5EF` / `#156349`             | `bg-success text-success-foreground` · check + “Payment recorded”                                                  |

Calculated sRGB contrast on white: ink **15.60:1**, muted ink **6.31:1**, thread **8.17:1**, input boundary **4.01:1**, focus **8.11:1**. Warning, stop and verified text on their own fills each exceed **6.3:1**. Do not lower foreground opacity to create hierarchy. Replace any generated focus utility that suppresses the outline or halves its opacity. Use neutral text for ordinary stages, amber for attention and red for errors or stops, not for a wearer’s size.

### Type, space and movement

Load **Source Sans 3 Variable** locally at app entry, with `"Source Sans 3", system-ui, sans-serif` as fallbacks; keep the UI usable before it loads. Set type in rem relative to the user’s default. Use sentence case and left alignment for labels. Right-align amounts and comparable numbers with `workshop-value` (lining and tabular numerals); keep sign, value and unit together.

| Role                           | Size / line height at 16 px root      | Weight                          |
| ------------------------------ | ------------------------------------- | ------------------------------- |
| Page title · `workshop-title`  | 28/34 below 64 rem, 32/38 from 64 rem | 650                             |
| Section / key amount           | 20/26                                 | 600 / 700                       |
| Active tape reading            | 24/32                                 | 600                             |
| Body, inputs, actions          | 16/24                                 | 400 body; 600 actions           |
| Labels, hints, dates           | 14/20                                 | 600 labels; 400 supporting text |
| Compact bottom navigation only | 12/16                                 | 600                             |

- **Rhythm:** 4 px base. Use 4 between label and hint, 8 between related controls, 12 for row padding, 16 between fields, 24 between groups and 32 between major sections. Prefer flex/grid with `gap-*`. Keep explanations under 68 characters per line where space permits.
- **Shape:** 8 px radius for controls (`rounded-lg`), 12 px for a grouped sheet (`rounded-xl`); 1 px rules, 3 px inset selection mark. No shadow on lists; reserve a soft shadow for a floating menu or dialog. Round pills are for compact labels, not every action.
- **Icons:** Lucide line icons, 16 px inline, 20 px on actions, 24 px in primary navigation. Use `data-icon` for button icons; size in the shared variant. Hide decorative SVGs from assistive technology. Icon-only tools need an accessible name and visible help on focus or hover.
- **Response:** 120 ms colour feedback (`--motion-fast`); 180 ms ease-out (`--motion-panel`) for opening a sheet. Hover uses the accent fill on quiet actions or the darker thread on filled ones. Add an inset edge on press without shifting layout. Mark unavailable controls semantically and keep the reason legible beside them. With reduced motion, remove travel, pulsing and animated zoom. Never delay an error, commit or check result for animation.

## 4. Layout and navigation

All routes use the [shared mobile viewport](02-mobile-viewport.md). Apply device insets once in the root shell, not in each screen. Fixed bars and portals need their own edge checks.

Use **Overview → Clients → Orders → Pattern Studio → Settings** in that order. Show only available destinations. Before Overview exists, open the most useful available workspace, not a blank dashboard. Studio opens on an item; its global entry offers item selection or recent work, not a blank free-drawing canvas.

| Width              | Shell                                                                                           | Work area                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Below 48 rem       | 16 px gutters; labelled bottom navigation, “Studio” for Pattern Studio; reserve safe-area inset | One column. Put the next action after its context. On focused entry or marking screens, replace bottom navigation with Back and a task action bar; never stack two fixed bars.                     |
| 48 to under 64 rem | 24 px gutters; left navigation on tablets, bottom navigation on short landscape phones          | Use extra space for a tape guide beside entry or two related fields. Keep reading order intact in portrait and landscape.                                                                          |
| 64 rem and above   | 224 px left navigation, full labels; 32 px gutters                                              | Centre a work area up to 1,200 px wide. Main record plus 320 px summary with a 24 px gap when they fit; otherwise stack. Single forms stay within 640 px. Studio may use the full remaining width. |

The access shell uses a left rail from 44 rem wide and 30 rem tall (including compact iPads), or at desktop widths from 64 rem. The [shadcn Base UI sidebar](../../apps/web/src/ui/sidebar.tsx) uses a 224 px panel or an 80 px icon rail, plus the left safe area. Toggle with the header button or Cmd/Ctrl+B outside text fields. Keep accessible names, tooltips and 48 px targets in icon mode. Narrow or short phone views keep bottom navigation. Onboarding has no workspace navigation until both steps are committed. The current destinations are Dashboard, Clients, Orders, Studio and Settings.

Each page has one descriptive heading, one leading action per task and an obvious way back. Mark the current link with `aria-current="page"`. Move focus to the main heading on forward navigation. On return restore list position, filters and focus to the originating row. Provide a skip link and labelled landmarks. At 320 CSS px or large text, let labels wrap and stack trailing actions; if navigation labels cannot fit, use a labelled menu. Only a drawing or genuinely two-dimensional comparison may scroll locally in two axes.

## 5. Components and interaction

| Need         | Shared parts and behaviour                                                                                                                                                                                                                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Action       | `Button`: filled for the next step, outline for alternatives, ghost for quiet utilities, destructive for confirmed loss. “Record ₹500” beats “Submit”. Links navigate; buttons act. No clickable row wrapping other buttons.                                                                                   |
| Entry        | `FieldGroup` → `Field`, persistent `FieldLabel`, description and `FieldError`. Group related options with `FieldSet` and `FieldLegend`. TanStack Form owns edits; Query owns saved data. Bind `data-invalid` on the field, `aria-invalid` and associated descriptions on the control.                          |
| Choice       | `RadioGroup` for one consequential choice, `Checkbox` for independent facts, `ToggleGroup` for short view filters, `Combobox` for finding a wearer. Show the selected value in text. Do not precheck an observed fact.                                                                                         |
| Lists        | Semantic list for work; `Table` with headers for aligned histories. On narrow screens repeat column meanings beside values. Use a neutral `Badge` for stage; put holds, missing facts and due dates in readable text.                                                                                          |
| Interruption | `Sheet` for a short contextual edit, `Dialog` for a contained task, `AlertDialog` for consequential confirmation. Title, consequence, safe initial focus, Escape/cancel and focus return. Full route for long work; no nested modals or accidental discard on backdrop tap.                                    |
| Feedback     | `Skeleton` reserves initial space; retain existing content on refresh. `Empty` distinguishes “No orders yet” from “No matches”: offer a first action or **Clear filters**, respectively. `Alert` holds blockers and recovery. Base UI toast only supplements a durable result; never make it the sole receipt. |

**Access target: [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/).** Use minimum 48 × 48 CSS px touch targets (`min-h-target min-w-target`) for standalone controls and 8 px between adjacent actions. Keyboard focus gets a 2 px solid outline with a 3 px offset; keep it visible above sticky bars and the software keyboard. Test forced colours, 200% text resizing and 400% zoom. Preserve native Tab, Enter, Space, Escape and arrow-key behaviour. Support paste and password managers. No hover-only instructions, gesture-only commands or colour-only findings.

**Save and recovery language** follows the [write protocol](../core/03-architecture-and-tech-stack.md#the-write-protocol):

| State                        | What the tailor sees and can do                                                                                                                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editing / saving / committed | “Unsaved changes” → “Saving…” with spinner and duplicate submit blocked → “Saved at 3:42 pm” only after acknowledgement. Announce the result politely. Warn before discarding unsaved edits.                                                                     |
| Invalid / blocked            | Focus a linked summary on failed submission, preserve input and explain each field in place. For a business stop show **all** unmet conditions with a route to resolve each, not a disabled button with a hidden tooltip.                                        |
| Offline / unknown result     | “Connection lost. Unsaved changes stay on this screen.” For an uncertain commit: “Checking whether ₹500 was recorded.” Reconcile the receipt and history, then retry the same intent with the same command ID if appropriate. Never ask the tailor to cut again. |
| Stale / failed               | “This order changed elsewhere. Compare changes.” Show saved versus edited values before a fresh confirmation. A technical failure offers retry and a safe request ID; a refused draft explains the actual limitation instead.                                    |
| Session ended                | Conceal records, clear private state across tabs and require sign-in before restoring a route. Do not promise that unsaved input survives sign-out or reload. Home-screen installation does not enable offline writes.                                           |

## 6. Workshop screens

### Overview · REQ-015, T018

Use English first, shop-local dates (initially Asia/Kolkata) and Indian rupee grouping. Pair relative dates with the calendar date and show the year when ambiguous. Keep paise when non-zero. Lead with the date and **New order**. Group late and due work first, then upcoming trials, work that can proceed, pickups, outstanding money and property. A row names the wearer, garment, actual date, issue and next action. Link to the exact item or order. Example for **Friday 25 Dec 2026**:

| Promise              | Work                                         | Next action          |
| -------------------- | -------------------------------------------- | -------------------- |
| Overdue · 24 Dec     | Meena’s blouse · on hold for customer lining | Contact Meena        |
| Trial today · 25 Dec | Priya’s kurti · stitching                    | Open fitting details |
| Delivery · 26 Dec    | Priya’s straight pant · ready                | Arrange collection   |

Today is not overdue. Keep held pieces in the week’s unfinished commitments; exclude drafts and cancellations. Show trials separately from workload and compare the week with capacity and delivery buffer before promising another date. Put monthly order count, booked value and net receipts below daily work. An unpaid delivered garment leaves sewing, not collections.

### Clients, orders and fitting · REQ-002–008, 012–014

Give the directory the full work area. Open one wearer at a time, with their own notes, shared contact details and private references. Switch between wearers linked to the same contact, never by phone number alone. Use a separate focused screen for each edit, photo or archive decision.

Search by name or partial phone. A shared result lists **Meena · contact and wearer** and **Priya · wearer** as distinct choices. Reassigning an uncut item clears incompatible selections and approvals. Order entry lets the tailor save a draft, review the commitment, then book explicitly. Never substitute a supported pattern for an unsupported garment.

In the [single-job order book](../implementation-plans/T006-orders-design.md), search and filter before paging. Keep the current search on return. Show the wearer with the work, label draft dates as proposed, and put the promised delivery date before the trial and booking dates. A held job stays booked; show its reason beside Resume. Collapse blank optional details on entry. Keep focused controls above the action bar; return the bar to document flow on short or narrow screens.

For [family orders](../implementation-plans/T007-family-order-design.md), keep one ledger entry per order and show only the chosen wearer’s work on their profile. Number the pieces consistently across editing, booking review, holds and photo capture. Show quantity, set, wearer and delivery together in the selector. Show the shared contact once in review. Keep one garment form open and reveal the list on demand. Let a review row open the corresponding edit and a saved row focus the item details. A shared set leaves the pieces individually selectable. Label changes to a whole quantity and show the resulting counts before a split.

For [quotes](../implementation-plans/T008-quote-design.md), show the contact, selected item numbers, wearers and counts above one open charge. Lead with the price per unit. Offer a named usual rate, charge details and negotiation as choices. Keep other charges readable and directly editable from review. Return the action row to normal flow when space is tight or the keyboard overlaps. Right-align rupee amounts with tabular figures. Keep calculated, discounted and negotiated amounts visible together when a price changes. Label set shares as included. Place confirmation on a separate review screen after booking. Use words for incomplete, estimated and agreed prices. Keep the dated breakdown and allocation history available on each affected item. Never imply that the agreed amount has been collected.

For [payments](../implementation-plans/T009-take-an-advance.md), show the whole order separately from the wearer’s share. Lead with the balance on the saved order. Keep net received and non-cash credits separate. Label open pricing even at zero. Explain a negative final balance as money owed back. Name the contact, wearer, work, booking and order on entry and review. The confirmation names the action and amount. Keep refund, credit and correction distinct. Show the dated entry and its reference after acknowledgement. Keep money actions disabled while a failed refresh leaves the balance stale. Preserve the entry during comparison and prompt reconciliation before another payment when the last save is uncertain.

**Meena’s festival order · Partly delivered** is one page, not four disconnected orders:

| Section  | Example                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pieces   | Meena’s first blouse ₹600 delivered; second blouse ₹600 held for lining. Priya’s kurti and pant share one ₹1,000 suit price; each keeps its own stage, trial and promised date.                           |
| Money    | Agreed ₹2,200 · Net cash ₹500 · Credits ₹0 · **Due ₹1,700**. Show allocations, not a second charge for the set. A negative balance reads “Refund or credit due”, never ₹0.                                |
| Property | “Meena’s sample blouse: return pending.” Offer **Record return** independently of delivery or payment. Received cloth can still be too narrow. Require permission before detaching or substituting cloth. |
| Actions  | Select ready pieces for handover. Keep **Record payment**, **Return property** and **Preview customer copy** separate. Review the selected names and consequences before committing.                      |

Show item progress as **Booked → Cut → Stitching ↔ Trial/alteration → Ready → Delivered** with dated history, not a freely editable status picker. Trial can repeat; only no-cut services bypass Cut. Hold preserves the stage. Cancel undelivered work with reason, retained charges, deposit and outstanding property visible. Delivered and cancelled pieces stay closed. Corrections to money use linked entries. Read the order’s aggregate stage from the saved result.

For “like last time”, show the actual cut, fitting and cause: **“Meena preferred ½″ more room around the waist. Keep this for the new blouse?”** Offer **Keep / Change / Ignore** only for compatible, confirmed preferences or pattern corrections. Never apply twice, transfer to Priya or reuse a stitching error. A later repair is linked work.

### Measurement entry · REQ-009–011, T012–T014

Keep **wearer, garment, sitting date, source and unit** visible. Let the tailor save a partial sitting. Ask for one reading at a time on a phone; the adjacent guide on wider screens must describe the same field.

> **Meena · Darted blouse**<br>
> **Full bust round** · Body · inches<br>
> Keep the tape level around the fullest part of the bust and across the back. Keep it snug without pressing in.<br>
> **Reading 1** [34 1/2] [in] **Next reading**<br>
> Save this sitting

1. Show a simple labelled SVG of the tape path with start/end, side, posture and equivalent text. Avoid customer photos as instructions. Use `InputGroup` with a text input, visible unit and accessible fraction picker. Allow typing, paste and ⅛″ or ¹⁄₁₆″ ticks without depending on a decimal keypad for “/”. Read fractions aloud as words. Preserve the raw entry: **34½″ → 87.63 cm → 34½″**. Ask about ambiguous ticks; never silently double a width.
2. Keep measured, reported, missing, declined and not applicable distinct. One reading is provisional. Hide the first value during the independent repeat. Apply the [repeat and freshness policy](../engineering/01-measurement-specification.md#3-one-repeat-and-staleness-policy): for length readings 400 and 409 mm, ask again; 401 mm resolves to **401 mm** after confirming level and unit. No agreement means re-mark and repeat, not a guessed average.
3. Present **Body**, **Sample (alavu)**, **Design** and **Calculated** separately. For each target choose one basis: body plus agreed room, finished sample plus requested change, or finished design. **36″ sample + ½″ = 36½″**; never add ease again. Allowances are separate. A returned sample cannot be used for a new manual copy.
4. Compare only matching sources and landmarks. Show original date, correction, “Not retaken” or “Check again” explicitly. Explain why a new blouse length needs a new hem round. Follow [stop rules](../engineering/01-measurement-specification.md#7-stop-and-ask-again) without judging a body shape. **Incomplete / Enough to estimate / Measurements complete** describes inputs only, never cut permission.

### Private workspace and customer copy · REQ-001, 007, 016

Settings groups units, account and sessions, recovery and data controls. Keep one-use printable recovery codes separate from ordinary preferences. Clearly distinguish reversible archive from confirmed erasure; explain what is retained, what cannot be recalled and whose records are affected. Scope exports to the selected person.

Ask permission before taking and separately before sharing photos. Block flagged minors’ photos, strip location metadata and offer a retry for invalid files. Preview an **allowlisted customer copy**, never a screenshot of the order: agreed items, dates, price breakdown, payments and balance only. Exclude body readings, fitting notes, photos and public links. The tailor chooses the recipient and initiates sharing; provide copy/download fallback. Cancelling, reissuing or displaying a QR never records a payment.

For the [booked order copy](../implementation-plans/T010-copy-design.md), put **Preview customer copy** at the whole-order balance, visually distinct from **Record payment**. Use the same private reference in the order list, wearer history, detail and preview heading. Keep the reference, guidance and feedback outside the selectable message. Return to the selected piece, reading position and trigger.

Lead with the booking contact, date and one balance in words. Give each numbered garment room for separate promises. Show a single set price and the item numbers it covers. Use one text region with a visible boundary. **Share via…** opens the device chooser. Keep **Copy text** and **Select text** available as supported. Keep these controls within thumb reach when space allows and in normal flow on short or enlarged layouts. Announce only observed outcomes. Clearing a copy cannot recall it. A changed booking clears the message and focuses recovery with **Prepare again**. Reconcile uncertain payments through T009 before offering a copy.

## 7. Pattern Studio and the cut decision

### Inspect and approve · REQ-017–019, 023–026

Lead with **“Meena’s darted blouse · Plain cotton · Revision 3”** and separate answers for **measurements, drawing, transfer and permitted use**. For example: “Measurements complete. Drawing approved. Transfer not checked. Untested method: paper only.” Next action: **Check paper scale**, not “Cut now”.

On a phone put the selected piece above a short inspector, with **Pieces / Checks / Compare** available without covering the drawing. On desktop keep the SVG beside the inspector. Offer whole pattern, named piece, zoom, fit view, pan controls, point list and two-point distance. Pair drag/pinch with keyboard and single-tap alternatives. Provide a text inventory of pieces, quantities, sides, dimensions and findings. Without calibrated display say **“Not actual size”**.

| Mark                    | Screen convention, readable in greyscale                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cut / stitch            | Solid 2 px ink outer cut path; 1.5 px indigo stitch path with 6 px dash / 4 px gap. Label both. Show allowance between them, not another cut line. |
| Fold / grain            | Dash-dot line labelled “Place on fold”; double-headed directional arrow labelled “Grain”.                                                          |
| Dart / notch / quantity | Paired legs meeting at a marked tip; short matching ticks; explicit “Cut 2, mirrored” or “Cut 1 on fold”. Separate fabric and lining.              |

Use screen-stable stroke weights and selectable labels. Magnification never changes geometry. Print uses physical units from the [saved drawing](../engineering/02-pattern-engine-specification.md#2-shared-drawing-contract), not CSS pixels. Show a legend and equivalent descriptions. Label pattern points consistently in the SVG, the keyboard list and both transfer guides. Compare labelled previous and current contours, changed inputs and numerical differences; offer separate views if lines coincide. Undo/redo affects preview edits only.

Each finding names **piece → observed difference → consequence → action**. Example: “Back sleeve notch is 6 mm from its match. Check sleeve placement and redraw.” A required failure or missing required check blocks approval; warnings and unavailable optional checks require explicit review. Ignore stale previews. A changed neckline requires a new revision, checks, approval and transfer. Preserve the old print as history.

### Transfer and trial · REQ-020–022, T025–T029

Follow the [transfer specification](../engineering/03-pattern-transfer-specification.md). Use the same approved drawing for both routes. Show step, piece, revision and actual readings. A download, viewed page or completed walkthrough proves nothing by itself.

- **A4:** identify the printer profile. Use the [calibration sheet](../engineering/assets/a4-calibration-sheet.pdf), actual size / 100%, no fit or shrink. For a new setup check three samples and all four margins. Require **99.5–100.5 mm on both 100 mm axes** and **498–502 mm over an assembled 500 mm span**. Show page inventory, row/column map, trim, overlap and alignment. Missing, duplicate, clipped or mixed-revision output stops confirmation. Recheck changed settings.
- **Guided chalk:** show one operation and its matching point at a time. Start with grain, fold and squared baselines. Measure from the origin, not the last rounded point. Verify curves, diagonals, allowances, mirrors and every copy. Test each applicable contour twice on paper against a trusted master. The provisional experienced-marker target is ≤3 mm maximum deviation plus tailor acceptance. Record the tailor’s own result separately. A failed or unproven route cannot authorise a customer cut.
- **Workshop record:** capture each [attempt](../engineering/04-physical-validation-guide.md#5-record-and-review), including refusals, failures, assistance and corrections. A trial never advances a customer order or bill. Compare planned finished dimensions with sewn results, not bare body size: provisional limits **8 mm for girths, 5 mm for lengths**. Record openings, balance, breathing, sitting, reaching and raised arms for tops, squatting and stepping for bottoms. Discomfort or wearer rejection overrides a numerical pass.

Show plain-language permissions, not an editable qualification switch. The [physical validation guide](../engineering/04-physical-validation-guide.md#2-permitted-use) owns these cumulative limits:

| Evidence for this scope                                                                                                      | What the UI may offer                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| R0 · Untested                                                                                                                | Inspect; only after approval, test on paper. No cloth. |
| R1 · Full-size paper, seams, closed sizes and folded darts checked                                                           | Supervised trial in inexpensive cotton only.           |
| R2 · Three passing wearers spanning small, medium and plus sizes, at most one correction each, final fit verified            | Low-risk family cotton within tested range.            |
| R3 · R2 plus supervised results on ≥10 distinct wearers **or** ≥15 garments, ≥80% unchanged, no re-cut, alterations recorded | Everyday customer cotton within demonstrated scope.    |
| R4 · R3 plus this wearer’s prior good fit, relevant style and fabric evidence and explicit tailor review                     | Consider this particular precious-cloth job only.      |

Show counts, failures, pending outcomes and scope, not a confidence percentage. Do not inherit evidence across changed method, variation, fabric, body range or unverified route. A straight-grain blouse does not prove bias or patti. Each new style needs its own tests.

### Record an actual cut · REQ-012, 022

Use **one review** for both routes. Show booked item and wearer, current confirmed readings or approved sample basis, agreed design, required supplies, measured suitable cloth, confirmed price, verified markings or scale and absence of a hold. List every blocker. For generated work also require the current matching approved revision, verified transfer and permission for this use. Guided chalk is generated work; a hand draft is the tailor’s independent work.

Only when allowed, offer **Record actual cut**. Confirm the named piece, cloth and basis with **“I cut this piece”** and a safe cancel action. Recheck on the server. Save the exact snapshot and, when generated, drawing and proof. No automatic stage change on approval, printing or transfer. A true re-cut links the original, reason, extra cloth and fresh checks; generated work needs new approval and proof.

## 8. Verification

For each [roadmap task](../core/04-implementation-roadmap.md#requirement-mapping), record its REQ, the states tested, evidence and remaining device or physical checks. Use synthetic records only in repository fixtures and screenshots.

- **Responsive and accessible:** inspect 320, 390, 768 and 1,440 CSS px, long names, ₹1,23,456.78, fractions, text enlargement, keyboard-only and screen-reader use. Check focus return, errors, navigation, contrast, reduced motion and visible actions with the keyboard open.
- **Real behaviour:** run a success and a boundary case, reopen the record, interrupt submission and attempt a stale edit. Verify one receipt after retry, private Back navigation after logout and no cross-wearer data in search, slip or export.
- **Workshop regressions:** replay the [family order](../core/02-requirements.md#2-user-scenarios-and-acceptance), disputed readings, returned sample, held piece and changed print. Check a refused draft and a failed transfer. Never use simulated evidence to grant real cloth permission.
- **Devices:** measure main Overview content ≤2.5 s on a modest Android phone over throttled 4G, draft recalculation <50 ms and first pattern PDF <2 s without crashing. Check iPhone Safari and desktop too. Report measured results separately from targets.

Optional work inherits the same boundaries: **REQ-027** separates customer follow-up from purchases, **028** labels estimates as advice, and **029** keeps “Style preview — not a fitting” visible even when shared. None changes cut permission.
