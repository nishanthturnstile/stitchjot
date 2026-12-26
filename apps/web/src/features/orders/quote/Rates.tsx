import { afterWorkspaceVisible } from "@/ui/viewport";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { useState, useImperativeHandle, type Ref } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Field, FieldLabel, FieldError, FieldGroup } from "@/ui/field";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { lost } from "../../access/session/Workspace";
import { useWorkspace } from "../../access/session/useWorkspace";
import { orderAction, orderDeadline } from "../api";
import type { Write } from "../model";
import { categories, paise, rupees, type Rate } from "./pricing";

export function useRates() {
	const { workspace } = useWorkspace()!;
	return useQuery({
		queryKey: [workspace, "orders", "rates"],
		retry: false,
		networkMode: "always",
		gcTime: 0,
		queryFn: async ({ signal }) => {
			const r = await orderAction({
				data: { op: "rates" },
				signal: orderDeadline(signal),
			});
			if (r.status === "denied") lost();
			if (r.status !== "rates") throw Error("Unavailable");
			return r.rates;
		},
	});
}
export function Control({
	id,
	label,
	value,
	change,
	error,
	options,
	numeric = false,
	max = 24,
	placeholder,
}: {
	id: string;
	label: string;
	value: string;
	change: (v: string) => void;
	error?: string | undefined;
	options?: readonly string[];
	numeric?: boolean;
	max?: number;
	placeholder?: string;
}) {
	const props = {
		id,
		value,
		"aria-invalid": !!error,
		"aria-describedby": error ? id + "-error" : undefined,
	};
	return (
		<Field data-invalid={!!error}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			{options ? (
				<select {...props} onChange={(e) => change(e.target.value)}>
					{options.map((o) => (
						<option key={o} value={o}>
							{o || "Choose"}
						</option>
					))}
				</select>
			) : (
				<Input
					{...props}
					placeholder={placeholder ?? ""}
					autoComplete="off"
					maxLength={max}
					inputMode={numeric ? "decimal" : "text"}
					data-long={numeric && value.length > 15}
					onChange={(e) => change(e.target.value)}
				/>
			)}
			{error && <FieldError id={id + "-error"}>{error}</FieldError>}
		</Field>
	);
}
export function rateText(r: Rate) {
	return r.description + " · " + rupees(paise(r.rate)!) + "/" + r.unit;
}
export function RateList({
	rates,
	pick,
	editing = false,
}: {
	rates: Rate[];
	pick: (r: Rate) => void;
	editing?: boolean;
}) {
	const [query, search] = useState("");
	const matches = rates.filter((r) =>
		(r.description + " " + r.category + " " + r.unit)
			.toLowerCase()
			.includes(query.trim().toLowerCase()),
	);
	return (
		<div className="quote-stack">
			<Control
				id="rate-search"
				label="Find a usual rate"
				placeholder="Search by name, work or unit"
				value={query}
				max={120}
				change={search}
			/>
			<p className={matches.length ? "sr-only" : "client-hint"} role="status">
				{matches.length
					? matches.length + " matching rates"
					: "No matching rates. Try a shorter name."}
			</p>
			<ul className="rate-list">
				{matches.map((r) => (
					<li key={r.id}>
						<Button variant="ghost" onClick={() => pick(r)}>
							<span>
								<strong>{r.description}</strong>
								<small>{r.category}</small>
							</span>
							<span className="workshop-value">
								{rupees(paise(r.rate)!)}
								<small>per {r.unit}</small>
							</span>
							<span className="rate-verb">
								{editing ? (
									<Pencil aria-hidden data-icon="inline-start" />
								) : null}
								{editing ? "Edit" : "Use"}
							</span>
						</Button>
					</li>
				))}
			</ul>
		</div>
	);
}
export function Rates({
	backStep,
	save,
	cancel,
	mark,
	resetDirty,
}: {
	backStep: Ref<() => boolean>;
	save: (q: Write) => void;
	cancel: () => void;
	mark: () => void;
	resetDirty: () => void;
}) {
	const rates = useRates();
	const [editing, edit] = useState<Rate | null>();
	const list = editing === undefined && !!rates.data?.length;
	const focusTitle = () =>
		afterWorkspaceVisible(() => document.getElementById("rate-title")?.focus());
	const [checked, check] = useState(false);

	const form = useForm({
		defaultValues: {
			category: editing?.category ?? ("Stitching" as Rate["category"]),
			description: editing?.description ?? "",
			unit: editing?.unit ?? "piece",
			rate: editing?.rate ?? "",
		},
	});
	const v = useStore(form.store, (s) => s.values);
	const latest = rates.data?.find((r) => r.id === editing?.id);
	const field = (k: keyof typeof v, label: string) => {
		const error = checked
			? k === "rate" && paise(v.rate) === null
				? "Enter a valid rate in rupees."
				: !v[k].trim()
					? "Enter " + label.toLowerCase() + "."
					: ""
			: "";
		return (
			<Control
				label={label}
				{...(k === "description"
					? { placeholder: "e.g. Cotton blouse or sleeve alteration" }
					: {})}
				id={k}
				value={v[k]}
				error={error}
				numeric={k === "rate"}
				max={k === "description" ? 120 : 24}
				change={(s) => {
					mark();
					if (editing === undefined) edit(null);
					form.setFieldValue(k, s);
				}}
				{...(k === "category" ? { options: categories } : {})}
			/>
		);
	};
	function back() {
		if (list || !rates.data?.length) {
			cancel();
			return;
		}
		if (form.state.isDirty && !confirm("Discard unsaved changes?")) return;
		resetDirty();
		edit(undefined);
		check(false);
		focusTitle();
	}
	function start(rate: Rate | null) {
		edit(rate);
		check(false);
		form.reset({
			category: rate?.category ?? "Stitching",
			unit: rate?.unit ?? "piece",
			description: rate?.description ?? "",
			rate: rate?.rate ?? "",
		});
		focusTitle();
	}
	useImperativeHandle(backStep, () => () => {
		back();
		return true;
	});
	return (
		<div className="client-paper quote-rates">
			<div className="client-bar">
				<h1 id="rate-title" tabIndex={-1}>
					{list || !rates.data?.length
						? "Usual rates"
						: editing
							? "Edit usual rate"
							: "New usual rate"}
				</h1>
				<Button variant="ghost" onClick={back}>
					<ArrowLeft aria-hidden data-icon="inline-start" />
					{list || !rates.data?.length ? "Orders" : "Rates"}
				</Button>
			</div>
			<p className="client-hint">
				{editing
					? "This changes the starting price for future quotes. Saved estimates and agreed prices stay the same."
					: "Keep your usual prices here. You can change a price for one customer when you quote."}
			</p>
			{rates.isPending && <p role="status">Loading usual rates…</p>}
			{rates.isError && (
				<p role="alert">
					Couldn’t load rates.{" "}
					<Button onClick={() => void rates.refetch()}>Retry</Button>
				</p>
			)}
			{list ? (
				<>
					<Button onClick={() => start(null)}>
						<Plus aria-hidden data-icon="inline-start" />
						Add rate
					</Button>
					<RateList rates={rates.data!} pick={start} editing />
				</>
			) : (
				rates.data && (
					<form
						className="client-editor"
						onSubmit={(e) => {
							e.preventDefault();
							check(true);
							if (
								!v.unit.trim() ||
								!v.description.trim() ||
								paise(v.rate) === null
							) {
								requestAnimationFrame(() =>
									document
										.querySelector<HTMLElement>(
											".client-editor [aria-invalid=true]",
										)
										?.focus(),
								);
								return;
							}
							save({
								op: "rate",
								command: crypto.randomUUID(),
								id: editing?.id ?? null,
								version: editing?.version ?? 0,
								rate: v,
							});
						}}
					>
						{!rates.data.length && <h2>Add your first rate</h2>}
						{latest && editing?.version !== latest.version && (
							<p role="alert">
								Saved elsewhere · {rateText(latest)}. Go back to Rates and
								choose the updated entry.
							</p>
						)}
						{field("description", "Work or material")}
						{field("category", "Category")}
						<FieldGroup className="quote-fields">
							{field("unit", "Unit, e.g. piece or metre")}
							{field("rate", "Usual rate (₹)")}
						</FieldGroup>
						<div className="client-actions client-footer">
							<Button type="button" variant="outline" onClick={back}>
								Cancel
							</Button>
							<Button
								type="submit"
								disabled={!!latest && editing?.version !== latest.version}
							>
								Save usual rate
							</Button>
							{form.state.isDirty && <span role="status">Unsaved changes</span>}
						</div>
					</form>
				)
			)}
		</div>
	);
}
