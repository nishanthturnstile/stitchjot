import { z } from "zod";
import type { Money } from "../orders/payment/ledger";

const day = z.iso.date().refine((value) => !value.startsWith("0000"));
export const reportingMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine((value) => !value.startsWith("0000"));
export const planningRequest = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("overview"), month: reportingMonth.optional() }),
	z.strictObject({
		op: z.literal("forecast"),
		order: z.uuid().nullable(),
		version: z.int().nonnegative(),
		pieces: z.array(z.strictObject({
			item: z.uuid().nullable(),
			delivery: day.or(z.literal("")),
			quantity: z.int().min(1).max(2147483647),
		})).min(1),
	}),
]);
export type PlanningRequest = z.infer<typeof planningRequest>;
export type ForecastRequest = Extract<PlanningRequest, { op: "forecast" }>;

export type Planning = {
	today: string;
	weeklyCapacity: number | null;
	deliveryBufferDays: number;
};

export function shiftDay(day: string, offset: number) {
	const date = new Date(day + "T00:00:00Z");
	date.setUTCDate(date.getUTCDate() + offset);
	return date.toISOString().split("T")[0]!;
}

export function weekOf(day: string) {
	return shiftDay(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
}

export type Week = { week: string; current: number; projected: number };
type SavedPiece = { item: string; delivery: string; quantity: number; sewing: boolean };

export function projectWeeks(
	saved: SavedPiece[],
	proposed: ForecastRequest["pieces"],
) {
	const before = new Map(saved.map((piece) => [piece.item, piece]));
	const differences = new Map<string, number>();
	function add(day: string, quantity: number) {
		if (!day) return;
		const week = weekOf(day);
		differences.set(week, (differences.get(week) ?? 0) + quantity);
	}
	for (const piece of proposed) {
		const original = piece.item ? before.get(piece.item) : undefined;
		if (original?.sewing) add(original.delivery, -original.quantity);
		add(piece.delivery, original && !original.sewing ? 0 : piece.quantity);
	}
	return differences;
}

export type Work = {
	order: string;
	item: string;
	wearer: string;
	work: string;
	quantity: number;
	delivery: string;
	trial: string | null;
	stage: string;
	hold: string | null;
	issues: string[];
};
export type Overview = Planning & {
	month: string;
	previousMonth: string | null;
	nextMonth: string | null;
	weekly: Week;
	work: Work[];
	collections: { order: string; contact: string; money: Money }[];
	property: { order: string; item: string; id: string; tag: string; kind: string; owner: string; work: string; wearer: string; received: string }[];
	monthly: { orders: number; value: string; net: string };
};
