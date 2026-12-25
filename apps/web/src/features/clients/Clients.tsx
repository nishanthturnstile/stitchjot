import { useEffect, useRef, useState } from "react";
import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, UsersRound } from "lucide-react";
import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { lost } from "../access/session/Workspace";
import { clientAction } from "./api";
import { Directory } from "./find/Directory";
import { Editor, type Target } from "./save/Editor";
import { Photo, SavedPhoto, sendPhoto } from "./reference-photo/Photo";
import {
	failureReference,
	pendingKey,
	type Person,
	type Result,
} from "./model";

type Task =
	| { mode: "edit"; target: Target }
	| { mode: "photo" | "archive"; person: Person };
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
	const [archived, filter] = useState(false);
	const [task, edit] = useState<Task>();
	const [message, say] = useState("");
	const [latest, compare] = useState<Person>();
	const [busy, wait] = useState(false);
	const [pending, hold] = useState(() => sessionStorage.getItem(pendingKey));
	const attempt = useRef<Attempt | null>(null);
	const working = useRef(false);
	const dirty = useRef(false);
	const last = useRef<string | undefined>(undefined);
	const title = useRef<HTMLHeadingElement>(null);
	const feedback = useRef<HTMLDivElement>(null);
	const changes = useRef<BroadcastChannel | null>(null);
	useEffect(() => {
		if (!("BroadcastChannel" in window)) return;
		const channel = new BroadcastChannel("stitch-clients");
		changes.current = channel;
		channel.onmessage = () => {
			void cache.invalidateQueries({ queryKey: [workspace, "clients"] });
		};
		return () => {
			changes.current = null;
			channel.close();
		};
	}, [cache, workspace]);
	useBlocker({
		shouldBlockFn: () => {
			if (working.current) return true;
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
		if (task || id) {
			title.current?.focus();
			last.current = id;
		} else {
			const old = last.current;
			requestAnimationFrame(() => {
				const row = old
					? document.querySelector<HTMLElement>('[data-row="' + old + '"]')
					: null;
				if (row) {
					row.tabIndex = -1;
					row.focus();
				} else document.querySelector<HTMLElement>(".directory h1")?.focus();
			});
		}
	}, [task, id, data?.person.id]);
	function begin(t?: Task) {
		dirty.current = false;
		edit(t);
		compare(undefined);
		say("");
	}
	function cancel() {
		if (dirty.current && !confirm("Discard unsaved changes?")) return;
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
					filter(!task.person.archived);
					select();
				} else if (
					result.op === "save" &&
					result.id !== id &&
					!(task?.mode === "edit" && task.target.current)
				) {
					// An edit to Meena's shared address must not switch away from Priya.
					select(result.id);
				}
				await cache.invalidateQueries({ queryKey: [workspace, "clients"] });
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
	const actions = (p: Person) => (
		<Button
			variant="outline"
			onClick={() =>
				begin({
					mode: "edit",
					target:
						p.contact && data
							? { current: p, parent: data.family }
							: { current: p },
				})
			}
		>
			{p.contact ? "Edit wearer" : "Edit contact"}
		</Button>
	);
	return (
		<main className="clients" data-selected={!!id} data-editing={!!task}>
			<div
				className="client-feedback"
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
					message && <p>{message}</p>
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
			<div className="client-grid">
				<div className="client-list" inert={locked || !!task}>
					<Directory
						{...{ workspace, id, archived }}
						select={(value) => {
							say("");
							select(value);
						}}
						filter={(value) => {
							filter(value);
							select();
						}}
						create={() => {
							filter(false);
							begin({ mode: "edit", target: {} });
						}}
					/>
				</div>
				{task ? (
					<section
						className="client-sheet"
						onChangeCapture={() => {
							dirty.current = true;
						}}
						onKeyDown={(event) => {
							if (event.key === "Escape" && !locked) cancel();
						}}
					>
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
						) : (
							<>
								<p>
									{task.person.archived
										? "Return this contact and all linked wearers to the active list."
										: "Hide this contact and all linked wearers from the active list. Their details and photos are kept. You can restore them from Archived."}
								</p>
								<div className="client-actions">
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
					</section>
				) : id ? (
					<section className="client-sheet" inert={locked}>
						<Button
							variant="ghost"
							onClick={() => {
								say("");
								select();
							}}
						>
							<ArrowLeft aria-hidden />
							Clients
						</Button>
						{detail.isError ? (
							<p role="alert">
								Couldn’t open this wearer.{failureReference(detail.error)}{" "}
								<Button onClick={() => void detail.refetch()}>Retry</Button>
							</p>
						) : !data ? (
							<p>Opening wearer…</p>
						) : (
							<>
								<header>
									<h1 ref={title} tabIndex={-1}>
										For {data.person.name}
									</h1>
									<p>
										Contact: {data.family.name} · {data.family.phone}
									</p>
									{data.family.archived && <strong>Archived</strong>}
								</header>
								<section>
									<div className="client-bar">
										<h2>Wearer details</h2>
										{!data.family.archived &&
											data.person.contact &&
											actions(data.person)}
									</div>
									{data.person.preferences && (
										<p>Preferences: {data.person.preferences}</p>
									)}
									{data.person.instructions && (
										<p>Instructions: {data.person.instructions}</p>
									)}
									{!data.person.preferences && !data.person.instructions && (
										<p>No preferences or instructions yet.</p>
									)}
								</section>
								<section>
									<div className="client-bar">
										<h2>Contact details</h2>
										{!data.family.archived && actions(data.family)}
									</div>
									<p>
										{data.family.name} · {data.family.phone}
									</p>
									{data.family.email && <p>{data.family.email}</p>}
									{data.family.address && <p>{data.family.address}</p>}
									{data.family.whatsapp && (
										<p>WhatsApp: {data.family.whatsapp}</p>
									)}
									{!data.family.archived && (
										<Button
											variant="ghost"
											onClick={() =>
												begin({ mode: "edit", target: { parent: data.family } })
											}
										>
											Add wearer
										</Button>
									)}
								</section>
								<section>
									<div className="client-bar">
										<h2>Reference photos</h2>
										{!data.person.minor && !data.family.archived && (
											<Button
												variant="outline"
												onClick={() => {
													begin({ mode: "photo", person: data.person });
													void detail.refetch();
												}}
											>
												<Camera aria-hidden />
												Add photo
											</Button>
										)}
									</div>
									{data.person.minor ? (
										<p>Photos are blocked for minors.</p>
									) : data.photos.length ? (
										<div className="client-photos">
											{data.photos.map((key) => (
												<SavedPhoto
													key={key}
													id={key}
													name={data.person.name}
												/>
											))}
										</div>
									) : (
										<p>No reference photos.</p>
									)}
								</section>
								<section>
									<h2>History</h2>
									<p>No work recorded for {data.person.name} yet.</p>
								</section>
								<Button
									variant="outline"
									onClick={() =>
										begin({ mode: "archive", person: data.family })
									}
								>
									{data.family.archived ? "Restore contact" : "Archive contact"}
								</Button>
							</>
						)}
					</section>
				) : (
					<div className="client-placeholder">
						<UsersRound aria-hidden />
						<h2>Select a wearer</h2>
						<p>Choose a name to see their details and private references.</p>
					</div>
				)}
			</div>
		</main>
	);
}
