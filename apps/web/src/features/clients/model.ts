import { z } from "zod";
export const digits = (phone: string) => phone.replace(/[^0-9]/g, "");
const phone = z
	.string()
	.trim()
	.max(32)
	.refine(
		(v) => /^\+?[0-9 ().-]+$/.test(v) && /^[0-9]{6,15}$/.test(digits(v)),
		"Enter a number with 6 to 15 digits.",
	);
export const fields = z.strictObject({
	name: z
		.string()
		.trim()
		.min(1, "Enter a name.")
		.max(100)
		.regex(/^[^\p{Cc}]+$/u, "Enter a name without control characters."),
	phone: phone.or(z.literal("")),
	email: z.email().max(254).or(z.literal("")),
	whatsapp: phone.or(z.literal("")),
	address: z.string().trim().max(500),
	preferences: z.string().trim().max(1000),
	instructions: z.string().trim().max(1000),
	minor: z.boolean(),
});
export type Details = z.infer<typeof fields>;
export const blank: Details = {
	name: "",
	phone: "",
	email: "",
	address: "",
	whatsapp: "",
	preferences: "",
	instructions: "",
	minor: false,
};
const expected = z.int().nonnegative();
const id = z.uuid();
export const saveSchema = z
	.strictObject({
		op: z.literal("save"),
		command: id,
		id: id.nullable(),
		contact: id.nullable(),
		version: expected,
		details: fields,
	})
	.superRefine((v, ctx) => {
		if (!v.contact && !v.details.phone)
			ctx.addIssue({
				code: "custom",
				path: ["details", "phone"],
				message: "Enter the contact’s phone number.",
			});
		if (
			v.contact &&
			(v.details.phone ||
				v.details.address ||
				v.details.email ||
				v.details.whatsapp)
		)
			ctx.addIssue({
				code: "custom",
				message: "Edit phone and address on the contact.",
			});
		if (v.id || v.contact ? !v.version : v.version !== 0)
			ctx.addIssue({ code: "custom", message: "Check the saved version." });
	});
export const photoSchema = z.strictObject({
	op: z.literal("photo"),
	command: id,
	id,
	version: expected.positive(),
	capture: z.literal(true),
	order: z
		.strictObject({
			article: id.optional(),
			fitting: id.optional(),
			item: id,
			version: expected.positive(),
		})
		.refine((value) => !(value.article && value.fitting))
		.optional(),
	digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export type Photo = z.infer<typeof photoSchema>;
export const requestSchema = z.discriminatedUnion("op", [
	z.strictObject({
		op: z.literal("find"),
		term: z.string().trim().max(100),
		archived: z.boolean(),
		page: z.int().min(0).max(1000000).optional(),
	}),
	z.strictObject({ op: z.literal("open"), id }),
	z.strictObject({ op: z.literal("check"), command: id, abandon: z.boolean() }),
	saveSchema,
	z.strictObject({
		op: z.literal("archive"),
		command: id,
		id,
		version: expected.positive(),
		archived: z.boolean(),
	}),
]);
export type RequestData = z.infer<typeof requestSchema>;
export type Edit = Extract<RequestData, { op: "save" | "archive" }>;
export type Person = Details & {
	id: string;
	contact: string | null;
	version: number;
	archived: boolean;
	erased?: boolean;
};
export const contactsPerPage = 20;
export type Summary = Pick<Person, "id" | "name" | "contact"> & {
	phone: string;
	family: string;
};
export type RecordData = {
	person: Person;
	family: Person;
	members: Pick<Person, "id" | "name">[];
	photos: string[];
};
export type Result =
	| { status: "unavailable"; requestId: string }
	| { status: "found"; rows: Summary[]; more: boolean }
	| { status: "opened"; record: RecordData }
	| { status: "saved"; id: string; version: number; op: string }
	| {
			status:
				| "denied"
				| "missing"
				| "conflict"
				| "blocked"
				| "invalid"
				| "processing"
				| "abandoned";
	  };
export function failureReference(error: unknown) {
	const id = z.uuid().safeParse(error instanceof Error ? error.message : error);
	return id.success ? " Reference: " + id.data : "";
}
export const pendingKey = "pending-client";
