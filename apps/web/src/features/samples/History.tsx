import { formatDay } from "../orders/model";
import { Button } from "@/ui/button";
import { Summary } from "../measurements/Editor";
import {
	display,
	observationKey,
	type Unit,
	type Fact,
} from "../measurements/model";
import { paths } from "./dictionary";
import { Equation } from "./Forms";
import {
	details,
	incomplete,
	sources,
	type Revision,
	type Source,
} from "./model";

export type Mode =
	| { kind: "assess"; update?: boolean }
	| { kind: "read"; target: Fact | null; retake?: boolean }
	| { kind: "copy"; source: Source };
export function HistoryView({
	row: r,
	previous,
	unit,
	editable,
	begin,
}: {
	row: Revision;
	previous: Revision | undefined;
	unit: Unit;
	editable: boolean;
	begin: (m: Mode) => void;
}) {
	const legacy = r.basisVersion === null;
	const list = paths(r.job, legacy);
	const reason = incomplete(r.assessment);
	const available = sources(r.job, r.observations, legacy);
	return (
		<>
			<div className="body-context">
				<strong>
					{r.custom || r.job} ·{" "}
					{[r.assessment.style, r.assessment.closure, r.assessment.condition]
						.filter(Boolean)
						.join(" · ") || "Assessment notes incomplete"}
				</strong>
				<p>{r.assessment.instructions}</p>
				<details>
					<summary>Assessment and protocol</summary>
					{Object.entries(details).map(([key, label]) => (
						<p key={key}>
							{label} · {r.assessment[key as keyof typeof details] || "Unknown"}
						</p>
					))}
					<p>
						{r.assessment.comparable
							? "Compatibility checked"
							: "Compatibility unchecked"}{" "}
						· {r.protocol}
					</p>
				</details>
			</div>
			{reason && (
				<p className="body-warning">
					Incomplete · {reason}{" "}
					{editable &&
						"Update the assessment when you can confirm the details."}
				</p>
			)}
			{!list.length && (
				<p>No matching sample paths for this work. Keep the intake notes.</p>
			)}
			{editable && !!list.length && (
				<Button onClick={() => begin({ kind: "read", target: null })}>
					Record readings
				</Button>
			)}
			{!r.observations.length && <p>Incomplete · No readings recorded.</p>}
			{available.map((s) => {
				const p = r.proposals.find((p) => p.key === s.key);
				return (
					<section key={s.key} className="body-review space-y-2">
						<strong>
							{s.path.label} · {s.level} · {s.path.basis}
						</strong>
						{s.refs.length > 1 && (
							<p>
								Calculated ·{" "}
								{s.refs
									.map(
										(k) =>
											r.observations.find((f) => observationKey(f) === k)!
												.label,
									)
									.join(" + ")}{" "}
								= {display(s.value, unit)}
							</p>
						)}
						{p ? (
							<>
								<Equation proposal={p} unit={unit} />
								{p.delta !== 0 && (
									<p>
										Original agreement · {p.change.direction} {p.change.raw} (
										{p.change.unit})
									</p>
								)}
							</>
						) : (
							<p>Source · {display(s.value, unit)}</p>
						)}
						{s.warning && <p className="body-warning">{s.warning}</p>}
						{editable && !reason && !s.warning && (
							<Button onClick={() => begin({ kind: "copy", source: s })}>
								{p ? "Revise request" : "Propose target"}
							</Button>
						)}
					</section>
				);
			})}
			{r.observations.map((f) => {
				const replaced =
					(r.action === "correct" && r.target === observationKey(f)) ||
					(r.action === "retake" && r.replacement === observationKey(f));
				const original =
					replaced &&
					previous?.observations.find(
						(old) => observationKey(old) === r.target,
					);
				const path = list.find((p) => p.key === f.key)!;
				return (
					<section className="body-history-entry" key={observationKey(f)}>
						<strong>
							{replaced &&
								(r.action === "retake"
									? "Retaken at a new mark · "
									: "Corrected · ")}
							SAMPLE · {path.basis} · {f.view}
						</strong>
						<Summary fact={f} unit={unit} />
						{f.rechecked && (
							<p>
								Rechecked · revision {f.rechecked} · {r.day}
							</p>
						)}
						{editable && (
							<Button
								variant="outline"
								onClick={() => begin({ kind: "read", target: f })}
							>
								{f.changed || f.state.includes("retake")
									? "Re-mark and retake"
									: "Correct reading"}
							</Button>
						)}
						{original && previous && (
							<details className="body-original">
								<summary>
									Compare original · revision {previous.version} ·{" "}
									{formatDay(previous.day)}
								</summary>
								<Summary fact={original} unit={unit} />
							</details>
						)}
						<p>{f.method}</p>
						{editable && (
							<div className="body-actions">
								<Button
									variant="outline"
									onClick={() =>
										begin({ kind: "read", target: f, retake: true })
									}
								>
									Retake at a different mark
								</Button>
							</div>
						)}
						{path.basis === "Flat" && (
							<p className="body-warning">
								Flat width only. Measure the full round or both shaped spans at
								the same mark.
							</p>
						)}
						{path.span && (
							<p>
								For a calculated loop record both seam or panel walks at the
								same level, side and support.
							</p>
						)}
						{f.result === null && (
							<p className="body-warning">
								Check again · {f.state}. No target from this observation.{" "}
								{editable &&
									f.state === "Provisional" &&
									"Choose Record readings, then Continue to repeat at the same marks."}
							</p>
						)}
					</section>
				);
			})}
		</>
	);
}
