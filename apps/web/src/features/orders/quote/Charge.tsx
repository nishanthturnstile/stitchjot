import { useState } from "react";
import { ChevronDown, Trash2, BookOpen } from "lucide-react";
import { Button } from "@/ui/button";
import { FieldGroup } from "@/ui/field";
import { Control, RateList, rateText, type useRates } from "./Rates";
import {
	categories,
	material,
	rupees,
	type Line,
	type Rate,
	type calculate,
} from "./pricing";
import { Amount } from "./Breakdown";

export function Charge({
	line,
	index,
	result,
	errors,
	change,
	remove,
	quantity,
	extra,
	details,
	expand,
	standalone,
	rates,
	originalName,
	focusField,
}: {
	focusField: (id: string) => void;
	line: Line;
	index: number;
	result: ReturnType<typeof calculate>["lines"][number];
	errors: Record<string, string>;
	change: (p: Partial<Line>) => void;
	remove: () => void;
	quantity: number;
	extra: boolean;
	details: boolean;
	expand: (v: boolean) => void;
	standalone: boolean;
	rates: ReturnType<typeof useRates>;
	originalName: string;
}) {
	const [browse, showRates] = useState(false);
	const key = "line-" + index + "-";
	const customer = line.supplier === "Customer";
	const needsSupply = material(line.category);
	const describe = extra || line.category === "Other charges";
	const suggested = rates.data?.filter((r) => r.category === line.category);
	const words = line.description
		.toLowerCase()
		.split(/\s+/)
		.filter((w) => w.length > 2);
	const usual =
		suggested?.find((r) =>
			words.some((w) => r.description.toLowerCase().includes(w)),
		) ??
		(!line.description && suggested?.length === 1 ? suggested[0] : undefined);
	const choose = (r: Rate) => {
		if (
			(line.rate ||
				line.override ||
				line.supplier ||
				line.quantity !== String(quantity) ||
				(line.description && line.description !== originalName) ||
				!["piece", "job", "set"].includes(line.unit)) &&
			!confirm(
				"Replace this charge with " +
					rateText(r) +
					"? Check the new quantity and who supplies any material.",
			)
		)
			return;
		const { category, unit, description, rate } = r;
		change({
			category,
			unit,
			description,
			rate,
			quantity: unit === "piece" ? String(quantity) : "1",
			override: "",
			supplier: "",
		});
		showRates(false);
		focusField(key + (material(category) ? "supplier" : "rate"));
	};
	function input(k: keyof Line, label: string) {
		const id = key + k;
		return (
			<Control
				{...{ id, label }}
				value={line[k]}
				numeric={["quantity", "rate", "override"].includes(k)}
				max={k === "description" ? 120 : 24}
				error={errors[id]}
				{...(k === "category"
					? { options: categories }
					: k === "supplier"
						? { options: ["", "Customer", "Tailor"] }
						: {})}
				change={(s) => {
					if (k === "category" && !material(s) && s !== "Other charges")
						change({ category: s as Line["category"], supplier: "" });
					else if (k === "supplier" && s === "Customer") {
						if (
							(line.rate || line.override) &&
							!confirm(
								"Clear this charge? The customer is supplying the material. You can still charge for labour separately.",
							)
						)
							return;
						change({ supplier: "Customer", rate: "", override: "" });
					} else change({ [k]: s });
				}}
			/>
		);
	}
	const multiplier = line.quantity !== "1";
	const showUnits = needsSupply || customer || quantity > 1;
	const units = (
		<FieldGroup className="quote-fields">
			{input("quantity", "Quantity for this charge")}
			{input("unit", "Unit")}
		</FieldGroup>
	);
	const per = " per " + (line.unit || "unit");
	const rateLabel =
		(needsSupply || !standalone ? "Price" : line.category) +
		(line.unit === "set"
			? " for the set"
			: line.unit === "job"
				? " for this job"
				: per) +
		" (₹)";
	return (
		<div
			className="quote-stack charge-edit"
			role="group"
			aria-label={"Charge " + (index + 1) + " · " + line.category}
		>
			{(needsSupply || !standalone) && (
				<strong className="charge-name">
					{line.category}
					{!describe && line.description && line.description !== originalName
						? " · " + line.description
						: ""}
				</strong>
			)}
			{describe &&
				input("description", extra ? "What extra work?" : "Description")}
			{(needsSupply || line.category === "Other charges") &&
				input(
					"supplier",
					needsSupply ? "Who supplies it?" : "Who supplies it? (optional)",
				)}
			{customer ? (
				<p className="client-hint">
					Customer supplies this at no charge. Add any labour separately.
				</p>
			) : (
				<>
					{input("rate", rateLabel)}
					{standalone &&
						!needsSupply &&
						!describe &&
						!details &&
						line.description &&
						line.description !== originalName && (
							<p className="client-hint">{line.description}</p>
						)}
					{rates.isPending ? (
						<p role="status">Loading usual rates…</p>
					) : rates.isError ? (
						<p role="alert">
							Usual rates unavailable. Enter a price or{" "}
							<Button variant="link" onClick={() => void rates.refetch()}>
								Retry
							</Button>
						</p>
					) : (
						!!rates.data?.length && (
							<div
								className="charge-rates"
								onKeyDown={(e) => {
									if (browse && e.key === "Escape") {
										e.preventDefault();
										showRates(false);
										focusField(key + "browse");
									}
								}}
							>
								{usual && !browse && (
									<Button variant="outline" onClick={() => choose(usual)}>
										Use {rateText(usual)}
									</Button>
								)}
								{(!usual || rates.data.length > 1) && (
									<Button
										id={key + "browse"}
										variant="link"
										aria-expanded={browse}
										onClick={() => {
											showRates(!browse);
											if (!browse) focusField("rate-search");
										}}
									>
										<BookOpen data-icon="inline-start" aria-hidden />
										{browse
											? "Close rates"
											: usual
												? "All rates"
												: "Usual rates"}
									</Button>
								)}
								{browse && <RateList rates={rates.data} pick={choose} />}
								{(!line.rate || browse) && (
									<p className="client-hint">
										Changes here apply only to this quote.
									</p>
								)}
							</div>
						)
					)}
				</>
			)}
			{showUnits && units}
			{multiplier && !customer && result.rate !== null && (
				<Amount
					label={
						(line.quantity || "?") +
						" " +
						line.unit +
						" × " +
						rupees(result.rate)
					}
					value={result.calculated}
				/>
			)}
			<div className="charge-tools">
				<Button
					variant="link"
					aria-expanded={details}
					onClick={() => {
						expand(!details);
						if (!details)
							focusField(key + (showUnits ? "category" : "quantity"));
					}}
				>
					<ChevronDown data-icon="inline-start" aria-hidden />
					{details ? "Hide details" : "Charge details"}
				</Button>
				{!standalone && !details && (
					<Button variant="ghost" onClick={remove}>
						Remove charge
					</Button>
				)}
				{standalone && !details && (
					<small className="client-hint">
						{customer
							? "Description or category"
							: showUnits
								? "Category or fixed amount"
								: "Quantity, category or fixed amount"}
					</small>
				)}
			</div>
			{details && (
				<FieldGroup className="quote-options">
					{!showUnits && units}
					{input("category", "Category")}
					{!describe && input("description", "Description")}
					{!customer && (
						<>
							{input("override", "Fixed amount for this charge (₹)")}
							<p className="client-hint">
								Optional. Replaces the whole charge, even for several pieces.
							</p>
						</>
					)}
					<Button variant="ghost" onClick={remove}>
						<Trash2 data-icon="inline-start" aria-hidden />
						Remove charge
					</Button>
				</FieldGroup>
			)}
			{line.override && (
				<div>
					{!multiplier && result.calculated !== null && (
						<Amount label="Calculated" value={result.calculated} />
					)}
					<Amount label="Using fixed amount" value={result.override} />
				</div>
			)}
		</div>
	);
}
