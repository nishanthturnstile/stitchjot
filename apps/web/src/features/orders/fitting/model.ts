import { z } from "zod";
import { display, parse, units, type Unit } from "../../measurements/model";
import type { SavedInput } from "../../preparation/model";

const text = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.refine((value) => !value.includes("\0"));
const required = text(500).pipe(z.string().min(1));
export const causes = [
	"Wearer preference",
	"Pattern correction",
	"Sewing error",
	"Measurement error",
	"Fabric change",
	"Changed body",
	"Other",
] as const;
export const charges = [
	"None",
	"Included fix",
	"To agree",
	"Agreed charge",
] as const;
export const directions = ["Increase", "Decrease", "No change"] as const;
export const targets = {
	"blouse_hem_round/both/front":
		"Blouse waist or hem · full round at the marked level",
	"bust_full/both/front": "Bust · full round",
	"bottom_tie_round/both/front": "Bottom tie · full round at the marked level",
	"hip_full/both/front": "Hip or seat · full round",
	blouse_length_front: "Blouse length · front",
	blouse_length_back: "Blouse length · back",
	front_neck_depth: "Neck depth · front",
	back_neck_depth: "Neck depth · back",
	bottom_length: "Finished bottom length",
} as const;
export const scopeKey = z.enum(
	Object.keys(targets) as [keyof typeof targets, ...(keyof typeof targets)[]],
);
export type Scope = z.infer<typeof scopeKey>;
export const amount = z.strictObject({ raw: text(40), unit: z.enum(units) });
const day = z.iso.date().refine((value) => !value.startsWith("0000"));
const common = { cut: z.uuid().nullable(), replaces: z.uuid().nullable(), day };

export const fittingInput = z.discriminatedUnion("kind", [
	z.strictObject({
		...common,
		kind: z.literal("fitting"),
		area: text(120).pipe(z.string().min(1)),
		scope: text(160).pipe(z.string().min(1)),
		issue: required,
		direction: z.enum(directions),
		amount,
		cause: z.enum(causes),
		action: required,
		outcome: text(500),
		charge: z.enum(charges),
		quote: z.uuid().nullable(),
		reuse: scopeKey.nullable(),
	}),
	z.strictObject({ ...common, kind: z.literal("feedback"), outcome: required }),
]);
export type Input = z.infer<typeof fittingInput>;
export type Change = Extract<Input, { kind: "fitting" }>;
export function signed(change: Pick<Change, "direction" | "amount">) {
	if (change.direction === "No change") return change.amount.raw ? null : 0;
	const value = parse(change.amount.raw, change.amount.unit);
	return value === null
		? null
		: change.direction === "Decrease"
			? -value
			: value;
}

export function fittingAmount(value: number, unit: Unit) {
	return display(value, unit).replace(/^(≈ )?0(?: (?=\d+\/)|(?=[⅛¼⅜½⅝¾⅞]))/, "$1");
}

export type Compatible = {
	key: Scope;
	style: string;
	mark: string;
	support: string;
};
export type Preference = Compatible & {
	fitting: string;
	day: string;
	cause: "Wearer preference" | "Pattern correction";
	delta: number;
	amount: Change["amount"];
	outcome: string;
};
export type Fix = {
	handover: string;
	days: number | null;
	until: string | null;
};
export function fixPeriod(handover: string, days: number | null): Fix {
	const date = new Date(handover + "T00:00:00Z");
	if (days !== null) date.setUTCDate(date.getUTCDate() + days);
	return {
		handover,
		days,
		until: days === null ? null : date.toISOString().slice(0, 10),
	};
}
export type CutReference = {
	id: string;
	item: string;
	order: string;
	number: number;
	day: string;
	prior: string | null;
	work: string;
	design: string;
	fit: string;
	basis: "BODY" | "SAMPLE";
	style: string;
	targets: Compatible[];
	prepared: SavedInput;
};
export type Fitting = {
	id: string;
	cut: string | null;
	replaces: string | null;
	quote: string | null;
	day: string;
	facts:
		| (Omit<Change, "cut" | "replaces" | "day"> & {
				delta: number;
				preference?: Compatible;
				fix?: Fix;
		  })
		| { kind: "feedback"; outcome: string };
	photos: string[];
};
export type FittingBook = {
	cuts: CutReference[];
	originalCuts: CutReference[];
	historicalRepairCuts: CutReference[];
	history: Fitting[];
	fix: Fix | null;
	repeat: CutReference | null;
};

export const choiceInput = z.strictObject({
	fitting: z.uuid(),
	choice: z.enum(["Keep", "Change", "Ignore"]),
	replacement: amount,
	direction: z.enum(["Increase", "Decrease"]),
	base: amount,
	sample: z.enum(["", "Before change", "Includes change"]),
	sampleRef: z.string().max(1300),
});
export type Choice = z.infer<typeof choiceInput>;
