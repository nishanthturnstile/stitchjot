# T008 · Quoting at the counter

[REQ-005](../core/02-requirements.md#req-005--agree-a-price-once) · [Pricing contract](T008-confirm-quote.md) · [Single job](T006-orders-design.md) · [Family order](T007-family-order-design.md) · [Selvedge](../design/01-design-system.md)

## Strategy

The first question is “How much to stitch this blouse?” A tailor can look up a usual rate without creating a customer. Once taking an order she needs one editable price against the right work, then a deliberate agreement after talking it through. Save a named draft or book first to establish the wearer and item. Keep this boundary even when the customer wants a quote during booking. A future return to the shop should reveal exactly what each person agreed to.

At 390 × 844 in Chromium, a single booked blouse had its quote action below the bottom navigation. With no saved rates the editor showed eight inputs or selects, occupied 1,358 CSS px, started the rate at y=624 and put totals at y=1,034. The footer covered part of the charge summary. Review printed ₹600 five times, including rate and subtotal. The desktop history repeated even the only item's share. A rate list had no search. Every new charge repeated the entire form. These are walkthrough observations on synthetic data, without a timed human study.

| Alternative | Fast blouse | Detailed work and error risk |
| --- | --- | --- |
| All fields in one document | Easy to discover but eight decisions up front | Repeated controls make it easy to adjust the wrong piece |
| Price in the booking form | Fewest steps for a first booking | Confuses promises with agreement, no stable item until save, sparse for families |
| Wizard or a bottom sheet per charge | Several taps just to reach an amount | Keyboard crowds the sheet and the calculation disappears between steps |
| One focused estimate, one open charge | Enter a price or use a named rate immediately | Other charges become editable summaries. Keep the calculation, set check and explicit review in reading order. Choose this. |

## Reading order and interaction model

```text
Orders → Usual rates → search, add or edit
       → saved draft or booking → item and wearer → Quote item / Quote Set
Estimate                                 Review agreement
Saree blouse for Meena                   Same work, wearer and scope
Stitching per piece (₹) [     ]          Stitching              ₹600   Edit
Use usual rate / charge details          Lining                 ₹150   Edit
Add charge                               Less discount           ₹50
Discount or negotiated price             After discount         ₹700
Set only → divide among pieces           Price to confirm       ₹675
Estimate       ₹675    Review price      Back to estimate   Confirm price
```

| Before | After | Why |
| --- | --- | --- |
| Quote follows hold, add and copy | Put it with the dates and named work. Show the set total with its grouped rows and keep the order total distinct. | Ten items still use one selector. An unpriced job has no implied zero. |
| Rate list above a permanent form | Start with an example and empty form, then searchable rows and a focused edit. Inside the quote offer a direct rate and a searchable choice. | Avoid retyping and distinguish a copied price from editing the studio list. |
| Category, quantity and override always open | Start at a labelled per-unit amount. Reveal charge details when needed. Name each new charge and ask explicitly who supplies materials. | Five blouses use one multiplication. Fractional metre amounts stay separate. A fixed total shows which calculation it replaces. |
| All forms expanded | Keep one active charge, return to a named charge from review or errors, and keep other summaries visible. | Retain partial work through a phone call. Never persist typing locally. |
| Both negotiation inputs always show | Reveal when requested or filled. Keep the discounted result and reason visible when a new price replaces it. | Prevent a second discount. |
| “Allocated” without a difference | Explain the one set price and show exactly what is left, over or complete. Preserve manual shares. | A kurti and pant can be worth different amounts while costing ₹1,000 together. |
| Same figure repeated as multiple totals | Emphasise the price being confirmed. Show a separate order figure only when it adds information. | Review the actual agreement. Extra work increases the agreed amount without collecting money. |
| Generic save and revision language | Keep each agreement dated, mark later work and make the original quantity and split history readable. | Keep past agreements clear and permanent. |

Use the existing Source Sans 3 hierarchy, ink #172438, paper #F5F7FA, sheet #FFFFFF, thread #3347A3, muted #526176 and warning #814A06 through tokens. Keep a 640 px reading width, align amounts right, pair related fields at usable widths, use the 4 px rhythm and 48 px controls. No new theme. Immediate typing feedback, polite total announcement, no travelling motion. Return actions to document flow for narrow, short, magnified or keyboard-constrained screens. Focus the error summary only on submission. Keep the original command on retry and compare stale entries without overwriting either.

The [acceptance matrix](T008-confirm-quote.md#acceptance-matrix) covers the earlier order flow as well as pricing. The walkthroughs below use synthetic records.

## What changed after using the screens

The same 390 × 844 blouse now fits in the viewport, with no rate selected automatically. The first price field starts about 283 px from the top. With ₹600 entered the estimate row starts about 484 px down. Visible inputs and selects fell from eight to one. Review gives ₹600 a single prominent “Price to confirm” row. The charge alongside its multiplication remains available for checking. A short phone may still require scrolling. A growing list of extras uses normal page scrolling.

On the order, the tailor can distinguish price from booking beside the dates. Orders search and wearer history use the same wording. A family can agree just some prices. A set shows its own amount, with included shares on its garments. The whole order adds the current shares only once. Selecting an item brings that piece into focus and returning restores its place. Splitting previews the rupees that will stay with each piece. A confirmed agreement opens to the saved breakdown. Quote additional work separately and review how the order amount changes.

| Walkthrough finding | Change and check |
| --- | --- |
| Switching to customer supply could hide which material was being discussed. | Keep the material name, show no charge and omit the price input. Keep the charge in review. |
| Rate rows used too much height. A long name could also force a single paise digit onto a second line. | Group work with category and rate with unit. Let the name or the whole group move before splitting the number. Measure the rendered amount on four widths. |
| A missing supplier might be in an earlier, closed charge. | Link the error to the matching control, open that charge and return keyboard focus to it. |
| A sticky action could obscure an input. | Check consecutive Tab stops against the visible footer. Release the footer at a short height, narrow width or keyboard overlap. |
| A fast edit could lose focus between opening details and typing a fixed amount. | Move focus as the fields appear. Check the value in the control, the estimate, the review and the reopened agreement. |
| Native WebKit dropdowns could render below the touch target even with a minimum height. | Size quotation selects explicitly and remeasure under forced colours. |

The visual check flagged the 3 px line on the selected work. Keep it as the Selvedge selection cue. The item number, wearer and heading convey the same context independently of colour. Use the existing keyboard focus ring and immediate pressed feedback. Avoid animation that moves the charge under the finger.

See the [verification record](T008-verification.md#quotation-redesign-checks) for cases, results and device limits.

## Independent review

The tailor needs to distinguish an item priced independently inside a group from a piece included in a shared price. A group of individually priced pieces now says so, leaving unpriced siblings visibly unpriced. The narrow phone layout gives long amounts room for the paise digits. When another tab changes the work, the comparison includes the saved design and cloth source alongside the original quote. A negotiated amount against only customer supplies prompts the tailor to add the labour separately. The [Q15–19 checks](T008-confirm-quote.md#acceptance-matrix) cover these decisions.
