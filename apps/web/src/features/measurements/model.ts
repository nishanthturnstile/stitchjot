import { z } from "zod";
import { type Field } from "./dictionary";

// Ten-millionths of a millimetre. Five decimal input places leave room
// for both the exact inch multiplier and a half-tick mean.
export const scale = 10_000_000;
export const units = ["in", "cm", "mm"] as const;
export type Unit = (typeof units)[number];
const factors = { in: 254000000, cm: 100000000, mm: scale };
const glyphs: Record<string, string> = {
	"⅛": "1/8",
	"¼": "1/4",
	"⅜": "3/8",
	"½": "1/2",
	"⅝": "5/8",
	"¾": "3/4",
	"⅞": "7/8",
};
export function parse(raw: string, unit: Unit, allowZero = false) {
	const token = raw
		.trim()
		.replace(/(in|″|"|cm|mm)$/i, (u) =>
			u.toLowerCase() === unit || (unit === "in" && /^[″"]$/.test(u)) ? "" : u,
		)
		.trim();
	const text = token
		.replace(/[⅛¼⅜½⅝¾⅞]/g, (g) => " " + glyphs[g])
		.replace(
			/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)⁄([₀-₉]+)/g,
			(_, n, d) => " " + n.normalize("NFKC") + "/" + d.normalize("NFKC"),
		)
		.trim()
		.replaceAll("⁄", "/");
	const fraction = /^(?:(\d{1,6})\s+)?(\d{1,2})\s*\/\s*(2|4|8|16)$/.exec(text);
	let value = Number.NaN;
	if (
		unit === "in" &&
		fraction &&
		Number(fraction[2]) > 0 &&
		Number(fraction[2]) < Number(fraction[3])
	) {
		value =
			(Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3])) *
			factors.in;
	} else if (/^(?:\d{1,6}(?:\.\d{1,5})?|\.\d{1,5})$/.test(text)) {
		const [whole, decimal = ""] = text.split(".");
		value = Number(whole + decimal.padEnd(5, "0")) * (factors[unit] / 100000);
	}
	return (value > 0 || (allowZero && value === 0)) &&
		Number.isSafeInteger(value)
		? value
		: null;
}
export function display(value: number, unit: Unit, tick = 16) {
	if (unit !== "in")
		return Number((value / factors[unit]).toFixed(8)) + " " + unit;
	const ticks = Math.round((value / factors.in) * tick);
	let n = ticks % tick,
		d = tick;
	while (n && n % 2 === 0) {
		n /= 2;
		d /= 2;
	}
	const glyph = Object.keys(glyphs).find((g) => glyphs[g] === n + "/" + d);
	return (
		(ticks * factors.in === value * tick ? "" : "≈ ") +
		Math.floor(ticks / tick) +
		(n ? (glyph ?? " " + n + "/" + d) : "") +
		"″"
	);
}
const text = z
	.string()
	.max(160)
	.refine((s) => !s.includes("\0"));
export const statuses = [
	"Measured",
	"Reported",
	"Missing",
	"Declined",
	"Not applicable",
] as const;
export const ticks = [
	"1/8 in",
	"1/16 in",
	"1 mm",
	"0.5 cm",
	"0.1 cm",
	"0.25 cm",
] as const;
const reading = z.strictObject({
	raw: z.string().max(40),
	unit: z.enum(units),
});
export const observation = z.strictObject({
	key: text,
	status: z.enum(statuses),
	level: text,
	support: text,
	tick: z.enum(ticks),
	reads: z.array(reading).max(3),
	confirmed: z.boolean(),
	changed: z.enum(["", "Method", "Level", "Support"]),
	note: text,
});
export type Observation = z.infer<typeof observation>;
export function markedLevel(level: string) {
	return level.trim().toLowerCase();
}

export function observationKey({
	key,
	level,
}: Pick<Observation, "key" | "level">) {
	const mark = markedLevel(level);
	return mark ? JSON.stringify([key, mark]) : key;
}

const id = z.uuid();
export const request = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("list"), wearer: id, item: id.nullable() }),
	z.strictObject({
		op: z.literal("check"),
		command: id,
		abandon: z.boolean().optional(),
	}),
	z.strictObject({
		op: z.literal("save"),
		command: id,
		wearer: id,
		item: id.nullable(),
		itemBasis: z.int().positive().optional(),
		id: id,
		version: z.int().nonnegative(),
		action: z.enum(["new", "continue", "correct"]),
		target: z
			.string()
			.max(1200)
			.refine((s) => !s.includes("\0"))
			.nullable(),
		day: z.iso.date().refine((d) => !d.startsWith("0000")),
		garment: text.min(1),
		style: text,
		changes: z.array(observation).max(128),
	}),
]);
export type Request = z.infer<typeof request>;
export type Write = Extract<Request, { op: "save" }>;
export function resolve(field: Field, o: Observation) {
	const numbers = o.reads.map((r) =>
		parse(r.raw, r.unit, "basis" in field && field.min === 0),
	);
	if (numbers.some((n) => n === null))
		throw Error(
			"Check the unit and tape tick. Use 34 1/2, 34½ or a positive decimal.",
		);
	const values = numbers as number[];
	const [a, b, c] = values;
	const limit = field.limit * scale;
	const measured = o.status === "Measured";
	if (
		!measured &&
		(values.length !== (o.status === "Reported" ? 1 : 0) ||
			o.confirmed ||
			o.changed)
	)
		throw Error("Check the reading status.");
	if (o.status === "Reported" && field.level && !o.level.trim())
		throw Error("Add the marked level for this path.");
	if (
		measured &&
		(a === undefined || !o.support.trim() || (field.level && !o.level.trim()))
	)
		throw Error("Add the reading, support and marked level where needed.");
	const disagrees =
		a !== undefined && b !== undefined && Math.abs(a - b) > limit;
	if (o.changed && !o.note.trim())
		throw Error("Describe the changed marks, method or support.");
	if (
		(o.confirmed && !disagrees) ||
		(c !== undefined && (!disagrees || !o.confirmed))
	)
		throw Error("Confirm the unit, level and method or describe the change.");
	let result: number | null = null;
	let state: string = o.status;
	if (measured) {
		if (o.changed) state = "Re-mark and retake";
		else if (b === undefined) state = "Provisional";
		else if (!disagrees) {
			state = "Mean";
			result = (a! + b) / 2;
		} else if (c === undefined) state = "Disputed · third reading needed";
		else if (Math.min(Math.abs(a! - c), Math.abs(b - c)) <= limit) {
			state = "Median";
			result = [a!, b, c].sort((x, y) => x - y)[1]!;
		} else state = "Disputed · re-mark and retake";
	}
	return {
		...o,
		...("basis" in field && typeof field.basis === "string"
			? { basis: field.basis }
			: {}),
		method: field.method,
		side: field.side,
		view: field.view,
		id: field.id,
		label: field.label,
		values,
		state,
		result,
		disagrees,
	};
}
export type Fact = ReturnType<typeof resolve>;
export type Sitting = Pick<
	Write,
	| "id"
	| "version"
	| "action"
	| "target"
	| "day"
	| "garment"
	| "style"
	| "wearer"
	| "item"
> & { observations: Fact[]; saved: string };
export type Result =
	| {
			status: "history";
			rows: Sitting[];
			job: string;
			custom: string;
			name: string;
			today: string;
			unit: Unit;
			archived: boolean;
	  }
	| { status: "saved"; row: Sitting }
	| {
			status:
				| "abandoned"
				| "invalid"
				| "denied"
				| "stale"
				| "missing"
				| "unavailable"
				| "mismatch";
	  };

// Independent check of stored resolution, including all three possible pairs.
export function valid(field: Field, f: Fact) {
	const sorted = [...f.values].sort((a, b) => a - b);
	const [lo, mid, hi] = sorted;
	const limit = field.limit * scale;
	if (
		f.status !== "Measured" ||
		f.changed ||
		lo === undefined ||
		mid === undefined
	)
		return f.result === null;
	if (hi === undefined)
		return mid - lo <= limit
			? f.result !== null && 2 * f.result === lo + mid
			: f.result === null;
	return (
		f.confirmed &&
		(mid - lo <= limit || hi - mid <= limit
			? f.result === mid
			: f.result === null)
	);
}

function extendsReading(old: Fact, next: Fact) {
	if (old.status === "Missing") return true;
	return (
		old.status === "Measured" &&
		old.result === null &&
		!old.changed &&
		next.status === "Measured" &&
		old.level === next.level &&
		old.support === next.support &&
		old.tick === next.tick &&
		old.reads.every(
			(r, i) => next.reads[i]?.raw === r.raw && next.reads[i]?.unit === r.unit,
		) &&
		(next.reads.length > old.reads.length || !!next.changed)
	);
}
export function merge(
	q: Pick<Write, "changes" | "action" | "target">,
	list: Field[],
	prior?: Pick<Sitting, "observations">,
) {
	const facts = new Map(prior?.observations.map((f) => [observationKey(f), f]));

	const keys = q.changes.map(observationKey);
	if (q.action === "correct") {
		const key = keys[0];
		if (keys.length !== 1 || key !== q.target || !facts.has(key)) return;
	} else if (q.target !== null) return;
	if ((prior && !q.changes.length) || new Set(keys).size !== keys.length)
		return;
	for (const change of q.changes) {
		const field = list.find((f) => f.key === change.key);
		if (!field) return;
		const fact = resolve(field, change);
		const key = observationKey(change);
		const old = facts.get(key);
		if (
			!valid(field, fact) ||
			(old && q.action !== "correct" && !extendsReading(old, fact))
		)
			return;
		facts.set(key, fact);
	}
	return Array.from(facts.values());
}
