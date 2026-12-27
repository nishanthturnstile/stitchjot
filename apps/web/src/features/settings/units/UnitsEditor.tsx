import { useEffect, useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { Check } from "lucide-react";
import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { RadioGroup, RadioGroupItem } from "@/ui/radio-group";
import { Input } from "@/ui/input";
import { afterWorkspaceVisible } from "@/ui/viewport";
import { settings, lookup, save, read, stopSettingsSave } from "../../studio/workspace/api";
import { command, deliveryBufferDays, labels, weeklyCapacity, type Command, type Saved } from "./model";
import { lost } from "../../access/session/Workspace";
import { overviewChanged } from "../../overview/updates";
const pending = "pending-unit";
const deadline = () => AbortSignal.timeout(12000);
const fields = (saved: Saved) => ({
	unit: saved.unit,
	freeFix: String(saved.freeFixDays ?? ""),
	capacity: String(saved.weeklyCapacity ?? ""),
	buffer: String(saved.deliveryBufferDays),
});
export function UnitsEditor({ saved, focusPlanning }: { saved: Saved; focusPlanning?: boolean }) {
	const client = useQueryClient();
	const [base, setBase] = useState(saved);
	const [state, set] = useState(
		sessionStorage.getItem(pending) ? "Check save" : "",
	);
	const attempt = useRef<Command | null>(null);
	const mounted = useRef(true);
	const stopping = useRef(false);
	const heading = useRef<HTMLHeadingElement>(null);
	const planning = useRef<HTMLLegendElement>(null);
	useEffect(() => {
		mounted.current = true;
		return () => { mounted.current = false; };
	}, []);
	useEffect(() => afterWorkspaceVisible(() => {
		const target = focusPlanning ? planning.current : heading.current;
		target?.focus({ preventScroll: true });
		if (focusPlanning) target?.scrollIntoView({ block: "start" });
	}), [focusPlanning]);
	const form = useForm({
		defaultValues: fields(saved),
		onSubmit: async ({ value }) => {
			if (stopping.current) return;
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
			const capacity = value.capacity === "" ? null : Number(value.capacity);
			const buffer = Number(value.buffer);
			if (capacity !== null && (!/^\d+$/.test(value.capacity) || !weeklyCapacity.safeParse(capacity).success)) {
				set("Enter a weekly capacity from 1 to 100,000 pieces, or leave it blank.");
				return;
			}
			if (!/^\d+$/.test(value.buffer) || !deliveryBufferDays.safeParse(buffer).success) {
				set("Enter a delivery buffer from 0 to 36,500 whole days.");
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
							weeklyCapacity: capacity,
							deliveryBufferDays: buffer,
						}));
			const id = request?.id ?? previous;
			if (!id) return;
			if (request) {
				attempt.current = request;
				sessionStorage.setItem(pending, request.id);
			}
			set("Saving…");
			try {
				// A retry may be following a committed write whose reply was lost.
				let result = previous ? await lookup({ data: previous, signal: deadline() }) : undefined;
				if (request && (!result || result.status === "missing"))
					result = await save({ data: request, signal: deadline() });
				if (!result || !settle(result, id) || result.status !== "saved") return;
				const latest = await read({ signal: deadline() }).catch(() => ({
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
				if (mounted.current && sessionStorage.getItem(pending) === id) set("Save not confirmed");
			}
		},
	});
	function settle(result: Awaited<ReturnType<typeof save>>, id: string, stop = false): boolean {
		if (sessionStorage.getItem(pending) !== id) return false;
		if (result.status === "denied" || ("current" in result && result.current.workspace !== saved.workspace)) {
			lost();
			return false;
		}
		if (result.status === "missing" || result.status === "unavailable" ||
			result.status === "read" || (stop && result.status === "conflict"))
			throw Error();
		if (result.status === "saved") overviewChanged(client, saved.workspace);

		// If the owner left Settings, the mounted editor will reconcile this ID.
		if (!mounted.current) return false;
		sessionStorage.removeItem(pending);
		attempt.current = null;
		client.setQueryData(settings(saved.workspace).queryKey, result);
		setBase(result.current);
		if (result.status === "conflict") {
			set("Conflict");
			return true;
		}
		form.reset(fields(result.current));
		if (result.status === "abandoned") set("Pending save stopped. Showing the saved settings.");
		else if (stop) set("Save was already recorded. Showing the saved settings.");
		else set(result.committed === result.current.version
			? "Saved"
			: "Saved earlier. Showing the latest choice.");
		return true;
	}
	async function stopPending() {
		const id = sessionStorage.getItem(pending);
		if (!id || stopping.current || form.state.isSubmitting) return;
		stopping.current = true;
		set("Stopping save…");
		try {
			settle(await stopSettingsSave({ data: id, signal: deadline() }), id, true);
		} catch {
			if (mounted.current && sessionStorage.getItem(pending) === id)
				set("Stop not confirmed");
		} finally {
			stopping.current = false;
		}
	}
	useEffect(() => {
		if (
			!form.state.isDirty &&
			!sessionStorage.getItem(pending) &&
			state !== "Conflict" &&
			!attempt.current &&
			saved.version > base.version
		) {
			setBase(saved);
			form.reset(fields(saved));
			set("");
		}
	}, [saved, base, form, state]);
	const uncertain = ["Check save", "Save not confirmed", "Stop not confirmed"].includes(state);
	const locked = uncertain || state === "Saving…" || state === "Stopping save…";
	return (
		<section>
			<h1 ref={heading} tabIndex={-1}>Settings</h1>
			<p>Set up your measurement, fitting and planning preferences.</p>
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
								disabled={locked}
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
								disabled={locked}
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
				<fieldset>
					<legend ref={planning} tabIndex={-1}>Work planning</legend>
					<form.Field name="capacity">
						{(field) => (
							<label className="grid gap-2">
								Weekly capacity in pieces
								<Input
									inputMode="numeric"
									value={field.state.value}
									disabled={locked}
									aria-describedby="capacity-help"
									onChange={(e) => {
										field.handleChange(e.target.value);
										set("Unsaved");
									}}
								/>
								<span className="client-hint" id="capacity-help">
									Count Monday to Sunday. Leave blank to track work without a limit.
								</span>
							</label>
						)}
					</form.Field>
					<form.Field name="buffer">
						{(field) => (
							<label className="grid gap-2">
								Delivery buffer in days
								<Input
									inputMode="numeric"
									value={field.state.value}
									disabled={locked}
									aria-describedby="buffer-help"
									onChange={(e) => {
										field.handleChange(e.target.value);
										set("Unsaved");
									}}
								/>
								<span className="client-hint" id="buffer-help">
									Number of calendar days to finish before a promise. Enter 0 to plan for the promised day.
								</span>
							</label>
						)}
					</form.Field>
				</fieldset>
				<div role="status">
					{state === "Conflict" ? (
						<>
							Changed elsewhere. Saved: {base.unit && labels[base.unit]}, capacity{" "}
							{base.weeklyCapacity ?? "unset"}, {base.deliveryBufferDays} buffer days.
							Your edits are still here.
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
				{uncertain && (
					<Button type="button" variant="outline" onClick={() => void stopPending()}>
						Stop pending save
					</Button>
				)}
				{state === "Conflict" && (
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							form.reset(fields(base));
							set("");
						}}
					>
						Use saved choice
					</Button>
				)}
			</form>
		</section>
	);
}
