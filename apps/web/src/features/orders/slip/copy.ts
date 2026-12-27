import { z } from "zod";
import { formatDay, garments, services, type Order } from "../model";
import { balanceLabel, remaining, totals } from "../payment/ledger";
import { calculate, categories, rupees } from "../quote/pricing";

// Exact matches only. Never render a saved description, unit or note directly.
const custom = [
	"Lehenga",
	"Petticoat",
	"Skirt",
	"Dress",
	"Gown",
	"Hemming",
	"Hand embroidery",
	"Embroidery",
] as const;
const designs = [
	"Round neck",
	"V neck",
	"Boat neck",
	"Square neck",
	"Short sleeves",
	"Long sleeves",
	"Sleeveless",
	"A-line",
	"Gathered",
	"Princess cut",
] as const;
const extras = [
	"Embroidery",
	"Extra embroidery",
	"Piping",
	"Buttons",
	"Zip",
	"Lace",
	"Hooks",
] as const;
function known<T extends string>(values: readonly T[], input: string) {
	return values.find((v) => v.toLowerCase() === input.trim().toLowerCase());
}
const supplier = z.enum(["Customer", "Tailor"]);
const name = z
	.string()
	.max(100)
	.regex(/^\p{L}[\p{L}\p{M}]*$/u);
const person = z.strictObject({
	name: name.nullable(),
	number: z.int().positive().nullable(),
});
const amount = z.bigint().nonnegative();
const position = z.int().positive();
const day = z.iso.date();
const projection = z.strictObject({
	contact: person,
	booking: day,
	items: z
		.array(
			z.strictObject({
				position,
				wearer: person,
				quantity: position,
				set: position.nullable(),
				work: z.enum([...garments, ...services, ...custom]),
				design: z.enum(designs).optional(),
				cloth: supplier.optional(),
				delivery: day,
				trial: day.nullable(),
				held: z.boolean(),
				stage: z.enum(["Delivered", "Cancelled"]).nullable(),
				actualDelivery: day.nullable(),
				fee: amount.nullable(),
				pending: z
					.enum(["Price pending", "Additional price pending"])
					.nullable(),
			}),
		)
		.min(1),
	prices: z.array(
		z.strictObject({
			set: position.nullable(),
			added: z.boolean(),
			total: amount,
			partial: z.boolean(),
			shares: z.array(z.strictObject({ position, amount })).min(1),
			lines: z
				.array(
					z.strictObject({
						category: z.enum(categories),
						detail: z.enum(extras).optional(),
						supplier: supplier.nullable(),
						amount,
						count: position.nullable(),
						rate: amount.nullable(),
					}),
				)
				.min(1),
			discount: amount.nullable(),
			final: amount.nullable(),
		}),
	),
	entries: z.array(
		z.strictObject({
			day,
			kind: z.enum(["receipt", "refund", "credit"]),
			method: z.enum(["Cash", "UPI", "Other", ""]),
			amount,
		}),
	),
	money: z.strictObject({
		charges: amount.nullable(),
		cash: amount,
		credits: amount,
		balance: z.bigint().nullable(),
		incomplete: z.boolean(),
	}),
});

function people(order: Order) {
	const names = new Map<string, string | null>();
	const groups = new Map<string, string[]>();
	function add(id: string, full: string) {
		if (names.has(id)) return;
		const first = /^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+)*$/u.test(full)
			? full.split(" ")[0]!
			: "";
		const label = name.safeParse(first).success ? first : null;
		names.set(id, label);
		const key = label?.normalize().toLowerCase() ?? "";
		const group = groups.get(key) ?? [];
		group.push(id);
		groups.set(key, group);
	}
	add(order.contact, order.family);
	for (const i of order.items) add(i.wearer, i.name);
	return (id: string) => {
		const label = names.get(id)!;
		const group = groups.get(label?.normalize().toLowerCase() ?? "")!;
		return {
			name: label,
			number: group.length > 1 ? group.indexOf(id) + 1 : null,
		};
	};
}

function project(order: Order) {
	if (!order.booked) throw Error("Booking required");
	const who = people(order);
	const money = totals(order.money);
	const positions = new Map(order.items.map((i) => [i.item, i.position]));
	const fabric = new Set<string>();
	const cancelled = new Set(
		order.items
			.filter((item) => item.progress === "Cancelled")
			.map((item) => item.position),
	);
	const prices = order.prices
		.filter((p) => p.state === "confirmed")
		.map((p) => {
			const quote = p.quote;
			const calculation = calculate(quote, true);
			const shares = p.allocations
				.filter((a) => a.active)
				.map((a) => {
					if (a.amount === null) throw Error("Missing share");
					if (quote.lines.some((l) => l.category === "Fabric"))
						fabric.add(a.item);
					const position = positions.get(a.item);
					if (!position) throw Error("Missing work");
					return { position, amount: BigInt(a.amount) };
				})
				.sort((a, b) => a.position - b.position);
			if (
				p.total === null ||
				calculation.total !== BigInt(p.total) ||
				shares.reduce((sum, a) => sum + a.amount, 0n) !== calculation.total
			)
				throw Error("Inconsistent agreement");
			const active = shares.filter((a) => !cancelled.has(a.position));
			const partial = active.length !== shares.length;
			return {
				set: p.setNo,
				added: p.added,
				total: active.reduce((sum, a) => sum + a.amount, 0n),
				shares: active,
				partial,
				discount: calculation.discount,
				final: calculation.final,
				lines: quote.lines.map((l, n) => {
					const { amount, rate, override, thousandths } = calculation.lines[n]!;
					// Only item counts, never fabric lengths or custom measurement units.
					const count =
						override === null &&
						rate !== null &&
						thousandths !== null &&
						thousandths > 1000n &&
						thousandths % 1000n === 0n &&
						known(["piece", "pieces"], l.unit)
							? Number(thousandths / 1000n)
							: null;
					return {
						category: l.category,
						detail: known(extras, l.description),
						supplier: l.supplier || null,
						amount,
						count,
						rate: count ? rate : null,
					};
				}),
			};
		})
		.filter((p) => p.shares.length);
	const fees = order.items.reduce(
		(sum, i) => sum + BigInt(i.retainedFee ?? "0"),
		0n,
	);
	const activeCharges =
		prices.length || cancelled.size
			? prices.reduce((sum, p) => sum + p.total, fees)
			: null;
	if (activeCharges !== money.charges) throw Error("Inconsistent balance");
	return projection.parse({
		contact: who(order.contact),
		booking: order.booking,
		money,
		prices,
		items: order.items.map((i) => ({
			position: i.position,
			wearer: who(i.wearer),
			quantity: i.quantity,
			set: i.setNo,
			work: i.job.startsWith("Other ")
				? (known(custom, i.custom) ?? i.job)
				: i.job,
			design: known(designs, i.design),
			cloth: fabric.has(i.item) ? undefined : known(supplier.options, i.cloth),
			delivery: i.delivery,
			trial: i.trial || null,
			held: !!i.hold,
			stage:
				i.progress === "Delivered" || i.progress === "Cancelled"
					? i.progress
					: null,
			actualDelivery:
				i.events?.find((e) => e.action === "deliver")?.day ?? null,
			fee: i.retainedFee ? BigInt(i.retainedFee) : null,
			pending:
				i.agreed === null
					? "Price pending"
					: i.estimated
						? "Additional price pending"
						: null,
		})),
		entries: order.payments
			.filter((p) => !p.original)
			.map((p) => ({
				day: p.day,
				kind: p.kind,
				method: p.method,
				amount: remaining(p, order.payments),
			}))
			.filter((p) => p.amount > 0n)
			.reverse()
			.sort((a, b) => a.day.localeCompare(b.day)),
	});
}

function personLabel(p: z.infer<typeof person>, role: string) {
	return (p.name ?? role) + (p.number ? " " + p.number : "");
}
const entryLabels = {
	receipt: "Received",
	refund: "Refunded",
	credit: "Price reduction",
};
function format({
	contact,
	booking,
	items,
	prices,
	entries,
	money,
}: z.infer<typeof projection>) {
	const settled = money.balance === 0n && !money.incomplete;
	const lines = [
		"Order for " + personLabel(contact, "Customer"),
		"Booked " + formatDay(booking),
		settled
			? money.charges === 0n
				? "No charge · ₹0 due"
				: "Settled · ₹0 due"
			: balanceLabel(money),
	];
	if (money.charges !== null && money.charges !== 0n)
		lines.push(
			(money.incomplete ? "Agreed so far " : "Agreed ") + rupees(money.charges),
		);
	else if (money.charges === 0n && !settled) lines.push("Agreed so far ₹0");
	const payments = entries.map(
		(e) =>
			formatDay(e.day) +
			" · " +
			entryLabels[e.kind] +
			" " +
			rupees(e.amount) +
			(e.method ? " · " + e.method : ""),
	);
	const singleReceipt = entries.length === 1 && entries[0]!.kind === "receipt";
	if (singleReceipt) lines.push(...payments);
	else if (entries.length) {
		lines.push(
			(entries.some((e) => e.kind === "refund")
				? "Received after refunds "
				: "Received ") + rupees(money.cash),
		);
		if (money.credits) lines.push("Price reductions " + rupees(money.credits));
	}
	// Keep each charge with its work. A set or split has one price, printed
	// once after the last piece it covers. Its accounting shares stay private.
	const byItem = new Map<number, typeof prices>();
	for (const price of prices) {
		const end = price.shares.at(-1)!.position;
		const group = byItem.get(end) ?? [];
		group.push(price);
		byItem.set(end, group);
	}
	for (const i of items) {
		lines.push(
			"",
			[
				i.position + ". " + i.work + (i.quantity > 1 ? " × " + i.quantity : ""),
				personLabel(i.wearer, "Wearer"),
				i.set && "Set " + i.set,
				i.held && "On hold",
				i.stage === "Cancelled" && i.stage,
			]
				.filter(Boolean)
				.join(" · "),
		);
		if (i.design) lines.push(i.design);
		if (i.cloth) lines.push(i.cloth + " supplies fabric");
		if (i.stage === "Cancelled") {
			if (i.fee) lines.push("Agreed cancellation fee " + rupees(i.fee));
			continue;
		}
		if (i.trial) lines.push("Trial " + formatDay(i.trial));
		lines.push(
			i.actualDelivery
				? "Delivered " + formatDay(i.actualDelivery)
				: "Delivery " + formatDay(i.delivery),
		);
		const charges = byItem.get(i.position) ?? [];
		for (const p of charges.filter((p) => p.shares.length === 1)) addPrice(p);
		if (i.pending) lines.push(i.pending);
		for (const p of charges.filter((p) => p.shares.length > 1)) addPrice(p);
	}
	function addPrice(p: (typeof prices)[number]) {
		if (p.shares.length > 1)
			lines.push(
				"",
				(p.set ? "Set " + p.set + " · " : "") +
					"Items " +
					p.shares.map((s) => s.position).join(" + ") +
					" together",
			);
		if (p.partial) {
			lines.push(
				(p.set
					? "Remaining agreed price for Set " + p.set + " · "
					: "Remaining agreed price · ") + rupees(p.total),
			);
			return;
		}
		if (p.added) lines.push("Added after booking");
		for (const l of p.lines) {
			const label = [
				l.category,
				l.detail,
				l.supplier && l.supplier + " supplies",
			]
				.filter(Boolean)
				.join(" · ");
			const cost =
				l.count && l.rate !== null
					? l.count + " × " + rupees(l.rate) + " = " + rupees(l.amount)
					: rupees(l.amount);
			lines.push(label + " · " + cost);
		}
		if (p.discount !== null) lines.push("Less discount " + rupees(p.discount));
		if (p.final !== null) lines.push("Negotiated price " + rupees(p.total));
		else if (p.lines.length > 1 || p.discount !== null)
			lines.push("Agreed price " + rupees(p.total));
	}
	if (entries.length && !singleReceipt)
		lines.push("", "Payment details", ...payments);
	return lines.join("\n");
}
export function customerText(order: Order) {
	return format(project(order));
}
