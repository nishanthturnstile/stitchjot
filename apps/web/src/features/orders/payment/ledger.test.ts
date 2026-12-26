import { test, expect, vi } from "vitest";
import {
	totals,
	project,
	paymentInput,
	balanceLabel,
	type Money,
	type Payment,
	type PaymentInput,
} from "./ledger";
import { localDay } from "../model";
import { maxPaise, rupees } from "../quote/pricing";
const money: Money = {
	charges: "220000",
	incomplete: false,
	received: "0",
	returned: "0",
	credits: "0",
};
const input: PaymentInput = {
	kind: "receipt",
	method: "UPI",
	amount: "500",
	original: null,
	note: "",
	day: "2026-12-31",
};
test("A, B, F and H · signed settlements use exact integer paise", () => {
	expect(project(money, [], input, input.day)).toMatchObject({
		amount: 50000n,
		result: { cash: 50000n, balance: 170000n },
	});
	expect(totals({ ...money, received: "220000" }).balance).toBe(0n);
	expect(
		totals({
			...money,
			charges: "160000",
			received: String(50000 + 110000),
			returned: "10000",
			credits: "10000",
		}),
	).toMatchObject({ cash: 150000n, balance: 0n });
	expect(
		totals({ ...money, charges: "11278", received: "10001", credits: "77" })
			.balance,
	).toBe(1200n);
	expect(
		project(money, [], { ...input, amount: "0.01" }, input.day),
	).toMatchObject({ amount: 1n });
	expect(rupees(maxPaise)).toBe("₹92,23,37,20,36,85,47,758.07");
	expect(rupees(1n)).toBe("₹0.01");
});
test("Open pricing and fully agreed zero are different", () => {
	const label = (m: Money) => balanceLabel(totals(m));
	expect(
		label({ ...money, charges: null, incomplete: true, received: "50000" }),
	).toBe("Total not agreed yet");
	expect(label({ ...money, incomplete: true, received: "220000" })).toBe(
		"Agreed work covered · More prices pending",
	);
	expect(label({ ...money, incomplete: true, received: "230000" })).toBe(
		"₹100 ahead of agreed work",
	);
	expect(label({ ...money, charges: "0", received: "1" })).toBe(
		"₹0.01 owed back to customer",
	);
});
test("Reject malformed amounts, intent and dates before posting", () => {
	for (const amount of [
		1,
		null,
		NaN,
		Infinity,
		"",
		"-1",
		"+1",
		"0",
		"0.00",
		".5",
		"5.",
		"0.001",
		"1e2",
		"1,000",
		"NaN",
		" 1",
		"1\n",
		"92233720368547758.08",
		"9".repeat(10000),
	])
		expect(paymentInput.safeParse({ ...input, amount }).success).toBe(false);
	for (const change of [
		{ day: "0000-01-01" },
		{ day: "2026-02-29" },
		{ method: "" },
		{ kind: "credit", note: "Test" },
		{ kind: "refund", note: "   " },
		{ actor: "a" },
		{ sign: -1 },
		{ total: 42 },
		{ workspace: "b" },
	])
		expect(paymentInput.safeParse({ ...input, ...change }).success).toBe(false);
	expect(project(money, [], input, "2026-12-30")).toHaveProperty("error");
});
test("Aggregate and intermediate limits apply before cancelling components", () => {
	const above = String(maxPaise + 1n);
	for (const m of [
		{ charges: above, received: "1" },
		{ received: above, returned: "1" },
		{ received: above, returned: above },
		{ credits: above, charges: String(maxPaise) },
		{ charges: String(maxPaise), received: String(maxPaise), credits: "1" },
	])
		expect(() => totals({ ...money, ...m })).toThrow(RangeError);
	expect(
		project({ ...money, received: String(maxPaise) }, [], input, input.day),
	).toHaveProperty("error");
});
test("Every partial correction conserves its source category and remaining amount", () => {
	for (const kind of ["receipt", "refund", "credit"] as const) {
		for (let initial = 1; initial <= 5; initial++) {
			const source: Payment = {
				...input,
				id: "original",
				at: "2026-12-31T00:00:00Z",
				version: 2,
				kind,
				method: kind === "credit" ? "" : "Cash",
				amount: String(kind === "refund" ? -initial : initial),
			};
			for (let corrected = 0; corrected <= initial; corrected++) {
				const left = initial - corrected;
				const entries = [source];
				if (corrected)
					entries.push({
						...source,
						id: "correction",
						version: 3,
						original: source.id,
						amount: String(kind === "refund" ? corrected : -corrected),
					});
				const prior: Money = {
					...money,
					charges: "20",
					received: String(kind === "receipt" ? 5 + left : 5),
					returned: String(kind === "refund" ? left : 0),
					credits: String(kind === "credit" ? left : 0),
				};
				for (let amount = 1; amount <= initial + 1; amount++) {
					const result = project(
						prior,
						entries,
						{
							...input,
							kind,
							method: source.method,
							original: source.id,
							amount: "0.0" + amount,
							note: "Mistyped",
						},
						input.day,
					);
					if (amount > left) {
						expect(result).toHaveProperty("error");
						continue;
					}
					const remainder = left - amount;
					const cash =
						kind === "credit"
							? 5
							: kind === "refund"
								? 5 - remainder
								: 5 + remainder;
					const credits = kind === "credit" ? remainder : 0;
					expect(result).toMatchObject({
						amount: BigInt(kind === "refund" ? amount : -amount),
						result: {
							cash: BigInt(cash),
							credits: BigInt(credits),
							balance: BigInt(20 - cash - credits),
						},
					});
				}
			}
		}
	}
});
test("Shop midnight can fall in a different month from the device", () => {
	try {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-31T18:29:59Z"));
		expect(localDay("Asia/Kolkata")).toBe("2026-12-31");
		vi.advanceTimersByTime(1000);
		expect(localDay("Asia/Kolkata")).toBe("2027-01-01");
		expect(localDay("Asia/Dubai")).toBe("2026-12-31");
	} finally {
		vi.useRealTimers();
	}
});
