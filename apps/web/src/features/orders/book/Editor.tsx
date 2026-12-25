import { useEffect, useRef, useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
	ArrowLeft,
	UserRoundSearch,
	ChevronDown,
	NotebookPen,
	Check,
	Camera,
} from "lucide-react";
import { Button } from "@/ui/button";
import { Alert, AlertTitle } from "@/ui/alert";
import { Input } from "@/ui/input";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/ui/field";
import { Directory } from "../../clients/find/Directory";
import { clientAction } from "../../clients/api";
import { failureReference } from "../../clients/model";
import { lost } from "../../access/session/Workspace";
import { Monogram } from "../../clients/Monogram";
import { Collapsible } from "@base-ui/react/collapsible";
import { orderDeadline } from "../api";
import { Summary, Notes } from "../Detail";
import {
	blank,
	change,
	customJob,
	details,
	garments,
	labels,
	localDay,
	formatDay,
	weeksFrom,
	services,
	type Order,
	type Details,
	type Write,
} from "../model";

export function Editor({
	original,
	startReview,
	latest,
	workspace,
	zone,
	wearer,
	cancel,
	dirty,
	save,
	locked,
}: {
	original: Order | undefined;
	startReview: boolean;
	latest: Order | undefined;
	workspace: string;
	zone: string;
	wearer: string | undefined;
	cancel: () => void;
	dirty: () => void;
	save: (q: Write) => void;
	locked: boolean;
}) {
	const [initial] = useState(() =>
		original
			? details.strip().parse(original)
			: { ...blank, booking: localDay(zone) },
	);
	const form = useForm({ defaultValues: initial });
	const values = useStore(form.store, (s) => s.values);
	const [person, select] = useState(original?.contact || wearer || "");
	const [picking, pick] = useState(false);
	const [review, setReview] = useState<Details | undefined>(
		startReview ? initial : undefined,
	);
	const [expanded, expand] = useState(
		!!(
			initial.design ||
			initial.fit ||
			initial.occasion ||
			initial.cloth ||
			initial.instructions ||
			initial.notes
		),
	);
	const today = localDay(zone);
	const returning = useRef(false);
	const [errors, report] = useState<Record<string, string>>({});
	const summary = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const current = latest ?? original;
	const client = useQuery({
		queryKey: [workspace, "clients", "person", person],
		enabled: !!person,
		networkMode: "always",
		gcTime: 0,
		retry: false,
		queryFn: async ({ signal }) => {
			const r = await clientAction({
				data: { op: "open", id: person },
				signal: orderDeadline(signal),
			});
			if (r.status === "denied") lost();
			if (r.status !== "opened")
				throw Error(r.status === "unavailable" ? r.requestId : "");
			return r.record;
		},
	});
	const family = client.data?.family;
	const members = client.data?.members;
	const name = members?.find((m) => m.id === values.wearer)?.name ?? "";
	const prefill = useRef(!original && !!wearer);
	useEffect(() => {
		if (prefill.current && client.data) {
			prefill.current = false;
			form.setFieldValue("contact", client.data.family.id, {
				dontUpdateMeta: true,
			});
			form.setFieldValue("wearer", client.data.person.id, {
				dontUpdateMeta: true,
			});
		}
	}, [client.data, form]);
	useEffect(() => {
		if (latest) setReview(undefined);
	}, [latest]);
	useEffect(() => {
		window.scrollTo(0, 0);
		if (picking)
			document
				.querySelector<HTMLInputElement>(".client-task [role=combobox]")
				?.focus();
		else if (returning.current) {
			returning.current = false;
			document.getElementById("job-contact")?.focus({ preventScroll: true });
		} else heading.current?.focus({ preventScroll: true });
	}, [picking, review]);
	function validate(op: "draft" | "book" | "update", confirm = false) {
		const parsed = change.safeParse({
			op,
			id: current?.id ?? null,
			version: current?.version ?? 0,
			command: crypto.randomUUID(),
			details: values,
		});
		if (!parsed.success) {
			const issues: Record<string, string> = {};
			for (const i of parsed.error.issues)
				issues[String(i.path.at(-1))] ??= i.message;
			if (
				["occasion", "cloth", "design", "fit", "instructions", "notes"].some(
					(k) => issues[k],
				)
			)
				expand(true);
			// No separate wearer control exists until a family is selected.
			if (!person && issues.contact) delete issues.wearer;
			report(issues);
			requestAnimationFrame(() => summary.current?.focus());
			return;
		}
		report({});
		if (op === "book" && !confirm) setReview(parsed.data.details);
		else save(parsed.data);
	}
	function dismiss(...keys: string[]) {
		if (!keys.some((k) => errors[k])) return;
		report((previous) =>
			Object.fromEntries(
				Object.entries(previous).filter(([key]) => !keys.includes(key)),
			),
		);
	}
	function control(k: Exclude<keyof Details, "contact">) {
		const props = {
			id: "job-" + k,
			value: values[k],
			"aria-invalid": !!errors[k],
			"aria-describedby": errors[k] ? "error-" + k : undefined,
			onChange: (
				e: React.ChangeEvent<
					HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
				>,
			) => {
				const v = e.target.value;
				if (k === "job") dismiss("job", "custom");
				else dismiss(k);
				if (k === "job") {
					const job = details.shape.job.parse(v);
					form.setFieldValue("job", job);
					if (!customJob(job)) form.setFieldValue("custom", "");
				} else form.setFieldValue(k, v);
				dirty();
			},
		};
		return (
			<Field data-invalid={!!errors[k]}>
				<FieldLabel htmlFor={props.id}>
					{labels[k]}
					{k === "trial" ? " (optional)" : ""}
				</FieldLabel>
				{k === "job" ? (
					<select {...props}>
						<option value="">Choose work</option>
						<optgroup label="Garments">
							{garments.map((g) => (
								<option key={g}>{g}</option>
							))}
						</optgroup>
						<optgroup label="Services">
							{services.map((g) => (
								<option key={g}>{g}</option>
							))}
						</optgroup>
					</select>
				) : k === "wearer" ? (
					<select {...props} disabled={!members}>
						<option value="">Choose wearer</option>
						{members?.map((m) => (
							<option key={m.id} value={m.id}>
								{m.name}
								{m.id === family?.id ? " (contact)" : ""}
							</option>
						))}
					</select>
				) : ["design", "fit", "instructions", "notes"].includes(k) ? (
					<textarea {...props} rows={2} maxLength={1000} />
				) : (
					<Input
						{...props}
						type={
							["booking", "trial", "delivery"].includes(k) ? "date" : "text"
						}

						maxLength={k === "custom" ? 100 : k === "occasion" ? 120 : 160}
						placeholder={
							k === "cloth" ? "Who will supply the cloth?" : undefined
						}
					/>
				)}
				{errors[k] && <FieldError id={"error-" + k}>{errors[k]}</FieldError>}
			</Field>
		);
	}
	const waiting = !!person && (!family || !!client.error || client.isFetching);
	function clearContact() {
		prefill.current = false;
		select("");
		form.setFieldValue("contact", "");
		form.setFieldValue("wearer", "");
		dismiss("contact", "wearer");
		dirty();
		requestAnimationFrame(() =>
			document.getElementById("job-contact")?.focus(),
		);
	}
	function closePicker() {
		returning.current = true;
		pick(false);
	}
	if (picking)
		return (
			<div
				className="order-list job-picker"
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						e.preventDefault();
						closePicker();
					}
				}}
			>
				<Button variant="ghost" onClick={closePicker}>
					<ArrowLeft aria-hidden />
					Back to order
				</Button>
				<h1 tabIndex={-1} ref={heading}>
					Choose a wearer
				</h1>
				<p className="client-hint">
					Select a name to fill in both wearer and contact.
				</p>
				<Directory
					workspace={workspace}
					archived={false}
					select={(id, row) => {
						prefill.current = false;
						dismiss("contact", "wearer");
						select(row.contact ?? id);
						form.setFieldValue("contact", row.contact ?? id);
						form.setFieldValue("wearer", id);
						dirty();
						closePicker();
					}}
				/>
				<p>
					Not listed? Save a draft before leaving to add someone in{" "}
					<Link
						to="/clients"
						className="inline-flex items-center min-h-target underline"
						preload={false}
					>
						Clients
					</Link>
					.
				</p>
			</div>
		);
	const canApply = !latest || latest.booked === original?.booked;
	return (
		<>
			<Button
				variant="ghost"
				disabled={locked}
				onClick={() =>
					review && !startReview ? setReview(undefined) : cancel()
				}
			>
				<ArrowLeft aria-hidden />
				{review && !startReview
					? "Back to edit"
					: original
						? "Back to order"
						: "Orders"}
			</Button>
			<div
				className="client-paper job-form"
				onKeyDown={(e) => {
					if (e.key === "Escape" && review && !startReview) {
						e.preventDefault();
						setReview(undefined);
					}
				}}
			>
				<h1 tabIndex={-1} ref={heading}>
					{review
						? "Review booking"
						: !original
							? "New order"
							: original.booked
								? "Edit details"
								: "Edit draft"}
				</h1>
				{latest && (
					<Alert>
						<AlertTitle>Changed elsewhere. Compare before saving.</AlertTitle>
						<div className="job-compare">
							<h2>Saved · {latest.booked ? "Booked" : "Draft"}</h2>
							<Summary
								data={latest}
								{...latest}
								mode="compare"
								order={latest}
							/>
							<Notes data={latest} />
						</div>
						<p>
							{canApply
								? "Your edits are below. Confirm only if they should replace these details."
								: "This draft has already been booked. Open the saved order before making further changes."}
						</p>
						<Button variant="outline" onClick={cancel}>
							Use saved details
						</Button>
					</Alert>
				)}
				{client.isError && (
					<p role="alert">
						Couldn’t check the contact.{failureReference(client.error)}{" "}
						<Button variant="outline" onClick={() => void client.refetch()}>
							Retry
						</Button>
					</p>
				)}
				{family?.archived && (
					<p role="alert">
						Restore this contact in Clients or choose an active contact.
					</p>
				)}
				{review ? (
					<>
						<Summary
							data={review}
							mode="review"
							name={name || original?.name || ""}
							family={family?.name ?? original?.family ?? ""}
							phone={family?.phone ?? original?.phone ?? ""}
						/>
						<Notes data={review} />
						<div className="client-actions client-footer job-actions">
							<Button
								variant="outline"
								disabled={locked}
								onClick={() => setReview(undefined)}
							>
								Keep editing
							</Button>
							<Button
								disabled={locked || waiting || !name || family?.archived}
								onClick={() => validate("book", true)}
							>
								Book order
							</Button>
						</div>
					</>
				) : (
					<form
						className="client-editor"
						noValidate
						onSubmit={(e) => e.preventDefault()}
					>
						{!original?.booked && (
							<p className="client-hint">A draft doesn’t promise a date.</p>
						)}
						{Object.keys(errors).length > 0 && (
							<Alert variant="destructive" ref={summary} tabIndex={-1}>
								<AlertTitle>Check these details</AlertTitle>
								{Object.entries(errors).map(([k, msg]) => (
									<a
										className="flex min-h-target items-center underline"
										key={k}
										href={"#job-" + k}
										onClick={(e) => {
											e.preventDefault();
											(
												document.getElementById("job-" + k) ??
												document.getElementById("job-contact")
											)?.focus();
										}}
									>
										{labels[k as keyof Details]}: {msg}
									</a>
								))}
							</Alert>
						)}
						<fieldset disabled={locked} className="job-who">
							<legend className={person ? "sr-only" : undefined}>
								Contact and wearer
							</legend>
							<FieldGroup>
								<Field data-invalid={!!errors.contact}>
									<div className="client-bar">
										{person && (
											<div className="job-person">
												{name && <Monogram name={name} />}
												<div>
													<strong>
														{name ? "For " + name : "Choose a wearer"}
													</strong>
													<p className="client-hint">
														{family
															? "Contact: " + family.name + " · " + family.phone
															: client.isError
																? "Contact unavailable"
																: "Checking contact…"}
													</p>
												</div>
											</div>
										)}
										<Button
											type="button"
											id="job-contact"
											variant="outline"
											aria-label={person ? "Change contact" : "Choose contact"}
											aria-invalid={!!errors.contact}
											aria-describedby={
												errors.contact ? "error-contact" : undefined
											}
											onClick={() => pick(true)}
										>
											<UserRoundSearch aria-hidden data-icon="inline-start" />
											{person ? "Change" : "Choose contact"}
										</Button>
									</div>
									{errors.contact && (
										<FieldError id="error-contact">{errors.contact}</FieldError>
									)}
								</Field>
								{person && control("wearer")}
								{person &&
									!original?.booked &&
									(family?.archived || client.isError) && (
										<Button
											type="button"
											variant="outline"
											className="justify-self-start"
											onClick={clearContact}
										>
											Clear contact and wearer
										</Button>
									)}
								{original?.photos.length &&
								original.wearer !== values.wearer ? (
									<p role="alert">
										Reference photos stay with the original wearer, not the new
										wearer.
									</p>
								) : null}
							</FieldGroup>
						</fieldset>

						<fieldset disabled={locked} className="job-work">
							<legend>Work and dates</legend>
							<FieldGroup>
								{control("job")}
								{customJob(values.job) && control("custom")}
								<div className="job-dates">
									{control("delivery")}
									{control("trial")}
								</div>

								<div
									className="job-shortcuts"
									role="group"
									aria-label="Delivery from today"
								>
									<span>Deliver:</span>
									{([1, 2] as const).map((weeks) => {
										const date = weeksFrom(today, weeks);
										const selected = values.delivery === date;
										return (
											<Button
												key={weeks}
												type="button"
												aria-pressed={selected}
												title={formatDay(date)}
												aria-description={"Delivery on " + formatDay(date)}
												variant="ghost"
												onClick={() => {
													form.setFieldValue("delivery", date);
													dismiss("delivery");
													dirty();
												}}
											>
												{selected && (
													<Check aria-hidden data-icon="inline-start" />
												)}
												In {weeks === 1 ? "1 week" : "2 weeks"}
											</Button>
										);
									})}
								</div>
								<div className="job-booking">{control("booking")}</div>
							</FieldGroup>
						</fieldset>
						<Collapsible.Root
							open={expanded}
							onOpenChange={expand}
							className="job-more"
						>
							<Collapsible.Trigger
								render={<Button type="button" variant="ghost" />}
							>
								<NotebookPen aria-hidden data-icon="inline-start" />
								<span>Design, fit and notes</span>
								<ChevronDown aria-hidden data-icon="inline-end" />
							</Collapsible.Trigger>
							<Collapsible.Panel>
								<fieldset disabled={locked}>
									<legend className="sr-only">Optional details</legend>
									<FieldGroup>
										<div className="client-pair">
											{control("occasion")}
											{control("cloth")}
										</div>
										<div className="client-pair">
											{control("design")}
											{control("fit")}
										</div>
										{control("instructions")}
										{control("notes")}
									</FieldGroup>
								</fieldset>
							</Collapsible.Panel>
						</Collapsible.Root>
						<p className="job-photo-hint client-hint">
							<Camera aria-hidden />
							Add a private photo with permission after saving.
						</p>
						<div className="client-actions client-footer job-actions">
							<p role="status" className="client-hint">
								{form.state.isDirty && !locked ? "Unsaved changes" : ""}
							</p>
							{!original?.booked && (
								<Button
									type="button"
									variant="outline"
									disabled={
										locked ||
										(prefill.current && waiting) ||
										!canApply ||
										family?.archived
									}
									onClick={() => validate("draft")}
								>
									{latest ? "Confirm draft changes" : "Save draft"}
								</Button>
							)}
							<Button
								type="button"
								disabled={locked || waiting || !canApply || family?.archived}
								onClick={() => validate(original?.booked ? "update" : "book")}
							>
								{original?.booked
									? latest
										? "Confirm new changes"
										: "Save changes"
									: "Review booking"}
							</Button>
						</div>
					</form>
				)}
			</div>
		</>
	);
}
