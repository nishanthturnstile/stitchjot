import { focusWhenVisible } from "@/ui/viewport";
import { useForm, useStore } from "@tanstack/react-form";
import {
	useRef,
	useState,
	useLayoutEffect,
	useImperativeHandle,
	type Ref,
} from "react";
import { Plus, ChevronDown, LockKeyhole, Pencil } from "lucide-react";
import { Button } from "@/ui/button";
import { Alert, AlertTitle } from "@/ui/alert";
import { FieldGroup } from "@/ui/field";
import { title, type Item, type Order, type Write } from "../model";
import {
	initialQuote,
	identity,
	targets,
	Totals,
	Breakdown,
	Shares,
	Amount,
	History,
	ChargeRow,
	type Scope,
} from "./Breakdown";
import {
	addedAfterBooking,
	calculate,
	categories,
	decimal,
	evenShares,
	material,
	rupees,
	type Line,
	type Quote,
} from "./pricing";
import { Control, useRates } from "./Rates";
import { Charge } from "./Charge";

function QuotedWork({
	item,
	withinSet = false,
}: {
	item: Item;
	withinSet?: boolean;
}) {
	return (
		<div>
			<strong>{identity(item, withinSet)}</strong>
			{item.design && <p className="client-hint">Design · {item.design}</p>}
			{item.cloth && <p className="client-hint">Cloth · {item.cloth}</p>}
		</div>
	);
}

export function QuoteEditor({
	backStep,
	order,
	selected,
	scope,
	cancel,
	save,
	mark,
	latest,
	zone,
}: {
	backStep: Ref<() => boolean>;
	order: Order;
	selected: number;
	scope: Scope;
	cancel: () => void;
	save: (q: Write, index: number) => void;
	mark: () => void;
	latest: Order | undefined;
	zone: string;
}) {
	const rates = useRates();
	const [initial] = useState(() => initialQuote(order, selected, scope));
	const form = useForm({ defaultValues: { quote: initial } });
	const v = useStore(form.store, (s) => s.values.quote);
	const [review, setReview] = useState(false);
	const [check, setCheck] = useState<"save" | "review">();
	const [active, select] = useState(() =>
		Math.max(
			0,
			initial.lines.findIndex(
				(l) => !l.rate && !l.override && l.supplier !== "Customer",
			),
		),
	);
	const [details, expand] = useState(!!initial.lines[active]?.override);
	const [adding, add] = useState(false);
	const [adjusting, adjust] = useState(!!(v.discount || v.final || v.reason));
	const [focusRequest, requestFocus] = useState<{ id: string }>();
	const focusField = (id: string) => requestFocus({ id });
	const heading = useRef<HTMLHeadingElement>(null);
	const group = initial.replaces
		? order.items.filter((i) => initial.shares.some((s) => s.item === i.item))
		: targets(order, selected, scope);
	const cancelled = group.some((i) => i.progress === "Cancelled");
	const item = order.items[selected]!;
	const set = scope === "set",
		extra = scope === "extra";
	const already = order.items.reduce((s, i) => s + BigInt(i.agreed ?? 0), 0n);
	const result = calculate(v, check === "review", already);
	const errors = check ? result.errors : {};
	const added = extra || addedAfterBooking(order, group);
	const remaining =
		result.total === null ? null : result.total - result.assigned;
	const completeShares = remaining === 0n && !result.shares.includes(null);
	const unfinished = order.items.some(
		(i) => i.agreed === null && !group.includes(i),
	);
	const adjusted = !!(v.discount || v.final || v.reason);
	const action = extra
		? "Additional work"
		: set
			? "Quote Set " + item.setNo
			: v.replaces
				? "Edit estimate"
				: "Quote item";
	function patch(fields: Partial<Quote>) {
		mark();
		form.setFieldValue("quote", { ...v, ...fields });
	}
	useLayoutEffect(() => {
		window.scrollTo(0, 0);
		return focusWhenVisible(() => heading.current?.focus());
	}, [review]);
	// Focus as the new fields mount. A deferred frame can steal the next
	// keystroke from a field the tailor has already started editing.
	useLayoutEffect(() => {
		if (!focusRequest) return;
		const el = document.getElementById(focusRequest.id);
		el?.focus({ preventScroll: true });
		el?.scrollIntoView({ block: "center", behavior: "instant" });
	}, [focusRequest]);
	function openCharge(n: number, field?: string) {
		setReview(false);
		select(n);
		add(false);
		const l = v.lines[n]!;
		expand(!!field || !!l.override);
		focusField(
			field ??
				"line-" +
					n +
					"-" +
					(l.supplier === "Customer" || (material(l.category) && !l.supplier)
						? "supplier"
						: "rate"),
		);
	}
	function jump(id: string) {
		const match = /^line-(\d+)-/.exec(id);
		if (match) {
			openCharge(Number(match[1]), id);
			return;
		}
		if (["discount", "final", "reason"].includes(id)) adjust(true);
		setReview(false);
		focusField(id === "shares" ? "share-0" : id);
	}
	function submit(intent: "save" | "review" | "confirm") {
		if (cancelled) return;
		if (latest) return;
		const mode = intent === "save" ? "save" : "review";
		setCheck(mode);
		if (Object.keys(calculate(v, mode === "review", already).errors).length) {
			focusField("quote-errors");
			return;
		}
		if (intent === "review") {
			add(false);
			setReview(true);
			return;
		}
		save(
			{
				op: intent === "save" ? "estimate" : "confirm",
				id: order.id,
				version: order.version,
				command: crypto.randomUUID(),
				quote: v,
			},
			selected,
		);
	}
	function append(category: Line["category"]) {
		const index = v.lines.length;
		patch({
			lines: [
				...v.lines,
				{
					category,
					description: "",
					supplier: "",
					unit: "piece",
					quantity: "1",
					rate: "",
					override: "",
				},
			],
		});
		add(false);
		select(index);
		expand(false);
		focusField(
			"line-" +
				index +
				"-" +
				(extra
					? "description"
					: material(category)
						? "supplier"
						: category === "Other charges"
							? "description"
							: "rate"),
		);
	}
	function remove(n: number) {
		const l = v.lines[n]!;
		if (
			(l.rate || l.override || l.description || l.supplier) &&
			!confirm(
				"Remove this " +
					l.category.toLowerCase() +
					" charge from the estimate?",
			)
		)
			return;
		patch({ lines: v.lines.filter((_, i) => i !== n) });
		select(Math.max(0, n - 1));
		expand(false);
		focusField("lines");
	}
	const field = (key: "discount" | "final" | "reason", label: string) => (
		<Control
			id={key}
			label={label}
			value={v[key]}
			numeric={key !== "reason"}
			max={key === "reason" ? 500 : 24}
			error={errors[key]}
			change={(s) => patch({ [key]: s })}
		/>
	);
	useImperativeHandle(backStep, () => () => {
		if (review) setReview(false);
		else if (adding) {
			add(false);
			focusField("lines");
		} else return false;
		return true;
	});
	return (
		<div className="client-paper quote-editor">
			<div className="client-bar">
				<h1 ref={heading} tabIndex={-1}>
					{review ? "Review agreement" : action}
				</h1>
				{!review && (
					<Button variant="ghost" onClick={cancel}>
						Cancel
					</Button>
				)}
			</div>
			<div className="quote-context">
				{group.map((i) => (
					<QuotedWork key={i.item} item={i} withinSet={set} />
				))}
				<p className="client-hint">
					Contact · {order.family} · {order.booked ? "Booked" : "Draft"}
					{added && " · Added after booking"}
				</p>
				{extra && (
					<p>
						Already agreed for this item <strong>{rupees(item.agreed!)}</strong>
						. Only add the new charge here.
					</p>
				)}
				{set && <p>One price covers all {group.length} pieces.</p>}
				{!set && item.setNo && !extra && (
					<p>
						Only this piece is included. The rest of the set will need separate
						prices.
					</p>
				)}
			</div>
			{latest && (
				<Alert>
					<AlertTitle>Saved order · revision {latest.version}</AlertTitle>
					{latest.items.map((i) => (
						<QuotedWork key={i.item} item={i} />
					))}
					{latest.prices.map((p) => (
						<History key={p.id} order={latest} price={p} zone={zone} />
					))}
					<p>
						Your entry is below. Reopen the saved order before quoting again.
					</p>
					<Button variant="outline" onClick={cancel}>
						Use saved order
					</Button>
				</Alert>
			)}
			{review ? (
				<div className="quote-stack">
					<Breakdown quote={v} edit={openCharge} />
					{adjusted && (
						<Button
							variant="link"
							onClick={() => jump(v.final ? "final" : "discount")}
						>
							<Pencil aria-hidden data-icon="inline-start" />
							Edit discount or final price
						</Button>
					)}
					{set && (
						<>
							<div className="client-bar">
								<h2>Included in this price</h2>
								<Button variant="link" onClick={() => jump("shares")}>
									Edit shares
								</Button>
							</div>
							<Shares order={order} quote={v} />
						</>
					)}
					{(unfinished || order.items.some((i) => i.agreed !== null)) && (
						<Amount
							label={
								unfinished
									? "Order so far with this price"
									: "Order total with this price"
							}
							value={already + result.total!}
						/>
					)}
					<p className="quote-lock">
						<LockKeyhole aria-hidden />
						Confirm only if the customer agrees. The price and breakdown become
						permanent. No payment is recorded.
					</p>
					<div className="client-actions quote-review-actions">
						<Button variant="outline" onClick={() => setReview(false)}>
							Back to estimate
						</Button>
						<Button
							disabled={!!latest}
							onClick={(event) => {
								// A second tap on Review can land here after the layout changes.
								if (event.detail <= 1) submit("confirm");
							}}
						>
							Confirm price
						</Button>
					</div>
				</div>
			) : (
				<div className="client-editor">
					{Object.keys(errors).length > 0 && (
						<Alert
							id="quote-errors"
							tabIndex={-1}
							variant="destructive"
							aria-label="Check the estimate"
						>
							<AlertTitle>Check the estimate</AlertTitle>
							{Object.entries(errors).map(([id, message]) => (
								<Button variant="link" key={id} onClick={() => jump(id)}>
									{id.startsWith("line-")
										? "Charge " + (Number(id.split("-")[1]) + 1) + " · "
										: ""}
									{message}
								</Button>
							))}
						</Alert>
					)}
					<div className="charge-list">
						{v.lines.map((line, i) =>
							i !== active ? (
								<ChargeRow
									key={i}
									index={i}
									line={line}
									result={result.lines[i]!}
									edit={openCharge}
									problem={Object.keys(errors).some((k) =>
										k.startsWith("line-" + i + "-"),
									)}
								/>
							) : (
								<Charge
									key={"active-" + i}
									focusField={focusField}
									index={i}
									line={line}
									result={result.lines[i]!}
									errors={errors}
									extra={extra}
									quantity={set || extra ? 1 : item.quantity}
									change={(fields) =>
										patch({
											lines: v.lines.map((l, n) =>
												n === i ? { ...l, ...fields } : l,
											),
										})
									}
									remove={() => remove(i)}
									details={details}
									expand={expand}
									standalone={v.lines.length === 1}
									rates={rates}
									originalName={
										set ? "Set " + item.setNo : extra ? "" : title(item)
									}
								/>
							),
						)}
					</div>
					<div className="quote-stack quote-extras">
						<div className="client-actions">
							<Button
								variant="outline"
								id="lines"
								aria-expanded={adding}
								aria-disabled={v.lines.length >= 60}
								onClick={() => {
									if (v.lines.length < 60) {
										add(!adding);
										if (!adding) focusField("first-charge");
									}
								}}
							>
								<Plus aria-hidden data-icon="inline-start" />
								{adding ? "Close choices" : "Add charge"}
							</Button>
							{!adjusting && (
								<Button
									variant="link"
									id="show-adjust"
									aria-expanded={false}
									onClick={() => {
										adjust(true);
										add(false);
										focusField("discount");
									}}
								>
									Discount or final price
								</Button>
							)}
						</div>
						{v.lines.length >= 60 && <p>Limit of 60 charges per quote.</p>}
						{adding && (
							<div
								className="charge-menu"
								role="group"
								aria-label="Choose a charge"
							>
								{categories.map((category) => (
									<Button
										variant="ghost"
										id={category === categories[0] ? "first-charge" : undefined}
										key={category}
										onClick={() => append(category)}
									>
										{category}
									</Button>
								))}
							</div>
						)}
						{adjusting && (
							<>
								<Button
									variant="link"
									aria-expanded={adjusting}
									onClick={() => {
										adjust(false);
										focusField("show-adjust");
									}}
								>
									<ChevronDown data-icon="inline-start" aria-hidden />
									Discount or final price
								</Button>
								<FieldGroup className="quote-fields">
									{field("discount", "Discount (₹)")}
									{field("final", "Negotiated price (₹)")}
								</FieldGroup>
								<p className="client-hint">
									A negotiated price replaces the total after discount.
								</p>
								{(v.final || v.reason) &&
									field("reason", "Reason for final price")}
							</>
						)}
						{adjusted && <Totals compact quote={v} />}
					</div>
					{set && (
						<div className="quote-stack quote-set">
							<h2>Divide the set price</h2>
							<p>
								Give each piece a share so you can finish them separately. The
								customer is charged just once.
							</p>
							<Button
								variant="outline"
								disabled={result.total === null}
								onClick={() => {
									if (
										v.shares.some((s) => s.amount) &&
										!confirm(
											"Replace the amounts you entered with equal shares?",
										)
									)
										return;
									const amounts = evenShares(result.total!, group.length);
									patch({
										shares: v.shares.map((s, n) => ({
											...s,
											amount: decimal(amounts[n]!),
										})),
									});
								}}
							>
								Divide equally
							</Button>
							{group.map((t, n) => (
								<Control
									id={"share-" + n}
									label={identity(t, true) + " · Share (₹)"}
									key={t.item}
									value={v.shares[n]!.amount}
									numeric
									error={errors["share-" + n]}
									change={(s) =>
										patch({
											shares: v.shares.map((a, j) =>
												j === n ? { ...a, amount: s } : a,
											),
										})
									}
								/>
							))}
							<strong
								role="status"
								className="share-check"
								data-complete={completeShares}
							>
								{remaining === null
									? "Enter the set price above."
									: completeShares
										? "All " +
											rupees(result.total!) +
											" divided between the pieces."
										: remaining < 0n
											? rupees(-remaining) + " over the set price"
											: remaining === 0n
												? "Enter 0 for any included piece."
												: rupees(remaining) + " left to divide"}
							</strong>
							{errors.shares && (
								<p className="text-destructive">{errors.shares}</p>
							)}
						</div>
					)}
					{!order.booked && (
						<p className="client-hint">
							Book the order separately before confirming this price.
						</p>
					)}
					{cancelled && (
						<p className="client-hint">
							Discard this estimate before quoting the remaining work. The
							previous estimate stays in the saved pricing records.
						</p>
					)}
					{v.replaces && (
						<Button
							variant="ghost"
							disabled={!!latest}
							onClick={() => {
								if (
									confirm(
										"Discard this saved estimate and any unsaved changes?",
									)
								)
									save(
										{
											op: "discard",
											id: order.id,
											version: order.version,
											command: crypto.randomUUID(),
											estimate: v.replaces!,
										},
										selected,
									);
							}}
						>
							Discard estimate
						</Button>
					)}
					<div className="client-footer job-actions quote-footer">
						<div aria-live="polite" aria-atomic="true">
							<Amount
								label={
									extra ? "Extra charge" : set ? "Set estimate" : "Estimate"
								}
								value={result.total}
								strong
							/>
						</div>
						<div className="client-actions">
							{form.state.isDirty && <span role="status">Unsaved changes</span>}
							<Button
								variant={order.booked ? "outline" : "default"}
								disabled={!!latest || cancelled}
								onClick={() => submit("save")}
							>
								Save estimate
							</Button>
							{order.booked && (
								<Button
									disabled={!!latest || cancelled}
									onClick={() => submit("review")}
								>
									Review price
								</Button>
							)}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
