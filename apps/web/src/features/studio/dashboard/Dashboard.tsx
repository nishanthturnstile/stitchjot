import { useEffect, useRef } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import { afterWorkspaceVisible } from "@/ui/viewport";
import { lost } from "../../access/session/Workspace";
import { useWorkspace } from "../../access/session/useWorkspace";
import { failureReference } from "../../clients/model";
import { labels } from "../../settings/units/model";
import { balanceLabel, totals } from "../../orders/payment/ledger";
import { formatDay } from "../../orders/model";
import { rupees } from "../../orders/quote/pricing";
import { planningAction } from "../../overview/api";
import { shiftDay, type Overview as OverviewData, type Work } from "../../overview/model";

type WorkListProps = {
	heading: string;
	rows: Work[];
	message: string;
	today: string;
	day?: "trial" | "delivery";
	buffer?: number;
};

// The same piece can appear in several queues. Restore the link from the queue
// the owner used, on the original history entry and in the same workspace.
let returnTo: { workspace: string; entry: string; link: string; scroll: number } | undefined;

function WorkList({ heading, rows, message, today, day = "delivery", buffer }: WorkListProps) {
	return (
		<section className="overview-section" aria-label={heading}>
			<h2>{heading}</h2>
			{rows.length ? (
				<ul className="overview-list">
					{rows.map((row) => {
						const date = row[day]!;
						const target = buffer === undefined || row.stage === "Ready" ? undefined : shiftDay(date, -buffer);
						const dateLabel = day === "trial"
							? date < today ? "Trial overdue" : date === today ? "Trial today" : "Trial"
							: date < today ? "Overdue" : date === today ? "Due today" : "Promised";
						return (
							<li key={row.item}>
								<Link to="/orders" search={{ id: row.order, item: row.item, focus: "item" }}
									data-overview-return={heading + ":" + row.item} preload={false}>
									<span className="overview-record">
										<strong>{row.work} for {row.wearer}</strong>
										<span>
											<strong>{dateLabel}</strong>{" "}
											· {formatDay(date)} · {row.stage}
											{row.quantity > 1 && " · " + row.quantity + " pieces"}
										</span>
										{row.hold && <span>On hold · {row.hold}</span>}
										{row.issues.length > 0 && <span>{row.issues.join(" · ")}</span>}
										{target && date >= today && target < today && (
											<span className="body-warning">Inside delivery buffer · Target {formatDay(target)}</span>
										)}
									</span>
									<span>{row.stage === "Ready" && !row.hold ? "Arrange collection" : "Open item"}</span>
								</Link>
							</li>
						);
					})}
				</ul>
			) : <p>{message}</p>}
		</section>
	);
}

function MoneyAndProperty({ data }: { data: OverviewData }) {
	return (
		<>
			<section className="overview-section" aria-label="Money due">
				<h2>Money due</h2>
				{data.collections.length ? (
					<ul className="overview-list">
						{data.collections.map((row) => (
							<li key={row.order}>
								<Link to="/orders" search={{ id: row.order, focus: "payments" }}
									data-overview-return={"payments:" + row.order} preload={false}>
									<span className="overview-record">
										<strong>{row.contact} · #{row.order.slice(0, 8)}</strong>
										<span>{balanceLabel(totals(row.money))}</span>
									</span>
									<span>Open payments</span>
								</Link>
							</li>
						))}
					</ul>
				) : <p>No balances to follow up.</p>}
			</section>
			<section className="overview-section" aria-label="Unreturned property">
				<h2>Unreturned property</h2>
				{data.property.length ? (
					<ul className="overview-list">
						{data.property.map((row) => (
							<li key={row.id}>
								<Link to="/orders" search={{ id: row.order, item: row.item, focus: row.id }}
									data-overview-return={"property:" + row.id} preload={false}>
									<span className="overview-record">
										<strong>{row.tag} · {row.owner}</strong>
										<span>{row.kind} · {row.work} for {row.wearer}</span>
										<span>Received {formatDay(row.received)}</span>
									</span>
									<span>Open receipt</span>
								</Link>
							</li>
						))}
					</ul>
				) : <p>No customer property awaiting return.</p>}
			</section>
		</>
	);
}

export function Dashboard({ month, setMonth }: { month: string | undefined; setMonth: (month?: string) => void }) {
	const saved = useWorkspace();
	const workspace = saved?.workspace;
	const entry = useLocation({ select: (location) => location.state.__TSR_key });
	const header = useRef<HTMLHeadingElement>(null);
	const monthlyHeading = useRef<HTMLHeadingElement>(null);
	const last = useRef<OverviewData>(undefined);
	const query = useQuery({
		queryKey: [saved?.workspace, "overview", "today", month],
		enabled: !!saved?.onboarded,
		gcTime: 0,
		networkMode: "always",
		retry: false,
		placeholderData: keepPreviousData,
		queryFn: async ({ signal }) => {
			const response = await planningAction({
				data: { op: "overview", ...(month && { month }) },
				signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
			});
			if (response.status === "denied") lost();
			if (response.status !== "overview")
				throw Error(response.status === "unavailable" ? response.requestId : "");
			return response.data;
		},
	});
	useEffect(() => {
		if (query.data && !query.isPlaceholderData) last.current = query.data;
	}, [query.data, query.isPlaceholderData]);
	const data = query.data ?? last.current;
	const hasData = !!data;
	useEffect(() => {
		if (!workspace) return;
		const from = returnTo;
		if (from?.entry === entry && from?.workspace === workspace) {
			if (!hasData && !query.isError) return;
			return afterWorkspaceVisible(() => {
				returnTo = undefined;
				window.scrollTo(0, from.scroll);
				const link = document.querySelector<HTMLElement>(
					'[data-overview-return="' + CSS.escape(from.link) + '"]',
				);
				(link ?? header.current)?.focus({ preventScroll: true });
				(link ?? header.current)?.scrollIntoView({ block: "nearest" });
			});
		}
		// The month changes within the same page and should leave focus in place.
	}, [entry, hasData, query.isError, workspace]);
	useEffect(() => afterWorkspaceVisible(() => {
		if (document.activeElement === document.body) header.current?.focus({ preventScroll: true });
	}), []);
	if (!saved?.onboarded) return null;
	const today = data?.today ?? "";
	const props = { today };
	const pickups = data?.work.filter((row) => row.stage === "Ready") ?? [];
	const promises = data?.work ?? [];
	const week = data?.weekly;
	const capacity = data?.weeklyCapacity;
	return (
		<main className="dashboard overview" aria-label="Overview" onClickCapture={(event) => {
			const link = event.target instanceof Element && event.target.closest<HTMLElement>("[data-overview-return]");
			if (!entry || !link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			returnTo = { workspace: saved.workspace, entry, link: link.dataset.overviewReturn!, scroll: window.scrollY };
		}}>
			<header className="overview-header">
				<div>
					{today && <p className="date">{formatDay(today)}</p>}
					<h1 ref={header} tabIndex={-1}>Welcome, {saved.tailor}</h1>
				</div>
				<div className="client-actions">
					<Link className={buttonVariants()} to="/orders" search={{ create: true }} preload={false}>New order</Link>
					<Link className={buttonVariants({ variant: "outline" })} to="/orders" preload={false}
						data-overview-return="orders">View orders</Link>
					{data && (
						<a className={buttonVariants({ variant: "outline" })} href="#overview-monthly" onClick={(event) => {
							event.preventDefault();
							monthlyHeading.current?.focus();
							monthlyHeading.current?.scrollIntoView({ block: "start" });
						}}>Monthly figures</a>
					)}
				</div>
			</header>
			{query.isError && !data ? (
				<div className="overview-section" role="alert">
					<p>Couldn’t load today’s work. Check your connection and try again.{failureReference(query.error)}</p>
					<Button variant="outline" onClick={() => void query.refetch()}>Retry Overview</Button>
				</div>
			) : data && week ? (
				<>
					<WorkList heading="Overdue and due today" {...props} message="No overdue or due-today work."
						rows={promises.filter((row) => row.delivery <= today)} buffer={data.deliveryBufferDays} />
					<WorkList heading="Trial appointments" {...props} day="trial" message="No trials to follow up."
						rows={promises.filter((row) => row.trial && row.stage !== "Ready").sort((a, b) => a.trial!.localeCompare(b.trial!))}
					/>
					<div className="overview-week">
						<div>
							<h2>Week of {formatDay(week.week)}</h2>
							<p>{week.current} unfinished {week.current === 1 ? "piece" : "pieces"}{capacity == null ? " · Capacity unset" : " · Capacity " + capacity}</p>
							{capacity != null && week.current > capacity && (
								<p className="body-warning">{week.current - capacity} over capacity</p>
							)}
						</div>
						<Link className={buttonVariants({ variant: "outline" })} to="/settings" search={{ focus: "planning" }}
							data-overview-return="planning" preload={false}>Planning settings</Link>
					</div>
					<WorkList heading="Upcoming promises" {...props} message="No upcoming deliveries."
						rows={promises.filter((row) => row.delivery > today)}
						buffer={data.deliveryBufferDays} />
					<WorkList heading="Work in progress and blocked work" {...props} message="No work in progress or waiting on a blocker."
						rows={promises.filter((row) => row.stage !== "Ready" && (row.stage !== "Booked" || row.hold || row.issues.length))} />
					<WorkList heading="Ready for collection" {...props} rows={pickups} message="No pieces waiting for collection." />
					<MoneyAndProperty data={data} />
					<section className="overview-section" aria-label="Monthly figures">
						<div className="overview-month-header">
							<div>
								<h2 id="overview-monthly" ref={monthlyHeading} tabIndex={-1}>Monthly figures</h2>
								<p aria-live="polite">
									{new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
										.format(new Date(data.month + "-01T00:00:00Z"))}
								</p>
							</div>
							<div className="client-actions">
								<Button variant="outline" aria-label="Previous month" focusableWhenDisabled
									disabled={!data.previousMonth || query.isPlaceholderData || query.isError}
									onClick={() => setMonth(data.previousMonth ?? undefined)}><ArrowLeft aria-hidden /></Button>
								<Button variant="outline" aria-label="Next month" focusableWhenDisabled
									disabled={!data.nextMonth || query.isPlaceholderData || query.isError}
									onClick={() => setMonth(data.nextMonth ?? undefined)}><ArrowRight aria-hidden /></Button>
							</div>
						</div>
						{query.isPlaceholderData && <p role="status">Loading the selected month…</p>}
						{query.isError && (
							<div role="alert">
								<p>Couldn’t refresh these figures. Showing the last loaded month.{failureReference(query.error)}</p>
								<Button variant="outline" onClick={() => void query.refetch()}>Retry monthly figures</Button>
							</div>
						)}
						<dl className="overview-figures">
							<div><dt>Booked orders</dt><dd>{data.monthly.orders}</dd></div>
							<div><dt>Confirmed booked value</dt><dd>{rupees(data.monthly.value)}</dd></div>
							<div><dt>Net cash receipts</dt><dd>{rupees(data.monthly.net)}</dd></div>
						</dl>
					</section>
				</>
			) : <p role="status">Loading today’s work…</p>}
			<div className="client-actions">
				<Link className={buttonVariants({ variant: "outline" })} to="/studio" preload={false}>
					Studio details · {saved.studio}
				</Link>
				<Link className={buttonVariants({ variant: "outline" })} to="/settings" preload={false}>
					Measurement units{saved.unit && " · " + labels[saved.unit]}
				</Link>
			</div>
		</main>
	);
}
