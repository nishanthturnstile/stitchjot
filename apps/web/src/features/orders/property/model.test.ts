import { expect, test } from "vitest";
import { assessment, propertyChange, tagIssue, type Article } from "./model";
const checked = {
	length: "1.25",
	width: "0.8",
	unit: "m",
	direction: "One way",
	border: "None",
	wash: "Pre-washed",
	suitability: "Suitable",
	reason: "",
	detach: "Not asked",
	substitute: "Refused",
};

test("suitability needs real dimensions and checks, refusal needs a reason", () => {
	expect(assessment.parse(checked)).toEqual(checked);
	for (const patch of [
		{ width: "" },
		{ length: "0" },
		{ width: "-1" },
		{ length: "1e9" },
		{ unit: "" },
		{ border: " " },
		{ direction: "" },
		{ wash: "" },
		{ suitability: "Too narrow" },
		{ suitability: "Unsuitable" },
		{ detach: true },
	])
		expect(assessment.safeParse({ ...checked, ...patch }).success).toBe(false);
	expect(
		assessment.safeParse({
			...checked,
			suitability: "Too narrow",
			reason: "Requires a wider panel",
		}).success,
	).toBe(true);
});
test("intake and supplies validate separately", () => {
	const intake = {
		action: "receive",
		tag: "A",
		condition: "Clean",
		kind: "Cloth",
		owner: crypto.randomUUID(),
		ownerVersion: 1,
		received: "2026-01-02",
	};
	expect(propertyChange.safeParse(intake).success).toBe(true);
	for (const patch of [
		{ tag: " " },
		{ condition: "" },
		{ owner: "" },
		{ received: "2025-02-29" },
		{ workspace: crypto.randomUUID() },
	])
		expect(propertyChange.safeParse({ ...intake, ...patch }).success).toBe(
			false,
		);
	const valid = (state: string, provider: string) =>
		propertyChange.safeParse({
			action: "supply",
			supply: { name: "Lining", state, provider },
		}).success;
	expect(valid("Received", "Tailor")).toBe(true);
	expect(valid("Still needed", "")).toBe(false);
	expect(valid("Not needed", "")).toBe(true);
	expect(valid("Not needed", "Customer")).toBe(false);
});
test("a repeated tag needs a return and a later or same day intake", () => {
	const receipt: Article = {
		receivedVersion: 1,
		tag: "Sample A",
		id: crypto.randomUUID(),
		owner: crypto.randomUUID(),
		condition: "Used",
		received: "2026-01-01",
		kind: "Sample garment",
		assessment: null,
		returned: null,
		outcome: null,
		photos: [],
	};
	expect(tagIssue([receipt], "sample a", "2026-01-02")).toBeTruthy();
	receipt.returned = "2026-01-03";
	expect(tagIssue([receipt], "Sample A", "2026-01-02")).toBeTruthy();
	expect(tagIssue([receipt], "Sample A", "2026-01-03")).toBeUndefined();
});
