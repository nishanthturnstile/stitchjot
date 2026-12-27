import { z } from "zod";
import { checks } from "../measurements/checks";
import { fields, protocol } from "../measurements/dictionary";
import {
	display,
	markedLevel,
	observationKey,
	parse,
	scale,
	units,
	type Fact,
	type Sitting,
	type Unit,
} from "../measurements/model";
import type { Proposal, Revision } from "../samples/model";
import { choiceInput, type Preference } from "../orders/fitting/model";
import { resolveFitting, type Adjustment } from "./fitting";
import {
	ageMonths,
	checklist,
	designFields,
	markFor,
	type Change,
} from "./requirements";

const text = z
	.string()
	.max(300)
	.refine((s) => !s.includes("\0"));
const ref = z.string().max(1300);
const made = z.enum(units);
const change = z.enum(["body", "support", "style", "hem", "tie", "sleeve"]);
export const inputSchema = z.strictObject({
	style: text,
	sleeve: z.enum(["Set-in", "Sleeveless", "Elbow length", "Full length"]),
	closure: z.enum([
		"Unknown",
		"Front hooks",
		"Back hooks",
		"Full opening",
		"Partial opening",
		"Pullover",
		"Waistband",
	]),
	waistShaped: z.boolean(),
	slit: z.boolean(),
	band: z.boolean(),
	collar: z.boolean(),
	restrictive: z.boolean(),
	recentIssue: z.boolean(),
	fittedBlouse: z.boolean(),
	belt: z.boolean(),
	asymmetry: z.boolean(),
	confirmed: z.boolean(),
	openingView: z.enum(["", "front", "back"]).optional(),
	changeNote: text,
	changed: z.array(change).max(6),
	support: text,
	marks: z.strictObject({ hem: text, sleeve: text, tie: text }),
	levels: z.record(z.string().max(120), text),
	design: z.record(
		z.string().max(120),
		z.strictObject({ raw: z.string().max(40), unit: made }),
	),
	selected: z.record(z.string().max(120), ref),
	reconfirmed: z.array(ref).max(120),
	estimateOnly: z.array(ref).max(120),
	fitting: z.array(choiceInput).max(9).refine((choices) =>
		new Set(choices.map((choice) => choice.fitting)).size === choices.length).optional(),
});
export type Input = z.infer<typeof inputSchema>;
export function startInput(style: string): Input {
	return {
		style,
		sleeve: "Set-in",
		closure: "Unknown",
		waistShaped: false,
		slit: false,
		band: false,
		collar: false,
		restrictive: false,
		recentIssue: false,
		fittedBlouse: style.endsWith("blouse"),
		belt: false,
		asymmetry: false,
		confirmed: false,
		changeNote: "",
		changed: [],
		support: "",
		marks: { hem: "", sleeve: "", tie: "" },
		levels: {},
		design: {},
		selected: {},
		reconfirmed: [],
		estimateOnly: [],
	};
}

const link = { item: z.uuid(), wearer: z.uuid() };
export const request = z.discriminatedUnion("op", [
	z.strictObject({ op: z.literal("open"), ...link }),
	z.strictObject({
		op: z.literal("check"),
		...link,
		command: z.uuid(),
		abandon: z.boolean(),
	}),
	z.strictObject({
		op: z.literal("save"),
		...link,
		command: z.uuid(),
		version: z.int().min(0),
		token: z.string().length(64),
		input: inputSchema,
	}),
]);
export type Request = z.infer<typeof request>;
export type Write = Extract<Request, { op: "save" }>;
export type HistorySitting = Sitting & { protocol: string };
export type Intake = {
	tag: string;
	received: string;
	returned: string | null;
	id: string;
	revision: Revision | null;
	observed: Record<string, string>;
};
export type BodySource = {
	kind: "BODY";
	ref: string;
	sitting: string;
	version: number;
	day: string;
	style: string;
	protocol: string;
	started: string;
	fact: Fact;
};
export type SampleSource = {
	kind: "SAMPLE";
	ref: string;
	article: string;
	tag: string;
	version: number;
	day: string;
	label: string;
	level: string;
	captured: string;
	intakeDate: string;
	proposal: Proposal;
	facts: Fact[];
};
export type Source = BodySource | SampleSource;
type ChangeTime = { at: string; day: string };
const levelChange = (key: string) => `level:${key}` as const;
export type ChangeTimes = Partial<
	Record<Change | ReturnType<typeof levelChange>, ChangeTime>
>;
function latestChange(...times: (ChangeTime | undefined | "")[]) {
	return times
		.filter((time): time is ChangeTime => !!time)
		.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
}
export type Records = {
	item: string;
	wearer: string;
	name: string;
	job: string;
	custom: string;
	designNote: string;
	fitNote: string;
	today: string;
	now: string;
	unit: Unit;
	zone: string;
	archived: boolean;
	basis: number;
	sittings: HistorySitting[];
	intakes: Intake[];
	preferences?: Preference[];
};
type RiseTargets = {
	version: 1;
	vertical: { value: number; refs: string[] };
	through: { value: number; ref: string };
};

export type SavedInput = {
	input: Input;
	cutoffs: ChangeTimes;
	selected: Record<string, Source>;
	state: "Incomplete" | "Enough to estimate" | "Measurements complete";
	shopDay: string;
	checks: string[];
	design: Record<string, number>;
	rise?: RiseTargets;
	adjustments?: Adjustment[];
};
export type RevisionRow = {
	item: string;
	wearer: string;
	version: number;
	basis: number;
	saved: string;
	data: SavedInput;
};
export type Book = Records & {
	status: "open";
	token: string;
	version: number;
	history: RevisionRow[];
};
export type Result =
	| Book
	| { status: "saved"; row: RevisionRow }
	| {
			status:
				| "invalid"
				| "denied"
				| "stale"
				| "mismatch"
				| "missing"
				| "unavailable"
				| "abandoned";
	  };

export function freshUntil(day: string, months: number) {
	const [year, month, date] = day.split("-").map(Number) as [
		number,
		number,
		number,
	];
	const end = new Date(Date.UTC(year, month - 1 + months, 1));
	const lastDay = new Date(
		Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
	).getUTCDate();
	end.setUTCDate(Math.min(date, lastDay));
	return end.toISOString().slice(0, 10);
}

export function match(a: Fact, b: Fact) {
	return (
		a.key === b.key &&
		a.method === b.method &&
		a.basis === b.basis &&
		markedLevel(a.level) === markedLevel(b.level) &&
		markedLevel(a.support) === markedLevel(b.support)
	);
}
export function compare(a: HistorySitting, b: HistorySitting) {
	const paired = new Set<Fact>();
	const rows = a.observations.map((left) => {
		const right = b.observations.find((f) => match(left, f));
		if (right) paired.add(right);
		const delta =
			a.protocol === b.protocol &&
			right &&
			left.result !== null &&
			right.result !== null
				? right.result - left.result
				: null;
		return { left, right, delta };
	});
	return [
		...rows,
		...b.observations
			.filter((f) => !paired.has(f))
			.map((right) => ({
				left: undefined,
				right,
				delta: null,
			})),
	];
}
const designChanges: Partial<Record<Change, string[]>> = {
	hem: [
		"blouse_length_front",
		"blouse_length_back",
		"kameez_length",
		"kameez_length_back",
		"blouse_band_depth_front",
		"blouse_band_depth_back",
	],
	tie: ["waistband_depth", "belt_depth"],
	sleeve: ["sleeve_length"],
};
export function cutoffsFor(
	input: Input,
	previous: RevisionRow | undefined,
	r: Pick<Records, "now" | "today" | "basis">,
) {
	const cutoffs: ChangeTimes = { ...previous?.data.cutoffs };
	const old = previous?.data.input;
	const event = { at: r.now, day: r.today };
	// Booked design notes are free text. A changed item basis requires fresh
	// measurements at the dependent marks, even when their label was reused.
	if (previous && previous.basis !== r.basis) {
		for (const mark of ["hem", "tie", "sleeve"] as const) cutoffs[mark] = event;
	}
	for (const key of input.changed) cutoffs[key] = event;
	if (old) {
		if (
			old.style !== input.style ||
			old.band !== input.band ||
			old.asymmetry !== input.asymmetry
		)
			cutoffs.style = event;
		if (markedLevel(old.support) !== markedLevel(input.support))
			cutoffs.support = event;
		for (const field of fields(input.style)) {
			if (!field.level || markFor(field.id)) continue;
			const key = levelChange(field.key);
			const before = markedLevel(old.levels[field.key] ?? "");
			const after = markedLevel(input.levels[field.key] ?? "");
			if (before && before !== after) cutoffs[key] = event;
		}
		for (const mark of ["hem", "tie", "sleeve"] as const) {
			const value = (i: Input, key: string) => {
				const d = i.design[key];
				return d ? parse(d.raw, d.unit, true) : null;
			};
			if (
				(markedLevel(old.marks[mark]) &&
					markedLevel(old.marks[mark]) !== markedLevel(input.marks[mark])) ||
				designChanges[mark]?.some(
					(key) =>
						value(old, key) !== null && value(old, key) !== value(input, key),
				) ||
				(mark === "sleeve" && old.sleeve !== input.sleeve)
			)
				cutoffs[mark] = event;
		}
	}
	return cutoffs;
}

export function guidedMarks(input: Input, observations: Fact[]) {
	const marks = { ...input.marks };
	const levels = { ...input.levels };
	const pending = new Map<
		Change | ReturnType<typeof levelChange>,
		Map<string, string>
	>();
	for (const fact of observations) {
		const level = markedLevel(fact.level);
		if (!level) continue;
		const key = markFor(fact.id) ?? levelChange(fact.key);
		const choices = pending.get(key) ?? new Map<string, string>();
		choices.set(level, fact.level);
		pending.set(key, choices);
	}
	let updated = false;
	for (const field of fields(input.style).filter((field) => field.level)) {
		const mark = markFor(field.id);
		const choices = pending.get(mark ?? levelChange(field.key));
		if (choices?.size !== 1) continue;
		const value = choices.values().next().value!;
		if (
			mark ? !markedLevel(marks[mark]) : !markedLevel(levels[field.key] ?? "")
		) {
			if (mark) marks[mark] = value;
			else levels[field.key] = value;
			updated = true;
		}
	}
	return updated ? { ...input, marks, levels } : input;
}

export function newest(rows: HistorySitting[]) {
	const byId = new Map<string, HistorySitting>();
	const first = new Map<string, string>();
	for (const row of rows) {
		if ((byId.get(row.id)?.version ?? 0) < row.version) byId.set(row.id, row);
		if (!first.has(row.id) || row.saved < first.get(row.id)!)
			first.set(row.id, row.saved);
	}
	return [...byId.values()].sort(
		(a, b) =>
			b.day.localeCompare(a.day) ||
			first.get(b.id)!.localeCompare(first.get(a.id)!) ||
			b.id.localeCompare(a.id),
	);
}

function chosenBody(
	candidate: BodySource,
	ref: string | undefined,
	revisions: readonly HistorySitting[],
) {
	if (ref === candidate.ref) return candidate;
	if (!ref) return;
	const key = observationKey(candidate.fact);
	const current = JSON.stringify(candidate.fact);
	// Append-only sitting revisions carry the unchanged entries forward.
	// Keep the original reference only while that exact entry is continuous.
	for (const row of revisions) {
		const fact = row.observations.find((f) => observationKey(f) === key);
		if (JSON.stringify(fact) !== current) break;
		if (JSON.stringify([row.id, row.version, key]) === ref)
			return { ...candidate, ref, version: row.version };
		if (row.target === key) break;
	}
}

const sampleSlots: Record<string, string> = {
	sample_bust_finished: "bust_full",
	sample_hem_finished: "blouse_hem_round",
	sample_hip_finished: "hip_full",
	sample_waist_finished: "waist_natural",
};
function sampleSlot(id: string, style: string) {
	if (style.includes("pant") || style.includes("salwar"))
		if (id === "sample_waist_finished") return "bottom_tie_round";
	if (id === "sample_hem_finished" && !style.endsWith("blouse"))
		return "hem_sweep";
	return sampleSlots[id] ?? id;
}
export function openingView(i: Input) {
	if (i.closure === "Front hooks") return "front";
	if (i.closure === "Back hooks") return "back";
	if (i.closure === "Partial opening" || i.closure === "Full opening")
		return i.openingView;
}

export function sampleCandidates(r: Records, i: Input, cutoffs: ChangeTimes) {
	const candidates: { slot: string; source: SampleSource }[] = [];
	for (const intake of r.intakes) {
		const sample = intake.revision;
		if (
			intake.returned ||
			!sample ||
			sample.basisVersion !== r.basis ||
			sample.wearer !== r.wearer ||
			sample.item !== r.item ||
			sample.protocol !== protocol ||
			sample.assessment.fits !== "Yes"
		)
			continue;
		for (const proposal of sample.proposals) {
			const path: string = proposal.key.startsWith("[")
				? JSON.parse(proposal.key)[0]
				: proposal.key;
			const id = path.split("/")[0]!;
			const slot = sampleSlot(id, i.style);
			const facts = sample.observations.filter((f) =>
				proposal.refs.includes(observationKey(f)),
			);
			const fact = facts[0];
			if (
				!fact ||
				facts.length !== proposal.refs.length ||
				facts.some((f) => f.side !== fact.side) ||
				(id === "opening_length" &&
					(!openingView(i) || facts.some((f) => f.view !== openingView(i))))
			)
				continue;
			const mark =
				markFor(slot) ??
				(/^sleeve_(length|opening)$/.test(slot)
					? "sleeve"
					: /^(hem_sweep|blouse_length_|kameez_length)/.test(slot)
						? "hem"
						: undefined);
			if (
				mark &&
				(!i.marks[mark].trim() ||
					markedLevel(i.marks[mark]) !== markedLevel(fact.level))
			)
				continue;
			const cutoff = latestChange(
				cutoffs.body,
				cutoffs.support,
				cutoffs.style,
				mark && cutoffs[mark],
			);
			const captured = Math.min(
				...facts.map((f) =>
					Date.parse(intake.observed[observationKey(f)] ?? ""),
				),
			);
			if (cutoff && !(captured > Date.parse(cutoff.at))) continue;
			const capture = Number.isFinite(captured) ? new Date(captured) : null;
			const qualifiedSlot =
				fact.side === "both" ? slot : slot + "/" + fact.side;

			candidates.push({
				slot: qualifiedSlot,
				source: {
					kind: "SAMPLE",
					ref: JSON.stringify([sample.article, sample.version, proposal.key]),
					article: sample.article,
					tag: intake.tag,
					version: sample.version,
					day: capture
						? new Intl.DateTimeFormat("sv-SE", { timeZone: r.zone }).format(
								capture,
							)
						: sample.day,
					label:
						facts.length > 1
							? id.replace(/^sample_/, "").replaceAll("_", " ") +
								(fact.side === "both" ? "" : " · " + fact.side)
							: fact.label,
					level: fact.level,
					captured: capture?.toISOString() ?? sample.saved,
					intakeDate: intake.received,
					proposal,
					facts,
				},
			});
		}
	}
	return candidates;
}

export function resolvePreparation(r: Records, i: Input, cutoffs: ChangeTimes) {
	const rule = checklist(i);
	const bodyFields = fields(i.style);
	const ordered = newest(
		r.sittings.filter((s) => s.wearer === r.wearer && s.protocol === protocol),
	);
	const beginnings = new Map(
		r.sittings.filter((s) => s.version === 1).map((s) => [s.id, s.saved]),
	);
	const revisions = new Map<string, HistorySitting[]>();
	for (const sitting of r.sittings) {
		const rows = revisions.get(sitting.id) ?? [];
		rows.push(sitting);
		revisions.set(sitting.id, rows);
	}
	for (const rows of revisions.values())
		rows.sort((a, b) => b.version - a.version);
	const samples = sampleCandidates(r, i, cutoffs);
	const selected: Record<string, Source> = Object.create(null);
	const design: Record<string, number> = Object.create(null);
	const accepted = new Set<string>();
	const estimate = new Set<string>();
	const warnings: string[] = [];
	const taken: Fact[] = [];
	const bodyRows = rule.fullBody.flatMap((id) => {
		if (!rule.known) return [];
		const paths = bodyFields.filter((f) => f.id === id);
		if (!paths.length) {
			warnings.push(
				"The BODY guide does not cover " +
					id.replaceAll("_", " ") +
					" for this construction.",
			);
			return [];
		}
		return paths.map((field) => {
			const mark = markFor(id);
			const desired = (mark ? i.marks[mark] : i.levels[field.key]) ?? "";
			const requiresConstruction = !!mark || field.id === "head_pass_round";
			const compatibleSittings = requiresConstruction
				? ordered.filter((s) => s.style === i.style)
				: ordered;
			const relevant = compatibleSittings.flatMap((s) =>
				s.observations
					.filter(
						(f) =>
							f.key === field.key &&
							f.method === field.method &&
							f.basis === undefined,
					)
					.map((fact) => ({
						kind: "BODY" as const,
						ref: JSON.stringify([s.id, s.version, observationKey(fact)]),
						sitting: s.id,
						version: s.version,
						day: s.day,
						style: s.style,
						protocol: s.protocol,
						started: beginnings.get(s.id) ?? s.saved,
						fact,
					})),
			);
			const levels = [
				...new Set(relevant.map((x) => x.fact.level).filter(Boolean)),
			];
			const explicit = field.level && !desired.trim();
			const candidate = explicit
				? undefined
				: relevant.find(
						(x) =>
							(!field.level ||
								markedLevel(x.fact.level) === markedLevel(desired)) &&
							(!i.support.trim() ||
								markedLevel(x.fact.support) === markedLevel(i.support)),
					);
			const options = samples.filter(
				(s) => s.slot === id && field.side === "both",
			);
			let reason = explicit
				? "Name the current mark before choosing a reading."
				: relevant.length
					? "No compatible observation at this mark and support."
					: "No compatible reading.";
			let eligible = false;
			let aged = false;
			let recheck: BodySource | undefined;
			const stable =
				ageMonths(
					id,
					(i.style.endsWith("blouse") && i.fittedBlouse) || i.recentIssue,
				) === 24;
			const previouslyOmitted =
				!!candidate && compatibleSittings[0]?.id !== candidate.sitting;
			if (candidate) {
				const cutoff = latestChange(
					cutoffs.body,
					cutoffs.support,
					cutoffs.style,
					mark ? cutoffs[mark] : cutoffs[levelChange(field.key)],
				);
				const previous = relevant.find(
					(x) =>
						x.sitting !== candidate.sitting && match(x.fact, candidate.fact),
				);
				const delta =
					candidate.fact.result !== null &&
					previous &&
					previous.fact.result !== null
						? Math.abs(candidate.fact.result - previous.fact.result)
						: 0;
				aged =
					r.today >=
					freshUntil(
						candidate.day,
						ageMonths(
							id,
							(i.style.endsWith("blouse") && i.fittedBlouse) || i.recentIssue,
						),
					);
				if (
					candidate.fact.status !== "Measured" ||
					candidate.fact.result === null
				)
					reason = candidate.fact.state + " · Retake this reading.";
				else if (
					cutoff &&
					(Date.parse(candidate.started) <= Date.parse(cutoff.at) ||
						candidate.day < cutoff.day)
				)
					reason = "Retake after the recorded change.";
				else if (
					delta >= 25.4 * scale ||
					(field.limit < 8 && delta > 2 * field.limit * scale)
				) {
					recheck = previous;
					reason =
						"Recheck this path in a new sitting. The recent change exceeds the remeasurement threshold.";
				} else if (aged)
					reason =
						"Past the remeasurement date. Available for a labelled estimate only.";
				else {
					eligible = true;
					reason = stable
						? "Reconfirm this stable reading for this piece."
						: "Available to select.";
				}
				const chosen = chosenBody(
					candidate,
					i.selected[field.key],
					revisions.get(candidate.sitting) ?? [],
				);
				if (
					chosen &&
					eligible &&
					(!stable || i.reconfirmed.includes(chosen.ref))
				) {
					selected[field.key] = chosen;
					accepted.add(field.key);
					estimate.add(field.key);
					taken.push(candidate.fact);
				} else if (
					chosen &&
					aged &&
					reason.startsWith("Past ") &&
					i.estimateOnly.includes(chosen.ref)
				) {
					selected[field.key] = chosen;
					estimate.add(field.key);
				}
				if (delta >= 12.7 * scale)
					warnings.push(
						field.label + " changed by at least ½″ on the same path.",
					);
			}
			const alternate = options.find(
				(x) => x.source.ref === i.selected[field.key],
			);
			if (alternate) {
				selected[field.key] = alternate.source;
				estimate.add(field.key);
			}
			return {
				field,
				candidate,
				levels,
				desired,
				reason,
				recheck,
				eligible,
				stable,
				aged: aged && reason.startsWith("Past "),
				notRetaken: previouslyOmitted,
				options,
				chosen: selected[field.key],
			};
		});
	});
	const designRows = rule.known
		? [
				...new Set([
					...rule.fullDesign,
					...(i.belt && i.style === "Straight pant" ? ["waistband_depth"] : []),
				]),
			].map((key) => {
				const [label, min, max] = designFields[key]!;
				const entry = i.design[key];
				const value = entry?.raw
					? parse(entry.raw, entry.unit, min === 0)
					: null;
				const options = samples.filter((s) => s.slot === key);
				const chosen =
					(!entry?.raw &&
						options.find((x) => x.source.ref === i.selected[key])) ||
					undefined;
				const invalid =
					!!entry?.raw &&
					(value === null || value < min * scale || value > max * scale);
				if (chosen) selected[key] = chosen.source;
				if (value !== null && !invalid) design[key] = value;
				return {
					key,
					label,
					invalid,
					options,
					chosen,
					filled:
						(key !== "opening_length" || !!openingView(i)) &&
						((value !== null && !invalid) || !!chosen),
				};
			})
		: [];
	const sampleRows = [...new Set(samples.map(({ slot }) => slot))]
		.filter((slot) => {
			const base = slot.split("/")[0]!;
			if (base === "sample_shoulder_span" || base === "sample_armhole_loop")
				return rule.known;
			return (
				slot !== base &&
				designRows.some(
					(d) => d.key === base && !d.filled && !i.design[base]?.raw,
				)
			);
		})
		.map((key) => {
			const options = samples.filter((candidate) => candidate.slot === key);
			const chosen = options.find(
				(candidate) => candidate.source.ref === i.selected[key],
			);
			if (chosen) selected[key] = chosen.source;
			return { key, options, chosen };
		});
	const pairedDesign = (key: string) => {
		const left = selected[key + "/left"];
		const right = selected[key + "/right"];
		return (
			left?.kind === "SAMPLE" &&
			right?.kind === "SAMPLE" &&
			left.article === right.article
		);
	};
	const designGap = (keys: string[]) =>
		designRows.some(
			(d) => keys.includes(d.key) && !d.filled && !pairedDesign(d.key),
		);
	const missing = (ids: string[], selected: Set<string>) =>
		ids.some(
			(id) =>
				!bodyRows.some((row) => row.field.id === id) ||
				bodyRows.some(
					(row) => row.field.id === id && !selected.has(row.field.key),
				),
		);
	const bodyWarnings = checks(bodyFields, taken);
	const mixedSupport =
		new Set(taken.map((f) => markedLevel(f.support))).size > 1;
	if (mixedSupport)
		bodyWarnings.push(
			"The selected BODY readings use different support setups. Confirm one compatible setup or retake the affected paths.",
		);
	const dimensions = { ...design };
	for (const [key, source] of Object.entries(selected))
		if (source.kind === "SAMPLE") {
			const id = key.split("/")[0]!;
			dimensions[id] = Math.min(
				dimensions[id] ?? Infinity,
				source.proposal.target,
			);
		}
	const fitting = resolveFitting(r.preferences ?? [], i, cutoffs, selected, design);
	for (const change of fitting.adjustments)
		if (change.applied && change.target !== null) {
			design[change.key] = change.target;
			dimensions[change.key] = change.target;
		}
	bodyWarnings.push(...fitting.errors);
	const bodyValue = (id: string) =>
		taken.filter((f) => f.id === id).map((f) => f.result!);
	const fit = (key: string, id: string, clearance: number) =>
		dimensions[key] !== undefined &&
		bodyValue(id).some((v) => dimensions[key]! < v + clearance * scale);
	if (
		fit("sleeve_opening", "hand_pass_round", 0) ||
		fit("bottom_opening", "heel_pass_round", 0)
	)
		bodyWarnings.push(
			"Check that the hand or heel can pass the selected finished opening.",
		);
	if (
		fit("bust_full", "bust_inhale_round", 5) ||
		fit("blouse_hem_round", "blouse_hem_seated_round", 5)
	)
		bodyWarnings.push(
			"Check the finished bust or hem against the breathing or seated BODY round.",
		);
	const bodySources = (id: string) =>
		Object.values(selected).filter(
			(source): source is BodySource =>
				source.kind === "BODY" &&
				source.fact.id === id &&
				accepted.has(source.fact.key),
		);
	const depth = bodySources("crotch_depth");
	const walk = bodySources("crotch_length")[0];
	const verticalEase = design.vertical_rise_ease;
	const throughEase = design.through_crotch_ease;
	const rise: RiseTargets | undefined =
		depth.length === 2 &&
		walk &&
		verticalEase !== undefined &&
		throughEase !== undefined
			? {
					version: 1,
					vertical: {
						value:
							Math.max(...depth.map((source) => source.fact.result!)) +
							verticalEase,
						refs: depth.map((source) => source.ref),
					},
					through: { value: walk.fact.result! + throughEase, ref: walk.ref },
				}
			: undefined;
	for (const { fact } of bodySources("knee_round")) {
		const target =
			selected["leg_width_knee/" + fact.side] ?? selected.leg_width_knee;
		const finished =
			target?.kind === "SAMPLE"
				? target.proposal.target
				: design.leg_width_knee;
		const knee = fact.result!;
		if (finished !== undefined && finished <= knee) {
			const unit = i.design.leg_width_knee?.unit ?? r.unit;
			bodyWarnings.push(
				"The finished knee round needs clearance over the bent BODY knee at the same level. " +
					fact.side +
					" · " +
					display(finished, unit) +
					" finished · " +
					display(knee, fact.reads[0]?.unit ?? r.unit) +
					" BODY.",
			);
		}
	}

	if (
		rise &&
		dimensions.bottom_length !== undefined &&
		rise.vertical.value >= dimensions.bottom_length
	)
		bodyWarnings.push(
			"The finished side length needs to exceed the planned vertical rise.",
		);
	if (
		rise &&
		dimensions.waistband_depth !== undefined &&
		rise.vertical.value <= dimensions.waistband_depth
	)
		bodyWarnings.push(
			"The waistband needs to be shallower than the planned vertical rise.",
		);

	const bodyGap = missing(rule.fullBody, accepted);
	const estimateGap =
		missing(rule.body, estimate) || designGap(rule.design) || mixedSupport;
	const bottom = /pant|salwar/.test(i.style);
	const finishedKeys = bottom
		? ["bottom_tie_round/both/front", "hip_full/both/front"]
		: [
				"bust_full/both/front",
				"sample_shoulder_span",
				"sample_armhole_loop/left",
				"sample_armhole_loop/right",
				...(i.style.endsWith("blouse")
					? ["blouse_hem_round/both/front"]
					: ["hip_full/both/front"]),
			];
	const finished = finishedKeys.map((key) => selected[key]);
	const sourceIntakes = new Set(
		Object.values(selected).flatMap((source) =>
			source.kind === "SAMPLE" ? [source.article] : [],
		),
	);
	const sampleEstimate =
		!i.asymmetry &&
		sourceIntakes.size === 1 &&
		finished.every((source) => source?.kind === "SAMPLE") &&
		!designGap([
			...rule.design,
			...rule.fullDesign.filter(
				(id) =>
					id === "opening_length" ||
					id === "front_overlap" ||
					id === "back_overlap",
			),
		]);
	const currentBody =
		rule.known &&
		i.confirmed &&
		i.closure !== "Unknown" &&
		!i.asymmetry &&
		!bodyGap &&
		(i.style !== "Straight pant" || !!rise) &&
		!designGap(designRows.map((d) => d.key)) &&
		!bodyWarnings.length;
	const sampleBasis =
		sampleEstimate &&
		i.confirmed &&
		i.closure !== "Unknown" &&
		!bodyWarnings.length;
	const state: SavedInput["state"] =
		rule.supported && currentBody
			? "Measurements complete"
			: rule.known &&
				  (!estimateGap || sampleEstimate) &&
				  i.confirmed &&
				  i.closure !== "Unknown"
				? "Enough to estimate"
				: "Incomplete";

	return {
		state,
		currentBody,
		sampleBasis,
		bodyRows,
		designRows,
		bodyCutGaps: bodyRows
			.filter(({ field }) => !accepted.has(field.key))
			.map(
				({ field, reason, eligible, stable, aged }) =>
					field.label +
					" · " +
					(aged
						? "This reading is past its remeasurement date. Retake it in preparation."
						: eligible && !stable
							? "Choose the current reading."
							: reason),
			),
		designCutGaps: designRows
			.filter((row) => !row.filled && !pairedDesign(row.key))
			.map(
				(row) =>
					row.label +
					" · " +
					(row.invalid
						? "Check the dimension."
						: "Record the agreed dimension."),
			),
		sampleRows,
		warnings: [...warnings, ...bodyWarnings],
		notes: [
			...(state === "Enough to estimate" && estimateGap && sampleEstimate
				? [
						"Finished sample estimate only. Missing BODY checks still need readings.",
					]
				: []),
			...(rule.fullDesign.includes("opening_length") && !openingView(i)
				? ["Choose whether the usable opening is at the front or back."]
				: []),
			...(!rule.supported
				? ["This construction is for intake or manual work."]
				: []),
			...(!i.confirmed || i.closure === "Unknown"
				? ["Confirm the construction, closure and applicable design choices."]
				: []),
			...(i.asymmetry
				? [
						"Compare each side separately. The standard checklist cannot confirm asymmetric work.",
					]
				: []),
		],
		selected,
		design,
		rise,
		fitting,
	};
}

export function currentPreparation(book: Book) {
	const row = book.history[0];
	if (!row || row.version !== book.version || row.basis !== book.basis) return;
	const decision = resolvePreparation(
		book,
		{ ...row.data.input, changed: [] },
		row.data.cutoffs,
	);
	const adjustments = row.data.adjustments ?? [];
	const valid = Object.entries(row.data.input.selected).every(
		([key, ref]) => decision.selected[key]?.ref === ref,
	) && decision.fitting.errors.length === 0 &&
		adjustments.length === decision.fitting.adjustments.length &&
		adjustments.every((saved, index) => {
			const current = decision.fitting.adjustments[index]!;
			return (Object.keys(saved) as (keyof Adjustment)[]).every((key) => saved[key] === current[key]);
		});
	return { row, decision, valid };
}
