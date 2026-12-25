import { z } from "zod";
export const garments = [
	"Saree blouse",
	"Kurti",
	"Kameez",
	"Straight pant",
	"Churidar",
	"Salwar",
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
	if (garments.some((v) => v === d.job)) result.push("measurements");
	return result;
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
const operations = ["draft", "book", "update", "hold", "resume"] as const;
export const writeReply = z.discriminatedUnion("status", [
	z.strictObject({
		status: z.literal("saved"),
		id,
		version: z.int().positive(),
		op: z.enum([...operations, "photo"]),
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
					(expected.id && reply.id !== expected.id) ||
					reply.version !== expected.version + 1)))
	)
		throw Error("Unexpected save acknowledgement");
	return reply;
}
const existing = { command: id, id, version };
export const change = z
	.strictObject({
		op: z.enum(["draft", "book", "update"]),
		command: id,
		id: id.nullable(),
		version: version.or(z.literal(0)),
		details,
	})
	.superRefine(({ op, id, version, details: d }, ctx) => {
		const issue = (key: keyof Details, message: string) =>
			ctx.addIssue({ code: "custom", path: ["details", key], message });
		if (!!id !== !!version || (!id && op === "update"))
			ctx.addIssue({ code: "custom", message: "Check the saved version." });
		if (d.wearer && !d.contact)
			issue("contact", "Choose the wearer’s contact.");
		if (!customJob(d.job) && d.custom)
			issue("custom", "Choose other work first.");
		if (op === "draft") return;
		if (!d.contact) issue("contact", "Choose a contact.");
		if (!d.wearer) issue("wearer", "Choose who this is for.");
		if (!d.job) issue("job", "Choose a garment or service.");
		if (customJob(d.job) && !d.custom) issue("custom", "Name the work.");
		if (!d.booking) issue("booking", "Enter the booking date.");
		if (!d.delivery) issue("delivery", "Enter the promised delivery date.");
		const dates = bookingDateErrors(d);
		if (dates.delivery) issue("delivery", dates.delivery);
		if (dates.trial) issue("trial", dates.trial);
	});
export const reason = text(500).pipe(
	z.string().min(1, "Enter a reason for the hold."),
);
export const filters = ["All", "Drafts", "Booked", "On hold"] as const;
export const requestSchema = z.discriminatedUnion("op", [
	z.strictObject({
		op: z.literal("list"),
		wearer: id.optional(),
		term: text(100).optional(),
		filter: z.enum(filters),
		page: z.int().min(0).max(1000000),
	}),
	z.strictObject({ op: z.literal("open"), id }),
	z.strictObject({ op: z.literal("check"), command: id, abandon: z.boolean() }),
	change,
	z.strictObject({ op: z.literal("hold"), ...existing, reason }),
	z.strictObject({ op: z.literal("resume"), ...existing }),
]);
export type RequestData = z.infer<typeof requestSchema>;
export type Write = Exclude<RequestData, { op: "list" | "open" | "check" }>;
export type Row = Pick<
	Details,
	"contact" | "wearer" | "booking" | "delivery" | "trial" | "job" | "custom"
> & {
	id: string;
	name: string;
	family: string;
	booked: boolean;
	hold: string | null;
};
export type Order = Row &
	Details & {
		item: string;
		version: number;
		phone: string;
		archived: boolean;
		minor: boolean;
		revision: number;
		photos: string[];
		events: {
			action: Write["op"];
			reason: string | null;
			at: string;
			version: number;
		}[];
	};
export type Result =
	| { status: "listed"; rows: Row[]; more: boolean }
	| { status: "opened"; order: Order }
	| { status: "saved"; id: string; version: number; op: string }
	| { status: "unavailable"; requestId: string }
	| {
			status:
				"denied" | "invalid" | "conflict" | "missing" | "blocked" | "abandoned";
	  };
