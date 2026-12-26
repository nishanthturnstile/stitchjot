import { Alert, AlertTitle } from "@/ui/alert";
import { Button } from "@/ui/button";
import { Notes } from "../Notes";
import { Summary } from "../Detail";
import { Pieces } from "../Pieces";
import { jobFor, formatDay, type Piece, type Order } from "../model";

export function Compare({
	latest,
	canApply,
	cancel,
}: {
	latest: Order;
	canApply: boolean;
	cancel: () => void;
}) {
	return (
		<Alert tabIndex={-1}>
			<AlertTitle>Changed elsewhere. Compare before saving.</AlertTitle>
			<div className="job-compare">
				<h2>Saved · {latest.booked ? "Booked" : "Draft"}</h2>
				{latest.items.map((i, n) => (
					<div key={i.item} className="job-review">
						{latest.items.length > 1 && <strong>Item {n + 1}</strong>}
						<Summary
							data={{ ...latest, ...i }}
							{...latest}
							name={i.name}
							mode="compare"
							order={jobFor(latest, i)}
						/>
						<Notes data={{ ...latest, ...i }} />
					</div>
				))}
			</div>
			<p>
				{canApply
					? "Your edits are below. Fields you left alone now show the saved values. Review before confirming."
					: "The saved order changed. Check your edits below, then reopen the saved order to avoid replacing another piece."}
			</p>
			<Button variant="outline" onClick={cancel}>
				Use saved details
			</Button>
		</Alert>
	);
}
export function Review({
	items,
	booking,
	contact,
	wearerName,
	adding,
	current,
	family,
	phone,
	edit,
}: {
	edit: (index: number) => void;
	items: Piece[];
	booking: string;
	contact: string;
	wearerName: (i: Piece) => string;
	adding: boolean;
	current: Order | undefined;
	family: string;
	phone: string;
}) {
	if (items.length > 1)
		return (
			<>
				<div className="review-contact">
					<strong>Contact · {family}</strong>
					<span>{phone}</span>
					<span>Booking date · {formatDay(booking)}</span>
				</div>
				<p className="client-hint">
					{adding
						? "Check the new work and any changes to existing promises."
						: "Check each wearer and date before promising delivery."}{" "}
					Select an item to edit it.
				</p>
				<Pieces
					items={items}
					booked={!!current?.booked}
					choose={edit}
					name={wearerName}
					hold={(n) => current?.items[n]?.hold}
					review
				/>
			</>
		);
	const first = items[0]!;
	const data = { ...first, booking, contact };
	return (
		<div className="job-review">
			{first.quantity > 1 && (
				<strong>{first.quantity} identical pieces · one delivery date</strong>
			)}
			<Summary
				data={data}
				mode="review"
				name={wearerName(first)}
				family={family}
				phone={phone}
			/>
			<Notes data={data} />
		</div>
	);
}
