import { z } from "zod";
import { parse, units, type Unit } from "../measurements/model";
import type { SavedInput } from "../preparation/model";
import {
	clothDimension,
	type Article,
	type Supply,
} from "../orders/property/model";
import { material, type Snapshot } from "../orders/quote/pricing";

const day = z.iso.date().refine((d) => !d.startsWith("0000"));
const note = z
	.string()
	.trim()
	.max(500)
	.refine((s) => !s.includes("\0"));
const link = { order: z.uuid(), item: z.uuid(), wearer: z.uuid() };
const basis = z.enum(["BODY", "SAMPLE"]);
const use = z.enum(["Agreed cloth", "Substitute"]);

export const request = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("open"), ...link }),
	z.strictObject({
		op: z.literal("check"),
		...link,
		command: z.uuid(),
		flag: z.boolean(),
	}),
	z.strictObject({
		op: z.literal("resolve"),
		...link,
		attempt: z.uuid(),
		noCut: z.literal(true),
	}),
	z.strictObject({
		op: z.literal("save"),
		...link,
		command: z.uuid(),
		token: z.string().length(64),
		materialToken: z.string().length(64).optional(),
		material: z.uuid(),
		basis,
		use,
		day,
		marks: note.min(1),
		markings: z.literal(true),
		independentDraft: z.literal(true).optional(),
		suppliesReady: z.literal(true),
		actual: z.literal(true),
		prior: z.uuid().nullable(),
		reason: note,
		extra: z.strictObject({ raw: note.max(40), unit: z.enum(units) }),
	}),
]);

export type Request = z.infer<typeof request>;
export type Write = Extract<Request, { op: "save" }>;
export type Material = Omit<Article, "photos" | "lastCut">;
export type Choices = {
	material: string;
	basis: "" | Write["basis"];
	use: "" | Write["use"];
	day: string;
	marks: string;
	prior: string | null;
	reason: string;
	extra: Write["extra"];
};
export type Review = {
	booked: boolean;
	progress?: string | null;
	booking: string;
	quantity: number;
	garment: boolean;
	protocolAvailable: boolean;
	archived: boolean;
	hold: string | null;
	agreed: string | null;
	today: string;
	preparationDay: string;
	current: { id: string; day: string } | null;
	freshPreparation: boolean;
	bases: Write["basis"][];
	measurementIssues: string[];
	discrepancy: boolean;
	materials: Material[];
	supplies: Supply[];
	requiredSupplies: RequiredSupply[];
};
type RequiredSupply = {
	name: string;
	provider: "Customer" | "Tailor";
	mayExclude: boolean;
};
export type Price = {
	id: string;
	version: number;
	allocations: { id: string; amount: string | null }[];
};
export type Cut = {
	id: string;
	version: number;
	saved: string;
	day: string;
	prior: string | null;
	reason: string | null;
	snapshot: {
		method: "Hand-drafted";
		basis: Write["basis"];
		name: string;
		work: string;
		design: string;
		fit: string;
		instructions: string;
		prepared: SavedInput;
		material: Material;
		ownerName: string;
		use: Write["use"];
		supplies: Supply[];
		suppliesReady: true;
		independentDraft?: true;
		requiredSupplies?: RequiredSupply[];
		agreed: string;
		prices: Price[];
		marks: string;
		extra: (Write["extra"] & { exact: number }) | null;
	};
};
export type Book = {
	status: "open";
	review: Review;
	token: string;
	materialTokens: Record<string, string>;
	reviews: { attempt: string; resolved: boolean }[];
	unit: Unit;
	name: string;
	work: string;
	position: number;
	design: string;
	fit: string;
	prepared: SavedInput | null;
	history: Cut[];
};
export type Result =
	| Book
	| { status: "saved"; cut: Cut }
	| { status: "blocked"; reasons: string[] }
	| {
			status:
				| "denied"
				| "invalid"
				| "missing"
				| "conflict"
				| "unavailable"
				| "resolved"
				| "discrepancy";
	  };

export function clothLength(material: Material) {
	const a = material.assessment;
	return a ? (clothDimension(a.length, a.unit) ?? 0) : 0;
}

export function clothIssues(material: Material) {
	const issues: { text: string; step: "cloth" | "property" }[] = [];
	const a = material.assessment;
	if (material.returned)
		issues.push({
			text: "Choose cloth still in hand. " + material.tag + " was returned.",
			step: "cloth",
		});
	if (
		a?.suitability !== "Suitable" ||
		!clothLength(material) ||
		!clothDimension(a.width, a.unit)
	)
		issues.push({
			text:
				"Measure and confirm suitable cloth in Customer property. " +
				material.tag +
				" · " +
				(a?.suitability ?? "Unchecked") +
				(a?.reason ? " · " + a.reason : "") +
				".",
			step: "property",
		});
	if (material.kind === "Saree" && a?.detach !== "Granted")
		issues.push({
			text: "Record the owner’s permission to detach this saree piece.",
			step: "property",
		});
	return issues;
}

export function quotedSupplies(prices: Snapshot[], item: string) {
	const groups = new Map<string, RequiredSupply>();
	for (const price of prices) {
		const shared =
			price.setNo !== null ||
			price.allocations.some((allocation) => allocation.item !== item);
		const fabricCount = price.quote.lines.filter(
			(line) => line.category === "Fabric",
		).length;
		for (const line of price.quote.lines) {
			if (!line.supplier || !material(line.category)) continue;
			// The assessed cloth covers a single direct main-fabric line.
			if (
				line.category === "Fabric" &&
				!shared &&
				fabricCount === 1 &&
				!price.quote.extraFor
			)
				continue;
			const key = line.category + "/" + line.supplier;
			groups.set(key, {
				name: line.category,
				provider: line.supplier,
				mayExclude: shared && (groups.get(key)?.mayExclude ?? true),
			});
		}
	}
	const supplies = [...groups.values()];
	return supplies.map((supply) =>
		supplies.some(
			(other) =>
				other.name === supply.name && other.provider !== supply.provider,
		)
			? { ...supply, name: supply.name + " · " + supply.provider }
			: supply,
	);
}

export function supplyIssues(supplies: Supply[], requirements: RequiredSupply[]) {
	const issues: string[] = [];
	for (const required of requirements) {
		const supply = supplies.find(
			(s) => s.name.toLowerCase() === required.name.toLowerCase(),
		);
		if (required.mayExclude && supply?.state === "Not needed") continue;
		if (supply?.provider === required.provider && supply.state !== "Not needed")
			continue;
		issues.push(
			required.mayExclude
				? "Set or shared quote: record " + required.name + " from " + required.provider +
					" for this piece, or mark it Not needed here."
				: "Record required " + required.name + " from " + required.provider + " for this piece.",
		);
	}
	for (const supply of supplies)
		if (supply.state === "Still needed")
			issues.push("Record receipt of required " + supply.name + " from " + supply.provider + ".");
	return issues;
}

export type CutStep =
	| "booking"
	| "split"
	| "hold"
	| "price"
	| "preparation"
	| "property"
	| "basis"
	| "cloth"
	| "material-use"
	| "date"
	| "reason"
	| "extra"
	| "markings";

export function cutConditions(r: Review, c: Choices) {
	const issues: { text: string; step: CutStep | undefined }[] = [];
	const add = (text: string, step?: CutStep) => issues.push({ text, step });

	if (r.progress === "Delivered" || r.progress === "Cancelled")
		add("This piece is closed. Its cut history is available.");
	if (r.progress === "Ready")
		add("Return this piece to stitching or trial before recording a re-cut.");
	if (!r.booked) add("Book this garment before recording a cut.", "booking");
	if (!r.garment) add("This service does not require a production cut.");
	else if (!r.protocolAvailable)
		add(
			"Cut recording is unavailable for this garment. A verified measurement protocol is required.",
		);
	if (r.archived) add("This order is archived.");
	if (r.quantity !== 1)
		add(
			"Split the quantity into individual pieces before recording a cut.",
			"split",
		);
	if (r.hold) add("Resume the piece before cutting. Hold · " + r.hold, "hold");
	if (r.discrepancy)
		add(
			"An earlier cut entry needs reconciliation. Review the original evidence before recording further work.",
		);
	if ((r.current?.id ?? null) !== c.prior)
		add("Review the current cut before recording a re-cut.");
	if (r.current && !r.freshPreparation)
		add("Review and save a fresh preparation for the re-cut.", "preparation");
	if (r.agreed === null) add("Confirm the price for this piece.", "price");
	if (!r.bases.length && r.garment && r.protocolAvailable) {
		for (const message of r.measurementIssues) add(message, "preparation");
	} else if (r.bases.length && (!c.basis || !r.bases.includes(c.basis)))
		add(
			"Choose a current confirmed measurement or checked sample basis.",
			"basis",
		);
	for (const issue of supplyIssues(r.supplies, r.requiredSupplies))
		add(issue, "property");
	const material = r.materials.find((m) => m.id === c.material);
	if (!material) {
		const issues = r.materials.map(clothIssues);
		if (issues.length && issues.every((group) => group.length)) {
			for (const text of new Set(issues.flat().map((issue) => issue.text)))
				add(text, "property");
		} else
			add(
				"Choose the assessed cloth for this piece in Customer property.",
				r.materials.length ? "cloth" : "property",
			);
	} else {
		for (const { text, step } of clothIssues(material)) add(text, step);
		if (!c.use)
			add(
				"Confirm whether the chosen cloth is the agreed material or a substitute.",
				"material-use",
			);
		if (c.use === "Substitute" && material.assessment?.substitute !== "Granted")
			add("Record permission to substitute this cloth.", "property");
	}
	if (
		!day.safeParse(c.day).success ||
		c.day > r.today ||
		c.day < r.booking ||
		c.day < r.preparationDay ||
		c.day < (material?.received ?? "") ||
		c.day < (r.current?.day ?? "")
	)
		add(
			"Use an actual cut date within the dates of the booking, reviewed evidence and today.",
			"date",
		);
	if (r.current) {
		if (!c.reason.trim()) add("Record why this piece was re-cut.", "reason");
		const extra = parse(c.extra.raw, c.extra.unit);
		if (!extra || (material && extra > clothLength(material)))
			add(
				"Record a positive extra cloth length within the usable length of the chosen cloth.",
				"extra",
			);
	}
	if (!c.marks.trim())
		add(
			"Verify your own markings on this cloth and note what you checked.",
			"markings",
		);
	return issues;
}

export function blockers(r: Review, c: Choices) {
	return cutConditions(r, c).map((issue) => issue.text);
}
