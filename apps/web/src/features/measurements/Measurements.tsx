import { formatDay } from "../orders/model";
import { Ruler, ChevronRight } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WorkspaceVisible } from "../access/session/visibility";
import { Button } from "@/ui/button";
import { Editor, Summary, Warnings } from "./Editor";
import { unsupported } from "./dictionary";
import { measure } from "./api";
import {
	observationKey,
	units,
	type Fact,
	type Request,
	type Result,
	type Sitting,
	type Unit,
	type Write,
} from "./model";
import "./measurements.css";

async function send(data: Request): Promise<Result> {
	try {
		return await measure({ data, signal: AbortSignal.timeout(15000) });
	} catch {
		return { status: "unavailable" };
	}
}
type Props = { wearer: string; item?: string };
export function Measurements(props: Props) {
	const [open, show] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	return (
		<>
			<Button ref={trigger} variant="outline" onClick={() => show(true)}>
				<Ruler aria-hidden />
				Body measurements
			</Button>
			{open && (
				<Book
					{...props}
					close={() => {
						show(false);
						requestAnimationFrame(() => trigger.current?.focus());
					}}
				/>
			)}
		</>
	);
}
function Book({ wearer, item, close }: Props & { close: () => void }) {
	const cache = useQueryClient();
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});
	const [offline, setOffline] = useState(!navigator.onLine);
	useEffect(() => {
		function connectivity() {
			setOffline(!navigator.onLine);
		}
		window.addEventListener("online", connectivity);
		window.addEventListener("offline", connectivity);
		return () => {
			window.removeEventListener("online", connectivity);
			window.removeEventListener("offline", connectivity);
		};
	}, []);
	const dialog = useRef<HTMLDialogElement>(null);
	const title = useRef<HTMLHeadingElement>(null);
	const [edit, start] = useState<{
		prior: Sitting | null;
		target: Fact | null;
	}>();
	const [selected, select] = useState<Sitting>();
	const [unit, change] = useState<Unit>();
	const [notice, say] = useState("");
	const [busy, wait] = useState(false);
	const [pending, hold] = useState<Write>();
	const working = useRef(false);
	const key = "body:" + workspace + ":" + wearer + ":" + (item ?? "");
	const [command, mark] = useState(() => sessionStorage.getItem(key));
	const history = useQuery({
		queryKey: [workspace, "body", wearer, item],
		gcTime: 0,
		retry: false,
		networkMode: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		queryFn: async () => {
			const result = await send({ op: "list", wearer, item: item ?? null });
			// A failed refresh must leave the open editor and acknowledged result intact.
			if (result.status === "unavailable") throw Error("History unavailable");
			return result;
		},
	});
	const data = history.data;
	const c = data?.status === "history" ? data : null;
	const displayUnit = unit ?? c?.unit ?? "in";
	useMeasurementDialog(dialog);
	useEffect(() => {
		const root = dialog.current;
		const heading = edit
			? root?.querySelector<HTMLElement>(".body-heading,.body-context h3")
			: title.current;
		const destination =
			notice && notice !== "Saved"
				? root?.querySelector<HTMLElement>("[role=alert]")
				: heading;
		destination?.focus({ preventScroll: true });
		dialog.current?.scrollTo(0, 0);
	}, [selected, edit, notice]);
	function cancel() {
		if (busy || (command && edit)) return;
		if (edit) {
			if (window.confirm("Discard unsaved readings?")) {
				start(undefined);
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
		if (working.current) return;
		if (!navigator.onLine) {
			say("Offline. Reconnect to save. Keep this screen open.");
			return;
		}
		const id = intent?.command ?? command;
		if (!id) return;
		working.current = true;
		wait(true);
		try {
			if (intent) {
				sessionStorage.setItem(key, id);
				mark(id);
				hold(intent);
			}
			say("");
			let result = await send(intent ?? { op: "check", command: id, abandon });
			if (result.status === "missing" && pending) result = await send(pending);
			if (result.status === "unavailable" || result.status === "missing") {
				say(
					result.status === "missing"
						? "No receipt yet. Check again before starting another sitting."
						: "Save unconfirmed. Reconnect and check the receipt. Your open readings are kept.",
				);
				return;
			}
			if (result.status === "denied") {
				if (intent) {
					sessionStorage.removeItem(key);
					mark(null);
					hold(undefined);
				}
				say(
					"Access denied. Sign in with the original account and check the wearer and item.",
				);
				return;
			}
			sessionStorage.removeItem(key);
			mark(null);
			hold(undefined);
			if (result.status === "abandoned") {
				say("Previous save cancelled. Start again.");
				return;
			}
			if (result.status === "saved") {
				if (
					result.row.wearer !== wearer ||
					(item && result.row.item !== item)
				) {
					say("Saved for a different selection. Reopen the original wearer.");
					return;
				}
				select(result.row);
				start(undefined);
				say("Saved");
				await history.refetch();
				void cache.invalidateQueries({ queryKey: [workspace, "orders"] });
			} else {
				if (result.status === "stale") {
					const refreshed = await history.refetch();
					if (refreshed.data?.status === "history" && selected) {
						const newest = refreshed.data.rows.find(
							(r) => r.id === selected.id,
						);
						if (newest) select(newest);
					}
				}
				say(
					result.status === "stale"
						? "A newer revision or item change exists. Discard edits to review the saved record."
						: "Cannot save. Check the garment, date, unit and reading status.",
				);
			}
		} finally {
			working.current = false;
			wait(false);
		}
	}
	function begin(prior: Sitting | null, target: Fact | null = null) {
		say("");
		start({ prior, target });
	}
	const latest =
		!history.isError &&
		selected &&
		!c?.rows.some((s) => s.id === selected.id && s.version > selected.version);
	const corrected =
		selected?.observations.find((f) => observationKey(f) === selected.target) ??
		selected?.observations.find((f) => f.key === selected.target);
	return (
		<dialog
			ref={dialog}
			aria-label="Body measurements"
			className="body-book"
			onCancel={(e) => {
				e.preventDefault();
				cancel();
			}}
		>
			<div className={edit ? "sr-only" : "body-title"}>
				<h2 tabIndex={-1} ref={title} className="text-lg font-semibold">
					{notice === "Saved" ? "Saved · " : ""}
					{c?.name} · Body measurements{" "}
					{selected &&
						!edit &&
						"· " + selected.day + " · revision " + selected.version}
				</h2>
				{!edit && (
					<Button variant="outline" onClick={close}>
						Close
					</Button>
				)}
			</div>
			{offline && (
				<p className="body-warning" role="status">
					Offline · No edits will be sent automatically.
				</p>
			)}
			{notice && notice !== "Saved" && (
				<p tabIndex={-1} role="alert">
					{notice}
				</p>
			)}
			{busy ? (
				<p role="status">Saving or checking the receipt…</p>
			) : (
				command && (
					<Button onClick={() => void submit()}>
						Check save{pending ? " and retry if missing" : ""}
					</Button>
				)
			)}
			{!busy && command && !pending && (
				<Button variant="outline" onClick={() => void submit(undefined, true)}>
					Check and cancel if unsaved
				</Button>
			)}
			{command && edit && !busy && (
				<Button
					variant="outline"
					onClick={() => {
						if (
							window.confirm(
								"Leave this screen? Only the save reference will remain.",
							)
						)
							close();
					}}
				>
					Leave and check later
				</Button>
			)}
			{c && history.isError && (
				<div role="alert">
					History could not refresh.{" "}
					<Button variant="outline" onClick={() => void history.refetch()}>
						Reload history
					</Button>
				</div>
			)}
			{!c ? (
				history.isFetching ? (
					<p>Opening history…</p>
				) : (
					<>
						<p role="alert">
							{data?.status === "denied"
								? "Access denied. Check sign-in, wearer and item."
								: "History unavailable. Reconnect to open it."}
						</p>
						<Button onClick={() => void history.refetch()}>Try again</Button>
					</>
				)
			) : edit ? (
				<fieldset disabled={!!command || busy}>
					<Editor
						context={c}
						prior={edit.prior}
						target={edit.target}
						wearer={wearer}
						item={edit.prior ? edit.prior.item : (item ?? null)}
						save={(w) => void submit(w)}
						cancel={cancel}
					/>
				</fieldset>
			) : (
				<fieldset className="space-y-4" disabled={busy || !!command}>
					{selected ? (
						<>
							<p>
								{selected.garment}{" "}
								{selected.style !== selected.garment && "· " + selected.style} ·{" "}
								{selected.action === "correct"
									? "Correction of revision " + (selected.version - 1)
									: selected.action === "continue"
										? "Continued sitting"
										: "Original sitting"}{" "}
								· {selected.day}
							</p>
							<label>
								Display unit
								<select
									value={displayUnit}
									onChange={(e) => change(e.target.value as Unit)}
								>
									{units.map((u) => (
										<option key={u}>{u}</option>
									))}
								</select>
							</label>
							{!selected.observations.length && (
								<p>Incomplete · no readings recorded</p>
							)}
							{selected.observations.map((f) => (
								<section key={observationKey(f)} className="body-history-entry">
									{f === corrected && (
										<strong>Corrected in this revision</strong>
									)}
									<Summary fact={f} unit={displayUnit} />
									<p>{f.method}</p>
									{latest && !c.archived && (
										<Button
											variant="outline"
											onClick={() => begin(selected, f)}
										>
											{f.changed || (f.reads.length === 3 && !f.result)
												? "Re-mark and retake"
												: "Correct reading"}
										</Button>
									)}
								</section>
							))}
							{selected.version > 1 && (
								<Button
									variant="outline"
									onClick={() => {
										say("");
										select(
											c.rows.find(
												(r) =>
													r.id === selected.id &&
													r.version === selected.version - 1,
											),
										);
									}}
								>
									View previous revision
								</Button>
							)}
							<Warnings style={selected.style} facts={selected.observations} />
							<div className="flex gap-2 flex-wrap">
								{latest && !c.archived && selected.style !== unsupported && (
									<Button onClick={() => begin(selected)}>
										Continue sitting
									</Button>
								)}
								<Button
									variant="outline"
									onClick={() => {
										select(undefined);
										say("");
										void history.refetch();
									}}
								>
									All sittings
								</Button>
							</div>
						</>
					) : (
						<>
							{item && (
								<p>
									Selected piece · {c.custom || c.job} · for {c.name}
								</p>
							)}
							{!c.archived && (
								<Button onClick={() => begin(null)}>New sitting</Button>
							)}
							<h3 className="font-semibold">Dated history</h3>
							{!c.rows.length && (
								<p>
									No sittings recorded here yet. Start with the readings you
									have. You can finish later.
								</p>
							)}
							{c.rows.map((s) => (
								<Button
									className="body-row"
									variant="outline"
									key={s.id + s.version}
									onClick={() => select(s)}
								>
									<span>
										<strong>{s.garment}</strong>
										<span>
											{formatDay(s.day)} ·{" "}
											{s.action === "correct"
												? "Correction"
												: s.action === "continue"
													? "Continued"
													: "Sitting"}{" "}
											· revision {s.version}
										</span>
										<small>
											{s.observations.length || "No"}{" "}
											{s.observations.length === 1 ? "entry" : "entries"} ·{" "}
											{new Date(s.saved).toLocaleTimeString()}
										</small>
									</span>
									<ChevronRight aria-hidden />
								</Button>
							))}
						</>
					)}
				</fieldset>
			)}
		</dialog>
	);
}

export function useMeasurementDialog(
	dialog: React.RefObject<HTMLDialogElement | null>,
) {
	const visible = useContext(WorkspaceVisible);
	const lastFocus = useRef<HTMLElement | null>(null);
	useLayoutEffect(() => {
		if (!visible) return;
		const d = dialog.current!;
		const previous = lastFocus.current;
		d.showModal();
		if (previous && d.contains(previous)) previous.focus({ preventScroll: true });
		return () => d.close();
	}, [dialog, visible]);
	useEffect(() => {
		const d = dialog.current!;
		const viewport = window.visualViewport;
		let frame = 0;
		function revealFocus() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const active = document.activeElement;
				if (!d.open || !active || !d.contains(active)) return;
				const field = active.getBoundingClientRect();
				const panel = d.getBoundingClientRect();
				const context = d.querySelector(".body-context.pinned");
				const covered =
					context && !context.contains(active)
						? context.getBoundingClientRect().bottom
						: panel.top;
				const top = Math.max(panel.top, covered) + 8;
				const bottom =
					Math.min(
						panel.bottom,
						viewport
							? viewport.height + viewport.offsetTop
							: window.innerHeight,
					) - 8;
				if (field.top < top || field.height > bottom - top)
					d.scrollTop += field.top - top;
				else if (field.bottom > bottom) d.scrollTop += field.bottom - bottom;
			});
		}
		function fit() {
			if (!viewport || viewport.scale !== 1) return;
			d.style.setProperty("--available", viewport.height + "px");
			d.style.setProperty("--shift", viewport.offsetTop + "px");
			revealFocus();
		}
		function revealKeyboardFocus(event: FocusEvent) {
			if (!(event.target instanceof HTMLElement)) return;
			lastFocus.current = event.target;
			if (event.target.matches(":focus-visible")) revealFocus();
		}
		fit();
		d.addEventListener("focusin", revealKeyboardFocus);
		viewport?.addEventListener("resize", fit);
		return () => {
			cancelAnimationFrame(frame);
			d.removeEventListener("focusin", revealKeyboardFocus);
			viewport?.removeEventListener("resize", fit);
		};
	}, [dialog]);
}
