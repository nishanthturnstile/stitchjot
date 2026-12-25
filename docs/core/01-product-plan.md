# StitchJot — Product plan

**Help a home tailor remember what fit, check the next pattern before cutting, and keep her promises to each customer.**

**Delivery order:** [owner sign-in and saved units](./04-implementation-roadmap.md#1-private-access) → [private order book](./04-implementation-roadmap.md#4-delivery-and-repeat-work) → [one generated pattern](./04-implementation-roadmap.md#5-one-generated-pattern) → [remaining styles](./04-implementation-roadmap.md#6-core-collection). See the [requirements and examples](./02-requirements.md), [architecture](./03-architecture-and-tech-stack.md) and [task-to-requirement map](./04-implementation-roadmap.md#requirement-mapping) for implementation.

**Initial access:** An owner registers with a unique email and password. Each account has its own private workspace. First access collects the owner and studio names, then units; later visits open the dashboard. One-time passcode (OTP) sign-in is deferred; the [initial access and recovery flow](./02-requirements.md#req-001--open-and-recover-a-private-workspace) does not depend on it.

## 1. The product

StitchJot is a private working companion for a beginner home tailor making women’s clothing in South India. It brings the order book, the cutting table and the fitting together. The tailor can take a new order, turn confirmed measurements and design choices into a pattern she can inspect and use on cloth, and carry what she learns at the fitting into the next order.

The most revealing customer request is **“Make it like last time.”** The original measurements tell only part of that story. Which blouse did the customer mean? Was the sleeve loosened at the trial? Did she like the neckline, or just the fit? Has anything changed since then?

The product earns its place when the tailor can answer those questions without searching through messages, finding an old paper pattern or relying on memory. Its most valuable record is **what was actually cut, what changed, and what the wearer liked in the end.**

## 2. Who comes first

The first user is one home tailor who is learning to draft while taking real customer orders. She measures, quotes, cuts, stitches, fits and collects payment herself. The assistant has to save her effort during a busy week and help her make sound decisions when a mistake could cost someone an irreplaceable piece of cloth.

Design for use on a phone beside the cutting table, with a measuring tape, chalk, rulers, paper and, where useful, a home printer. Teach through the job at hand. Showing a beginner where to place the tape for this blouse is more useful than asking her to learn a new drafting vocabulary. She can start with the next order rather than copying an entire notebook.

An experienced independent tailor is the next audience. She may value quick repeat orders and reliable dates while preferring her own cutting method. Small boutiques with several people sharing work are a separate opportunity. Their staffing and supervision needs should not complicate the private product.

## 3. The decisions the assistant should improve

### Can I promise this order?

Before agreeing to a festival or wedding deadline, the tailor needs a realistic picture of the work already promised, including fittings, missing cloth and time for corrections. A customer can book a suit at one price even when the top and bottom need different fittings or leave the shop on different days.

The agreement should be easy for both sides to recall: the design, who supplies the lining, what it will cost, the advance paid and when to come back. The customer gets a concise summary she can keep. The tailor retains the private fitting notes.

### What needs my attention today?

The blouse due tomorrow may still be waiting for lining, while a kurti due later is ready to cut. The useful answer is whom to call and what to work on while waiting. At handover, three questions remain distinct: which pieces have been collected, which samples or leftover cloth still need returning, and how much is still owed?

### What can I reuse?

Fit belongs to the wearer, even when one person places an order for several family members. Start with the garment she liked and the measurements taken for it. Check what still applies, what has changed and what the new design calls for. A booking can begin with incomplete information; cutting calls for greater certainty.

A well-fitting sample garment, often called an _alavu_, is a legitimate starting point. Its finished dimensions already include room to move. Treating them as body measurements and adding that room again could spoil the fit. A request for a deeper back or a longer sleeve is a choice for this garment, not a change to the wearer’s body.

### Am I ready to cut?

This is the central product decision. For a supported style, **Pattern Studio** turns the agreed design and measurements into a made-to-measure, two-dimensional pattern. The tailor can see how the pieces join, compare a change with the previous draft, and understand where to stitch and where to cut.

The assistant should explain concerns in practical terms: the sleeve may not meet the armhole as intended, a measurement needs confirming, or a piece may not fit across the usable cloth. If the draft cannot be assessed, say why. The tailor can remeasure, make a trial or use her own method without losing the order.

The work continues beyond the drawing. Small pieces such as blouse panels lend themselves to a full-size paper pattern assembled from scale-checked A4 sheets. For long kurta panels, pants or a home without a printer, guided marking with a tape, ruler and chalk is a practical alternative. Both routes follow the same approved drawing, but proving one route does not prove the other. Marking a generated drawing with chalk is different from drafting independently by hand. The tailor makes the final decision with the actual fabric in front of her and records the cut only after it happens.

### What should I remember next time?

Suppose a wearer asks for half an inch more room around the waist at a blouse fitting. If she likes the result, the tailor can consider that preference when making her next blouse. If the seam was simply stitched too far in, there is nothing to carry forward. If her body has changed, it is time to measure again.

That distinction is the basis of personalisation. A successful adjustment is a suggestion with a reason, never a silent change to the wearer’s measurements or to the record of an earlier garment.

### From product decisions to planned work

| Decision                    | Start with                                                                                                                                                                                                                                                | Implementation                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Can I promise this order?   | [Booking](./02-requirements.md#req-003--book-one-job-with-incomplete-information), [price](./02-requirements.md#req-005--agree-a-price-once) and [capacity](./02-requirements.md#req-015--decide-what-to-work-on-today)                                   | T006–T010, T018                                             |
| What needs attention today? | [Property](./02-requirements.md#req-008--account-for-cloth-samples-and-missing-supplies), [handover](./02-requirements.md#req-013--finish-deliver-or-cancel-individual-pieces) and [Overview](./02-requirements.md#req-015--decide-what-to-work-on-today) | T011, T016, T018                                            |
| What can I reuse?           | [Wearer identity](./02-requirements.md#req-002--find-the-right-wearer), [samples](./02-requirements.md#req-010--work-from-a-sample-garment) and [measurement selection](./02-requirements.md#req-011--prepare-the-right-measurements-for-this-item)       | T005, T012–T014                                             |
| Am I ready to cut?          | [Independent hand draft](./02-requirements.md#req-012--record-an-actual-hand-drafted-cut) or [generated pattern](./02-requirements.md#req-022--use-a-proven-drawing-for-the-right-cloth)                                                                  | T015 independently; T021–T029 for the first generated style |
| What should I remember?     | [Fitting and repeat order](./02-requirements.md#req-014--learn-from-a-fitting-without-rewriting-the-past)                                                                                                                                                 | T017                                                        |

## 4. Garment focus

**Keep the order book broad and the promise of automatic drafting narrow.** The initial focus is made-to-measure woven saree blouses and chudidar or salwar-suit sets for adult women. The tailor can manage the whole job even when she drafts some or all of it herself.

| Scope                      | Product decision                                                                                                                                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First pattern to implement | Build the darted saree blouse in plain cotton first unless the owner requests a straight kameez or straight pant instead. Finish the full workflow for one style before adding the others.                                                                              |
| Core pattern collection    | Darted saree blouse, straight pant, straight kameez with side slits and A-line kurti. These cover a blouse and two everyday suit silhouettes. Each needs its own evidence of fit.                                                                                       |
| Other work                 | Princess blouses, gathered churidar bottoms and plain salwars are candidates for further drafting support. They remain valid orders in the meantime. A straight pant is never a substitute for a churidar. Dupatta finishing and alterations need no generated pattern. |

A neckline or sleeve preference need not become a new garment category. A change that affects how the garment hangs or is assembled, such as cutting a blouse on the bias, deserves a fresh trial even when the style looks familiar.

## 5. Where trust comes from

**A checked drawing is not a fitted garment.** None of the proposed patterns has yet been proven on a wearer. Paper can establish scale and whether pieces meet. Only a sewn trial can show whether the wearer can sit, reach, raise her arms and feel comfortable.

Use inexpensive cotton to establish fit across different wearers before relying on a pattern for everyday customer work. Keep that confidence specific to the styles, fabrics and body shapes tried. Silk and irreplaceable saree pieces call for a proven construction and a previous good fit for that wearer. A new fabric or unfamiliar variation can still warrant another trial.

The [physical-use rules](./02-requirements.md#one-cut-decision-two-drafting-methods) distinguish supervised trials, family cotton, everyday customer cotton and review of a particular precious piece. Software development can continue while a pattern is unqualified. Only recorded workshop evidence can expand its permitted use.

Trust also means discretion. Measurements, photographs and fitting notes belong to the private tailoring relationship. Keep only what helps with the work, ask before taking or sharing photos, and leave personal measurements off customer slips.

## 6. What stays outside the core

The assistant helps the tailor make clothes and run her own orders. It does not need to run a retail shop, manage stock and suppliers, process payments, keep formal accounts or coordinate a production team.

A future 3D preview could help a customer choose between necklines or sleeve styles once the underlying pattern has been proven in cloth. Its purpose would be to explain style, never to predict drape or replace a fitting. Guessing body measurements from photos, inventing pattern dimensions or automatically changing fit would undermine the product’s central promise.

## 7. How we will judge success

The first sign of success is **a repeat order the tailor completes independently, using a previous fitting to make a better decision**. Compare the experience with her current practice, including time spent measuring, printing, assembling, marking and correcting. A quicker drawing is of little value if it adds more work at the cutting table.

| Question                                           | Evidence worth looking for                                                                                                                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Has it earned a place in her working day?          | She chooses it over a parallel notebook for eight consecutive weeks of real orders after the first successful cotton trials. She can account for promised dates, customer property and money still due.                                  |
| Is drafting helping without putting cloth at risk? | Across at least 15 garments made from the first trialled pattern, at least 80% need no pattern change, none need a re-cut and no customer cloth is ruined. Count failed attempts, unsupported cases and help needed alongside successes. |
| Is it worth offering to others?                    | Independent tailors return to it, complete real garments without coaching, and succeed even without a printer. Some pay to keep using it, and the time needed to support them is sustainable.                                            |

These are [evaluation targets](./02-requirements.md#5-success-criteria-and-boundaries) for real use, not development tasks, cut permissions, results or guarantees. Assessing demand from other shops is a future business decision, not a reason to add subscriptions or staff accounts now. If the order book proves useful but drafting falls short, keep the order book and narrow the drafting scope. If the product works well for one household but not for other shops, **a dependable private assistant is a successful outcome in its own right.**
