import { Checkbox } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import { Label } from "./label";
export function CheckField({
	checked,
	change,
	children,
}: {
	checked: boolean;
	change: (v: boolean) => void;
	children: React.ReactNode;
}) {
	return (
		<Label className="min-h-target cursor-pointer leading-normal">
			<Checkbox.Root
				checked={checked}
				onCheckedChange={change}
				className="grid size-6 shrink-0 place-items-center rounded border border-input data-checked:bg-primary data-checked:text-primary-foreground"
			>
				<Checkbox.Indicator>
					<Check className="size-5" aria-hidden />
				</Checkbox.Indicator>
			</Checkbox.Root>
			{children}
		</Label>
	);
}
