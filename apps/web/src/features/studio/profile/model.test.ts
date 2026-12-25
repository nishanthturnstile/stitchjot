import { test, expect } from "vitest";
import { registration } from "../../access/sign-in/model";
import { setup } from "./model";
const data = {
	id: crypto.randomUUID(),
	version: 0,
	action: "profile",
	tailor: "  Mira  ",
	studio: "  Blue Thread  ",
};
test("normalises email without altering the password", () => {
	const password = " example only ";
	expect(
		registration.parse({ email: "  Mira@Example.TEST  ", password }),
	).toEqual({ email: "mira@example.test", password });
});
test("normalises the profile and retains Unicode names", () => {
	expect(setup.parse({ ...data, tailor: " மீரா " })).toMatchObject({
		tailor: "மீரா",
		studio: "Blue Thread",
	});
});
test.each([
	{ studio: "  " },
	{ tailor: "\n" },
	{ studio: "x".repeat(81) },
	{ workspace: crypto.randomUUID() },
	{ unit: "in" },
	{ onboarded: true },
	{ actor: "other" },
])("rejects invalid studio input %o", (change) => {
	expect(setup.safeParse({ ...data, ...change }).success).toBe(false);
});
