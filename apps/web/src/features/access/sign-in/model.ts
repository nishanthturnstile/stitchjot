import { z } from "zod";
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const newPassword = z.string().min(12).max(128);
export const credentials = z.strictObject({
	email,
	password: z.string().min(1).max(128),
	rememberMe: z.boolean().optional(),
});
// Better Auth's React client requires a name. The real, private name is supplied during setup.
export const registration = credentials.extend({
	password: newPassword,
	name: z.literal("Owner").optional(),
});
