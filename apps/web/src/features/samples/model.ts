import { z } from "zod";
import {
	markedLevel,
	observation,
	observationKey,
	parse,
	scale,
	units,
	type Fact,
	type Unit,
} from "../measurements/model";
import { paths, type Path } from "./dictionary";

const text = z
	.string()
	.max(300)
	.refine((s) => !s.includes("\0"));
const key = z
	.string()
	.min(1)
	.max(1200)
	.refine((s) => !s.includes("\0"));
export const details = {
	condition: "Condition now",
	style: "Style",
	closure: "Closure and position",
	stretch: "Stretch or distortion",
	alterations: "Alterations",
	laundering: "Laundering or shrinkage",
	damage: "Damage or wear",
	instructions: "What to copy or change",
};
export const assessment = z.strictObject({
	fits: z.enum(["Unknown", "Yes", "No", "Declined"]),
	comparable: z.boolean(),
	condition: text,
	style: text,
	closure: text,
	stretch: text,
	alterations: text,
	laundering: text,
	damage: text,
	instructions: text,
});
export type Assessment = z.infer<typeof assessment>;
export const change = z.strictObject({
	direction: z.enum(["As measured", "Increase", "Decrease"]),
	raw: z.string().max(40),
	unit: z.enum(units),
});
export type Change = z.infer<typeof change>;
const identity = { wearer: z.uuid(), item: z.uuid(), article: z.uuid() };
const edit = z.discriminatedUnion("action", [
	z.strictObject({
		action: z.literal("assess"),
		day: z.iso.date(),
		assessment,
	}),
	z.strictObject({
		action: z.literal("reassess"),
		assessment,
		retain: z.literal(true),
	}),
	z.strictObject({
		action: z.literal("continue"),
		changes: z.array(observation).min(1).max(128),
		target: z.null(),
	}),
	z.strictObject({
		action: z.enum(["correct", "retake"]),
		changes: z.array(observation).length(1),
		target: key,
	}),
	z.strictObject({ action: z.literal("copy"), target: key, change }),
]);
export const request = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("list"), ...identity }),
	z.strictObject({
		op: z.literal("check"),
		...identity,
		command: z.uuid(),
		abandon: z.boolean(),
	}),
	z.strictObject({
		op: z.literal("save"),
		...identity,
		command: z.uuid(),
		version: z.int().nonnegative(),
		basisVersion: z.int().positive(),
		job: text,
		custom: text,
		edit,
	}),
]);
export type Request = z.infer<typeof request>;
export type Write = Extract<Request, { op: "save" }>;
export type Link = Pick<Write, "item" | "article" | "wearer">;
export type SampleFact = Fact & { rechecked?: number };
export type Revision = Link &
	Pick<Write, "job" | "custom" | "version"> & {
		day: string;
		basisVersion: number | null;
		replacement: string | null;
		protocol: string;
		saved: string;
		assessment: Assessment;
		observations: SampleFact[];
		action: Write["edit"]["action"];
		target: string | null;
		proposals: Proposal[];
	};
export type History = {
	status: "history";
	rows: Revision[];
	basisVersion: number;
	job: string;
	custom: string;
	tag: string;
	received: string;
	returned: string | null;
	name: string;
	owner: string;
	family: string;
	condition: string;
	unit: Unit;
	today: string;
	archived: boolean;
};
export type Result =
	| History
	| { status: "saved"; row: Revision }
	| {
			status:
				| "invalid"
				| "stale"
				| "missing"
				| "abandoned"
				| "denied"
				| "unavailable"
				| "returned"
				| "mismatch";
	  };

export function incomplete(a: Assessment) {
	if (a.fits !== "Yes") return "Confirm that the sample fits now.";
	if (!a.comparable)
		return "Check condition and compatibility. Re-walk after wear, stretch, alterations or washing.";
	if (![a.condition, a.style, a.closure, a.instructions].every((s) => s.trim()))
		return "Record condition, style, closure and what to copy or change.";
}

export type Source = {
	key: string;
	path: Path;
	level: string;
	value: number;
	refs: string[];
	warning: string;
};
export function sources(job: string, facts: SampleFact[], legacy = false) {
	const list = paths(job, legacy);
	const results: Source[] = [];
	for (const f of facts) {
		const path = list.find((p) => p.key === f.key)!;
		if (
			!f.result ||
			path.basis === "Flat" ||
			path.basis === "Reserve" ||
			path.span
		)
			continue;
		results.push(source(path, f.level, f.result, [f]));
	}
	// Only front and back walks of the same path, side and marks can close a loop.
	for (const front of facts) {
		if (!front.result || front.view !== "front") continue;
		const span = list.find((p) => p.key === front.key)?.span;
		if (!span) continue;
		const loop = list.find((p) => p.id === span && p.side === front.side)!;
		const same = facts.filter(
			(f) =>
				f.side === front.side &&
				markedLevel(f.level) === markedLevel(front.level) &&
				f.support === front.support,
		);
		const back = same.find(
			(f) =>
				f.view === "back" && list.find((p) => p.key === f.key)?.span === span,
		);
		if (!back?.result) continue;
		const sum = front.result + back.result;
		const direct = facts.find(
			(f) =>
				f.id === span &&
				f.side === front.side &&
				markedLevel(f.level) === markedLevel(front.level),
		);
		const calculated = source(loop, front.level, sum, [front, back]);
		const share = front.result / sum;
		if ((share < 0.4 || share > 0.63) && (!front.rechecked || !back.rechecked))
			calculated.warning =
				"Check both side marks. Retake both spans with a note if this front share is correct.";
		if (direct) {
			const existing = results.find((r) => r.key === calculated.key);
			if (
				existing &&
				direct.support === front.support &&
				(Math.abs(existing.value - sum) > 10 * scale ||
					Math.max(front.result, back.result) >= existing.value)
			)
				existing.warning =
					"Whole and spans conflict. Re-mark and repeat them together.";
			// Never silently fall back to spans in place of a disputed direct observation.
			continue;
		}
		results.push(calculated);
	}
	return results;
}
function source(
	path: Path,
	level: string,
	value: number,
	inputs: SampleFact[],
): Source {
	return {
		key: observationKey({ key: path.key, level }),
		path,
		level,
		value,
		refs: inputs.map(observationKey),
		warning:
			(value < path.min * scale || value > path.max * scale) &&
			!inputs.every((f) => f.rechecked)
				? "Outside the guide range. Correct each source with fresh repeats and note why the unusual value is right. Check the unit and the whole path."
				: "",
	};
}
export function propose(s: Source, c: Change) {
	if (s.warning) return;
	const amount =
		c.direction === "As measured"
			? c.raw === ""
				? 0
				: null
			: parse(c.raw, c.unit);
	if (amount === null) return;
	const delta = c.direction === "Decrease" ? -amount : amount;
	const target = s.value + delta;
	if (target <= 0 || !Number.isSafeInteger(target)) return;
	return {
		key: s.key,
		refs: s.refs,
		basis: s.path.basis,
		source: s.value,
		change: c,
		delta,
		target,
	};
}
export type Proposal = NonNullable<ReturnType<typeof propose>>;
