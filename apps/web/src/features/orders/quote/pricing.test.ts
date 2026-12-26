import { test, expect } from "vitest";
import {
	calculate,
	decimal,
	evenShares,
	maxPaise,
	paise,
	partition,
	quoteSchema,
	rateSchema,
	rupees,
	categories,
	material,
	type Quote,
	type Line,
} from "./pricing";
const line: Line = {
	category: "Stitching",
	supplier: "",
	unit: "piece",
	description: "Cotton blouse",
	quantity: "1",
	rate: "600",
	override: "",
};
const quote: Quote = {
	lines: [line],
	discount: "",
	final: "",
	reason: "",
	extraFor: null,
	replaces: null,
	shares: [{ item: crypto.randomUUID(), amount: "" }],
};
const price = (fields: Partial<Line>) =>
	calculate({ ...quote, lines: [{ ...line, ...fields }] }, true);

test("Q01 negotiated price replaces the discounted subtotal exactly once", () => {
	const blouse = {
		...quote,
		lines: [
			line,
			{
				...line,
				category: "Lining" as const,
				supplier: "Tailor" as const,
				rate: "150",
			},
		],
		discount: "50",
		final: "675",
		reason: "Festival",
	};
	expect(calculate(blouse, true)).toMatchObject({
		subtotal: 75000n,
		discounted: 70000n,
		total: 67500n,
		complete: true,
		shares: [67500n],
	});
	expect(
		calculate({ ...blouse, reason: "  " }, true).errors.reason,
	).toBeTruthy();
	expect(calculate({ ...blouse, final: "" }, true).errors.final).toBeTruthy();
	expect(
		calculate({ ...blouse, discount: "751" }, true).errors.discount,
	).toBeTruthy();
	expect(
		calculate({ ...blouse, discount: "750", final: "0" }, true).total,
	).toBe(0n);
	expect(price({ rate: "", override: "20" })).toMatchObject({
		complete: true,
		total: 2000n,
	});
	expect(price({ override: "0" }).total).toBe(0n);
	expect(price({ override: "4.11" }).lines[0]).toMatchObject({
		calculated: 60000n,
		amount: 411n,
	});
});
test("Q02 round each half paise before summing and preserve every thousandth", () => {
	const half = { ...line, quantity: "0.5", rate: "0.01" };
	expect(calculate({ ...quote, lines: [half, half] }, true).total).toBe(2n);
	expect(price({ ...half, quantity: "0.499" }).total).toBe(0n);
	for (let n = 1; n <= 2500; n++) {
		const rate = BigInt(n * 169 + 1),
			quantity = BigInt(n);
		const product = rate * quantity;
		expect(
			price({ quantity: decimal(quantity, 3), rate: decimal(rate) }).total,
		).toBe(product / 1000n + (product % 1000n >= 500n ? 1n : 0n));
	}
	expect(price({ quantity: "2147483.647", rate: "1" }).total).toBe(214748365n);
	expect(price({ quantity: "2147483.648" }).complete).toBe(false);
});
test("Q02 exact bigint boundaries, Indian grouping and intermediate overflow", () => {
	expect(rupees("12345678")).toBe("₹1,23,456.78");
	expect(paise(decimal(maxPaise))).toBe(maxPaise);
	expect(price({ rate: decimal(maxPaise) }).total).toBe(maxPaise);
	expect(price({ rate: decimal(maxPaise + 1n) }).complete).toBe(false);
	expect(
		price({ rate: decimal(maxPaise), quantity: "2", override: "1" }).complete,
	).toBe(false);
	expect(
		calculate(
			{ ...quote, lines: [line, { ...line, rate: decimal(maxPaise) }] },
			true,
		).complete,
	).toBe(false);
	for (const bad of [
		"-1",
		"-0",
		"+1",
		"1e3",
		"1,00",
		"1.0001",
		"2.",
		"NaN",
		"Infinity",
		"₹9",
		"9".repeat(100),
	]) {
		for (const key of ["quantity", "rate", "override"])
			expect(price({ [key]: bad }).complete).toBe(false);
		for (const key of ["final", "discount"])
			expect(
				calculate({ ...quote, [key]: bad }, false).errors[key],
			).toBeTruthy();
	}
	expect(price({ quantity: "0" }).complete).toBe(false);
	expect(quoteSchema.safeParse({ ...quote, total: 1 }).success).toBe(false);
	expect(
		quoteSchema.safeParse({ ...quote, lines: [{ ...line, rate: 12 }] }).success,
	).toBe(false);
	expect(
		rateSchema.safeParse({
			category: "Stitching",
			unit: "pair",
			description: "",
			rate: "0",
		}).success,
	).toBe(false);
});
test("Q03 supply and incomplete quotes distinguish unknown, included and priced", () => {
	for (const category of categories) {
		expect(
			price({ category, supplier: material(category) ? "Tailor" : "" })
				.complete,
		).toBe(true);
		if (material(category)) {
			expect(price({ category }).complete).toBe(false);
			expect(price({ category, supplier: "Customer" }).complete).toBe(false);
			expect(price({ category, supplier: "Customer", rate: "" }).total).toBe(
				0n,
			);
			expect(
				price({ category, supplier: "Customer", rate: "", override: "10" })
					.complete,
			).toBe(false);
		}
	}
	const draft = { ...quote, lines: [{ ...line, quantity: "", rate: "" }] };
	expect(calculate(draft, false)).toMatchObject({
		errors: {},
		complete: false,
		total: null,
	});
	expect(calculate(draft, true).errors["line-0-rate"]).toBeTruthy();
	expect(calculate({ ...quote, lines: [] }, true).complete).toBe(false);
	expect(price({ rate: "0" })).toMatchObject({ complete: true, total: 0n });
});
test("Q04 and Q06 exact shared totals and repeated splits with stable position priority", () => {
	const shares = [
		{ item: "a", amount: "650" },
		{ item: "b", amount: "350" },
	];
	expect(
		calculate({ ...quote, lines: [{ ...line, rate: "1000" }], shares }, true)
			.complete,
	).toBe(true);
	expect(calculate({ ...quote, shares }, true).complete).toBe(false);
	expect(evenShares(100000n, 3)).toEqual([33334n, 33333n, 33333n]);
	for (let n = 2; n <= 100; n++) {
		for (const total of [0n, 1n, 2n, 305n, 100000n, maxPaise]) {
			let remaining = total,
				assigned = 0n;
			for (let q = n; q > 1; q--) {
				const [left, right] = partition(remaining, q);
				expect(right + left).toBe(remaining);
				assigned += right;
				remaining = left;
			}
			expect(remaining + assigned).toBe(total);
			expect(evenShares(total, n).reduce((x, y) => x + y)).toBe(total);
		}
	}
	expect(() => partition(10n, 1)).toThrow();
});

test("Q03 a negotiated price cannot charge a customer's own supply", () => {
	const supply: Line = {
		...line,
		category: "Fabric",
		supplier: "Customer",
		rate: "",
	};
	const own = {
		...quote,
		lines: [supply],
		final: "25",
		reason: "Agreed over the phone",
	};
	expect(calculate(own, true).errors.final).toMatch(/separate charge/);
	expect(calculate(own, false).complete).toBe(false);
	expect(calculate({ ...own, lines: [supply, line] }, true)).toMatchObject({
		complete: true,
		total: 2500n,
	});
});

test("Q06 repeated splitting gives the exact whole-paise remainder to earlier pieces", () => {
	// Independent oracle for a whole group. Check each eventual piece rather
	// than just conserving a running sum, including sub-paise-per-piece cases.
	for (let quantity = 2; quantity <= 25; quantity++) {
		for (let amount = 0; amount <= 4 * quantity; amount++) {
			const expected = Array.from(
				{ length: quantity },
				(_, position) =>
					Math.floor(amount / quantity) +
					(position < amount % quantity ? 1 : 0),
			);
			const pieces = [BigInt(amount)];
			for (let left = quantity; left > 1; left--) {
				const [retained, separate] = partition(pieces[0]!, left);
				pieces[0] = retained;
				pieces.push(separate);
			}
			// Split children are appended in the order they leave the group.
			expect([pieces[0], ...pieces.slice(1).reverse()]).toEqual(
				expected.map(BigInt),
			);
		}
	}
});
