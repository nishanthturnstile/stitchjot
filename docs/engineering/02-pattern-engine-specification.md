# 02 · Pattern engine specification

**PatternDocument v2 · REQ-017–026 · T021–T032.** An order can exist without a draft. A generated drawing is an inspectable proposal. Its approval permits a paper or marking check, not the use of customer cloth.

Use the [measurement specification](./01-measurement-specification.md) for input definitions, the [architecture](../core/03-architecture-and-tech-stack.md#6-measurements-drafts-and-physical-cuts) for persistence and authorisation, [transfer](./03-pattern-transfer-specification.md) for output and [physical validation](./04-physical-validation-guide.md) for allowed use. This document defines the shared drawing and construction checks. **No method has passed a physical trial yet.** Numeric construction seeds below are hypotheses to compare against a trusted master, not general drafting standards.

## 1. Request, result and ownership

Implement the first choice as one complete journey, normally a darted blouse. Use the same pure calculations in a browser worker and on the server. Inputs include no client name, phone number, image or clock. Let the caller supply the reference date and policy for resolving measurements. A preview must not write a cut, an approval or a fit adjustment.

| Record | Required content |
| --- | --- |
| `DraftRequest` | Stable recipe ID and version, body or supported sample route, qualified input keys, resolved options and defaults, accepted fit deltas with sources, explicit edits and reasons. |
| Input | Dictionary ID plus side, view, level and method where applicable; body/sample/design basis, original observations and units, source/date, chosen or measured status, resolved mm, sample ID where relevant. Preserve raw readings and how they were resolved in the snapshot. |
| `DraftOutcome` | Either a complete document or a refusal with rule ID, explanation and named fields to revisit. Preserve a refusal for evaluation; never return a partially drawable cutting template. |
| `RuleSet` | Separately versioned recipe rules, required keys per route, supported material and option combinations, tolerance ceilings, mandatory versus optional checks, explanations and exclusions. A document cannot relax its own rules. |
| `PatternRevision` | Per-item immutable snapshot, request, parent, method, engine/build, dictionary, rule, contract and hash versions; document, fingerprints, findings and omissions. An approval is a separate record referring to this exact revision. |

**Resolve one target per finished dimension.** Body → measured size + approved total ease. Sample → finished measurement + explicit agreed alteration, normally zero. Design → agreed finished size. Each delta enters exactly once. Do not add wearing ease to a sample, mistake overlap for girth or include inlay in a finished size. Example: body bust 914.4 mm and finished sample 952.5 mm describe a 38.1 mm difference. A request to copy the sample targets **952.5**, not 990.6 mm.

Check freshness and repeat results again using [§3 of the measurement specification](./01-measurement-specification.md#3-one-repeat-and-staleness-policy). In a disputed triple, validate the confirmed agreeing pair and the median of all three, not the spread or mean of all three. A confirmed unusual proportion may be legitimate even if the selected method cannot accommodate it. Refuse the method, not the wearer.

## 2. Shared drawing contract

Lengths are millimetres. In a piece’s face-up frame, x increases right, y down. Outer contours run clockwise on screen, holes counter-clockwise. Use double precision internally; publish coordinates once to 0.001 mm, normalise negative zero, then validate the published result. Reject non-finite coordinates, duplicate identifiers and dangling references. Omit missing optional fields rather than inventing zeroes.

| Element | What every producer and reader must agree on |
| --- | --- |
| Document | `contract`, `recipeId`, required reader features (`needs`), explicit exclusions (`omits`), targets, solver adjustments, materials, pieces, instances, joins and finished-size check paths. Unknown required feature or incompatible contract blocks transfer. |
| Piece | Stable ID and label; half or full shape; closed stitch outline, engine-produced cut path and holes; named points, internal lines, darts, notches, closure marks, grain, quantity, orientation, material and marking frame. |
| Edge | Ordered lines or cubic Béziers with stable IDs, roles, endpoints, controls, walked lengths, finish, seam and inlay. A fold has zero cutting allowance. Distinguish a cutout from an internal marking. |
| Material and instance | Main cloth, lining, interfacing or binding; direction, permitted rotation and grain. A mirrored pair needs both hands. One back cut on a fold counts as **one cloth piece** with two reflected garment instances. Never assume asymmetry can be mirrored. |
| Dart and notch | Tip, paired legs, mouth, pressed direction and retained cap. Locate a notch by edge and walked distance; include its stitch and cut positions. A mark is not permission to snip. |
| Frame | Named origin, orthogonal baselines, diagonals with expected distances and tolerances, placement labels and dependencies. A named Studio point must identify the same physical point on paper and chalk guides. |
| Join | Receiving spans A, fed spans B, ordered matching pins, operation (stitch, close dart, lap or closure), intended feed per interval and assembly prerequisites. Reverse a span by reversing its distances. |
| Check path | Ordered instance/path spans measured along the **sewn** route. Skip closed dart mouths and duplicate overlap. Multiply a centre-to-centre half route by two only for confirmed symmetry. |
| Adjustment | Parameter, starting value, allowed interval, attempts, residuals, selected value and rule. Never replace a measured value to make a calculation work. |

A path span is `(instance, path, fromMm, toMm)`. Distances follow the curve, not its chord. Verify each interval between successive pins, including the endpoints. For walked lengths A and B, the expected B is A for equal seams, A + planned excess for ease, A × ratio for gathers or A + take-up for a pleat. Compare residuals with the independent rule ceiling. An apparent zero total difference can hide two displaced notches.

## 3. Calculation and independent checks

1. **Construct the net stitch graph.** Resolve centre lines, anatomical landmarks, grain and openings first. Construct curves and internal marks. A seam walk means measuring along the final sewn path between matching landmarks.
2. **Solve bounded constraints.** Subdivide cubics adaptively; target ≤0.02 mm numerical walk uncertainty per seam. For a monotonic scalar constraint, check both interval ends and bracket a root before bisection. If unbracketed, non-finite, outside the construction domain or still outside tolerance at the iteration limit, refuse with the unresolved inputs. Do not silently switch designs.
3. **True the pattern.** Temporarily close darts and align matching edges. Smooth transitions, preserve balance marks, then reopen. Recompute dependent paths after every change; a neck or dart edit may alter shoulder, armhole, sleeve, facing and closure.
4. **Create cut paths once.** For a clockwise outer edge with tangent (dx,dy), outward normal is (dy,−dx) divided by its length. Offset by seam + inlay, not by an arbitrary translation of cubic control points. Respect hole orientation and check that offsets extend away from material. Handle corners, dart caps, reflected turn-ups and changing allowances. Reject crossings, backtracking, collapsed holes, detached loops and inadequate short-edge margins. Use an independent offset comparison in tests.
5. **Publish, then remeasure.** Derive actual closed sizes, widths, clearances, grain and joins from geometry, never from stored lengths alone. Require every target to have an independent check. Reject a check comparing a value with itself, even under different labels. Record the observed value, expected band, affected IDs, consequence and next action.

| Report | Decision |
| --- | --- |
| Required check failed, unavailable or unsupported | Block approval and transfer. Permit saving observations and viewing the reason. |
| Warning or unavailable optional check | Show the limitation, require explicit acknowledgement of the individual findings, then allow drawing approval only if nothing blocks. |
| All applicable checks passed | Report “Seam lengths and outlines checked. Fit not tested.” Physical-use limits still apply. |

Use 0.25 mm maximum difference between sewn dart legs. For the trial blouse compare closed bust, hem, shoulder pair, side pair and sleeve dimensions with their targets within 1 mm. Check sleeve planned differential within 0.5 mm per matching interval. These are digital tolerances, not allowances for paper or sewing error. Do not inherit an old exemption for a short S-bend at the front side seam: straighten, re-walk the back and inspect before trial.

## 4. Common upper body and sleeve

Use natural high shoulder point (HPS) level as y = 0 and centre front/back as x = 0 in each symmetric half. Keep the natural neck point distinct from a styled shoulder root. Start with `tip = (projected shoulder span / 2, measured drop)`. Check against the independently measured shoulder seam. Place the styled root on the shoulder line at the requested half neck width, retaining the original depth datum. A round neck starts horizontally at centre and meets the shoulder normally; a V or square neck has intentional corners. Test remaining shoulder material, coverage and head passage. Do not prescribe a fixed deep-neck reduction.

**Armhole.** Start each underarm at its own measured card depth + 35 mm provisional clearance. Use front and back crease widths at their recorded levels to locate the intermediate curve points. Join shoulder to pitch point and pitch to underarm with tangent-continuous cubics. Re-walk both sides after closing darts. Adjust clearance only inside the [measurement trial bands](./01-measurement-specification.md#6-derived-register-and-draft-obligations). For a body route compare the sum to the actual one-arm loop. A compatible sample uses its own front/back sewn walks, provisionally within 3 mm each for the blouse, and still needs the required body checks. Stop rather than force an undersized armhole.

**Set-in sleeve trial construction.** Fix the unfolded biceps width W to the confirmed upper-arm target. Let F and B be the closed front/back armhole walks and E the selected fabric-specific cap ease. Front and back cap targets are `F + λE` and `B + (1−λ)E`, with λ = 0.45 a trial split only. A copied finished sleeve cap already contains its excess. Do not add it again.

- Candidate half cap, crown to underarm: scale normalised x by signed half-span (front negative, back positive) and y by height h. First cubic: (0,0), (.29,0), (.40,.21), (.55,.49). Second: (.55,.49), (.70,.77), (.79,1), (1,1).
- For each candidate h solve the two widths independently to their target walks. Solve for h so their sum equals W. A positive-height solution needs W less than the total target walk. Reject unbracketed, implausible pitch or insufficient sleeve length. The shoulder mark need not be the geometric centre.
- Match pins by walked distance from each underarm, with no ease below pitch. Distribute planned excess only over the declared upper intervals. Recheck front and back independently, arm movement, sleeve-end round and hand passage where applicable. No universal cap excess fits every fabric.

## 5. Revisions and reproducibility

The browser requests a preview with item, basis version and request ID; discard stale replies. On save the server reconstructs the request from authorised sources and repeats the calculation. A mismatch requires review, not a silent redraw. Recheck source versions in the commit transaction. Preserve snapshots, results and approvals separately as described in the [write protocol](../core/03-architecture-and-tech-stack.md#the-write-protocol).

- Use a versioned canonical representation. Sort object keys, sort input observations by unique qualified key, preserve semantic arrays such as edges in order. Hash the resolved request without free-text edit commentary. Keep source facts, accepted changes and the exact recipe, validator, engine and build versions alongside it.
- For the v2 `sha256-um-1` output fingerprint, map the published numeric fields to integers by rounding each multiplied by 1,000, use canonical compact JSON and SHA-256 over UTF-8. This encoding scales numeric fields for comparison; it does not change their semantic units. Never hash database JSON formatting, SVG strings or PDF timestamps as the drawing identity.
- For history, load the saved drawing. Compare by stable IDs, added/removed pieces, moved points, length deltas and shape overlays. A new method producing a different shape is a comparison, not corruption. If stored geometry fails its own integrity check, withhold transfer and investigate recovery.
- Changing a source, wearer, design, material, allowance, rule or accepted fit adjustment requires fresh review and transfer for new work. A profile change invalidates the affected transfer only. Money or a note does not redraw anything. A previous physical cut never moves to a new snapshot.

## 6. Garment-specific construction and checks

Use the [input matrix](./01-measurement-specification.md#requirement-matrix) and confirmed fit targets, not fixed proportions alone. All example coefficients below are provisional seeds for paper comparison. The release must declare what it supports. Where data or a tested construction is missing, keep the order available for hand drafting. Never substitute another style.

### REQ-023 · Darted saree blouse

1. For a symmetric body with measured full bust B, front arc BF and total approved ease E, front half = `BF/2 + E/4` and back half = `(B−BF)/2 + E/4` for equal ease allocation. Apply the same principle at the actual hem using its own arcs. Example: B = 920, BF = 490 and E = 32 give 253 and 223 mm; twice their sum is 952 mm. Preserve the total when adjusting the front/back share. Do not quarter the raw bust blindly.
2. Mark the bust point with half apex spacing and the developed apex depth. Compare developed lengths after accounting for underarm depths. A candidate side intake is `(front length − front depth) − (back length − back depth)`. Do not force a positive dart if this is non-positive or the wearer's posture needs another block. Partition remaining bust-to-hem suppression into side shaping and hem darts; confirm allocation against the tailor’s master.
3. For a symmetric side dart with intake d, tip T and front half target G, one trial sets T 25 mm lateral to the apex, r = d/2, mouth x = `T.x + sqrt((G−T.x)²−r²)`, and y = `T.y ± r`. Require `G−T.x > r` and sufficient separation from the underarm. True both legs and close before comparing. At the hem solve the outer endpoint so the two closed hem segments total the half target. Match the front and back sides independently above and below the balance mark.
4. For the chosen multi-dart layout, transfer the construction wedge **angle about the anatomical apex**, not mouth width about a shortened tip. Split shares must be non-negative and sum to one. At radius R the corresponding mouth is `2R sin(angle/2)`. Rotate affected points, controls and marks together, shorten tips only after transfer, close and true again. A centre-front dart cannot open into an uninterrupted fold. Move colliding pitch notches on both mating pieces. Keep the folded cap fabric; do not cut a slit to the tip.
5. For front hooks, expect paired fronts, a back on fold, mirrored sleeves and applicable strips, binding and lining. Reverse the centre-opening topology for back hooks. Exclude extension overlap from the finished round. Example trial side allowance is 10 mm seam + 15 mm letting-out reserve = 25 mm total, not 35. A turned facing differs from a raw bound edge.
6. Check closed bust and hem against inhaled and seated measurements respectively, with the provisional 5 mm minimum clearance. Check shoulder retention, sleeve range and opening. Cross-cut grain and a shaped patti require separate paper and cloth trials. Never convert a plain multi-dart result into permission for princess, padded or cup work.

### REQ-024 · Straight pant

- Work from the actual tie line. Set the rise level from seated depth plus agreed vertical ease. The independent through-crotch target is measured curved length plus approved through ease; these two adjustments are not interchangeable. Include the band traversals once at each end.
- For a symmetric trial with hip round H and approved hip ease E, start panel widths at `(H+E)/4 − 10` front and `(H+E)/4 + 10` back. Candidate fork extensions are `H/20 + 5` and `H/10 + 10` respectively. They are starting geometry, not proof of fit. Place the crease and knee, then distribute the agreed full one-leg knee and hem widths between the front and back panels. Keep grain and hem direction explicit.
- Solve back rise or seat extension within declared limits to match the sum of the actual centre-seam walks while holding tie, hip and depth constraints. Rebalance inseams and side seams; stop if a residual exceeds 1 mm on the through route. Seat fit and front/back distribution still require sitting and squatting trials.
- Draw every fitted waist dart and measure after closure. For pull-on trousers verify that the fully opened waist passes the hip; check thigh, bent knee and heel entry. No automatic palazzo or gathered churidar conversion.

### REQ-025 · Straight kameez

Start from the upper construction in §4. Place the back waist at `nape_drop + waist_length_back` and the hip at that level plus `waist_to_hip_side`. Use the measured front balance separately. Allocate confirmed finished rounds by compatible arcs or a tested distribution, not a default for an unsupported body. Shape the side through waist and hip with continuous tangents. If a bust dart is needed, construct equal-radius mouth points, close and recheck the actual sewn sides. An unmatched dart is a refusal.

Convert a hem-up slit only when the hem and slit reference share the same vertical side frame: `slitTopY = sideHemY − hemUpLength`. Check against hip level and actual hem. Do not subtract a vertical slit from a length walked over the bust. Verify shoulder, sleeve, neckline entry, slit reinforcement marks and sweep.

### REQ-026 · A-line kurti

Use the tested straight upper block only where unchanged. Allocate the confirmed hem sweep across panels; a quarter-width increase f adds 4f to the full sweep only for four equal quarters. For a vertical drop L and lateral shift f, `hypot(L,f) − L` is the extra straight-side length, not a universal amount to trim. True the hem by walking the actual side and matching both pieces. Recheck hip clearance even without slits, grain, finished length and available width including allowances. Never scale down a panel to make it fit.

## 7. Regression cases for the first implementation

| Perturbation | Required result |
| --- | --- |
| Shift matching sleeve pins 6 mm while preserving total length | At least one local interval fails. |
| Move one dart leg 0.4 mm from equality; omit a pant waist dart | Both fail independently, including a finished waist comparison. |
| Armhole below the body loop; sample receives wearing ease twice | Block each and name the faulty route. |
| Change through-crotch 700 → 720 mm at fixed other inputs | Achieved path increases by 20 ± 2 mm or the second draft refuses. A changed label alone fails. |
| Increase a side reserve until an offset crosses or turns back; duplicate a right front instead of mirroring | Refuse invalid contours or the wrong instance inventory. |
| Change a neckline after printing, then submit the old transfer | History remains visible; no new cut from the stale proof. |
| Run the same 100 fixed requests in the browser worker and on the deployed server (Bun) | Compare published geometry, fingerprints, refusals and findings. Include boundary and unsupported cases. No fixture proves physical fit. |

For automatic drafting, a passing drawing now goes to [transfer](./03-pattern-transfer-specification.md), then [physical validation](./04-physical-validation-guide.md). The optional estimator and 3D view consume the document but cannot issue evidence, increase permission or alter geometry.
