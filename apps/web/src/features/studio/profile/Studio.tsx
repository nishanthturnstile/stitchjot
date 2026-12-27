import { useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Ruler, Store } from "lucide-react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { RadioGroup, RadioGroupItem } from "@/ui/radio-group";
import { Spinner } from "@/ui/spinner";
import { useWorkspace } from "../../access/session/useWorkspace";
import { lost } from "../../access/session/Workspace";
import { settings, saveStudio, lookup } from "../workspace/api";
import { labels, type Saved } from "../../settings/units/model";
import { details, setup, type Setup } from "./model";
const pending = "pending-studio";
export function Studio() {
	const saved = useWorkspace();
	return saved ? <Profile key={saved.workspace} initial={saved} /> : null;
}
function Profile({ initial }: { initial: Saved }) {
	const [base, setBase] = useState(initial);
	const [units, showUnits] = useState(!initial.onboarded && !!initial.studio);
	const [status, setStatus] = useState<
		"idle" | "saved" | "retry" | "conflict" | "pending"
	>(sessionStorage.getItem(pending) ? "pending" : "idle");
	const request = useRef<Setup | null>(null);
	const query = useQueryClient();
	const navigate = useNavigate();
	const heading = useRef<HTMLHeadingElement>(null);
	const creating = !initial.onboarded;
	const frozen = status === "pending" || status === "retry";
	const form = useForm({
		defaultValues: {
			studio: initial.studio ?? "",
			tailor: initial.tailor ?? "",
			unit: initial.unit,
		},
		onSubmit: async ({ value }) => {
			const prior = sessionStorage.getItem(pending);
			if (
				!prior &&
				!units &&
				value.studio.trim() === base.studio &&
				value.tailor.trim() === base.tailor
			) {
				if (creating) showUnits(true);
				else setStatus("saved");
				return;
			}
			if (!prior) {
				const data = { id: crypto.randomUUID(), version: base.version };
				request.current = setup.parse(
					units
						? { ...data, action: "complete", unit: value.unit }
						: {
								...data,
								action: "profile",
								studio: value.studio,
								tailor: value.tailor,
							},
				);
				sessionStorage.setItem(pending, request.current.id);
			}
			try {
				const check = prior ? await lookup({ data: prior }) : null;
				const result =
					check && check.status !== "missing"
						? check
						: request.current
							? await saveStudio({ data: request.current })
							: null;
				if (result?.status === "denied") {
					lost();
					return;
				}
				if (!result || !("current" in result) || result.status === "missing" || result.status === "abandoned")
					throw Error();
				if (result.current.workspace !== initial.workspace) {
					lost();
					return;
				}
				sessionStorage.removeItem(pending);
				request.current = null;
				query.setQueryData(settings(initial.workspace).queryKey, result);
				const current = result.current;
				setBase(current);
				if (creating && current.onboarded) {
					await navigate({ to: "/dashboard", replace: true });
					return;
				}
				if (result.status === "conflict") {
					setStatus("conflict");
					return;
				}
				form.reset({
					studio: current.studio ?? "",
					tailor: current.tailor ?? "",
					unit: current.unit,
				});
				setStatus(creating ? "idle" : "saved");
				if (creating) showUnits(true);
			} catch {
				setStatus("retry");
			}
		},
	});
	useEffect(() => {
		heading.current?.focus();
	}, [units]);
	return (
		<main
			className={"access-page " + (creating ? "setup-page" : "settings-page")}
		>
			<section>
				{creating && (
					<div className="steps">
						<span>Step {units ? 2 : 1} of 2</span>
						<div>
							<i />
							<i data-filled={units} />
						</div>
					</div>
				)}
				<div className="studio-symbol">{units ? <Ruler /> : <Store />}</div>
				<h1 ref={heading} tabIndex={-1}>
					{units
						? "How do you measure?"
						: creating
							? "Tell us about your studio"
							: "Studio details"}
				</h1>
				<p>
					{units
						? "Choose the units you use most. You can change this in Settings."
						: creating
							? "A home workspace or a shop — give it a name that feels like yours."
							: "Update the names shown on your dashboard."}
				</p>
				<form
					noValidate
					onSubmit={(e) => {
						e.preventDefault();
						void form.handleSubmit();
					}}
				>
					<form.Subscribe selector={(s) => s.isSubmitting}>
						{(busy) => (
							<fieldset
								className="setup-fields"
								disabled={busy || frozen || status === "conflict"}
							>
								{units ? (
									<form.Field
										name="unit"
										validators={{
											onSubmit: ({ value }) =>
												!value && !frozen
													? "Choose a measurement unit."
													: undefined,
										}}
									>
										{(f) => (
											<Field>
												<span id="unit-label">Measurement units</span>
												<RadioGroup
													aria-labelledby="unit-label"
													value={f.state.value ?? ""}
													disabled={busy || frozen || status === "conflict"}
													onValueChange={(v) =>
														f.handleChange(v as Saved["unit"])
													}
												>
													{(["in", "cm"] as const).map((u) => (
														<label className="choice" key={u}>
															<RadioGroupItem value={u} />
															{labels[u]}
															<span>{u}</span>
														</label>
													))}
												</RadioGroup>
												<FieldError>{f.state.meta.errors[0]}</FieldError>
											</Field>
										)}
									</form.Field>
								) : (
									(["tailor", "studio"] as const).map((name) => (
										<form.Field
											key={name}
											name={name}
											validators={{
												onSubmit: ({ value }) =>
													frozen || details.shape[name].safeParse(value).success
														? undefined
														: name === "tailor"
															? "Enter your name (up to 60 characters)."
															: "Enter a studio name (up to 80 characters).",
											}}
										>
											{(f) => (
												<Field>
													<FieldLabel htmlFor={name}>
														{name === "studio"
															? "Studio or shop name"
															: "Your name"}
													</FieldLabel>
													<Input
														id={name}
														autoComplete={
															name === "studio" ? "organization" : "name"
														}
														maxLength={name === "studio" ? 80 : 60}
														value={f.state.value}
														onChange={(e) => {
															f.handleChange(e.target.value);
															setStatus("idle");
														}}
														aria-invalid={!!f.state.meta.errors.length}
														aria-describedby={name + "-error"}
													/>
													<FieldError id={name + "-error"}>
														{f.state.meta.errors[0]}
													</FieldError>
												</Field>
											)}
										</form.Field>
									))
								)}
							</fieldset>
						)}
					</form.Subscribe>
					{status !== "idle" && (
						<div role="status">
							{status === "retry" ? (
								"Save not confirmed. Check your connection and retry."
							) : status === "pending" ? (
								"Check the previous save before editing."
							) : status === "conflict" ? (
								<>
									Changed elsewhere. Saved: {base.studio} · {base.tailor}. Your
									entries are still shown.
								</>
							) : (
								<>
									<Check />
									Saved
								</>
							)}
						</div>
					)}
					<form.Subscribe selector={(s) => s.isSubmitting}>
						{(busy) => (
							<>
								<Button type="submit" disabled={busy || status === "conflict"}>
									{busy ? (
										<>
											<Spinner />
											Saving…
										</>
									) : frozen ? (
										request.current ? (
											"Retry save"
										) : (
											"Check save"
										)
									) : creating ? (
										<>
											{units ? "Open dashboard" : "Continue"}
											<ArrowRight />
										</>
									) : (
										"Save changes"
									)}
								</Button>
								{status === "conflict" && (
									<Button
										type="button"
										variant="outline"
										onClick={() => setStatus("idle")}
									>
										Review my changes
									</Button>
								)}
								{(status === "conflict" || (frozen && !request.current)) && (
									<Button
										type="button"
										variant="outline"
										disabled={busy}
										onClick={() => {
											sessionStorage.removeItem(pending);
											location.reload();
										}}
									>
										Reload saved details
									</Button>
								)}
								{units && !frozen && status !== "conflict" && (
									<Button
										type="button"
										variant="ghost"
										disabled={busy}
										onClick={() => showUnits(false)}
									>
										<ArrowLeft />
										Back
									</Button>
								)}
							</>
						)}
					</form.Subscribe>
				</form>
			</section>
		</main>
	);
}
