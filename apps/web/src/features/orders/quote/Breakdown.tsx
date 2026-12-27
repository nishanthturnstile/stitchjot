import { Layers, Pencil, LockKeyhole, Plus, Tag } from "lucide-react";
import { Button } from "@/ui/button";
import { caption, title, type Order, type Item } from "../model";
import {
	calculate,
	estimateFor,
	paise,
	pricingLabel,
	rupees,
	type Quote,
	type Line,
	type Snapshot,
} from "./pricing";

export function identity(i: Item, withinSet = false) {
	return (
		"Item " +
		i.position +
		" · " +
		(withinSet ? title(i) : caption(i)) +
		" for " +
		(i.name || "wearer not chosen")
	);
}
export function Amount({
	label,
	value,
	strong = false,
}: {
	label: string;
	value: bigint | string | null;
	strong?: boolean;
}) {
	return (
		<div className="quote-amount" data-total={strong}>
			<span>{label}</span>
			<span
				className="workshop-value"
				data-long={value !== null && String(value).length >= 15}
			>
				{value === null ? "Incomplete" : rupees(value)}
			</span>
		</div>
	);
}
export function Totals({
	quote,
	confirmed = false,
	review = false,
	compact = false,
}: {
	quote: Quote;
	confirmed?: boolean;
	review?: boolean;
	compact?: boolean;
}) {
	const r = calculate(quote, true);
	return (
		<div className="quote-totals">
			{(quote.discount || quote.final) && (
				<Amount label="Before changes" value={r.subtotal} />
			)}
			{quote.discount && (
				<>
					<Amount label="Less discount" value={r.discount} />
					{quote.final && (
						<Amount
							label="After discount"
							value={
								r.discounted !== null && r.discounted >= 0n
									? r.discounted
									: null
							}
						/>
					)}
				</>
			)}
			{quote.final && (
				<p className="client-hint">
					Negotiated price ·{" "}
					{quote.reason || "Give a reason before confirming."}
				</p>
			)}
			{!compact && (
				<Amount
					label={
						confirmed
							? "Agreed price"
							: review
								? "Price to confirm"
								: "Estimate"
					}
					strong
					value={review || confirmed || r.complete ? r.total : null}
				/>
			)}
		</div>
	);
}

export function ChargeRow({
	line,
	result,
	index,
	edit,
	problem,
}: {
	line: Line;
	result: ReturnType<typeof calculate>["lines"][number];
	index: number;
	edit?: (n: number) => void;
	problem?: boolean;
}) {
	const heading = [line.category, line.description].filter(Boolean).join(" · ");
	const customer = line.supplier === "Customer";
	return (
		<div className="charge-row">
			<div>
				<Amount label={heading} value={result.amount} />
				<p className="client-hint">
					{line.supplier && line.supplier + " supplies · "}
					{line.quantity || "?"} {line.unit}
					{customer
						? " · No charge"
						: result.rate !== null
							? " × " + rupees(result.rate)
							: line.override
								? ""
								: " · Rate pending"}
					{line.override &&
						(result.calculated !== null
							? " · Calculated " + rupees(result.calculated)
							: "") + " · Fixed amount"}
				</p>
				{problem && (
					<strong className="text-destructive">Check this charge</strong>
				)}
			</div>
			{edit && (
				<Button
					variant="link"
					aria-label={"Edit charge " + (index + 1) + " · " + heading}
					onClick={() => edit(index)}
				>
					<Pencil data-icon="inline-start" aria-hidden />
					Edit
				</Button>
			)}
		</div>
	);
}

export function Breakdown({
	quote,
	confirmed = false,
	edit,
}: {
	quote: Quote;
	confirmed?: boolean;
	edit?: (n: number) => void;
}) {
	const r = calculate(quote, true);
	return (
		<div className="quote-stack">
			<div>
				{quote.lines.map((l, i) => (
					<ChargeRow
						key={i}
						line={l}
						index={i}
						result={r.lines[i]!}
						{...(edit ? { edit } : {})}
					/>
				))}
			</div>
			<Totals quote={quote} confirmed={confirmed} review={!!edit} />
		</div>
	);
}
export function History({
	order,
	price,
	zone,
}: {
	order: Order;
	price: Snapshot;
	zone: string;
}) {
	const { allocations, quote } = price;
	const split = allocations.some((a) => a.parent);
	const source = order.prices.find((p) => p.id === quote.extraFor);
	return (
		<details className="quote-history">
			<summary>
				{price.state === "confirmed"
					? quote.extraFor
						? "Additional work"
						: "Agreement"
					: "Estimate"}{" "}
				·{" "}
				{price.setNo
					? "Set " + price.setNo
					: "Item " +
						order.items.find((i) => i.item === allocations[0]?.item)?.position}
				{price.added && " · Added after booking"} ·{" "}
				{price.total === null ? "Incomplete" : rupees(price.total)}
			</summary>
			<p className="client-hint">
				{new Date(price.at).toLocaleString("en-IN", {
					timeZone: zone,
					dateStyle: "medium",
					timeStyle: "short",
				})}{" "}
				· Record {price.version}
				{quote.extraFor && " · Added to agreement " + source?.version}
			</p>
			<Breakdown quote={quote} confirmed={price.state === "confirmed"} />
			{(split || price.setNo) && (
				<strong>
					{split ? "How the pieces were split" : "Included in the set price"}
				</strong>
			)}
			{(split || price.setNo) &&
				allocations.map((a) => {
					const i = order.items.find((i) => i.item === a.item)!;
					return (
						<Amount
							key={a.id}
							label={
								(split
									? "Record " +
										a.version +
										" · " +
										(a.active ? "Current" : "Replaced") +
										" · "
									: "") +
								"Item " +
								i.position +
								" · " +
								title(i) +
								" × " +
								a.quantity +
								" for " +
								i.name
							}
							value={a.amount}
						/>
					);
				})}
		</details>
	);
}
export type Scope = "single" | "set" | "extra";
export function targets(order: Order, selected: number, scope: Scope) {
	const i = order.items[selected]!;
	return scope === "set"
		? order.items.filter((v) => v.setNo === i.setNo && v.progress !== "Cancelled")
		: [i];
}
export function related(order: Order, i: Item) {
	return order.prices.filter((q) =>
		q.allocations.some((a) => a.active && a.item === i.item),
	);
}
export function PricePanel({
	order,
	selected,
	zone,
	begin,
}: {
	order: Order;
	selected: number;
	zone: string;
	begin: (scope: Scope) => void;
}) {
	const i = order.items[selected]!;
	const history = related(order, i);
	const pending = estimateFor(order, i.item);
	const shared = history.find((p) => p.setNo !== null);
	const set = targets(order, selected, "set");
	const named = (v: Item) =>
		v.job && v.wearer && (!v.job.startsWith("Other ") || v.custom);
	const available =
		i.setNo &&
		i.progress !== "Cancelled" &&
		set.length > 1 &&
		set.every(
			(v) =>
				named(v) &&
				!v.estimated &&
				v.agreed === null,
		);
	return (
		<div className="quote-panel" data-cut-destination="price" tabIndex={-1}>
			<div className="quote-summary">
				<strong className="workshop-value">
					{i.agreed !== null ? (
						<LockKeyhole aria-hidden />
					) : (
						<Tag aria-hidden />
					)}
					{i.progress === "Cancelled"
						? "Cancellation fee " + rupees(i.retainedFee ?? "0")
						: pricingLabel([i])}
				</strong>
				{!order.archived &&
					i.progress !== "Cancelled" &&
					(named(i) ? (
						<div className="client-actions">
							{pending ? (
								<Button
									variant={!order.booked || i.hold ? "outline" : "default"}
									data-return={pending.setNo ? "set" : "price"}
									onClick={() =>
										begin(
											pending.setNo
												? "set"
												: pending.quote.extraFor
													? "extra"
													: "single",
										)
									}
								>
									Edit estimate
								</Button>
							) : i.agreed !== null ? (
								<Button
									data-return="price"
									variant="outline"
									onClick={() => begin("extra")}
								>
									<Plus data-icon="inline-start" aria-hidden />
									Quote additional work
								</Button>
							) : (
								<>
									<Button
										variant={
											available || !order.booked || i.hold
												? "outline"
												: "default"
										}
										data-return="price"
										onClick={() => begin("single")}
									>
										Quote item
									</Button>
									{!!available && (
										<Button
											variant={order.booked && !i.hold ? "default" : "outline"}
											data-return="set"
											onClick={() => begin("set")}
										>
											<Layers data-icon="inline-start" aria-hidden />
											Quote Set {i.setNo}
										</Button>
									)}
								</>
							)}
						</div>
					) : (
						<p className="client-hint">
							Choose the wearer and work to start a quote.
						</p>
					))}
			</div>
			{!!available && (
				<p className="client-hint">
					Quote just {title(i)} or one price for all {set.length} pieces in Set{" "}
					{i.setNo}.
				</p>
			)}
			{i.setNo && !available && set.length > 1 && (
				<p className="client-hint">
					Set {i.setNo} · {pricingLabel(set)}.{" "}
					{shared
						? "This item’s share is included in the set price."
						: set.some((t) => t.estimated || t.agreed !== null)
							? "Each piece is priced separately."
							: "Choose the wearer and work for every piece to quote the set."}
				</p>
			)}
			{!order.booked && (
				<p className="client-hint">
					Save an estimate now. Book the order before confirming the price.
				</p>
			)}
			{pending && i.progress !== "Cancelled" && order.booked && (
				<p className="client-hint">
					Continue the estimate to review and confirm the price.
				</p>
			)}
			{history.map((p) => (
				<History key={p.id} order={order} price={p} zone={zone} />
			))}
			{i.agreed !== null && i.progress !== "Cancelled" && (
				<p className="client-hint">
					This price stays on record as agreed. Quote only new work. A reduction
					needs a separate credit.
				</p>
			)}
		</div>
	);
}
export function splitMessage(i: Item) {
	return i.estimated
		? "Confirm or discard the estimate before splitting."
		: i.agreed !== null
			? "The agreed " +
				rupees(i.agreed) +
				" stays the same. Shares are divided by piece count."
			: "";
}
export function initialQuote(
	order: Order,
	selected: number,
	scope: Scope,
): Quote {
	const i = order.items[selected]!;
	const prices = related(order, i);
	const existing = estimateFor(order, i.item);
	if (existing) return existing.quote;
	const extra = scope === "extra",
		set = scope === "set";
	return {
		lines: [
			{
				category:
					extra || ["Alteration", "Other service"].includes(i.job)
						? "Customisation and alteration"
						: "Stitching",
				description: extra ? "" : set ? "Set " + i.setNo : title(i),
				rate: "",
				quantity: set || extra ? "1" : String(i.quantity),
				unit: set ? "set" : extra ? "job" : "piece",
				override: "",
				supplier: "",
			},
		],
		discount: "",
		final: "",
		reason: "",
		replaces: null,
		extraFor: extra ? prices.find((p) => !p.quote.extraFor)!.id : null,
		shares: targets(order, selected, scope).map((t) => ({
			item: t.item,
			amount: "",
		})),
	};
}
export function Shares({ order, quote }: { order: Order; quote: Quote }) {
	return quote.shares.map((s) => (
		<Amount
			key={s.item}
			label={identity(order.items.find((i) => i.item === s.item)!, true)}
			value={paise(s.amount)}
		/>
	));
}
