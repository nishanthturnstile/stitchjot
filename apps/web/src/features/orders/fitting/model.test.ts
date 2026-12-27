import { expect, test } from "vitest";
import { fixPeriod } from "./model";

test("T017 calculates the inclusive free-fix end from the local handover day", () => {
	const handover = "2026-12-27";
	expect(fixPeriod(handover, 14)).toEqual({
		handover,
		days: 14,
		until: "2027-01-10",
	});
	expect(fixPeriod(handover, 0).until).toBe(handover);
	expect(fixPeriod(handover, null).until).toBeNull();
});
