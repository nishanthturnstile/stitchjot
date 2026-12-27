import { cn } from "@/lib/utils";
import { balanceLabel, totals } from "./payment/ledger";
import {
	bookingAfterWork,
	canDeliver,
	canRecordProgress,
	closed,
	finishing,
	nextSteps,
	stepLabel,
} from "./progress/model";
import type { ProgressTask } from "./progress/Editor";
import { FittingHistory, type Task as FittingTask } from "./fitting/Editor";
import type { Fitting } from "./fitting/model";
import { Cuts } from "../cuts/Cuts";
import { Preparation } from "../preparation/Preparation";
import { Samples } from "../samples/Samples";
import { Measurements } from "../measurements/Measurements";
import { Property, type Edit } from "./property/Property";
import { Money, type Action } from "./payment/Money";
import { PricePanel, splitMessage, type Scope } from "./quote/Breakdown";
import { pricingLabel, partition, rupees } from "./quote/pricing";
import { useState, useRef, type ReactNode } from "react";
import { Notes, hasNotes } from "./Notes";
import { Pieces } from "./Pieces";
import { Link } from "@tanstack/react-router";
import {
	CalendarDays,
	Camera,
	History,
	Plus,
	Copy,
	Pause,
	Pencil,
	Play,
	Scissors,
	List,
	Split,
	TriangleAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import { Monogram } from "../clients/Monogram";
import { SavedPhoto } from "../clients/reference-photo/Photo";
import { Status } from "./find/OrderList";
import {
	bookingDateErrors,
	change,
	editable,
	caption,
	type Job,
	jobFor,
	services,
	formatDay,
	missing,
	measurementStatus,
	title,
	type Details,
	type Order,
} from "./model";
const actions = {
	split: "Quantity split",
	add: "Added after booking",
	draft: "Draft saved",
	book: "Order booked",
	update: "Details updated",
	hold: "Placed on hold",
	resume: "Resumed",
	cut: "Hand-drafted cut recorded",
	recut: "Hand-drafted re-cut recorded",
	stitch: "Stitching started",
	trial: "Trial recorded",
	ready: "Finishing checked · Ready",
	restitch: "Returned to stitching",
	"retry-trial": "Returned to trial",
	deliver: "Handed over",
	cancel: "Cancelled",
	repair: "Linked repair draft created",
};
export function Summary({
	compact = false,
	data,
	name,
	family,
	phone,
	mode,
	order,
	children,
}: {
	compact?: boolean;
	data: Details;
	name: string;
	family: string;
	phone: string;
	mode: "detail" | "review" | "compare";
	order?: Job;
	children?: ReactNode;
}) {
	const Heading = mode === "detail" && !compact ? "h1" : "h2";
	const pending = missing(data);
	const preview = mode === "review";
	const dates = order && !order.booked ? bookingDateErrors(data) : undefined;
	return (
		<div className="job-summary">
			<div className="job-identity">
				{!compact && name && <Monogram name={name} />}
				<div>
					<Heading tabIndex={-1}>
						{compact && order && "Item " + order.position + " · "}
						{order && !compact ? caption(order) : title(data)}
						{name && " for " + name}
					</Heading>
					{compact && order ? (
						<p className="client-hint">
							Contact · {family || "Not chosen"}
							{order.quantity > 1 && " · Quantity " + order.quantity}
							{order.setNo && " · Set " + order.setNo}
						</p>
					) : (
						<p className="client-hint">
							{family ? "Contact: " + family + " · " + phone : "No contact yet"}
						</p>
					)}
				</div>
				{order && <Status row={order} />}
			</div>
			{children}
			<dl className="job-calendar">
				<div>
					<dt>
						<CalendarDays aria-hidden />
						{preview
							? "Delivery to promise"
							: order?.booked
								? "Promised delivery"
								: "Proposed delivery"}
					</dt>
					<dd>{formatDay(data.delivery)}</dd>
				</div>
				<div>
					<dt>Trial</dt>
					<dd>{formatDay(data.trial)}</dd>
				</div>
				<div>
					<dt>Booking date</dt>
					<dd>{formatDay(data.booking)}</dd>
				</div>
			</dl>
			{order?.hold && (
				<div className="job-notice">
					<Pause aria-hidden />
					<div>
						<strong>On hold · {order.hold}</strong>
						<p>Work is paused. The promised date still counts.</p>
					</div>
				</div>
			)}
			{pending.length > 0 && (
				<p className="order-missing">
					<TriangleAlert aria-hidden />
					Missing: {pending.join(", ")}
				</p>
			)}
			{dates && (dates.delivery || dates.trial) && (
				<p className="order-missing">
					<TriangleAlert aria-hidden />
					<span>
						Check dates before booking.{" "}
						{[dates.delivery, dates.trial].filter(Boolean).join(" ")}
					</span>
				</p>
			)}
			{preview && !compact && (
				<p className="client-hint">
					Book only if you’ve agreed on this delivery date.
					{pending.length ? " Measurements can come later." : ""}
				</p>
			)}
			{order && !order.booked && !compact && (
				<p className="client-hint">
					Not booked. This draft doesn’t promise a date.
				</p>
			)}
		</div>
	);
}
function SplitQuantity({
	job,
	split,
	order,
}: {
	job: Job;
	split: () => void;
	order: Order;
}) {
	const separated = order.prices
		.flatMap((p) => p.allocations)
		.filter((a) => a.active && a.item === job.item && a.amount !== null)
		.reduce((n, a) => n + partition(BigInt(a.amount!), job.quantity)[1], 0n);
	const [confirm, show] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const cancel = useRef<HTMLButtonElement>(null);
	const close = () => {
		show(false);
		requestAnimationFrame(() => trigger.current?.focus());
	};
	return (
		<div
			className="split-line"
			onKeyDown={(e) => {
				if (confirm && e.key === "Escape") close();
			}}
		>
			<strong>{job.quantity} identical pieces</strong>
			{splitMessage(job) && <p>{splitMessage(job)}</p>}
			<p>
				{confirm
					? "Separate one " +
						title(job) +
						" for " +
						(job.name || "this wearer") +
						"?"
					: "Changes and holds apply to all " +
						job.quantity +
						". Split before individual changes or cutting."}
			</p>
			{confirm ? (
				<>
					<p className="split-math">
						{job.quantity - 1} remaining + 1 separate = {job.quantity} total
					</p>
					{job.agreed !== null && (
						<p className="workshop-value">
							The remaining {job.quantity - 1} keep{" "}
							{rupees(BigInt(job.agreed) - separated)}. The separate piece gets{" "}
							{rupees(separated)}. The total stays {rupees(job.agreed)}.
						</p>
					)}
					<p>
						Both keep the same details{job.hold ? " and hold" : ""}. Photos stay
						with the original item.
					</p>
					<div className="client-actions">
						<Button variant="outline" onClick={close} ref={cancel}>
							Cancel
						</Button>
						<Button onClick={split}>Confirm split</Button>
					</div>
				</>
			) : (
				!job.archived &&
				!job.estimated && (
					<Button
						ref={trigger}
						data-cut-destination="split"
						variant="outline"
						onClick={() => {
							show(true);
							requestAnimationFrame(() => cancel.current?.focus());
						}}
					>
						<Split aria-hidden data-icon="inline-start" />
						Split off one
					</Button>
				)
			)}
		</div>
	);
}
export function Detail({
	property,
	pay,
	order,
	selected,
	paymentsUnavailable,
	price,
	choose,
	split,
	zone,
	begin,
	resume,
	progress,
	fitting,
	fittingPhoto,
}: {
	order: Order;
	selected: number;
	paymentsUnavailable: boolean;
	property?: ((edit: Edit) => void) | undefined;
	pay: (action: Action) => void;
	price: (scope: Scope) => void;
	choose: (n: number) => void;
	split: () => void;
	zone: string;
	begin: (
		action: "edit" | "review" | "hold" | "photo" | "slip",
		addition?: "add" | "copy",
	) => void;
	resume: () => void;
	progress?: ((task: ProgressTask) => void) | undefined;
	fitting?: ((task: FittingTask, previous?: Fitting) => void) | undefined;
	fittingPhoto?: ((id: string) => void) | undefined;
}) {
	const o = jobFor(order, order.items[selected]!);
	const done = closed(o);
	const familyOrder = order.items.length > 1;
	const noCut = services.some((job) => job === o.job);
	const readyCount = order.items.filter(canDeliver).length;
	const progressOpen = canRecordProgress(order);
	const deliveryAction = progress && progressOpen && readyCount > 0;
	function jump(selector: string) {
		const target = document.querySelector<HTMLElement>(selector);
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ block: "start" });
	}
	const actionsForPiece = progressOpen ? nextSteps(o, noCut) : [];
	const handedOver = o.events.find((e) => e.action === "deliver");
	const outstanding = o.articles.filter((a) => a.owner && !a.returned).length;
	const money = o.booked && (
		<Money
			order={order}
			zone={zone}
			begin={pay}
			preview={() => begin("slip")}
			disabled={paymentsUnavailable}
		/>
	);
	const ready =
		!o.booked &&
		!o.archived &&
		change.safeParse({
			op: "book",
			command: o.id,
			id: o.id,
			version: o.version,
			...editable(order),
		}).success;
	return (
		<div className="client-paper job-sheet">
			<section>
				{order.items.length > 1 && (
					<>
						<div className="family-heading">
							<div>
								<h1 tabIndex={-1}>
									{o.family ? o.family + "’s order" : "Family order"}
								</h1>
								<p className="client-hint">
									{o.family ? "Contact · " + o.phone : "No contact yet"} ·
									Booking date{" "}
									<span className="order-day">{formatDay(o.booking)}</span>
								</p>
							</div>
							<Status row={{ booked: o.booked, stage: order.stage }} />
						</div>
						{!o.booked && (
							<div className="client-bar">
								<span className="client-hint">
									{ready
										? "Check all dates before booking."
										: "No dates promised. Complete each item to book."}
								</span>
								{ready && (
									<Button
										data-return="review"
										data-cut-destination="booking"
										onClick={() => begin("review")}
									>
										Review booking
									</Button>
								)}
							</div>
						)}
						<p className="workshop-value order-price">
							Order · {pricingLabel(order.items)}
						</p>
						{o.booked && progress && (
							<div className="piece-progress-actions order-progress-shortcuts">
								{deliveryAction && (
									<Button
										data-progress="deliver"
										onClick={() => progress("deliver")}
									>
										Review handover
									</Button>
								)}
								<Button
									variant="outline"
									onClick={() => jump(".job-identity h2")}
								>
									Go to item {o.position}
								</Button>
								<Button
									variant="outline"
									onClick={() => jump("#order-obligations")}
								>
									{balanceLabel(totals(order.money))}
								</Button>
							</div>
						)}
						<Pieces
							prices={order.items}
							items={order.items}
							selected={selected}
							choose={choose}
							booked={o.booked}
							name={(_, n) => order.items[n]!.name}
							hold={(n) => order.items[n]?.hold}
						/>
						<div className="back-items">
							<Button
								variant="ghost"
								onClick={() => {
									const row = document.querySelector<HTMLElement>(
										'.pieces [data-piece="' + selected + '"]',
									);
									row?.focus({ preventScroll: true });
									row?.scrollIntoView({ block: "center" });
								}}
							>
								<List data-icon="inline-start" aria-hidden />
								Back to items
							</Button>
						</div>
					</>
				)}
				<Summary
					compact={order.items.length > 1}
					data={o}
					order={o}
					mode="detail"
					{...o}
				>
					<div className="piece-work">
						{o.repairOf && (
							<Link
								className={cn(
									buttonVariants({ variant: "link" }),
									"h-auto w-fit max-w-full justify-start whitespace-normal text-left",
								)}
								to="/orders"
								search={{ id: o.repairOf.order, item: o.repairOf.item }}
							>
								Original delivery · Item {o.repairOf.position} ·{" "}
								{o.repairOf.job}
							</Link>
						)}
						{handedOver?.day && <p>Handed over {formatDay(handedOver.day)}</p>}
						{progressOpen && noCut && !o.progress && (
							<p className="client-hint">This service starts with stitching.</p>
						)}
						{o.booked && !o.archived && !done && !progressOpen && (
							<p className="client-hint">
								{bookingAfterWork(order, o.booking)
									? "Use Edit details to set the booking date on or before the first recorded work."
									: "Progress and cancellation open on " + formatDay(o.booking) + "."}
							</p>
						)}
						{progress && o.booked && !o.archived && (
							<div className="piece-progress-actions">
								{actionsForPiece.map((step) => (
									<Button
										key={step}
										data-progress={step}
										variant={
											step === "trial" ||
											step === "restitch" ||
											step === "retry-trial"
												? "outline"
												: "default"
										}
										onClick={() => progress(step)}
									>
										{step === "stitch" && o.progress === "Trial"
											? "Return to stitching"
											: stepLabel[step]}
									</Button>
								))}
								{!familyOrder && deliveryAction && (
									<Button
										data-progress="deliver"
										onClick={() => progress("deliver")}
									>
										Review handover
									</Button>
								)}
								{o.progress === "Delivered" && (
									<Button
										data-progress="repair"
										variant="outline"
										onClick={() => progress("repair")}
									>
										Start linked repair
									</Button>
								)}
							</div>
						)}
						{o.booked && measurementStatus(o) && (
							<p className="client-hint">{measurementStatus(o)}</p>
						)}
						<div className="piece-work-actions">
							{!done && (
								<Button
									variant={
										o.hold ||
										(o.booked && o.agreed === null) ||
										(ready && order.items.length === 1)
											? "outline"
											: "default"
									}
									data-return="edit"
									data-cut-booking-fallback={!o.booked || undefined}
									onClick={() => begin("edit")}
								>
									<Pencil aria-hidden data-icon="inline-start" />
									{o.booked ? "Edit details" : "Edit draft"}
								</Button>
							)}
							{!o.erased && o.wearer && o.job && (!done || o.currentCut) && (
								<Cuts key={"cut:" + o.item + o.wearer} job={o} />
							)}
							{!o.erased && o.wearer && o.job && (
								<Measurements
									key={"body:" + o.item + o.wearer}
									wearer={o.wearer}
									item={o.item}
								/>
							)}
							{!done && o.booked && o.quantity === 1 && o.wearer && (
								<Samples key={"sample:" + o.item + o.wearer} job={o} />
							)}
							{!done && o.quantity === 1 && o.wearer && o.job && (
								<Preparation key={"prepare:" + o.item + o.wearer} job={o} />
							)}
							{o.booked && o.quantity === 1 && (
								<Button
									className="property-shortcut"
									variant="outline"
									onClick={() => {
										const heading = document.querySelector<HTMLElement>(
											"[data-property-heading]",
										);
										heading?.focus({ preventScroll: true });
										heading?.scrollIntoView({ block: "start" });
									}}
								>
									Customer property
									{outstanding > 0 && " · " + outstanding + " awaiting return"}
								</Button>
							)}
						</div>
						{progress &&
							o.booked &&
							(o.currentCut || o.progress || (!done && !o.archived)) && (
								<div className="piece-progress-actions">
									{(o.currentCut || o.progress) && (
										<Button
											variant="outline"
											onClick={() => jump("#piece-progress-history")}
										>
											View piece history
										</Button>
									)}
							{progressOpen && !done && (
										<Button
											data-progress="cancel"
											variant="outline"
											onClick={() => progress("cancel")}
										>
											{o.quantity > 1
												? `Cancel ${o.quantity} pieces`
												: "Cancel piece"}
										</Button>
									)}
								</div>
							)}
					</div>
				</Summary>
				{money && (
					<div id="order-obligations" tabIndex={-1}>
						{money}
					</div>
				)}
				{o.booked && order.items.length > 1 && (
					<p className="client-hint">
						Payments cover the whole order. The item price below is this piece’s
						share.
					</p>
				)}
				{!o.booked && (
					<p className="client-hint">
						Book this draft to preview a customer copy.
					</p>
				)}
				<PricePanel
					order={order}
					selected={selected}
					zone={zone}
					begin={price}
				/>
				{!done && o.quantity > 1 && (
					<SplitQuantity
						order={order}
						key={order.version}
						job={o}
						split={split}
					/>
				)}
				{o.setNo &&
					!o.booked &&
					order.items.filter((i) => i.setNo === o.setNo).length === 1 && (
						<p role="alert">
							Add another piece to Set {o.setNo} or choose No set before
							booking.
						</p>
					)}
				{o.archived && (
					<p role="alert">
						This contact is archived. Restore the contact in Clients before
						saving new details or photos.
					</p>
				)}
				<div className="client-actions">
					{ready && order.items.length === 1 && (
						<Button
							data-return="review"
							data-cut-destination="booking"
							onClick={() => begin("review")}
						>
							Review booking
						</Button>
					)}
					{o.hold && (
						<Button data-cut-destination="hold" onClick={resume}>
							<Play aria-hidden data-icon="inline-start" />
							Resume work
						</Button>
					)}
					{o.booked && !o.hold && !done && (
						<Button
							variant="outline"
							data-return="hold"
							onClick={() => begin("hold")}
						>
							<Pause aria-hidden data-icon="inline-start" />
							Put on hold
						</Button>
					)}
					{o.wearer && (
						<Link
							className={buttonVariants({ variant: "link" })}
							to="/clients"
							search={{ wearer: o.wearer }}
							preload={false}
						>
							Wearer profile
						</Link>
					)}
				</div>
				{!o.archived && (
					<div className="client-actions extend-order">
						<Button
							variant="ghost"
							data-return="add"
							onClick={() => begin("edit", "add")}
						>
							<Plus aria-hidden data-icon="inline-start" />
							Add item
						</Button>
						<Button
							variant="ghost"
							data-return="copy"
							onClick={() => begin("edit", "copy")}
						>
							<Copy aria-hidden data-icon="inline-start" />
							Copy item
						</Button>
					</div>
				)}
			</section>

			<FittingHistory item={o} archived={o.archived} start={o.booked ? fitting : undefined} photo={fittingPhoto} />
			<Property job={o} edit={property} />
			{hasNotes(o) && (
				<section>
					<h2>
						<Scissors aria-hidden />
						Work details
					</h2>
					<Notes data={o} />
				</section>
			)}
			<section>
				<div className="client-bar">
					<h2>
						<Camera aria-hidden />
						Reference photos
						{order.items.length > 1 ? " · Item " + (selected + 1) : ""}
					</h2>
					{!o.erased && o.wearer && !o.minor && !o.archived && (
						<Button
							variant="outline"
							data-return="photo"
							onClick={() => begin("photo")}
						>
							Add photo
						</Button>
					)}
				</div>
				{!o.wearer ? (
					<p className="client-hint">Choose a wearer to add a private photo.</p>
				) : o.minor ? (
					<p className="client-hint">Photos are blocked for minors.</p>
				) : o.photos.length ? (
					<div className="client-photos">
						{o.photos.map((id) => (
							<SavedPhoto key={id} id={id} name={o.name} />
						))}
					</div>
				) : (
					<p className="client-hint">No reference photos for this job.</p>
				)}
			</section>
			<section>
				<h2 id="piece-progress-history" tabIndex={-1}>
					<History aria-hidden />
					{order.items.length > 1
						? "History · Item " + (selected + 1)
						: "Order history"}
				</h2>
				<ol className="order-events">
					{o.events.map((e) => (
						<li key={e.version}>
							<span>
								{actions[e.action]}
								{e.quantity && (e.quantity > 1 || e.action === "split")
									? " · Quantity " + e.quantity
									: ""}
								{e.reason && ": " + e.reason}
								{e.checks && (
									<small className="block">
										{finishing
											.map((label, n) => label + " · " + e.checks![n])
											.join(" / ")}
									</small>
								)}
								{e.disposition && (
									<small className="block">
										{rupees(e.fee ?? "0")} retained · {e.disposition}
									</small>
								)}
							</span>
							<time dateTime={e.at}>
								{new Date(e.at).toLocaleString("en-IN", {
									timeZone: zone,
									dateStyle: "medium",
									timeStyle: "short",
								})}
							</time>
						</li>
					))}
				</ol>
			</section>
		</div>
	);
}
