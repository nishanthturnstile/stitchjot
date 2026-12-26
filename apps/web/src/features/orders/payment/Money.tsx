import { FileText } from "lucide-react";
import { Button } from "@/ui/button";
import { formatDay, type Order } from "../model";
import { Amount } from "../quote/Breakdown";
import { rupees } from "../quote/pricing";
import {
	balanceLabel,
	magnitude,
	remaining,
	totals,
	type Payment,
	type PaymentInput,
} from "./ledger";

export type Action = { kind: PaymentInput["kind"]; source?: Payment };
export const actions = {
	receipt: "Record payment",
	refund: "Record refund",
	credit: "Give credit",
};
const labels = {
	receipt: "Received",
	refund: "Returned",
	credit: "Credit given",
};
const corrections = {
	receipt: "Receipt reduced",
	refund: "Refund reduced",
	credit: "Credit reduced",
};
export function entryText(p: Payment) {
	return (
		(p.original ? corrections : labels)[p.kind] +
		" " +
		rupees(magnitude(BigInt(p.amount))) +
		" · " +
		(p.method || "No cash") +
		" · " +
		formatDay(p.day)
	);
}
export function savedEntryText(entry: Payment, order: Order) {
	const source = order.payments.find((p) => p.id === entry.original);
	const message =
		"#" +
		entry.version +
		" · " +
		entryText(entry) +
		" · " +
		balanceLabel(totals(order.money));
	if (!source) return message;
	const left = remaining(source, order.payments);
	return (
		message +
		(left > 0n
			? " · " + rupees(left) + " remains on entry #" + source.version + "."
			: " · Entry #" +
				source.version +
				" fully corrected. If replacing it, record the right amount separately.")
	);
}
export function Breakdown({
	value,
	hideBalance = false,
}: {
	value: ReturnType<typeof totals>;
	hideBalance?: boolean;
}) {
	const balance = (
		<strong className="money-balance workshop-value">
			{balanceLabel(value)}
		</strong>
	);
	return (
		<div className="quote-totals">
			{!hideBalance && balance}
			{value.charges === null ? (
				<p>Agreed price pending</p>
			) : (
				<Amount
					label={value.incomplete ? "Agreed so far" : "Agreed price"}
					value={value.charges}
				/>
			)}
			<Amount label="Received after refunds" value={value.cash} />
			<Amount label="Price reductions" value={value.credits} />

			{value.incomplete && (
				<p className="client-hint">
					You can record an advance. Only confirmed prices count.
				</p>
			)}
		</div>
	);
}

export function Money({
	order,
	begin,
	zone,
	preview,
	disabled,
}: {
	order: Order;
	begin: (a: Action) => void;
	zone: string;
	preview: () => void;
	disabled: boolean;
}) {
	const { payments, money } = order;
	const figures = totals(money);
	return (
		<div className="order-money" aria-label="Order payments" role="region">
			<div className="money-lead">
				<div>
					<h2>Whole order · #{order.id.slice(0, 8)}</h2>
					<strong className="money-balance workshop-value">
						{balanceLabel(figures)}
					</strong>
				</div>
				<Button
					variant="outline"
					data-return="slip"
					disabled={disabled}
					onClick={preview}
				>
					<FileText aria-hidden data-icon="inline-start" /> Preview customer
					copy
				</Button>
				<Button
					data-return="payment"
					disabled={disabled}
					onClick={() => begin({ kind: "receipt" })}
				>
					Record payment
				</Button>
			</div>
			{disabled && (
				<p className="client-hint">
					Refresh the saved balance before preparing a copy or recording money.
				</p>
			)}
			{!figures.incomplete && figures.balance === 0n && (
				<p className="client-hint">
					Nothing left to collect. Check garment progress separately.
				</p>
			)}
			{order.items.some((i) => i.hold) && (
				<p className="client-hint">Recording money leaves held work on hold.</p>
			)}
			<Breakdown value={figures} hideBalance />
			<div className="client-actions">
				{figures.cash > 0n && (
					<Button
						data-return="refund"
						disabled={disabled}
						variant="outline"
						onClick={() => begin({ kind: "refund" })}
					>
						Record refund
					</Button>
				)}
				{(figures.charges ?? 0n) > figures.credits && (
					<Button
						data-return="credit"
						disabled={disabled}
						variant="outline"
						onClick={() => begin({ kind: "credit" })}
					>
						Give credit
					</Button>
				)}
			</div>
			{(figures.cash > 0n || (figures.charges ?? 0n) > figures.credits) && (
				<p className="client-hint">
					{figures.cash > 0n && "Record a refund only after returning money. "}
					{(figures.charges ?? 0n) > figures.credits &&
						"Give credit to charge less without returning money."}
				</p>
			)}
			{payments.length ? (
				<details className="money-history">
					<summary>Payment history ({payments.length}) · Fix a mistake</summary>
					<p className="client-hint">
						Newest records first. Use the entry number to tell similar payments
						apart. Corrections only fix your records.
					</p>
					<ol>
						{payments.map((p) => {
							const source = payments.find((a) => a.id === p.original);
							const left = remaining(p, payments);
							return (
								<li key={p.id} id={"entry-" + p.version} tabIndex={-1}>
									<strong>
										#{p.version} · {entryText(p)}
									</strong>
									{source && (
										<p>
											<Button
												variant="link"
												onClick={() =>
													document
														.getElementById("entry-" + source.version)
														?.focus()
												}
											>
												Correction to #{source.version}
											</Button>{" "}
											· {entryText(source)}
										</p>
									)}
									{p.note && <p>{p.note}</p>}
									<p className="client-hint">
										Recorded{" "}
										{new Date(p.at).toLocaleString("en-IN", {
											dateStyle: "medium",
											timeStyle: "short",
											timeZone: zone,
										})}
									</p>
									{!source &&
										(left ? (
											<div className="client-actions">
												<Button
													variant="outline"
													disabled={disabled}
													data-return={"correct-" + p.version}
													aria-label={
														"Correct entry " + p.version + " · " + entryText(p)
													}
													onClick={() => begin({ kind: p.kind, source: p })}
												>
													Correct
												</Button>
												<span>{rupees(left)} left to correct</span>
											</div>
										) : (
											<p>Fully corrected</p>
										))}
								</li>
							);
						})}
					</ol>
				</details>
			) : (
				<p className="client-hint">
					No payments recorded. Check earlier records before collecting.
				</p>
			)}
		</div>
	);
}
