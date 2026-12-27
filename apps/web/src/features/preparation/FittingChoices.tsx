import { Button } from "@/ui/button";
import { Input as Text } from "@/ui/input";
import { display, parse, units, type Unit } from "../measurements/model";
import { fittingAmount, targets, type Choice } from "../orders/fitting/model";
import { formatDay } from "../orders/model";
import type { Book, Input, resolvePreparation } from "./model";
import { preferenceMatches, type Adjustment } from "./fitting";

export function AdjustmentEvidence({
	adjustment,
	unit,
}: {
	adjustment: Adjustment;
	unit: Unit;
}) {
	const { label, choice, target, base, applied, sampleIncludesChange } =
		adjustment;
	return (
		<p>
			{label} · {choice}
			{sampleIncludesChange
				? " · Confirmed in the sample · no added change"
				: applied
					? " · " + (applied > 0 ? "+" : "−") + fittingAmount(Math.abs(applied), unit)
					: " · No added change"}
			{target !== null && base !== null && applied !== 0 && (
				<>
					{" "}
					· {display(base, unit)} →{" "}
					<strong>{display(target, unit)} finished</strong>
				</>
			)}
		</p>
	);
}

export function FittingChoices({
	book,
	input,
	decision,
	cutoffs,
	unit,
	patch,
}: {
	book: Book;
	input: Input;
	decision: ReturnType<typeof resolvePreparation>;
	cutoffs: Parameters<typeof preferenceMatches>[2];
	unit: Unit;
	patch: (patch: Partial<Input>) => void;
}) {
	const preferences = book.preferences ?? [];
	const choices = input.fitting ?? [];
	if (!preferences.length && !choices.length) return null;
	function remove(id: string) {
		patch({ fitting: choices.filter((choice) => choice.fitting !== id) });
	}
	function set(choice: Choice) {
		patch({
			fitting: [
				...choices.filter((entry) => entry.fitting !== choice.fitting),
				choice,
			],
		});
	}
	return (
		<section className="space-y-3" aria-label="Fitting adjustments">
			<h3>From the original garment</h3>
			{preferences.map((p) => {
				const chosen = choices.find((entry) => entry.fitting === p.fitting);
				const basis = decision.selected[p.key];
				const sample = basis?.kind === "SAMPLE" ? basis : undefined;
				const designBase = input.design[p.key.split("/")[0]!];
				const measuredBase = designBase
					? parse(designBase.raw, designBase.unit)
					: null;
				const eligible = preferenceMatches(p, input, cutoffs);
				const result = decision.fitting.adjustments.find(
					(a) => a.fitting === p.fitting,
				);
				const defaultChoice: Choice = {
					fitting: p.fitting,
					choice: "Ignore",
					replacement: { raw: "", unit },
					direction: p.delta < 0 ? "Decrease" : "Increase",
					base: { raw: "", unit },
					sample: "",
					sampleRef: "",
				};
				return (
					<fieldset className="prep-row grid min-w-0 grid-cols-1 gap-2 [overflow-wrap:anywhere] [&_select]:max-w-full" key={p.fitting}>
						<legend>{targets[p.key]}</legend>
						<p>
							{p.cause} · Fitting {formatDay(p.day)} ·{" "}
							{p.delta < 0 ? "Less " : "More "}
							{fittingAmount(Math.abs(p.delta), p.amount.unit)}
						</p>
						<p>{p.outcome}</p>
						{!eligible && (
							<p className="client-hint">
								{cutoffs.body || input.changed.includes("body")
									? "The wearer’s body changed. Review current readings before choosing a finished target."
									: "This change needs the same construction, tape level and support. Review the current setup."}
							</p>
						)}
						<label>
							Use the fitting change
							<select
								value={chosen?.choice ?? ""}
								onChange={(e) => {
									const choice = e.target.value as Choice["choice"] | "";
									if (!choice) return remove(p.fitting);
									set({ ...(chosen ?? defaultChoice), choice });
								}}
							>
								<option value="">Choose what to do</option>
								<option disabled={!eligible}>Keep</option>
								<option disabled={!eligible}>Change</option>
								<option>Ignore</option>
							</select>
						</label>
						{chosen && chosen.choice !== "Ignore" && (
							<>
								{sample ? (
									<label>
										Does the selected sample already include this change?
										<select
											value={
												chosen.sampleRef === sample.ref ? chosen.sample : ""
											}
											onChange={(e) =>
												set({
													...chosen,
													sample: e.target.value as Choice["sample"],
													sampleRef: sample.ref,
												})
											}
										>
											<option value="">Check the selected sample</option>
											<option value="Includes change">
												Yes, it includes the change
											</option>
											<option value="Before change">
												No, it is the base before the change
											</option>
										</select>
									</label>
								) : measuredBase !== null ? (
									<p>Base from Design · {display(measuredBase, unit)}</p>
								) : (
									<div className="grid gap-2 sm:grid-cols-2">
										<label>
											Base finished measurement before this change
											<Text
												value={chosen.base.raw}
												maxLength={40}
												onChange={(e) =>
													set({
														...chosen,
														base: { ...chosen.base, raw: e.target.value },
													})
												}
											/>
										</label>
										<label>
											Base finished unit
											<select
												value={chosen.base.unit}
												onChange={(e) =>
													set({
														...chosen,
														base: {
															...chosen.base,
															unit: e.target.value as Unit,
														},
													})
												}
											>
												{units.map((u) => (
													<option key={u}>{u}</option>
												))}
											</select>
										</label>
									</div>
								)}
								{chosen.choice === "Change" && (
									<div className="grid gap-2 sm:grid-cols-3">
										<label>
											New adjustment amount
											<Text
												value={chosen.replacement.raw}
												maxLength={40}
												onChange={(e) =>
													set({
														...chosen,
														replacement: {
															...chosen.replacement,
															raw: e.target.value,
														},
													})
												}
											/>
										</label>
										<label>
											New adjustment unit
											<select
												value={chosen.replacement.unit}
												onChange={(e) =>
													set({
														...chosen,
														replacement: {
															...chosen.replacement,
															unit: e.target.value as Unit,
														},
													})
												}
											>
												{units.map((u) => (
													<option key={u}>{u}</option>
												))}
											</select>
										</label>
										<label>
											New direction
											<select
												value={chosen.direction}
												onChange={(e) =>
													set({
														...chosen,
														direction: e.target.value as Choice["direction"],
													})
												}
											>
												<option>Increase</option>
												<option>Decrease</option>
											</select>
										</label>
									</div>
								)}
							</>
						)}
						{result && <AdjustmentEvidence adjustment={result} unit={unit} />}
					</fieldset>
				);
			})}
			{choices
				.filter(
					(choice) => !preferences.some((p) => p.fitting === choice.fitting),
				)
				.map((choice) => (
					<div key={choice.fitting} className="prep-row">
						<p>The earlier fitting choice is no longer available.</p>
						<Button variant="outline" onClick={() => remove(choice.fitting)}>
							Remove earlier choice
						</Button>
					</div>
				))}
		</section>
	);
}
