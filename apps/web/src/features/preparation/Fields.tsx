import { useState } from "react";
import { Button } from "@/ui/button";
import { Input as Text } from "@/ui/input";
import { options } from "../measurements/dictionary";
import { display, units, type Unit } from "../measurements/model";
import { formatDay } from "../orders/model";
import { ReadingEvidence } from "./Evidence";
import { changes, marks, markFor } from "./requirements";
import type {
	Book,
	Input,
	SampleSource,
	SavedInput,
	resolvePreparation,
} from "./model";

type Decision = ReturnType<typeof resolvePreparation>;
type Patch = (change: Partial<Input>) => void;
export function Setup({
	book,
	input,
	patch,
}: {
	book: Book;
	input: Input;
	patch: Patch;
}) {
	function changeOpening(
		fields: Pick<Partial<Input>, "closure" | "openingView">,
	) {
		const { opening_length: priorLength, ...design } = input.design;
		const { opening_length: priorSource, ...selected } = input.selected;
		patch({
			...fields,
			confirmed: false,
			...(priorLength && { design }),
			...(priorSource && { selected }),
		});
	}

	return (
		<details className="prep-section">
			<summary>Construction and changes</summary>
			{(book.designNote || book.fitNote) && (
				<p className="body-context">
					Booked notes ·{" "}
					{[book.designNote, book.fitNote].filter(Boolean).join(" · ")}
				</p>
			)}
			<div className="grid gap-3 sm:grid-cols-2">
				<label>
					Construction
					<select
						value={input.style}
						onChange={(e) => patch({ style: e.target.value, confirmed: false })}
					>
						{options(book.job).map((style) => (
							<option key={style}>{style}</option>
						))}
					</select>
				</label>
				<label>
					Closure
					<select
						value={input.closure}
						onChange={(e) =>
							changeOpening({
								closure: e.target.value as Input["closure"],
								openingView: "",
							})
						}
					>
						{[
							"Unknown",
							"Front hooks",
							"Back hooks",
							"Full opening",
							"Partial opening",
							"Pullover",
							"Waistband",
						].map((c) => (
							<option key={c}>{c}</option>
						))}
					</select>
				</label>
				{(input.closure === "Partial opening" ||
					input.closure === "Full opening") && (
					<label>
						Opening position
						<select
							value={input.openingView ?? ""}
							onChange={(e) =>
								changeOpening({
									openingView: e.target.value as Input["openingView"],
								})
							}
						>
							<option value="">Choose a position</option>
							<option value="front">Front</option>
							<option value="back">Back</option>
						</select>
					</label>
				)}
				{!/pant|salwar/.test(input.style) && (
					<label>
						Sleeve
						<select
							value={input.sleeve}
							onChange={(e) =>
								patch({
									sleeve: e.target.value as Input["sleeve"],
									confirmed: false,
								})
							}
						>
							{["Set-in", "Sleeveless", "Elbow length", "Full length"].map(
								(c) => (
									<option key={c}>{c}</option>
								),
							)}
						</select>
					</label>
				)}
				<label>
					Current support or tape setup
					<Text
						value={input.support}
						maxLength={160}
						onChange={(e) => patch({ support: e.target.value })}
					/>
				</label>
				{(Object.keys(marks) as (keyof typeof marks)[])
					.filter((mark) =>
						mark === "tie"
							? /pant|salwar/.test(input.style)
							: !/pant|salwar/.test(input.style) &&
								(mark === "hem" || input.sleeve !== "Sleeveless"),
					)
					.map((mark) => (
						<label key={mark}>
							{marks[mark]}
							<Text
								value={input.marks[mark]}
								maxLength={160}
								onChange={(e) =>
									patch({ marks: { ...input.marks, [mark]: e.target.value } })
								}
							/>
						</label>
					))}
			</div>
			<div className="grid gap-x-4 sm:grid-cols-2">
				{(
					[
						["waistShaped", "Shaped waist", input.style === "A-line kurti"],
						["slit", "Side slit", /kurti|kameez/.test(input.style)],
						["band", "Fitted lower band", input.style.endsWith("blouse")],
						["collar", "Collar", !/pant|salwar/.test(input.style)],
						[
							"restrictive",
							"Restrictive closed sleeve",
							!/pant|salwar/.test(input.style) && input.sleeve !== "Sleeveless",
						],
						["belt", "Separate waistband", input.style === "Straight pant"],
						["asymmetry", "Use separate sides for asymmetry", true],
						["recentIssue", "Recent fit issue", true],
						["fittedBlouse", "Fitted blouse", input.style.endsWith("blouse")],
					] as const
				)
					.filter(([, , visible]) => visible)
					.map(([key, label]) => (
						<label className="body-confirm" key={key}>
							<input
								type="checkbox"
								checked={input[key]}
								onChange={(e) =>
									patch({ [key]: e.target.checked, confirmed: false })
								}
							/>
							{label}
						</label>
					))}
			</div>
			<h4 className="font-semibold">What changed since the readings?</h4>
			<p>
				Report each new change before saving, including a change you reported on
				an earlier visit.
			</p>
			<div className="grid gap-x-4 sm:grid-cols-2">
				{(Object.keys(changes) as (keyof typeof changes)[]).map((key) => (
					<label className="body-confirm" key={key}>
						<input
							type="checkbox"
							checked={input.changed.includes(key)}
							onChange={(e) =>
								patch({
									changed: e.target.checked
										? [...input.changed, key]
										: input.changed.filter((x) => x !== key),
								})
							}
						/>
						{changes[key]}
					</label>
				))}
			</div>
			<label>
				Change notes
				<Text
					value={input.changeNote}
					maxLength={300}
					onChange={(e) => patch({ changeNote: e.target.value })}
				/>
			</label>
			<label className="body-confirm">
				<input
					type="checkbox"
					checked={input.confirmed}
					onChange={(e) => patch({ confirmed: e.target.checked })}
				/>
				I reviewed these construction, closure and design choices for this
				piece.
			</label>
		</details>
	);
}
export function SampleEvidence({
	source,
	unit,
}: {
	source: SampleSource;
	unit: Unit;
}) {
	const p = source.proposal;
	return (
		<div className="space-y-1">
			<p>
				<strong>
					{p.refs.length > 1 ? "Calculated from SAMPLE" : "SAMPLE"} ·{" "}
					{source.label}
				</strong>{" "}
				· {p.basis}
			</p>
			<p>
				{source.tag} · Received {formatDay(source.intakeDate)} · Observed{" "}
				{formatDay(source.day)} · Revision {source.version}
			</p>
			<p>
				{source.level && source.level + " · "}Finished source{" "}
				{display(p.source, unit)} ·{" "}
				{p.delta
					? (p.delta < 0 ? "−" : "+") +
						display(Math.abs(p.delta), unit) +
						" agreed"
					: "As measured"}{" "}
				· Target <strong>{display(p.target, unit)}</strong>
			</p>
		</div>
	);
}
export function RiseEvidence({
	rise,
	unit,
}: {
	rise: NonNullable<SavedInput["rise"]>;
	unit: Unit;
}) {
	return (
		<div className="space-y-1">
			<p>
				Calculated vertical rise ·{" "}
				<strong>{display(rise.vertical.value, unit)}</strong>
			</p>
			<p>
				Calculated through-crotch target ·{" "}
				<strong>{display(rise.through.value, unit)}</strong>
			</p>
		</div>
	);
}

export function DesignFields({
	decision,
	input,
	unit,
	patch,
}: {
	decision: Decision;
	input: Input;
	unit: Unit;
	patch: Patch;
}) {
	return (
		<details className="prep-section">
			<summary>
				Design dimensions ·{" "}
				{decision.designRows.filter((row) => row.filled).length} of{" "}
				{decision.designRows.length} supplied
			</summary>
			<p>
				Enter the intended finished dimensions. Sleeve, neck, length and opening
				choices stay separate from BODY observations.
			</p>
			<div className="grid gap-3 sm:grid-cols-2">
				{decision.designRows.map((d) => {
					const value = input.design[d.key];
					return (
						<section className="prep-row space-y-2" key={d.key}>
							<div className="prep-dimension">
								<label>
									{d.label}
									<Text
										value={value?.raw ?? ""}
										maxLength={40}
										aria-invalid={d.invalid}
										onChange={(e) =>
											patch({
												design: {
													...input.design,
													[d.key]: {
														raw: e.target.value,
														unit: value?.unit ?? unit,
													},
												},
												selected: { ...input.selected, [d.key]: "" },
												confirmed: false,
											})
										}
									/>
								</label>
								<label>
									Unit
									<select
										value={value?.unit ?? unit}
										onChange={(e) =>
											patch({
												design: {
													...input.design,
													[d.key]: {
														raw: value?.raw ?? "",
														unit: e.target.value as Unit,
													},
												},
												confirmed: false,
											})
										}
									>
										{units.map((u) => (
											<option key={u}>{u}</option>
										))}
									</select>
								</label>
							</div>
							{d.invalid && (
								<p className="body-warning" role="alert">
									Check the value, unit and finished path for{" "}
									{d.label.toLowerCase()}.
								</p>
							)}
							{d.options.length > 0 && (
								<label>
									Sample source for {d.label.toLowerCase()}
									<select
										value={d.chosen?.source.ref ?? ""}
										onChange={(e) =>
											patch({
												selected: {
													...input.selected,
													[d.key]: e.target.value,
												},
												design: { ...input.design, [d.key]: { raw: "", unit } },
												confirmed: false,
											})
										}
									>
										<option value="">Use design entry above</option>
										{d.options.map(({ source }) => (
											<option value={source.ref} key={source.ref}>
												{source.tag} · {display(source.proposal.target, unit)}
											</option>
										))}
									</select>
								</label>
							)}
							{d.chosen && (
								<SampleEvidence source={d.chosen.source} unit={unit} />
							)}
						</section>
					);
				})}
			</div>
		</details>
	);
}

export function BodyRows({
	decision,
	input,
	unit,
	patch,
	guide,
}: {
	decision: Decision;
	input: Input;
	unit: Unit;
	patch: Patch;
	guide: (keys: string[]) => void;
}) {
	const choose = (key: string, ref: string, stable = false, estimate = false) =>
		patch({
			selected: { ...input.selected, [key]: ref },
			reconfirmed: stable
				? [...new Set([...input.reconfirmed, ref])]
				: input.reconfirmed,
			estimateOnly: estimate
				? [...new Set([...input.estimateOnly, ref])]
				: input.estimateOnly,
		});
	const [visible, show] = useState("all");
	const rows = decision.bodyRows.filter((row) => {
		if (visible === "selected") return !!row.chosen;
		if (visible === "ready") return row.eligible;
		if (visible === "needed")
			return !row.eligible || row.chosen?.kind === "SAMPLE";
		return true;
	});
	return (
		<section className="space-y-3" aria-label="Readings to prepare">
			<div className="prep-reading-heading">
				<div>
					<h3 className="body-heading">Readings to prepare</h3>
					<p className="prep-meta" role="status">
						Showing {rows.length} of {decision.bodyRows.length} BODY paths
					</p>
				</div>
				{decision.bodyRows.length > 0 && (
					<label>
						Show readings
						<select value={visible} onChange={(e) => show(e.target.value)}>
							<option value="all">All paths</option>
							<option value="ready">Ready to reuse</option>
							<option value="needed">Needs a reading</option>
							<option value="selected">Selected</option>
						</select>
					</label>
				)}
			</div>
			{!rows.length && (
				<p>
					{decision.bodyRows.length
						? "No readings match this view."
						: "No BODY paths for this construction."}
				</p>
			)}
			{rows.map((row) => {
				const { field, candidate, chosen } = row;
				const ref = candidate?.ref;
				const label =
					field.label.charAt(0).toUpperCase() + field.label.slice(1);
				return (
					<section className="prep-row space-y-2" key={field.key}>
						<h4
							className="font-semibold"
							data-prep-path={field.key}
							tabIndex={-1}
						>
							{label}
						</h4>
						{field.level && !markFor(field.id) && (
							<label>
								Current mark for {label.toLowerCase()}
								<Text
									value={input.levels[field.key] ?? ""}
									maxLength={160}
									onChange={(e) =>
										patch({
											levels: { ...input.levels, [field.key]: e.target.value },
										})
									}
								/>
								{row.levels.length > 0 && (
									<span>Saved marks · {row.levels.join(" · ")}</span>
								)}
							</label>
						)}
						{candidate && (
							<div className="space-y-1">
								<p>
									BODY · {formatDay(candidate.day)} · Revision{" "}
									{candidate.version}
									{row.notRetaken ? " · Not retaken" : ""}
								</p>
								<ReadingEvidence fact={candidate.fact} unit={unit} />
							</div>
						)}
						{chosen?.kind === "SAMPLE" && (
							<SampleEvidence source={chosen} unit={unit} />
						)}
						{row.recheck && candidate && (
							<p>
								Previous · {display(row.recheck.fact.result!, unit)} (
								{formatDay(row.recheck.day)}){" · "}Current ·{" "}
								{display(candidate.fact.result!, unit)} (
								{formatDay(candidate.day)})
							</p>
						)}
						<p
							className={
								!row.eligible || row.notRetaken
									? "body-warning"
									: "text-muted-foreground"
							}
						>
							{chosen?.kind === "BODY" && !row.aged
								? "Selected for this piece."
								: row.reason}
							{chosen?.kind === "SAMPLE" &&
								" Sample selected for the finished target. Take the BODY reading for this check."}
							{input.selected[field.key] &&
								!chosen &&
								" The previous selection needs review."}
							{row.reason.startsWith("No compatible") &&
								markFor(field.id) === "hem" &&
								" Changing the hem requires a round taken at the new mark."}
							{!row.eligible &&
								markFor(field.id) &&
								row.desired &&
								" Current mark · " + row.desired + "."}
						</p>
						<div className="body-actions">
							{chosen ? (
								<Button variant="outline" onClick={() => choose(field.key, "")}>
									Clear {label.toLowerCase()}
								</Button>
							) : (
								ref &&
								(row.eligible || row.aged) && (
									<Button
										variant="outline"
										onClick={() =>
											choose(
												field.key,
												ref,
												row.stable && row.eligible,
												row.aged,
											)
										}
									>
										{row.aged
											? "Use for estimate"
											: row.stable
												? "Reconfirm and use"
												: "Use reading"}{" "}
										· {label.toLowerCase()}
									</Button>
								)
							)}
							{(!row.eligible || !chosen || chosen.kind === "SAMPLE") && (
								<Button variant="outline" onClick={() => guide([field.key])}>
									{row.recheck ? "Recheck in a new sitting" : "Take reading"} ·{" "}
									{label.toLowerCase()}
								</Button>
							)}
						</div>
						{row.options.length > 0 && (
							<label>
								Finished sample for {label.toLowerCase()}
								<select
									value={chosen?.kind === "SAMPLE" ? chosen.ref : ""}
									onChange={(e) => choose(field.key, e.target.value)}
								>
									<option value="">Choose an in-hand sample target</option>
									{row.options.map(({ source }) => (
										<option value={source.ref} key={source.ref}>
											{source.tag} · {display(source.proposal.target, unit)}
										</option>
									))}
								</select>
							</label>
						)}
					</section>
				);
			})}
		</section>
	);
}

export function SampleTargets({
	decision,
	input,
	unit,
	patch,
}: {
	decision: Decision;
	input: Input;
	unit: Unit;
	patch: Patch;
}) {
	if (!decision.sampleRows.length) return null;
	return (
		<details className="prep-section">
			<summary>Finished sample dimensions</summary>
			<p>
				Use these for a finished estimate. Left and right paths stay separate.
				Enter a finished design value to use that value for both sides instead.
			</p>
			{decision.sampleRows.map(({ key, options, chosen }) => (
				<section className="prep-row space-y-2" key={key}>
					<label>
						{options[0]?.source.label}
						<select
							value={chosen?.source.ref ?? ""}
							onChange={(event) =>
								patch({
									selected: { ...input.selected, [key]: event.target.value },
									confirmed: false,
								})
							}
						>
							<option value="">Choose a finished target</option>
							{options.map(({ source }) => (
								<option key={source.ref} value={source.ref}>
									{source.tag} · {display(source.proposal.target, unit)}
								</option>
							))}
						</select>
					</label>
					{chosen && <SampleEvidence source={chosen.source} unit={unit} />}
				</section>
			))}
		</details>
	);
}
