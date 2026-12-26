import { z } from "zod";

export const kinds = ["Cloth", "Saree", "Sample garment", "Leftovers"] as const;
export const permission = ["Not asked", "Granted", "Refused"] as const;
export const states = ["Still needed", "Received", "Not needed"] as const;
export const suitability = [
	"Unchecked",
	"Suitable",
	"Too narrow",
	"Unsuitable",
] as const;
export const units = ["cm", "in", "m"] as const;
const note = (max = 300) =>
	z
		.string()
		.trim()
		.max(max)
		.refine((v) => !v.includes("\0"), "Remove invalid characters.");
const required = (max = 300) => note(max).min(1, "Enter a value.");
const day = z.iso.date().refine((d) => !d.startsWith("0000"));
const dimension = z
	.string()
	.trim()
	.regex(
		/^(?:\d{1,5}(?:\.\d{1,3})?)?$/,
		"Use a positive decimal, up to three decimal places.",
	)
	.refine((v) => !v || Number(v) > 0, "Must be above zero.");
export const assessment = z
	.strictObject({
		length: dimension,
		width: dimension,
		unit: z.enum(units),
		direction: note(),
		border: note(),
		wash: note(),
		suitability: z.enum(suitability),
		reason: note(),
		detach: z.enum(permission),
		substitute: z.enum(permission),
	})
	.superRefine((a, c) => {
		if (a.suitability === "Suitable") {
			for (const key of [
				"length",
				"width",
				"direction",
				"border",
				"wash",
			] as const)
				if (!a[key])
					c.addIssue({
						code: "custom",
						path: [key],
						message: "Complete the cloth checks before marking suitable.",
					});
		}
		if (["Too narrow", "Unsuitable"].includes(a.suitability) && !a.reason)
			c.addIssue({
				code: "custom",
				path: ["reason"],
				message: "Explain why this material cannot be used.",
			});
	});
const supply = z
	.strictObject({
		name: required(80),
		provider: z.enum(["Customer", "Tailor", ""]),
		state: z.enum(states),
	})
	.refine((s) => (s.state === "Not needed") === (s.provider === ""), {
		path: ["provider"],
		message: "Choose who provides it.",
	});
const intake = z.strictObject({
	action: z.literal("receive"),
	owner: z.uuid(),
	ownerVersion: z.int().positive(),
	kind: z.enum(kinds),
	tag: required(80),
	received: day,
	condition: required(),
});
export const propertyChange = z.discriminatedUnion("action", [
	intake,
	z.strictObject({
		action: z.literal("assess"),
		article: z.uuid(),
		assessment,
	}),
	z.strictObject({
		action: z.literal("return"),
		article: z.uuid(),
		returned: day,
		outcome: required(),
	}),
	z.strictObject({ action: z.literal("supply"), supply }),
]);
export type Supply = z.infer<typeof supply>;
export type Article = Omit<
	z.infer<typeof intake>,
	"action" | "ownerVersion"
> & {
	id: string;
	receivedVersion: number;
	assessment: z.infer<typeof assessment> | null;
	returned: string | null;
	outcome: string | null;
	photos: string[];
};
export type Owner = {
	id: string;
	name: string;
	minor: boolean;
	version: number;
};

export function tagIssue(articles: Article[], tag: string, received: string) {
	for (const a of articles) {
		if (a.tag.toLowerCase() !== tag.trim().toLowerCase()) continue;
		if (!a.returned) return "This tag is in hand. Choose a different tag.";
		if (received < a.returned)
			return "A previous receipt for this tag was returned later. Check the date.";
	}
}
