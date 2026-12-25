import { useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/ui/field";
import { Alert, AlertTitle } from "@/ui/alert";
import { CheckField } from "@/ui/check-field";
import { Input } from "@/ui/input";
import { Button } from "@/ui/button";
import {
	blank,
	saveSchema,
	type Person,
	type Edit,
	type Details,
} from "../model";
const labels = {
	name: "Name",
	phone: "Phone",
	email: "Email",
	whatsapp: "WhatsApp number",
	address: "Address",
	preferences: "Preferences",
	instructions: "Instructions",
};
export type Target = { current?: Person; parent?: Person };
export function Editor({
	target,
	submit,
	cancel,
	locked,
	latest,
}: {
	target: Target;
	submit: (edit: Edit) => void;
	cancel: () => void;
	locked: boolean;
	latest: Person | undefined;
}) {
	const { current, parent } = target;
	const [errors, setErrors] = useState<Record<string, string>>({});
	const summary = useRef<HTMLDivElement>(null);
	const initial = { ...blank };
	if (current)
		Object.assign(
			initial,
			Object.fromEntries(
				Object.keys(blank).map((k) => [k, current[k as keyof Details]]),
			),
		);
	const form = useForm({
		defaultValues: initial,
		onSubmit: ({ value }) => {
			const parsed = saveSchema.safeParse({
				op: "save",
				id: current?.id ?? null,
				contact: parent?.id ?? null,
				version: latest?.version ?? current?.version ?? parent?.version ?? 0,
				command: crypto.randomUUID(),
				details: value,
			});
			if (!parsed.success) {
				const issues: Record<string, string> = {};
				for (const issue of parsed.error.issues) {
					issues[String(issue.path.at(-1))] ??= issue.message;
				}
				setErrors(issues);
				requestAnimationFrame(() => summary.current?.focus());
				return;
			}
			setErrors({});
			submit(parsed.data);
		},
	});
	function control(k: keyof typeof labels) {
		return (
			<form.Field key={k} name={k}>
				{(field) => {
					const props = {
						id: "client-" + k,
						value: field.state.value,
						"aria-invalid": !!errors[k],
						"aria-describedby": errors[k] ? "error-" + k : undefined,
						onChange: (
							e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
						) => field.handleChange(e.target.value),
					};
					return (
						<Field data-invalid={!!errors[k]}>
							<FieldLabel htmlFor={props.id}>
								{labels[k]}
								{k === "name" || k === "phone" ? " (required)" : ""}
							</FieldLabel>
							{["address", "preferences", "instructions"].includes(k) ? (
								<textarea {...props} rows={2} />
							) : (
								<Input
									{...props}
									type={
										k === "email"
											? "email"
											: k === "phone" || k === "whatsapp"
												? "tel"
												: "text"
									}
								/>
							)}
							{errors[k] && (
								<FieldError id={"error-" + k}>{errors[k]}</FieldError>
							)}
							{latest && current && (
								<p className="client-context">Saved: {latest[k] || "—"}</p>
							)}
						</Field>
					);
				}}
			</form.Field>
		);
	}
	return (
		<form
			className="client-editor"
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				void form.handleSubmit();
			}}
		>
			{parent ? (
				<p className="client-context">
					Contact: <strong>{parent.name}</strong> · {parent.phone}
				</p>
			) : (
				<p className="client-hint">
					{current
						? "Contact details are shared with all linked wearers."
						: "Start with the contact. You can add other wearers after saving."}
				</p>
			)}
			{latest && (
				<Alert>
					<AlertTitle>Changed elsewhere. Compare before saving.</AlertTitle>
					{!current && (
						<p>
							Current contact: {latest.name} · {latest.phone}
						</p>
					)}
				</Alert>
			)}
			{Object.keys(errors).length > 0 && (
				<Alert variant="destructive" tabIndex={-1} ref={summary}>
					Check these details:
					{Object.entries(errors).map(([key, message]) => (
						<a
							className="flex min-h-target items-center underline"
							key={key}
							href={"#client-" + key}
							onClick={(event) => {
								event.preventDefault();
								document.getElementById("client-" + key)?.focus();
							}}
						>
							{labels[key as keyof typeof labels]}: {message}
						</a>
					))}
				</Alert>
			)}
			<fieldset disabled={locked}>
				<legend>{parent ? "Wearer details" : "Contact details"}</legend>
				<FieldGroup>
					{parent ? (
						control("name")
					) : (
						<>
							<div className="client-pair">
								{control("name")}
								{control("phone")}
							</div>
							<div className="client-pair">
								{control("email")}
								{control("whatsapp")}
							</div>
							{control("address")}
						</>
					)}
				</FieldGroup>
			</fieldset>
			<fieldset disabled={locked}>
				<legend>Wearer notes</legend>
				<p className="client-hint">
					{current
						? "Only for " + current.name + "."
						: parent
							? "Only for this wearer."
							: "These details belong to the contact, not to other wearers."}
				</p>
				<FieldGroup>
					{control("preferences")}
					{control("instructions")}
					<form.Field name="minor">
						{(f) => (
							<CheckField
								checked={f.state.value}
								change={(v) => f.handleChange(v)}
							>
								Minor — no reference photos
							</CheckField>
						)}
					</form.Field>
					{latest && current && (
						<p className="client-context">
							Saved minor status: {latest.minor ? "Yes" : "No"}
						</p>
					)}
				</FieldGroup>
			</fieldset>
			<div className="client-actions client-footer">
				<form.Subscribe selector={(s) => s.isDirty}>
					{(dirty) => (
						<p role="status" className="client-hint">
							{dirty && !locked ? "Unsaved changes" : ""}
						</p>
					)}
				</form.Subscribe>
				<Button type="submit" disabled={locked}>
					{latest
						? "Confirm new changes"
						: parent
							? "Save wearer"
							: "Save contact"}
				</Button>
				<Button
					variant="outline"
					type="button"
					disabled={locked}
					onClick={cancel}
				>
					{latest ? "Use saved details" : "Cancel"}
				</Button>
			</div>
		</form>
	);
}
