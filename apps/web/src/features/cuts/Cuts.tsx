import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { afterWorkspaceVisible } from "@/ui/viewport";
import { useMeasurementDialog } from "../measurements/Measurements";
import { formatDay, title, type Job } from "../orders/model";
import { closed } from "../orders/progress/model";
import { rupees } from "../orders/quote/pricing";
import { BasisEvidence, CutHistory } from "./History";
import { cutAction } from "./api";
import {
	cutConditions,
	type Book,
	type Choices,
	type Cut,
	type CutStep,
	type Material,
	type Request,
	type Write,
} from "./model";
import { cutKey, pendingCut } from "./pending";
import "./cuts.css";

export function Cuts({ job }: { job: Job }) {
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});
	const [open, setOpen] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<>
			<Button
				variant="outline"
				ref={button}
				data-cut-trigger={job.item}
				onClick={() => setOpen(true)}
			>
				{pendingCut(workspace, job.item, job.wearer)
					? "Check pending cut entry"
					: job.currentCut
						? closed(job)
							? "Cut history"
							: "Cut history and re-cut"
						: "Review hand-drafted cut"}
			</Button>
			{open && (
				<CutDialog
					job={job}
					close={(destination) => {
						setOpen(false);
						afterWorkspaceVisible(() => {
							const target = destination
								? document.querySelector<HTMLElement>(
										`[data-cut-destination="${destination}"]`,
									)
								: undefined;
							const fallback =
								destination === "booking"
									? document.querySelector<HTMLButtonElement>(
											"[data-cut-booking-fallback]",
										)
									: undefined;
							const launcher =
								button.current ??
								document.querySelector<HTMLButtonElement>(
									`[data-cut-trigger="${job.item}"]`,
								);
							(target ?? fallback ?? launcher)?.focus();
						});
					}}
				/>
			)}
		</>
	);
}

function CutDialog({
	job,
	close,
}: {
	job: Job;
	close: (destination?: CutStep) => void;
}) {
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});
	const queryClient = useQueryClient();
	const identity = { order: job.id, item: job.item, wearer: job.wearer };
	const key = cutKey(workspace, job.item, job.wearer);
	const [pending, setPending] = useState(() => sessionStorage.getItem(key));
	const [intent, setIntent] = useState<Write>();
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const alert = useRef<HTMLParagraphElement>(null);
	const [history, showHistory] = useState(false);
	const [saved, setSaved] = useState<Cut>();
	const [openedCut, setOpenedCut] = useState<string>();
	const [missing, setMissing] = useState(false);
	const [note, setNote] = useState("");
	const [dirty, setDirty] = useState(false);
	useMeasurementDialog(dialog);
	useEffect(() => {
		const entry =
			openedCut &&
			dialog.current?.querySelector<HTMLElement>(
				`[data-cut-entry="${openedCut}"] > summary`,
			);
		(entry || heading.current)?.focus();
	}, [saved, history, openedCut]);
	useEffect(() => {
		if (note) alert.current?.focus();
	}, [note]);
	function exit(destination?: CutStep) {
		if (lock.current) return;
		if (
			(pending || dirty) &&
			!window.confirm(
				pending
					? "Leave this screen and check the same cut entry later?"
					: "Discard the unsaved cut review?",
			)
		)
			return;
		dialog.current?.close();
		close(destination);
	}
	function back() {
		const cancel = dialog.current?.querySelector<HTMLButtonElement>(
			"[data-cut-cancel]:enabled",
		);
		if (cancel) cancel.click();
		else exit();
	}
	useBlocker({
		shouldBlockFn: () => {
			back();
			return true;
		},
		enableBeforeUnload: () => !!(pending || dirty),
	});

	const query = useQuery({
		queryKey: [workspace, "cut", job.item, job.wearer],
		queryFn: () =>
			cutAction({
				data: { op: "open", ...identity },
				signal: AbortSignal.timeout(15000),
			}),
		retry: false,
		gcTime: 0,
		networkMode: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});
	const book = query.data?.status === "open" ? query.data : undefined;
	async function resolve(attempt: string) {
		if (
			lock.current ||
			!window.confirm(
				"Confirm that you checked the original workshop evidence and no cut took place for this entry.",
			)
		)
			return;
		lock.current = true;
		setBusy(true);
		setNote("");
		try {
			const result = await cutAction({
				data: { op: "resolve", ...identity, attempt, noCut: true },
				signal: AbortSignal.timeout(15000),
			});
			setNote(
				result.status === "resolved"
					? "Entry reconciled. The original flag is retained in the review record."
					: "Reconciliation is unconfirmed. Reopen the review to check this entry.",
			);
		} catch {
			setNote(
				"Reconciliation is unconfirmed. Reopen the review to check this entry.",
			);
		} finally {
			await query.refetch();
			lock.current = false;
			setBusy(false);
		}
	}
	async function submit(payload?: Write, flag = false) {
		if (lock.current) return;
		const command = payload?.command ?? pending;
		if (!command) return;
		lock.current = true;
		setBusy(true);
		setNote("");
		setMissing(false);
		const send = (data: Request) =>
			cutAction({ data, signal: AbortSignal.timeout(15000) });
		try {
			if (payload) {
				sessionStorage.setItem(key, command);
				setIntent(payload);
				setPending(command);
			}
			if (!navigator.onLine) {
				setNote(
					"Offline. Keep this screen open and reconnect to check the cut entry.",
				);
				return;
			}
			let result = await send(
				payload ?? { op: "check", ...identity, command, flag },
			);
			if (result.status === "missing" && intent && !flag)
				result = await send(intent);
			if (
				result.status === "saved" ||
				result.status === "blocked" ||
				result.status === "discrepancy" ||
				result.status === "invalid"
			) {
				sessionStorage.removeItem(key);
				setPending(null);
				setIntent(undefined);
			}
			if (result.status === "saved") {
				setSaved(result.cut);
				setOpenedCut(undefined);
				showHistory(true);
				setDirty(false);
				void query.refetch();
				void queryClient.invalidateQueries({ queryKey: [workspace, "orders"] });
				void queryClient.invalidateQueries({
					queryKey: [workspace, "clients"],
				});
			} else if (result.status === "discrepancy") {
				setDirty(false);
				setNote(
					"Cut entry needs reconciliation. The original basis could not be confirmed. Review the original evidence before further work.",
				);
				await query.refetch();
			} else if (result.status === "blocked") {
				setNote(result.reasons.join(" "));
				await query.refetch();
			} else if (result.status === "missing") {
				setMissing(true);
				setNote(
					"No cut receipt yet. The original request may still be in flight. Check again before recording further work.",
				);
			} else if (result.status === "denied") {
				setNote(
					"Access denied. Sign in and reopen this piece to check the cut entry.",
				);
			} else if (result.status === "invalid") {
				setNote("Check the actual cut date, markings and material details.");
			} else {
				setNote(
					"Cut save unconfirmed. Check the original cut receipt before further work.",
				);
			}
		} catch {
			setNote(
				"Cut save unconfirmed. Check the original cut receipt before further work.",
			);
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	const cuts = book?.history ?? [];
	const ordered = [...cuts].reverse();
	if (saved && !ordered.some((cut) => cut.id === saved.id)) ordered.push(saved);
	const number = (id: string) => ordered.findIndex((c) => c.id === id) + 1;
	const knownOrdinal =
		saved && (!saved.prior || number(saved.prior))
			? number(saved.id)
			: undefined;

	function openHistory(id?: string) {
		setSaved(undefined);
		setOpenedCut(id);
		showHistory(true);
	}

	return (
		<dialog
			className="body-book cut-book"
			aria-labelledby="cut-heading"
			ref={dialog}
			onCancel={(event) => {
				event.preventDefault();
				back();
			}}
		>
			<div className="body-title">
				<h2
					id="cut-heading"
					className="body-heading"
					ref={heading}
					tabIndex={-1}
				>
					{pending
						? "Check cut entry"
						: saved
							? (knownOrdinal ? "Cut " + knownOrdinal : "Cut") + " recorded"
							: history
								? "Cut history"
								: "Review hand-drafted cut"}
				</h2>
				<Button variant="outline" onClick={() => exit()} disabled={busy}>
					{pending ? "Leave and check later" : "Close"}
				</Button>
			</div>
			<p className="cut-identity">
				<strong>{book?.name ?? job.name}</strong>
				<span>
					Item {book?.position ?? job.position} · {book?.work ?? title(job)}
				</span>
			</p>
			{note && (
				<p role="alert" tabIndex={-1} ref={alert}>
					{note}
				</p>
			)}
			{busy && <p role="status">Saving or checking the cut receipt…</p>}
			{pending && !busy && (
				<section className="cut-panel" aria-label="Cut receipt recovery">
					<p>
						Check whether this entry was saved before doing further work on this
						piece.
					</p>
					<div className="body-actions">
						<Button onClick={() => void submit()}>Check cut receipt</Button>
						{!intent && missing && (
							<Button
								variant="outline"
								onClick={() => void submit(undefined, true)}
							>
								Check and flag if unresolved
							</Button>
						)}
					</div>
				</section>
			)}
			{query.isPending && <p role="status">Opening cut review…</p>}
			{(query.isError || query.data?.status === "unavailable") && (
				<p>
					Cut review is unavailable.{" "}
					<Button variant="outline" onClick={() => void query.refetch()}>
						Try again
					</Button>
				</p>
			)}
			{query.data?.status === "denied" && (
				<p role="alert">Access denied for this piece.</p>
			)}
			{!pending && book && book.reviews.length > 0 && (
				<section
					className="cut-panel space-y-2"
					aria-label="Cut entry reconciliation"
				>
					<h3 className="cut-subheading">Cut entry reconciliation</h3>
					{book.reviews.some((entry) => !entry.resolved) && (
						<p>
							Check the original workshop evidence. If cloth was cut, keep the
							entry flagged and retain the evidence.
						</p>
					)}
					{book.reviews.map((entry, index) => (
						<div key={entry.attempt} className="body-actions">
							<p>
								{book.reviews.length > 1 && "Entry " + (index + 1) + " · "}
								{entry.resolved
									? "Reconciled · No cut took place"
									: "Needs review"}
							</p>
							{!entry.resolved && (
								<Button
									variant="outline"
									disabled={busy || book.review.archived}
									onClick={() => void resolve(entry.attempt)}
								>
									I checked and no cut took place
								</Button>
							)}
						</div>
					))}
				</section>
			)}
			{!pending && (book || saved) && (
				<>
					{book && cuts.length > 0 && (
						<div className="body-actions">
							<Button
								variant="outline"
								disabled={busy || query.isFetching}
								onClick={() => {
									if (history) {
										setSaved(undefined);
										setOpenedCut(undefined);
										showHistory(false);
									} else openHistory();
								}}
							>
								{history ? "Review a re-cut" : "Cut history"}
							</Button>
						</div>
					)}
					{history ? (
						<div className="space-y-3">
							{[...ordered].reverse().map((cut) =>
								cut.id === saved?.id ? (
									<section key={cut.id} aria-label="Acknowledged cut">
										<CutHistory
											cut={cut}
											unit={book?.unit ?? "cm"}
											ordinal={knownOrdinal}
											predecessor={cut.prior ? number(cut.prior) : undefined}
											viewPredecessor={
												cut.prior && number(cut.prior)
													? () => openHistory(cut.prior!)
													: undefined
											}
										/>
									</section>
								) : (
									<details
										className="cut-panel"
										key={cut.id}
										open={openedCut === cut.id || undefined}
										data-cut-entry={cut.id}
									>
										<summary>
											Cut {number(cut.id)} · {formatDay(cut.day)}
											{cut.id === book?.review.current?.id && " · Current"}
											{!cut.prior && " · Original"}
										</summary>
										<CutHistory
											cut={cut}
											unit={book?.unit ?? "cm"}
											ordinal={number(cut.id)}
											predecessor={cut.prior ? number(cut.prior) : undefined}
											viewPredecessor={
												cut.prior && number(cut.prior)
													? () => openHistory(cut.prior!)
													: undefined
											}
										/>
									</details>
								),
							)}
						</div>
					) : null}
				</>
			)}
			{book && (
				<div hidden={history || !!pending}>
					<ReviewForm
						key={book.token}
						book={book}
						visit={exit}
						viewPredecessor={(id) => openHistory(id)}
						locked={busy || !!pending}
						dirty={setDirty}
						save={(input) =>
							void submit({
								...input,
								...identity,
								op: "save",
								token: book.token,
								command: crypto.randomUUID(),
							})
						}
					/>
				</div>
			)}
		</dialog>
	);
}

function ReviewForm({
	book,
	locked,
	dirty,
	save,
	visit,
	viewPredecessor,
}: {
	book: Book;
	locked: boolean;
	dirty: (value: boolean) => void;
	visit: (destination: CutStep) => void;
	viewPredecessor: (id: string) => void;
	save: (
		input: Omit<
			Write,
			"op" | "order" | "item" | "wearer" | "token" | "command"
		>,
	) => void;
}) {
	const r = book.review;
	const [input, setInput] = useState<Choices>({
		material: "",
		basis: r.bases.length === 1 ? r.bases[0]! : "",
		use: "",
		day: r.today,
		prior: r.current?.id ?? null,
		marks: "",
		reason: "",
		extra: { raw: "", unit: book.unit },
	});
	const [checkedMaterial, verify] = useState<string>();
	const [suppliesReady, confirmSupplies] = useState(false);
	const [confirm, ask] = useState(false);
	const confirmTitle = useRef<HTMLHeadingElement>(null);
	const reviewButton = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (confirm) confirmTitle.current?.focus();
	}, [confirm]);
	function change(fields: Partial<Choices>) {
		dirty(true);
		verify(undefined);
		confirmSupplies(false);
		setInput({ ...input, ...fields });
	}
	const issues = cutConditions(r, input);
	const predecessor = r.current && book.history.length;
	const material = r.materials.find((m) => m.id === input.material);
	const materialToken = material && book.materialTokens[material.id];
	const allowed =
		issues.length === 0 &&
		!!materialToken &&
		checkedMaterial === materialToken &&
		suppliesReady &&
		input.basis !== "" &&
		input.use !== "";
	return (
		<fieldset disabled={locked} className="space-y-4">
			{confirm && allowed && input.basis && input.use && materialToken ? (
				<section className="cut-panel cut-confirm space-y-3">
					<h3 className="cut-subheading" tabIndex={-1} ref={confirmTitle}>
						Confirm what was cut
					</h3>
					<dl className="cut-facts">
						<div>
							<dt>Method</dt>
							<dd>Hand-drafted</dd>
						</div>
						<div>
							<dt>Actual cut date</dt>
							<dd>{formatDay(input.day)}</dd>
						</div>
						<div>
							<dt>Basis</dt>
							<dd>
								{input.basis === "BODY"
									? "BODY · Confirmed measurements"
									: "SAMPLE · Checked sample"}
							</dd>
						</div>
						<div>
							<dt>Actual cloth</dt>
							<dd>
								{material?.tag} · {input.use}
							</dd>
						</div>
					</dl>
					<AgreedChoices book={book} />
					{material && <ClothChecks material={material} />}
					<p>
						<strong>Markings verified</strong> · {input.marks}
					</p>
					{r.current && (
						<p>
							Re-cut of cut {predecessor} · {input.reason} · Extra cloth{" "}
							{input.extra.raw} {input.extra.unit}
						</p>
					)}
					<p>
						Confirm only after cutting this piece from the cloth shown above.
					</p>
					<div className="body-actions">
						<Button
							variant="outline"
							data-cut-cancel
							onClick={() => {
								ask(false);
								requestAnimationFrame(() => reviewButton.current?.focus());
							}}
						>
							Cancel confirmation
						</Button>
						<Button
							onClick={() => {
								if (input.basis && input.use)
									save({
										...input,
										basis: input.basis,
										use: input.use,
										markings: true,
										independentDraft: true,
										materialToken,
										suppliesReady: true,
										actual: true,
									});
							}}
						>
							I cut this piece
						</Button>
					</div>
				</section>
			) : (
				<>
					<div className="cut-review-header">
						<div>
							<h3 className="cut-subheading">
								{r.current ? "Review a re-cut" : "First cut"}
							</h3>
							<p>
								Hand-drafted
								{r.agreed !== null &&
									" · Price agreed " + rupees(BigInt(r.agreed))}
							</p>
						</div>
						{r.current && (
							<Button
								variant="outline"
								onClick={() => viewPredecessor(r.current!.id)}
							>
								View current cut {predecessor}
							</Button>
						)}
					</div>
					<div className="cut-review-layout">
						{issues.length ? (
							<Checklist
								issues={issues}
								visit={visit}
								canPrepare={r.quantity === 1}
							/>
						) : (
							<section className="cut-panel" aria-label="Cut checks">
								<h4 className="cut-subheading">
									{allowed
										? "Ready to review"
										: "Confirm supplies and markings"}
								</h4>
								<p>
									{allowed
										? "Review the details before recording what was cut."
										: "Check both boxes after verifying them for this cloth."}
								</p>
							</section>
						)}
						<div className="cut-panel space-y-3">
							<AgreedChoices book={book} />
							{book.prepared && (
								<BasisEvidence data={book.prepared} unit={book.unit} />
							)}
							<label>
								Cut basis
								<select
									id="cut-basis"
									value={input.basis}
									onChange={(e) =>
										change({ basis: e.target.value as Choices["basis"] })
									}
								>
									<option value="">Choose the checked basis</option>
									{r.bases.map((b) => (
										<option key={b} value={b}>
											{b === "BODY"
												? "Confirmed measurements"
												: "Checked sample in hand"}
										</option>
									))}
								</select>
							</label>
							<label>
								Actual cloth
								<select
									id="cut-cloth"
									value={input.material}
									onChange={(e) =>
										change({ material: e.target.value, use: "" })
									}
								>
									<option value="">Choose cloth</option>
									{r.materials.map((m) => (
										<option key={m.id} value={m.id}>
											{m.tag} ·{" "}
											{m.returned
												? "Returned"
												: (m.assessment?.suitability ?? "Unchecked")}{" "}
											· {formatDay(m.received)}
											{m.owner === null && " · Studio stock"}
										</option>
									))}
								</select>
							</label>
							{material && <ClothChecks material={material} />}
							<label>
								Material choice
								<select
									id="cut-material-use"
									value={input.use}
									onChange={(e) =>
										change({ use: e.target.value as Choices["use"] })
									}
								>
									<option value="">Choose</option>
									<option>Agreed cloth</option>
									<option>Substitute</option>
								</select>
							</label>
							<label>
								Actual cut date
								<Input
									type="date"
									id="cut-date"
									value={input.day}
									aria-invalid={issues.some((issue) => issue.step === "date")}
									max={r.today}
									onChange={(e) => change({ day: e.target.value })}
								/>
							</label>
							{r.current && (
								<>
									<label>
										Reason for re-cut
										<Input
											id="cut-reason"
											maxLength={500}
											value={input.reason}
											onChange={(e) => change({ reason: e.target.value })}
										/>
									</label>
									<label>
										Extra cloth length
										<Input
											id="cut-extra"
											maxLength={40}
											aria-describedby="cut-extra-hint"
											aria-invalid={
												!!input.extra.raw &&
												issues.some((issue) => issue.step === "extra")
											}
											value={input.extra.raw}
											onChange={(e) =>
												change({
													extra: { ...input.extra, raw: e.target.value },
												})
											}
										/>
									</label>
									<p id="cut-extra-hint" className="text-muted-foreground">
										Enter a length such as ½ or 1 1/8. Choose the unit below.
									</p>
									<label>
										Extra cloth unit
										<select
											value={input.extra.unit}
											onChange={(e) =>
												change({
													extra: {
														...input.extra,
														unit: e.target.value as Write["extra"]["unit"],
													},
												})
											}
										>
											<option value="in">Inches</option>
											<option value="cm">Centimetres</option>
											<option value="mm">Millimetres</option>
										</select>
									</label>
								</>
							)}
							<label>
								Marking checks
								<Input
									id="cut-markings"
									value={input.marks}
									maxLength={500}
									onChange={(e) => change({ marks: e.target.value })}
								/>
							</label>
							<p className="text-muted-foreground">
								Use this for your own independent hand draft. A generated
								drawing requires its approved transfer.
							</p>
							<label className="body-confirm">
								<input
									type="checkbox"
									checked={!!materialToken && checkedMaterial === materialToken}
									onChange={(e) => {
										dirty(true);
										verify(e.target.checked ? materialToken : undefined);
									}}
								/>
								I verified my own markings on this cloth and used my own
								independent hand draft.
							</label>
							<label className="body-confirm">
								<input
									type="checkbox"
									checked={suppliesReady}
									onChange={(e) => {
										dirty(true);
										confirmSupplies(e.target.checked);
									}}
								/>
								All required supplies are recorded and ready.
							</label>
							<Button
								ref={reviewButton}
								disabled={!allowed}
								onClick={() => ask(true)}
							>
								{r.current ? "Record actual re-cut" : "Record actual cut"}
							</Button>
						</div>
					</div>
				</>
			)}
		</fieldset>
	);
}

function AgreedChoices({ book }: { book: Book }) {
	return (
		<div>
			{book.design && (
				<p>
					<strong>Agreed design</strong> · {book.design}
				</p>
			)}
			{book.fit && (
				<p>
					<strong>Agreed fit</strong> · {book.fit}
				</p>
			)}
		</div>
	);
}

function ClothChecks({ material }: { material: Material }) {
	const assessment = material.assessment;
	if (!assessment) return null;
	return (
		<div>
			<p>
				Usable cloth · {assessment.length || "?"} × {assessment.width || "?"}{" "}
				{assessment.unit} · {assessment.wash}
			</p>
			<p>
				Direction · {assessment.direction || "Unchecked"} · Border ·{" "}
				{assessment.border || "Unchecked"}
			</p>
			{material.kind === "Saree" && (
				<p>Detach saree piece · {assessment.detach}</p>
			)}
			<p>Substitute material · {assessment.substitute}</p>
		</div>
	);
}

const orderActions: Partial<Record<CutStep, string>> = {
	booking: "Go to booking",
	split: "Go to quantity",
	hold: "Go to Resume work",
	price: "Go to price",
	preparation: "Go to preparation",
	property: "Go to Customer property",
};

function Checklist({
	issues,
	visit,
	canPrepare,
}: {
	issues: ReturnType<typeof cutConditions>;
	visit: (destination: CutStep) => void;
	canPrepare: boolean;
}) {
	const groups = new Map<CutStep | undefined, string[]>();
	for (const issue of issues) {
		const messages = groups.get(issue.step) ?? [];
		if (!messages.includes(issue.text)) messages.push(issue.text);
		groups.set(issue.step, messages);
	}
	return (
		<section
			aria-label="Unmet cut conditions"
			className="cut-panel cut-checklist"
		>
			<h4 className="cut-subheading">Still needed</h4>
			{Array.from(groups, ([step, messages]) => (
				<div key={step ?? "blocked"} className="cut-check">
					<ul>
						{messages.map((message) => (
							<li key={message}>{message}</li>
						))}
					</ul>
					{step &&
						orderActions[step] &&
						(step !== "preparation" || canPrepare) && (
							<Button variant="outline" onClick={() => visit(step)}>
								{orderActions[step]}
							</Button>
						)}
				</div>
			))}
		</section>
	);
}
