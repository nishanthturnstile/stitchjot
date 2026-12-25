# 04 · Physical validation guide

**REQ-012, 014, 020–026 · T021–T032.** Use this guide at the cutting table. It governs physical qualification only; its procedures are not development tasks or prerequisites for implementing software. A _toile_ is a trial garment made in inexpensive cloth. The first question is whether the actual marks match the drawing. The second is whether a sewn garment works for its wearer. Neither a screen preview nor a passing automated test answers both.

**Starting state: no generated construction has been physically qualified.** Thresholds are provisional workshop decisions for private use, not a public fit guarantee. A failure restricts the affected method or route, not recording ordinary orders or the tailor’s independent hand drafting.

## 1. Prepare the trial

- The tailor identifies her most frequent construction from 20–30 recent orders. Observe three intakes and one cut. Record her words for shoulder, waist, hem and slit origin, tape ticks, dart layout, openings, patti, fabrics, device and usual paper or chalk method. Use the [blank intake sheet](./01-measurement-specification.md#10-intake-worksheet). Choose one style; normally a darted blouse in plain woven cotton.
- Name the tailor and experienced fitter responsible for judging each result. Use consenting adult volunteers, coded records and low-cost materials. Get separate permission for any photos. Keep filled records and images in the private workspace, never the repository. Do not risk customer cloth in unqualified trials.
- Compare tape against a rigid ruler. Two people independently repeat critical readings on the same marked landmarks, removing the tape between attempts. Resolve disagreements using the [repeat policy](./01-measurement-specification.md#3-one-repeat-and-staleness-policy). If the operator uses a different landmark, fix the definition rather than averaging methods.
- Measure a well-liked, fastened reference garment without stretching it. Record any alterations and the support used when worn. Compare front/back, lengths, finished rounds, shoulder, openings and seam walks with the intended draft. A familiar garment is a comparison, not proof a different style will fit.
- Identify the trial scope: construction and variation, recipe and rule versions, material and preparation, tested body range, transfer route and specific drawing. Record every attempt, including refusal, assistance, failed transfer and re-cut. A trial creates no customer charge or production cut.

## 2. Permitted use

Apply these cumulative limits from the [core requirements](../core/02-requirements.md#one-cut-decision-two-drafting-methods). An individual drawing still needs its own current approval and verified transfer. Separate a method’s evidence from the wearer’s prior fit.

| Level                      | Evidence required                                                                                                                                    | What is allowed next                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R0 · Untested              | Digital checks only. An unresolved blocker prevents even transfer approval.                                                                          | Inspect; after drawing approval test on paper only.                                                                                                          |
| R1 · Paper checked         | Full-size paper transfer, folded darts, closed dimensions and seam checks pass for this scope.                                                       | Supervised toiles in inexpensive cotton. No customer fabric.                                                                                                 |
| R2 · Cotton trials         | Three different wearers spanning small, medium and plus sizes pass §4, each with at most one correction and a verified final fit.                    | Low-risk family cotton within the tested range. Begin workshop trials of the next construction only after this checkpoint. Its software can be built sooner. |
| R3 · Everyday cotton       | R2 plus supervised evidence on ≥10 distinct wearers or ≥15 garments, ≥80% of garments needing no pattern change, no re-cut and alterations recorded. | Everyday customer cotton within demonstrated scope, subject to that item’s own checks.                                                                       |
| R4 · Precious cloth review | R3 plus this wearer’s prior good fit, relevant material and style evidence and explicit tailor review.                                               | Consider this particular job. No blanket release for silk, rare fabric or saree blouse pieces.                                                               |

A new version, fabric behaviour, untested style or body outside the demonstrated range requires fresh evidence. Do not transfer a pass from straight grain to bias, plain to patti, straight top to flare, one marking route to another or one wearer to someone sharing a phone. Retain the old evidence for the old scope. A new print profile needs calibration again; it does not rewrite past fitting results.

## 3. Paper and marking tests

Use the [transfer specification](./03-pattern-transfer-specification.md) and the saved approved revision. First attempt the normal workflow without coaching, then record any help needed.

| Check         | Pass condition or response                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Printed route | [A4 calibration sheet](./assets/a4-calibration-sheet.pdf) printed at actual size. Both 100 mm axes within 99.5–100.5 mm, assembled 500 mm span within 498–502 mm. All intended pages, no mixed versions or clipped marks.                                                                                                                                                                                                                                           |
| Guided route  | Plot the neckline, armhole and cap, or pant crotch as applicable, twice on paper. Overlay each attempt on an independently checked master, align baselines without stretching, compare at endpoints, tight turns and every 10–20 mm. Record maximum local deviation, not just average length. Provisional experienced-marker target ≤3 mm plus tailor acceptance. Record the beginner’s result independently; do not grant a route on someone else’s success alone. |
| Both routes   | Check front/back, left/right, folds, grain, notches, allowances, whole cut contours, opening direction and piece quantities including strips and lining. Physically lay the pieces over the actual usable width.                                                                                                                                                                                                                                                    |
| Fold and walk | Fold and pin darts as sewn; compare legs. Walk mating stitch lines together between corresponding notches, accounting for deliberate feed. Suggested paper limits: dart legs within 2 mm, paired seam residual within 3 mm, total sleeve excess within 5 mm of plan and closed waist within 5 mm of target. These do not relax the stricter [digital checks](./02-pattern-engine-specification.md#3-calculation-and-independent-checks).                            |

If scale fails, check settings, reprint and remeasure. If only one curve fails, isolate plotting, rounding or frame error. If paper discrepancies persist, return to the method. Never trim one seam to hide another’s error. A printerless route can use a verified paper master without a home printer.

## 4. Sew, fit and decide

Use conditioned plain woven cotton, mark stitch lines and balance points, baste the relevant seams, close the intended opening and measure the resulting garment. Confirm the planned total room and the actual finish. Record planned, actual and signed difference for every relevant dimension.

| Observation                                       | Provisional pass                                                                                                                                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Applicable bust, waist, blouse hem and hip rounds | Absolute difference from finished target ≤8 mm. Compare with finished size, not the bare body.                                                                                                                         |
| Applicable lengths                                | Absolute difference ≤5 mm. Compare from the same origin, including any band exactly once.                                                                                                                              |
| Balance and openings                              | Inspect tilt, pull, twisting, gape and puckers. Trial guides: side seam within 10 mm of intended hem position; shoulder placement and neck gap within 5 mm where applicable. Check actual head, hand and foot passage. |
| Movement                                          | Wearer can breathe deeply and sit comfortably. For tops, reach forward and raise both arms. For bottoms, sit, squat and step without restriction. Stop on discomfort, even when the numbers pass.                      |
| Wearer decision                                   | Ask “Would you wear it like this?” Record what she would keep or change. A numerical pass cannot overrule her answer.                                                                                                  |

**If a trial fails:** locate the cause before changing the pattern. Check measuring method, transfer scale and stitch placement first. Distinguish a fabric problem, sewing error, body change, drafting error and preference. Change one factor, record the reason, make a new revision if geometry changes, repeat affected paper checks and refit. Keep original and corrected outcomes. More than one correction for a wearer misses the R2 target; revise and retest rather than removing failures. A true re-cut is never an edit to an old cut.

### Focused trials when upper-body fit is unresolved

Use comparable cheap test pieces, assisted by the fitter. These are controlled comparisons, not new defaults or an instruction to use an unsupported drawing on a customer.

1. Compare underarm clearances on the same wearer within the selected trial envelope. Observe lift, pressure and garment displacement.
2. Compare repeated loop and depth readings from two operators. Confirm the normal loop is snug, arm lowered, no inserted finger. Do not mix alternate protocols in the approved readings.
3. Hold the armhole fixed and vary cap excess within the cloth-specific trial range. Record puckering independently from mobility.
4. Compare a lower and higher cap with the same biceps target. Inspect drag lines, sleeve pitch and reach.
5. Compare a trusted front/back balance with the measured front-arc allocation. Check side hang on a fuller bust; do not force equal quarters.
6. Repeat the chosen construction across the remaining size range. Do not assume a fixed extra depth scales to every wearer.

For pants, check rise and seat in sitting and squatting, waistband passage and leg twist. For kameez and A-line, check the slit or unslit hip, flare, walking room and hem balance. Record a route failure separately from a method failure.

## 5. Record and review

Copy this **blank** form into a private trial record. Use one attempt ID per try and a stable garment ID for repeat fittings of the same piece. A refusal may have no drawing yet.

```text
Attempt / date / garment code:                 Wearer code / consent:
Tailor / fitter:                              Assisted? Time:
Construction / variation / method version:     Fabric lot / preparation:
Drawing + approval IDs (if any):              Body range / tested scope:
Route / profile / output ID:                  Prior attempt:
Paper axes X, Y / assembled span:             Curve deviations 1, 2:
Darts / seam walk / marks / layout:           Pass / fail / not applicable:
Dimension + origin | target | actual | difference | result
Movement / comfort / wearer acceptance:
Refusal or issue | cause | action | signed change | re-cut? extra cloth?
Correction count / new revision / refit result:
Evidence level before / after:                Next permitted use / reviewer:
```

Count distinct wearers and garments separately. Do not count a refit as a new garment or a corrected garment as unchanged. Show all attempts, refusals, help, failed transfers and pending outcomes alongside the denominator; no cherry-picking successful pieces. Example: 12 unchanged of 15 garments is 80%. A single re-cut still fails the no-re-cut condition.

After the **first R2** trial set, track eight consecutive weeks of real use. Assess the first tested method separately: at least 15 garments, ≥80% without pattern change, no re-cut and no ruined customer cloth. For printing, monitor at least ten real prints within 1 mm over 100 mm; this trend measure never replaces §3 calibration. Insufficient volume is pending evidence, not permission to pool styles. Compare end-to-end time and effort with the old process. None of these small samples establishes a public fit guarantee.
