import { focusWhenVisible } from "@/ui/viewport";
import { Check } from "lucide-react";
import { useForm, useStore } from "@tanstack/react-form";
import {
	useLayoutEffect,
	useRef,
	useState,
	useImperativeHandle,
	type Ref,
} from "react";
import { Button } from "@/ui/button";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { Input } from "@/ui/input";
import { Control } from "../quote/Rates";
import { decimal, paise, rupees } from "../quote/pricing";
import { count, caption, formatDay, type Order, type Write } from "../model";
import {
	balanceLabel,
	paymentInput,
	project,
	remaining,
	totals,
	type PaymentInput,
} from "./ledger";
import { actions, Breakdown, entryText, type Action } from "./Money";

const descriptions = {
	receipt: "Record only money received. Check UPI in your own app.",
	refund:
		"Use this only for money you’ve already returned. To fix a typo, correct the entry in Payment history.",
	credit:
		"Reduce what the customer owes. No money moves and the agreed price stays the same.",
};
const confirmations = {
	receipt: "I received",
	refund: "I returned",
	credit: "Give credit of",
};
export function PaymentEditor({
	backStep,
	order,
	action,
	mark,
	cancel,
	save,
	latest,
	refreshFailed,
	refreshing,
	refresh,
}: {
	backStep: Ref<() => boolean>;
	order: Order;
	action: Action;
	mark: () => void;
	cancel: () => void;
	save: (q: Write) => void;
	latest: Order | undefined;
	refreshFailed: boolean;
	refreshing: boolean;
	refresh: () => void;
}) {
	const { kind, source } = action;
	const [review, setReview] = useState(false);
	// A second tap on Review can land on the newly rendered confirmation.
	const [armed, arm] = useState(false);
	useLayoutEffect(() => {
		arm(false);
		if (!review) return;
		const timer = window.setTimeout(() => arm(true), 400);
		return () => window.clearTimeout(timer);
	}, [review]);
	const [issues, report] = useState<Record<string, string>>({});
	const [base, setBase] = useState(order);
	const stale = latest && latest !== base;
	const day = base.today;
	const form = useForm({
		defaultValues: {
			kind,
			original: source?.id ?? null,
			amount: "",
			method: source?.method ?? "",
			day: source?.day ?? day,
			note: "",
		} as PaymentInput,
	});
	const v = useStore(form.store, (s) => s.values);
	const parsed = paymentInput.safeParse(v);
	const preview = parsed.success
		? project(base.money, base.payments, parsed.data, day)
		: null;
	const heading = useRef<HTMLHeadingElement>(null);
	const summary = useRef<HTMLDivElement>(null);
	const focusError = useRef(false);
	useLayoutEffect(() => {
		if (focusError.current) {
			summary.current?.focus();
			focusError.current = false;
		}
	}, [issues]);
	useLayoutEffect(() => {
		return focusWhenVisible(() => heading.current?.focus());
	}, [review, base]);
	function change(field: "method" | "amount" | "note" | "day", value: string) {
		mark();
		form.setFieldValue(field, value);
		if (issues[field]) {
			const next = { ...issues };
			delete next[field];
			report(next);
		}
	}
	function check() {
		if (refreshFailed || refreshing || stale) return;
		focusError.current = true;
		if (!parsed.success) {
			const errors: Record<string, string> = {};
			for (const i of parsed.error.issues)
				errors[String(i.path[0])] ??= i.message;
			report(errors);
		} else if (preview?.error)
			report({ [v.day > day ? "day" : "amount"]: preview.error });
		else {
			report({});
			setReview(true);
		}
	}
	const amount = rupees(paise(v.amount) ?? 0n);
	const correction = source && base.payments.find((p) => p.id === source.id);
	const current = totals(base.money);
	const left = correction ? remaining(correction, base.payments) : null;
	const shortcut =
		left ??
		(!current.incomplete &&
		current.balance !== null &&
		kind === "receipt" &&
		current.balance > 0n
			? current.balance
			: null);
	const work = base.items.map((i) => caption(i) + " for " + i.name);
	const residual =
		left !== null && preview?.result
			? rupees(left - (paise(v.amount) ?? 0n)) +
				" will remain on entry #" +
				source?.version
			: null;
	const same = base.payments.find(
		(p) =>
			!source &&
			!p.original &&
			p.day === v.day &&
			p.kind === kind &&
			p.method === v.method &&
			BigInt(p.amount) ===
				(kind === "refund" ? -1n : 1n) * (paise(v.amount) ?? 0n) &&
			remaining(p, base.payments) > 0n,
	);
	useImperativeHandle(backStep, () => () => {
		if (!review) return false;
		setReview(false);
		return true;
	});
	return (
		<div className="client-paper quote-editor money-editor">
			<h1 ref={heading} tabIndex={-1}>
				{review ? "Review entry" : source ? "Correct entry" : actions[kind]}
			</h1>
			<div className="quote-context">
				<strong>
					{base.family} · {base.phone}
				</strong>
				<p>
					Whole order #{base.id.slice(0, 8)} · Booked {formatDay(base.booking)}
				</p>
				{work.length > 1 ? (
					<details className="money-work">
						<summary>
							{count(base.items)} pieces ·{" "}
							{Array.from(new Set(base.items.map((i) => i.name)))
								.slice(0, 2)
								.join(", ")}{" "}
							· View all
						</summary>
						<ol>
							{work.map((line, i) => (
								<li key={base.items[i]!.item}>
									{i + 1}. {line}
								</li>
							))}
						</ol>
					</details>
				) : (
					<p>{work[0]}</p>
				)}
				<strong className="workshop-value">
					Now · {balanceLabel(current)}
				</strong>
			</div>
			{!review && !correction && base.payments[0] && (
				<p className="client-hint">
					Last entry · {entryText(base.payments[0])}
				</p>
			)}
			{correction ? (
				<div className="client-context">
					<strong>
						#{correction.version} · {entryText(correction)}
					</strong>
					{correction.note && <p>{correction.note}</p>}
					{base.payments
						.filter((p) => p.original === correction.id)
						.map((p) => (
							<p key={p.id}>
								Already corrected · #{p.version} · {entryText(p)} · {p.note}
							</p>
						))}
					<p>{rupees(left!)} left to correct. No money moves.</p>
					{left === 0n ? (
						<p role="alert">
							Already fully corrected. Cancel to check the payment history.
						</p>
					) : (
						!review && (
							<p>
								Enter how much to remove. To replace the amount, undo the full
								entry first, then record the right amount separately.
							</p>
						)
					)}
				</div>
			) : (
				!review && <p className="client-hint">{descriptions[kind]}</p>
			)}
			{stale && (
				<div className="client-context quote-stack" role="alert">
					<strong>
						Saved order changed · {latest.family} · {latest.phone}
					</strong>
					<p>
						{latest.items.map((i) => caption(i) + " for " + i.name).join(" · ")}
					</p>
					<Breakdown value={totals(latest.money)} />
					{latest.payments[0] && (
						<p>Last entry · {entryText(latest.payments[0])}</p>
					)}
					{latest.contact === base.contact && (
						<Button
							onClick={() => {
								setBase(latest);
								setReview(false);
								report({});
							}}
						>
							Review with saved details
						</Button>
					)}
				</div>
			)}
			{refreshFailed && (
				<div className="client-context quote-stack" role="alert">
					<p>Couldn’t check the latest order. Your entry is still here.</p>
					<Button onClick={refresh}>Retry refresh</Button>
				</div>
			)}
			{review && parsed.success && preview?.result ? (
				<div className="quote-stack">
					<div className="money-review">
						<strong>
							{source
								? "Correction · " +
									{
										receipt: "Reduce received",
										refund: "Reduce returned",
										credit: "Reduce credit",
									}[kind]
								: actions[kind]}{" "}
							· {amount}
						</strong>
						<p>
							{v.method || "No cash"} · {formatDay(v.day)}
						</p>
						{v.note && <p>{v.note}</p>}
					</div>
					{same && (
						<p className="client-context">
							Entry #{same.version} has the same amount, date and method.
							Confirm only if this is another entry.
						</p>
					)}
					{residual && <strong>{residual}</strong>}
					<h2>Preview · After this entry</h2>
					<Breakdown value={preview.result} />
					<p className="client-hint">
						This saves a record only. StitchJot never transfers money.
					</p>
					<div className="client-actions">
						<Button variant="outline" onClick={() => setReview(false)}>
							Back
						</Button>
						<Button
							disabled={!!stale || refreshFailed || refreshing || !armed}
							onClick={(event) => {
								if (event.detail > 1 || !armed) return;
								save({
									op: "payment",
									id: base.id,
									contact: base.contact,
									contactVersion: base.contactVersion,
									wearers: base.items.map(({ item, revision }) => ({
										item,
										revision,
									})),
									version: base.version,
									command: crypto.randomUUID(),
									payment: parsed.data,
								});
							}}
						>
							{source ? "Correct by" : confirmations[kind]} {amount}
						</Button>
					</div>
				</div>
			) : (
				<form
					noValidate
					className="client-editor"
					onSubmit={(e) => {
						e.preventDefault();
						check();
					}}
				>
					{Object.keys(issues).length > 0 && (
						<div
							tabIndex={-1}
							ref={summary}
							role="alert"
							className="client-context"
						>
							<strong>Check the entry</strong>
							{Object.entries(issues).map(([k, msg]) => (
								<Button
									key={k}
									variant="link"
									type="button"
									onClick={() => document.getElementById("pay-" + k)?.focus()}
								>
									{msg}
								</Button>
							))}
						</div>
					)}
					<div className="money-input">
						<Control
							id="pay-amount"
							label={source ? "Amount to undo (₹)" : "Amount (₹)"}
							value={v.amount}
							numeric
							error={issues.amount}
							change={(t) => change("amount", t)}
						/>
						{shortcut !== null && shortcut > 0n && (
							<Button
								type="button"
								variant="outline"
								onClick={() => change("amount", decimal(shortcut))}
							>
								{source ? "Undo all" : "Use balance"} {rupees(shortcut)}
							</Button>
						)}
					</div>
					{!source && kind !== "credit" && (
						<fieldset className="money-method">
							<legend>Payment method</legend>
							<div>
								{(["Cash", "UPI", "Other"] as const).map((method) => (
									<Button
										type="button"
										id={method === "Cash" ? "pay-method" : undefined}
										key={method}
										variant={method === v.method ? "default" : "outline"}
										aria-pressed={method === v.method}
										aria-describedby={
											issues.method ? "method-error" : undefined
										}
										onClick={() => change("method", method)}
									>
										{method === v.method && <Check aria-hidden />}
										{method}
									</Button>
								))}
							</div>
							{issues.method && (
								<FieldError id="method-error">{issues.method}</FieldError>
							)}
						</fieldset>
					)}
					<div className="quote-fields">
						{!source && (
							<Field data-invalid={!!issues.day}>
								<FieldLabel htmlFor="pay-day">Shop date</FieldLabel>
								<Input
									id="pay-day"
									type="date"
									max={day}
									value={v.day}
									onChange={(e) => change("day", e.target.value)}
									aria-invalid={!!issues.day}
									aria-describedby={issues.day ? "pay-day-error" : undefined}
								/>
								{issues.day && (
									<FieldError id="pay-day-error">{issues.day}</FieldError>
								)}
							</Field>
						)}
						<Control
							id="pay-note"
							label={
								source || kind !== "receipt" ? "Reason" : "Note (optional)"
							}
							value={v.note}
							max={500}
							error={issues.note}
							change={(t) => change("note", t)}
						/>
					</div>
					<p role="status" className="money-preview">
						{!stale && preview?.result && (
							<>
								Preview · {balanceLabel(preview.result)}
								{residual && <span className="block">{residual}</span>}
							</>
						)}
					</p>
					<div className="client-actions">
						<Button variant="outline" type="button" onClick={cancel}>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={!!stale || refreshFailed || refreshing || left === 0n}
						>
							Review entry
						</Button>
					</div>
				</form>
			)}
		</div>
	);
}
