import { z } from "zod";
import { command } from "../../settings/units/model";
const name = (max: number) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.refine(
			(value) => !/[\p{Cc}\p{Cf}]/u.test(value.replace(/[\u200C\u200D]/g, "")),
		);
export const details = z.strictObject({ studio: name(80), tailor: name(60) });
export const profile = command
	.omit({ unit: true })
	.extend({ ...details.shape, action: z.literal("profile") });
export const complete = command.extend({ action: z.literal("complete") });
export const setup = z.discriminatedUnion("action", [profile, complete]);
export type Setup = z.infer<typeof setup>;
