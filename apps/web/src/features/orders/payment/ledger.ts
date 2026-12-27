import { z } from "zod";
import { maxPaise, paise, rupees } from "../quote/pricing";

export const paymentInput = z
	.strictObject({
		kind: z.enum(["receipt", "refund", "credit"]),
		original: z.uuid().nullable(),
		amount: z
			.string()
			.max(20)
			.refine(
				(v) => (paise(v) ?? 0n) > 0n,
				"Enter a positive amount with up to two decimal places.",
			),
		method: z.enum(["", "Cash", "UPI", "Other"]),
		day: z.iso
			.date("Enter a valid shop date.")
			.refine((v) => !v.startsWith("0000"), "Enter a valid shop date."),
		note: z
			.string()
			.trim()
			.max(500)
			.refine((v) => !v.includes("\0")),
	})
	.superRefine((v, c) => {
		if ((v.kind === "credit") !== !v.method)
			c.addIssue({
				code: "custom",
				path: ["method"],
				message: "Choose how money changed hands.",
			});
		if ((v.original || v.kind !== "receipt") && !v.note)
			c.addIssue({
				code: "custom",
				path: ["note"],
				message: "Explain why you’re making this entry.",
			});
	});
export type PaymentInput = z.infer<typeof paymentInput>;
// Persisted amounts are signed paise. Form amounts are unsigned rupees.
export type Payment = Omit<PaymentInput, "amount"> & {
	amount: string;
	id: string;
	version: number;
	at: string;
};
export type Money = {
	charges: string | null;
	incomplete: boolean;
	received: string;
	returned: string;
	credits: string;
};
export function magnitude(n: bigint) {
	return n < 0n ? -n : n;
}
function checked(n: bigint) {
	if (magnitude(n) > maxPaise)
		throw RangeError("Amount exceeds the supported limit.");
	return n;
}
// The database independently sums corrected receipts, refunds and credits.
// Check each subtotal before any subtraction can obscure an overflow.
export function totals(m: Money) {
	const charges = m.charges === null ? null : checked(BigInt(m.charges));
	const received = checked(BigInt(m.received)),
		returned = checked(BigInt(m.returned)),
		credits = checked(BigInt(m.credits));
	const cash = checked(received - returned);
	const settled = checked(cash + credits);
	return {
		charges,
		cash,
		credits,
		balance: charges === null ? null : checked(charges - settled),
		incomplete: m.incomplete,
	};
}
export function balanceLabel({
	balance,
	incomplete,
}: ReturnType<typeof totals>) {
	if (balance === null) return "Total not agreed yet";
	const value = rupees(magnitude(balance));
	if (incomplete && balance === 0n)
		return "Agreed work covered · More prices pending";
	if (incomplete)
		return balance < 0n
			? value + " ahead of agreed work"
			: value + " due on agreed work only";
	return balance < 0n ? value + " owed back to customer" : value + " due";
}
export function remaining(p: Payment, entries: Payment[]) {
	if (p.original) return 0n;
	return entries.reduce(
		(left, e) =>
			e.original === p.id ? left - magnitude(BigInt(e.amount)) : left,
		magnitude(BigInt(p.amount)),
	);
}
export function project(
	m: Money,
	entries: Payment[],
	v: PaymentInput,
	today: string,
) {
	const n = paise(v.amount);
	if (!n || n <= 0n) return { error: "Check the amount." } as const;
	if (v.day > today)
		return { error: "Choose today or an earlier shop date." } as const;
	if (v.original) {
		const p = entries.find((e) => e.id === v.original);
		if (
			!p ||
			p.original ||
			v.kind !== p.kind ||
			v.method !== p.method ||
			v.day !== p.day
		)
			return { error: "Check the original entry on this order." } as const;
		if (n > remaining(p, entries))
			return {
				error:
					"You can correct only " +
					rupees(remaining(p, entries)) +
					" of this entry.",
			} as const;
	}
	const change = v.original ? -n : n;
	const amount = v.kind === "refund" ? -change : change;
	const field =
		v.kind === "receipt"
			? "received"
			: v.kind === "refund"
				? "returned"
				: "credits";
	const updated = { ...m, [field]: String(BigInt(m[field]) + change) };
	try {
		const result = totals(updated);
		if (result.cash < 0n)
			return {
				error:
					"This would return more than you received. Check missing payments or mistaken refunds first.",
			} as const;
		if (
			v.kind === "credit" &&
			!v.original &&
			result.credits > (result.charges ?? 0n)
		)
			return {
				error: "Credit can’t exceed the agreed price less earlier credits.",
			} as const;
		return { amount, result };
	} catch (e) {
		if (e instanceof RangeError) return { error: e.message } as const;
		throw e;
	}
}
