import { z } from "zod";
export const unit = z.enum(["in", "cm"]);
export const weeklyCapacity = z.int().min(1).max(100000);
export const deliveryBufferDays = z.int().min(0).max(36500);
export const command = z.strictObject({
	id: z.uuid(),
	version: z.int().nonnegative().max(2147483646),
	unit,
	freeFixDays: z.int().min(0).max(36500).nullable().optional(),
	weeklyCapacity: weeklyCapacity.nullable().optional(),
	deliveryBufferDays: deliveryBufferDays.optional(),
});
export type Command = z.infer<typeof command>;
export type Saved = {
	workspace: string;
	studio: string | null;
	tailor: string | null;
	onboarded: boolean;
	zone: string;
	version: number;
	unit: Command["unit"] | null;
	saved: string | null;
	freeFixDays?: number | null;
	weeklyCapacity: number | null;
	deliveryBufferDays: number;
};
export const labels = { in: "Inches", cm: "Centimetres" };
