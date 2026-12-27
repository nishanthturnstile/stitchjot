import { z } from "zod";

export const exportRequest = z.strictObject({
	id: z.uuid(),
	version: z.int().positive(),
	photos: z.boolean(),
});
export type ExportRequest = z.infer<typeof exportRequest>;

export const erasureRequest = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("erase"), id: z.uuid(), command: z.uuid(), version: z.int().positive(), confirmed: z.literal(true) }),
	z.strictObject({ op: z.literal("check"), command: z.uuid() }),
	z.strictObject({ op: z.literal("stop"), command: z.uuid() }),
]);
export type ErasureRequest = z.infer<typeof erasureRequest>;
export type ErasureResult = { status: "done" | "pending" | "conflict" | "blocked" | "missing" | "stopped" | "denied" | "unavailable" };
export const pendingErasure = "pending-erasure";
