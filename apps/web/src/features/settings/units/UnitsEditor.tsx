import { useEffect, useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { Check } from "lucide-react";
import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { RadioGroup, RadioGroupItem } from "@/ui/radio-group";
import { Input } from "@/ui/input";
import { settings, lookup, save, read } from "../../studio/workspace/api";
import { command, labels, type Command, type Saved } from "./model";
import { lost } from "../../access/session/Workspace";
const pending = "pending-unit";
export function UnitsEditor({ saved }: { saved: Saved }) {
	const client = useQueryClient();
	const [base, setBase] = useState(saved);
	const [state, set] = useState(
		sessionStorage.getItem(pending) ? "Check save" : "",
	);
	const attempt = useRef<Command | null>(null);
	const form = useForm({
		defaultValues: { unit: saved.unit, freeFix: String(saved.freeFixDays ?? "") },
		onSubmit: async ({ value }) => {
			const previous = sessionStorage.getItem(pending);
			if (
				!previous &&
				(!value.unit || !["Unsaved", "Conflict"].includes(state))
			)
				return;
			const days = value.freeFix === "" ? null : Number(value.freeFix);
			if (days !== null && (!/^\d+$/.test(value.freeFix) || days > 36500)) {
				set("Enter free-fix days as a whole number, or leave the field blank.");
				return;
			}
			const request =
				attempt.current ??
				(previous
					? null
					: command.parse({
							id: crypto.randomUUID(),
							version: base.version,
							unit: value.unit,
							freeFixDays: days,
						}));
			if (request) {
				attempt.current = request;
				sessionStorage.setItem(pending, request.id);
			}
			set("Saving…");
			try {
				// A retry may be following a committed write whose reply was lost.
				const receipt = previous ? await lookup({ data: previous }) : null;
				const response =
					receipt && receipt.status !== "missing"
						? receipt
						: request
							? await save({ data: request })
							: receipt!;

				if (response.status === "denied") {
					lost();
					return;
				}
				if (response.status === "unavailable" || response.status === "missing")
					throw Error();
				if (response.current.workspace !== saved.workspace) {
					lost();
					return;
				}
				sessionStorage.removeItem(pending);
				attempt.current = null;
				client.setQueryData(settings(saved.workspace).queryKey, response);
				setBase(response.current);
				if (response.status === "conflict") {
					set("Conflict");
					return;
				}
				form.reset({ unit: response.current.unit, freeFix: String(response.current.freeFixDays ?? "") });
				set(
					response.committed === response.current.version
						? "Saved"
						: "Saved earlier. Showing the latest choice.",
				);
				const latest = await read().catch(() => ({
					status: "unavailable" as const,
				}));
				if (
					latest.status === "denied" ||
					("current" in latest && latest.current.workspace !== saved.workspace)
				)
					lost();
				else if ("current" in latest)
					client.setQueryData(settings(saved.workspace).queryKey, latest);
			} catch {
				set("Save not confirmed");
			}
		},
	});
	useEffect(() => {
		if (
			!form.state.isDirty &&
			!sessionStorage.getItem(pending) &&
			state !== "Conflict" &&
			!attempt.current &&
			saved.version > base.version
		) {
			setBase(saved);
			form.reset({ unit: saved.unit, freeFix: String(saved.freeFixDays ?? "") });
			set("");
		}
	}, [saved, base, form, state]);
	const uncertain = ["Check save", "Save not confirmed"].includes(state);
	return (
		<section>
			<h1>Settings</h1>
			<p>Choose the units you use when measuring.</p>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void form.handleSubmit();
				}}
			>
				<form.Field name="unit">
					{(f) => (
						<fieldset>
							<legend id="units">Measurement units</legend>
							<RadioGroup
								aria-labelledby="units"
								value={f.state.value ?? ""}
								disabled={uncertain || state === "Saving…"}
								onValueChange={(v) => {
									f.handleChange(v as Command["unit"]);
									set("Unsaved");
								}}
							>
								{(["in", "cm"] as const).map((u) => (
									<label key={u} className="choice">
										<RadioGroupItem value={u} />
										{labels[u]}
										<span>{u}</span>
									</label>
								))}
							</RadioGroup>
						</fieldset>
					)}
				</form.Field>
				<form.Field name="freeFix">
					{(field) => (
						<label className="grid gap-2">
							Free-fix period in days
							<Input
								inputMode="numeric"
								value={field.state.value}
								disabled={uncertain || state === "Saving…"}
								aria-describedby="free-fix-help"
								onChange={(e) => {
									field.handleChange(e.target.value);
									set("Unsaved");
								}}
							/>
							<span className="client-hint" id="free-fix-help">
								Count from handover. Enter 0 for the handover day only or leave
								blank to decide case by case.
							</span>
						</label>
					)}
				</form.Field>
				<div role="status">
					{state === "Conflict" ? (
						<>
							Changed elsewhere. Saved: {saved.unit && labels[saved.unit]}. Your
							choice is still selected.
						</>
					) : state === "Saved" ? (
						<>
							<Check />
							Saved
						</>
					) : state === "Check save" ? (
						"A previous save needs checking."
					) : (
						state ||
						"Saved: " + (saved.unit ? labels[saved.unit] : "Not chosen")
					)}
				</div>
				<form.Subscribe selector={(s) => s.isSubmitting}>
					{(busy) => (
						<Button
							type="submit"
							disabled={
								busy || (!uncertain && !["Unsaved", "Conflict"].includes(state))
							}
						>
							{busy ? (
								<>
									<Spinner aria-hidden />
									Saving…
								</>
							) : uncertain ? (
								attempt.current ? (
									"Retry save"
								) : (
									"Check save"
								)
							) : state === "Conflict" ? (
								"Save my choice"
							) : (
								"Save"
							)}
						</Button>
					)}
				</form.Subscribe>
				{(state === "Conflict" || (uncertain && !attempt.current)) && (
					<Button
						variant="outline"
						onClick={() => {
							sessionStorage.removeItem(pending);
							form.reset({ unit: saved.unit, freeFix: String(saved.freeFixDays ?? "") });
							setBase(saved);
							set("");
						}}
					>
						{uncertain ? "Dismiss and review" : "Use saved choice"}
					</Button>
				)}
			</form>
		</section>
	);
}
