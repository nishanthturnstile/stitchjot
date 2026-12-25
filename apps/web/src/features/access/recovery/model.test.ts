import { test, expect } from "vitest";
import { code, resetInput, securityInput } from "./model";
import { issueCode, verifyKey } from "../../../server/codes";

test("R01 grouped codes round trip with optional spaces, case and separators", () => {
	const set = Array.from({ length: 8 }, issueCode);
	expect(new Set(set.map((c) => c.verifier)).size).toBe(8);
	for (const { printed, verifier } of set) {
		expect(printed.length).toBe(39);
		expect(
			verifyKey(code.parse(printed.replaceAll("-", " ").toLowerCase())) ===
				verifier,
		).toBe(true);
	}
});
test("R04 rejects malformed, short, mismatched or extra fields", () => {
	const input = {
		email: "  OWNER@example.test ",
		code: issueCode().printed,
		password: crypto.randomUUID(),
	};
	const valid = { ...input, confirmation: input.password };
	expect(resetInput.parse(valid).email).toBe("owner@example.test");
	for (const change of [
		{ code: "x".repeat(32) },
		{ code: "0".repeat(33) },
		{ code: "" },
		{ confirmation: "" },
		{ workspace: crypto.randomUUID() },
		{ password: "short", confirmation: "short" },
	])
		expect(resetInput.safeParse({ ...valid, ...change }).success).toBe(false);
	expect(
		securityInput.safeParse({
			id: crypto.randomUUID(),
			version: 1,
			password: input.password,
			action: { kind: "remove" },
		}).success,
	).toBe(false);
});
