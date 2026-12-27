import { expect, test } from "vitest";
import { fresh, requestSchema, type Order } from "../model";
import type { Line } from "../quote/pricing";
import { customerText } from "./copy";
import { slipRequest } from "./request";

function booking(): Order {
	const item = crypto.randomUUID(),
		wearer = crypto.randomUUID();
	const charge: Line = {
		category: "Stitching",
		description: "private-description",
		supplier: "",
		unit: "private-unit",
		quantity: "1",
		rate: "600",
		override: "",
	};
	return {
		id: crypto.randomUUID(),
		version: 5,
		booked: true,
		booking: "2026-12-24",
		today: "2026-12-26",
		firstWorkDay: null,
		contact: crypto.randomUUID(),
		contactVersion: 1,
		family: "Meena Surname",
		phone: "555 4321",
		archived: false,
		owners: [],
		items: [
			{
				...fresh(wearer),
				item,
				position: 1,
				revision: 1,
				name: "Priya",
				minor: false,
				articles: [],
				supplies: [
					{ name: "private-lining", state: "Still needed", provider: "Tailor" },
				],
				job: "Other garment",
				custom: "Lehenga",
				delivery: "2027-01-01",
				trial: "2026-12-31",
				design: "Round neck",
				cloth: "Customer",
				hold: "private-hold",
				fit: "private-fit",
				occasion: "private-occasion",
				notes: "private-notes",
				instructions: "private-instructions",
				events: [
					{
						action: "hold",
						reason: "private-event",
						at: "private-instant",
						version: 2,
						quantity: 1,
					},
				],
				photos: ["private-photo"],
				agreed: "67500",
				estimated: null,
			},
		],
		prices: [
			{
				id: crypto.randomUUID(),
				version: 3,
				added: false,
				state: "confirmed",
				setNo: null,
				at: "private-quote-date",
				total: "67500",
				allocations: [
					{
						item,
						wearer,
						id: crypto.randomUUID(),
						quantity: 1,
						version: 3,
						parent: null,
						amount: "67500",
						active: true,
					},
				],
				quote: {
					lines: [
						charge,
						{ ...charge, category: "Lining", supplier: "Tailor", rate: "150" },
					],
					discount: "50",
					final: "675",
					reason: "private-reason",
					shares: [{ item, amount: "" }],
					replaces: null,
					extraFor: null,
				},
			},
		],
		payments: [
			{
				kind: "receipt",
				id: "private-id",
				amount: "50000",
				original: null,
				method: "UPI",
				day: "2026-12-25",
				note: "private-receipt",
				version: 4,
				at: "private-at",
			},
		],
		money: {
			charges: "67500",
			received: "50000",
			credits: "0",
			returned: "0",
			incomplete: false,
		},
	};
}

test("exact public bytes retain booking details and effective negotiation", () => {
	const order = booking();
	const text = customerText(order);
	expect(text).toBe(`Order for Meena
Booked 24 Dec 2026
₹175 due
Agreed ₹675
25 Dec 2026 · Received ₹500 · UPI

1. Lehenga · Priya · On hold
Round neck
Customer supplies fabric
Trial 31 Dec 2026
Delivery 1 Jan 2027
Stitching · ₹600
Lining · Tailor supplies · ₹150
Less discount ₹50
Negotiated price ₹675`);
	expect(customerText(order)).toBe(text);
});
test("reject raw free text, injected links, readings, bidi and private fields", () => {
	const order = booking();
	Object.assign(order.items[0]!, {
		custom: "Lehenga · waist 32 in",
		design: "Round neck\nhttps://private-design",
		cloth: "Tailor private-cloth",
		name: "Priya\u202eprivate",
		body: "private-body",
		sample: "private-sample",
		photoMetadata: "private-metadata",
		articles: [
			{
				tag: "private-tag",
				condition: "private-condition",
				photos: ["private-photo"],
			},
		],
		supplies: [
			{ name: "private-trim", provider: "Customer", state: "Still needed" },
		],
	});
	order.family = "Meena 5551234";
	order.prices[0]!.quote.lines[1]!.description = "Piping · private";
	const text = customerText(order);
	expect(text).toContain("Other garment · Wearer");
	expect(text).not.toMatch(
		/private|waist|Lehenga|Round neck|Piping|555|https|\u202e|[a-f\d]{8}-/,
	);
});
test("duplicate and long wearer names use one local number per identity", () => {
	const o = booking(),
		i = o.items[0]!;
	i.name = "பிரியா";
	for (let n = 2; n <= 10; n++)
		o.items.push({
			...i,
			item: crypto.randomUUID(),
			position: n,
			wearer: n % 2 === 0 ? o.contact : i.wearer,
			name: n % 2 === 0 ? "பிரியா" : i.name,
			agreed: null,
		});
	o.family = "பிரியா";
	o.money.incomplete = true;
	const text = customerText(o);
	expect(text).toContain("Order for பிரியா 1");
	expect(text.match(/· பிரியா 2/g)).toHaveLength(5);
	expect(text).toContain("10. Lehenga · பிரியா 1");
	o.family = "M".repeat(100);
	expect(customerText(o)).toContain(o.family);
});
test("a corrected refund stays on the original business date and category", () => {
	const o = booking();
	const p = {
		...o.payments[0]!,
		kind: "refund" as const,
		amount: "-3000",
		id: "refund",
		day: "2026-12-26",
	};
	o.payments.unshift(
		{
			...p,
			id: "correction",
			original: p.id,
			amount: "1000",
			note: "private-correction",
		},
		p,
	);
	o.money.returned = "2000";
	const result = customerText(o);
	expect(result).toContain("26 Dec 2026 · Refunded ₹20 · UPI");
	expect(result).toContain("Received after refunds ₹480");
	expect(result).toContain("₹195 due");
	expect(result).not.toMatch(/private|₹30|₹10/);
});
test("no writes or injected fields in slip request, no partial or inconsistent projections", () => {
	const o = booking(),
		req = slipRequest(o);
	expect(requestSchema.parse(req)).toEqual(req);
	for (const field of [
		"command",
		"text",
		"actor",
		"workspace",
		"phone",
		"order",
		"money",
	])
		expect(
			requestSchema.safeParse({ ...req, [field]: crypto.randomUUID() }).success,
		).toBe(false);
	expect(() => customerText({ ...o, booked: false })).toThrow();
	expect(() =>
		customerText({ ...o, money: { ...o.money, charges: "0" } }),
	).toThrow();
	o.prices[0]!.allocations[0]!.active = false;
	expect(() => customerText(o)).toThrow();
});
