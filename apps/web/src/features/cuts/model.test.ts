import { expect, test } from "vitest";
import {
	blockers,
	quotedSupplies,
	request,
	type Choices,
	type Material,
	type Review,
} from "./model";
import type { Snapshot } from "../orders/quote/pricing";

const cloth: Material = {
	id: "cotton",
	kind: "Cloth",
	tag: "Cotton",
	owner: "Meena",
	received: "2026-12-20",
	condition: "Intact",
	receivedVersion: 1,
	returned: null,
	outcome: null,
	assessment: {
		length: "1.9",
		width: "1.2",
		unit: "m",
		direction: "One way",
		border: "None",
		wash: "Washed",
		suitability: "Suitable",
		reason: "",
		detach: "Not asked",
		substitute: "Not asked",
	},
};
const review: Review = {
	booked: true,
	booking: "2026-12-22",
	quantity: 1,
	garment: true,
	protocolAvailable: true,
	archived: false,
	hold: null,
	agreed: "0",
	today: "2026-12-27",
	preparationDay: "2026-12-26",
	current: null,
	freshPreparation: true,
	bases: ["BODY"],
	measurementIssues: [],
	discrepancy: false,
	materials: [cloth],
	supplies: [],
	requiredSupplies: [],
};
const input: Choices = {
	material: cloth.id,
	basis: "BODY",
	use: "Agreed cloth",
	day: review.today,
	marks: "Checked grain and stitch lines",
	prior: null,
	reason: "",
	extra: { raw: "", unit: "in" },
};

test("T015 lists independently unresolved cut conditions together", () => {
	const state: Review = {
		...review,
		booked: false,
		quantity: 2,
		archived: true,
		hold: "Waiting for lining",
		agreed: null,
		bases: [],
		measurementIssues: ["Retake the hem."],
		supplies: [{ name: "Lining", state: "Still needed", provider: "Customer" }],
		materials: [
			{
				...cloth,
				kind: "Saree",
				returned: review.today,
				assessment: {
					...cloth.assessment!,
					suitability: "Too narrow",
					detach: "Refused",
					substitute: "Refused",
				},
			},
		],
	};
	expect(blockers(review, input)).toEqual([]);
	expect(
		blockers(state, { ...input, use: "Substitute", marks: "" }).join(" "),
	).toMatch(
		/Book .*archived.*Split.*hold.*price.*Retake.*Lining.*returned.*Too narrow.*detach.*substitute.*markings/i,
	);
});

test("T015 requires the agreed lining on its piece and lets an unrelated set piece exclude it explicitly", () => {
	const line = {
		category: "Lining",
		description: "Cotton lining",
		supplier: "Customer",
		unit: "piece",
		quantity: "1",
		rate: "",
		override: "",
	} as const;
	const price: Snapshot = {
		id: "quote",
		version: 1,
		at: review.today,
		state: "confirmed",
		setNo: null,
		added: false,
		total: "80000",
		allocations: [],
		quote: {
			lines: [{ ...line, category: "Fabric" }, line],
			shares: [],
			discount: "",
			final: "",
			reason: "",
			extraFor: null,
			replaces: null,
		},
	};
	const excluded = [
		{ name: "Lining", provider: "", state: "Not needed" },
	] as Review["supplies"];
	for (const setNo of [null, 1]) {
		const requiredSupplies = quotedSupplies([{ ...price, setNo }], "piece");
		const r = { ...review, requiredSupplies };
		expect(blockers(r, input).join(" ")).toContain("Lining");
		expect(
			blockers({ ...r, supplies: excluded }, input)
				.join(" ")
				.includes("Lining"),
		).toBe(setNo === null);
		expect(
			blockers(
				{
					...r,
					supplies: [{ name: "Lining", provider: "Tailor", state: "Received" }],
				},
				input,
			).join(" "),
		).toContain("Lining");
		expect(
			blockers(
				{
					...r,
					supplies: [
						{ name: "Lining", provider: "Customer", state: "Received" },
					],
				},
				input,
			).join(" "),
		).not.toContain("Lining");
	}
});

test("T015 requires the current cut, fresh evidence and a positive exact extra length for a re-cut", () => {
	const r = {
		...review,
		current: { id: "current", day: review.today },
		freshPreparation: false,
	};
	expect(blockers(r, { ...input, prior: "earlier" }).join(" ")).toMatch(
		/current cut.*fresh preparation.*why.*extra cloth/,
	);
	expect(
		blockers(
			{ ...r, freshPreparation: true },
			{
				...input,
				prior: "current",
				reason: "Replace leg",
				extra: { raw: "½″", unit: "in" },
			},
		),
	).toEqual([]);
	expect(
		blockers(
			{ ...r, freshPreparation: true },
			{
				...input,
				prior: "current",
				reason: "Replace leg",
				extra: { raw: "2", unit: "in" },
				day: "2026-12-25",
			},
		),
	).toContain(
		"Use an actual cut date within the dates of the booking, reviewed evidence and today.",
	);
});

test("T015 accepts an actual manual confirmation envelope without generated references", () => {
	const link = {
		order: crypto.randomUUID(),
		item: crypto.randomUUID(),
		wearer: crypto.randomUUID(),
	};
	const q = {
		...input,
		...link,
		op: "save",
		command: crypto.randomUUID(),
		token: "0".repeat(64),
		materialToken: "0".repeat(64),
		material: crypto.randomUUID(),
		markings: true,
		independentDraft: true,
		actual: true,
		suppliesReady: true,
	};
	expect(request.safeParse(q).success).toBe(true);
	expect(request.safeParse({ ...q, actual: false }).success).toBe(false);
	expect(request.safeParse({ ...q, markings: false }).success).toBe(false);
	expect(request.safeParse({ ...q, independentDraft: false }).success).toBe(
		false,
	);
	expect(
		request.safeParse({ ...q, workspace: crypto.randomUUID() }).success,
	).toBe(false);
	expect(
		request.safeParse({ ...q, transferProofId: crypto.randomUUID() }).success,
	).toBe(false);
});
