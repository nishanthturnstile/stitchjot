import { photoReply } from "./response";
import { failureReference } from "../model";
import { lost } from "../../access/session/Workspace";
import { useState, useEffect, useRef } from "react";
import { LockKeyhole } from "lucide-react";
import { CheckField } from "@/ui/check-field";
import { Button } from "@/ui/button";
import type { Person, Result } from "../model";
export async function sendPhoto(
	person: Person,
	file: File,
	command: string,
): Promise<Result> {
	const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
	const digest = Array.from(new Uint8Array(hash), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
	const response = await fetch("/api/attachments", {
		method: "POST",
		body: file,
		signal: AbortSignal.timeout(45000),
		headers: {
			"x-photo": JSON.stringify({
				op: "photo",
				id: person.id,
				command,
				version: person.version,
				capture: true,
				digest,
			}),
		},
	});
	return photoReply(response);
}
export function Photo({
	person,
	contactName,
	originalVersion,
	checking,
	error: readError,
	refresh,
	save,
	locked,
	cancel,
}: {
	person: Person;
	contactName: string;
	originalVersion: number;
	checking: boolean;
	error: Error | null;
	refresh: () => void;
	save: (file: File) => void;
	locked: boolean;
	cancel: () => void;
}) {
	const [permission, allow] = useState<number>();
	const allowed = permission === person.version;
	const [file, choose] = useState<File>();
	const [issue, error] = useState("");
	const [preview, show] = useState("");
	useEffect(() => {
		if (!file) {
			show("");
			return;
		}
		const url = URL.createObjectURL(file);
		show(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);
	return (
		<fieldset className="client-capture" disabled={locked}>
			{person.contact && <p className="client-hint">Contact: {contactName}</p>}
			<p className="client-context">
				<LockKeyhole aria-hidden />
				Private reference only. This does not give permission to share.
			</p>
			{readError && (
				<p role="alert">
					Couldn’t check photo eligibility.{failureReference(readError)}{" "}
					<Button variant="outline" onClick={refresh}>
						Check wearer
					</Button>
				</p>
			)}
			{originalVersion !== person.version && !allowed && (
				<p role="alert">
					Details changed for {person.name}. Confirm this is still the right
					wearer before saving.
				</p>
			)}
			<CheckField
				checked={allowed}
				change={(v) => {
					allow(v ? person.version : undefined);
					if (v) refresh();
					else choose(undefined);
					error("");
				}}
			>
				I have permission to take and keep this photo of {person.name}.
			</CheckField>

			{allowed && !readError && (
				<>
					<label className="client-picker">
						Choose or take a photo
						<input
							className="block w-full min-h-target"
							aria-describedby="photo-limits"
							type="file"
							disabled={checking || locked}
							accept="image/jpeg,image/png,image/webp"
							onChange={(e) => {
								const next = e.target.files?.[0];
								const valid =
									next &&
									next.size > 0 &&
									next.size <= 10485760 &&
									["image/jpeg", "image/png", "image/webp"].includes(next.type);
								error(
									next && !valid
										? "Choose a JPEG, PNG or WebP up to 10 MiB."
										: "",
								);
								choose(valid ? next : undefined);
							}}
						/>
					</label>
					<p className="client-hint" id="photo-limits">
						One single-frame JPEG, PNG or WebP, up to 10 MiB and 25 megapixels.
					</p>
				</>
			)}
			{issue && <p role="alert">{issue}</p>}
			{preview && file && !readError && (
				<figure>
					<img src={preview} alt="Unsaved reference preview" />
					<figcaption className="client-hint">
						Preview only · Not saved yet
					</figcaption>
				</figure>
			)}
			<div className="client-actions client-footer">
				{file && (
					<Button
						disabled={locked || !allowed || checking || !!readError}
						onClick={() => save(file)}
					>
						Save photo
					</Button>
				)}
				<Button disabled={locked} variant="outline" onClick={cancel}>
					Cancel
				</Button>
			</div>
		</fieldset>
	);
}
export function SavedPhoto({ id, name }: { id: string; name: string }) {
	const element = useRef<HTMLDivElement>(null);
	const [src, show] = useState("");
	const [issue, fail] = useState<string>();
	const [revision, retry] = useState(0);
	useEffect(() => {
		const controller = new AbortController();
		let url = "";
		async function load() {
			try {
				const res = await fetch("/api/attachments/" + id, {
					cache: "no-store",
					signal: controller.signal,
				});
				if (res.status === 401) {
					lost();
					return;
				}
				if (!res.ok || res.headers.get("content-type") !== "image/webp")
					throw Error(res.headers.get("x-request-id") ?? "");
				const blob = await res.blob();
				if (controller.signal.aborted) return;
				url = URL.createObjectURL(blob);
				show(url);
			} catch (e) {
				if (!controller.signal.aborted) fail(failureReference(e));
			}
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					observer.disconnect();
					void load();
				}
			},
			{ rootMargin: "320px" },
		);
		observer.observe(element.current!);
		return () => {
			observer.disconnect();
			controller.abort();
			if (url) URL.revokeObjectURL(url);
		};
	}, [id, revision]);
	return (
		<div ref={element} className="min-h-target">
			{issue !== undefined ? (
				<p role="alert">
					Saved photo unavailable. Check storage or recover the backup.{issue}{" "}
					<Button
						variant="outline"
						onClick={() => {
							fail(undefined);
							show("");
							retry((n) => n + 1);
						}}
					>
						Retry photo
					</Button>
				</p>
			) : src ? (
				<img
					src={src}
					alt={"Private reference for " + name}
					onError={() => fail("")}
				/>
			) : (
				<p>Loading photo…</p>
			)}
		</div>
	);
}
