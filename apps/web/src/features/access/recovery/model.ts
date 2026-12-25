import { z } from "zod";
import { email, newPassword } from "../sign-in/model";
export const code = z
	.string()
	.max(64)
	.trim()
	.transform((v) => v.replace(/[- ]/g, "").toLowerCase())
	.pipe(z.string().regex(/^[0-9a-f]{32}$/));
export const resetInput = z
	.strictObject({
		email,
		code,
		password: newPassword,
		confirmation: newPassword,
	})
	.refine((v) => v.password === v.confirmation, {
		path: ["confirmation"],
		message: "Passwords must match.",
	});
export const action = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("generate") }),
	z.strictObject({ kind: z.literal("replace") }),
	z.strictObject({ kind: z.literal("others") }),
	z.strictObject({
		kind: z.literal("remove"),
		target: z.string().min(1).max(128),
	}),
]);
export const securityInput = z.strictObject({
	id: z.uuid(),
	version: z.int().nonnegative(),
	password: newPassword,
	action,
});
export type SecurityInput = z.infer<typeof securityInput>;
export type ResetInput = z.infer<typeof resetInput>;

export const sheetCheck = z.strictObject({
	generation: z.uuid(),
	recovered: z.boolean(),
});
export type Sheet = { codes: string[]; generation: string };
