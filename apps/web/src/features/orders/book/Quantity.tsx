import { Minus, Plus, Layers } from "lucide-react";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Field, FieldError, FieldLabel } from "@/ui/field";
import type { Piece } from "../model";

type Props = {
	items: Piece[];
	values: Piece;
	quantity: string;
	fixed: boolean;
	patch: (fields: { quantity: string } | { setNo: number | null }) => void;
	errors: Record<string, string>;
};
export function Quantity({ values, quantity, fixed, patch, errors }: Props) {
	function set(value: string) {
		patch({ quantity: value });
	}
	if (fixed)
		return (
			<div className="fixed-quantity">
				<span>Quantity</span>
				<strong>{quantity}</strong>
			</div>
		);
	return (
		<Field data-invalid={!!errors.quantity}>
			<FieldLabel htmlFor="job-quantity">Quantity</FieldLabel>
			<div className="count-step">
				<Button
					type="button"
					variant="outline"
					aria-label="Decrease quantity"
					title="Decrease quantity"
					disabled={values.quantity <= 1}
					onClick={() => set(String(values.quantity - 1))}
				>
					<Minus aria-hidden />
				</Button>
				<Input
					id="job-quantity"
					inputMode="numeric"
					value={quantity}
					aria-invalid={!!errors.quantity}
					aria-describedby={errors.quantity ? "error-quantity" : undefined}
					onChange={(e) => set(e.target.value)}
				/>
				<Button
					type="button"
					variant="outline"
					aria-label="Increase quantity"
					title="Increase quantity"
					disabled={values.quantity >= 2147483647}
					onClick={() => set(String(values.quantity + 1))}
				>
					<Plus aria-hidden />
				</Button>
			</div>
			{errors.quantity && (
				<FieldError id="error-quantity"> {errors.quantity}</FieldError>
			)}
		</Field>
	);
}
export function GarmentSet({
	items,
	values,
	patch,
	errors,
	addMember,
}: Pick<Props, "items" | "values" | "patch" | "errors"> & {
	addMember: () => void;
}) {
	const [shown, show] = useState(false);
	const sets = [
		...new Set(items.flatMap((i) => (i.setNo ? [i.setNo] : []))),
	].sort((a, b) => a - b);
	const next = (sets.at(-1) ?? 0) + 1;
	const members = items.filter((i) => i.setNo === values.setNo);
	if (!shown && !sets.length && !errors.setNo)
		return values.quantity === 1 ? (
			<Button
				type="button"
				className="set-trigger"
				variant="ghost"
				onClick={() => {
					show(true);
					requestAnimationFrame(() =>
						document.getElementById("job-setNo")?.focus(),
					);
				}}
			>
				<Layers data-icon="inline-start" aria-hidden />
				Group into a set
			</Button>
		) : null;
	return (
		<div className="set-choice">
			<Field data-invalid={!!errors.setNo}>
				<FieldLabel htmlFor="job-setNo">
					<Layers aria-hidden />
					Garment set
				</FieldLabel>
				<select
					id="job-setNo"
					value={values.setNo ?? ""}
					aria-invalid={!!errors.setNo}
					aria-describedby={errors.setNo ? "error-setNo" : "set-help"}
					onChange={(e) => {
						patch({ setNo: Number(e.target.value) || null });
					}}
				>
					<option value="">No set</option>
					{sets.map((n) => (
						<option key={n} value={n}>
							Set {n}
						</option>
					))}
					<option value={next}>Start Set {next}</option>
				</select>
				{errors.setNo && (
					<FieldError id="error-setNo">{errors.setNo}</FieldError>
				)}
			</Field>
			<p id="set-help" className="client-hint">
				{values.setNo
					? members.length === 1
						? "Choose this set on another item or add a piece below."
						: members.length + " pieces in this set. Each keeps its own dates."
					: "Group separate pieces of an outfit, like a kurti and pant."}
			</p>
			{values.setNo && values.quantity === 1 && (
				<Button variant="outline" type="button" onClick={addMember}>
					<Plus aria-hidden data-icon="inline-start" />
					Add to Set {values.setNo}
				</Button>
			)}
		</div>
	);
}
