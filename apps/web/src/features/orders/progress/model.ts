import { z } from "zod";
import { paise } from "../quote/pricing";
import { totals } from "../payment/ledger";
import type { Brief, Order } from "../model";

export const steps = [
	"stitch",
	"trial",
	"ready",
	"restitch",
	"retry-trial",
] as const;
export const closedStages = ["Delivered", "Cancelled"] as const;
export const savedStages = [
	"Stitching",
	"Trial",
	"Ready",
	...closedStages,
] as const;
export type SavedStage = (typeof savedStages)[number];
export const finishing = [
	"Seams",
	"Lining",
	"Closures",
	"Hems",
	"Final measurements",
	"Pressing",
] as const;
export const dispositions = [
	"No deposit",
	"Keep on this order",
	"Refund separately",
	"Credit separately",
] as const;
export const lifecycleReason = z
	.string()
	.trim()
	.min(1)
	.max(500)
	.refine((s) => !s.includes("\0"));
const checks = z
	.array(z.enum(["Checked", "Not applicable"]))
	.length(finishing.length);
export const progressInput = z.discriminatedUnion("step", [
	z.strictObject({ step: z.enum(["stitch", "trial"]) }),
	z.strictObject({ step: z.literal("ready"), checks }),
	z.strictObject({
		step: z.enum(["restitch", "retry-trial"]),
		reason: lifecycleReason,
	}),
]);
export const cancellationInput = z.strictObject({
	reason: lifecycleReason,
	fee: z
		.string()
		.max(20)
		.refine((s) => paise(s) !== null),
	disposition: z.enum(dispositions),
});
export type Step = (typeof steps)[number];
export type ProgressInput = z.infer<typeof progressInput>;
export type Cancellation = z.infer<typeof cancellationInput>;

export function pieceStage(piece: Pick<Brief, "progress" | "currentCut">) {
	return piece.progress ?? (piece.currentCut ? "Cut" : "Booked");
}
export function closed(piece: Pick<Brief, "progress" | "erased">) {
	return !!piece.erased || piece.progress === "Delivered" || piece.progress === "Cancelled";
}
export function orderStage(booked: boolean, pieces: Brief[]) {
	if (!booked) return "Draft";
	if (pieces.length && pieces.every((i) => i.progress === "Cancelled"))
		return "Cancelled";
	const stages = pieces
		.filter((i) => i.progress !== "Cancelled")
		.map(pieceStage);
	if (stages.length && stages.every((s) => s === "Delivered"))
		return "Delivered";
	if (stages.includes("Delivered")) return "Partly delivered";
	if (stages.length && stages.every((s) => s === "Ready")) return "Ready";
	if (stages.includes("Ready")) return "Partly ready";
	return stages.every((s) => s === "Booked") ? "Booked" : "In progress";
}
export function nextSteps(item: Brief, noCut: boolean): Step[] {
	if (item.erased || item.hold || item.quantity !== 1) return [];
	switch (pieceStage(item)) {
		case "Booked":
			return noCut ? ["stitch"] : [];
		case "Cut":
			return ["stitch"];
		case "Stitching":
			return ["trial", "ready"];
		case "Trial":
			return ["stitch", "trial"];
		case "Ready":
			return ["restitch", "retry-trial"];
		default:
			return [];
	}
}
export function canDeliver(item: Brief) {
	return !item.erased && item.progress === "Ready" && !item.hold && item.quantity === 1;
}
export function bookingAfterWork(
	order: Pick<Order, "firstWorkDay">,
	booking: string,
) {
	return !!order.firstWorkDay && booking > order.firstWorkDay;
}
export function canRecordProgress(order: Order) {
	return (
		order.booked &&
		!order.archived &&
		order.today >= order.booking &&
		!bookingAfterWork(order, order.booking)
	);
}
export const stepLabel: Record<Step, string> = {
	stitch: "Start stitching",
	trial: "Record trial",
	ready: "Check finishing",
	restitch: "Return to stitching",
	"retry-trial": "Return to trial",
};
export const stageFor: Record<Step, SavedStage> = {
	stitch: "Stitching",
	trial: "Trial",
	ready: "Ready",
	restitch: "Stitching",
	"retry-trial": "Trial",
};
export function cancellationMoney(order: Order, item: Brief, fee: bigint) {
	const current = totals(order.money);
	const active = order.items.filter(
		(i) => !closed(i) || i.progress === "Delivered",
	);
	const incomplete = active.some(
		(i) => i.item !== item.item && (i.agreed === null || i.estimated),
	);
	const charges = (current.charges ?? 0n) - BigInt(item.agreed ?? "0") + fee;
	return {
		...current,
		charges,
		balance: charges - current.cash - current.credits,
		incomplete,
	};
}
