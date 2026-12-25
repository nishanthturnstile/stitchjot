import { useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/ui/field";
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
				setErrors(
					Object.fromEntries(
						parsed.error.issues.map((issue) => [
							String(issue.path.at(-1)),
							issue.message,
						]),
					),
				);
				requestAnimationFrame(() => summary.current?.focus());
				return;
			}
			setErrors({});
			submit(parsed.data);
		},
	});
	return (
		<form
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				void form.handleSubmit();
			}}
		>
			{parent && (
				<p>
					Contact: <strong>{parent.name}</strong>
				</p>
			)}
			{current && !parent && (
				<p>
					Phone and address apply to everyone under this contact. Notes and
					minor status apply only to {current.name}.
				</p>
			)}
			{latest && (
				<div role="alert">
					<strong>Changed elsewhere. Compare before saving.</strong>
					{!current && (
						<p>
							Current contact: {latest.name} · {latest.phone}
						</p>
					)}
				</div>
			)}
			{Object.keys(errors).length > 0 && (
				<div role="alert" tabIndex={-1} ref={summary}>
					Check these details:
					{Object.entries(errors).map(([key, message]) => (
						<a className="block underline" key={key} href={"#client-" + key}>
							{message}
						</a>
					))}
				</div>
			)}
			<fieldset disabled={locked}>
				<FieldGroup>
					{(Object.keys(labels) as (keyof typeof labels)[])
						.filter(
							(k) =>
								!parent || ["name", "preferences", "instructions"].includes(k),
						)
						.map((k) => (
							<form.Field key={k} name={k}>
								{(field) => {
									const props = {
										id: "client-" + k,
										value: field.state.value,
										"aria-invalid": !!errors[k],
										"aria-describedby": errors[k] ? "error-" + k : undefined,
										onChange: (
											e: React.ChangeEvent<
												HTMLInputElement | HTMLTextAreaElement
											>,
										) => field.handleChange(e.target.value),
									};
									return (
										<Field data-invalid={!!errors[k]}>
											<FieldLabel htmlFor={props.id}>
												{labels[k]}
												{k === "name" || k === "phone" ? " (required)" : ""}
											</FieldLabel>
											{["address", "preferences", "instructions"].includes(
												k,
											) ? (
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
											{latest && current && <p>Saved: {latest[k] || "—"}</p>}
										</Field>
									);
								}}
							</form.Field>
						))}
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
						<p>Saved minor status: {latest.minor ? "Yes" : "No"}</p>
					)}
				</FieldGroup>
			</fieldset>
			<form.Subscribe selector={(s) => s.isDirty}>
				{(dirty) => (
					<p role="status">{dirty && !locked ? "Unsaved changes" : ""}</p>
				)}
			</form.Subscribe>
			<div className="client-actions">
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
