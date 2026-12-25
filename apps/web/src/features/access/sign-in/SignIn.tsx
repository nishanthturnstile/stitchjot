import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Input } from "@/ui/input";
import { Alert } from "@/ui/alert";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { Button } from "@/ui/button";
import { Spinner } from "@/ui/spinner";
import { Brand } from "@/ui/Brand";
import { SewingMachine } from "@/ui/SewingMachine";
import { email, newPassword } from "./model";
import { auth } from "../session/client";
const Recover = lazy(() =>
	import("../recovery/Recover").then((m) => ({ default: m.Recover })),
);
export function SignIn({ signup }: { signup: boolean }) {
	const [notice, setNotice] = useState("");
	const [forgot, setForgot] = useState(false);
	const [error, setError] = useState("");
	const form = useForm({
		defaultValues: { email: "", password: "" },
		onSubmit: async ({ value }) => {
			setError("");
			const data = {
				email: email.parse(value.email),
				password: value.password,
			};
			try {
				const reply = signup
					? await auth.signUp.email({ ...data, name: "Owner" })
					: await auth.signIn.email(data);
				if (reply.error) {
					setError(
						reply.error.status === 429
							? "Too many attempts. Wait a minute and try again."
							: signup
								? "Couldn’t create this account. If you already have one, sign in."
								: "Couldn’t sign in. Check your email and password.",
					);
					return;
				}
				localStorage.setItem("signed-in", crypto.randomUUID());
				location.replace(signup ? "/onboarding" : "/dashboard");
			} catch {
				setError(
					"Couldn’t confirm your session. Reconnect and try signing in.",
				);
			}
		},
	});
	return (
		<main className="account-page">
			<div className="entry-poster">
				<Brand />
				<SewingMachine />
				<p>
					A little more time
					<br />
					for the craft.
				</p>
			</div>
			<section className="account-form">
				{forgot ? (
					<Suspense fallback={<p>Opening recovery…</p>}>
						<Recover
							back={(note) => {
								setNotice(note ?? "");
								setForgot(false);
								requestAnimationFrame(() =>
									document.getElementById("email")?.focus(),
								);
							}}
						/>
					</Suspense>
				) : (
					<>
						<h1>{signup ? "Create your account" : "Welcome back"}</h1>
						<p>
							{signup
								? "Start a private space for your tailoring work."
								: "Sign in to your tailoring studio."}
						</p>
						{notice && <p role="status">{notice}</p>}
						<form
							noValidate
							onSubmit={(e) => {
								e.preventDefault();
								void form.handleSubmit();
							}}
						>
							{(["email", "password"] as const).map((name) => (
								<form.Field
									name={name}
									key={name}
									validators={{
										onSubmit: ({ value }) => {
											if (name === "email")
												return email.safeParse(value).success
													? undefined
													: "Enter a valid email address.";
											if (!value) return "Enter your password.";
											return signup && !newPassword.safeParse(value).success
												? "Use 12 to 128 characters."
												: undefined;
										},
									}}
								>
									{(f) => (
										<Field>
											<FieldLabel htmlFor={name}>
												{name === "email" ? "Email" : "Password"}
											</FieldLabel>
											<Input
												id={name}
												name={name}
												type={name}
												required
												autoCapitalize="none"
												autoComplete={
													name === "email"
														? "username"
														: signup
															? "new-password"
															: "current-password"
												}
												value={f.state.value}
												onChange={(e) => f.handleChange(e.target.value)}
												aria-invalid={!!f.state.meta.errors.length}
												aria-describedby={name + "-error"}
											/>
											<FieldError id={name + "-error"}>
												{f.state.meta.errors[0]}
											</FieldError>
											{signup && name === "password" && (
												<small>Use at least 12 characters.</small>
											)}
										</Field>
									)}
								</form.Field>
							))}
							{error && <Alert variant="destructive">{error}</Alert>}
							<form.Subscribe selector={(s) => s.isSubmitting}>
								{(busy) => (
									<Button type="submit" disabled={busy}>
										{busy ? (
											<>
												<Spinner />
												Please wait…
											</>
										) : (
											<>
												{signup ? "Create account" : "Sign in"}
												<ArrowRight aria-hidden />
											</>
										)}
									</Button>
								)}
							</form.Subscribe>
						</form>
						{!signup && (
							<Button
								className="forgot"
								variant="link"
								onClick={() => {
									form.reset();
									setError("");
									setNotice("");
									setForgot(true);
								}}
							>
								Forgot password?
							</Button>
						)}
						<div className="switch-account">
							{signup ? "Already have an account?" : "New to StitchJot?"}{" "}
							<Link to={signup ? "/sign-in" : "/sign-up"} preload={false}>
								{signup ? "Sign in" : "Sign up"}
							</Link>
						</div>
						<small className="privacy">
							<LockKeyhole size={15} />
							Only you can access your studio.
						</small>
					</>
				)}
			</section>
		</main>
	);
}
