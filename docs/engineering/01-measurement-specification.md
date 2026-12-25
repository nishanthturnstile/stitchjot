# 01 · Measurement specification

**Owner of measurement definitions · measurements-v1 · REQ-009–011, 014, 017–026 · T012–T015 and T021 onward.**

Use this specification for adult women’s woven garments. It defines what a tape reading means, when it may be reused and what each garment needs. The [requirements](../core/02-requirements.md#one-cut-decision-two-drafting-methods) own the cut decision. The [pattern engine](./02-pattern-engine-specification.md) owns drawn geometry; the [physical validation guide](./04-physical-validation-guide.md) owns workshop evidence. Numbers for repeatability, plausibility, freshness and ease are provisional workshop policies, not population limits or fit claims.

**Quick route:** choose the garment in [§2](#2-required-readings-by-garment), apply [repeat and freshness rules](#3-one-repeat-and-staleness-policy), look up the tape path in §§4–5, then evaluate §§6–7. Use the [intake worksheet](#10-intake-worksheet) to check the wording with the tailor.

## 1. What to record

|Category|Owner and meaning|How it may be used|
|---|---|---|
|**BODY**|A named wearer's dated session, not the payer or a mutable customer total. Snug measurements with no ease; the actual support, posture, side and level matter.|Use a compatible current observation plus approved ease once. A body measurement tied to a style level, e.g. blouse-end round, is still BODY.|
|**SAMPLE / ALAVU**|A particular finished garment, closed and laid flat without stretching, with date, garment ID, condition and “fits now?” answer. Record **what was measured**: flat, developed, or walked.|Use a confirmed finished quantity **as is**. No additional body/design ease. Never write a sample into BODY. Sample-in-hand, a photograph or a size label is not a measurement.|
|**DESIGN**|This item's chosen lengths, openings, fullness, neck and finish; preferences may be proposed again but must be accepted per item.|A finished target, not a fact about the body. Include fit, fabric and closure choices on the same revision. An agreed change from a sample is explicit, not automatic ease.|
|**DERIVED**|Computed dimensions and estimates on a particular draft revision. Store inputs, method, version and uncertainty (§6).|Never appear in dated BODY history as measured. Recompute on any dependency change; freeze when approved.|

**One value** = category + long ID + wearer/session or item/sample revision + side (`left`, `right`, `both`) + view/level where applicable. Save raw token, raw unit, full/half/quarter or actual path, exact converted mm, instrument increment, readings, observation date, recorder, protocol/version, support and confirmation. `both` means a complete span or whole loop, **not** the sum of two armholes, legs or sleeves. Mark reported, observed, copied, estimated, declined, unknown and not applicable distinctly; blank ≠ zero. Keep corrections as superseding records. Reuse by ID **and compatible protocol**, never simply by newest matching name. Freeze resolved values, source IDs, accepted targets, edits, clearance/ease, checks and versions per item at cutting; subsequent corrections create a new revision.

**Target selection:** one source per target. Choose `BODY + approved total ease`, `SAMPLE finished + explicit agreed alteration`, or `DESIGN finished`. The alteration defaults to zero, not a preset. Compare other readings as checks; if they disagree, ask which to honour. Do not sum alternatives. Seam/hem allowances and alteration reserves are added later to the stitch line, not to the measurement. Each suit item has its own readiness and target choices.

### Units and landmarks

* `mm = inches × 25.4 = cm × 10` exactly. Accept explicit inches, mixed fractions and glyphs through **⅛″ and ¹⁄₁₆″**, cm or mm; cloth/flare entered in m converts by ×1000. `1/8″ = 3.175 mm`, `1/16″ = 1.5875 mm`, `14 3/8″ = 365.125 mm`, `14 5/16″ = 363.5375 mm`. `0.25 cm = 2.5 mm`, **not** ⅛″. Preserve raw fractions or exact decimal/rational mm; round only for display. Show the original and the nearest selected inch fraction on confirmation. `36.2` is not “36 and two ticks”. Ask about ambiguous dash/tick notation, nails or girah; do not invent a conversion.
* A **round** is one full circumference; **width** is full side to side unless the ID says otherwise. Explicit confirmed halves of a symmetric full span may be doubled once and labelled converted. A quarter for drafting is not a tape reading. No automatic doubling of a sample flat width, one shoulder seam or an asymmetric half.
* With permission, mark **HPS** = natural neck/shoulder junction, shoulder tip at arm joint, nape at centre back neck base, **BP** = supported bust point, centre front/back and side reference lines midway under arms. Tie tapes at natural waist, intended trouser tie position and chosen blouse end. Keep tape flat and snug, do not compress, no inserted fingers. Use usual support/insert, comfortable posture and normal breathing unless specified. Measure over light fitted layers. Do not require undressing, photographs or disclosure of a medical condition.

## 2. Required readings by garment

Save incomplete work freely. The estimate columns permit a quote or labelled preview, never a cutting line. For a generated draft add all applicable checks in the last column and §§3–7. Report **measurements complete** separately from **drawing approved**, **transfer verified** and **permitted use**. Only the common cut decision can authorise use. A garment without a supported method remains orderable by hand.

### Required bundles (all IDs expanded here)

|Bundle|Fields|
|---|---|
|Upper estimate|`bust_full`, `shoulder_full`, `armhole_round`, `upper_arm_round`|
|Blouse estimate|Upper estimate + `blouse_hem_round`, `hps_to_apex`, `apex_to_apex`, **one of** `bust_upper` (plain/princess) or `underbust` (belted)|
|Neck and sleeve design|`front_neck_depth`, `back_neck_depth`, `neck_width`, `sleeve_length`, `sleeve_opening`|
|Measured upper|`armhole_depth` in front and back views, `shoulder_drop`, `shoulder_span_projected`, `shoulder_seam`, `neck_base_half_width`, `across_front`, `across_back` at stated levels, `arm_round_at_sleeve_end`. `armhole_round` remains mandatory.|
|Shaped blouse|Measured upper + `bust_upper`, `bust_front_arc`, `bust_upper_front_arc`, `blouse_hem_front_arc`, `apex_developed_depth`, `blouse_hem_developed_front`, `blouse_hem_developed_back`, `underarm_to_blouse_hem`, `bust_inhale_round`, `blouse_hem_seated_round`; confirm `blouse_length_back`.|
|Balanced top|Measured upper + `waist_length_front`, `waist_length_back`, `nape_drop`, `waist_to_hip_side`; confirm `kameez_length_back`. For a dart add `hps_to_apex`, `apex_to_apex`. `bust_front_arc` optional for ordinary kameez/kurti only where a qualified distribution rule or measured matching sample arcs exist; required for a fitted/asymmetric arc block. No silent equal quartering.|
|Bottom estimate|`bottom_tie_round`, `hip_full`, `outseam` at the same tie line|
|Bottom design|`bottom_length`, `bottom_opening`|

### Requirement matrix

|Scope · pattern|Estimate — BODY|Estimate — DESIGN|Additional inputs and checks for guided drafting|
|---|---|---|---|
|Core · darted blouse (3–4 darts; patti as selected)|Blouse estimate **8**|Neck and sleeve design + `blouse_length_front` **6**|Shaped blouse; record actual dart destinations, opening and overlap. Fitted lower band adds band fields below.|
|Core · straight pant|Bottom estimate + **`crotch_depth`, `crotch_length`**|Bottom design|`thigh_round`, `knee_round`, `heel_pass_round`; confirm `leg_width_knee`, waistband/closure and rise target. Solve through-crotch (§6), close darts, verify hip/foot passage.|
|Core · straight kameez|Upper estimate + `waist_natural`, `hip_full`, `waist_length_front`, `hip_length`|Neck and sleeve design + `kameez_length`, `slit_start_from_hps` if slit|Balanced top; compare hip and slit in the same frame; confirm finished sweep and head passage.|
|Core · A-line kurti|Upper estimate + `hip_full`; `waist_natural` if waist shaped|Neck and sleeve design + `kameez_length`, `hem_sweep`; `slit_start_from_hps` if slit|Balanced top; `waist_natural` if flare starts there; `hip_length` if slit or hip shaping. For an unshaped, unslit flare still check actual hip room, length and balance.|
|Intake only · princess blouse|Blouse estimate with `bust_upper` + `underbust`|Neck and sleeve design + `blouse_length_front`; select shoulder/armhole origin|Shaped blouse + `hps_to_underbust`; confirm panel line through BP, paired marks and grain. Add band fields if applicable.|
|Intake only · belted churidar pant|Bottom estimate + `crotch_depth`, `crotch_length`, `thigh_round`, `knee_round`, `calf_round`, `ankle_round`, `heel_pass_round`|Bottom design + `belt_depth`, `churidar_gather_extra`, `ankle_slit` (zero if none)|`belt_join_round`, `cloth_usable_width`, confirmed `leg_width_knee`; check both rise paths including belt, usable bias width, gathers, opening and slit. A side construction line need not be a fold.|
|Intake only · plain salwar with belt|Bottom estimate|Bottom design + `belt_depth`|`belt_join_round`, `crotch_depth`, `heel_pass_round`, confirmed `salwar_gather_ratio`; assess seated room and yoke passage. `crotch_length` optional for this loose salwar, not a fitted pant substitute.|

The last three rows are reference collections for manual orders only. They do not add patterns to the current scope. A variation such as patti or cross-cut may be ordered before it has any automatic support.

**Modifiers — add only when relevant.** Use the matrix for standard set-in sleeves. For sleeveless, remove arm/sleeve-length, end-round and opening requirements, **not** armhole round/depth; confirm coverage. For elbow or longer add `elbow_length`, `elbow_round`; for full length add `arm_length`, `wrist_round`; for restrictive closed sleeves add `hand_pass_round`. For a collar add `neck_round`, `collar_height`; for pullover/partial openings add `head_pass_round`, usable `opening_length`. For fitted patti add `underbust`, `underbust_front_arc`, `hps_to_underbust`, `underbust_developed_front`, `underbust_developed_back`, requested band depths. For hook strips add `front_overlap` or `back_overlap` and hook positions. For asymmetry collect separate left/right arcs, BP offsets, drops, depths, sleeve and leg readings; no mirror/fold unless supported. Confirm support, grain, lining, finish, usable width and shrink status before release. Unlisted fields are optional unless a selected recipe depends on them.

**Sample route.** For a sample-only estimate, replace the corresponding dimensional targets with identifiable SAMPLE readings (§5); require style, closure, required finished lengths/openings and a statement of what to copy/change. Partial sample → intake only if the proposed estimate cannot be calculated. For a guided cut, a sample can supply matching **finished** targets, not missing body-only checks, depths, arcs, drop or pant `crotch_length`. A separately qualified literal tracing route is outside v1. Ordinary shop work can still be recorded as manual.

## 3. One repeat and staleness policy

**This is the sole v1 repeat table** for the app, notebooks and derived input tests. Values are maximum absolute **difference between two fresh readings**, not ± tolerances about a guessed truth, cutting tolerances or finished fit allowances. Mark levels once, remove/reposition tape, take a second reading without consulting the first. Apply the same rule to directly measured SAMPLE and measured DESIGN paths; chosen design numbers are read back for agreement, not “remeasured”.

|Class in tables below|Maximum difference|Why this threshold (provisional)|
|---|---:|---|
|P — point and drop|4 mm|BP and slope errors reposition darts and sleeve; near one ⅛″ tick.|
|L — lengths, widths, arcs, flat readings, armhole loop, short passages and seam walks|5 mm|A 5 mm vertical change can alter both scye halves. The loop needs the stricter length rule, not the general girth threshold.|
|G — remaining body and finished whole girths|8 mm|Soft tissue, breathing and tape return make whole loops less repeatable than marked points.|

For readings within the limit, use the mean, retain both. Above it take a fresh third reading with the same method. If two or more agree within limit, use the median of three **after** confirming level and unit; save all and the discrepancy. If no pair agrees or the method changed, stop, re-mark and repeat the entire disputed set. Never average a left and right side, body and sample, or incompatible origins. A single reading stays provisional.

|Age code|Prompt and remeasurement trigger (provisional)|
|---|---|
|V — volatile|Re-measure after 6 months, **3 months** for fitted blouses or a recent fit issue. Earlier if fit/support changes.|
|S — relatively stable|Reconfirm at each reuse; re-measure after 24 months or earlier after posture, growth or fit change.|
|@ — level dependent, in addition to V/S|Re-mark and retake if hem, join, tie, support, pitch, sleeve end, level or protocol changed. A 1″ blouse-length change is never “close enough” to reuse the old end round.|
|I — item / sample|Confirm every order. A sample must still fit and be in comparable condition; re-walk if altered, worn out, shrunk or stretched. Confirm the actual fabric lot and usable width.|
|R — revision|Invalidate on any changed source, side, method, style, ease or recipe version. No independent time-based reuse.|

Compare like paths only: highlight changes ≥½″ (12.7 mm); remeasure before cutting if ≥1″ (25.4 mm) or if a critical P/L value changes by more than twice its repeat limit. A reported change, disagreement with a good garment or new asymmetry overrides the clock. Confirmation does not reset the actual measurement date. For stale readings allow a labelled estimate, never silent cut approval.

## 4. BODY register

All ranges here are **mm** unless a ratio/count is stated. **Outside = ask, not reject a person.** `V/G`, for example, means volatile, whole-girth repeat class. Each row gives the measuring instruction and a cross-check; the action rules are in §7.

### Torso, shoulder and armhole

|Long ID · tailor label|Landmarks and how to take it|Plausibility · age/repeat|Check|
|---|---|---|---|
|`height` · height|Stand upright barefoot, floor to crown.|1350–1950 S/L|Not a garment length or graded size.|
|`bust_full` · full bust round|Level around both supported BPs and back, not pressed between breasts.|650–1600 V/G|Compare upper bust, front arc and shoulder.|
|`bust_upper` · upper chest|Level under arms above bust, high across back.|600–1500 V/G|Confirm if above full bust or ratio outside .72–1.06.|
|`underbust` · under-bust round|Level immediately below bust on marked support line.|520–1500 V@/G|Confirm if ≥ full bust; never substitute waist.|
|`blouse_hem_round` · round at blouse end|Tie tape at intended lower edge first, then measure body around it.|520–1600 V@/G|Confirm level vs front length and seated reading.|
|`waist_natural` · natural waist|Level at marked natural waist, relaxed abdomen.|480–1650 V/G|If greater than bust, **confirm**, not invalid.|
|`hip_full` · hip/seat|Fullest buttock and hip level, feet together, pockets empty.|700–1750 V/G|Check actual level; compare tie, waist, thigh.|
|`bust_front_arc` · front bust share|On the full-bust loop read between marked sides across both BPs, not arm creases.|300–950 V/L|Strictly less than corresponding round; §7.|
|`bust_upper_front_arc` · front upper chest|Same side references on upper-chest loop.|260–850 V/L|Not `across_front`.|
|`underbust_front_arc` · front under-bust|Side to side on the underbust loop.|230–880 V@/L|Check band upper edge and matching total.|
|`blouse_hem_front_arc` · front bottom share|Side to side at the exact marked blouse end.|230–970 V@/L|Check same hem, not natural waist.|
|`bust_inhale_round` · breathing room|Repeat bust loop on a comfortable inhalation; no forced breathing.|650–1650 V/G|Confirm if below normal or above target.|
|`blouse_hem_seated_round` · sitting room|Repeat bottom loop sitting comfortably, same line.|520–1700 V@/G|Compare to planned finished hem.|
|`neck_round` · neck base|Around intended collar seat above collarbone and base of neck behind.|250–580 V@/L|Not neckline seam length.|
|`shoulder_full` · shoulder tip to tip|Tape across back **over nape**, bone end to bone end. A confirmed symmetric nape-to-tip half may be doubled.|275–540 S/L|Not `shoulder_seam` or a projection. See §7.|
|`shoulder_span_projected` · straight shoulder span|Take horizontal tip-to-tip projection with straightedge and vertical guides, arms relaxed.|270–520 S/L|Normally no greater than surface span; check slope.|
|`shoulder_seam` · neck to tip|One actual HPS to shoulder tip along mid-shoulder, both sides.|65–190 S/L|Not half of shoulder full.|
|`neck_base_half_width` · natural half neck|Horizontal projection centre axis to HPS, independent of selected neckline.|45–110 S/L|Must leave positive shoulder run.|
|`shoulder_drop` · slope in mm|Level a ruler at natural HPS; read **vertical** fall to the same tip on each side.|5–90 S/P|Not diagonal or styled shoulder reduction. Pick-list fallback below.|
|`armhole_round` · armhole body loop|**One protocol:** tape over tip, around arm root and under armpit back to tip. Lower arm naturally; flat, snug, no squeeze, no finger inside. Read each arm separately.|280–680 V/L|Do not add clearance. Compare depth, bust, biceps and sewn walk.|
|`armhole_depth` · armhole depth|Place a thin horizontal card gently under arm. From **HPS horizontal** measure vertically to card, not over surface. Record front and back views per side; remove card before loop.|120–285 S@/L|Not nape-to-card or tip-to-card. Must exceed drop.|
|`across_front` · cross front|Crease to crease above bust with arms down at a marked level; record height below HPS.|230–500 S@/L|Not a bust arc; compare shoulder span.|
|`across_back` · cross back|Crease to crease across back at recorded height. A reading 75 mm below neck needs its own level tag.|240–550 S@/L|Not shoulder full or an interchangeable pitch width.|
|`across_level_front`, `across_level_back` · measuring heights|Vertical below HPS at each cross-width reading. Record the actual marks, not guessed fractions.|60–230 S@/L|Between tip and draft underarm for pitch use.|

**Drop fallback:** `shoulder_slope` = square / normal / sloping / unsure is a BODY observation, not millimetres. For an estimate only, an explicitly labelled DERIVED `shoulder_drop_estimate` may use 25 / 35 / 45 mm respectively (unverified trial values). Unsure → missing. Store `estimated`, source pick, proposed sensitivity check ±15 mm, actual error **unknown**. It cannot satisfy `shoulder_drop` for a cut. Repeat the measurement if the natural and styled shoulder endpoints differ.

### Balance, apex and sleeve

|Long ID · tailor label|Landmarks and how to take it|Plausibility · age/repeat|Check|
|---|---|---|---|
|`hps_to_apex` · shoulder to bust point|From natural HPS directly over the surface to supported BP.|165–420 V@/P|Not the distance to a sample's dart tip.|
|`apex_to_apex` · point to point|Level straight bridge BP to BP, full span.|110–320 V@/P|Check whether a half was entered.|
|`apex_offset_front` · point from centre|Horizontal centre-front to actual BP per side if unequal.|45–185 V@/P|Left + right should reproduce full span.|
|`apex_developed_depth` · point depth on drafting axis|Start at HPS **height directly above BP**, tape down over surface parallel to centre front to BP.|165–390 V@/P|Different start from `hps_to_apex`; no automatic conversion.|
|`hps_to_underbust` · shoulder to under-bust|Continue the direct HPS tape over BP to support line.|210–500 V@/L|Longer than direct BP path.|
|`underbust_developed_front`, `underbust_developed_back`|On the parallel BP / back blade paths from HPS level to fitted band join.|215–500 V@/L|Compare only to matching developed hem path.|
|`blouse_hem_developed_front`, `blouse_hem_developed_back`|Continue front parallel tape over BP and matching back tape over blade to hem tape.|250–550 / 230–530 V@/L|Compare to band join and side balance, not CB nape.|
|`underarm_to_blouse_hem` · short side|At side, vertical from underarm card to blouse hem; both sides.|70–310 V@/L|Compare closed side plus underarm clearance.|
|`blouse_hem_drop_cf`, `blouse_hem_drop_cb`|Vertical from HPS horizontal to centre front/back hem, bridge front projection.|220–550 V@/L|Not a developed path.|
|`waist_length_front` · front waist length|Natural HPS over BP to marked natural waist.|290–550 S@/L|Same path order as direct BP and hip.|
|`waist_length_back` · back waist length|Nape straight down centre back to natural waist.|275–510 S/L|Add measured nape drop to align HPS frame, never styled neck depth.|
|`nape_drop` · nape level|Vertical from natural HPS horizontal to nape at centre back.|5–80 S/P|Recheck if styled back neckline was used.|
|`hip_length` · shoulder to hip|Continue matching front waist path to fullest hip mark.|430–800 S@/L|Usually front waist +150–240; not the difference itself.|
|`waist_to_hip_side` · waist to hip|Vertical at side between marked waist and fullest hip.|120–300 S@/L|Compare front interval but do not force equality.|
|`upper_arm_round` · upper arm|Round largest relaxed upper arm near armpit, each side.|190–550 V/G|Not armhole loop or sleeve opening.|
|`arm_round_at_sleeve_end` · arm at sleeve edge|Measure at agreed sleeve end with natural movement at that level.|145–550 V@/G|Compare finished opening; not always elbow.|
|`elbow_length` · tip to elbow|Outer shoulder tip to bent elbow along arm.|210–410 S/L|Less than arm length.|
|`elbow_round` · elbow|At flexed elbow; record bend posture.|185–500 V/G|Check sleeve width at elbow when bent.|
|`wrist_round` · wrist|Round at wrist bone.|120–260 S/L|Not proof of hand passage.|
|`arm_length` · shoulder to wrist|Tip via lightly bent elbow to wrist.|430–730 S/L|Compare sleeve length and deliberate cuff extension.|
|`hand_pass_round` · hand passage|Girth around widest hand held as for slipping a sleeve on.|145–320 S/L|Check unfastened cuff or opening.|
|`head_pass_round` · head passage|Largest head loop on intended donning path.|450–690 S/L|Verify usable neck path physically.|

### Bottoms

|Long ID · tailor label|Landmarks and how to take it|Plausibility · age/repeat|Check|
|---|---|---|---|
|`bottom_tie_round` · actual tie waist|Mark cord/elastic/waistband top; measure level body round. Save `tie_level_note`.|500–1650 V@/G|Do not substitute natural waist.|
|`belt_join_round` · body at belt seam|Mark bottom of chosen yoke/belt at sides and centres; measure around this join.|550–1750 V@/G|Confirm depth and compare yoke plus ease.|
|`outseam` · side to ankle|From tie line top down side to ankle bone, not finished pant length.|700–1200 S@/L|Must exceed seated depth; record footwear separately.|
|`crotch_depth` · seated depth / aasan|Sit upright on flat hard chair; vertical at side from marked tie top to seat.|220–380 V@/L|Not a curved rise or eased draft depth.|
|`crotch_length` · through-crotch|Offer private self-measurement over fitted clothes. Centre back tie top between legs to centre front tie top, following body without tightening. Stand naturally.|500–1050 V@/L|Both ends on same tie tape. Required for pant; drives curved rise (§6).|
|`thigh_round` · thigh|Largest thigh close to top; record vertical position.|380–950 V/G|Confirm if not greater than knee; check both legs.|
|`knee_round` · knee|Around knee, slightly bent.|270–600 V/G|Compare thigh, calf and chosen knee width.|
|`calf_round` · calf|Fullest part of calf on each side.|250–560 V/G|Confirm if > knee +40.|
|`ankle_round` · ankle|Around ankle bone, not around heel.|160–350 S/L|Compare heel loop, not finished mohri.|
|`heel_pass_round` · heel/instep|Point foot as for dressing; diagonal loop over heel and highest instep.|240–440 S/L|Usually above ankle; perform opening test.|

If a wearer declines an intimate measure, record **declined**, offer a later private reading or a non-pattern/manual route. Never enter a standard crotch length to bypass the gate.

## 5. SAMPLE / ALAVU and DESIGN registers

### SAMPLE / ALAVU — measure the garment, not the wearer

Ask “Does this fit now? What would you change?” Note style, support, stretch, alterations, laundering, damage and what is to be copied. Fasten, align hook rows, smooth without pulling; do not flatten domes by force. Identify the stitch line, exclude raw margins and exclude duplicate overlap. Measure front and back separately where shaped, one hand at a time. Mark the specific level. No automatic body conversion. All are **I**, repeat class **L** for a flat/individual path, **G** for a directly observed full girth except the armhole.

|SAMPLE ID|How to take it|Plausibility mm and check|
|---|---|---|
|`sample_chest_flat`, `sample_hem_flat`|Straight edge to edge on closed garment at stated level, not over an unclosed placket.|280–900 / 230–1100. Not a round; measure each shaped panel instead of assuming ×2.|
|`sample_bust_finished`, `sample_waist_finished`, `sample_hip_finished`, `sample_hem_finished`|Walk the full closed circumference at marked level, darts sewn. If calculated by adding spans, store the result as DERIVED with span references.|650–1800 / 480–1800 / 700–1950 / 500–8000. Verify named garment level; do not add ease again.|
|`sample_shoulder_span`|Back sleeve join to sleeve join on the closed sample.|230–550. Styled shoulder ≠ body shoulder.|
|`sample_armhole_front`, `sample_armhole_back`|Tape on edge along each armhole stitch curve, shoulder join to side seam, not cut edge.|110–400 each. Sum once per arm, compare right/left.|
|`sample_cap_front`, `sample_cap_back`|Follow sleeve crown stitch line to underarm on each side of true shoulder mark; only if the seam can be read reliably.|110–430 each. Existing cap ease is already present; obscured easing → unknown.|
|`sample_dart_tip_path`, `sample_dart_tip_x`, `sample_dart_tip_y`|HPS to stitched tip; or coordinate from named centre line and HPS level. Identify dart.|100–500 / 10–350 / 50–500. Never replace `hps_to_apex`.|
|`sample_side_inlay`|Inside distance stitched side to raw or finished margin per edge.|0–75. Not wearing ease or guaranteed let-out.|
|`sample_rise_front`, `sample_rise_back`|Walk front/back centres separately, top of fastened band to inseam intersection; state if band included.|170–550 / 190–650. Sum with band exactly once; not BODY `crotch_length`.|
|`sample_leg_flat`|One leg laid flat at recorded thigh, knee or opening; compare both panels and slit status.|80–800. Verify full circumference before use.|
|Same long IDs as DESIGN below, category SAMPLE|For observed neck, sleeve, blouse, top and bottom lengths, openings, belt and slit, use the exact DESIGN path and ranges, observed rather than requested.|Origin, level, hand and finished extent must agree. A copied preference needs new approval.|

**Worked case:** BODY `bust_full` 914.4 mm (36″), approved SAMPLE `sample_bust_finished` 952.5 mm (37½″). Target = **952.5**, not 990.6. The 38.1 mm difference is descriptive. A single 476.25 mm flat width does not establish that round unless symmetry, level, closure and the opposite span are verified. If the matching sleeve sample supplies a finished cap, do not add cap ease again either.

### DESIGN — selected for this item

All **I**. A directly measured design length/width uses repeat class **L**, a round **G**. Choices, presets and ratios require explicit read-back. Zero is valid only for intentionally absent features. Keep absent separate from unknown.

|Long ID · name|How to choose or measure|Plausibility mm and check|
|---|---|---|
|`blouse_length_front` · front blouse length|Natural HPS over supported BP to agreed finished lower edge.|250–550. Mark before measuring body hem.|
|`blouse_length_back` · back blouse length|Natural HPS over blade to lower edge. Record origin; nape route must stay tagged, never silently relabel.|230–530. Check front/back balance after dart closure.|
|`front_neck_depth`, `back_neck_depth` · neck depths|Vertical from natural HPS horizontal to finished centre neck, not along curve or diagonal.|35–320 / 10–360. Check coverage, length and closure, not a fixed shoulder reduction.|
|`neck_width` · full neck width|Horizontal finished shoulder-neck point to counterpart. Show half for drawing only.|100–320. Must leave real shoulder seams.|
|`sleeve_length` · sleeve length|Shoulder tip down outside arm to finished edge, elbow slightly bent.|100–700 set-in. Compare cap height and actual arm.|
|`sleeve_opening` · sleeve end round|Full finished round at that end, including band if fitted.|150–650. Compare moving arm and hand passage.|
|`kameez_length`, `kameez_length_back` · top length|Front natural HPS over BP / corresponding back route to finished hem.|550–1450 each. Do not add front length excess twice.|
|`slit_start_from_hps` · start of side slit|Vertical HPS level to slit top on common side frame; if taken from hem record that origin too.|400–1150. Compare aligned hip and side hem.|
|`hem_sweep` · flare / ghera|Full finished walk all the way round bottom; confirm whether customer gave flat width or metres.|750–8000. Not per-panel flare; check hip clearance separately.|
|`yoke_length` · upper join length|Natural HPS over BP to chosen shaped join.|210–520. Check empire/waist level; capture only for a relevant style.|
|`front_overlap`, `back_overlap` · overlap|Perpendicular overlap after fastening; measure once across strip.|0–45. Not total placket width or extra girth.|
|`opening_length`, `hook_spacing`, `collar_height`|Usable unfastened path, centre-to-centre pitch of hooks, finished collar depth.|25–1200 / 10–100 / 10–100 when present. Check passage and strip length.|
|`blouse_band_depth_front`, `blouse_band_depth_back`|Finished mounted patti depth at matching front/back path.|20–180. Compare hem minus join path; not `belt_depth`.|
|`bottom_length` · finished side length|Tie top to intended hem at side, including band, **before** churidar gathers.|600–1300. Check against ankle and footwear.|
|`bottom_opening` · bottom round / mohri|Finished circumference of one leg at hem, closed.|180–1000. Check open slit and heel.|
|`leg_width_knee` · knee width|Full finished round of one leg at matching knee level.|280–1000. Compare bent knee, opening and ease.|
|`belt_depth` · bottom belt/yoke depth|Tie top to bottom of joined belt at side; applies to salwar or belted churidar.|80–280. Below tie but above fork.|
|`waistband_depth` · pant band|Finished band top to trouser join.|15–100 when separate. Subtract from leg length only once.|
|`churidar_gather_extra` · extra for churi|Extra net leg length below the marked ankle target.|70–500. Not a multiple of outseam. Check usable bias layout.|
|`ankle_slit` · ankle opening|Usable unfastened slit up inseam.|0–180. Zero means closed; see heel check.|
|`footwear_heel_height`|Record shoe rise when agreeing length in intended shoes.|0–130. Do not add again to a shod length.|
|`salwar_gather_ratio`|Leg-top walk divided by receiving belt walk for that leg.|1.2–3.5 ratio. Verify sewn fullness and passage.|
|`cloth_width`, `cloth_usable_width`|Actual width and continuous usable width after selvages/defects, conditioned as cut.|700–2000 / 600–2000. Usable ≤ actual; test real piece extents.|

Supplementary choices are not body measurements: construction, sleeve kind, neck shapes, opening kind/position, fit, fabric/lining, grain, support and tie note. `posture`, `bust_shape`, `asymmetry`, `belly`, `shoulder_slope` are optional neutral observations with permission, never inferred diagnoses. Record cloth test ratios `stretch_cross`, `stretch_length`, `shrink_cross`, `shrink_length`, `residual_cross`, `residual_length` as decimals by directional swatch protocol, not percentages typed as whole numbers. Investigate absolute shrink/residual >.05; no automatic negative ease. Nonwoven inserts, katori, puff, specialist sleeves and other unsupported constructions may be noted but have no cut-ready route here.

## 6. DERIVED register and draft obligations

All **R** (revision bound). **Record for every result:** long ID, side, units, exact value, ordered source observation/target references, formula or solver version, parameters, provenance (`calculated`, `solved`, `estimated`), numerical residual, input uncertainty interval and bound type. Never call an imputation a measurement. Missing input → `not_assessed`, not zero. Cut-critical estimates without an approved measured replacement stay estimate-only.

**Meaning of a bound (provisional).** Preserve each observed interval; as a minimum capture envelope take the smallest and largest accepted readings, extended by half the instrument increment. Retain an excluded outlier with reason. For input intervals, add lower to lower, upper to upper; subtract other's upper from lower and lower from upper; multiply endpoints by a positive scalar. For a ratio with positive denominator use lower/upper and upper/lower. E.g. `bust_full` ±8 and `bust_front_arc` ±5 would imply at most ±13 on their difference **if** those bounds hold. These are arithmetic envelopes, not confidence limits or guaranteed body error. The repeat table is **not** an accuracy bound. For nonlinear fits, report a validated enclosure or `bound=unknown` plus a separately labelled perturbation range and numerical residual. No invented ± accuracy; unsupported model error requires physical qualification.

|DERIVED long ID(s)|Rule and source|Expected domain / bound and check|
|---|---|---|
|`bust_back_arc`, `bust_upper_back_arc`, `underbust_back_arc`, `blouse_hem_back_arc`|Corresponding BODY whole round minus measured front arc, same loop/level.|Positive, smaller than total. Difference interval. Compare independent back observation if available.|
|`neck_half_width`, `shoulder_tip_x`|Half DESIGN `neck_width`; half BODY `shoulder_span_projected` in a symmetric frame.|50–160 / 135–260. Half interval width. Unequal sides need separate coordinates.|
|`waist_back_from_hps_level`, `hip_line_y`|`nape_drop + waist_length_back`; then add `waist_to_hip_side` on aligned back frame.|280–590 / 400–890. Sum intervals. Do not use styled neck depth.|
|`slit_length`|**Side hem vertical in same frame** minus `slit_start_from_hps`; a walked slit length is separate.|0 to available side length, difference interval. Not a subtraction from a curved over-bust path.|
|`finished_bust_round`, `finished_waist_round`, `finished_hip_round`, `finished_hem_round`|One approved target route (§1). For SAMPLE spans, sum actual matching spans with overlap excluded once.|Associated sample range in §5; sum/difference interval. Compare closed stitch-line girth, not raw cut width.|
|`shoulder_drop_estimate`|Pick-list comparator in §4. Not BODY.|25–45 nominal, stress ±15; actual error unknown.|
|`scye_draft_depth_front`, `scye_draft_depth_back`|Measured `armhole_depth` by view + versioned vertical clearance, **or** solve against approved net armhole target and check against card.|Must be below shoulder and above valid dart/waist locations. Sum interval for fixed clearance; solver case below.|
|`armscye_front_walk`, `armscye_back_walk`, `armscye_walk`, `armscye_loop_delta`|Walk net shoulder-to-side intervals after all scye darts/panels close. Sum per arm; subtract BODY `armhole_round` for the delta.|Front/back approximately 110–400 each. Numerical walk uncertainty target ≤0.02 mm per seam. Garment minus loop check §7, not an input.|
|`sleeve_bicep_width`, `cap_height`, `cap_front_walk`, `cap_back_walk`, `cap_walk`, `cap_ease_actual`|Full unfolded width at biceps; solve cap height to net armscye + chosen ease at fixed width. Split at shoulder mark, not necessarily geometric crown. Sum and subtract `armscye_walk`.|Width ≥ moving arm requirement, height positive and below sleeve length. Each paired cap interval within 0.5 mm of planned differential; no ease below pitch. Fit error unknown.|
|`rise_draft_depth`, `target_crotch_walk`, `crotch_front_walk`, `crotch_back_walk`|Seated depth plus chosen rise ease sets vertical level. Total curved target and achieved front/back walks defined below.|Positive; full route includes both band traversals. Sum interval; full residual ≤1 mm for pant.|
|`leg_net_length`, `opening_pass_budget`|`bottom_length + churidar_gather_extra` for churidar; open passage screen `bottom_opening + 2 × ankle_slit − heel_pass_round`.|Length > rise; sum bounds. Passage budget ≥10 mm trial, physically check.|
|`pleat_allowance`|Salwar one-leg top walk minus corresponding unpleated receipt on belt.|Nonnegative; compare measured ratio. Difference interval.|

**Armhole and sleeve.** One tape protocol, two independent readings of each dimension, one sewn definition. Start from measured card depth **plus 35 mm vertical clearance** with measured drop, cross widths and appropriate arc distribution. Adjust depth **only within the approved envelope** to meet the loop band or a matching SAMPLE walk. Never add loop ease to a sample. Re-walk after changing shoulders, neck, darts, side or panels; solve the cap again.

|Provisional trial profile|Clearance range|Sewn walk minus BODY loop|Cap ease in crisp cotton|Minimum upper-arm ease|Review cap height / sewn walk outside|
|---|---|---|---|---|---|
|Fitted blouse|20–50|+5 to +25|8–12|30|.24–.33|
|Regular kameez|20–60|+30 to +50|10–15|40|.28–.35|

All lengths are in mm. For a separate soft-cloth trial use 12–18 mm cap ease for a fitted blouse or 15–20 mm for a regular kameez. For A-line, carry over upper-body trials only as starting values when the upper construction is identical. These are hypotheses, not fit standards. Never change a tape reading to get inside a band.

**Crotch length must drive the pant, not just warn.** A change to the measured path must affect the draft or lead to an explicit refusal:

1. Require BODY `crotch_length` and `crotch_depth` for straight pants and belted churidar. Set `target_crotch_walk = crotch_length + approved through-crotch ease`. Through ease is explicitly agreed and versioned; **not** twice vertical rise ease, not a universal constant. A good sample can establish a candidate difference (sum of measured rises minus measured body through length) for confirmation; do not add more ease to its net walk.
2. Measure the candidate **net** centre front and back seam walks from the same top line to their common inseam intersection, darts closed. Include actual traversed band lengths exactly once if drafted separately. Hold tie, hip and seated depth constraints; solve a bounded back-rise/seat-extension correction to match their sum to the target. Recompute balanced inseams, side seams, waist and band. If no feasible bracket, excessive correction, negative clearance or residual >1 mm, **stop**, not “warn and cut”. One total cannot determine front/back allocation; validate by a seated toile.
3. **Acceptance test:** with geometry inputs and approved through ease frozen, change `crotch_length` 700→720 mm. The target must increase 20; the achieved total must change by 20 ±2 mm across two ≤1 mm solutions **or** the new draft must explicitly fail. A metadata-only change fails. A sample-anchored target must reopen reconciliation when the body changes; never silently offset the change by recomputing ease.

## 7. Stop and ask again

Check the source before checking the drawing. A closed outline does not establish that the correct landmarks, units, wearer or garment were used.

**Action levels.** Always allow saving. `CONFIRM` pauses reuse: show the actual pair in entered units and inches, point to both landmarks and ask for fresh readings of the suspect fields. If the readings agree, accept a legitimate unusual proportion with date/reason, then check recipe domain. `STOP` blocks cut-ready output; neither a confirmation tap nor a manual “cut” status can clear absent or impossible evidence. Allow a marked estimate when meaningful. `TRIAL` means measured inputs are consistent but the pattern, passage or fit needs fitter/toile validation. Never silently “correct” someone's body.

|Trigger (provisional)|Action and question|
|---|---|
|Missing required/declined, stale, nonfinite, negative, unintended zero, unclear basis/path/side; repeat outside §3|**STOP.** “Was this taken on you, on the sample, or is it the size you want? Let us take it again from these two points.”|
|Outside a soft range; plausible ×2, ×4, ×10, ×25.4 or ×2.54 error; `shoulder_full` around 5–9″ or `apex_to_apex` around 3–4½″|**CONFIRM.** “Is that half or the whole width? Show me the tape tick and unit.” Do not apply a guessed multiplier.|
|`waist_natural > bust_full`, `bust_upper > bust_full`, `underbust ≥ bust_full`, waist above hip by >60 mm, unexpected hem taper|**CONFIRM**, never reject a shape. Identify natural waist, belt, blouse hem and underbust separately. A block needing positive suppression may require another construction.|
|`shoulder_full / bust_full` outside .25–.55, projected span > surface span +5 mm, `across_front` > projected span +20 or `across_back` > span +40|**CONFIRM** shoulder tips, nape route, crease height, bust loop and halves. Recheck if `abs(hypot(shoulder_span_projected/2 − neck_base_half_width, shoulder_drop) − shoulder_seam) > 8 mm` on a symmetric draft. Not an equality of curved and straight paths.|
|Any measured front arc ≥ its full round or ≤0; same-level front + independently measured back differ from total by >10 mm|**STOP** incoherent loop. Mark both sides, repeat whole and arcs together. Front share outside .40–.63 alone → **CONFIRM**, not a fixed equal split.|
|`apex_to_apex / bust_full` outside .13–.31, or incompatible direct-path order BP → underbust → natural waist → hip|**CONFIRM** with intended support and same origin. Never compare a vertical drop to a curved length as if identical. Contradictory same-path landmarks → **STOP** until resolved.|
|`armhole_round / bust_full` outside .30–.65; `armhole_depth / armhole_round` outside .28–.60 in either view; front/back depths differ >12 mm; upper arm ≥ body loop|**CONFIRM** loop and both card depths together, arm down. Check tip, natural HPS, units, swapped girth/depth and shoulder drop. `armhole_depth ≤ shoulder_drop` → **STOP** and re-mark. These ratios are screens, not anthropometric laws.|
|Net woven armhole < measured body loop, outside selected clearance/round band after bounded adjustment, or collides with dart/top|**STOP** this draft. Repeat both tape readings and inspect shoulder/pitch, then redraft. Persisting mismatch → **TRIAL** or alternative block, no forced depth. For an approved sample outside a trial band inspect compatibility rather than adding more ease.|
|`neck_width ≥ shoulder_span_projected`, neckline reaches its corresponding hem in matching frame, or no shoulder material remains|**STOP**. Confirm full neck width and vertical depths; change design or route. Deep neck alone → **TRIAL** for shoulder retention, not a universal deduction.|
|Planned closed blouse bust or hem smaller than corresponding inhaled or seated reading +5 mm; upper sleeve/opening too small at movement level; head, hand or foot does not pass|**STOP** fitted woven route. Check level, usable opening with closures undone, fit and support. Try a physical loop; change approved ease or closure, never a body number.|
|`hip_length − waist_length_front` outside 150–240 mm, slit above actual hip line or below hem|**CONFIRM** front path and side frame; **STOP** impossible slit on selected construction. Ask whether slit was measured upwards from hem.|
|`crotch_length / hip_full` outside .60–.85, `crotch_length / crotch_depth` outside 1.8–3.2, tie level changed, thigh ≤ knee, or ankle ≥ heel|**CONFIRM** actual tie landmark, seated vertical vs full curve and one-leg rounds. Retake linked readings privately. `outseam ≤ crotch_depth`, `belt_depth ≥ rise_draft_depth` or incompatible band → **STOP**.|
|Pull-on waist cannot pass hip, opening budget <10 mm, bias leg wider than usable cloth, or required finished measurements conflict with approved sample|**STOP**. Check extension and closure physically, reopen design and targets. Do not substitute another garment or scale the drawing.|

**After a stop:** retain original and replacement values; show units and reasons, reread the pair, run dependent checks again and invalidate prior approval. If fresh readings are consistent but no feasible design exists, stop asking the wearer to change the answer. Refer to fitter, use a toile or offer manual work. Log false alarms and silent misses by field, especially drop, depth, tie level and sample-vs-body mistakes.

## 8. Alias register — input help, not extra fields

### Engineering shorthand (only here)

Map only after confirming the old path and extent. The long ID is always written to the snapshot. Qualifiers after a colon are part of the mapping, not alternative fields.

|Legacy code / script term|v1 long ID(s), respectively|
|---|---|
|`B`, `BF`, `HB`, `HBF`, `UB`, `UBF`|`bust_full`, `bust_front_arc`, `bust_upper`, `bust_upper_front_arc`, `underbust`, `underbust_front_arc`|
|`H`, `HF`, `W`, `Bmax`, `Hsit` in blouse work|`blouse_hem_round`, `blouse_hem_front_arc`, `waist_natural`, `bust_inhale_round`, `blouse_hem_seated_round`. In trouser and kameez notation `H` means **`hip_full`**.|
|`SS`, `SD`, `NS`, `SH`, `N`|`shoulder_span_projected`, `shoulder_drop`, `neck_base_half_width`, `shoulder_seam`, `neck_round`|
|`AF`, `AB`; earlier `pitch_front_width`, `pitch_back_width`|`across_front`, `across_back` **with** `across_level_front`, `across_level_back`; unknown level is not a measured pitch.|
|`DF`, `DB`; earlier `scye_depth_front`, `scye_depth_back`|`armhole_depth` with `view=front`, `view=back`, not drafted depth.|
|`AH`, `AHrefF`, `AHrefB`|BODY `armhole_round`; SAMPLE `sample_armhole_front`, `sample_armhole_back`|
|`AP`, `AX`, `ADI`|`apex_to_apex`, `apex_developed_depth`, `hps_to_apex` (direct surface path)|
|`LF`, `LB`, `SLbody`, `CFdrop`, `CBdrop`|`blouse_hem_developed_front`, `blouse_hem_developed_back`, `underarm_to_blouse_hem`, `blouse_hem_drop_cf`, `blouse_hem_drop_cb`|
|`UFlen`, `UBlen`; `SideArc[*]`|`underbust_developed_front`, `underbust_developed_back`; relevant front/back arc with wearer side and centre-to-side extent|
|`NW`, `NF`, `NB`|`neck_width` = twice confirmed symmetric half `NW`; `front_neck_depth`, `back_neck_depth`|
|`BI`, `SL`, `END`, `EL`, `ER`, `HAND`, `HEAD`|`upper_arm_round`, `sleeve_length`, `arm_round_at_sleeve_end`, `elbow_length`, `elbow_round`, `hand_pass_round`, `head_pass_round`|
|`bust`, `hip`, `waist`, `shoulder`, `armhole`, `bicep`|`bust_full`, `hip_full`, `waist_natural` for tops or `bottom_tie_round` for bottoms **only at that level**, `shoulder_full` if over nape, `armhole_round` if snug BODY, `upper_arm_round`|
|`frontWaistLength`, `backWaistLength`, `waistToHip`, `kameezLength`|`waist_length_front`, `waist_length_back` if nape, `waist_to_hip_side`, `kameez_length` if front or `kameez_length_back` if back. Confirm origin before conversion.|
|`neckHalfWidth`, `sleeveHem`, `slitLength`, `flare`|Confirmed half → full `neck_width`; `sleeve_opening`; derive `slit_start_from_hps` from aligned side hem; quarter widening is **not** `hem_sweep`.|
|`bodyRise`, `crotchLength`, `pantLength`, `heelInstep`, `bottom`, `gathers`, `ankleSlit`, `yokeDepth`|`crotch_depth`, `crotch_length`, `bottom_length`, `heel_pass_round`, `bottom_opening`, `churidar_gather_extra`, `ankle_slit`, `belt_depth`|
|`thigh`, `knee`, `calf`, `ankle`, `elbow`, `wrist`|Corresponding `thigh_round`, `knee_round`, `calf_round`, `ankle_round`, `elbow_round`, `wrist_round`; `knee` as garment option = `leg_width_knee`.|

### Terms that require a demonstration

A local word is a prompt, not an identifier. Ask the tailor to point to both ends of the tape. “Shoulder” may be an over-nape span, a projected span or one seam. “Waist” may be the natural waist, blouse hem, band join or pant tie. “Patti” may be a closure strip or a shaped lower band. “Mohri” may mean a sleeve or trouser opening. “Chudidar” can mean a whole set rather than a gathered leg. Confirm local vocabulary before displaying translations. Do not infer cup shape or padding from a size label.

## 9. Versioning and acceptance examples

Version any changed landmark, unit convention, repeat rule, inference, required set or ease policy. Preserve the original definition and observations with the historical snapshot. A migration may propose a mapping, never reinterpret old values silently. Verify inch conversion against the [NIST length reference](https://www.nist.gov/pml/owm/si-units-length).

| Case | Expected decision |
| --- | --- |
| Class L readings 400 and 405 mm | Within the inclusive 5 mm limit: mean 402.5 mm. Retain both. |
| Class L readings 400, 409, 401 mm | First pair disagrees. After confirming method and level, at least one pair agrees. Median = 401 mm, **not** the mean of all three. Both resolver and independent check must agree. |
| Class L readings 400, 409, 418 mm | No pair agrees. Save the discrepancy, ask to re-mark and retake; no cut-ready value. |
| New sitting contains bust but not shoulder | Shoulder is “not retaken”. Its original date survives. An uncertain new bust remains visible rather than being replaced by a convenient old number. |
| Level changes or wearer changes | Recollect dependent dimensions for a different hem or tie. Changing wearer clears the item’s sources, prior suggestions and approvals. |
| Confirmed 36″ finished sample, requested ½″ looser | 36½″ target, no additional wearing ease. A flat width of 18″ alone cannot establish this result. |
| Fitting correction already in a sample | Present the earlier reason; do not apply the same delta again. A sewing slip is not a preference. |

## 10. Intake worksheet

**A4 portrait · print only the block below · monospaced 10 pt, 12 pt line spacing, 12 mm margins.** Try three consenting real orders: ideally a blouse, a top and a pant. Work as usual first. For one willing volunteer, have two people independently repeat the loop, card depth, shoulder and bust; compare differences against §3. Circle troublesome terms, time the extra readings, compare to any approved sample, and use the usual verified shop method for actual cutting. No names, phone numbers or photographs needed. Each pair of blanks is **read 1 / read 2**. Put a third reading, opposite-side difference or “declined” in Notes. This is an intake trial, not the full cut checklist.

```text
INTAKE | ORDER  1 / 2 / 3    Date _________  Wearer code ______  By ______
Item: dart blouse / pant / kameez / A-line / princess / churidar / salwar
Consent [ ]  Unit: inch / cm / mm   Tape tick ______  Start ____ End ____
Usual support [ ]  Fit __________  Cloth __________  Usable width _______
Opening __________ Sleeve __________ Belt? ____ Tie/hem level __________
Mark neck-shoulder join, tips, bust points, sides, waist, hem / tie first.
Snug, tape flat. NO added ease. Remove and replace tape for second read.

BODY - TOP / BLOUSE                     BODY - BOTTOM (one leg)
Full bust          _____/_____          Tie round          _____/_____
Upper chest        _____/_____          Full hip           _____/_____
Under-bust         _____/_____          Tie to ankle       _____/_____
Blouse-end round   _____/_____          Seated depth       _____/_____
Shoulder over nape _____/_____          Through-crotch*    _____/_____
Shoulder to point  _____/_____          Thigh              _____/_____
Point to point     _____/_____          Knee bent          _____/_____
Armhole loop**     _____/_____          Calf               _____/_____
Upper arm          _____/_____          Ankle              _____/_____
Natural waist      _____/_____          Heel/instep        _____/_____
Full hip           _____/_____          Belt join round    _____/_____
Front waist length _____/_____          *Private self-read; tie back
Shoulder to hip    _____/_____           through legs to tie front.
**Over tip, under arm, ARM DOWN, no finger.  Side measured: L / R

GUIDED EXTRA READINGS - NOT NEEDED FOR A ROUGH ESTIMATE
Vertical to underarm card from level of neck-shoulder join, not tip:
Front depth        _____/_____          Back depth         _____/_____
Shoulder drop      _____/_____          Straight tip span  _____/_____
Across front       _____/_____          Across back        _____/_____
Front bust arc     _____/_____          Front hem arc      _____/_____
Front upper arc    _____/_____          Nape to waist      _____/_____
Arm at sleeve end  _____/_____          Waist to hip side  _____/_____
Other levels / left-right differences __________________________________

DESIGN - WHAT SHE WANTS (finished; read back, do not add extra)
Top/blouse front length ____ Back ____ Neck front ____ Back ____ Width ____
Sleeve length ____ End ROUND ____ Slit from shoulder ____ Full sweep ______
Bottom length ____ One leg opening ____ Knee ____ Belt ____ Gathers _______
Ankle slit ____ Overlap ____ Other choices __________________ Confirmed [ ]

SAMPLE / ALAVU - KEEP SEPARATE. Fits today? ___ Sample code ___ Unit _____
Closed, no pulling. Chest FLAT ____/____ Hem FLAT ____/____ Overlap ______
Armhole SEAM front ____/____ back ____/____  Finished round(s) __________
Copy exactly ________________________ Change ___________________________

CHECK: third read if gap >4 mm point/drop, >5 mm length/arc/armhole,
>8 mm other rounds. Check halves, tape units, origins and body vs sample.
Notes / third reads / words to change __________________________________
Missing or recheck ___________________ Minutes added ____ Questions _____
[ ] Order recorded  [ ] Estimate only  [ ] Needs fitter   NOT CUT APPROVAL
```
