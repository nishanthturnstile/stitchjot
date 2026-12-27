import { afterWorkspaceVisible, focusWhenVisible } from "@/ui/viewport";
import { useEffect, useRef, useState } from "react";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CircleCheck, Info } from "lucide-react";
import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { lost } from "../access/session/Workspace";
import { clientAction } from "./api";
import { Profile } from "./Profile";
import { ErasureRecovery, Privacy } from "./privacy/Privacy";
import { pendingErasure } from "./privacy/request";
import { erasureQueue } from "./privacy/api";
import { overviewChanged } from "../overview/updates";
import { Directory } from "./find/Directory";
import { Editor, type Target } from "./save/Editor";
import { Photo, sendPhoto } from "./reference-photo/Photo";
import {
	failureReference,
	pendingKey,
	type Person,
	type Result,
} from "./model";

type Task =
	| { mode: "edit"; target: Target }
	| { mode: "photo" | "archive" | "privacy"; person: Person };
type Attempt = { command: string; send: () => Promise<Result> };
export function Clients({
	id,
	select,
}: {
	id: string | undefined;
	select: (id?: string) => void;
}) {
	const workspace = useRouteContext({
		from: "/_workspace",
		select: (c) => c.entry,
	});
	const cache = useQueryClient();
	const privacy = useQuery(erasureQueue(workspace));
	const confirmedErasure = privacy.data?.status === "available" ? privacy.data.commands[0] : undefined;
	const [archived, filter] = useState(false);
	const [task, edit] = useState<Task>();
	const [erased, markErased] = useState(false);
	const [message, say] = useState("");
	const [latest, compare] = useState<Person>();
	const [saved, setSaved] = useState(false);
	const [busy, wait] = useState(false);
	const [pending, hold] = useState(() => sessionStorage.getItem(pendingKey));
	const attempt = useRef<Attempt | null>(null);
	const working = useRef(false);
	const dirty = useRef(false);
	const origin = useRef<{ id?: string; top: number } | null>(null);
	const returningFromPrivacy = useRef(false);
	const title = useRef<HTMLHeadingElement>(null);
	const feedback = useRef<HTMLDivElement>(null);
	const changes = useRef<BroadcastChannel | null>(null);
	useEffect(() => {
		if (!("BroadcastChannel" in window)) return;
		const channel = new BroadcastChannel("stitch-clients");
		changes.current = channel;
		channel.onmessage = () => {
			void cache.invalidateQueries({ queryKey: [workspace, "clients"] });
			void cache.invalidateQueries({ queryKey: [workspace, "orders"] });
		};
		return () => {
			changes.current = null;
			channel.close();
		};
	}, [cache, workspace]);
	useBlocker({
		shouldBlockFn: ({ action }) => {
			if (working.current) return true;
			// Client tasks share the directory or profile URL.
			if (action === "BACK" && task && !pending) {
				cancel();
				return true;
			}
			if (dirty.current && !confirm("Discard unsaved changes?")) return true;
			if (task) {
				dirty.current = false;
				// A discarded form must not retain a file through its retry closure.
				attempt.current = null;
				edit(undefined);
				compare(undefined);
			}
			return false;
		},
		enableBeforeUnload: () => dirty.current && !document.body.hidden,
	});
	const detail = useQuery({
		queryKey: [workspace, "clients", "person", id],
		enabled: !!id,
		retry: false,
		networkMode: "always",
		gcTime: 0,
		queryFn: async ({ signal }) => {
			if (!id) throw Error();
			const r = await clientAction({ data: { op: "open", id }, signal });
			if (r.status === "denied") lost();
			if (r.status !== "opened")
				throw Error(r.status === "unavailable" ? r.requestId : r.status);
			return r.record;
		},
	});
	const data = detail.data;
	const privacyInvalidated = task?.mode !== "privacy" ? undefined
		: detail.error?.message === "missing" ? "missing"
		: data && data.person.version !== task.person.version ? "changed" : undefined;
	const blockedPhoto =
		task?.mode === "photo" &&
		(data?.person.minor ||
			data?.family.archived ||
			detail.error?.message === "missing");
	useEffect(() => {
		if (blockedPhoto) {
			// Preserve only the opaque command if an earlier reply is still uncertain.
			attempt.current = null;
			begin();
			say("Photo capture stopped. This wearer is no longer eligible.");
		}
	}, [blockedPhoto]);
	useEffect(() => {
		if (!busy && (pending || (task && message))) feedback.current?.focus();
	}, [busy, pending, task, message]);
	useEffect(() => {
		if (pending || (task && message)) return;
		if (task || id) {
			return focusWhenVisible(() => {
				if (!task && returningFromPrivacy.current && data && !detail.isError) {
					returningFromPrivacy.current = false;
					document.querySelector<HTMLElement>("[data-privacy-trigger]")?.focus();
					return;
				}
				window.scrollTo(0, 0);
				title.current?.focus({ preventScroll: true });
			});
		}
		const previous = origin.current;
		return afterWorkspaceVisible(() => {
			const row = previous?.id
				? document.querySelector<HTMLElement>(
						'[data-row="' + previous.id + '"]',
					)
				: null;
			if (previous && (row || !previous.id)) {
				window.scrollTo(0, previous.top);
				const target =
					row ??
					document.querySelector<HTMLElement>(".directory .client-bar button");
				if (target) {
					if (row) row.tabIndex = -1;
					target.focus({ preventScroll: true });
					target.scrollIntoView({ block: "nearest" });
				}
			} else document.querySelector<HTMLElement>(".directory h1")?.focus();
			origin.current = null;
		});
	}, [task, id, data?.person.id, pending, detail.isError, message]);
	function open(value?: string) {
		say("");
		select(value);
	}
	function begin(t?: Task) {
		dirty.current = false;
		setSaved(false);
		edit(t);
		markErased(false);
		compare(undefined);
		say("");
	}
	function privacyChanged(changed = true) {
		if (changed) markErased(true);
		changes.current?.postMessage("refresh");
		localStorage.setItem("stitch-privacy:" + workspace, crypto.randomUUID());
		cache.removeQueries({ queryKey: [workspace], type: "inactive" });
		void cache.cancelQueries({ queryKey: [workspace] }).then(
			() => cache.invalidateQueries({ queryKey: [workspace] }),
		);
		overviewChanged(cache, workspace);
	}
	function cancel() {
		if (dirty.current && !confirm("Discard unsaved changes?")) return;
		if (task?.mode === "privacy") {
			if (erased || privacyInvalidated === "missing") {
				begin();
				open();
				return;
			}
			returningFromPrivacy.current = true;
		}
		begin();
		if (id) void detail.refetch();
	}
	async function save(next?: Attempt, abandon = false) {
		if (working.current) return;
		const command = next?.command ?? pending;
		if (!command) return;
		if (next) {
			attempt.current = next;
			sessionStorage.setItem(pendingKey, command);
			hold(command);
		}
		working.current = true;
		wait(true);
		say("");
		try {
			let result = next
				? await next.send()
				: await clientAction({ data: { op: "check", command, abandon } });
			if (result.status === "missing" && !next && attempt.current && !abandon)
				result = await attempt.current.send();
			if (result.status === "denied") {
				lost();
				return;
			}
			if (result.status === "processing") {
				say("This photo is still being processed. Check again shortly.");
				return;
			}
			if (result.status === "unavailable") throw Error(result.requestId);
			if (result.status === "missing" && !next && !attempt.current) {
				say(
					"No confirmed save yet. Check again or stop this attempt before replacing it.",
				);
				return;
			}
			sessionStorage.removeItem(pendingKey);
			hold(null);
			attempt.current = null;
			if (result.status === "saved") {
				changes.current?.postMessage("refresh");
				begin();
				setSaved(true);
				say(
					!next
						? "Save confirmed. Showing the latest record."
						: "Saved at " +
								new Date().toLocaleTimeString([], {
									hour: "numeric",
									minute: "2-digit",
								}),
				);
				working.current = false;
				if (task?.mode === "archive") {
					origin.current = null;
					filter(!task.person.archived);
					select();
				} else if (
					result.op === "save" &&
					result.id !== id &&
					!(task?.mode === "edit" && task.target.current)
				) {
					// An edit to Meena's shared address must not switch away from Priya.
					filter(false);
					select(result.id);
				}
				await Promise.all([
					cache.invalidateQueries({ queryKey: [workspace, "clients"] }),
					cache.invalidateQueries({ queryKey: [workspace, "orders"] }),
				]);
			} else if (result.status === "blocked" && task?.mode === "photo") {
				begin();
				say(
					"Photo capture stopped. Check the wearer’s eligibility before continuing.",
				);
				await detail.refetch();
			} else if (result.status === "conflict") {
				const fresh = await detail.refetch();
				if (task?.mode === "photo") {
					// Keep the same mounted form and File. Permission is version-bound.
					say(
						fresh.isError
							? "Check the wearer again before saving." +
									failureReference(fresh.error)
							: "Wearer details changed. Review the wearer and confirm permission again.",
					);
				} else if (task?.mode === "edit" && (fresh.isError || !fresh.data)) {
					say(
						"This record changed elsewhere. Reconnect and save again to compare. Your edit is still here.",
					);
				} else if (task?.mode === "edit" && fresh.data) {
					const target = task.target.current;
					compare(target?.contact ? fresh.data.person : fresh.data.family);
				} else {
					begin();
					say(
						"This record changed elsewhere. Review the saved details and try again.",
					);
				}
			} else if (result.status === "abandoned") {
				begin();
				say("Attempt stopped. No change was saved.");
			} else
				say(
					result.status === "invalid"
						? task?.mode === "photo"
							? "Choose a valid, smaller single-frame JPEG, PNG or WebP. The processed photo must fit 2 MiB."
							: "Check the details before saving again."
						: "This action is no longer available. Check the contact and photo permission.",
				);
		} catch (error) {
			say(
				(task?.mode === "photo"
					? "Wearer saved. Photo save not confirmed. Check the connection and retry."
					: "Save not confirmed. Reconnect and check before trying again.") +
					failureReference(error),
			);
		} finally {
			working.current = false;
			wait(false);
		}
	}
	const locked = busy || !!pending;
	return (
		<main
			className="clients"
			data-view={task ? "task" : id ? "profile" : "directory"}
		>
			<div
				className="client-feedback"
				data-saved={saved}
				ref={feedback}
				tabIndex={-1}
				aria-live="polite"
			>
				{busy ? (
					<p>
						<Spinner />{" "}
						{pending && !attempt.current ? "Checking save…" : "Saving…"}
					</p>
				) : (
					message && (
						<p>
							{saved ? <CircleCheck aria-hidden /> : <Info aria-hidden />}
							{message}
						</p>
					)
				)}
				{pending && !busy && (
					<div className="client-actions">
						<Button onClick={() => void save()}>
							{attempt.current ? "Check and retry" : "Check previous save"}
						</Button>
						<Button
							variant="outline"
							onClick={() => void save(undefined, true)}
						>
							Stop attempt
						</Button>
					</div>
				)}
			</div>
			{!task && (erased || confirmedErasure || sessionStorage.getItem(pendingErasure)) && (
				<ErasureRecovery onChanged={privacyChanged} confirmedCommand={confirmedErasure}
					initial={confirmedErasure ? "pending" : undefined} />
			)}
			{/* Keep the in-memory query and page, never put search text in the URL. */}
			<div hidden={!!id || !!task} inert={locked}>
				<Directory
					{...{ workspace, archived }}
					select={(value) => {
						origin.current = { id: value, top: window.scrollY };
						open(value);
					}}
					filter={(value) => {
						say("");
						filter(value);
					}}
					create={() => {
						origin.current = { top: window.scrollY };
						begin({ mode: "edit", target: {} });
					}}
				/>
			</div>
			{task ? (
				<section
					className="client-task"
					onChangeCapture={() => {
						if (task.mode === "edit" || task.mode === "photo") dirty.current = true;
					}}
					onKeyDown={(event) => {
						if (event.key === "Escape" && !locked) cancel();
					}}
				>
					<Button variant="ghost" disabled={locked} onClick={cancel}>
						<ArrowLeft aria-hidden data-icon="inline-start" />
						{id && !(task.mode === "privacy" && (erased || privacyInvalidated === "missing"))
							? "Back to profile" : "Clients"}
					</Button>
					<div className="client-paper">
						<h1 ref={title} tabIndex={-1}>
							{task.mode === "edit"
								? task.target.current
									? "Edit " + task.target.current.name
									: task.target.parent
										? "Add wearer"
										: "New client"
								: task.mode === "photo"
									? "Reference photo for " +
										(data?.person.name ?? task.person.name)
									: task.mode === "privacy" ? erased || privacyInvalidated ? "Privacy request" : "Privacy for " + task.person.name
									: (task.person.archived ? "Restore " : "Archive ") +
										task.person.name +
										"?"}
						</h1>
						{task.mode === "edit" ? (
							<Editor
								{...{ locked, cancel, latest }}
								target={task.target}
								submit={(input) =>
									void save({
										command: input.command,
										send: () => clientAction({ data: input }),
									})
								}
							/>
						) : task.mode === "photo" ? (
							blockedPhoto || !data ? null : (
								<Photo
									person={data.person}
									contactName={data.family.name}
									originalVersion={task.person.version}
									checking={detail.isFetching}
									error={detail.error}
									refresh={() => void detail.refetch()}
									{...{ locked, cancel }}
									save={(file) => {
										const command = crypto.randomUUID();
										void save({
											command,
											send: () => sendPhoto(data.person, file, command),
										});
									}}
								/>
							)
						) : task.mode === "privacy" ? (
							<Privacy key={task.person.id} person={task.person} archived={data?.family.archived ?? task.person.archived}
								invalidated={privacyInvalidated} onChanged={privacyChanged}
								onUncertain={() => privacyChanged(false)} />
						) : (
							<>
								<p>
									{task.person.archived
										? "Return this contact and all linked wearers to the active list. You can edit their details again."
										: "Hide this contact and all linked wearers from the active list. Their details and photos are kept. You can restore them from Archived."}
								</p>
								<div className="client-actions client-footer">
									<Button disabled={locked} variant="outline" onClick={cancel}>
										Cancel
									</Button>
									<Button
										disabled={locked}
										onClick={() => {
											const command = crypto.randomUUID();
											void save({
												command,
												send: () =>
													clientAction({
														data: {
															op: "archive",
															command,
															id: task.person.id,
															version: task.person.version,
															archived: !task.person.archived,
														},
													}),
											});
										}}
									>
										{task.person.archived
											? "Restore to Clients"
											: "Archive contact"}
									</Button>
								</div>
							</>
						)}
					</div>
				</section>
			) : id ? (
				<section className="client-profile" inert={locked}>
					<Button variant="ghost" onClick={() => open()}>
						<ArrowLeft data-icon="inline-start" aria-hidden />
						Clients
					</Button>
					{detail.isError ? (
						<div className="client-paper" role="alert">
							<h1 ref={title} tabIndex={-1}>
								Couldn’t open this wearer.
							</h1>
							<p>
								Check your connection or choose another name from Clients.
								{failureReference(detail.error)}
							</p>
							<Button onClick={() => void detail.refetch()}>Retry</Button>
						</div>
					) : !data ? (
						<h1 ref={title} tabIndex={-1}>
							Opening wearer…
						</h1>
					) : (
						<Profile
							record={data}
							title={title}
							select={open}
							edit={(person) =>
								begin({
									mode: "edit",
									target: person.contact
										? { current: person, parent: data.family }
										: { current: person },
								})
							}
							add={() =>
								begin({ mode: "edit", target: { parent: data.family } })
							}
							photo={() => {
								begin({ mode: "photo", person: data.person });
								void detail.refetch();
							}}
							archive={() => begin({ mode: "archive", person: data.family })}
							privacy={() => begin({ mode: "privacy", person: data.person })}
						/>
					)}
				</section>
			) : null}
		</main>
	);
}
