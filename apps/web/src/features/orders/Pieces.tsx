import { pieceStage } from "./progress/model";
import { pricingLabel } from "./quote/pricing";
import type { Item } from "./model";
import { ChevronRight, Layers, PauseCircle, Pencil, Check } from "lucide-react";
import { Notes, hasNotes } from "./Notes";
import { Button } from "@/ui/button";
import { count, formatDay, title, type Piece } from "./model";

// Group the display only. The index always addresses the original form row.
function pieceGroups(items: Piece[]) {
	const groups = new Map<number, number[]>();
	items.forEach((item, n) => {
		const key = item.setNo ?? -(n + 1);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)!.push(n);
	});
	return [...groups.values()];
}
export function Pieces({
	items,
	selected,
	choose,
	booked,
	name,
	hold,
	prices,
	review = false,
	errors,
}: {
	items: Piece[];
	selected?: number;
	choose: (n: number) => void;
	booked: boolean;
	name: (i: Piece, n: number) => string;
	hold: (n: number) => string | null | undefined;
	prices?: Item[];
	review?: boolean;
	errors?: Record<string, string>;
}) {
	if (items.length < 2) return null;
	const held = count(items.filter((_, n) => hold(n)));
	const valid = items.every((i) => i.quantity > 0 && i.quantity <= 2147483647);
	return (
		<div className="pieces">
			<h2>
				{valid ? count(items) + " pieces" : items.length + " items"}
				{held > 0 ? " · " + held + " on hold" : ""}
			</h2>
			<ol aria-label="Order items">
				{pieceGroups(items).flatMap((group) =>
					group.map((n, k) => {
						const i = items[n]!;
						const active = n === selected;
						const flag = hold(n);
						const check = Object.keys(errors ?? {}).some((key) =>
							key.startsWith(n + "."),
						);
						const committed = booked && !!i.item;
						const Icon = review ? Pencil : active ? Check : ChevronRight;
						return (
							<li
								key={i.item ?? n}
								data-set={i.setNo ?? undefined}
								className={review ? "job-review" : undefined}
							>
								{k === 0 && i.setNo && (
									<div className="set-label">
										<Layers aria-hidden />
										Set {i.setNo} ·{" "}
										{group.length === 1
											? "Needs another piece"
											: group.length + " pieces"}
										{prices && group.length > 1 && (
											<span className="workshop-value">
												{pricingLabel(group.map((index) => prices[index]!))}
											</span>
										)}
									</div>
								)}
								<Button
									type="button"
									data-piece={n}
									variant="ghost"
									aria-pressed={review ? undefined : active}
									aria-description={
										review
											? "Edit this item"
											: active
												? errors
													? "Current item. Return to editing."
													: "Selected item. Jump to its details."
												: undefined
									}
									onClick={() => choose(n)}
								>
									<span className="piece-id">
										<span className="sr-only">
											{review ? "Edit item " : "Item "}
										</span>
										{n + 1}
									</span>
									<span className="piece-work">
										{title(i)}
										{i.quantity > 1 && " × " + i.quantity}
										<span className="sr-only"> for </span>
										<span className="piece-name">
											{name(i, n) || "Choose wearer"}
										</span>
										{booked && prices?.[n] && (
											<span className="piece-set">
												{pieceStage(prices[n]!)}
											</span>
										)}
										{i.setNo && (
											<span className="piece-set">Set {i.setNo}</span>
										)}
										{prices && (
											<small
												className="piece-price workshop-value"
												data-long={
													(prices[n]!.agreed?.length ?? 0) >= 15 ||
													(prices[n]!.estimated?.amount?.length ?? 0) >= 15
												}
											>
												{pricingLabel([prices[n]!])}
											</small>
										)}
										{i.design && (
											<small className={review ? undefined : "truncate"}>
												Design · {i.design}
											</small>
										)}
										{prices?.[n]?.articles.some(
											(a) => a.owner && !a.returned,
										) && (
											<small className="piece-attention">
												{
													prices[n]!.articles.filter(
														(a) => a.owner && !a.returned,
													).length
												}{" "}
												awaiting return
											</small>
										)}
										{check && (
											<span className="piece-attention">Check details</span>
										)}
										{booked && !i.item && <small>New item</small>}
										{flag && (
											<span className="piece-attention">
												<PauseCircle aria-hidden /> On hold
												{review ? " · " + flag : ""}
											</span>
										)}
									</span>
									<span className="piece-date">
										<small>
											{committed
												? "Promised"
												: review
													? "To promise"
													: "Proposed"}
										</small>
										<strong>{formatDay(i.delivery)}</strong>
										{i.trial && <small>Trial · {formatDay(i.trial)}</small>}
									</span>
									<Icon aria-hidden data-icon="inline-end" />
								</Button>
								{review && hasNotes(i, true) && (
									<details className="piece-notes">
										<summary>Instructions and notes for item {n + 1}</summary>
										<Notes data={i} skipDesign />
									</details>
								)}
							</li>
						);
					}),
				)}
			</ol>
		</div>
	);
}
