import { Button } from "@/ui/button";
import { Summary } from "../measurements/Editor";
import { display, type Unit } from "../measurements/model";
import { formatDay } from "../orders/model";
import { rupees } from "../orders/quote/pricing";
import { SampleEvidence, RiseEvidence } from "../preparation/Fields";
import { AdjustmentEvidence } from "../preparation/FittingChoices";
import type { SavedInput } from "../preparation/model";
import { designFields } from "../preparation/requirements";
import type { Cut } from "./model";

export function BasisEvidence({
	data,
	unit,
}: {
	data: SavedInput;
	unit: Unit;
}) {
	return (
		<details className="cut-evidence">
			<summary>Readings and design used</summary>
			<p>
				{data.input.style} · {data.input.closure} · {data.input.sleeve}
			</p>
			{data.input.openingView && <p>Opening · {data.input.openingView}</p>}
			{data.input.changeNote && <p>{data.input.changeNote}</p>}
			{Object.entries(data.design).map(([key, value]) => (
				<p key={key}>
					DESIGN · {designFields[key]?.[0] ?? key} · {display(value, unit)}
				</p>
			))}
			{data.rise && <RiseEvidence rise={data.rise} unit={unit} />}
			{data.adjustments?.map((adjustment) => (
				<AdjustmentEvidence key={adjustment.fitting} adjustment={adjustment} unit={unit} />
			))}
			{Object.entries(data.selected).map(([key, source]) => (
				<div key={key} className="prep-row">
					{source.kind === "SAMPLE" ? (
						<SampleEvidence source={source} unit={unit} />
					) : (
						<>
							<p>
								BODY · {formatDay(source.day)} · Revision {source.version}
							</p>
							<Summary fact={source.fact} unit={unit} />
						</>
					)}
				</div>
			))}
		</details>
	);
}

export function CutHistory({
	cut,
	unit,
	ordinal,
	predecessor,
	viewPredecessor,
}: {
	cut: Cut;
	unit: Unit;
	ordinal?: number | undefined;
	predecessor?: number | undefined;
	viewPredecessor?: (() => void) | undefined;
}) {
	const s = cut.snapshot;
	const assessment = s.material.assessment!;
	return (
		<div className="space-y-2">
			<p>
				<strong>
					{s.name} · {s.work}
				</strong>
			</p>
			<p>
				{s.method} · {formatDay(cut.day)}
				{ordinal && " · Cut " + ordinal}
			</p>
			<p>
				Basis ·{" "}
				{s.basis === "BODY" ? "Confirmed measurements" : "Checked sample"}
			</p>
			<p>
				Cloth · {s.material.tag} · {assessment.length} × {assessment.width}{" "}
				{assessment.unit} · {s.use}
			</p>
			<p>
				Owner · {s.ownerName} · Received {formatDay(s.material.received)}
			</p>
			<p>
				Direction · {assessment.direction} · Border · {assessment.border} ·
				Preparation · {assessment.wash}
			</p>
			{s.supplies.map((supply) => (
				<p key={supply.name}>
					{supply.name} · {supply.state}{" "}
					{supply.provider && " · " + supply.provider}
				</p>
			))}
			<p>Required supplies checked at cut</p>
			<p>Agreed at cut · {rupees(BigInt(s.agreed))}</p>
			<p>Markings verified · {s.marks}</p>
			{s.design && <p>Agreed design · {s.design}</p>}
			{s.fit && <p>Fit choices · {s.fit}</p>}
			{s.instructions && <p>Instructions · {s.instructions}</p>}
			{cut.prior && (
				<div className="space-y-2">
					<p>
						{predecessor ? "Re-cut of cut " + predecessor : "Linked re-cut"} ·{" "}
						{cut.reason} · Extra cloth {s.extra?.raw} {s.extra?.unit}
					</p>
					{viewPredecessor && (
						<Button variant="outline" onClick={viewPredecessor}>
							View cut {predecessor}
						</Button>
					)}
				</div>
			)}
			<BasisEvidence data={s.prepared} unit={unit} />
		</div>
	);
}
