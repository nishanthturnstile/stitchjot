import { pendingKey, pendingReceipt } from "./pending";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/ui/button";
import "./samples.css";
import { formatDay, type Job } from "../orders/model";
import { useMeasurementDialog } from "../measurements/Measurements";
import { Editor } from "../measurements/Editor";
import { units, type Unit } from "../measurements/model";
import { sampleRequest } from "./api";
import { opensFastening, paths } from "./dictionary";
import { Assess, Copy } from "./Forms";
import { Guide } from "./Guide";
import { HistoryView, type Mode } from "./History";
import type { Request, Result, Revision, Write, Link } from "./model";

const offlineNotice = "Offline. Keep this screen open and reconnect to save.";
async function send(data: Request): Promise<Result> {
	try {
		return await sampleRequest({ data, signal: AbortSignal.timeout(15000) });
	} catch {
		return { status: "unavailable" };
	}
}
export function Samples({ job }: { job: Job }) {
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, show] = useState(false);
	const receipts = job.articles.filter((a) => a.kind === "Sample garment");
	return (
		<>
			<Button variant="outline" ref={trigger} onClick={() => show(true)}>
				Sample measurements
			</Button>
			{open && (
				<Book
					job={job}
					receipts={receipts}
					close={() => {
						show(false);
						requestAnimationFrame(() => trigger.current?.focus());
					}}
				/>
			)}
		</>
	);
}

function Book({
	job,
	receipts,
	close,
}: {
	job: Job;
	receipts: Job["articles"];
	close: () => void;
}) {
	const cache = useQueryClient();
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});

	const [article, choose] = useState(
		() =>
			pendingReceipt(workspace, job.item, receipts) ?? receipts[0]?.id ?? "",
	);
	const key = pendingKey(workspace, job.item, article);
	const link: Link = { article, item: job.item, wearer: job.wearer };
	const [command, mark] = useState(() => sessionStorage.getItem(key));
	const [pending, hold] = useState<Write>();
	const [notice, say] = useState("");
	const [offline, setOffline] = useState(!navigator.onLine);
	useEffect(() => {
		const sync = () => {
			setOffline(!navigator.onLine);
			if (navigator.onLine)
				say((previous) => (previous === offlineNotice ? "" : previous));
		};
		window.addEventListener("online", sync);
		window.addEventListener("offline", sync);
		return () => {
			window.removeEventListener("online", sync);
			window.removeEventListener("offline", sync);
		};
	}, []);
	const [busy, wait] = useState(false);
	const lock = useRef(false);

	const [selected, select] = useState<Revision>();
	const [edit, start] = useState<
		Mode & Pick<Write, "job" | "custom" | "version" | "basisVersion">
	>();
	const [unit, setUnit] = useState<Unit>();
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	useMeasurementDialog(dialog);
	const history = useQuery({
		queryKey: [workspace, "sample", job.item, job.wearer, article],
		enabled: !!article,
		retry: false,
		gcTime: 0,
		networkMode: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		queryFn: async () => {
			const result = await send({ op: "list", ...link });
			if (result.status === "unavailable") throw Error("Sample unavailable");
			return result;
		},
	});
	const c = history.data?.status === "history" ? history.data : null;
	const intake = receipts.find((a) => a.id === article);
	const current = c?.rows[0];
	const row = selected ?? current;
	const displayUnit = unit ?? c?.unit ?? "in";
	const latest = row?.version === current?.version;
	const matched = row?.basisVersion === c?.basisVersion;
	const writable =
		c && !c.archived && !c.returned && !history.isError && latest;
	useEffect(() => {
		const el =
			notice && notice !== "Saved"
				? dialog.current?.querySelector<HTMLElement>("[role=alert]")
				: heading.current;
		el?.focus({ preventScroll: true });
		dialog.current?.scrollTo(0, 0);
	}, [notice, selected, edit, article]);
	function cancel() {
		if (busy || (command && edit)) return;
		if (edit) {
			if (window.confirm("Discard unsaved sample changes?")) {
				start(undefined);
				if (!latest) select(current);
				say("");
			}
		} else close();
	}
	useBlocker({
		shouldBlockFn: () => {
			cancel();
			return true;
		},
		enableBeforeUnload: () => !!edit,
	});
	async function submit(intent?: Write, abandon = false) {
		if (lock.current) return;
		if (!navigator.onLine) {
			say(offlineNotice);
			return;
		}
		const id = intent?.command ?? command;
		if (!id) return;
		lock.current = true;
		wait(true);
		say("");
		try {
			if (intent) {
				sessionStorage.setItem(key, id);
				mark(id);
				hold(intent);
			}
			let result = await send(
				intent ?? { op: "check", command: id, abandon, ...link },
			);
			if (result.status === "missing" && pending) result = await send(pending);
			if (result.status === "missing" || result.status === "unavailable") {
				say(
					result.status === "missing"
						? "No receipt yet. Check again or cancel the unsaved command."
						: "Save unconfirmed. Keep this screen open and check the receipt.",
				);
				return;
			}
			if (result.status === "denied" && !intent) {
				say("Access denied. Sign in again and reopen this receipt.");
				return;
			}
			sessionStorage.removeItem(key);
			mark(null);
			hold(undefined);
			if (result.status === "saved") {
				select(result.row);
				start(undefined);
				say("Saved");
				await history.refetch();
				void cache.invalidateQueries({ queryKey: [workspace, "orders"] });
				return;
			}
			if (result.status === "returned" || result.status === "stale")
				await history.refetch();
			say(
				result.status === "returned"
					? "Returned sample. No new copy can be saved. Discard edits to see history."
					: result.status === "stale"
						? "A newer revision or changed piece exists. Discard edits to review it."
						: result.status === "abandoned"
							? "Uncommitted save cancelled."
							: result.status === "denied"
								? "Access denied. Check the wearer, item and receipt."
								: "Cannot save. Review the selected source, unit, date and current assessment.",
			);
		} finally {
			lock.current = false;
			wait(false);
		}
	}
	function save(change: Write["edit"]) {
		if (!edit) return;
		void submit({
			op: "save",
			command: crypto.randomUUID(),
			...link,
			version: edit.version,
			job: edit.job,
			custom: edit.custom,
			basisVersion: edit.basisVersion,
			edit: change,
		});
	}
	function begin(m: Mode) {
		say("");
		if (c) {
			select(row);
			start({
				...m,
				version: row?.version ?? 0,
				job: c.job,
				custom: c.custom,
				basisVersion: c.basisVersion,
			});
		}
	}
	const list = paths(edit?.job ?? c?.job ?? "");
	const title =
		edit?.kind === "assess"
			? edit.update
				? "Update assessment"
				: "Assess sample"
			: edit?.kind === "read"
				? "Finished readings"
				: edit?.kind === "copy"
					? "Propose finished target"
					: "Sample measurements";
	return (
		<dialog
			className="body-book sample-book"
			aria-label="Sample measurements"
			ref={dialog}
			onCancel={(e) => {
				e.preventDefault();
				cancel();
			}}
		>
			<div className="body-title">
				<h2 tabIndex={-1} ref={heading} className="text-lg font-semibold">
					{notice === "Saved" ? "Saved · " : ""}
					{title}
					{row && !edit ? " · revision " + row.version : ""}
				</h2>
				{edit && !command && !busy && (
					<p className="text-muted-foreground">Unsaved changes</p>
				)}

				{!edit && (
					<Button variant="outline" disabled={busy} onClick={close}>
						Close
					</Button>
				)}
			</div>
			{notice && notice !== "Saved" && (
				<p role="alert" tabIndex={-1}>
					{notice}
				</p>
			)}
			{offline && (
				<p className="body-warning" role="status">
					Offline · Keep this screen open. Reconnect to save. Nothing is sent
					automatically.
				</p>
			)}
			{busy ? (
				<p role="status">Saving or checking receipt…</p>
			) : (
				command && (
					<div className="body-actions">
						<Button onClick={() => void submit()}>
							Check save{pending ? " and retry if missing" : ""}
						</Button>
						{!pending ? (
							<Button
								variant="outline"
								onClick={() => void submit(undefined, true)}
							>
								Check and cancel if unsaved
							</Button>
						) : (
							<Button
								variant="outline"
								onClick={() => {
									if (
										window.confirm(
											"Leave? Only the save reference will remain.",
										)
									)
										close();
								}}
							>
								Leave and check later
							</Button>
						)}
					</div>
				)
			)}
			{!article ? (
				<p>
					{job.name} · {job.custom || job.job} · No sample for this piece. Use
					Receive article under Customer property and choose Sample garment.
				</p>
			) : (
				<>
					{!edit && receipts.length > 1 && (
						<label>
							Article receipt
							<select
								disabled={busy || !!command}
								value={article}
								onChange={(e) => {
									choose(e.target.value);
									select(undefined);
									say("");
									mark(
										sessionStorage.getItem(
											pendingKey(workspace, job.item, e.target.value),
										),
									);
								}}
							>
								{receipts.map((a) => (
									<option key={a.id} value={a.id}>
										{a.tag} · {a.received} · receipt {a.receivedVersion} ·{" "}
										{(a.id === article && c ? c.returned : a.returned)
											? "Returned"
											: "In hand"}
									</option>
								))}
							</select>
						</label>
					)}
					{history.isError && (
						<p role="alert" tabIndex={-1}>
							Cannot refresh sample history.{" "}
							<Button onClick={() => void history.refetch()}>Try again</Button>
						</p>
					)}
					{!c ? (
						<p role="status">
							{history.isFetching
								? "Opening receipt…"
								: history.isError
									? "Keep this screen open and reconnect."
									: "Access denied. Check sign-in and access to this piece."}
						</p>
					) : (
						<>
							{edit?.kind !== "read" && (
								<div className="body-context">
									<strong>
										{c.name} · Item {job.position} · {c.custom || c.job}
									</strong>
									<p>
										SAMPLE · {c.tag} ·{" "}
										{c.returned
											? "Returned " + formatDay(c.returned)
											: "In hand"}{" "}
										· {displayUnit}
									</p>
									<span>
										Receipt {intake?.receivedVersion} · Received{" "}
										{formatDay(c.received)} · {c.condition}
									</span>
									<p>
										<span>
											Owner · {c.owner} · Booking contact · {c.family}
										</span>
									</p>
									{row && edit?.kind !== "assess" && (
										<p>
											{formatDay(row.day)} · Fits now? {row.assessment.fits}
										</p>
									)}
								</div>
							)}
							{c.returned && (
								<p className="body-warning">
									Returned · History only. The sample must be in hand. Receive
									it under a new receipt and assess it before a new copy.
								</p>
							)}
							{c.archived && <p>Archived · History only</p>}
							<fieldset className="space-y-4" disabled={busy || !!command}>
								{edit?.kind === "assess" ? (
									<Assess
										context={c}
										prior={row}
										update={!!edit.update}
										save={save}
										cancel={cancel}
									/>
								) : edit?.kind === "read" && row ? (
									<Editor
										context={{ ...c, unit: displayUnit }}
										wearer={job.wearer}
										item={job.item}
										target={edit.target}
										sample={{
											paths: list,
											tag: c.tag,
											retake: !!edit.retake,
											support: (field) =>
												opensFastening(field)
													? "Unfastened and relaxed"
													: "Fastened and relaxed",
											item: job.position,
											custody: c.returned ? "Returned" : "In hand",
											fit: row.assessment.fits,
											receipt: intake?.receivedVersion,
											guide: (f) => (
												<Guide path={list.find((p) => p.key === f.key)!} />
											),
										}}
										prior={{
											...row,
											id: article,
											garment: edit.custom || edit.job,
											style: edit.job,
										}}
										save={(w) =>
											save(
												w.target
													? {
															action: edit.retake ? "retake" : "correct",
															target: w.target,
															changes: w.changes,
														}
													: {
															action: "continue",
															target: null,
															changes: w.changes,
														},
											)
										}
										cancel={cancel}
									/>
								) : edit?.kind === "copy" ? (
									<Copy
										source={edit.source}
										unit={displayUnit}
										save={save}
										cancel={cancel}
									/>
								) : (
									<>
										{!row && (
											<p>
												No assessment for this receipt. A photo or flat width
												alone cannot supply a finished round.
											</p>
										)}
										{row && (
											<>
												<div className="grid gap-3 sm:grid-cols-2">
													<label>
														Revision history
														<select
															value={row.version}
															onChange={(e) => {
																select(
																	c.rows.find(
																		(r) => r.version === Number(e.target.value),
																	),
																);
																say("");
															}}
														>
															{c.rows.map((r) => (
																<option key={r.version} value={r.version}>
																	{r.day} · revision {r.version} ·{" "}
																	{
																		{
																			assess: "Assessment",
																			reassess: "Updated assessment",
																			continue: "Readings",
																			correct: "Correction",
																			retake: "New mark",
																			copy: "Proposed target",
																		}[r.action]
																	}
																</option>
															))}
														</select>
													</label>
													<label>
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
												{!latest && (
													<p className="body-warning">
														Earlier revision · View only
													</p>
												)}
												{!matched && (
													<p className="body-warning">
														History only ·{" "}
														{row.basisVersion === null
															? "This assessment predates design tracking."
															: "The piece changed since this assessment."}{" "}
														Start a fresh assessment and measure at the current
														marks.
													</p>
												)}
												<HistoryView
													previous={c.rows.find(
														(r) => r.version === row.version - 1,
													)}
													row={row}
													unit={displayUnit}
													editable={!!writable && matched}
													begin={begin}
												/>
											</>
										)}
										{writable && matched && row && (
											<Button
												variant="outline"
												onClick={() => begin({ kind: "assess", update: true })}
											>
												Update assessment
											</Button>
										)}
										{writable && (
											<Button
												variant={row ? "outline" : "default"}
												onClick={() => begin({ kind: "assess" })}
											>
												{row ? "Start fresh assessment" : "Assess sample"}
											</Button>
										)}
										<p className="text-muted-foreground">
											Private proposals only. Body checks remain separate. No
											permission to cut.
										</p>
									</>
								)}
							</fieldset>
						</>
					)}
				</>
			)}
		</dialog>
	);
}
