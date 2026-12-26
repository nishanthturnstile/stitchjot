import { test, expect } from "vitest";
import { fields, unsupported } from "./dictionary";
import {
	display,
	observationKey,
	parse,
	resolve,
	valid,
	scale,
	type Observation,
} from "./model";
import { checks } from "./checks";
const list = fields("Darted blouse");
const field = (id: string) => list.find((f) => f.id === id)!;
const reading = (...values: number[]): Observation => ({
	key: "",
	status: "Measured",
	level: "marked",
	note: "",
	tick: "1 mm",
	support: "Usual",
	changed: "",
	confirmed: values.length === 3,
	reads: values.map((n) => ({ raw: String(n), unit: "mm" })),
});
test("Marked levels qualify the same path without changing the original label", () => {
	const f = field("blouse_hem_round");
	const first = { key: f.key, level: "Hem mark A" };
	expect(observationKey(first)).toBe(
		observationKey({ ...first, level: " hem MARK A " }),
	);
	expect(observationKey(first)).not.toBe(
		observationKey({ ...first, level: "Hem mark B" }),
	);
	expect(observationKey({ ...first, level: "" })).toBe(f.key);
});

test("Loop checks use the matching mark and support even when another round comes first", () => {
	const fact = (id: string, mm: number, level: string, support = "Usual") => {
		const f = field(id);
		return resolve(f, { ...reading(mm, mm), key: f.key, level, support });
	};
	const share = fact("blouse_hem_front_arc", 600, "Hem mark B");
	const otherMark = fact("blouse_hem_round", 800, "Hem mark A");
	const otherSupport = fact("blouse_hem_round", 800, "Hem mark B", "Changed");
	expect(checks(list, [otherMark, otherSupport, share])).toEqual([]);
	const sameMark = fact("blouse_hem_round", 810, "hem mark B");
	expect(checks(list, [otherMark, sameMark, share])).toEqual([
		expect.stringContaining("repeat the full loop and front share together"),
	]);
});

test("Symmetric shoulder check uses compatible same-side geometry and the 8 mm limit", () => {
	const fact = (id: string, mm: number, side = "left") => {
		const f = list.find((f) => f.id === id && f.side === side)!;
		return resolve(f, { ...reading(mm, mm), key: f.key, level: "" });
	};
	const span = fact("shoulder_span_projected", 400, "both");
	const neck = fact("neck_base_half_width", 60);
	const drop = fact("shoulder_drop", 15);
	const seam = fact("shoulder_seam", 100);
	expect(
		checks(list, [span, neck, fact("shoulder_drop", 15, "right"), seam]),
	).toEqual([]);
	expect(checks(list, [span, neck, drop, seam])).toEqual([
		expect.stringContaining("For a symmetric shoulder"),
	]);
	const boundary = [
		fact("shoulder_span_projected", 360, "both"),
		neck,
		fact("shoulder_drop", 50),
	];
	expect(checks(list, [...boundary, fact("shoulder_seam", 122)])).toEqual([]);
	expect(
		checks(list, [...boundary, fact("shoulder_seam", 121.99)]),
	).toHaveLength(1);
});
test("Exact mixed and glyph inches", () => {
	for (const [raw, mm] of [
		["34½″", 876.3],
		["14 3/8", 365.125],
		["14 5/16", 363.5375],
		["⅛″", 3.175],
		["¹⁄₁₆″", 1.5875],
		["34¹⁄₁₆″", 865.1875],
	] as const)
		expect(parse(raw, "in")).toBe(mm * scale);
	expect(display(parse("34½″", "in")!, "cm")).toBe("87.63 cm");
	expect(display(parse("87.63 cm", "cm")!, "in")).toBe("34½″");
	expect(parse("0.25 cm", "cm")).toBe(2.5 * scale);
	for (const raw of [
		"",
		"0",
		"-1",
		"NaN",
		"1/0",
		"4-2",
		"5'",
		"1/3",
		"1e3",
		"2 cm",
		"3 nails",
		"2 girah",
		"3 1/2 1/4",
	])
		expect(parse(raw, "in")).toBeNull();
});
test.each([
	["shoulder_drop", 4],
	["armhole_round", 5],
	["wrist_round", 5],
	["bust_full", 8],
] as const)("inclusive class %s", (id, limit) => {
	const f = field(id);
	expect(resolve(f, reading(400, 400 + limit)).result).toBe(
		(400 + limit / 2) * scale,
	);
	expect(resolve(f, reading(400, 400.01 + limit)).result).toBeNull();
});
test("Discrepancies, independent verification and incompatible paths", () => {
	const f = field("shoulder_full");
	for (const [input, answer] of [
		[[400], null],
		[[400, 405], 402.5],
		[[400, 409, 401], 401],
		[[400, 409, 418], null],
		[[409, 400, 410], 409],
	] as const) {
		const fact = resolve(f, reading(...input));
		expect(fact.result).toBe(answer === null ? null : answer * scale);
		expect(valid(f, fact)).toBe(true);
		expect(valid(f, { ...fact, result: 999 })).toBe(false);
	}
	for (const changed of ["Level", "Method", "Support"] as const)
		expect(
			resolve(f, { ...reading(400, 401), changed, note: "Changed" }).result,
		).toBeNull();
	expect(() =>
		resolve(f, { ...reading(400, 409, 401), confirmed: false }),
	).toThrow();
	expect(() => resolve(f, reading(400, 402, 401))).toThrow();
	for (const status of [
		"Missing",
		"Declined",
		"Reported",
		"Not applicable",
	] as const)
		expect(
			resolve(f, {
				...reading(...(status === "Reported" ? [100] : [])),
				status,
			}).result,
		).toBeNull();
	expect(fields(unsupported)).toEqual([]);
	expect(list.filter((k) => k.id === "armhole_depth")).toHaveLength(4);
	expect(
		checks(list, [resolve(f, { ...reading(180), key: f.key })]).join(""),
	).toContain("whole path");
});
