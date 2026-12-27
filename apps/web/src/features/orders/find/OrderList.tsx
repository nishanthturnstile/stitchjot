import { closed, orderStage, pieceStage } from "../progress/model";
import { balanceLabel, totals } from "../payment/ledger";
import { rupees, pricingLabel } from "../quote/pricing";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { Toggle } from "@base-ui/react/toggle";
import {
	ChevronRight,
	ClipboardList,
	Plus,
	Search,
	SearchX,
	X,
	FilePenLine,
	CircleCheck,
	PauseCircle,
} from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import { Alert, AlertTitle } from "@/ui/alert";
import { Input } from "@/ui/input";
import { lost } from "../../access/session/Workspace";
import { useWorkspace } from "../../access/session/useWorkspace";
import { Monogram } from "../../clients/Monogram";
import { failureReference, type Person } from "../../clients/model";
import { orderAction, orderDeadline } from "../api";
import {
	filters,
	formatDay,
	measurementStatus,
	missing,
	caption,
	count,
	type Row,
} from "../model";

export function Status({
	row,
}: {
	row: {
		booked: boolean;
		items?: Row["items"];
		stage?: string | undefined;
		currentCut?: string | null;
		progress?: Row["items"][number]["progress"];
	};
}) {
	const Icon = row.booked ? CircleCheck : FilePenLine;
	return (
		<span className="job-status" data-booked={row.booked}>
			<Icon aria-hidden />
			{!row.booked
				? "Draft"
				: row.items
					? orderStage(true, row.items)
					: row.progress || row.currentCut
						? pieceStage({
								progress: row.progress ?? null,
								currentCut: row.currentCut ?? null,
							})
						: (row.stage ?? "Booked")}
		</span>
	);
}
export function LoadingOrders({ single = false }: { single?: boolean }) {
	return (
		<div className="job-loading" role="status">
			<span className="sr-only">
				{single ? "Opening items and dates…" : "Loading orders…"}
			</span>
			{Array.from({ length: single ? 1 : 3 }, (_, index) => (
				<div aria-hidden key={index}>
					<span />
					<span />
				</div>
			))}
		</div>
	);
}
function Entry({
	row: order,
	wearer,
	term,
	onPick,
}: {
	row: Row;
	onPick: ((item?: string) => void) | undefined;
	term: string;
	wearer: string | undefined;
}) {
	const summary = totals(order.money);
	const money = order.booked && (
		<span className="ledger-price workshop-value">
			{wearer && (
				<span className="block">
					Order charges{" "}
					{summary.charges === null ? "pending" : rupees(summary.charges)}
					{summary.incomplete && summary.charges !== null ? " so far" : ""}
				</span>
			)}
			<strong className="ledger-balance">
				Whole order · {balanceLabel(summary)}
			</strong>
			<span className="block client-hint">
				Received after refunds {rupees(summary.cash)} · Reductions{" "}
				{rupees(summary.credits)}
			</span>
		</span>
	);
	if (!order.items.length)
		return (
			<li>
				<Link
					to="/orders"
					search={{ id: order.id, wearer }}
					preload={false}
					data-order={order.id}
				>
					<strong>Contact only · {order.family}</strong>
					<span>
						Booked {formatDay(order.booking)} · #{order.id.slice(0, 8)}
					</span>
					{money}
					<span>View order</span>
				</Link>
			</li>
		);
	const multi = order.items.length > 1;
	const row = { ...order, ...order.items[0]! };
	const held = order.items.filter((i) => i.hold);
	const matches = term
		? order.items.filter((i) =>
				[i.job, i.custom, i.name].some((value) =>
					value.toLowerCase().includes(term.toLowerCase()),
				),
			)
		: [];
	const target = matches[0] ?? held[0];
	const activeMatches = matches.filter((i) => !closed(i));
	const candidates = activeMatches.length ? activeMatches : order.items;
	const next = candidates
		.filter((i) => !closed(i) && i.delivery)
		.sort((a, b) => a.delivery.localeCompare(b.delivery))[0];
	const preview = matches.length
		? matches.slice(0, 2)
		: order.items.slice(0, 2);
	const who = wearer ? row.name : row.family;
	const absent = multi ? [] : missing(row);
	const measurements =
		row.booked && !multi ? measurementStatus(row) : undefined;
	return (
		<li>
			<Link
				to="/orders"
				search={{ id: row.id, wearer }}
				preload={false}
				data-order={row.id}
				onClick={(e) => {
					if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey)
						onPick?.(target?.item);
				}}
			>
				<span className="job-person">
					{(multi ? who : row.name) ? (
						<Monogram name={multi ? who : row.name} />
					) : (
						<span className="client-mark">
							<FilePenLine aria-hidden />
						</span>
					)}
					<span>
						<strong>
							{wearer && !multi && "Item " + row.position + " · "}
							{multi
								? (who ? who + " · " : "") + count(order.items) + " pieces"
								: caption(row) + (row.name ? " for " + row.name : "")}
						</strong>
						<span className="client-hint">
							{(!multi || wearer || !row.family) && (
								<span className="block">
									{row.family ? "Contact: " + row.family : "No contact yet"}
								</span>
							)}
							{multi &&
								preview.map((i) => (
									<span key={i.item} className="block">
										{i.position}. {caption(i)}
										{i.name && !wearer ? " for " + i.name : ""}
									</span>
								))}
							{order.items.length > preview.length && (
								<span className="ledger-more">
									+ {order.items.length - preview.length} more{" "}
									{order.items.length - preview.length === 1 ? "item" : "items"}
								</span>
							)}
						</span>
					</span>
				</span>
				<span className="job-due" data-proposed={!row.booked}>
					<span>
						<span className="job-due-label">
								{row.booked
									? activeMatches.length
										? "Matched delivery"
										: matches.length
											? "Order delivery"
											: "Delivery"
									: "Proposed"}{" "}
						</span>
						<strong>
							{multi &&
									candidates.length > 1 &&
								(row.booked ? "Next · " : "Earliest · ")}
							{next
								? formatDay(next.delivery)
									: row.booked && order.items.every(closed)
									? "No upcoming handover"
									: formatDay("")}
						</strong>
					</span>
					{multi && next && (
						<span className="client-hint">
							Item {next.position} · {next.name || "Choose wearer"}
							{next.trial && (
								<span className="block">Trial · {formatDay(next.trial)}</span>
							)}
						</span>
					)}
					{!multi && row.trial && (
						<span className="client-hint">Trial: {formatDay(row.trial)}</span>
					)}
				</span>
				<span className="job-state">
					<Status
						row={
							multi
								? order
								: {
										booked: row.booked,
										progress: row.progress,
										currentCut: row.currentCut ?? null,
									}
						}
					/>
					{!multi && row.linkedRepair && (
						<span className="client-hint">Linked repair</span>
					)}
					{measurements && <span className="client-hint">{measurements}</span>}
					{row.booked && (
						<span className="client-hint">
							#{row.id.slice(0, 8)} · {formatDay(row.booking)}
						</span>
					)}
					<span className="ledger-price workshop-value">
						{pricingLabel(order.items)}
					</span>
					{money}
					{held.slice(0, 1).map((i) => (
						<span className="job-hold" key={i.item}>
							<PauseCircle aria-hidden />
							<span>
								On hold ·{" "}
								{multi ? "Item " + i.position + " · " + caption(i) + " · " : ""}
								{i.hold}
							</span>
						</span>
					))}
					{held.length > 1 && (
						<span className="job-hold">
							+ {count(held.slice(1))} more on hold
						</span>
					)}
					{!!absent.length && (
						<span className="order-missing">Missing: {absent.join(", ")}</span>
					)}
				</span>
				<span className="job-next">
					<span>
						{!row.booked
							? "Open draft"
							: target?.hold
								? "Review hold"
								: "View order"}
					</span>
					<ChevronRight aria-hidden />
				</span>
			</Link>
		</li>
	);
}
export function OrderList({
	rates,
	wearer,
	onPick,
}: {
	rates?: () => void;
	wearer?: Person;
	onPick?: (item?: string) => void;
}) {
	const workspace = useWorkspace()?.workspace;
	const [filter, choose] = useState<(typeof filters)[number]>("All");
	const [page, go] = useState(0);
	const [input, setInput] = useState("");
	const [term, search] = useState("");
	const box = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const paging = useRef(false);
	useEffect(() => {
		if (input.trim() === term) return;
		const timeout = setTimeout(() => {
			search(input.trim());
			go(0);
		}, 180);
		return () => clearTimeout(timeout);
	}, [input, term]);
	const waiting = input.trim() !== term;
	const query = useQuery({
		queryKey: [workspace, "orders", "list", wearer?.id, filter, term, page],
		retry: false,
		networkMode: "always",
		gcTime: 0,
		queryFn: async ({ signal }) => {
			const r = await orderAction({
				data: { op: "list", wearer: wearer?.id, filter, page, term },
				signal: orderDeadline(signal),
			});
			if (r.status === "denied") lost();
			if (r.status !== "listed")
				throw Error(r.status === "unavailable" ? r.requestId : "");
			return r;
		},
	});
	const rows = query.data?.rows;
	const loading = query.isPending || waiting;
	useEffect(() => {
		if (paging.current && !loading) {
			paging.current = false;
			list.current?.querySelector("a")?.focus();
		}
	}, [loading, page]);
	function clear() {
		setInput("");
		search("");
		go(0);
		box.current?.focus();
	}
	function turn(next: number) {
		paging.current = true;
		go(next);
	}
	return (
		<>
			{!wearer && (
				<>
					<header className="client-bar">
						<div>
							<h1 tabIndex={-1}>Orders</h1>
							<p className="client-hint">Recently updated first</p>
						</div>
						<div className="client-actions">
							<Button variant="outline" data-return="rates" onClick={rates}>
								Usual rates
							</Button>
							<Link
								className={buttonVariants()}
								to="/orders"
								search={{ create: true }}
								preload={false}
							>
								<Plus aria-hidden data-icon="inline-start" />
								New order
							</Link>
						</div>
					</header>
					<div className="client-tools job-tools">
						<div className="client-search">
							<Search aria-hidden />
							<Input
								ref={box}
								aria-label="Search orders by name, phone or work"
								placeholder="Search name, phone or work"
								autoComplete="off"
								maxLength={100}
								value={input}
								onChange={(e) => setInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Escape") clear();
									if (
										(e.key === "Enter" || e.key === "ArrowDown") &&
										!loading &&
										!e.nativeEvent.isComposing
									) {
										e.preventDefault();
										list.current?.querySelector("a")?.focus();
									}
								}}
							/>
							{input && (
								<Button
									variant="ghost"
									size="icon"
									aria-label="Clear order search"
									onClick={clear}
								>
									<X aria-hidden />
								</Button>
							)}
						</div>
						<ToggleGroup
							aria-label="Show orders"
							className="client-filters order-filters"
							value={[filter]}
							onValueChange={([next]) => {
								const value = filters.find((f) => f === next);
								if (value) {
									choose(value);
									go(0);
								}
							}}
						>
							{filters.map((f) => (
								<Toggle value={f} key={f} render={<Button variant="ghost" />}>
									{f}
								</Toggle>
							))}
						</ToggleGroup>
					</div>
				</>
			)}
			{query.isError && !waiting && (
				<Alert variant="destructive">
					<AlertTitle>
						Couldn’t load orders.{failureReference(query.error)}
					</AlertTitle>
					<div className="client-bar">
						<span>
							{rows
								? "Showing the last saved list."
								: "Check your connection and try again."}
						</span>
						<Button variant="outline" onClick={() => void query.refetch()}>
							Retry
						</Button>
					</div>
				</Alert>
			)}
			{loading ? (
				<LoadingOrders />
			) : rows?.length ? (
				<div className="job-book">
					<span className="sr-only" role="status">
						{rows.length} {rows.length === 1 ? "order" : "orders"} on this page.
					</span>
					<div className="job-columns" aria-hidden>
						<span>Work and wearer</span>
						<span>Delivery</span>
						<span>Status</span>
						<span />
					</div>
					<ul ref={list} className="order-ledger">
						{rows.map((row) => (
							<Entry
								onPick={onPick}
								term={term}
								wearer={wearer?.id}
								key={row.id}
								row={row}
							/>
						))}
					</ul>
				</div>
			) : query.isError ? null : filter !== "All" || term || page ? (
				<div className="client-empty" role="status">
					<SearchX aria-hidden />
					<strong>No matching orders.</strong>
					<span>
						Search by wearer, phone or garment, or clear the current filters.
					</span>
					<Button
						variant="outline"
						onClick={() => {
							choose("All");
							clear();
						}}
					>
						Clear filters
					</Button>
				</div>
			) : wearer ? (
				<p className="client-hint">No work recorded for {wearer.name} yet.</p>
			) : (
				<div className="client-empty" role="status">
					<ClipboardList aria-hidden />
					<strong>No orders yet.</strong>
					<span>
						Start with one garment. Add more for the family or save a draft and
						finish later.
					</span>
				</div>
			)}
			{(page > 0 || query.data?.more) && (
				<div className="client-actions job-pages">
					<Button
						variant="outline"
						disabled={loading || !page}
						onClick={() => turn(page - 1)}
					>
						Previous
					</Button>
					<span aria-live="polite">Page {page + 1}</span>
					<Button
						variant="outline"
						disabled={loading || !query.data?.more}
						onClick={() => turn(page + 1)}
					>
						Next
					</Button>
				</div>
			)}
		</>
	);
}
