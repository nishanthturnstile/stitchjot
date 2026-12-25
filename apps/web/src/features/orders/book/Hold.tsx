import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { formatDay, reason, title, type Order } from "../model";
export function Hold({
	order,
	cancel,
	save,
	locked,
}: {
	order: Order;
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
						{title(order)} for {order.name}
					</strong>
					<p>Delivery stays booked for {formatDay(order.delivery)}.</p>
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
