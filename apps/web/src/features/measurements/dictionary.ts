// measurements-v1, §§2–4. Only BODY paths. Coordinates match the guide in Tape.
export const protocol = "measurements-v1";
export const styles: Record<string, string[]> = {
	"Saree blouse": ["Darted blouse", "Princess blouse"],
	Kurti: ["A-line kurti"],
	Kameez: ["Straight kameez"],
	"Straight pant": ["Straight pant"],
	Churidar: ["Belted churidar pant"],
	Salwar: ["Plain salwar with belt"],
};
export const unsupported = "No matching protocol";
export const options = (job: string) => [
	...(job ? (styles[job] ?? []) : Object.values(styles).flat()),
	unsupported,
];
export type Field = {
	key: string;
	id: string;
	label: string;
	method: string;
	side: string;
	view: string;
	min: number;
	max: number;
	limit: number;
	path: string;
	level: boolean;
};
const register: Field[] = [];
function add(
	id: string,
	label: string,
	method: string,
	min: number,
	max: number,
	limit: number,
	path: string,
	paired: boolean,
	level: boolean,
) {
	for (const side of paired ? ["left", "right"] : ["both"]) {
		for (const view of id === "armhole_depth"
			? ["front", "back"]
			: [
					/crotch|outseam|waist_to_hip_side|underarm_to_blouse_hem/.test(id)
						? "side"
						: /back|_cb$|shoulder_full|nape_drop/.test(id)
							? "back"
							: "front",
				]) {
			const name = [
				label,
				paired ? side : "",
				id === "armhole_depth" ? view : "",
			]
				.filter(Boolean)
				.join(" · ");
			register.push({
				id,
				key: [id, side, view].join("/"),
				label: name,
				method,
				min,
				max,
				limit,
				path,
				side,
				view,
				level,
			});
		}
	}
}
add(
	"height",
	"height",
	"Stand upright barefoot, floor to crown.",
	1350,
	1950,
	5,
	"M50 193 V4",
	false,
	false,
);
add(
	"bust_full",
	"full bust round",
	"Level around both supported BPs and back, not pressed between breasts.",
	650,
	1600,
	8,
	"M31 52 C31 46 69 46 69 52 S31 58 31 52",
	false,
	false,
);
add(
	"bust_upper",
	"upper chest",
	"Level under arms above bust, high across back.",
	600,
	1500,
	8,
	"M31 45 C31 40 69 40 69 45 S31 50 31 45",
	false,
	false,
);
add(
	"underbust",
	"under-bust round",
	"Level immediately below bust on marked support line.",
	520,
	1500,
	8,
	"M33 59 C33 54 67 54 67 59 S33 64 33 59",
	false,
	true,
);
add(
	"blouse_hem_round",
	"round at blouse end",
	"Tie tape at intended lower edge first, then measure body around it.",
	520,
	1600,
	8,
	"M35 66 C35 61 65 61 65 66 S35 71 35 66",
	false,
	true,
);
add(
	"waist_natural",
	"natural waist",
	"Level at marked natural waist, relaxed abdomen.",
	480,
	1650,
	8,
	"M36 73 C36 68 64 68 64 73 S36 78 36 73",
	false,
	false,
);
add(
	"hip_full",
	"hip/seat",
	"Fullest buttock and hip level, feet together, pockets empty.",
	700,
	1750,
	8,
	"M27 94 C27 87 73 87 73 94 S27 101 27 94",
	false,
	false,
);
add(
	"bust_front_arc",
	"front bust share",
	"On the full-bust loop read between marked sides across both BPs, not arm creases.",
	300,
	950,
	5,
	"M31 52 Q50 55 69 52",
	false,
	false,
);
add(
	"bust_upper_front_arc",
	"front upper chest",
	"Same side references on upper-chest loop.",
	260,
	850,
	5,
	"M31 45 Q50 48 69 45",
	false,
	false,
);
add(
	"underbust_front_arc",
	"front under-bust",
	"Side to side on the underbust loop.",
	230,
	880,
	5,
	"M33 59 Q50 62 67 59",
	false,
	true,
);
add(
	"blouse_hem_front_arc",
	"front bottom share",
	"Side to side at the exact marked blouse end.",
	230,
	970,
	5,
	"M35 66 Q50 69 65 66",
	false,
	true,
);
add(
	"bust_inhale_round",
	"breathing room",
	"Repeat bust loop on a comfortable inhalation; no forced breathing.",
	650,
	1650,
	8,
	"M31 52 C31 46 69 46 69 52 S31 58 31 52",
	false,
	false,
);
add(
	"blouse_hem_seated_round",
	"sitting room",
	"Repeat bottom loop sitting comfortably, same line.",
	520,
	1700,
	8,
	"M35 66 C35 61 65 61 65 66 S35 71 35 66",
	false,
	true,
);
add(
	"neck_round",
	"neck base",
	"Around intended collar seat above collarbone and base of neck behind.",
	250,
	580,
	5,
	"M43 27 C43 23 57 23 57 27 S43 31 43 27",
	false,
	true,
);
add(
	"shoulder_full",
	"shoulder tip to tip",
	"Tape across back over nape, bone end to bone end.",
	275,
	540,
	5,
	"M29 33 Q50 22 71 33",
	false,
	false,
);
add(
	"shoulder_span_projected",
	"straight shoulder span",
	"Take horizontal tip-to-tip projection with straightedge and vertical guides, arms relaxed.",
	270,
	520,
	5,
	"M29 33 H71",
	false,
	false,
);
add(
	"shoulder_seam",
	"neck to tip",
	"One actual HPS to shoulder tip along mid-shoulder, both sides.",
	65,
	190,
	5,
	"M57 27 L71 33",
	true,
	false,
);
add(
	"neck_base_half_width",
	"natural half neck",
	"Horizontal projection centre axis to HPS, independent of selected neckline.",
	45,
	110,
	5,
	"M50 27 H57",
	true,
	false,
);
add(
	"shoulder_drop",
	"slope in mm",
	"Level a ruler at natural HPS; read vertical fall to the same tip on each side.",
	5,
	90,
	4,
	"M71 27 V33",
	true,
	false,
);
add(
	"armhole_round",
	"armhole body loop",
	"One protocol: tape over tip, around arm root and under armpit back to tip. Lower arm naturally; flat, snug, no squeeze, no finger inside. Read each arm separately.",
	280,
	680,
	5,
	"M71 33 C60 34 63 54 70 49 S77 34 71 33",
	true,
	false,
);
add(
	"armhole_depth",
	"armhole depth",
	"Place a thin horizontal card gently under arm. From HPS horizontal measure vertically to card, not over surface. Record front and back views per side; remove card before loop.",
	120,
	285,
	5,
	"M65 27 V49",
	true,
	true,
);
add(
	"across_front",
	"cross front",
	"Crease to crease above bust with arms down at a marked level; record height below HPS.",
	230,
	500,
	5,
	"M32 43 H68",
	false,
	true,
);
add(
	"across_back",
	"cross back",
	"Crease to crease across back at recorded height. A reading 75 mm below neck needs its own level tag.",
	240,
	550,
	5,
	"M32 43 H68",
	false,
	true,
);
add(
	"across_level_front",
	"across level front",
	"Vertical below HPS at each cross-width reading. Record the actual marks, not guessed fractions.",
	60,
	230,
	5,
	"M57 27 V43",
	false,
	true,
);
add(
	"across_level_back",
	"across level back",
	"Vertical below HPS at each cross-width reading. Record the actual marks, not guessed fractions.",
	60,
	230,
	5,
	"M57 27 V43",
	false,
	true,
);
add(
	"hps_to_apex",
	"shoulder to bust point",
	"From natural HPS directly over the surface to supported BP.",
	165,
	420,
	4,
	"M57 27 Q63 40 60 52",
	true,
	true,
);
add(
	"apex_to_apex",
	"point to point",
	"Level straight bridge BP to BP, full span.",
	110,
	320,
	4,
	"M40 52 H60",
	false,
	true,
);
add(
	"apex_offset_front",
	"point from centre",
	"Horizontal centre-front to actual BP per side if unequal.",
	45,
	185,
	4,
	"M50 52 H60",
	true,
	true,
);
add(
	"apex_developed_depth",
	"point depth on drafting axis",
	"Start at HPS height directly above BP, tape down over surface parallel to centre front to BP.",
	165,
	390,
	4,
	"M60 27 V52",
	true,
	true,
);
add(
	"hps_to_underbust",
	"shoulder to under-bust",
	"Continue the direct HPS tape over BP to support line.",
	210,
	500,
	5,
	"M57 27 Q63 40 60 59",
	true,
	true,
);
add(
	"underbust_developed_front",
	"underbust developed front",
	"On the parallel BP / back blade paths from HPS level to fitted band join.",
	215,
	500,
	5,
	"M60 27 V59",
	true,
	true,
);
add(
	"underbust_developed_back",
	"underbust developed back",
	"On the parallel BP / back blade paths from HPS level to fitted band join.",
	215,
	500,
	5,
	"M60 27 V59",
	true,
	true,
);
add(
	"blouse_hem_developed_front",
	"blouse hem developed front",
	"Continue front parallel tape over BP and matching back tape over blade to hem tape.",
	250,
	550,
	5,
	"M60 27 V66",
	true,
	true,
);
add(
	"blouse_hem_developed_back",
	"blouse hem developed back",
	"Continue front parallel tape over BP and matching back tape over blade to hem tape.",
	230,
	530,
	5,
	"M60 27 V66",
	true,
	true,
);
add(
	"underarm_to_blouse_hem",
	"short side",
	"At side, vertical from underarm card to blouse hem; both sides.",
	70,
	310,
	5,
	"M48 49 V66",
	true,
	true,
);
add(
	"blouse_hem_drop_cf",
	"blouse hem drop cf",
	"Vertical from HPS horizontal to centre front/back hem, bridge front projection.",
	220,
	550,
	5,
	"M50 27 V66",
	false,
	true,
);
add(
	"blouse_hem_drop_cb",
	"blouse hem drop cb",
	"Vertical from HPS horizontal to centre front/back hem, bridge front projection.",
	220,
	550,
	5,
	"M50 27 V66",
	false,
	true,
);
add(
	"waist_length_front",
	"front waist length",
	"Natural HPS over BP to marked natural waist.",
	290,
	550,
	5,
	"M57 27 Q63 45 60 73",
	true,
	true,
);
add(
	"waist_length_back",
	"back waist length",
	"Nape straight down centre back to natural waist.",
	275,
	510,
	5,
	"M50 28 V73",
	false,
	false,
);
add(
	"nape_drop",
	"nape level",
	"Vertical from natural HPS horizontal to nape at centre back.",
	5,
	80,
	4,
	"M50 24 V29",
	false,
	false,
);
add(
	"hip_length",
	"shoulder to hip",
	"Continue matching front waist path to fullest hip mark.",
	430,
	800,
	5,
	"M57 27 Q63 45 60 94",
	true,
	true,
);
add(
	"waist_to_hip_side",
	"waist to hip",
	"Vertical at side between marked waist and fullest hip.",
	120,
	300,
	5,
	"M48 73 V94",
	true,
	true,
);
add(
	"upper_arm_round",
	"upper arm",
	"Round largest relaxed upper arm near armpit, each side.",
	190,
	550,
	8,
	"M69 54 C69 50 79 50 79 54 S69 58 69 54",
	true,
	false,
);
add(
	"arm_round_at_sleeve_end",
	"arm at sleeve edge",
	"Measure at agreed sleeve end with natural movement at that level.",
	145,
	550,
	8,
	"M70 61 C70 57 80 57 80 61 S70 65 70 61",
	true,
	true,
);
add(
	"elbow_length",
	"tip to elbow",
	"Outer shoulder tip to bent elbow along arm.",
	210,
	410,
	5,
	"M71 33 L77 72",
	true,
	false,
);
add(
	"elbow_round",
	"elbow",
	"At flexed elbow; record bend posture.",
	185,
	500,
	8,
	"M73 72 C73 68 82 68 82 72 S73 76 73 72",
	true,
	true,
);
add(
	"wrist_round",
	"wrist",
	"Round at wrist bone.",
	120,
	260,
	5,
	"M79 95 C79 91 86 91 86 95 S79 99 79 95",
	true,
	false,
);
add(
	"arm_length",
	"shoulder to wrist",
	"Tip via lightly bent elbow to wrist.",
	430,
	730,
	5,
	"M71 33 L77 72 L83 95",
	true,
	false,
);
add(
	"hand_pass_round",
	"hand passage",
	"Girth around widest hand held as for slipping a sleeve on.",
	145,
	320,
	5,
	"M79 101 C79 97 89 97 89 101 S79 105 79 101",
	true,
	false,
);
add(
	"head_pass_round",
	"head passage",
	"Largest head loop on intended donning path.",
	450,
	690,
	5,
	"M39 14 C39 8 61 8 61 14 S39 20 39 14",
	false,
	false,
);
add(
	"bottom_tie_round",
	"actual tie waist",
	"Mark cord/elastic/waistband top; measure level body round. Save `tie_level_note`.",
	500,
	1650,
	8,
	"M33 79 C33 74 67 74 67 79 S33 84 33 79",
	false,
	true,
);
add(
	"belt_join_round",
	"body at belt seam",
	"Mark bottom of chosen yoke/belt at sides and centres; measure around this join.",
	550,
	1750,
	8,
	"M30 87 C30 82 70 82 70 87 S30 92 30 87",
	false,
	true,
);
add(
	"outseam",
	"side to ankle",
	"From tie line top down side to ankle bone, not finished pant length.",
	700,
	1200,
	5,
	"M48 79 Q53 95 49 183",
	true,
	true,
);
add(
	"crotch_depth",
	"seated depth / aasan",
	"Sit upright on flat hard chair; vertical at side from marked tie top to seat.",
	220,
	380,
	5,
	"M39 79 V111",
	true,
	true,
);
add(
	"crotch_length",
	"through-crotch",
	"Offer private self-measurement over fitted clothes. Centre back tie top between legs to centre front tie top, following body without tightening. Stand naturally.",
	500,
	1050,
	5,
	"M32 79 Q25 117 50 111 Q68 106 63 79",
	false,
	true,
);
add(
	"thigh_round",
	"thigh",
	"Largest thigh close to top; record vertical position.",
	380,
	950,
	8,
	"M51 112 C51 106 72 106 72 112 S51 118 51 112",
	true,
	true,
);
add(
	"knee_round",
	"knee",
	"Around knee, slightly bent.",
	270,
	600,
	8,
	"M55 144 C55 139 69 139 69 144 S55 149 55 144",
	true,
	false,
);
add(
	"calf_round",
	"calf",
	"Fullest part of calf on each side.",
	250,
	560,
	8,
	"M56 158 C56 152 70 152 70 158 S56 164 56 158",
	true,
	false,
);
add(
	"ankle_round",
	"ankle",
	"Around ankle bone, not around heel.",
	160,
	350,
	5,
	"M59 183 C59 179 68 179 68 183 S59 187 59 183",
	true,
	false,
);
add(
	"heel_pass_round",
	"heel/instep",
	"Point foot as for dressing; diagonal loop over heel and highest instep.",
	240,
	440,
	5,
	"M59 181 C62 176 76 190 72 193 S55 187 59 181",
	true,
	false,
);

export function fields(style: string) {
	if (style === unsupported || !options("").includes(style)) return [];
	const bottom = /pant|salwar/.test(style);
	const blouse = style.includes("blouse");
	const primary = bottom
		? [
				"bottom_tie_round",
				"hip_full",
				"outseam",
				"crotch_depth",
				"crotch_length",
			]
		: ["bust_full", "shoulder_full", "armhole_round", "upper_arm_round"];
	if (blouse)
		primary.push(
			"blouse_hem_round",
			"hps_to_apex",
			"apex_to_apex",
			"bust_upper",
			"underbust",
		);
	else if (style === "Straight kameez")
		primary.push(
			"waist_natural",
			"hip_full",
			"waist_length_front",
			"hip_length",
		);
	else if (!bottom) primary.push("hip_full");
	if (style === "Belted churidar pant")
		primary.push(
			"thigh_round",
			"knee_round",
			"calf_round",
			"ankle_round",
			"heel_pass_round",
		);
	const list = register.filter(({ id }) => {
		if (primary.includes(id) || id === "height") return true;
		const leg =
			/^(belt_join|thigh|knee|calf|ankle|heel|bottom_|outseam|crotch)/.test(id);
		if (bottom)
			return (
				leg &&
				!(style === "Straight pant" && /calf|ankle|belt_join/.test(id)) &&
				!(style.includes("salwar") && /thigh|knee|calf|ankle/.test(id))
			);
		return (
			!leg &&
			(blouse
				? !/^(hip_|waist_|nape_drop)/.test(id)
				: !/blouse|underbust|developed|inhale|upper_front_arc/.test(id))
		);
	});
	const rank = (f: Field) =>
		primary.indexOf(f.id) < 0 ? 100 : primary.indexOf(f.id);
	return list.sort((a, b) => rank(a) - rank(b));
}
