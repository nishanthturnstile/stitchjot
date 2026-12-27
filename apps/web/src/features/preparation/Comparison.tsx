import { useState } from "react";
import {
	display,
	observationKey,
	scale,
	type Fact,
	type Unit,
} from "../measurements/model";
import { formatDay } from "../orders/model";
import { ReadingEvidence } from "./Evidence";
import { compare, newest, type HistorySitting } from "./model";

const key = (s: HistorySitting) => s.id + "/" + s.version;
function Side({
	at,
	reading,
	unit,
	missing,
}: {
	at: HistorySitting;
	reading: Fact | undefined;
	unit: Unit;
	missing: string;
}) {
	return (
		<div className="prep-side">
			<p className="prep-meta">
				{formatDay(at.day)} · Revision {at.version}
				{at.action === "correct" &&
					reading &&
					at.target === observationKey(reading) &&
					" · Corrected"}
			</p>
			{reading ? (
				<ReadingEvidence fact={reading} unit={unit} />
			) : (
				<p className="font-semibold">{missing}</p>
			)}
		</div>
	);
}
export function Comparison({
	sittings,
	unit,
}: {
	sittings: HistorySitting[];
	unit: Unit;
}) {
	const latest = newest(sittings);
	const sequence = new Map(
		latest.map((s, index) => [s.id, latest.length - index]),
	);
	const [first, setFirst] = useState(latest[1] ? key(latest[1]) : "");
	const [second, setSecond] = useState(latest[0] ? key(latest[0]) : "");
	const a = sittings.find((s) => key(s) === first);
	const b = sittings.find((s) => key(s) === second);
	const rows = a && b && first !== second ? compare(a, b) : [];
	const secondIsLater =
		a &&
		b &&
		(a.id === b.id
			? b.version > a.version
			: latest.findIndex((s) => s.id === b.id) <
				latest.findIndex((s) => s.id === a.id));
	return (
		<section
			aria-label="Compare BODY sittings"
			className="prep-comparison space-y-3"
		>
			{!sittings.length ? (
				<p>No BODY sittings for this wearer.</p>
			) : (
				<div className="prep-picker-grid">
					{(
						[
							["First sitting", first, setFirst],
							["Second sitting", second, setSecond],
						] as const
					).map(([label, value, update]) => (
						<label key={label}>
							{label}
							<select value={value} onChange={(e) => update(e.target.value)}>
								<option value="">Choose a revision</option>
								{sittings.map((s) => (
									<option key={key(s)} value={key(s)}>
										{formatDay(s.day)} · Sitting {sequence.get(s.id)} ·{" "}
										{s.garment} · Rev {s.version}
										{s.action === "correct" ? " · Correction" : ""}
									</option>
								))}
							</select>
						</label>
					))}
				</div>
			)}
			{a && b && first !== second ? (
				<>
					<p className="prep-meta">
						BODY comparison · {rows.length}{" "}
						{rows.length === 1 ? "path" : "paths"}
					</p>
					{rows.length === 0 && <p>Neither revision contains a reading.</p>}
					{rows.map(({ left, right, delta }) => {
						const field = (left ?? right)!;
						const different =
							(left &&
								!right &&
								b.observations.some((f) => f.id === field.id)) ||
							(right && !left && a.observations.some((f) => f.id === field.id));
						const differentProtocol =
							a.protocol !== b.protocol && left && right;
						return (
							<section
								className="prep-row prep-compare-row"
								key={(left ? "first:" : "second:") + observationKey(field)}
							>
								<h3>
									{field.label.charAt(0).toUpperCase() + field.label.slice(1)}
								</h3>
								<div className="prep-picker-grid">
									<Side
										at={a}
										reading={left}
										unit={unit}
										missing={
											different
												? "Incompatible reading"
												: secondIsLater
													? "No reading in this sitting"
													: "Not retaken"
										}
									/>
									<Side
										at={b}
										reading={right}
										unit={unit}
										missing={
											different
												? "Incompatible reading"
												: secondIsLater
													? "Not retaken"
													: "No reading in this sitting"
										}
									/>
								</div>
								{delta !== null ? (
									<p
										className={
											Math.abs(delta) >= 12.7 * scale
												? "body-warning"
												: "prep-meta"
										}
									>
										{delta === 0
											? "No change on this path"
											: "Difference " +
												(delta < 0 ? "−" : "+") +
												display(Math.abs(delta), unit)}
										{Math.abs(delta) >= 12.7 * scale && " · Check this change"}
									</p>
								) : different || differentProtocol ? (
									<p className="body-warning">
										{differentProtocol
											? "Different measurement protocols. Check the original readings."
											: "The side, path, mark or support differs. Check the reading details before comparing."}
									</p>
								) : left && right ? (
									<p className="prep-meta">
										A reading still needs confirmation before showing a
										difference.
									</p>
								) : null}
							</section>
						);
					})}
					<details className="prep-evidence">
						<summary>Sitting sources</summary>
						<p>
							First · {a.style} · {a.item ? "Order piece" : "Wearer profile"} ·{" "}
							{a.protocol}
						</p>
						<p>
							Second · {b.style} · {b.item ? "Order piece" : "Wearer profile"} ·{" "}
							{b.protocol}
						</p>
					</details>
				</>
			) : (
				!!sittings.length && (
					<p>
						{first && first === second
							? "Choose two different revisions."
							: "Choose two sitting revisions to compare."}
					</p>
				)
			)}
		</section>
	);
}
