import { expect, test } from "vitest";
import { projectWeeks, shiftDay, weekOf } from "./model";

test("T018 uses Monday weeks and date-only delivery buffers through the year boundary", () => {
	expect(weekOf("2027-01-03")).toBe("2026-12-28");
	expect(weekOf("2027-01-04")).toBe("2027-01-04");
	expect(shiftDay("2027-01-01", -3)).toBe("2026-12-29");
	expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
});

test("T018 forecasts an unchanged date once and releases work when its week changes", () => {
	const saved = [
		{ item: "held", delivery: "2026-12-30", quantity: 2, sewing: true },
		{ item: "ready", delivery: "2026-12-29", quantity: 1, sewing: false },
		{ item: "open", delivery: "2026-12-31", quantity: 1, sewing: true },
	];
	expect(Object.fromEntries(projectWeeks(saved, [
		{ item: "held", delivery: "2026-12-30", quantity: 2 },
		{ item: "ready", delivery: "2027-01-05", quantity: 1 },
		{ item: "open", delivery: "2027-01-04", quantity: 1 },
		{ item: null, delivery: "2027-01-07", quantity: 2 },
	]))).toEqual({ "2026-12-28": -1, "2027-01-04": 3 });
});
