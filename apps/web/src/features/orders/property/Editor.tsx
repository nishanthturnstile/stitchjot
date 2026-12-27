import { useEffect, useRef, useState, type RefObject } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { Field, FieldLabel, FieldError } from "@/ui/field";
import { Input } from "@/ui/input";
import { Button } from "@/ui/button";
import { formatDay, type Job, type Write } from "../model";
import {
	propertyChange,
	tagIssue,
	kinds,
	units,
	permission,
	suitability,
	states,
} from "./model";
import { Property, PropertyContext, type Edit } from "./Property";

const titles = {
	receive: "Receive article",
	stock: "Add studio cloth",
	return: "Record return",
	assess: "Check material",
	supply: "Track supply",
	photo: "Property photo",
};
export function PropertyEditor({
	job,
	edit,
	latest,
	save,
	cancel,
	locked,
	backStep,
}: {
	job: Job;
	edit: Edit;
	latest: Job | undefined;
	save: (q: Write, index: number) => void;
	cancel: () => void;
	locked: boolean;
	backStep: RefObject<(() => boolean) | null>;
}) {
	const article = "article" in edit ? edit.article : undefined;
	const supply = edit.action === "supply" ? edit.supply : undefined;
	const [review, setReview] =
		useState<Extract<Write, { op: "property" }>["change"]>();
	const reviewBack = useRef<HTMLButtonElement>(null);
	const clothChecks = useRef<HTMLDetailsElement>(null);
	const returnReview = review?.action === "return" ? review : undefined;
	useEffect(() => {
		if (!returnReview || locked) return;
		reviewBack.current?.focus();
		const back = () => {
			if (latest) return false;
			setReview(undefined);
			requestAnimationFrame(() =>
				document.getElementById("property-outcome")?.focus(),
			);
			return true;
		};
		backStep.current = back;
		return () => {
			if (backStep.current === back) backStep.current = null;
		};
	}, [returnReview, backStep, latest, locked]);

	function commit(change: Extract<Write, { op: "property" }>["change"]) {
		if (latest || locked) return;
		save(
			{
				op: "property",
				id: job.id,
				item: job.item,
				version: job.version,
				command: crypto.randomUUID(),
				change,
			},
			job.position - 1,
		);
	}

	const [errors, report] = useState<Record<string, string>>({});
	const form = useForm({
		defaultValues: {
			kind: "",
			tag: "",
			owner: "",
			received: job.today,
			condition: "",
			returned: job.today,
			outcome: "",
			name:
				supply?.name ??
				(job.supplies.some((s) => s.name.toLowerCase() === "lining")
					? ""
					: "Lining"),
			provider: String(supply?.provider ?? ""),
			state: String(supply?.state ?? "Still needed"),
			length: "",
			width: "",
			unit: "cm",
			direction: "",
			border: "",
			wash: "",
			suitability: "Unchecked",
			reason: "",
			detach: "Not asked",
			substitute: "Not asked",
			...article?.assessment,
		},
		onSubmit: ({ value }) => {
			const {
				owner,
				kind,
				tag,
				received,
				condition,
				returned,
				outcome,
				name,
				provider,
				state,
				...assessment
			} = value;
			const action = edit.action;
			const parsed = propertyChange.safeParse(
				action === "receive"
					? {
							action,
							owner,
							ownerVersion: job.owners.find((o) => o.id === owner)?.version,
							kind,
							tag,
							received,
							condition,
						}
					: action === "stock"
						? { action, tag, received, condition }
						: action === "supply"
							? {
									action,
									supply: {
										name,
										provider: state === "Not needed" ? "" : provider,
										state,
									},
								}
							: action === "return"
								? { action, article: article?.id, returned, outcome }
								: { action, article: article?.id, assessment },
			);
			const issues: Record<string, string> = {};
			for (const e of parsed.error?.issues ?? []) {
				const key = String(e.path.at(-1));
				issues[key === "ownerVersion" ? "owner" : key] =
					key === "owner" || key === "ownerVersion"
						? "Choose the article owner."
						: key === "kind"
							? "Choose an article type."
							: e.message;
			}
			if (action === "receive" || action === "stock") {
				const problem = tagIssue(job.articles, tag, received);
				if (problem) issues.tag = problem;
				if (received > job.today) issues.received = "Choose today or earlier.";
			}
			if (
				action === "supply" &&
				!supply &&
				job.supplies.some(
					(s) => s.name.toLowerCase() === name.trim().toLowerCase(),
				)
			)
				issues.name = "Use Update on the existing supply.";
			if (
				action === "return" &&
				(returned > job.today || returned < article!.received)
			)
				issues.returned = "Choose a date from receipt through today.";
			if (action === "return" && article?.lastCut && returned < article.lastCut)
				issues.returned =
					"Return date cannot be before the recorded cut on " +
					formatDay(article.lastCut) +
					". Review Cut history if the dates disagree.";
			report(issues);
			if (!parsed.success || Object.keys(issues).length) {
				if (
					clothChecks.current &&
					["length", "width", "direction", "border", "wash"].some(
						(key) => issues[key],
					)
				)
					clothChecks.current.open = true;
				requestAnimationFrame(() =>
					document
						.querySelector<HTMLElement>('.property-form [aria-invalid="true"]')
						?.focus(),
				);
				return;
			}
			if (parsed.data.action === "return") setReview(parsed.data);
			else commit(parsed.data);
		},
	});
	const v = useStore(form.store, (s) => s.values);
	function control(
		key: keyof typeof v,
		label: string,
		options?: readonly string[],
	) {
		const error = errors[key];
		const props = {
			id: "property-" + key,
			value: v[key],
			"aria-invalid": !!error,
			"aria-describedby": error ? "issue-" + key : undefined,
			onChange: (
				e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
			) => {
				form.setFieldValue(key, e.target.value);
				report({});
			},
		};
		return (
			<Field data-invalid={!!error}>
				<FieldLabel htmlFor={props.id}>{label}</FieldLabel>
				{options ? (
					<select {...props} className="min-h-target min-w-target w-full">
						{options.map((o) => (
							<option value={o} key={o}>
								{o || "Choose…"}
							</option>
						))}
					</select>
				) : key === "owner" ? (
					<select {...props} className="min-h-target min-w-target w-full">
						<option value="">Choose owner</option>
						{job.owners.filter((o) => !o.erased).map((o) => (
							<option key={o.id} value={o.id}>
								{o.name}
								{o.id === job.contact ? " (contact)" : ""}
								{o.id === job.wearer ? " (wearer)" : ""}
							</option>
						))}
					</select>
				) : key === "received" || key === "returned" ? (
					<Input
						{...props}
						type="date"
						min={
							key === "returned"
								? (article?.lastCut ?? article?.received)
								: undefined
						}
						max={job.today}
					/>
				) : (
					<Input
						{...props}
						readOnly={key === "name" && !!supply}
						maxLength={key === "tag" || key === "name" ? 80 : 300}
						inputMode={key === "length" || key === "width" ? "decimal" : "text"}
					/>
				)}
				{error && <FieldError id={"issue-" + key}>{error}</FieldError>}
			</Field>
		);
	}
	return (
		<div className="client-paper property-form-paper">
			<h1 tabIndex={-1}>
				{returnReview && !latest ? "Review return" : titles[edit.action]}
			</h1>
			<PropertyContext job={job} />
			{article && (
				<strong>
					{article.tag} · {article.kind}
					<span className="property-owner">
						Owner ·{" "}
						{job.owners.find((o) => o.id === article.owner)?.name ?? "Tailor"}
					</span>
				</strong>
			)}
			{latest && (
				<div className="job-sheet">
					<p role="alert">
						Saved details changed. Your entries are below. Cancel and reopen the
						action to make a new edit.
					</p>
					<Property job={latest} />
				</div>
			)}
			{returnReview && !latest ? (
				<>
					<dl className="property-facts">
						<div>
							<dt>Return date</dt>
							<dd>{formatDay(returnReview.returned)}</dd>
						</div>
						<div>
							<dt>Condition at return</dt>
							<dd>{returnReview.outcome}</dd>
						</div>
					</dl>
					<p>
						Confirm that this article has been handed back. Other articles keep
						their own return status.
					</p>
					<div className="client-actions client-footer">
						<Button
							variant="outline"
							ref={reviewBack}
							onClick={() => backStep.current?.()}
						>
							Back to edit
						</Button>
						<Button disabled={locked} onClick={() => commit(returnReview)}>
							Confirm return
						</Button>
					</div>
				</>
			) : (
				<form
					className="client-editor property-form"
					data-reveal-focus
					noValidate
					onSubmit={(e) => {
						e.preventDefault();
						void form.handleSubmit();
					}}
				>
					{Object.keys(errors).length > 0 && (
						<div role="alert" className="property-errors">
							<strong>Check the marked fields before saving.</strong>
						</div>
					)}
					{edit.action === "receive" && (
						<>
							{control("kind", "Article type", ["", ...kinds])}
							{control("owner", "Article owner")}
							{control("tag", "Article tag")}
							{control("received", "Received date")}
							{control("condition", "Condition at receipt")}
							<p className="client-hint">
								You can check material and add a permitted photo after saving.
							</p>
						</>
					)}
					{edit.action === "stock" && (
						<>
							{control("tag", "Cloth tag")}
							{control("received", "Date allocated")}
							{control("condition", "Cloth condition")}
						</>
					)}
					{edit.action === "return" && (
						<>
							<p>
								Received {formatDay(article!.received)} · {article!.condition}
							</p>
							{control("returned", "Return date")}
							{control("outcome", "Condition at return")}
						</>
					)}
					{edit.action === "supply" && (
						<>
							{control("name", "Supply name")}
							{control("state", "Supply status", states)}
							{v.state !== "Not needed" &&
								control("provider", "Provided by", ["", "Customer", "Tailor"])}
						</>
					)}
					{edit.action === "assess" && (
						<>
							<fieldset>
								<legend>Suitability</legend>
								{control("suitability", "Tailor’s assessment", suitability)}
								{control("reason", "Reason for assessment")}
								<details
									className="property-disclosure"
									ref={clothChecks}
									open={v.suitability === "Suitable" || undefined}
								>
									<summary>Usable dimensions and cloth checks</summary>
									<div>
										{control("unit", "Unit for length and width", units)}
										<div className="client-pair">
											{control("length", "Usable length")}
											{control("width", "Usable width")}
										</div>
										{control("direction", "Direction or nap")}
										{control("border", "Border")}
										{control("wash", "Shrinkage or pre-wash decision")}
									</div>
								</details>
							</fieldset>
							<fieldset>
								<legend>Customer permission</legend>
								{article?.kind === "Saree" &&
									control("detach", "Detach saree piece", permission)}
								{control("substitute", "Substitute material", permission)}
							</fieldset>
						</>
					)}
					<div className="client-actions client-footer">
						<form.Subscribe selector={(state) => state.isDirty}>
							{(dirty) => (
								<p role="status" className="client-hint">
									{dirty && !locked ? "Unsaved changes" : ""}
								</p>
							)}
						</form.Subscribe>
						<Button
							type="button"
							variant="outline"
							disabled={locked}
							onClick={cancel}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={locked || !!latest}>
							{edit.action === "return"
								? "Review return"
								: edit.action === "stock"
									? "Save studio cloth"
									: edit.action === "receive"
										? "Save receipt"
										: edit.action === "assess"
											? "Save assessment"
											: "Save supply"}
						</Button>
					</div>
				</form>
			)}
		</div>
	);
}
