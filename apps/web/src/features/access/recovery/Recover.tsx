import { useRef, useState, useEffect } from "react";
import { useForm } from "@tanstack/react-form";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Alert } from "@/ui/alert";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { email, newPassword } from "../sign-in/model";
import { code, resetInput, type Sheet } from "./model";
import { reset } from "./api";
import { CodeSheet, hiddenNotice, watchDisclosure } from "./CodeSheet";

const labels = {
	email: "Email",
	code: "Recovery code",
	password: "New password",
	confirmation: "Confirm new password",
};
const fields = ["email", "code", "password", "confirmation"] as const;
export function Recover({ back }: { back: (notice?: string) => void }) {
	const [showCode, setShowCode] = useState(false);
	const [message, setMessage] = useState("");
	const [sheet, setSheet] = useState<Sheet | null>(null);
	const title = useRef<HTMLHeadingElement>(null);
	useEffect(() => title.current?.focus(), []);
	const form = useForm({
		defaultValues: { email: "", code: "", password: "", confirmation: "" },
		onSubmit: async ({ value }) => {
			setMessage("");
			const input = resetInput.safeParse(value);
			if (!input.success) {
				setMessage("Check the details and enter the same password twice.");
				return;
			}
			const disclosure = watchDisclosure();
			try {
				const result = await reset({ data: input.data });
				if (result.status === "changed") {
					form.reset();
					if (disclosure.interrupted) back("Password changed. " + hiddenNotice);
					else setSheet(result);
					return;
				}
				if (result.status === "unchanged") {
					setMessage("Choose a different password. Your code is still valid.");
					return;
				}
				if (result.status === "unavailable") throw Error();
				setMessage(
					result.status === "limited"
						? "Too many attempts. Wait a minute and try again."
						: "Couldn’t reset your password. Check the email and recovery code.",
				);
			} catch {
				setMessage(
					"Reset not confirmed. Try signing in with your new password. If it works, replace your codes in Settings. Otherwise try this code again.",
				);
			} finally {
				disclosure.stop();
			}
		},
	});
	if (sheet)
		return (
			<CodeSheet
				recovered
				sheet={sheet}
				done={(notice) => back(notice ? "Password changed. " + notice : "")}
			/>
		);
	return (
		<>
			<h1 tabIndex={-1} ref={title}>
				Reset your password
			</h1>
			<p>
				Use a printed recovery code. This signs out every device and replaces
				your old codes.
			</p>
			<form
				noValidate
				onSubmit={(e) => {
					e.preventDefault();
					void form.handleSubmit();
				}}
			>
				{fields.map((name) => (
					<form.Field
						key={name}
						name={name}
						validators={{
							onSubmit: ({ value, fieldApi }) => {
								if (name === "email")
									return email.safeParse(value).success
										? undefined
										: "Enter a valid email address.";
								if (name === "code")
									return code.safeParse(value).success
										? undefined
										: "Enter all eight groups from one code.";
								if (name === "confirmation")
									return value === fieldApi.form.getFieldValue("password")
										? undefined
										: "Passwords must match.";
								return newPassword.safeParse(value).success
									? undefined
									: "Use 12 to 128 characters.";
							},
						}}
					>
						{(field) => (
							<Field data-invalid={!!field.state.meta.errors.length}>
								<FieldLabel htmlFor={name}>{labels[name]}</FieldLabel>
								<Input
									id={name}
									name={name}
									type={
										name === "email"
											? "email"
											: name === "code" && showCode
												? "text"
												: "password"
									}
									autoComplete={
										name === "code"
											? "off"
											: name === "email"
												? "username"
												: "new-password"
									}
									autoCapitalize="none"
									required
									value={field.state.value}
									onChange={(e) => field.handleChange(e.target.value)}
									aria-invalid={!!field.state.meta.errors.length}
									aria-describedby={name + "-error"}
								/>
								{name === "code" && (
									<Button
										variant="link"
										type="button"
										aria-pressed={showCode}
										onClick={() => setShowCode(!showCode)}
									>
										{showCode ? "Hide code" : "Show code"}
									</Button>
								)}
								{name === "password" && (
									<small>Use 12 to 128 characters.</small>
								)}
								<FieldError id={name + "-error"}>
									{field.state.meta.errors[0]}
								</FieldError>
							</Field>
						)}
					</form.Field>
				))}
				{message && <Alert variant="destructive">{message}</Alert>}
				<form.Subscribe selector={(s) => s.isSubmitting}>
					{(busy) => (
						<>
							<Button type="submit" disabled={busy}>
								{busy ? "Resetting…" : "Reset password"}
							</Button>
							<Button variant="outline" disabled={busy} onClick={() => back()}>
								Back to sign in
							</Button>
						</>
					)}
				</form.Subscribe>
			</form>
			<p className="privacy">
				No codes left? Ask the person who set up StitchJot for an identity
				check. A new account won’t open your studio.
			</p>
		</>
	);
}
