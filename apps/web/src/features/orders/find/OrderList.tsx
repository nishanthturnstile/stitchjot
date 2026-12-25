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
import { filters, formatDay, missing, title, type Row } from "../model";

export function Status({ row }: { row: Row }) {
	const Icon = row.booked ? CircleCheck : FilePenLine;
	return (
		<span className="job-status" data-booked={row.booked}>
			<Icon aria-hidden />
			{row.booked ? "Booked" : "Draft"}
		</span>
	);
}
export function LoadingOrders({ single = false }: { single?: boolean }) {
	return (
		<div className="job-loading" role="status">
			<span className="sr-only">
				{single ? "Opening order…" : "Loading orders…"}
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
function Entry({ row }: { row: Row }) {
	const absent = missing(row);
	return (
		<li>
			<Link
				to="/orders"
				search={{ id: row.id }}
				preload={false}
				data-order={row.id}
			>
				<span className="job-person">
					{row.name ? (
						<Monogram name={row.name} />
					) : (
						<span className="client-mark">
							<FilePenLine aria-hidden />
						</span>
					)}
					<span>
						<strong>
							{title(row)}
							{row.name && " for " + row.name}
						</strong>
						<span className="client-hint">
							{row.family ? "Contact: " + row.family : "No contact yet"}
						</span>
					</span>
				</span>
				<span className="job-due" data-proposed={!row.booked}>
					<span>
						<span className="job-due-label">
							{row.booked ? "Delivery" : "Proposed"}{" "}
						</span>
						<strong>
							{row.delivery ? formatDay(row.delivery) : "Not set"}
						</strong>
					</span>
					{row.trial && (
						<span className="client-hint">Trial: {formatDay(row.trial)}</span>
					)}
				</span>
				<span className="job-state">
					<Status row={row} />
					{row.hold && (
						<span className="job-hold">
							<PauseCircle aria-hidden />
							<span>On hold · {row.hold}</span>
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
							: row.hold
								? "Review hold"
								: "View order"}
					</span>
					<ChevronRight aria-hidden />
				</span>
			</Link>
		</li>
	);
}
export function OrderList({ wearer }: { wearer?: Person }) {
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
						<Link
							className={buttonVariants()}
							to="/orders"
							search={{ create: true }}
							preload={false}
						>
							<Plus aria-hidden data-icon="inline-start" />
							New order
						</Link>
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
							<Entry key={row.id} row={row} />
						))}
					</ul>
				</div>
			) : query.isError ? null : filter !== "All" || term || page ? (
				<div className="client-empty" role="status">
					<SearchX aria-hidden />
					<strong>No matching orders.</strong>
					<span>Try a shorter name or a different status.</span>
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
						Start with the work you know. Save a draft until you’re ready to
						promise a date.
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
