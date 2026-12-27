import { Summary } from "../measurements/Editor";
import { display, type Fact, type Unit } from "../measurements/model";

export function ReadingEvidence({ fact, unit }: { fact: Fact; unit: Unit }) {
	const value =
		fact.result ?? (fact.reads.length === 1 ? fact.values[0] : undefined);
	return (
		<>
			<p className="prep-measure">
				{value !== undefined && value !== null && (
					<strong className="workshop-value">{display(value, unit)}</strong>
				)}
				<span>
					{fact.result !== null
						? fact.disagrees
							? "Confirmed median"
							: "Confirmed mean"
						: fact.state}
				</span>
			</p>
			{(fact.level || fact.support) && (
				<p className="prep-meta">
					{[
						fact.level && "Mark · " + fact.level,
						fact.support && "Setup · " + fact.support,
					]
						.filter(Boolean)
						.join(" · ")}
				</p>
			)}
			<details className="prep-evidence">
				<summary>Reading details</summary>
				<Summary fact={fact} unit={unit} />
				<p>{fact.method}</p>
			</details>
		</>
	);
}
