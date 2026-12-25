import { useState, useEffect, useRef } from "react";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Alert } from "@/ui/alert";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { newPassword } from "../sign-in/model";
import { lost } from "../session/Workspace";
import { readSecurity, updateSecurity } from "./api";
import type { SecurityInput, Sheet } from "./model";
import { pendingSheet } from "./pending";
import { CodeSheet, hiddenNotice, watchDisclosure } from "./CodeSheet";

const titles = {
	generate: "Generate recovery codes",
	replace: "Replace recovery codes",
	remove: "End this session",
	others: "End all other sessions",
};
type Intent = Omit<SecurityInput, "password">;
const dates = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "medium",
});
function Confirm({
	intent,
	finish,
	cancel,
	device,
}: {
	device: string;
	intent: Intent;
	finish: (codes: Sheet | null, message: string) => void;
	cancel: () => void;
}) {
	const [error, setError] = useState("");
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.focus(), []);
	const kind = intent.action.kind;
	const form = useForm({
		defaultValues: { password: "" },
		onSubmit: async ({ value }) => {
			setError("");
			const disclosure = watchDisclosure();
			const previous = pendingSheet.get();
			const issuing = kind === "generate" || kind === "replace";
			try {
				if (issuing) pendingSheet.start(intent.id);
				const result = await updateSecurity({ data: { ...intent, ...value } });
				if (
					issuing &&
					result.status !== "unavailable" &&
					result.status !== "changed"
				) {
					if (previous) pendingSheet.start(previous);
					else pendingSheet.clear(intent.id);
				}
				switch (result.status) {
					case "denied":
						lost();
						return;
					case "changed":
						if (issuing && disclosure.interrupted) {
							finish(null, hiddenNotice);
							return;
						}
						finish(
							result.codes && result.generation
								? { codes: result.codes, generation: result.generation }
								: null,
							result.codes
								? ""
								: kind === "others"
									? "Other sessions ended."
									: "Session ended.",
						);
						return;
					case "invalid":
						setError(
							"Check your password and try again. If the session has ended, refresh the list.",
						);
						return;
					case "limited":
						setError("Too many attempts. Wait a minute and try again.");
						return;
					case "conflict":
						finish(
							null,
							"Security settings changed elsewhere. Review them before trying again.",
						);
						return;
					case "recorded":
						finish(
							null,
							"Already updated. If you missed your codes, replace them.",
						);
						return;
					case "unavailable":
						throw Error();
				}
			} catch {
				finish(
					null,
					"Change not confirmed. Check the updated list. If you didn’t see your codes, replace them.",
				);
			} finally {
				disclosure.stop();
			}
		},
	});
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				void form.handleSubmit();
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape" && !form.state.isSubmitting) cancel();
			}}
		>
			<h3>{titles[kind]}</h3>
			<p>
				{kind === "replace"
					? "Every old code will stop working immediately. Keep the new sheet somewhere private."
					: kind === "generate"
						? "Have a safe place ready for your codes. You’ll only see them once."
						: kind === "others"
							? "Every other browser will need to sign in again. You’ll stay signed in here."
							: device +
								" will need to sign in again. Unsaved edits may be lost."}
			</p>
			<form.Field
				name="password"
				validators={{
					onSubmit: ({ value }) =>
						newPassword.safeParse(value).success
							? undefined
							: "Enter your current password.",
				}}
			>
				{(f) => (
					<Field data-invalid={!!f.state.meta.errors.length}>
						<FieldLabel htmlFor="check-password">Current password</FieldLabel>
						<Input
							ref={input}
							type="password"
							id="check-password"
							autoComplete="current-password"
							value={f.state.value}
							onChange={(e) => f.handleChange(e.target.value)}
							aria-invalid={!!f.state.meta.errors.length}
							aria-describedby="check-error"
						/>
						<FieldError id="check-error">{f.state.meta.errors[0]}</FieldError>
					</Field>
				)}
			</form.Field>
			{error && <Alert variant="destructive">{error}</Alert>}
			<form.Subscribe selector={(s) => s.isSubmitting}>
				{(busy) => (
					<>
						<Button type="submit" disabled={busy}>
							{busy ? "Checking…" : titles[kind]}
						</Button>
						<Button variant="outline" disabled={busy} onClick={cancel}>
							Cancel
						</Button>
					</>
				)}
			</form.Subscribe>
		</form>
	);
}
export function Security({ workspace }: { workspace: string }) {
	const [intent, setIntent] = useState<Intent | null>(null);
	const [sheet, setSheet] = useState<Sheet | null>(null);
	const [message, setMessage] = useState("");
	const heading = useRef<HTMLHeadingElement>(null);
	const trigger = useRef<string>("");
	const selected = useRef("");
	const query = useQuery({
		queryKey: ["security", workspace],
		queryFn: () => readSecurity({ data: pendingSheet.get() }),
		retry: false,
		gcTime: 0,
		networkMode: "always",
		refetchOnWindowFocus: false,
	});
	const data = query.data;
	useEffect(() => {
		if (data?.status === "denied") lost();
	}, [data]);
	function start(action: SecurityInput["action"], id: string, device = "") {
		if (data?.status !== "ok") return;
		trigger.current = id;
		selected.current = device;
		setMessage("");
		setIntent({ id: crypto.randomUUID(), version: data.version, action });
	}
	function finish(sheet: Sheet | null, notice: string) {
		setSheet(sheet);
		setIntent(null);
		setMessage(notice);
		if (!sheet) {
			heading.current?.focus();
			void query.refetch();
		}
	}
	const kind = data?.status === "ok" && data.remaining ? "replace" : "generate";
	return (
		<section className="security" aria-labelledby="security-heading">
			<h2 id="security-heading" tabIndex={-1} ref={heading}>
				<ShieldCheck aria-hidden />
				Security
			</h2>
			{sheet ? (
				<CodeSheet
					sheet={sheet}
					done={(notice) => {
						if (!notice) pendingSheet.clear();
						setMessage(notice);
						setSheet(null);
						void query.refetch();
						heading.current?.focus();
					}}
				/>
			) : intent ? (
				<Confirm
					device={selected.current}
					intent={intent}
					finish={finish}
					cancel={() => {
						setIntent(null);
						requestAnimationFrame(() =>
							document.getElementById(trigger.current)?.focus(),
						);
					}}
				/>
			) : (
				<>
					{message && <p role="status">{message}</p>}
					{query.isFetching ? (
						<p>Checking your security settings…</p>
					) : query.isError || data?.status !== "ok" ? (
						<>
							<p>Couldn’t check your security settings.</p>
							<Button variant="outline" onClick={() => void query.refetch()}>
								Try again
							</Button>
						</>
					) : (
						<>
							{data.receipt !== null && pendingSheet.get() && (
								<p role="alert">
									{data.receipt
										? "Your previous request created a new sheet. Older codes won’t work. If you missed the new codes, replace them."
										: "Your previous request is not confirmed yet. Refresh the list before relying on a saved sheet."}
								</p>
							)}
							<div className="security-group">
								<h3>Recovery codes</h3>
								<p>
									{data.remaining
										? `${data.remaining} unused codes. Using one replaces the whole sheet.`
										: "No active codes. Keep a printed copy so you can reset a forgotten password."}
								</p>
								<Button
									id="make-codes"
									variant="outline"
									onClick={() => start({ kind }, "make-codes")}
								>
									{titles[kind]}
								</Button>
							</div>
							<div className="security-group">
								<h3>Active sessions</h3>
								<p>End a session if you no longer use that browser.</p>
								<ul>
									{data.sessions.map((s, i) => (
										<li key={s.id}>
											<strong>
												{s.device}
												{s.current ? " · This session" : ""}
											</strong>
											<span>Signed in {dates.format(new Date(s.created))}</span>
											<span>Expires {dates.format(new Date(s.expires))}</span>
											{!s.current && (
												<Button
													id={"device-" + i}
													variant="outline"
													aria-label={"End session " + i + " in " + s.device}
													onClick={() =>
														start(
															{ kind: "remove", target: s.id },
															"device-" + i,
															s.device +
																" (signed in " +
																dates.format(new Date(s.created)) +
																")",
														)
													}
												>
													End session
												</Button>
											)}
										</li>
									))}
								</ul>
								{data.more && (
									<p>
										Showing 50 sessions. Ending all others also includes those
										not shown.
									</p>
								)}
								{data.sessions.length > 1 && (
									<Button
										id="end-others"
										variant="destructive"
										onClick={() => start({ kind: "others" }, "end-others")}
									>
										{titles.others}
									</Button>
								)}
								<Button variant="ghost" onClick={() => void query.refetch()}>
									Refresh list
								</Button>
							</div>
						</>
					)}
				</>
			)}
		</section>
	);
}
