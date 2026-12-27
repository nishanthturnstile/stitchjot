import { useForm, useStore } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { Field, FieldError, FieldLabel } from "@/ui/field";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { caption, formatDay, services, type Order, type Write } from "../model";
import { balanceLabel, totals } from "../payment/ledger";
import { estimateFor, maxPaise, paise, rupees } from "../quote/pricing";
import {
	canDeliver,
	canRecordProgress,
	cancellationInput,
	cancellationMoney,
	closed,
	dispositions,
	finishing,
	nextSteps,
	progressInput,
	stepLabel,
	type Cancellation,
	type Step,
} from "./model";

type ReviewField = "reason" | "fee" | "disposition" | `check-${number}`;

export type ProgressTask = Step | "deliver" | "cancel" | "repair";

const taskLabel = {
	...stepLabel,
	deliver: "Review handover",
	cancel: "Review cancellation",
	repair: "Start a linked repair",
};
const confirmLabel = {
	...stepLabel,
	stitch: "Save stitching",
	trial: "Save trial",
	ready: "Mark ready",
	deliver: "Confirm handover",
	cancel: "Confirm cancellation",
	repair: "Create repair draft",
};

export function ProgressEditor({
	initial,
	current,
	item,
	task,
	save,
	cancel,
}: {
	initial: Order;
	current: Order | undefined;
	item: string;
	task: ProgressTask;
	save: (write: Write) => void;
	cancel: () => void;
}) {
	const [order, setOrder] = useState(initial);
	const piece = order.items.find((i) => i.item === item)!;
	const ready = order.items.filter(canDeliver);
	const form = useForm({
		defaultValues: {
			handedOver: [] as string[],
			reason: "",
			checks: finishing.map(() => ""),
			fee: "0",
			disposition: (totals(order.money).cash > 0n ? "" : "No deposit") as
				| ""
				| Cancellation["disposition"],
		},
		onSubmit: () => send(),
	});
	const { handedOver, reason, checks, fee, disposition } = useStore(
		form.store,
		(s) => s.values,
	);
	const [errors, setErrors] = useState<Partial<Record<ReviewField, string>>>(
		{},
	);
	const heading = useRef<HTMLHeadingElement>(null);
	const formElement = useRef<HTMLFormElement>(null);
	const amount = paise(fee);
	const money = totals(order.money);
	const after =
		task === "cancel" && amount !== null
			? cancellationMoney(order, piece, amount)
			: null;
	const applicable =
		task === "deliver"
			? ready.length > 0
			: task === "cancel"
				? !closed(piece)
				: task === "repair"
					? piece.progress === "Delivered"
					: nextSteps(
							piece,
							services.some((job) => job === piece.job),
						).includes(task);
	const allowed =
		applicable &&
		(task === "repair"
			? order.booked && !order.archived
			: canRecordProgress(order));
	const stale = !!current && current.version !== order.version;
	const outstanding = order.items.flatMap((i) =>
		i.articles
			.filter((a) => a.owner && !a.returned)
			.map((a) => ({
				id: a.id,
				tag: a.tag || a.kind,
				position: i.position,
				owner: order.owners.find((person) => person.id === a.owner)?.name,
			})),
	);
	const chosen = ready.filter((i) => handedOver.includes(i.item));
	function showErrors(next: typeof errors) {
		setErrors(next);
		const field = Object.keys(next)[0];
		if (field)
			requestAnimationFrame(() =>
				formElement.current
					?.querySelector<HTMLElement>("#progress-" + field)
					?.focus(),
			);
	}
	function fieldAttrs(field: ReviewField) {
		return {
			id: "progress-" + field,
			"aria-invalid": !!errors[field],
			"aria-describedby": errors[field] ? "progress-error-" + field : undefined,
			onInput: () => {
				if (!errors[field]) return;
				setErrors(({ [field]: _cleared, ...other }) => other);
			},
		};
	}
	function fieldError(field: ReviewField) {
		return (
			errors[field] && (
				<FieldError id={"progress-error-" + field}>{errors[field]}</FieldError>
			)
		);
	}

	function send() {
		if (!allowed || stale || !current) return;
		const key = {
			id: order.id,
			version: order.version,
			command: crypto.randomUUID(),
		};
		if (task === "deliver") {
			if (!chosen.length) return;
			save({ ...key, op: "deliver", pieces: chosen.map((i) => i.item) });
		} else if (task === "repair") {
			save({ ...key, op: "repair", item });
		} else if (task === "cancel") {
			const input = cancellationInput.safeParse({ reason, fee, disposition });
			if (!input.success || !after || after.charges > maxPaise) {
				const next: typeof errors = {};
				if (!input.success) {
					for (const issue of input.error.issues) {
						if (issue.path[0] === "reason")
							next.reason = "Enter a cancellation reason.";
						if (issue.path[0] === "fee")
							next.fee =
								"Enter a fee in rupees with up to two decimal places. Use 0 for no fee.";
						if (issue.path[0] === "disposition")
							next.disposition = "Choose how to handle the deposit.";
					}
				}
				if (after && after.charges > maxPaise)
					next.fee = "This fee would take the order above the supported total.";
				return showErrors(next);
			}
			save({ ...key, op: "cancel", item, cancellation: input.data });
		} else {
			const input = progressInput.safeParse(
				task === "ready"
					? { step: task, checks }
					: task === "restitch" || task === "retry-trial"
						? { step: task, reason }
						: { step: task },
			);
			if (!input.success) {
				if (task !== "ready")
					return showErrors({
						reason: "Enter a reason for returning this piece.",
					});
				return showErrors(
					Object.fromEntries(
						checks.flatMap((value, n) =>
							value
								? []
								: [[`check-${n}`, "Choose Checked or Not applicable."]],
						),
					),
				);
			}
			save({ ...key, op: "progress", item, progress: input.data });
		}
	}

	return (
		<form
			className="client-paper job-form progress-review"
			ref={formElement}
			onSubmit={(e) => {
				e.preventDefault();
				void form.handleSubmit();
			}}
		>
			<h1 ref={heading} tabIndex={-1}>
				{taskLabel[task]}
			</h1>
			<p className="client-hint">
				{task === "deliver"
					? order.family + "’s order"
					: "Item " +
						piece.position +
						" · " +
						caption(piece) +
						" for " +
						piece.name}
				{" · "}
				{formatDay(order.today)}
			</p>
			{stale && (
				<div className="job-notice" role="status">
					<p>
						The order changed. Load the saved details and review the action
						again.
					</p>
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							setOrder(current);
							form.setFieldValue("handedOver", []);
							const hasCash = totals(current.money).cash > 0n;
							form.setFieldValue(
								"disposition",
								hasCash && money.cash > 0n
									? disposition
									: hasCash
										? ""
										: "No deposit",
							);
							setErrors({});
							requestAnimationFrame(() => heading.current?.focus());
						}}
					>
						Review saved order
					</Button>
				</div>
			)}
			{!allowed && (
				<p role="alert">
					{task === "deliver"
						? "No pieces are ready for handover. Go back to check their current stages."
						: task === "cancel" && closed(piece)
							? "This piece is already closed. Go back to view its history."
							: piece.hold
								? "Resume this piece before recording more progress."
								: "Go back and check the saved stage and booking date before continuing."}
				</p>
			)}
			{task === "deliver" && (
				<fieldset className="progress-fields">
					<legend>Ready pieces being collected</legend>
					<p className="client-hint" role="status">
						{chosen.length
							? `${chosen.length} selected`
							: "Select the pieces the customer is collecting."}
					</p>
					{ready.map((i) => (
						<label
							key={i.item}
							className="progress-choice"
							data-selected={handedOver.includes(i.item)}
						>
							<input
								type="checkbox"
								checked={handedOver.includes(i.item)}
								onChange={(e) =>
									form.setFieldValue(
										"handedOver",
										e.target.checked
											? [...handedOver, i.item]
											: handedOver.filter((id) => id !== i.item),
									)
								}
							/>
							<span>
								Item {i.position} · {caption(i)} for {i.name}
							</span>
						</label>
					))}
				</fieldset>
			)}
			{task === "ready" && (
				<fieldset className="progress-fields">
					<legend>Finishing checks</legend>
					{finishing.map((label, n) => (
						<Field key={label} data-invalid={!!errors[`check-${n}`]}>
							<FieldLabel htmlFor={"progress-check-" + n}>{label}</FieldLabel>
							<select
								{...fieldAttrs(`check-${n}`)}
								className="progress-select"
								value={checks[n]}
								onChange={(e) =>
									form.setFieldValue(
										"checks",
										checks.map((previous, i) =>
											i === n ? e.target.value : previous,
										),
									)
								}
							>
								<option value="">Choose</option>
								<option>Checked</option>
								<option>Not applicable</option>
							</select>
							{fieldError(`check-${n}`)}
						</Field>
					))}
				</fieldset>
			)}
			{(task === "cancel" || task === "restitch" || task === "retry-trial") && (
				<Field data-invalid={!!errors.reason}>
					<FieldLabel htmlFor="progress-reason">
						{task === "cancel"
							? "Cancellation reason"
							: "Reason for returning this piece"}
					</FieldLabel>
					<textarea
						{...fieldAttrs("reason")}
						rows={3}
						className="progress-select"
						maxLength={500}
						value={reason}
						onChange={(e) => form.setFieldValue("reason", e.target.value)}
					/>
					{fieldError("reason")}
				</Field>
			)}
			{task === "cancel" && (
				<>
					<Field data-invalid={!!errors.fee}>
						<FieldLabel htmlFor="progress-fee">
							Agreed retained fee (₹)
						</FieldLabel>
						<Input
							{...fieldAttrs("fee")}
							inputMode="decimal"
							maxLength={20}
							value={fee}
							onChange={(e) => form.setFieldValue("fee", e.target.value)}
						/>
						{fieldError("fee")}
					</Field>
					<Field data-invalid={!!errors.disposition}>
						<FieldLabel htmlFor="progress-disposition">
							Deposit disposition
						</FieldLabel>
						<select
							{...fieldAttrs("disposition")}
							className="progress-select"
							value={disposition}
							onChange={(e) =>
								form.setFieldValue(
									"disposition",
									e.target.value as Cancellation["disposition"],
								)
							}
						>
							{money.cash > 0n && <option value="">Choose disposition</option>}
							{(money.cash > 0n
								? dispositions.slice(1)
								: dispositions.slice(0, 1)
							).map((d) => (
								<option key={d}>{d}</option>
							))}
						</select>
						{fieldError("disposition")}
					</Field>
					<dl className="job-calendar progress-balance">
						<div>
							<dt>Active agreed work</dt>
							<dd>
								{money.charges === null
									? "Price pending"
									: rupees(money.charges)}
							</dd>
						</div>
						<div>
							<dt>Remove this piece’s share</dt>
							<dd>{rupees(piece.agreed ?? "0")}</dd>
						</div>
						<div>
							<dt>Net cash received</dt>
							<dd>{rupees(money.cash)}</dd>
						</div>
						<div>
							<dt>Balance after cancellation</dt>
							<dd>
								{after && after.charges <= maxPaise
									? balanceLabel(after)
									: "Check the fee"}
							</dd>
						</div>
					</dl>
					<p className="client-hint">
						Record any actual refund or credit under Money after saving.
					</p>
					{estimateFor(order, piece.item) && (
						<p className="client-hint">
							Cancelling will close the saved estimate for this work. You can
							quote any remaining pieces again.
						</p>
					)}
				</>
			)}
			{task === "deliver" && (
				<p>{balanceLabel(money)} · Payments are recorded separately.</p>
			)}
			{(task === "deliver" || task === "cancel" || task === "ready") && (
				<section>
					<h2>Property to return</h2>
					{outstanding.length ? (
						<>
							<ul>
								{outstanding.map((a) => (
									<li key={a.id}>
										Item {a.position} · {a.tag}
										{a.owner && " · " + a.owner}
									</li>
								))}
							</ul>
							<p className="client-hint">
								Record the actual return under Customer property.
							</p>
						</>
					) : (
						<p className="client-hint">No customer property awaiting return.</p>
					)}
				</section>
			)}
			{task === "repair" && (
				<p>
					Save a new alteration draft for {piece.name}. You can set the promised
					date and price on the repair order.
				</p>
			)}
			<div className="client-actions client-footer job-actions">
				<Button type="button" variant="outline" onClick={cancel}>
					Back
				</Button>
				<Button
					type="submit"
					variant={task === "cancel" ? "destructive" : "default"}
					disabled={
						!allowed ||
						stale ||
						!current ||
						(task === "deliver" && !chosen.length)
					}
				>
					{confirmLabel[task]}
				</Button>
			</div>
		</form>
	);
}
