import type { Field } from "../measurements/dictionary";

export type Path = Field & {
	basis:
		| "Flat"
		| "Developed"
		| "Seam walk"
		| "Full round"
		| "Straight"
		| "Reserve";
	bottom: boolean;
	span?: string;
};
export function opensFastening(field: Field) {
	return field.id === "opening_length" || field.id === "ankle_slit";
}

export function paths(job: string, legacy = false): Path[] {
	const bottom = ["Straight pant", "Churidar", "Salwar"].includes(job);
	const blouse = job === "Saree blouse";
	const top = blouse || job === "Kurti" || job === "Kameez";
	const list: Path[] = [];
	if (!top && !bottom) return list;
	function add(
		id: string,
		label: string,
		basis: Path["basis"],
		min: number,
		max: number,
		path: string,
		method: string,
		paired = false,
		view = "front",
		span?: string,
	) {
		for (const side of paired ? ["left", "right"] : ["both"]) {
			list.push({
				key: [id, side, view].join("/"),
				id,
				label: label + (paired ? " · " + side : ""),
				basis,
				method,
				side,
				view,
				min,
				max,
				path,
				bottom,
				level: true,
				limit: basis === "Full round" && id !== "sample_armhole_loop" ? 8 : 5,
				...(span ? { span } : {}),
			});
		}
	}
	function round(
		id: string,
		label: string,
		min: number,
		max: number,
		y: number,
	) {
		const walk =
			"At the marked " +
			label.toLowerCase() +
			" level with darts sewn, walk from one side seam around the closed garment back to that mark. Count overlap once.";
		add(
			id,
			label + " · finished round",
			"Full round",
			min,
			max,
			`M20 ${y} a30 6 0 1 0 60 0 a30 6 0 1 0 -60 0`,
			walk,
		);
		for (const view of ["front", "back"]) {
			add(
				id + "_" + view,
				label + " · " + view + " span",
				"Developed",
				1,
				max,
				`M20 ${y} Q50 ${y + 9} 80 ${y}`,
				"Follow the shaped " +
					view +
					" from one side seam to the other at the marked " +
					label.toLowerCase() +
					" level. Use the same marks on both panels. Count the fastening once.",
				false,
				view,
				id,
			);
		}
	}
	if (top) {
		add(
			"sample_chest_flat",
			"Chest · flat width",
			"Flat",
			280,
			900,
			"M20 48 H80",
			"Straight across the closed chest from edge to edge. A single width cannot give a round.",
		);
		add(
			"sample_hem_flat",
			"Hem · flat width",
			"Flat",
			230,
			1100,
			"M20 110 H80",
			"Straight between the two edges of the closed hem. Never double this width.",
		);
		round("sample_bust_finished", "Bust", 650, 1800, 49);
		round("sample_hem_finished", "Hem", 500, 8000, 108);
	}
	round("sample_waist_finished", "Waist", 480, 1800, bottom ? 12 : 72);
	if (!blouse) round("sample_hip_finished", "Hip", 700, 1950, bottom ? 35 : 92);
	if (bottom) {
		add(
			"sample_leg_flat",
			"Leg · flat width",
			"Flat",
			80,
			800,
			"M54 77 H80",
			"Measure one leg edge to edge. Name thigh, knee or opening and slit status. Check both panels separately.",
			true,
		);
		for (const view of ["front", "back"])
			add(
				"sample_rise_" + view,
				"Rise · " + view,
				"Seam walk",
				view === "front" ? 170 : 190,
				view === "front" ? 550 : 650,
				"M50 10 Q42 43 50 55",
				"Follow the " +
					view +
					" centre from the fastened band top to the inseam intersection. Include the band once.",
				false,
				view,
			);
		add(
			"bottom_length",
			"Finished side length",
			"Developed",
			600,
			1300,
			"M80 10 V110",
			"From tie top to finished side hem including the band, before gathers.",
			true,
		);
		add(
			"bottom_opening",
			"Leg opening · full round",
			"Full round",
			180,
			1000,
			"M53 109 a13.5 4 0 1 0 27 0 a13.5 4 0 1 0 -27 0",
			"Walk one closed leg hem from the inseam back to it.",
			true,
		);
		add(
			"leg_width_knee",
			"Knee · full round",
			"Full round",
			280,
			1000,
			"M53 77 a13.5 4 0 1 0 27 0 a13.5 4 0 1 0 -27 0",
			"Walk one leg at the marked knee from the inseam back to it.",
			true,
		);
		if (job === "Straight pant")
			add(
				"waistband_depth",
				"Waistband depth",
				"Straight",
				15,
				100,
				"M80 10 V19",
				"From band top to trouser join at the side.",
				true,
			);
		else
			add(
				"belt_depth",
				"Belt depth",
				"Straight",
				80,
				280,
				"M80 10 V28",
				"Tie top to bottom of joined belt at the side.",
				true,
			);
		if (job === "Churidar")
			add(
				"ankle_slit",
				"Ankle slit",
				"Seam walk",
				0,
				180,
				"M53 110 V98",
				"Unfasten the slit. Follow the usable opening up the inseam from the hem.",
				true,
			);
	} else {
		add(
			"sample_shoulder_span",
			"Shoulder span",
			"Straight",
			230,
			550,
			"M24 16 H76",
			"Across the closed back between the two sleeve joins.",
			false,
			"back",
		);
		for (const view of ["front", "back"]) {
			add(
				"sample_armhole_" + view,
				"Armhole seam · " + view,
				"Seam walk",
				110,
				400,
				"M76 16 Q60 35 80 44",
				"From shoulder join to side seam along the " +
					view +
					" armhole stitch curve. Exclude the cut edge.",
				true,
				view,
				"sample_armhole_loop",
			);
			add(
				"sample_cap_" + view,
				"Sleeve cap · " + view,
				"Seam walk",
				110,
				430,
				"M76 16 Q75 36 80 44",
				"Walk the " +
					view +
					" crown stitching from the true shoulder mark to the underarm. Leave unknown if easing obscures it.",
				true,
				view,
			);
			add(
				view + "_neck_depth",
				"Neck depth · " + view,
				"Straight",
				view === "front" ? 35 : 10,
				view === "front" ? 320 : 360,
				"M50 10 V26",
				"Vertical from the horizontal through the neck–shoulder join to the finished centre " +
					view +
					" neck.",
				false,
				view,
			);
			add(
				view + "_overlap",
				"Fastened overlap · " + view,
				"Straight",
				0,
				45,
				"M46 47 H54",
				"Perpendicular across the fastened overlap once. Exclude the rest of the strip.",
				false,
				view,
			);
			const front = view === "front";
			add(
				blouse
					? "blouse_length_" + view
					: front
						? "kameez_length"
						: "kameez_length_back",
				"Finished length · " + view,
				"Developed",
				blouse ? (front ? 250 : 230) : 550,
				blouse ? (front ? 550 : 530) : 1450,
				"M62 10 Q70 47 62 110",
				"Natural neck–shoulder join over the " +
					(front ? "bust point" : "blade") +
					" to the finished lower edge.",
				true,
				view,
			);
			if (blouse)
				add(
					"blouse_band_depth_" + view,
					"Band depth · " + view,
					"Developed",
					20,
					180,
					"M62 91 V110",
					"Follow the mounted band from join to finished edge at the same mark.",
					true,
					view,
				);
		}
		add(
			"sample_armhole_loop",
			"Armhole · full loop",
			"Full round",
			220,
			800,
			"M76 16 Q60 35 80 44 Q95 32 76 16",
			"Walk one armhole stitch line from shoulder to underarm and back to the same shoulder mark.",
			true,
		);
		add(
			"sample_dart_tip_path",
			"Dart tip path",
			"Developed",
			100,
			500,
			"M62 10 Q66 28 64 55",
			"Name the dart. Follow from the neck–shoulder join to the stitched tip, never the body apex.",
			true,
		);
		add(
			"sample_dart_tip_x",
			"Dart tip · horizontal",
			"Straight",
			10,
			350,
			"M50 55 H64",
			"Name the dart and centre line. Measure horizontally to the stitched tip.",
			true,
		);
		add(
			"sample_dart_tip_y",
			"Dart tip · vertical",
			"Straight",
			50,
			500,
			"M64 10 V55",
			"Name the dart. Measure vertically from neck–shoulder level to its stitched tip.",
			true,
		);
		add(
			"neck_width",
			"Full neck width",
			"Straight",
			100,
			320,
			"M38 10 H62",
			"Horizontal between both finished neck–shoulder points.",
		);
		add(
			"sleeve_length",
			"Sleeve length",
			"Developed",
			100,
			700,
			"M76 16 L98 36",
			"Outside from shoulder tip to finished sleeve edge.",
			true,
		);
		add(
			"sleeve_opening",
			"Sleeve opening · full round",
			"Full round",
			150,
			650,
			"M82 46 Q85 35 98 36 Q96 48 82 46",
			"Walk the closed sleeve end from underarm seam to the same mark, including any band.",
			true,
		);
		if (legacy) {
			add(
				"opening_length",
				"Usable opening",
				"Developed",
				25,
				1200,
				"M50 26 V77",
				"Unfasten and follow the usable opening from top to bottom. State front or back.",
			);
		} else {
			for (const view of ["front", "back"]) {
				add(
					"opening_length",
					"Usable opening · " + view,
					"Developed",
					25,
					1200,
					view === "back" ? "M50 15 V77" : "M50 26 V77",
					"Unfasten the " +
						view +
						" closure. Follow the usable opening from its top to its bottom along that edge.",
					false,
					view,
				);
			}
		}
		add(
			"hook_spacing",
			"Hook spacing",
			"Straight",
			10,
			100,
			"M50 37 V49",
			"From one hook centre to the next. Identify the pair.",
		);
		add(
			"collar_height",
			"Collar height",
			"Straight",
			10,
			100,
			"M50 26 V17",
			"From the collar join to its finished upper edge.",
		);
		if (!blouse) {
			add(
				"slit_start_from_hps",
				"Side slit start",
				"Straight",
				400,
				1150,
				"M80 10 V89",
				"Vertical from neck–shoulder level to the top of the side slit.",
				true,
			);
			add(
				"hem_sweep",
				"Full hem sweep",
				"Full round",
				750,
				8000,
				"M20 109 a30 5 0 1 0 60 0 a30 5 0 1 0 -60 0",
				"Walk the whole finished bottom edge back to your starting mark.",
			);
			add(
				"yoke_length",
				"Yoke length",
				"Developed",
				210,
				520,
				"M62 10 Q70 47 62 70",
				"Neck–shoulder join over bust point to the shaped join.",
				true,
			);
		}
	}
	add(
		"sample_side_inlay",
		"Side inlay per edge",
		"Reserve",
		0,
		75,
		"M80 64 H88",
		"Inside from stitched side to the margin. Name the edge. A reserve is never ease.",
		true,
	);
	return list;
}
