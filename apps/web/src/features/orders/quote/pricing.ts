import { z } from "zod";
import type { Brief, Item, Order, Piece } from "../model";

export function estimateFor(order: Order, item: string) {
	return order.prices.find(
		(p) =>
			p.state === "estimate" &&
			p.allocations.some((a) => a.active && a.item === item),
	);
}

export const categories = [
	"Stitching",
	"Fabric",
	"Lining",
	"Padding",
	"Accessories and decoration",
	"Customisation and alteration",
	"Other charges",
] as const;
export const material = (category: string) =>
	categories.slice(1, 5).some((c) => c === category);
const label = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.refine((v) => !v.includes("\0"));
const short = label(24);
const common = {
	category: z.enum(categories),
	description: label(120),
	unit: short,
	rate: short,
};
const line = z.strictObject({
	...common,
	supplier: z.enum(["", "Tailor", "Customer"]),
	quantity: short,
	override: short,
});
export type Line = z.infer<typeof line>;
export const quoteSchema = z.strictObject({
	lines: z.array(line).max(60),
	discount: short,
	final: short,
	reason: label(500),
	shares: z.array(z.strictObject({ item: z.uuid(), amount: short })).min(1),
	extraFor: z.uuid().nullable(),
	replaces: z.uuid().nullable(),
});
export type Quote = z.infer<typeof quoteSchema>;
export const maxPaise = 9223372036854775807n;
function scaled(value: string, scale: 2 | 3) {
	if (
		!(
			scale === 2 ? /^\d{1,17}(?:\.\d{1,2})?$/ : /^\d{1,7}(?:\.\d{1,3})?$/
		).test(value)
	)
		return null;
	const [whole, part = ""] = value.split(".");
	const n = BigInt(whole + part.padEnd(scale, "0"));
	return scale === 2
		? n <= maxPaise
			? n
			: null
		: n > 0n && n <= 2147483647n
			? n
			: null;
}
export const paise = (v: string) => scaled(v, 2);
export const rateSchema = z
	.strictObject({ ...common })
	.refine((r) => !!r.description && !!r.unit && paise(r.rate) !== null);
export type Rate = z.infer<typeof rateSchema> & { id: string; version: number };
export type Allocation = {
	id: string;
	item: string;
	wearer: string;
	quantity: number;
	version: number;
	parent: string | null;
	amount: string | null;
	active: boolean;
};
export type Snapshot = {
	id: string;
	state: "estimate" | "confirmed";
	setNo: number | null;
	version: number;
	at: string;
	added: boolean;
	total: string | null;
	allocations: Allocation[];
	quote: Quote;
};
export function decimal(value: string | bigint | number | null, scale = 2) {
	if (value === null) return "";
	const s = String(value).padStart(scale + 1, "0");
	const frac = s.slice(-scale);
	return (
		s.slice(0, -scale) + (Number(frac) ? "." + frac.replace(/0+$/, "") : "")
	);
}
const indian = new Intl.NumberFormat("en-IN");
export function rupees(value: string | bigint) {
	const n = BigInt(value);
	return (
		"₹" +
		indian.format(n / 100n) +
		(n % 100n ? "." + String(n % 100n).padStart(2, "0") : "")
	);
}
export function evenShares(total: bigint, n: number) {
	return Array.from(
		{ length: n },
		(_, i) => total / BigInt(n) + (BigInt(i) < total % BigInt(n) ? 1n : 0n),
	);
}
export function partition(total: bigint, quantity: number) {
	if (quantity < 2 || !Number.isInteger(quantity) || total < 0n)
		throw Error("Invalid partition");
	const child = total / BigInt(quantity);
	return [total - child, child] as const;
}
export function calculate(quote: Quote, confirm: boolean, already = 0n) {
	const errors: Record<string, string> = {};
	const required: Record<string, string> = {};
	const money = (v: string, key: string) => {
		const n = paise(v);
		if (v && n === null)
			errors[key] =
				"Enter rupees with up to two decimal places within the allowed range.";
		return n;
	};
	if (!quote.lines.length) required.lines = "Add at least one charge.";
	let sum = 0n;
	const lines = quote.lines.map((l, i) => {
		const key = "line-" + i + "-";
		const rate = money(l.rate, key + "rate"),
			override = money(l.override, key + "override");
		const thousandths = scaled(l.quantity, 3);
		if (l.quantity && !thousandths)
			errors[key + "quantity"] =
				"Use 0.001 to 2147483.647, up to three decimals.";
		if (!l.quantity) required[key + "quantity"] = "Enter a quantity.";
		if (!l.unit.trim()) required[key + "unit"] = "Enter the pricing unit.";
		if (material(l.category) && !l.supplier)
			required[key + "supplier"] = "Choose who supplies it.";
		if (quote.extraFor && !l.description.trim())
			required[key + "description"] = "Describe the additional work.";
		const supplied = l.supplier === "Customer";
		if (l.supplier && !material(l.category) && l.category !== "Other charges")
			errors[key + "supplier"] = "Clear supply for a labour charge.";
		if (supplied && (l.rate || l.override))
			errors[key + "supplier"] =
				"Clear the rate and override for customer supplies.";
		if (!supplied && !l.rate && !l.override)
			required[key + "rate"] =
				"Enter a rate or fixed amount. Use 0 for included work.";
		const calculated = supplied
			? 0n
			: rate !== null && thousandths
				? (thousandths * rate + 500n) / 1000n
				: null;
		if (calculated !== null && calculated > maxPaise)
			errors[key + "rate"] = "Calculated amount is too large.";
		const amount = override ?? calculated;
		sum += amount ?? 0n;
		return { rate, override, thousandths, calculated, amount };
	});
	if (sum > maxPaise) errors.lines = "Subtotal is too large.";
	const discount = money(quote.discount, "discount");
	const final = money(quote.final, "final");
	const subtotal =
		lines.length && lines.every((l) => l.amount !== null) ? sum : null;
	if (subtotal !== null && discount !== null && discount > subtotal)
		errors.discount = "Discount exceeds the total charges.";
	if (quote.final && !quote.reason.trim())
		required.reason = "Explain the negotiated price.";
	if (
		final !== null &&
		final > 0n &&
		quote.lines.length &&
		quote.lines.every((line) => line.supplier === "Customer")
	)
		required.final =
			"Customer supplies are free. Add a separate charge for your work or clear the negotiated price.";
	if (!quote.final && quote.reason.trim())
		required.final = "Enter a final price or clear the reason.";
	const discounted = subtotal === null ? null : subtotal - (discount ?? 0n);
	const total =
		discounted === null || discounted < 0n || Object.keys(errors).length
			? null
			: (final ?? discounted);
	if (quote.extraFor && total === 0n)
		required.lines = "Additional work must add a positive charge.";
	if (total !== null && total + already > maxPaise)
		errors.lines = "Combined agreed price is too large.";
	const shares = quote.shares.map((s, i) =>
		quote.shares.length === 1 ? total : money(s.amount, "share-" + i),
	);
	const assigned = shares.reduce<bigint>((a, b) => a + (b ?? 0n), 0n);
	if (assigned > maxPaise) errors.shares = "The shares add up to too much.";
	if (shares.length > 1 && (shares.includes(null) || assigned !== total))
		required.shares = "Enter every share so they add up to the final price.";
	return {
		errors: confirm ? { ...required, ...errors } : errors,
		complete: !Object.keys({ ...required, ...errors }).length,
		lines,
		subtotal,
		discount,
		discounted,
		final,
		total,
		shares,
		assigned,
	};
}
// A split child starts with a split event, not a second booking or addition.
// The matching split on the original row carries its earlier event history.
export function addedAfterBooking(order: Order, targets: Item[]) {
	return targets.some((item) => {
		const first = item.events.at(-1);
		return (
			first?.action === "add" ||
			(first?.action === "split" &&
				order.items.some(
					(source) =>
						source.events.at(-1)?.action === "add" &&
						source.events.some(
							(e) => e.action === "split" && e.version === first.version,
						),
				))
		);
	});
}
export function pricingLabel(items: Pick<Brief, "agreed" | "estimated">[]) {
	const covered = items.filter((i) => i.agreed !== null);
	const pending = items.filter((i) => i.estimated);
	const estimates = pending.some((i) => i.estimated!.amount === null)
		? "Estimate incomplete"
		: (pending.length === items.length ? "Estimate " : "Partly estimated ") +
			rupees(pending.reduce((a, i) => a + BigInt(i.estimated!.amount!), 0n));
	if (!covered.length) return pending.length ? estimates : "Price not set";
	const total = covered.reduce((sum, i) => sum + BigInt(i.agreed!), 0n);
	return (
		(covered.length === items.length ? "Agreed " : "Partly agreed ") +
		rupees(total) +
		(pending.length ? " · " + estimates : "")
	);
}
export function priceGuard(order: Order, items: Piece[], contact: string) {
	if (order.payments.length && contact !== order.contact)
		return "This order has a payment history. Keep the original contact.";
	for (const q of order.prices) {
		const set = q.setNo;
		if (
			set &&
			items.some(
				(i, n) => (i.setNo === set) !== (order.items[n]?.setNo === set),
			)
		)
			return "Set " + set + " has a shared price. Keep its members together.";
		for (const a of q.allocations.filter((a) => a.active)) {
			const n = order.items.findIndex((i) => i.item === a.item),
				before = order.items[n],
				i = items[n];
			if (
				!before ||
				!i ||
				i.wearer !== before.wearer ||
				i.job !== before.job ||
				i.custom.trim() !== before.custom ||
				i.quantity !== before.quantity
			)
				return (
					"Keep the wearer, work and count for item " +
					(n + 1) +
					". " +
					(q.state === "estimate"
						? "Discard the estimate before changing them."
						: "Its price is confirmed. Add new work separately.")
				);
		}
	}
	return "";
}
