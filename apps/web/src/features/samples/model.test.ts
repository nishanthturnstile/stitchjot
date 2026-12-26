import { test, expect } from "vitest";
import {
	display,
	observationKey,
	parse,
	resolve,
	scale,
	valid,
	type Observation,
} from "../measurements/model";
import { paths } from "./dictionary";
import { propose, sources, incomplete } from "./model";

const job = "Saree blouse";
const list = paths(job);
const field = (id: string, side?: string) =>
	list.find((f) => f.id === id && (!side || f.side === side))!;
function read(
	id: string,
	values: number[],
	extra: Partial<Observation> = {},
	side?: string,
) {
	const path = field(id, side);
	const fact = resolve(path, {
		key: path.key,
		status: "Measured",
		tick: "1 mm",
		support: "Fastened",
		level: "A",
		note: "",
		changed: "",
		confirmed: values.length === 3,
		reads: values.map((n) => ({ raw: String(n), unit: "mm" })),
		...extra,
	});
	expect(valid(path, fact)).toBe(true);
	return fact;
}
test.each([
	["sample_chest_flat", 5],
	["sample_armhole_front", 5],
	["sample_armhole_loop", 5],
	["sample_bust_finished_front", 5],
	["sample_bust_finished", 8],
	["sleeve_opening", 8],
] as const)("%s inclusive repeat limit %i", (id, limit) => {
	expect(field(id).limit).toBe(limit);
	expect(read(id, [400, 400 + limit]).result).toBe((400 + limit / 2) * scale);
	expect(read(id, [400, 401 + limit]).result).toBeNull();
	expect(read(id, [400, 409, 401]).result).toBe(401 * scale);
	expect(read(id, [400, 409, 418]).result).toBeNull();
	expect(() => read(id, [400, 409, 401], { confirmed: false })).toThrow();
	expect(
		read(id, [400, 400], { changed: "Method", note: "Stitch line obscured" }),
	).toMatchObject({ result: null, state: "Re-mark and retake" });
});
test("No implied loop from a flat, partial, reported or disputed measurement", () => {
	const id = "sample_bust_finished";
	expect(sources(job, [read("sample_chest_flat", [457.2, 457.2])])).toEqual([]);
	for (const f of [
		read(id, [914]),
		read(id, [914, 940]),
		read(id, [914], { status: "Reported" }),
		read(id, [914, 914], { changed: "Level", note: "Moved pin" }),
	])
		expect(sources(job, [f])).toEqual([]);
	expect(paths("Straight pant").some((p) => p.id === id)).toBe(false);
	expect(paths("Saree fall")).toEqual([]);
});
test("Panel walks require two matching marks, conditions and qualified references", () => {
	const front = read("sample_bust_finished_front", [470, 470]);
	const back = read("sample_bust_finished_back", [444.4, 444.4]);
	const [s] = sources(job, [front, back]);
	expect(s).toMatchObject({
		value: 9144000000,
		refs: [observationKey(front), observationKey(back)],
	});
	expect(
		propose(s!, { direction: "Increase", raw: "½″", unit: "in" }),
	).toMatchObject({ target: 9271000000, refs: s!.refs });
	for (const other of [
		{ ...back, level: "b" },
		{ ...back, support: "Opened" },
		{ ...back, result: null },
	])
		expect(sources(job, [front, other])).toEqual([]);
	const conflict = read("sample_bust_finished", [940, 940]);
	expect(sources(job, [front, back, conflict])[0]?.warning).toMatch(/conflict/);
	expect(
		sources(job, [front, back, read("sample_bust_finished", [940, 900])]),
	).toEqual([]);
	const arm = read("sample_armhole_front", [201, 203]);
	expect(
		sources(job, [arm, read("sample_armhole_back", [213, 213], {}, "right")]),
	).toEqual([]);
	expect(
		sources(job, [arm, read("sample_armhole_back", [213, 213])])[0]?.value,
	).toBe(415 * scale);
});
test("Signed changes start at the finished source with exact ticks", () => {
	const [s] = sources(job, [read("sample_bust_finished", [914.4, 914.4])]);
	const plus = (raw: string) =>
		propose(s!, { direction: "Increase", raw, unit: "in" })!;
	expect(
		propose(s!, { direction: "As measured", raw: "", unit: "in" })?.target,
	).toBe(9144000000);
	expect(plus("⅛″").delta).toBe(31750000);
	expect(plus("¹⁄₁₆″").delta).toBe(15875000);
	expect(plus("½″").target).toBe(9271000000);
	expect(display(plus("½″").target, "cm")).toBe("92.71 cm");
	expect(display(parse("92.71 cm", "cm")!, "in")).toBe("36½″");
	expect(
		propose(s!, { direction: "Decrease", raw: "1/2", unit: "in" })?.target,
	).toBe(9017000000);
	expect(
		propose(s!, { direction: "Decrease", raw: "36", unit: "in" }),
	).toBeUndefined();
	expect(plus("-1")).toBeUndefined();
	expect(plus("")).toBeUndefined();
});
test("A zero reserve is distinct from blank and cannot supply ease", () => {
	const f = read("sample_side_inlay", [0, 0]);
	expect(f.result).toBe(0);
	expect(sources(job, [f])).toEqual([]);
	expect(() => read("sample_side_inlay", [])).toThrow();
	expect(() => read("sample_bust_finished", [0, 0])).toThrow();
});
test("An incomplete, declined or incompatible assessment has no active copy", () => {
	const a = {
		fits: "Yes" as const,
		comparable: true,
		style: "Darted",
		closure: "Zip",
		condition: "Intact",
		stretch: "",
		alterations: "",
		laundering: "",
		damage: "",
		instructions: "Copy",
	};
	expect(incomplete(a)).toBeUndefined();
	for (const fits of ["Unknown", "Declined", "No"] as const)
		expect(incomplete({ ...a, fits })).toBeTruthy();
	expect(incomplete({ ...a, comparable: false })).toBeTruthy();
	expect(incomplete({ ...a, closure: " " })).toBeTruthy();
});
test("An unusual direct observation needs a documented retake and a conflicting loop stays blocked", () => {
	const unusual = read("sample_bust_finished", [630, 630]);
	expect(sources(job, [unusual])[0]?.warning).toContain("Outside");
	const verified = {
		...unusual,
		rechecked: 3,
		note: "Confirmed on a smaller sample",
	};
	expect(sources(job, [verified])[0]?.warning).toBe("");
	expect(
		sources(job, [
			verified,
			read("sample_bust_finished_front", [360, 360]),
			read("sample_bust_finished_back", [330, 330]),
		])[0]?.warning,
	).toMatch(/conflict/);
});
