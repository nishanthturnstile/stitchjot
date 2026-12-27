// Measurement specification §§2, 4 and 5. These lists describe intake, with
// no dependency on a drafting method being available in the application.
export const changes = {
	body: "Body or posture changed",
	support: "Support or tape method changed",
	style: "Construction changed",
	hem: "Hem or band mark moved",
	tie: "Trouser tie mark moved",
	sleeve: "Sleeve end moved",
} as const;
export type Change = keyof typeof changes;
export type Mark = "hem" | "tie" | "sleeve";
export const marks: Record<Mark, string> = {
	hem: "Hem mark",
	tie: "Tie mark",
	sleeve: "Sleeve end mark",
};

export function markFor(id: string): Mark | undefined {
	if (/blouse_hem|underarm_to_blouse_hem/.test(id)) return "hem";
	if (/bottom_tie_round|outseam|crotch/.test(id)) return "tie";
	if (id === "arm_round_at_sleeve_end") return "sleeve";
}

// Stable BODY paths from §4. Other registered BODY paths are volatile.
const stable = new Set([
	"height",
	"shoulder_full",
	"shoulder_span_projected",
	"shoulder_seam",
	"neck_base_half_width",
	"shoulder_drop",
	"armhole_depth",
	"across_front",
	"across_back",
	"across_level_front",
	"across_level_back",
	"waist_length_front",
	"waist_length_back",
	"nape_drop",
	"hip_length",
	"waist_to_hip_side",
	"elbow_length",
	"wrist_round",
	"arm_length",
	"hand_pass_round",
	"head_pass_round",
	"outseam",
	"ankle_round",
	"heel_pass_round",
]);
export function ageMonths(id: string, fittedOrRecent: boolean) {
	return stable.has(id) ? 24 : fittedOrRecent ? 3 : 6;
}

export const designFields: Record<string, readonly [string, number, number]> = {
	front_neck_depth: ["Front neck depth", 35, 320],
	back_neck_depth: ["Back neck depth", 10, 360],
	neck_width: ["Finished neck width", 100, 320],
	sleeve_length: ["Finished sleeve length", 100, 700],
	sleeve_opening: ["Finished sleeve end round", 150, 650],
	opening_length: ["Usable opening length", 25, 1200],
	collar_height: ["Collar height", 10, 100],
	blouse_length_front: ["Front blouse length", 250, 550],
	blouse_length_back: ["Back blouse length", 230, 530],
	blouse_band_depth_front: ["Front band depth", 20, 180],
	blouse_band_depth_back: ["Back band depth", 20, 180],
	front_overlap: ["Front fastening overlap", 0, 45],
	back_overlap: ["Back fastening overlap", 0, 45],
	hook_spacing: ["Hook spacing", 10, 100],
	kameez_length: ["Front top length", 550, 1450],
	kameez_length_back: ["Back top length", 550, 1450],
	slit_start_from_hps: ["Side slit start from neck–shoulder join", 400, 1150],
	hem_sweep: ["Finished hem sweep", 750, 8000],
	bottom_length: ["Finished side length", 600, 1300],
	bottom_opening: ["Finished leg opening round", 180, 1000],
	leg_width_knee: ["Finished knee round", 280, 1000],
	vertical_rise_ease: ["Agreed vertical rise ease", 0, Infinity],
	through_crotch_ease: ["Agreed through-crotch ease", 0, Infinity],
	waistband_depth: ["Waistband depth", 15, 100],
	belt_depth: ["Belt depth", 80, 280],
	ankle_slit: ["Ankle slit length", 0, 180],
	churidar_gather_extra: ["Extra gather length", 70, 500],
};

type Choices = {
	style: string;
	sleeve: string;
	closure: string;
	waistShaped: boolean;
	slit: boolean;
	band: boolean;
	collar: boolean;
	restrictive: boolean;
};
export function checklist(s: Choices) {
	const blouse = s.style.endsWith("blouse");
	const bottom = /pant|salwar/.test(s.style);
	const kurti = s.style === "A-line kurti";
	const churidar = s.style === "Belted churidar pant";
	const salwar = s.style === "Plain salwar with belt";
	const straightPant = s.style === "Straight pant";
	const kameez = s.style === "Straight kameez";
	const supported =
		s.style === "Darted blouse" || kurti || kameez || straightPant;
	const upper = ["bust_full", "shoulder_full", "armhole_round"];
	if (s.sleeve !== "Sleeveless") upper.push("upper_arm_round");
	const shaped = [
		"armhole_depth",
		"shoulder_drop",
		"shoulder_span_projected",
		"shoulder_seam",
		"neck_base_half_width",
		"across_front",
		"across_back",
	];
	if (s.sleeve !== "Sleeveless") shaped.push("arm_round_at_sleeve_end");
	const fullBody = [...shaped];
	const body = bottom ? ["bottom_tie_round", "hip_full", "outseam"] : upper;
	const design = bottom
		? ["bottom_length", "bottom_opening"]
		: ["front_neck_depth", "back_neck_depth", "neck_width"];
	const fullDesign: string[] = [];
	if (!bottom && s.sleeve !== "Sleeveless")
		design.push("sleeve_length", "sleeve_opening");
	if (blouse) {
		body.push(
			"blouse_hem_round",
			"hps_to_apex",
			"apex_to_apex",
			s.band ? "underbust" : "bust_upper",
		);
		design.push("blouse_length_front");
		fullBody.push(
			"bust_upper",
			"bust_front_arc",
			"bust_upper_front_arc",
			"blouse_hem_front_arc",
			"apex_developed_depth",
			"blouse_hem_developed_front",
			"blouse_hem_developed_back",
			"underarm_to_blouse_hem",
			"bust_inhale_round",
			"blouse_hem_seated_round",
		);
		fullDesign.push("blouse_length_back");
		if (s.band) {
			fullBody.push(
				"underbust",
				"underbust_front_arc",
				"hps_to_underbust",
				"underbust_developed_front",
				"underbust_developed_back",
			);
			fullDesign.push("blouse_band_depth_front", "blouse_band_depth_back");
		}
	} else if (kurti || kameez) {
		body.push("hip_full");
		design.push("kameez_length");
		fullDesign.push("kameez_length_back");
		if (kurti) design.push("hem_sweep");
		if (kameez || s.waistShaped) body.push("waist_natural");
		if (kameez) body.push("waist_length_front", "hip_length");
		if (kameez || s.slit || s.waistShaped)
			fullBody.push(
				"waist_length_front",
				"waist_length_back",
				"nape_drop",
				"waist_to_hip_side",
				"hip_length",
			);
		if (s.slit) design.push("slit_start_from_hps");
	} else if (bottom) {
		fullBody.length = 0;
		if (!salwar) body.push("crotch_depth", "crotch_length");
		if (straightPant) {
			fullBody.push("thigh_round", "knee_round", "heel_pass_round");
			fullDesign.push(
				"leg_width_knee",
				"vertical_rise_ease",
				"through_crotch_ease",
			);
		}
		if (churidar) {
			body.push(
				"thigh_round",
				"knee_round",
				"calf_round",
				"ankle_round",
				"heel_pass_round",
			);
			design.push("belt_depth", "churidar_gather_extra", "ankle_slit");
		}
		if (salwar) design.push("belt_depth");
	}
	if (!bottom) {
		if (s.sleeve === "Elbow length" || s.sleeve === "Full length")
			fullBody.push("elbow_length", "elbow_round");
		if (s.sleeve === "Full length") fullBody.push("arm_length", "wrist_round");
		if (s.restrictive && s.sleeve !== "Sleeveless")
			fullBody.push("hand_pass_round");
		if (s.collar) {
			fullBody.push("neck_round");
			fullDesign.push("collar_height");
		}
		if (s.closure === "Pullover" || s.closure === "Partial opening") {
			fullBody.push("head_pass_round");
			if (s.closure === "Partial opening") fullDesign.push("opening_length");
		}
		if (s.closure === "Front hooks" || s.closure === "Back hooks")
			fullDesign.push(
				s.closure === "Front hooks" ? "front_overlap" : "back_overlap",
				"hook_spacing",
			);
	}
	return {
		supported,
		known: blouse || bottom || kurti || kameez,
		body: [...new Set(body)],
		fullBody: [...new Set([...body, ...fullBody])],
		design,
		fullDesign: [...new Set([...design, ...fullDesign])],
	};
}
