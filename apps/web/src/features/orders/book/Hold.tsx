import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { formatDay, reason, caption, type Job } from "../model";
export function Hold({
	itemNumber,
	order,
	cancel,
	save,
	locked,
}: {
	order: Job;
	itemNumber: number | undefined;
	cancel: () => void;
	save: (reason: string) => void;
	locked: boolean;
}) {
	const [error, show] = useState("");
	const form = useForm({
		defaultValues: { reason: "" },
		onSubmit: ({ value }) => {
			const parsed = reason.safeParse(value.reason);
			if (parsed.success) save(parsed.data);
			else {
				show("Enter a reason for the hold.");
				document.getElementById("reason")?.focus();
			}
		},
	});
	return (
		<div className="client-paper">
			<h1 tabIndex={-1}>Put work on hold</h1>
			<div className="job-notice">
				<div>
					<strong>
						{itemNumber && "Item " + itemNumber + " · "}
						{caption(order)} for {order.name}
					</strong>
					{order.design && <p>{order.design}</p>}
					<p>Delivery stays booked for {formatDay(order.delivery)}.</p>
					{order.quantity > 1 ? (
						<p>
							This pauses all {order.quantity} pieces. Split first to pause just
							one.
						</p>
					) : (
						itemNumber && (
							<p>Only this item will pause. Other items keep their dates.</p>
						)
					)}
				</div>
			</div>
			<form
				className="client-editor"
				onSubmit={(e) => {
					e.preventDefault();
					void form.handleSubmit();
				}}
			>
				<form.Field name="reason">
					{(f) => (
						<Field data-invalid={!!error}>
							<FieldLabel htmlFor="reason">Reason for hold</FieldLabel>
							<textarea
								id="reason"
								disabled={locked}
								rows={3}
								maxLength={500}
								value={f.state.value}
								placeholder="What are you waiting for?"
								onChange={(e) => {
									show("");
									f.handleChange(e.target.value);
								}}
								aria-invalid={!!error}
								aria-describedby={error ? "hold-error" : undefined}
							/>
							{error && <FieldError id="hold-error">{error}</FieldError>}
						</Field>
					)}
				</form.Field>
				<div className="client-actions client-footer job-actions">
					<Button
						type="button"
						variant="outline"
						disabled={locked}
						onClick={cancel}
					>
						Cancel
					</Button>
					<Button type="submit" disabled={locked}>
						Confirm hold
					</Button>
				</div>
			</form>
		</div>
	);
}
