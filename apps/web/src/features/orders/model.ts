import {
	closed,
	cancellationInput,
	progressInput,
	type SavedStage,
	type Step,
} from "./progress/model";
import {
	propertyChange,
	type Article,
	type Supply,
	type Owner,
} from "./property/model";
import { paymentInput, type Money, type Payment } from "./payment/ledger";
import {
	quoteSchema,
	rateSchema,
	type Rate,
	type Snapshot,
} from "./quote/pricing";
import { z } from "zod";
import { fittingInput, type FittingBook } from "./fitting/model";
export const garments = [
	"Saree blouse",
	"Kurti",
	"Kameez",
	"Straight pant",
	"Churidar",
	"Salwar",
	"Dupatta",
	"Other garment",
] as const;
export const services = [
	"Alteration",
	"Saree fall",
	"Dupatta finishing",
	"Other service",
] as const;
const id = z.uuid();
const day = z.iso
	.date()
	.refine((v) => !v.startsWith("0000"), "Enter a valid year.")
	.or(z.literal(""));
const text = (max = 1000) =>
	z
		.string()
		.trim()
		.max(max)
		.refine((v) => !v.includes("\0"), "Remove invalid characters.");
export const details = z.strictObject({
	contact: id.or(z.literal("")),
	wearer: id.or(z.literal("")),
	job: z.enum(["", ...garments, ...services]),
	custom: text(100),
	booking: day,
	trial: day,
	delivery: day,
	occasion: text(120),
	design: text(),
	fit: text(),
	cloth: text(160),
	instructions: text(),
	notes: text(),
});
export type Details = z.infer<typeof details>;
export const blank: Details = {
	contact: "",
	wearer: "",
	job: "",
	custom: "",
	booking: "",
	trial: "",
	delivery: "",
	occasion: "",
	design: "",
	fit: "",
	cloth: "",
	instructions: "",
	notes: "",
};
export const labels = {
	contact: "Contact",
	wearer: "Wearer",
	job: "Garment or service",
	custom: "Name of work",
	booking: "Booking date",
	trial: "Trial date",
	delivery: "Delivery date",
	occasion: "Occasion",
	design: "Design",
	fit: "Fit",
	cloth: "Cloth source",
	instructions: "Instructions",
	notes: "Private notes",
};
export const customJob = (job: string) => job.startsWith("Other ");
export const title = (d: Pick<Details, "job" | "custom">) =>
	d.custom || d.job || "Work not chosen";
export function missing(
	d: Pick<
		Details,
		"job" | "custom" | "contact" | "wearer" | "delivery" | "booking"
	>,
) {
	const result: string[] = [];
	for (const k of ["contact", "wearer", "job", "booking", "delivery"] as const)
		if (!d[k]) result.push(labels[k].toLowerCase());
	if (customJob(d.job) && !d.custom) result.push("name of work");
	return result;
}

export function measurementStatus(item: Brief) {
	if (
		closed(item) ||
		item.currentCut ||
		!garments.some((job) => job === item.job)
	)
		return;
	return item.preparationStatus ?? "Measurements to prepare";
}
export function bookingDateErrors({
	booking,
	delivery,
	trial,
}: Pick<Details, "booking" | "delivery" | "trial">) {
	return {
		delivery:
			booking && delivery && delivery < booking
				? "Delivery can’t be before booking."
				: "",
		trial:
			trial && ((booking && trial < booking) || (delivery && trial > delivery))
				? "Choose a trial between booking and delivery."
				: "",
	};
}
export function formatDay(value: string) {
	return value
		? new Intl.DateTimeFormat("en-IN", {
				day: "numeric",
				month: "short",
				year: "numeric",
				timeZone: "UTC",
			}).format(new Date(value + "T00:00:00Z"))
		: "Not set";
}
// Date-only arithmetic; never cross midnight using the device's time zone.
export function weeksFrom(day: string, weeks: 1 | 2) {
	const date = new Date(day + "T00:00:00Z");
	date.setUTCDate(date.getUTCDate() + weeks * 7);
	return date.toISOString().slice(0, 10);
}
export function localDay(zone: string) {
	return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
		new Date(),
	);
}
const version = z.int().positive().max(2147483646);
const operations = [
	"draft",
	"book",
	"update",
	"hold",
	"resume",
	"split",
] as const;
const lifecycle = ["progress", "deliver", "cancel", "repair", "fitting", "repeat"] as const;
export const writeReply = z.discriminatedUnion("status", [
	z.strictObject({
		status: z.literal("saved"),
		id,
		version: z.int().positive(),
		op: z.enum([
			...operations,
			...lifecycle,
			"property",
			"payment",
			"photo",
			"estimate",
			"confirm",
			"discard",
			"rate",
		]),
	}),
	z.strictObject({ status: z.literal("unavailable"), requestId: id }),
	z.strictObject({
		status: z.enum([
			"denied",
			"invalid",
			"conflict",
			"missing",
			"blocked",
			"abandoned",
			"processing",
		]),
	}),
]);

export function confirmReply(input: unknown, photo: boolean, expected?: Write) {
	const reply = writeReply.parse(input);
	if (
		reply.status === "saved" &&
		((reply.op === "photo") !== photo ||
			(expected &&
				(reply.op !== expected.op ||
					(expected.op === "repair" || expected.op === "repeat"
						? reply.version !== 1
						: (expected.id && reply.id !== expected.id) ||
							reply.version !== expected.version + 1))))
	)
		throw Error("Unexpected save acknowledgement");
	return reply;
}
const existing = { command: id, id, version, item: id };
export const piece = details.omit({ contact: true, booking: true }).extend({
	item: id.nullable(),
	quantity: z.int().positive().max(2147483647),
	setNo: z.int().positive().max(2147483647).nullable(),
});
export type Piece = z.infer<typeof piece>;
export function fresh(wearer = ""): Piece {
	return piece
		.strip()
		.parse({ ...blank, wearer, item: null, quantity: 1, setNo: null });
}
// Start from a blank piece and opt in to reusable fields. Future private
// details and progress must never follow a design into new work by default.
export function copyPiece({
	wearer,
	job,
	custom,
	design,
	delivery,
	trial,
}: Piece): Piece {
	return { ...fresh(wearer), job, custom, design, delivery, trial };
}
export function count(items: readonly { quantity: number }[]) {
	return items.reduce((sum, i) => sum + i.quantity, 0);
}
export function caption(
	i: Pick<Piece, "job" | "custom" | "quantity" | "setNo">,
) {
	return [
		title(i) + (i.quantity > 1 ? " × " + i.quantity : ""),
		i.setNo ? "Set " + i.setNo : "",
	]
		.filter(Boolean)
		.join(" · ");
}

export const change = z
	.strictObject({
		op: z.enum(["draft", "book", "update"]),
		command: id,
		id: id.nullable(),
		version: version.or(z.literal(0)),
		contact: details.shape.contact,
		booking: day,
		items: z.array(piece).min(1),
	})
	.superRefine(({ op, id, version, contact, booking, items }, ctx) => {
		const error = (path: (string | number)[], message: string) =>
			ctx.addIssue({ code: "custom", path, message });
		if (!!id !== !!version || (!id && op === "update"))
			error([], "Check the saved version.");
		if (!contact && (op !== "draft" || items.some((i) => i.wearer)))
			error(["contact"], "Choose a contact.");
		if (op !== "draft" && !booking)
			error(["booking"], "Enter the booking date.");
		const seen = new Set<string>();
		const groups = new Map<number, number>();
		for (const i of items)
			if (i.setNo) groups.set(i.setNo, (groups.get(i.setNo) ?? 0) + 1);
		items.forEach((d, index) => {
			const issue = (key: keyof Piece, message: string) =>
				error(["items", index, key], message);
			if (d.item) {
				if (!id || seen.has(d.item)) issue("item", "Check the original item.");
				seen.add(d.item);
			}
			if (!customJob(d.job) && d.custom)
				issue("custom", "Choose other work first.");
			if (d.setNo && d.quantity !== 1)
				issue("setNo", "Split the quantity before adding a piece to a set.");
			// A draft can pause between adding the first and second set members.
			if (op === "draft") return;
			if (d.setNo && groups.get(d.setNo) === 1)
				issue("setNo", "Add another piece to this set or choose No set.");
			if (!d.wearer) issue("wearer", "Choose who this is for.");
			if (!d.job) issue("job", "Choose a garment or service.");
			if (customJob(d.job) && !d.custom) issue("custom", "Name the work.");
			if (!d.delivery) issue("delivery", "Enter the promised delivery date.");
			const dates = bookingDateErrors({ ...d, booking });
			if (dates.delivery) issue("delivery", dates.delivery);
			if (dates.trial) issue("trial", dates.trial);
		});
	});
export const reason = text(500).pipe(
	z.string().min(1, "Enter a reason for the hold."),
);
export const filters = ["All", "Drafts", "Booked", "On hold"] as const;
export const requestSchema = z.discriminatedUnion("op", [
	z.strictObject({
		op: z.literal("property"),
		...existing,
		change: propertyChange,
	}),
	z.strictObject({
		op: z.literal("list"),
		wearer: id.optional(),
		term: text(100).optional(),
		filter: z.enum(filters),
		page: z.int().min(0).max(1000000),
	}),
	z.strictObject({ op: z.literal("open"), id }),
	z.strictObject({
		op: z.literal("slip"),
		id,
		version,
		contactVersion: version,
		wearers: z.array(version).min(1),
	}),
	z.strictObject({ op: z.literal("check"), command: id, abandon: z.boolean() }),
	change,
	z.strictObject({ op: z.literal("rates") }),
	z.strictObject({
		op: z.literal("payment"),
		command: id,
		id,
		version,
		contact: id,
		contactVersion: version,
		wearers: z.array(z.strictObject({ item: id, revision: version })).min(1),
		payment: paymentInput,
	}),
	z.strictObject({
		op: z.literal("rate"),
		command: id,
		id: id.nullable(),
		version: version.or(z.literal(0)),
		rate: rateSchema,
	}),
	z.strictObject({
		op: z.enum(["estimate", "confirm"]),
		command: id,
		id,
		version,
		quote: quoteSchema,
	}),
	z.strictObject({
		op: z.literal("discard"),
		command: id,
		id,
		version,
		estimate: id,
	}),
	z.strictObject({
		op: z.literal("progress"),
		...existing,
		progress: progressInput,
	}),
	z.strictObject({
		op: z.literal("deliver"),
		command: id,
		id,
		version,
		pieces: z
			.array(id)
			.min(1)
			.max(100)
			.refine((items) => new Set(items).size === items.length),
	}),
	z.strictObject({
		op: z.literal("cancel"),
		...existing,
		cancellation: cancellationInput,
	}),
	z.strictObject({ op: z.literal("repair"), ...existing }),
	z.strictObject({ op: z.literal("fitting"), ...existing, fitting: fittingInput }),
	z.strictObject({ op: z.literal("repeat"), ...existing, cut: id, design: z.boolean(), fit: z.boolean() }),
	z.strictObject({ op: z.literal("split"), ...existing }),
	z.strictObject({ op: z.literal("hold"), ...existing, reason }),
	z.strictObject({ op: z.literal("resume"), ...existing }),
]);
export type RequestData = z.infer<typeof requestSchema>;
export type Write = Exclude<
	RequestData,
	{ op: "list" | "open" | "check" | "rates" | "slip" }
>;
export type Header = {
	id: string;
	family: string;
	money: Money;
	contact: string;
	booking: string;
	booked: boolean;
	stage?: string;
};
export type Brief = Pick<
	Piece,
	"wearer" | "job" | "custom" | "trial" | "delivery" | "quantity" | "setNo"
> & {
	item: string;
	position: number;
	name: string;
	hold: string | null;
	agreed: string | null;
	estimated: { amount: string | null } | null;
	currentCut?: string | null;
	progress?: SavedStage | null;
	linkedRepair?: boolean;
	retainedFee?: string | null;
	repairOf?: {
		order: string;
		item: string;
		position: number;
		job: string;
	} | null;
	hasPreparation?: boolean;
	erased?: boolean;
	preparationStatus?:
		| "Incomplete"
		| "Enough to estimate"
		| "Measurements complete"
		| "Review measurements";
};
export type Row = Header & { items: Brief[] };
export type Item = Brief &
	Piece & {
		minor: boolean;
		revision: number;
		photos: string[];
		hasFitting?: boolean;
		hasRepeat?: boolean;
		fittingBook?: FittingBook;
		articles: Article[];
		supplies: Supply[];
		events: {
			action:
				| (typeof operations)[number]
				| Step
				| "add"
				| "cut"
				| "recut"
				| "deliver"
				| "cancel"
				| "repair";
			day?: string | null;
			checks?: string[] | null;
			fee?: string | null;
			disposition?: string | null;
			reason: string | null;
			at: string;
			version: number;
			quantity: number | null;
		}[];
	};
export type Order = Header & {
	version: number;
	phone: string;
	owners: Owner[];
	prices: Snapshot[];
	payments: Payment[];
	today: string;
	firstWorkDay: string | null;
	contactVersion: number;
	archived: boolean;
	items: Item[];
};
export type Job = Omit<Order, "items"> & Item;
export function jobFor(order: Order, item: Item): Job {
	const { items: _, ...header } = order;
	return { ...header, ...item };
}
export function editable(order: Order) {
	return {
		contact: order.contact,
		booking: order.booking,
		items: order.items.map((i) => piece.strip().parse(i)),
	};
}
export type Result =
	| { status: "prepared"; text: string }
	| { status: "rates"; rates: Rate[] }
	| { status: "listed"; rows: Row[]; more: boolean }
	| { status: "opened"; order: Order }
	| { status: "saved"; id: string; version: number; op: string }
	| { status: "unavailable"; requestId: string }
	| {
			status:
				| "denied"
				| "invalid"
				| "conflict"
				| "missing"
				| "blocked"
				| "abandoned";
	  };
