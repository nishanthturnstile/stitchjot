import { useEffect, useRef, useState } from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { lost } from "../../access/session/Workspace";
import type { Person } from "../model";
import { personErasure } from "./api";
import { pendingErasure, type ErasureResult } from "./request";

export function Privacy({
	person,
	archived,
	invalidated,
	onChanged,
	onUncertain,
}: {
	person: Person;
	archived: boolean;
	invalidated: "changed" | "missing" | undefined;
	onChanged: (status: "done" | "pending") => void;
	onUncertain: () => void;
}) {
	const [photos, includePhotos] = useState(false);
	const [busy, wait] = useState(false);
	const [message, say] = useState("");
	const [review, confirm] = useState(false);
	const [label, typeLabel] = useState("");
	const [result, showResult] = useState<ErasureResult["status"]>();
	const controller = useRef<AbortController | null>(null);
	const reviewTitle = useRef<HTMLHeadingElement>(null);
	const feedback = useRef<HTMLParagraphElement>(null);
	const reviewButton = useRef<HTMLButtonElement>(null);
	const returnToReview = useRef(false);
	useEffect(() => () => controller.current?.abort(), []);
	useEffect(() => {
		if (invalidated) controller.current?.abort();
	}, [invalidated]);
	useEffect(() => {
		const target = review
			? reviewTitle.current
			: returnToReview.current
				? reviewButton.current
				: null;
		if (target) {
			target.focus();
			returnToReview.current = false;
		}
	}, [review]);
	useEffect(() => {
		if (result === "done" || invalidated) feedback.current?.focus();
	}, [result, invalidated]);

	function keep() {
		returnToReview.current = true;
		confirm(false);
		typeLabel("");
		showResult(undefined);
	}

	async function saveExport() {
		if (invalidated || controller.current) return;
		const request = new AbortController();
		controller.current = request;
		wait(true);
		say("Preparing the private export…");
		try {
			const response = await fetch("/api/person-export", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					id: person.id,
					version: person.version,
					photos,
				}),
				signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
			});
			if (!response.ok) {
				if (response.status === 401) return lost();
				say(
					response.status === 409
						? "This person’s record changed. Return to the profile and reopen Privacy."
						: "Couldn’t export this record. Check access and your connection before retrying.",
				);
				return;
			}
			const blob = await response.blob();
			if (request.signal.aborted) return;
			const file = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = file;
			link.download = "stitchjot-person.json";
			link.click();
			setTimeout(() => URL.revokeObjectURL(file), 1000);
			say("Private export downloaded. Keep the file in a private location.");
		} catch {
			if (!request.signal.aborted)
				say(
					"Couldn’t download the export. Check the connection and try again.",
				);
		} finally {
			controller.current = null;
			if (!request.signal.aborted) wait(false);
		}
	}
	async function submitErasure() {
		if (
			invalidated ||
			busy ||
			result === "conflict" ||
			sessionStorage.getItem(pendingErasure)
		)
			return;
		const command = crypto.randomUUID();
		sessionStorage.setItem(pendingErasure, command);
		wait(true);
		try {
			const next = await personErasure({
				data: {
					op: "erase",
					id: person.id,
					version: person.version,
					command,
					confirmed: true,
				},
			});
			showResult(next.status);
			if (next.status === "denied") return lost();
			if (
				["done", "conflict", "blocked", "missing", "stopped"].includes(
					next.status,
				)
			)
				sessionStorage.removeItem(pendingErasure);
			if (next.status === "done" || next.status === "pending") onChanged(next.status);
			if (next.status === "unavailable") onUncertain();
		} catch {
			showResult("unavailable");
			onUncertain();
		} finally {
			wait(false);
		}
	}
	if (result === "done")
		return (
			<p role="status" ref={feedback} tabIndex={-1}>
				Erasure complete. The private records and affected photos have been
				removed or redacted.
			</p>
		);
	if (
		result === "pending" ||
		result === "unavailable" ||
		(!busy && sessionStorage.getItem(pendingErasure))
	)
		return (
			<ErasureRecovery
				onChanged={onChanged}
				initial={result === "pending" ? result : undefined}
			/>
		);
	if (invalidated)
		return (
			<p role="status" ref={feedback} tabIndex={-1}>
				{invalidated === "missing"
					? "This person’s record is no longer available. Return to Clients."
					: "This record changed in another tab. Return to the profile and reopen Privacy."}
			</p>
		);
	const role = person.contact ? "Linked wearer" : "Contact and wearer";
	if (review)
		return (
			<section
				className="space-y-4"
				aria-labelledby="erasure-review"
				onKeyDown={(event) => {
					if (event.key === "Escape" && !busy) {
						event.stopPropagation();
						keep();
					}
				}}
			>
				<h2
					id="erasure-review"
					className="text-xl font-semibold"
					tabIndex={-1}
					ref={reviewTitle}
				>
					Confirm permanent erasure
				</h2>
				<p>
					{role}
					{archived && " · Archived"}
				</p>
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (label === person.name) void submitErasure();
					}}
				>
					<p>
						{person.contact
							? "This permanently removes the wearer’s private details and affected photos. Their contact and other wearers keep their own records."
							: "This permanently removes the contact’s private details and affected photos. Linked wearers keep their own records."}
					</p>
					<p>
						Order balances and property still owed are preserved. Copies already
						downloaded or shared stay with their recipients.
					</p>
					<label className="grid gap-2">
						Type <strong>{person.name}</strong> to confirm
						<Input
							value={label}
							disabled={busy}
							onChange={(event) => typeLabel(event.target.value)}
							autoComplete="off"
						/>
					</label>
					<div className="client-actions">
						<Button
							variant="outline"
							type="button"
							disabled={busy}
							onClick={keep}
						>
							Keep this record
						</Button>
						<Button
							variant="destructive"
							type="submit"
							disabled={
								busy ||
								!!invalidated ||
								result === "conflict" ||
								label !== person.name
							}
						>
							Confirm erasure
						</Button>
					</div>
					<p role="status">
						{busy
							? "Checking and recording erasure…"
							: result === "conflict" || result === "missing"
								? "This record changed. Reopen the profile before confirming again."
								: result === "blocked"
									? "An upload is in progress. Wait for it to finish before confirming erasure."
									: ""}
					</p>
				</form>
			</section>
		);
	return (
		<div className="space-y-6">
			<section className="space-y-3" aria-labelledby="private-export">
				<h2 id="private-export" className="text-xl font-semibold">
					Private export
				</h2>
				<p>
					{role}
					{archived && " · Archived"}
				</p>
				<p>
					Download this person’s saved records as a JSON file. Shared orders
					include this person’s pieces and payments they made. Free-text notes
					and other wearers’ private records are excluded.
				</p>
				{!person.minor && (
					<label className="choice">
						<input
							type="checkbox"
							checked={photos}
							disabled={busy}
							onChange={(event) => includePhotos(event.target.checked)}
						/>
						<span>Include permitted reference photos for private use</span>
					</label>
				)}
				<Button type="button" disabled={busy} onClick={() => void saveExport()}>
					Download private export
				</Button>
				<p role="status">{message}</p>
			</section>
			<section
				className="space-y-3 border-t pt-5"
				aria-labelledby="permanent-erasure"
			>
				<h2 id="permanent-erasure" className="text-xl font-semibold">
					Permanently erase personal data
				</h2>
				<p>
					Archive hides a contact and their wearers from the active list.
					Erasure permanently removes the selected person’s private details and
					affected photos.
				</p>
				<Button
					ref={reviewButton}
					variant="outline"
					type="button"
					disabled={busy}
					onClick={() => confirm(true)}
				>
					Review erasure
				</Button>
			</section>
		</div>
	);
}

export function ErasureRecovery({
	onChanged,
	initial,
	confirmedCommand,
}: {
	onChanged: (status: "done") => void;
	initial?: "pending" | undefined;
	confirmedCommand?: string | undefined;
}) {
	const [busy, wait] = useState(false);
	const [last, set] = useState<{ command?: string | undefined; status?: ErasureResult["status"] | undefined }>({
		command: confirmedCommand,
		status: initial,
	});
	const state = confirmedCommand && confirmedCommand !== last.command ? initial : last.status;
	const heading = useRef<HTMLHeadingElement>(null);
	const feedback = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		if (initial) heading.current?.focus();
	}, [confirmedCommand, initial]);
	useEffect(() => {
		if (state === "done" || state === "stopped") feedback.current?.focus();
	}, [state]);
	async function check(op: "check" | "stop") {
		const command = confirmedCommand ?? sessionStorage.getItem(pendingErasure);
		if (!command || busy) return;
		wait(true);
		try {
			const result = await personErasure({ data: { op, command } });
			if (result.status === "denied") return lost();
			set({ command, status: result.status });
			if (result.status === "done" || result.status === "stopped") {
				if (sessionStorage.getItem(pendingErasure) === command)
					sessionStorage.removeItem(pendingErasure);
				if (result.status === "done") onChanged("done");
			}
		} catch {
			set({ command, status: "unavailable" });
		} finally {
			wait(false);
		}
	}
	return (
		<section className="space-y-3" aria-label="Previous erasure">
			<h2 className="text-xl font-semibold" tabIndex={-1} ref={heading}>
				Erasure status
			</h2>
			<p role="status" ref={feedback} tabIndex={-1}>
				{state === "done"
					? "Erasure complete. The private records and affected photos have been removed or redacted."
					: state === "pending"
						? "Erasure is pending. Affected records and photos are unavailable while cleanup completes."
						: state === "missing"
							? "The erasure has not been confirmed. Check again or stop the unconfirmed request."
							: state === "stopped"
								? "The unconfirmed request was stopped. Return to the profile to start a new review."
								: "A previous erasure needs checking."}
			</p>
			{state !== "done" && state !== "stopped" && (
				<div className="client-actions">
					<Button
						type="button"
						disabled={busy}
						onClick={() => void check("check")}
					>
						{busy ? "Checking erasure…" : "Check and retry erasure"}
					</Button>
					{!confirmedCommand && (state === "missing" || state === "unavailable") && (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() => void check("stop")}
						>
							Stop unconfirmed request
						</Button>
					)}
				</div>
			)}
		</section>
	);
}
