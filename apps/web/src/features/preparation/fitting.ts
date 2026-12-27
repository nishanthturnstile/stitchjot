import { markedLevel, parse, scale } from "../measurements/model";
import { targets, type Choice, type Preference } from "../orders/fitting/model";
import { designFields } from "./requirements";
import { fields } from "../measurements/dictionary";
import type { ChangeTimes, Input, Source } from "./model";

export type Adjustment = {
	fitting: string;
	label: string;
	key: string;
	choice: Choice["choice"];
	applied: number;
	base: number | null;
	target: number | null;
	sampleIncludesChange: boolean;
};

export function preferenceMatches(
	p: Preference,
	input: Input,
	cutoffs: ChangeTimes,
) {
	const mark = p.key.startsWith("blouse_hem")
		? input.marks.hem
		: p.key.startsWith("bottom_tie")
			? input.marks.tie
			: "";
	return (
		p.style === input.style &&
		markedLevel(p.mark) === markedLevel(mark) &&
		markedLevel(p.support) === markedLevel(input.support) &&
		!cutoffs.body &&
		!cutoffs.support &&
		!input.changed.some((c) => c === "body" || c === "support")
	);
}

export function resolveFitting(
	preferences: Preference[],
	input: Input,
	cutoffs: ChangeTimes,
	selected: Record<string, Source>,
	design: Record<string, number>,
) {
	const adjustments: Adjustment[] = [];
	const errors: string[] = [];
	for (const entry of input.fitting ?? []) {
		const preference = preferences.find((p) => p.fitting === entry.fitting);
		if (!preference) {
			errors.push(
				"The confirmed fitting changed. Remove the earlier choice and review the saved source.",
			);
			continue;
		}
		const key = preference.key.split("/")[0]!;
		const label = targets[preference.key];
		const selectedBasis = selected[preference.key];
		const sample = selectedBasis?.kind === "SAMPLE" ? selectedBasis : null;
		const manual = parse(entry.base.raw, entry.base.unit);
		const base = sample ? sample.proposal.target : (design[key] ?? manual);
		const record: Adjustment = {
			fitting: preference.fitting,
			label,
			key,
			choice: entry.choice,
			applied: 0,
			base,
			target: base,
			sampleIncludesChange: false,
		};
		if (entry.choice === "Ignore") {
			adjustments.push(record);
			continue;
		}
		if (!preferenceMatches(preference, input, cutoffs)) {
			errors.push(
				label +
					" · Review the current construction, marks and support before using this fitting.",
			);
			continue;
		}
		if (sample && (!entry.sample || entry.sampleRef !== sample.ref)) {
			errors.push(
				label +
					" · Check whether this selected sample already includes the fitting change.",
			);
			continue;
		}
		if (sample && entry.sample === "Includes change") {
			if (entry.choice === "Change") {
				errors.push(
					label + " · Use an unadjusted base to apply a replacement amount.",
				);
				continue;
			}
			adjustments.push({ ...record, sampleIncludesChange: true });
			continue;
		}
		const replacement = parse(entry.replacement.raw, entry.replacement.unit);
		const delta =
			entry.choice === "Keep"
				? preference.delta
				: replacement === null
					? null
					: replacement * (entry.direction === "Decrease" ? -1 : 1);
		const target = base === null || delta === null ? null : base + delta;
		const body = fields(input.style).find(
			(field) => field.key === preference.key,
		);
		const bounds =
			designFields[key] ??
			(body ? ([body.label, body.min, body.max] as const) : undefined);
		if (
			base === null ||
			delta === null ||
			target === null ||
			!Number.isSafeInteger(target) ||
			target <= 0 ||
			(bounds && (target < bounds[1] * scale || target > bounds[2] * scale))
		) {
			errors.push(
				label +
					" · Enter a valid finished base and adjustment within this measurement’s range.",
			);
			continue;
		}
		adjustments.push({ ...record, applied: delta, target });
	}
	return { adjustments, errors };
}
