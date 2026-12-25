# 03 · Pattern transfer specification

**REQ-020–022, 028 · T025–T028, T034.** The print and chalk guides reproduce the same approved, full-size [pattern document](./02-pattern-engine-specification.md#2-shared-drawing-contract). They never generate a second cut outline. A transfer is evidence about reproducing one drawing, not evidence that the garment fits.

## 1. Choose and identify the route

| Situation                                        | Route                                    | What the tailor verifies                                                                                 |
| ------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Small pieces or a reusable paper master          | Calibrated, tiled A4 PDF                 | Scale, page set, alignment, assembly span and marks                                                      |
| Long panels, no printer or normal chalk workflow | Guided marking from the approved drawing | Reference frame, points, contours, distances and diagonals                                               |
| Tailor uses her own independent method           | Hand-drafted cut under REQ-012           | Her measured basis or available approved sample and her own markings. No generated revision is invented. |

A guided chalk copy is **generated work**. Changing its label to “manual” cannot bypass a blocked drawing. Both generated routes require a current approval, matching item and snapshot, compatible reader and verified stored drawing. For untested methods, allow the paper test first; withhold cloth use until the [physical-use decision](./04-physical-validation-guide.md#2-permitted-use) permits it.

Create a transfer record tied to workspace, item, revision, approval, drawing fingerprint, method and material, route, output version, date and reviewer. Include profile or frame settings, actual readings, failures and result. A new print, a download or a swipe through all marking steps is **not** confirmation. Recheck eligibility at the actual cut.

## 2. A4 calibration

Use the [one-page calibration sheet](./assets/a4-calibration-sheet.pdf) before printing a pattern. It is a measuring aid, not a garment template. It cannot establish the long-span assembly check by itself.

1. Record printer, paper, tray, viewer/driver, orientation, margins and scale. Select A4 portrait, single-sided, **Actual size / 100%**. Disable fit, shrink, borderless enlargement and double-sided printing. Use the generated PDF rather than printing a browser view. PDF print preferences are hints, not proof.
2. For a new setup, print three samples. With a rigid ruler check both axes of the 100 mm square and the separate 4″ square (101.6 mm, not 100). Compare the 180 mm and 200 mm rulers and diagonals. A nominal 100 mm square has a 141.42 mm diagonal. Record the outermost complete margin probe on **each** edge: 3, 5, 7 or 10 mm. If all clip on an edge, increase the margin and recheck.
3. Require **99.5–100.5 mm inclusive in both axes**. Diagnose inconsistent repeats, skew or clipping before applying compensation. Never accept a correct horizontal scale alone. Wrong paper size or “fit to page” calls for fixing the print settings, not changing the pattern.
4. For stable residual linear error only, trial a profile correction from an uncompensated sheet: `kx = 180 / measuredHorizontalMm`, `ky = 200 / measuredVerticalMm`. Example: 178.2 and 198 give about 1.010101 on each axis. Regenerate the calibration controls and output together and remeasure. Never stack the same factor twice. If the corrected result fails, stop that profile.
5. Assemble a separate known 500 mm reference across tile boundaries and require **498–502 mm**. For small pieces, use a dedicated multi-page control rather than stretching the garment. Recheck the reference on subsequent print sets. A changed printer, viewer, paper, orientation, scaling or driver invalidates that profile’s proof.

## 3. Tile geometry and assembly

All calculations use the saved cut paths, holes and marks, not a screen capture. A4 portrait is 210 × 297 mm. Start with 10 mm safe margins per edge and 10 mm overlap. Increase margins for the actual printer and reserve space for any labels that would cover geometry. Use distinct plans for each necessary template; label the actual number and hand of fabric copies.

Compute each corrected page in one coordinate frame. Apply any profile factors to the pattern coordinates relative to the piece origin **before** sizing the tile grid. Leave sheet size and printer margins in page units. Include stroke extents, marks, labels and padding (start with 5 mm on each side) in the final bounds. Do not rotate a pattern relative to its grain when fitting it to cloth.

```text
tileW = pageW − left − right           tileH = pageH − top − bottom
stepX = tileW − overlap                stepY = tileH − overlap
count(span, tile, step) = 1 + ceil(max(0, span − tile) / step)
cols = count(paddedWidth, tileW, stepX)
rows = count(paddedHeight, tileH, stepY)
origin(c,r) = (paddedMinX + c × stepX, paddedMinY + r × stepY)
pagePoint = (left + X − originX, top + Y − originY)
points = mm × 72 / 25.4
```

Require positive finite spans and `0 < overlap < min(tileW, tileH)`. Indices are zero-based internally. Use a consistent precision at exact boundaries. The point above is top-left/y-down. For a raw PDF bottom-left convention convert y to `pageH − pageY` before conversion to points; do **not** invert y a second time in a top-left drawing API. Clip to the printable rectangle. A 100 mm segment is 283.4646 points before profile compensation.

**Boundary cases:** with 10 mm margins and overlap, tiles are 190 × 277 and strides 180 × 267. Already-padded widths 185 and 190 take one column, 191 and 370 take two, 371 takes three. A 371 × 545 mm padded piece needs 3 × 3 = 9 pages, excluding the cover. Keep the interior page even if no line crosses it. Do not use a fixed page estimate per garment.

**Assembly convention:** print a cover with a scale square, counts, piece map and orientation. Each page carries a short non-identifying revision code, piece, row/column, trim lines and paired marks. Use one convention throughout: trim the incoming sheet at its **left and top printable boundaries** where neighbours exist, lay it over the preceding sheet’s overlap and align matching marks. Do not alternate boundary and midpoint trimming. Join rows left to right, then top to bottom. Tape only after marks and crossing lines agree. Never align raw paper edges or stretch paper to close gaps.

### Independent verification

- Recompute the expected occupied rectangle of cells and adjacency pairs from the original bounds, not the exporter’s manifest. A complete 3 × 3 piece has 9 distinct cells and 12 neighbour pairs. Removing the middle cell and its manifest entry must still fail.
- Check page dimensions, transforms, clipping, revision identity and every internal mark. Parse and reassemble rendered, clipped pages with an independent reader in tests. Compare the reconstructed contours, fold, grain, darts and notches with the original, accounting for profile factors. Compare geometry rather than timestamped PDF bytes.
- Reject a duplicate replacing a missing page, an offset clip, a wrong piece, an orphan registration mark and a mixed revision. If export fails or the worker stops, discard partial output and retry the same saved drawing. The tailor must still verify the physical page inventory, square, cross-page span and assembled curves. Reprint the affected complete piece if uncertain.

## 4. Guided marking without printing

Start on paper for an unproven method. Once permitted, prepare and condition the actual cloth and lining. Confirm usable width, grain, direction, fold, mirrored copies, border placement and enough space for the full cut outline. Obtain permission before detaching a saree piece or substituting material.

1. Show one piece and one operation at a time. Select the named origin and square the horizontal and vertical baselines with an L-square. Use the named side rather than assuming every centre is a fold. Show x/y distances in the tailor’s unit and highlight the same point in Studio.
2. Measure from the original baselines, not from the last rounded point. Check a diagonal independently: offsets 120 and 160 mm require 200 mm. If the frame fails, re-square before plotting the curve.
3. Place endpoints, joins, notches, darts, turning points and straight runs first. For a curve of arc length L, start with `N = max(4, round(L / 25 mm))` intervals, with samples at `sᵢ = iL/N` for i = 0…N. Walk the curve, not its chord. Add stations near tight turns or when reconstruction fails.
4. At an interior station try snapping the faster-changing axis to a clean half-inch or 10 mm tick. Solve for the actual curve crossing on that local branch and display the perpendicular offset. Preserve station order; fall back to unsnapped coordinates if ambiguous. Never shift an endpoint or notch to a convenient tick.
5. Retain full precision internally. Offer 1 mm or ¹⁄₁₆″ readings where supported. If the tape has only ⅛″ ticks, show the coarser rounding (up to 1.5875 mm per coordinate) and verify the resulting contour. Use consistent rounding for mating points. Avoid duplicate points but retain all structural marks.
6. Join marks with the appropriate ruler. Compare endpoints, tangents, deepest point, diagonal, tape-on-edge length and local shape. A correct total length can hide a distorted curve. Mark the separate stitch and cut paths from the saved drawing, including hem turns and reserve. Never add the allowance again.
7. Verify every required piece, copy and hand. A failed check identifies where to restart. If the contour cannot be reproduced, offer a verified paper transfer or have the tailor use her own independent method. Do not authorise the generated cut.

For route qualification, mark each relevant curve twice and overlay both on a trusted master. Record local deviations, assistance, time and the tailor’s own result. The provisional experienced-marker target is ≤3 mm maximum deviation with the tailor’s acceptance. This is not an accuracy claim for a beginner. See the [workshop procedure](./04-physical-validation-guide.md#3-paper-and-marking-tests).

## 5. Fabric and release checks

For the optional estimator, use all physical copies and actual material lots. Model folds, mirrored pairs, one-way designs, nap, borders, shrinkage and usable width. Half a shape on a fold is not two independent full pieces. Project the transformed cut outline onto the width axis and compare its maximum minus minimum with continuous usable width. A longer roll cannot rescue an over-wide piece. For unwashed cloth with measured length shrinkage s, a candidate purchase length is `conditionedNeed / (1 − s)` for `0 ≤ s < 1`; do not apply shrinkage twice. Keep estimates advisory.

**Invalidate and retry:** any changed approval, material basis or output geometry requires a fresh transfer. A different print profile invalidates print proof only. Store the failure rather than overwriting a previous result. Transfer success never advances production stage. At cut time recheck [all common and generated conditions](../core/02-requirements.md#one-cut-decision-two-drafting-methods).
