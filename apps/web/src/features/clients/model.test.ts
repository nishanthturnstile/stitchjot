import { expect, test } from "vitest";
import { requestSchema, photoSchema, blank, digits } from "./model";
const create = {
	op: "save",
	command: crypto.randomUUID(),
	id: null,
	contact: null,
	version: 0,
	details: { ...blank, name: " Meena ", phone: "+91 555-4321" },
};
test("C04–05 normalises search, not identity, and requires contact fields only for a contact", () => {
	expect(digits(create.details.phone)).toBe("915554321");
	expect(requestSchema.parse(create)).toMatchObject({
		details: { name: "Meena" },
	});
	const child = {
		...create,
		version: 1,
		contact: crypto.randomUUID(),
		details: { ...blank, name: "Priya" },
	};
	expect(requestSchema.safeParse(child).success).toBe(true);
	for (const input of [
		{ ...create, workspace: crypto.randomUUID() },
		{ ...child, details: create.details },
		{ ...child, version: 0 },
		...[
			{ name: " " },
			{ phone: "" },
			{ phone: "letters" },
			{ email: "bad" },
			{ instructions: "x".repeat(1001) },
		].map((d) => ({ ...create, details: { ...create.details, ...d } })),
	])
		expect(requestSchema.safeParse(input).success).toBe(false);
});
test("C09 only a named subject with explicit capture permission", () => {
	const photo = {
		op: "photo",
		command: crypto.randomUUID(),
		id: crypto.randomUUID(),
		capture: true,
		version: 1,
		digest: "b".repeat(64),
	};
	expect(photoSchema.safeParse(photo).success).toBe(true);
	for (const extra of [
		{ capture: false },
		{ capture: undefined, sharing: true },
		{ id: null },
		{ actor: "other" },
		{ workspace: "other" },
		{ version: 0 },
	])
		expect(photoSchema.safeParse({ ...photo, ...extra }).success).toBe(false);
});
