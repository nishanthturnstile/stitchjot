import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { Button } from "@/ui/button";
import { Editor, Summary } from "../measurements/Editor";
import { useMeasurementDialog } from "../measurements/Measurements";
import { measure } from "../measurements/api";
import {
	display,
	units,
	type Unit,
	type Write as Reading,
} from "../measurements/model";
import { options } from "../measurements/dictionary";
import { formatDay, type Job } from "../orders/model";
import { preparePiece } from "./api";
import {
	BodyRows,
	DesignFields,
	SampleEvidence,
	RiseEvidence,
	SampleTargets,
	Setup,
} from "./Fields";
import { Comparison } from "./Comparison";
import { AdjustmentEvidence, FittingChoices } from "./FittingChoices";
import {
	cutoffsFor,
	guidedMarks,
	resolvePreparation,
	startInput,
	type Input,
	type RevisionRow,
	type Write,
} from "./model";
import { changes, designFields } from "./requirements";
import { keys } from "./pending";
import "./preparation.css";

export function Preparation({ job }: { job: Job }) {
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, show] = useState(false);
	return (
		<>
			<Button
				ref={trigger}
				data-cut-destination="preparation"
				variant="outline"
				onClick={() => show(true)}
			>
				Prepare measurements
			</Button>
			{open && (
				<PreparationDialog
					job={job}
					close={() => {
						show(false);
						requestAnimationFrame(() => trigger.current?.focus());
					}}
				/>
			)}
		</>
	);
}
const messages: Record<string, string> = {
	stale:
		"The piece or a measurement source changed. Review the updated sources before saving again.",
	invalid: "Check the design dimensions and currently eligible sources.",
	denied:
		"Access denied. Reopen the original piece and wearer after signing in.",
	mismatch: "This save reference does not match the original request.",
	abandoned: "The uncommitted save was cancelled.",
	missing: "No receipt yet. Check again before sending a replacement.",
	unavailable: "Save unconfirmed. Keep this screen open and check the receipt.",
	offline: "Offline. Keep this screen open and reconnect to save.",
};
type Attempt =
	{ kind: "save"; data: Write } | { kind: "reading"; data: Reading };
function PreparationDialog({ job, close }: { job: Job; close: () => void }) {
	const cache = useQueryClient();
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});
	const identity = { item: job.item, wearer: job.wearer };
	const pending = keys(workspace, job.item, job.wearer);
	const [command, setCommand] = useState(() => {
		const saved = sessionStorage.getItem(pending.save);
		if (saved) return { kind: "save" as const, id: saved };
		const reading = sessionStorage.getItem(pending.reading);
		return reading ? { kind: "reading" as const, id: reading } : undefined;
	});
	const [attempt, setAttempt] = useState<Attempt>();
	const [draft, setDraft] = useState<Input>();
	const [unit, setUnit] = useState<Unit>();
	const [panel, show] = useState<"prepare" | "compare" | "history">("prepare");
	const [revision, setRevision] = useState<RevisionRow>();
	const [guide, setGuide] = useState<string[]>();
	const [notice, setNotice] = useState("");
	const [offline, setOffline] = useState(!navigator.onLine);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const dialog = useRef<HTMLDialogElement>(null);
	const title = useRef<HTMLHeadingElement>(null);
	const alert = useRef<HTMLParagraphElement>(null);
	const returnPath = useRef<string | null>(null);
	useMeasurementDialog(dialog);
	useEffect(() => {
		const refresh = () => setOffline(!navigator.onLine);
		window.addEventListener("offline", refresh);
		window.addEventListener("online", refresh);
		return () => {
			window.removeEventListener("offline", refresh);
			window.removeEventListener("online", refresh);
		};
	}, []);
	useEffect(() => {
		if (!guide && panel === "prepare" && returnPath.current) {
			const path = returnPath.current;
			returnPath.current = null;
			const target =
				[
					...(dialog.current?.querySelectorAll<HTMLElement>(
						"[data-prep-path]",
					) ?? []),
				].find((node) => node.dataset.prepPath === path) ??
				dialog.current?.querySelector<HTMLElement>("[data-prep-actions]");
			if (target) {
				target.focus({ preventScroll: true });
				target.scrollIntoView({ block: "center" });
				return;
			}
		}
		title.current?.focus();
	}, [panel, guide]);
	useEffect(() => {
		if (notice && !notice.startsWith("Readings saved")) alert.current?.focus();
	}, [notice]);
	function closeBook() {
		if (!draft || window.confirm("Discard unsaved preparation changes?"))
			close();
	}
	function cancel() {
		if (busy || command) return;
		if (guide) {
			if (window.confirm("Discard the readings on this screen?"))
				setGuide(undefined);
		} else if (panel !== "prepare") {
			setNotice("");
			show("prepare");
		} else closeBook();
	}

	useBlocker({
		shouldBlockFn: () => {
			cancel();
			return true;
		},
		enableBeforeUnload: () => !!(draft || guide || command),
	});

	const query = useQuery({
		queryKey: [workspace, "preparation", job.item, job.wearer],
		retry: false,
		gcTime: 0,
		networkMode: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		queryFn: async () => {
			const data = await preparePiece({
				data: { op: "open", ...identity },
				signal: AbortSignal.timeout(15000),
			});
			if (data.status === "unavailable") throw Error(messages.unavailable);
			return data;
		},
	});
	const book = query.data?.status === "open" ? query.data : undefined;
	const prior =
		book?.history[0]?.version === book?.version ? book?.history[0] : undefined;
	const previousBasis = prior && book && prior.basis !== book.basis;
	const currentInput =
		prior && !previousBasis
			? { ...prior.data.input, changed: [] }
			: startInput(options(job.job)[0]!);
	const input = draft ?? currentInput;
	const displayUnit = unit ?? book?.unit ?? "in";
	const cutoffs = book ? cutoffsFor(input, prior, book) : {};
	const decision = book && resolvePreparation(book, input, cutoffs);
	const unsavedChange = Object.entries(cutoffs).some(
		([key, value]) =>
			value?.at !== prior?.data.cutoffs[key as keyof typeof cutoffs]?.at,
	);
	const dropped =
		decision &&
		Object.keys(input.selected).filter(
			(key) =>
				input.selected[key] &&
				input.selected[key] !== decision.selected[key]?.ref,
		);
	function patch(change: Partial<Input>) {
		setDraft({ ...input, ...change });
		setNotice("");
	}
	function beginReading(paths: string[]) {
		if (unsavedChange) {
			setNotice(
				"Save the changed marks or setup before taking the replacement readings.",
			);
			return;
		}
		setNotice("");
		returnPath.current = paths.length === 1 ? paths[0]! : "actions";
		setGuide(paths);
	}

	async function submit(intent?: Attempt, abandon = false) {
		if (lock.current) return;
		if (!navigator.onLine) {
			setNotice(messages.offline!);
			return;
		}
		const current = intent
			? { kind: intent.kind, id: intent.data.command }
			: command;
		if (!current) return;
		lock.current = true;
		setBusy(true);
		setNotice("");
		const slot = pending[current.kind];
		const signal = () => AbortSignal.timeout(15000);
		try {
			if (intent) {
				sessionStorage.setItem(slot, current.id);
				setAttempt(intent);
				setCommand(current);
			}
			const saved = intent ?? attempt;
			const result =
				current.kind === "save"
					? await (async () => {
							if (intent?.kind === "save")
								return preparePiece({ data: intent.data, signal: signal() });
							const checked = await preparePiece({
								data: {
									op: "check",
									...identity,
									command: current.id,
									abandon,
								},
								signal: signal(),
							});
							return checked.status === "missing" && saved?.kind === "save"
								? preparePiece({ data: saved.data, signal: signal() })
								: checked;
						})()
					: await (async () => {
							if (intent?.kind === "reading")
								return measure({ data: intent.data, signal: signal() });
							const checked = await measure({
								data: { op: "check", command: current.id, abandon },
								signal: signal(),
							});
							return checked.status === "missing" && saved?.kind === "reading"
								? measure({ data: saved.data, signal: signal() })
								: checked;
						})();
			if (
				result.status === "missing" ||
				result.status === "unavailable" ||
				(result.status === "denied" && !intent)
			) {
				setNotice(messages[result.status]!);
				return;
			}
			sessionStorage.removeItem(slot);
			setCommand(undefined);
			setAttempt(undefined);
			if (
				result.status === "saved" &&
				result.row.item === job.item &&
				result.row.wearer === job.wearer
			) {
				if ("data" in result.row) {
					setDraft(undefined);
					setRevision(result.row);
					show("history");
				} else {
					if (result.row.style === input.style) {
						const withMarks = guidedMarks(input, result.row.observations);
						if (withMarks !== input) setDraft(withMarks);
					}
					setGuide(undefined);
					show("prepare");
					setNotice("Readings saved. Review and select them for this piece.");
				}
				await query.refetch();
				void cache.invalidateQueries({ queryKey: [workspace, "orders"] });
			} else {
				if (result.status === "stale") {
					if (book && saved?.kind === "save") setDraft(saved.data.input);
					await query.refetch();
				}
				setNotice(messages[result.status] ?? messages.denied!);
			}
		} catch {
			setNotice(messages.unavailable!);
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	function save() {
		if (!book || !decision || decision.fitting.errors.length) return;
		const selected = Object.fromEntries(
			Object.entries(decision.selected).map(([k, v]) => [k, v.ref]),
		);
		void submit({
			kind: "save",
			data: {
				op: "save",
				...identity,
				command: crypto.randomUUID(),
				version: book.version,
				token: book.token,
				input: {
					...input,
					selected,
					reconfirmed: input.reconfirmed.filter((ref) =>
						Object.values(selected).includes(ref),
					),
					estimateOnly: input.estimateOnly.filter((ref) =>
						Object.values(selected).includes(ref),
					),
				},
			},
		});
	}
	const gaps =
		decision?.bodyRows.filter(
			(row) => !row.eligible || row.chosen?.kind === "SAMPLE",
		) ?? [];
	const readyToSelect =
		decision?.bodyRows.filter((row) => row.eligible && !row.chosen).length ?? 0;
	const shown = revision ?? book?.history[0];
	return (
		<dialog
			className="body-book prep-book"
			aria-label="Prepare measurements"
			ref={dialog}
			onCancel={(event) => {
				event.preventDefault();
				cancel();
			}}
		>
			<div className="body-title prep-title">
				<h2 className="text-xl font-semibold" tabIndex={-1} ref={title}>
					{guide
						? "Readings for this piece"
						: panel === "compare"
							? "Compare BODY sittings"
							: panel === "history"
								? shown
									? "Saved preparation · revision " + shown.version
									: "Saved preparations"
								: "Prepare measurements"}
				</h2>
				<Button
					variant="outline"
					disabled={busy}
					onClick={() => {
						if (command) {
							if (
								window.confirm(
									"Leave and check the save later? Only the save reference will remain.",
								)
							)
								close();
						} else if (guide) cancel();
						else closeBook();
					}}
				>
					{guide ? "Back to preparation" : "Close"}
				</Button>
			</div>
			{book && (
				<header className="prep-identity">
					<strong>{book.name}</strong>
					<span>
						{" "}
						· Item {job.position} · {book.custom || book.job}
					</span>
				</header>
			)}
			{offline && (
				<p role="status" className="body-warning">
					Offline · Keep this screen open and reconnect.
				</p>
			)}
			{notice && (
				<p
					role={notice.startsWith("Readings saved") ? "status" : "alert"}
					tabIndex={-1}
					ref={alert}
				>
					{notice}
				</p>
			)}
			{busy && <p role="status">Saving or checking the receipt…</p>}
			{command && !busy && (
				<div className="body-actions">
					<Button onClick={() => void submit()}>
						{attempt ? "Check save and retry if missing" : "Check save"}
					</Button>
					{!attempt && (
						<Button
							variant="outline"
							onClick={() => void submit(undefined, true)}
						>
							Check and cancel if unsaved
						</Button>
					)}
				</div>
			)}
			{query.isPending && <p role="status">Opening preparation…</p>}
			{query.isError && (
				<p role="alert">
					Could not refresh preparation.{" "}
					<Button onClick={() => void query.refetch()}>Try again</Button>
				</p>
			)}
			{query.data?.status === "denied" && <p role="alert">{messages.denied}</p>}
			{book &&
				decision &&
				(guide ? (
					<fieldset disabled={busy || !!command}>
						<Editor
							context={{ ...book, unit: displayUnit }}
							wearer={job.wearer}
							item={job.item}
							guided={{
								style: input.style,
								support: input.support,
								entries: Object.fromEntries(
									decision.bodyRows
										.filter((r) => guide.includes(r.field.key))
										.map((r) => [r.field.key, r.desired]),
								),
							}}
							prior={null}
							target={null}
							save={(data) =>
								void submit({
									kind: "reading",
									data: { ...data, itemBasis: book.basis },
								})
							}
							cancel={cancel}
						/>
					</fieldset>
				) : (
					<>
						<div className="prep-toolbar">
							<nav className="prep-views" aria-label="Preparation views">
								{(
									[
										["prepare", "Prepare", "Prepare piece"],
										["compare", "Compare", "Compare sittings"],
										["history", "History", "Saved preparations"],
									] as const
								).map(([name, label, accessible]) => (
									<Button
										variant="outline"
										aria-label={accessible}
										aria-pressed={panel === name}
										disabled={busy || !!command}
										key={name}
										onClick={() => {
											show(name);
											setNotice("");
										}}
									>
										{label}
									</Button>
								))}
							</nav>
							<label className="prep-unit">
								Display unit
								<select
									value={displayUnit}
									onChange={(e) => setUnit(e.target.value as Unit)}
								>
									{units.map((u) => (
										<option key={u}>{u}</option>
									))}
								</select>
							</label>
						</div>
						{panel === "compare" ? (
							<Comparison sittings={book.sittings} unit={displayUnit} />
						) : panel === "history" ? (
							<section
								className="space-y-3"
								aria-label="Saved preparation evidence"
							>
								{shown ? (
									<>
										<label>
											Preparation revision
											<select
												value={shown.version}
												onChange={(e) =>
													setRevision(
														book.history.find(
															(r) => r.version === Number(e.target.value),
														),
													)
												}
											>
												{[
													...(book.history.some(
														(r) => r.version === shown.version,
													)
														? []
														: [shown]),
													...book.history,
												].map((row) => (
													<option key={row.version} value={row.version}>
														Revision {row.version} · {row.data.shopDay}
													</option>
												))}
											</select>
										</label>
										<p className="body-context">
											{shown.version < book.version && <>Earlier revision · </>}
											Saved result · {shown.data.state} at the time of save.
											Open Prepare for current checks.
										</p>
										<p>
											{shown.data.input.style} · {shown.data.input.closure} ·{" "}
											{shown.data.input.openingView &&
												"Opening at " + shown.data.input.openingView + " · "}
											{shown.data.input.changeNote || "No change notes"}
										</p>
										{shown.data.input.changed.length > 0 && (
											<p>
												Changes reported ·{" "}
												{shown.data.input.changed
													.map((change) => changes[change])
													.join(" · ")}
											</p>
										)}
										{Object.entries(shown.data.selected).map(
											([key, source]) => (
												<section key={key} className="prep-row">
													{source.kind === "SAMPLE" ? (
														<SampleEvidence
															source={source}
															unit={displayUnit}
														/>
													) : (
														<>
															<p>
																BODY · {formatDay(source.day)} · Sitting
																revision {source.version}
																{shown.data.input.reconfirmed.includes(
																	source.ref,
																) && " · Reconfirmed when saved"}
																{shown.data.input.estimateOnly.includes(
																	source.ref,
																) && " · Estimate only"}
															</p>
															<Summary fact={source.fact} unit={displayUnit} />
														</>
													)}
												</section>
											),
										)}
										{Object.entries(shown.data.design).map(([key, value]) => (
											<p key={key}>
												DESIGN · {designFields[key]?.[0] ?? key} ·{" "}
												{display(value, displayUnit)}
											</p>
										))}
										{shown.data.rise && (
											<RiseEvidence rise={shown.data.rise} unit={displayUnit} />
										)}
										{shown.data.adjustments?.map((adjustment) => (
											<AdjustmentEvidence key={adjustment.fitting} adjustment={adjustment} unit={displayUnit} />
										))}
										{shown.data.checks.map((check) => (
											<p className="body-warning" key={check}>
												{check}
											</p>
										))}
										{!Object.keys(shown.data.selected).length && (
											<p>No readings selected in this revision.</p>
										)}
									</>
								) : (
									<p>No saved preparation for this piece and wearer.</p>
								)}
							</section>
						) : (
							<>
								<section
									className="prep-overview"
									aria-label="Current completeness"
								>
									<div>
										<h3>{decision.state}</h3>
										<p className="prep-meta">
											{formatDay(book.today)} · Cutting requires separate
											checks.
										</p>
									</div>
									<p className="prep-overview-count">
										<span>
											{Object.keys(decision.selected).length} selected
										</span>
										<span>
											{gaps.length}{" "}
											{gaps.length === 1
												? "BODY path needs"
												: "BODY paths need"}{" "}
											a reading
										</span>
										{readyToSelect > 0 && (
											<span>{readyToSelect} ready to select</span>
										)}
									</p>
								</section>
								{previousBasis && (
									<p className="body-warning">
										The saved preparation belongs to an earlier piece design.
										Review current choices and measure again at any changed
										marks.
									</p>
								)}
								{!!dropped?.length && (
									<p className="body-warning">
										Some earlier selections no longer match the current sources.
										Review those paths. Their saved results remain in history.
									</p>
								)}
								{unsavedChange && (
									<p className="body-warning">
										Save the change to mark the affected readings for retake.
										Other eligible readings can stay selected.
									</p>
								)}
								{decision.rise && (
									<RiseEvidence rise={decision.rise} unit={displayUnit} />
								)}
								{decision.notes.map((note) => (
									<p key={note}>{note}</p>
								))}
								{decision.warnings.map((warning) => (
									<p key={warning} className="body-warning">
										{warning}
									</p>
								))}
								<fieldset
									className="space-y-4"
									disabled={busy || !!command || book.archived || query.isError}
								>
									<div
										className="body-actions prep-actions"
										data-prep-actions
										tabIndex={-1}
									>
										<Button
											disabled={decision.designRows.some((x) => x.invalid) || decision.fitting.errors.length > 0}
											onClick={save}
										>
											Save preparation
										</Button>
										{gaps.length > 0 && (
											<Button
												variant="outline"
												onClick={() =>
													beginReading(gaps.map((g) => g.field.key))
												}
											>
												Record missing or stale readings
											</Button>
										)}
									</div>
									<Setup book={book} input={input} patch={patch} />
									<FittingChoices book={book} input={input} decision={decision}
										cutoffs={cutoffs} unit={displayUnit} patch={patch} />
									<DesignFields
										decision={decision}
										input={input}
										unit={displayUnit}
										patch={patch}
									/>

									{book.intakes.map((intake) => (
										<p key={intake.id}>
											SAMPLE · {intake.tag} · {formatDay(intake.received)} ·{" "}
											{intake.returned
												? "Returned · History only. A new copy needs a new intake and assessment."
												: !intake.revision || !intake.revision.proposals.length
													? "No saved finished target."
													: intake.revision.basisVersion !== book.basis
														? "Earlier piece basis. History only."
														: "In hand. Review the matching finished targets below."}
										</p>
									))}
									<SampleTargets
										decision={decision}
										input={input}
										unit={displayUnit}
										patch={patch}
									/>
									<BodyRows
										decision={decision}
										input={input}
										unit={displayUnit}
										patch={patch}
										guide={beginReading}
									/>
									{decision.bodyRows.length > 0 && (
										<div className="body-actions">
											<Button
												disabled={decision.designRows.some((x) => x.invalid)}
												onClick={save}
											>
												Save selected preparation
											</Button>
										</div>
									)}
								</fieldset>
							</>
						)}
					</>
				))}
		</dialog>
	);
}
