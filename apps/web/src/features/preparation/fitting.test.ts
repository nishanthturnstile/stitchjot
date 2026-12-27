import { expect, test } from "vitest";
import { parse } from "../measurements/model";
import type { Choice, Preference } from "../orders/fitting/model";
import { resolveFitting } from "./fitting";
import { startInput, type SampleSource } from "./model";

const id = "83cd18f0-d17d-4789-bb8c-2db7b7c637c1";
const key = "blouse_hem_round/both/front";
const preference: Preference = {
	fitting: id,
	key,
	style: "Darted blouse",
	mark: "Waist mark",
	support: "",
	day: "2026-12-25",
	cause: "Wearer preference",
	delta: parse("½", "in")!,
	amount: { raw: "½", unit: "in" },
	outcome: "Preferred the extra room",
};
const choice: Choice = {
	fitting: id,
	choice: "Keep",
	base: { raw: "36", unit: "in" },
	direction: "Increase",
	replacement: { raw: "", unit: "in" },
	sample: "",
	sampleRef: "",
};
const input = {
	...startInput("Darted blouse"),
	marks: { hem: "waist mark", tie: "", sleeve: "" },
};

test("T017 computes Keep, Change and Ignore from the same base exactly once", () => {
	const resolve = (entry: Choice) =>
		resolveFitting([preference], { ...input, fitting: [entry] }, {}, {}, {});
	expect(resolve(choice).adjustments[0]).toMatchObject({
		base: parse("36", "in"),
		target: parse("36½", "in"),
		applied: 127000000,
	});
	expect(resolve(choice)).toEqual(resolve(choice));
	expect(
		resolve({
			...choice,
			choice: "Change",
			direction: "Decrease",
			replacement: { raw: "¼", unit: "in" },
		}).adjustments[0],
	).toMatchObject({ target: parse("35¾", "in"), applied: -63500000 });
	expect(resolve({ ...choice, choice: "Ignore" }).adjustments[0]).toMatchObject(
		{ target: parse("36", "in"), applied: 0 },
	);
});

test("T017 never reuses a missing source, a changed mark or a sample that includes the fitting", () => {
	const sample = {
		kind: "SAMPLE",
		ref: "chosen source",
		proposal: { target: parse("36½", "in")! },
	} as SampleSource;
	const selected = { [key]: sample };
	const included = {
		...choice,
		sample: "Includes change" as const,
		sampleRef: sample.ref,
	};
	const resolve = (entry: Choice) =>
		resolveFitting(
			[preference],
			{ ...input, fitting: [entry] },
			{},
			selected,
			{},
		);
	expect(resolve(included).adjustments[0]).toMatchObject({
		target: parse("36½", "in"),
		applied: 0,
		sampleIncludesChange: true,
	});
	expect(resolve(choice).errors).toHaveLength(1);
	expect(
		resolve({ ...included, sampleRef: "earlier source" }).errors,
	).toHaveLength(1);
	expect(
		resolveFitting([], { ...input, fitting: [choice] }, {}, {}, {}).errors,
	).toHaveLength(1);
	expect(
		resolveFitting(
			[preference],
			{
				...input,
				marks: { ...input.marks, hem: "other level" },
				fitting: [choice],
			},
			{},
			{},
			{},
		).errors,
	).toHaveLength(1);
});
