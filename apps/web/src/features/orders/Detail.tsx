import { Link } from "@tanstack/react-router";
import {
	CalendarDays,
	Camera,
	History,
	LockKeyhole,
	Pause,
	Pencil,
	Play,
	Scissors,
	TriangleAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@/ui/button";
import { Monogram } from "../clients/Monogram";
import { SavedPhoto } from "../clients/reference-photo/Photo";
import { Status } from "./find/OrderList";
import {
	bookingDateErrors,
	change,
	details,
	formatDay,
	labels,
	missing,
	title,
	type Details,
	type Order,
} from "./model";
const actions = {
	draft: "Draft saved",
	book: "Order booked",
	update: "Details updated",
	hold: "Placed on hold",
	resume: "Resumed",
};
const fields = [
	"occasion",
	"design",
	"fit",
	"cloth",
	"instructions",
	"notes",
] as const;

export function Summary({
	data,
	name,
	family,
	phone,
	mode,
	order,
}: {
	data: Details;
	name: string;
	family: string;
	phone: string;
	mode: "detail" | "review" | "compare";
	order?: Order;
}) {
	const Heading = mode === "detail" ? "h1" : "h2";
	const pending = missing(data);
	const preview = mode === "review";
	const dates = order && !order.booked ? bookingDateErrors(data) : undefined;
	return (
		<div className="job-summary">
			<div className="job-identity">
				{name && <Monogram name={name} />}
				<div>
					<Heading tabIndex={-1}>
						{title(data)}
						{name && " for " + name}
					</Heading>
					<p className="client-hint">
						{family ? "Contact: " + family + " · " + phone : "No contact yet"}
					</p>
				</div>
				{order && <Status row={order} />}
			</div>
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
			{preview && (
				<p className="client-hint">
					Book only if you’ve agreed on this delivery date.
					{pending.length ? " Measurements can come later." : ""}
				</p>
			)}
			{order && !order.booked && (
				<p className="client-hint">
					Not booked. This draft doesn’t promise a date.
				</p>
			)}
		</div>
	);
}
export function Notes({ data }: { data: Details }) {
	if (!fields.some((k) => data[k])) return null;
	return (
		<dl className="job-notes">
			{fields.map(
				(k) =>
					data[k] && (
						<div key={k}>
							<dt>
								{k === "notes" && <LockKeyhole aria-hidden />}
								{labels[k]}
							</dt>
							<dd>{data[k]}</dd>
						</div>
					),
			)}
		</dl>
	);
}
export function Detail({
	order: o,
	zone,
	begin,
	resume,
}: {
	order: Order;
	zone: string;
	begin: (action: "edit" | "review" | "hold" | "photo") => void;
	resume: () => void;
}) {
	const ready =
		!o.booked &&
		!o.archived &&
		change.safeParse({
			op: "book",
			command: o.id,
			id: o.id,
			version: o.version,
			details: details.strip().parse(o),
		}).success;
	return (
		<div className="client-paper job-sheet">
			<section>
				<Summary data={o} order={o} mode="detail" {...o} />
				{o.archived && (
					<p role="alert">
						This contact is archived. Restore the contact in Clients before
						saving new details or photos.
					</p>
				)}
				<div className="client-actions">
					{ready && (
						<Button data-return="review" onClick={() => begin("review")}>
							Review booking
						</Button>
					)}
					{o.hold && (
						<Button onClick={resume}>
							<Play aria-hidden data-icon="inline-start" />
							Resume work
						</Button>
					)}
					<Button
						variant={o.hold || ready ? "outline" : "default"}
						data-return="edit"
						onClick={() => begin("edit")}
					>
						<Pencil aria-hidden data-icon="inline-start" />
						{o.booked ? "Edit details" : "Edit draft"}
					</Button>
					{o.booked && !o.hold && (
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
			</section>
			{fields.some((k) => o[k]) && (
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
					</h2>
					{o.wearer && !o.minor && !o.archived && (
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
				<h2>
					<History aria-hidden />
					Order history
				</h2>
				<ol className="order-events">
					{o.events.map((e) => (
						<li key={e.version}>
							<span>
								{actions[e.action]}
								{e.reason && ": " + e.reason}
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
