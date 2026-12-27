import { useForm, useStore } from "@tanstack/react-form";
import { useLayoutEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/ui/button";
import { Input } from "@/ui/input";
import { Link } from "@tanstack/react-router";
import { BasisEvidence } from "../../cuts/History";
import { SavedPhoto } from "../../clients/reference-photo/Photo";
import { units, type Unit } from "../../measurements/model";
import { formatDay, title, type Item, type Order, type Write } from "../model";
import { rupees } from "../quote/pricing";
import {
	causes,
	charges,
	directions,
	fittingAmount,
	fittingInput,
	signed,
	targets,
	type CutReference,
	type Fitting,
	type FittingBook,
} from "./model";

export type Task = "fitting" | "feedback" | "repeat";

function cutLabel(cut: CutReference) {
	return (
		(cut.prior ? "Re-cut " + cut.number : "First cut") +
		" · " +
		formatDay(cut.day) +
		" · " +
		cut.work
	);
}

function Record({
	row,
	book,
	active,
	edit,
	photo,
}: {
	row: Fitting;
	book: FittingBook;
	active: boolean;
	edit?: (() => void) | undefined;
	photo?: (() => void) | undefined;
}) {
	const fact = row.facts;
	const historicalCut = book.historicalRepairCuts.find(
		(cut) => cut.id === row.cut,
	);
	const cut =
		historicalCut ??
		[...book.cuts, ...book.originalCuts].find((cut) => cut.id === row.cut);
	const correct = historicalCut ? undefined : edit;
	return (
		<article
			aria-label={
				(fact.kind === "feedback" ? "Feedback" : "Fitting") +
				" · " +
				formatDay(row.day)
			}
			className="prep-row space-y-2"
		>
			<h3>
				{fact.kind === "feedback" ? "Handover feedback" : fact.area} ·{" "}
				{formatDay(row.day)}
			</h3>
			{!active && <p className="client-hint">Earlier revision</p>}
			{cut ? <p>{cutLabel(cut)}</p> : fact.kind === "fitting" && <p>Original cut unknown</p>}
			{historicalCut && (
				<p className="client-hint">Recorded cut belongs to a different garment.</p>
			)}
			{fact.kind === "fitting" && (
				<>
					<p>
						{fact.scope} · {fact.cause}
					</p>
					<p>Issue · {fact.issue}</p>
					{fact.direction !== "No change" && (
						<p>
							{fact.direction} ·{" "}
							{fittingAmount(Math.abs(fact.delta), fact.amount.unit)}
						</p>
					)}
					<p>Action · {fact.action}</p>
					<p>
						{fact.charge === "Included fix"
							? "Included fix"
							: fact.charge === "Agreed charge"
								? "Agreed charge · recorded under Price"
								: fact.charge === "To agree"
									? "Charge to agree"
									: "No fitting charge"}
					</p>
					{fact.fix && (
						<p className="client-hint">
							{fact.fix.until
								? "Free-fix period recorded through " +
									formatDay(fact.fix.until)
								: "Free-fix period was unset at recording."}
						</p>
					)}
					{fact.preference && (
						<p>Confirmed for repeat work · {targets[fact.preference.key]}</p>
					)}
				</>
			)}
			{fact.outcome && (
				<p>
					{fact.kind === "fitting" ? "Outcome · " : ""}
					{fact.outcome}
				</p>
			)}
			{row.photos.length > 0 && (
				<div className="client-actions">
					{row.photos.map((id) => (
						<SavedPhoto key={id} id={id} name="Fitting photo" />
					))}
				</div>
			)}
			{active && (correct || photo) && (
				<div className="client-actions">
					{correct && (
						<Button data-return={"correct-fitting-" + row.id} variant="outline" onClick={correct}>
							Correct record
						</Button>
					)}
					{photo && (
						<Button data-return={"fitting-photo-" + row.id} variant="outline" onClick={photo}>
							Add fitting photo
						</Button>
					)}
				</div>
			)}
		</article>
	);
}

export function FittingHistory({
	item,
	archived,
	start,
	photo,
}: {
	item: Item;
	archived: boolean;
	start?: ((task: Task, previous?: Fitting) => void) | undefined;
	photo?: ((id: string) => void) | undefined;
}) {
	const book = item.fittingBook;
	if (!book) return null;
	const { cuts, history, repeat } = book;
	const replaced = new Set(history.map((f) => f.replaces));
	const mayCorrect = !archived && item.progress !== "Cancelled";
	const mayFit =
		!archived &&
		item.progress !== "Cancelled" &&
		item.progress !== "Delivered" &&
		(cuts.length > 0 || !item.currentCut);
	const mayFeedback = !archived && item.progress === "Delivered";
	return (
		<section aria-label="Fittings and repeat work" className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
			<h2>Fittings and repeat work</h2>
			{repeat && (
				<p>
					Repeat source · {cutLabel(repeat)} ·{" "}
					<Link
						to="/orders"
						search={{ id: repeat.order, item: repeat.item }}
						preload={false}
						className={buttonVariants({ variant: "link" })}
					>
						View original garment
					</Link>
				</p>
			)}
			{book.fix && (
				<p className="client-hint">
					{book.fix.until
						? "Free-fix period through " +
							formatDay(book.fix.until) +
							" · handover " +
							formatDay(book.fix.handover)
						: "Free-fix period unset · handover " +
							formatDay(book.fix.handover)}
				</p>
			)}
			{start && !archived && (
				<div className="client-actions">
					{mayFit && (
						<Button
							data-return="fitting"
							variant="outline"
							onClick={() => start("fitting")}
						>
							Record fitting
						</Button>
					)}
					{mayFeedback && (
						<Button
							data-return="feedback"
							variant="outline"
							onClick={() => start("feedback")}
						>
							Record handover feedback
						</Button>
					)}
					{cuts.length > 0 && item.progress !== "Cancelled" && (
						<Button
							data-return="repeat"
							variant="outline"
							onClick={() => start("repeat")}
						>
							Like last time
						</Button>
					)}
				</div>
			)}
			{history.map((row) => (
				<Record
					key={row.id}
					row={row}
					book={book}
					active={!replaced.has(row.id)}
					edit={
						mayCorrect && start ? () => start(row.facts.kind, row) : undefined
					}
					photo={
						!archived && !item.minor && photo ? () => photo(row.id) : undefined
					}
				/>
			))}
		</section>
	);
}

export function FittingEditor({
	order,
	item,
	task,
	previous,
	unit,
	latest,
	save,
	mark,
	cancel,
	refresh,
}: {
	order: Order;
	item: Item;
	task: Task;
	previous?: Fitting | undefined;
	unit: Unit;
	latest: Order | undefined;
	save: (q: Write) => void;
	mark: () => void;
	cancel: () => void;
	refresh: () => Promise<unknown>;
}) {
	const book = item.fittingBook!;
	const prior = previous?.facts.kind === "fitting" ? previous.facts : undefined;
	const date = previous?.day ?? order.today;
	const [error, fail] = useState("");
	const alert = useRef<HTMLParagraphElement>(null);
	const form = useForm({
		defaultValues: {
			cut: previous?.cut ?? book.cuts[0]?.id ?? "",
			day: date,
			area: prior?.area ?? "",
			scope: prior?.scope ?? "",
			issue: prior?.issue ?? "",
			direction: prior?.direction ?? "No change",
			raw: prior?.amount.raw ?? "",
			unit: prior?.amount.unit ?? unit,
			cause: prior?.cause ?? "Other",
			action: prior?.action ?? "",
			outcome: previous?.facts.outcome ?? "",
			charge: prior?.charge ?? "None",
			quote: prior?.quote ?? "",
			reuse: (prior?.reuse ?? "") as string,
			copyDesign: false,
			copyFit: false,
		},
		onSubmit: ({ value }) => confirm(value),
	});
	const values = useStore(form.store, (state) => state.values);
	const stale = !!latest && latest.version !== order.version;
	const cuts = [...book.cuts, ...(task === "repeat" ? [] : book.originalCuts)];
	const chosen = cuts.find((c) => c.id === values.cut);
	const fix = prior ? prior.fix : book.fix;
	const sourceRows = book.history.filter(
		(row) => row.cut === chosen?.id || row.facts.kind === "feedback",
	);
	const mayReuse =
		task === "fitting" &&
		chosen?.item === item.item &&
		(values.cause === "Wearer preference" ||
			values.cause === "Pattern correction") &&
		values.direction !== "No change";
	const quotes = order.prices.filter(
		(p) =>
			p.state === "confirmed" &&
			(p.added || item.repairOf || book.cuts.length === 0) &&
			p.allocations.some((a) => a.active && a.item === item.item),
	);
	useLayoutEffect(() => {
		if (error) alert.current?.focus();
	}, [error]);
	function field<K extends keyof typeof values>(
		name: K,
		value: (typeof values)[K],
	) {
		mark();
		fail("");
		form.setFieldValue<keyof typeof values>(name, value);
	}
	function confirm(value: typeof values) {
		if (!latest || stale) return;
		const common = {
			id: order.id,
			version: order.version,
			item: item.item,
			command: crypto.randomUUID(),
		};
		if (task === "repeat") {
			if (!chosen)
				return fail("Choose the original cut before creating the draft.");
			return save({
				...common,
				op: "repeat",
				cut: chosen.id,
				design: value.copyDesign,
				fit: value.copyFit,
			});
		}
		const base = {
			cut: value.cut || null,
			day: value.day,
			replaces: previous?.id ?? null,
		};
		const parsed = fittingInput.safeParse(
			task === "feedback"
				? { ...base, kind: task, outcome: value.outcome }
				: {
						...base,
						kind: task,
						area: value.area,
						scope: value.scope,
						issue: value.issue,
						direction: value.direction,
						amount: { raw: value.raw, unit: value.unit },
						cause: value.cause,
						action: value.action,
						outcome: value.outcome,
						charge: value.charge,
						quote:
							value.charge === "Agreed charge" ? value.quote || null : null,
						reuse: mayReuse ? value.reuse || null : null,
					},
		);
		if (!parsed.success)
			return fail(
				task === "feedback"
					? "Enter the feedback and a valid date."
					: "Enter the fitting date, area, measurement scope, issue and action.",
			);
		const data = parsed.data;
		if (book.cuts.length && !chosen)
			return fail("Choose the actual cut being fitted.");
		if (
			data.day > order.today ||
			data.day <
				(chosen?.day && chosen.day > order.booking ? chosen.day : order.booking)
		)
			return fail("Use a fitting date between the recorded work and today.");
		if (
			data.kind === "fitting" &&
			(signed(data) === null || (data.reuse && !data.outcome))
		)
			return fail(
				"Check the amount and record the outcome before confirming an adjustment.",
			);
		if (
			data.kind === "fitting" &&
			data.charge === "Agreed charge" &&
			!data.quote
		)
			return fail("Choose the confirmed price for this fitting.");
		save({ ...common, op: "fitting", fitting: data });
	}

	return (
		<form
			className="client-paper job-form min-w-0 [overflow-wrap:anywhere] [&_select]:min-w-0 [&_select]:max-w-full"
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				void form.handleSubmit();
			}}
		>
			<h1 tabIndex={-1}>
				{previous
					? "Correct fitting record"
					: task === "repeat"
						? "Like last time"
						: task === "feedback"
							? "Record handover feedback"
							: "Record fitting"}
			</h1>
			<p>
				{title(item)} for {item.name} · Item {item.position}
			</p>
			{stale && (
				<p role="alert">
					The order changed. Go back, reopen the saved item and review before
					making this change.
				</p>
			)}
			{error && (
				<p role="alert" tabIndex={-1} ref={alert}>
					{error}
				</p>
			)}
			<div className="grid min-w-0 grid-cols-1 gap-3">
				{(cuts.length > 0 || task === "fitting") && (
					<label>
						{task === "repeat" ? "Original cut" : "Cut being fitted"}
						<select
							value={values.cut}
							disabled={!!previous}
							onChange={(e) => {
								field("cut", e.target.value);
								field("reuse", "");
							}}
						>
							<option value="">
								{book.cuts.length
									? "Choose the saved cut"
									: "Original cut unknown"}
							</option>
							{cuts.map((cut) => (
								<option key={cut.id} value={cut.id}>
									{cutLabel(cut)}
								</option>
							))}
						</select>
					</label>
				)}
				{chosen && (
					<div className="prep-row">
						<p>
							{cutLabel(chosen)} ·{" "}
							{chosen.basis === "BODY" ? "Body readings" : "Checked sample"}
						</p>
						{chosen.design && <p>Agreed design · {chosen.design}</p>}
						{chosen.fit && <p>Fit notes · {chosen.fit}</p>}
						<BasisEvidence data={chosen.prepared} unit={unit} />
					</div>
				)}
				{task === "repeat" ? (
					<>
						{sourceRows.map((row) => (
							<Record
								key={row.id}
								row={row}
								book={book}
								active={
									!book.history.some((entry) => entry.replaces === row.id)
								}
							/>
						))}
						<fieldset className="grid gap-2">
							<legend>Copy to the new garment</legend>
							<label className="flex min-h-target items-center gap-2">
								<input
									type="checkbox"
									checked={values.copyDesign}
									disabled={!chosen?.design}
									onChange={(e) => field("copyDesign", e.target.checked)}
								/>{" "}
								Agreed design notes
							</label>
							<label className="flex min-h-target items-center gap-2">
								<input
									type="checkbox"
									checked={values.copyFit}
									disabled={!chosen?.fit}
									onChange={(e) => field("copyFit", e.target.checked)}
								/>{" "}
								Fit notes
							</label>
						</fieldset>
						<p className="client-hint">
							Choose fresh dates and review current measurements and any
							eligible fitting adjustments in preparation.
						</p>
					</>
				) : (
					<>
						<label>
							{task === "feedback" ? "Feedback date" : "Fitting date"}
							<Input
								type="date"
								value={values.day}
								disabled={!!previous}
								onChange={(e) => field("day", e.target.value)}
							/>
						</label>
						{task === "fitting" && (
							<>
								<label>
									Area
									<Input
										value={values.area}
										maxLength={120}
										onChange={(e) => field("area", e.target.value)}
									/>
								</label>
								<label>
									Measurement scope
									<Input
										value={values.scope}
										maxLength={160}
										placeholder="For example, full round at the marked waist"
										onChange={(e) => field("scope", e.target.value)}
									/>
								</label>
								<label>
									Issue
									<Input
										value={values.issue}
										maxLength={500}
										onChange={(e) => field("issue", e.target.value)}
									/>
								</label>
								<label>
									Direction
									<select
										value={values.direction}
										onChange={(e) => {
											const next = e.target.value as typeof values.direction;
											field("direction", next);
											if (next === "No change") {
												field("raw", "");
												field("reuse", "");
											}
										}}
									>
										{directions.map((d) => (
											<option key={d}>{d}</option>
										))}
									</select>
								</label>
								{values.direction !== "No change" && (
									<div className="grid gap-2 sm:grid-cols-2">
										<label>
											Adjustment amount
											<Input
												value={values.raw}
												maxLength={40}
												placeholder={values.unit === "in" ? "½ or 1 1/4" : "12.5"}
												onChange={(e) => field("raw", e.target.value)}
											/>
										</label>
										<label>
											Adjustment unit
											<select
												value={values.unit}
												onChange={(e) => field("unit", e.target.value as Unit)}
											>
												{units.map((u) => (
													<option key={u}>{u}</option>
												))}
											</select>
										</label>
									</div>
								)}
								<label>
									Cause
									<select
										value={values.cause}
										onChange={(e) => {
											field("cause", e.target.value as typeof values.cause);
											field("reuse", "");
										}}
									>
										{causes.map((cause) => (
											<option key={cause}>{cause}</option>
										))}
									</select>
								</label>
								<label>
									Action
									<Input
										value={values.action}
										maxLength={500}
										onChange={(e) => field("action", e.target.value)}
									/>
								</label>
								<label>
									Fitting charge
									<select
										value={values.charge}
										onChange={(e) =>
											field("charge", e.target.value as typeof values.charge)
										}
									>
										{charges.map((charge) => (
											<option key={charge}>{charge}</option>
										))}
									</select>
								</label>
								{values.charge === "Agreed charge" && (
									<label>
										Confirmed price
										<select
											value={values.quote}
											onChange={(e) => field("quote", e.target.value)}
										>
											<option value="">
												{quotes.length
													? "Choose the agreement"
													: "Confirm the charge in Price first"}
											</option>
											{quotes.map((q) => (
												<option key={q.id} value={q.id}>
													{rupees(q.total ?? "0")} ·{" "}
													{q.quote.lines[0]?.description || "Agreed work"}
												</option>
											))}
										</select>
									</label>
								)}
								{fix && (
									<p className="client-hint">
										Handover {formatDay(fix.handover)}.{" "}
										{fix.until
											? "Free-fix period through " + formatDay(fix.until) + ". "
											: "The free-fix period is unset. "}
										{fix.until && values.day &&
											(values.day < fix.handover
												? "This visit predates handover. "
												: values.day <= fix.until
													? "This visit is within that period. "
													: "This visit is after that period. ")}
										Choose the agreed handling for this visit.
									</p>
								)}
							</>
						)}
						<label>
							{task === "feedback" ? "Feedback" : "Outcome"}
							<textarea
								className="progress-select"
								rows={3}
								value={values.outcome}
								maxLength={500}
								onChange={(e) => field("outcome", e.target.value)}
							/>
						</label>
						{mayReuse && !!chosen?.targets.length && (
							<label>
								Confirm for repeat work
								<select
									value={values.reuse}
									onChange={(e) => field("reuse", e.target.value)}
								>
									<option value="">Keep this fitting in history only</option>
									{chosen.targets.map((target) => (
										<option key={target.key} value={target.key}>
											{targets[target.key]}
											{target.mark && " · " + target.mark}
										</option>
									))}
								</select>
							</label>
						)}
					</>
				)}
			</div>
			<div className="client-actions client-footer job-actions">
				<Button type="button" variant="outline" onClick={cancel}>
					Back
				</Button>
				{!latest && (
					<Button
						type="button"
						variant="outline"
						onClick={() => void refresh()}
					>
						Check current order
					</Button>
				)}
				<Button type="submit" disabled={!latest || stale}>
					{task === "repeat"
						? "Create repeat draft"
						: task === "feedback"
							? "Save feedback"
							: "Save fitting"}
				</Button>
			</div>
		</form>
	);
}
