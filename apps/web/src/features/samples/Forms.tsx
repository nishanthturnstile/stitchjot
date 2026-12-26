import { useForm, useStore } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Fractions } from "../measurements/Editor";
import { display, units, type Unit } from "../measurements/model";
import {
	details,
	propose,
	type Assessment,
	type Change,
	type History,
	type Proposal,
	type Revision,
	type Source,
	type Write,
} from "./model";

type Actions = { save: (edit: Write["edit"]) => void; cancel: () => void };
export function Assess({
	context: c,
	prior,
	update,
	save,
	cancel,
}: {
	context: History;
	prior: Revision | undefined;
	update: boolean;
} & Actions) {
	const [retain, setRetain] = useState(false);
	const existing = update ? prior : undefined;
	const hasReadings = !!existing?.observations.length;
	const form = useForm({
		defaultValues: {
			day: existing?.day ?? c.today,
			assessment: existing
				? { ...existing.assessment, comparable: false }
				: ({
						fits: "Unknown",
						comparable: false,
						condition: c.condition,
						style: "",
						closure: "",
						stretch: "",
						alterations: "",
						laundering: "",
						damage: "",
						instructions: "",
					} as Assessment),
		},
	});
	const { day, assessment: a } = useStore(form.store, (s) => s.values);
	const patch = (v: Partial<Assessment>) =>
		form.setFieldValue("assessment", { ...a, ...v });
	return (
		<div className="space-y-4">
			{prior && !existing && (
				<p className="body-warning">
					A fresh assessment starts a new set of readings. Previous readings and
					targets stay in history.
				</p>
			)}
			<div className="grid gap-3 sm:grid-cols-2">
				<label>
					Observation date
					<Input
						type="date"
						readOnly={!!existing}
						min={c.received}
						max={c.today}
						aria-invalid={day < c.received || day > c.today}
						aria-describedby={
							day < c.received || day > c.today
								? "sample-date-error"
								: undefined
						}
						value={day}
						onChange={(e) => form.setFieldValue("day", e.target.value)}
					/>
				</label>
				<label>
					Does it fit now?
					<select
						value={a.fits}
						onChange={(e) =>
							patch({ fits: e.target.value as Assessment["fits"] })
						}
					>
						{["Unknown", "Yes", "No", "Declined"].map((v) => (
							<option key={v}>{v}</option>
						))}
					</select>
				</label>
				{(Object.keys(details) as (keyof typeof details)[]).map((k) => (
					<label key={k}>
						{details[k]}
						<Input
							value={a[k]}
							maxLength={300}
							onChange={(e) => patch({ [k]: e.target.value })}
						/>
					</label>
				))}
			</div>
			<label className="body-confirm">
				<input
					type="checkbox"
					checked={a.comparable}
					onChange={(e) => patch({ comparable: e.target.checked })}
				/>
				I checked the condition, closure and style for this piece. I’ll re-walk
				any altered, washed or stretched paths.
			</label>
			{hasReadings && (
				<label className="body-confirm">
					<input
						type="checkbox"
						checked={retain}
						onChange={(e) => setRetain(e.target.checked)}
					/>
					I checked that the saved readings still use the right marks and
					method. Keep their original entries and dates.
				</label>
			)}
			{existing?.proposals.length ? (
				<p className="body-warning">
					Saved proposals stay in history. Agree to a new target after updating
					this assessment.
				</p>
			) : null}
			<p>
				{a.fits !== "Yes" && (
					<strong>Fit {a.fits.toLowerCase()} · No copy available. </strong>
				)}
				Save incomplete notes at any time. A proposed target needs a current
				fit, comparable condition, style, closure and instructions.
			</p>
			{(day < c.received || day > c.today) && (
				<p id="sample-date-error" role="alert">
					Choose a date between intake and today.
				</p>
			)}
			<div className="body-actions">
				<Button
					disabled={
						day < c.received || day > c.today || (hasReadings && !retain)
					}
					onClick={() => {
						if (existing)
							save({ action: "reassess", assessment: a, retain: true });
						else save({ action: "assess", day, assessment: a });
					}}
				>
					Save assessment
				</Button>
				<Button variant="outline" onClick={cancel}>
					Discard edits
				</Button>
			</div>
		</div>
	);
}

export function Equation({
	proposal: p,
	unit,
}: {
	proposal: Proposal;
	unit: Unit;
}) {
	return (
		<div
			className="sample-equation body-resolution"
			role="group"
			aria-label="Finished dimension review"
		>
			<div>
				<small>{p.refs.length > 1 ? "Calculated" : "Sample"} source</small>
				{display(p.source, unit)}
			</div>
			<div>
				<small>Agreed change</small>
				{p.delta === 0
					? "0 · As measured"
					: (p.delta > 0 ? "+" : "−") +
						display(Math.abs(p.delta), unit).replace(/^0(?=[⅛¼⅜½⅝¾⅞])/, "")}
			</div>
			<div>
				<small>Proposed finished target</small>
				{display(p.target, unit)}
			</div>
		</div>
	);
}
export function Copy({
	source: s,
	unit,
	save,
	cancel,
}: { source: Source; unit: Unit } & Actions) {
	const [direction, choose] = useState<Change["direction"]>();
	const [raw, type] = useState("");
	const [inputUnit, setUnit] = useState(unit);
	const change = direction && { direction, raw, unit: inputUnit };
	const result = change && propose(s, change);
	return (
		<div className="space-y-4">
			<strong>
				{s.path.label} · {s.level} · {s.path.basis}
			</strong>
			<p>{s.path.method}</p>
			<p>
				Start from {display(s.value, unit)} each time. Include only the agreed
				alteration. Leave out wearing ease, seam allowances and changes already
				in the garment.
			</p>
			<label>
				Copy this dimension
				<select
					value={direction ?? ""}
					onChange={(e) => {
						choose(e.target.value as Change["direction"]);
						type("");
					}}
				>
					<option value="" disabled>
						Choose an agreement
					</option>
					{["As measured", "Increase", "Decrease"].map((v) => (
						<option key={v}>{v}</option>
					))}
				</select>
			</label>
			{direction && direction !== "As measured" && (
				<>
					<div className="body-input">
						<label>
							Agreed {direction.toLowerCase()}
							<Input
								autoComplete="off"
								maxLength={40}
								aria-invalid={!!raw && !result}
								aria-describedby={
									raw && !result ? "sample-change-error" : undefined
								}
								value={raw}
								onChange={(e) => type(e.target.value)}
							/>
						</label>
						<label>
							Change unit
							<select
								value={inputUnit}
								onChange={(e) => setUnit(e.target.value as Unit)}
							>
								{units.map((u) => (
									<option key={u}>{u}</option>
								))}
							</select>
						</label>
					</div>
					{inputUnit === "in" && (
						<Fractions
							addFraction={(v) => {
								if (v) type((raw.trim() + " " + v).trim());
							}}
						/>
					)}
					{raw && !result && (
						<p id="sample-change-error" role="alert">
							Enter a positive amount in the selected unit. The finished target
							must stay above zero.
						</p>
					)}
				</>
			)}
			<div aria-live="polite">
				{result && <Equation proposal={result} unit={unit} />}
			</div>
			<div className="body-actions">
				<Button
					disabled={!result}
					onClick={() =>
						change && save({ action: "copy", target: s.key, change })
					}
				>
					Save proposed target
				</Button>
				<Button variant="outline" onClick={cancel}>
					Discard edits
				</Button>
			</div>
		</div>
	);
}
