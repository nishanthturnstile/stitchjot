import { display, markedLevel, scale, type Fact } from "./model";
import type { Field } from "./dictionary";

function value(f: Fact) {
	return !f.changed && (f.result !== null || !f.disagrees)
		? (f.result ?? f.values[0] ?? 0) / scale
		: 0;
}

function compatible(a: Fact, b: Fact, sameMark = false) {
	return (
		(a.side === b.side || a.side === "both" || b.side === "both") &&
		markedLevel(a.support) === markedLevel(b.support) &&
		(!sameMark || markedLevel(a.level) === markedLevel(b.level))
	);
}

function raw(a: Fact) {
	return (
		a.label +
		(a.level ? " · " + a.level : "") +
		" " +
		a.reads
			.map(
				(r, i) =>
					r.raw + " " + r.unit + " (" + display(a.values[i]!, "in") + ")",
			)
			.join(", ")
	);
}

export function checks(list: Field[], facts: Fact[]) {
	const warnings = new Set<string>();
	for (const f of facts) {
		const field = list.find((k) => k.key === f.key)!;
		if (
			f.values.some(
				(x) =>
					x < field.min * scale ||
					x > field.max * scale ||
					(f.id === "apex_to_apex" && x <= 114.3 * scale),
			)
		)
			warnings.add(
				raw(f) +
					" — Is this the whole path? Check the unit, tape tick and landmarks.",
			);
		const a = value(f);
		if (!a) continue;
		function compare(
			id: string,
			test: (b: number) => boolean,
			message: string,
			{ view, sameMark }: { view?: string; sameMark?: boolean } = {},
		) {
			for (const g of facts.filter(
				(x) =>
					x.id === id &&
					compatible(f, x, sameMark) &&
					(!view || x.view === view),
			)) {
				if (value(g) && test(value(g)))
					warnings.add(raw(f) + " · " + raw(g) + " — " + message);
			}
		}
		const ratio = (id: string, min: number, max: number, message: string) =>
			compare(id, (b) => a / b < min || a / b > max, message);
		const torso = "Check the marked level and support. Repeat both loops.";
		const arm =
			"Re-mark the shoulder tip and neck join. Check the loop and vertical card depth with the arm down.";
		const leg = "Check the tie mark, seated vertical and full curve privately.";
		switch (f.id) {
			case "waist_natural":
				compare("bust_full", (b) => a > b, torso);
				compare("hip_full", (b) => a > b + 60, torso);
				break;
			case "bust_upper":
				ratio("bust_full", 0.72, 1, torso);
				break;
			case "underbust":
				compare("bust_full", (b) => a >= b, torso);
				break;
			case "bust_inhale_round":
				compare("bust_full", (b) => a < b, torso, { sameMark: true });
				break;
			case "shoulder_full":
				ratio(
					"bust_full",
					0.25,
					0.55,
					"Check both tips, nape and the full bust loop.",
				);
				break;
			case "shoulder_span_projected":
				compare(
					"shoulder_full",
					(b) => a > b + 5,
					"Check straight span against the nape route.",
				);
				break;
			case "shoulder_seam": {
				const shoulder = (id: string) =>
					facts.find((g) => g.id === id && compatible(f, g, true) && value(g));
				const span = shoulder("shoulder_span_projected");
				const neck = shoulder("neck_base_half_width");
				const drop = shoulder("shoulder_drop");
				if (
					span &&
					neck &&
					drop &&
					Math.abs(Math.hypot(value(span) / 2 - value(neck), value(drop)) - a) >
						8
				) {
					warnings.add(
						[span, neck, drop, f].map(raw).join(" · ") +
							" — For a symmetric shoulder, recheck the horizontal span, half neck, vertical drop and neck-to-tip seam on this side.",
					);
				}
				break;
			}
			case "across_front":
			case "across_back":
				compare(
					"shoulder_span_projected",
					(b) => a > b + (f.id === "across_front" ? 20 : 40),
					"Check crease height and tip span.",
				);
				break;
			case "apex_to_apex":
				ratio(
					"bust_full",
					0.13,
					0.31,
					"Check both points with the intended support.",
				);
				break;
			case "armhole_round":
				ratio("bust_full", 0.3, 0.65, arm);
				break;
			case "armhole_depth":
				ratio("armhole_round", 0.28, 0.6, arm);
				compare("shoulder_drop", (b) => a <= b, arm);
				if (f.view === "front")
					compare("armhole_depth", (b) => Math.abs(a - b) > 12, arm, {
						view: "back",
						sameMark: true,
					});
				break;
			case "upper_arm_round":
				compare("armhole_round", (b) => a >= b, arm);
				break;
			case "hip_length":
				compare(
					"waist_length_front",
					(b) => a - b < 150 || a - b > 240,
					"Check the same front path over the bust point to waist and hip.",
				);
				break;
			case "hps_to_apex":
			case "hps_to_underbust":
				compare(
					"waist_length_front",
					(b) => a >= b,
					"Recheck landmark order from the neck join.",
				);
				if (f.id === "hps_to_apex")
					compare(
						"hps_to_underbust",
						(b) => a >= b,
						"Check point and support line.",
					);
				break;
			case "crotch_length":
				ratio("hip_full", 0.6, 0.85, leg);
				compare("crotch_depth", (b) => a / b < 1.8 || a / b > 3.2, leg, {
					sameMark: true,
				});
				break;
			case "outseam":
				compare("crotch_depth", (b) => a <= b, leg, { sameMark: true });
				break;
			case "thigh_round":
				compare(
					"knee_round",
					(b) => a <= b,
					"Recheck one leg and the knee bend.",
				);
				break;
			case "calf_round":
				compare(
					"knee_round",
					(b) => a > b + 40,
					"Check the fullest calf and bent knee.",
				);
				break;
			case "ankle_round":
				compare(
					"heel_pass_round",
					(b) => a >= b,
					"Recheck ankle bone and diagonal heel loop.",
				);
				break;
			default:
				if (f.id.endsWith("_front_arc"))
					compare(
						(
							{ bust: "bust_full", blouse_hem: "blouse_hem_round" } as Record<
								string,
								string
							>
						)[f.id.slice(0, -10)] ?? f.id.slice(0, -10),
						(b) => a / b < 0.4 || a / b > 0.63,
						"Mark both sides and repeat the full loop and front share together.",
						{ sameMark: true },
					);
		}
	}
	return [...warnings];
}
