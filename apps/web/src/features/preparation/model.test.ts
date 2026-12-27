import { paths as samplePaths } from "../samples/dictionary";
import { propose, sources } from "../samples/model";
import { expect, test } from "vitest";
import { fields, protocol } from "../measurements/dictionary";
import {
	display,
	observationKey,
	resolve,
	type Fact,
} from "../measurements/model";
import {
	compare,
	cutoffsFor,
	freshUntil,
	resolvePreparation,
	sampleCandidates,
	startInput,
	type HistorySitting,
	type Records,
	type RevisionRow,
} from "./model";

const wearer = "meena",
	item = "blouse";
function measured(
	key: string,
	raw: string,
	{
		style = "Darted blouse",
		level = "",
		partial = false,
		support = "Usual support",
	} = {},
): Fact {
	const path = fields(style).find((f) => f.key === key)!;
	return resolve(path, {
		key,
		level,
		support,
		status: "Measured",
		tick: "1 mm",
		confirmed: false,
		changed: "",
		note: "",
		reads: (partial ? [raw] : [raw, raw]).map((raw) => ({
			raw,
			unit: raw.endsWith("″") ? "in" : "mm",
		})),
	});
}
function sitting(
	id: string,
	day: string,
	observations: Fact[],
	style = "Darted blouse",
): HistorySitting {
	return {
		id,
		day,
		observations,
		style,
		garment: style,
		protocol,
		saved: day + "T11:00:00.000Z",
		wearer,
		item: null,
		version: 1,
		action: "new",
		target: null,
	};
}
function records(sittings: HistorySitting[]): Records {
	return {
		item,
		wearer,
		name: "Meena",
		job: "Saree blouse",
		custom: "",
		designNote: "",
		fitNote: "",
		today: "2026-12-26",
		now: "2026-12-26T14:00:00.000Z",
		unit: "in",
		zone: "Asia/Kolkata",
		archived: false,
		basis: 1,
		sittings,
		intakes: [],
	};
}

test("T014 resolves each key and keeps the newest uncertain reading visible", () => {
	const older = sitting("earlier", "2026-10-20", [
		measured("bust_full/both/front", "34½″"),
		measured("shoulder_full/both/back", "389"),
	]);
	const later = sitting("later", "2026-12-26", [
		measured("bust_full/both/front", "35″", { partial: true }),
	]);
	const r = records([later, older]);
	const i = startInput("Darted blouse");
	const d = resolvePreparation(r, i, {});
	const shoulder = d.bodyRows.find((row) => row.field.id === "shoulder_full")!;
	const bust = d.bodyRows.find((row) => row.field.id === "bust_full")!;
	expect(shoulder).toMatchObject({
		notRetaken: true,
		stable: true,
		candidate: { day: "2026-10-20" },
	});
	expect(bust).toMatchObject({
		eligible: false,
		notRetaken: false,
		candidate: { fact: { state: "Provisional" } },
	});
	expect(display(older.observations[0]!.result!, "cm")).toBe("87.63 cm");
	i.selected[shoulder.field.key] = shoulder.candidate!.ref;
	expect(Object.keys(resolvePreparation(r, i, {}).selected)).toEqual([]);
	i.reconfirmed.push(shoulder.candidate!.ref);
	expect(
		resolvePreparation(r, i, {}).selected[shoulder.field.key],
	).toMatchObject({ day: "2026-10-20" });
	expect(compare(older, later).map((x) => x.delta)).toEqual([null, null]);
});

test("T014 blocks reuse after a moved hem or changed method and clamps calendar months", () => {
	const old = sitting("older", "2026-12-01", [
		measured("blouse_hem_round/both/front", "900", { level: "Old hem" }),
	]);
	const i = startInput("Darted blouse");
	i.marks.hem = "New hem";
	i.changed.push("hem");
	const r = records([old]);
	const h = () =>
		resolvePreparation(r, i, cutoffs).bodyRows.find(
			(row) => row.field.id === "blouse_hem_round",
		);
	const cutoffs = cutoffsFor(i, undefined, {
		now: "2026-12-20T11:05:00.000Z",
		basis: 1,
		today: "2026-12-20",
	});
	expect(h()?.candidate).toBeUndefined();
	i.marks.hem = "Old hem";
	expect(h()?.reason).toMatch(/Retake after/);
	i.marks.hem = "New hem";
	r.sittings.push(
		sitting("retaken", "2026-12-25", [
			measured("blouse_hem_round/both/front", "920", { level: "New hem" }),
		]),
	);
	expect(h()?.eligible).toBe(true);
	expect(compare(old, r.sittings[1]!)).toHaveLength(2);
	expect(freshUntil("2024-02-29", 24)).toBe("2026-02-28");
	expect(freshUntil("2026-08-31", 6)).toBe("2027-02-28");
	const oldSupport = "Different insert";
	const incomparable = sitting("other", "2026-12-26", [
		measured("blouse_hem_round/both/front", "950", {
			level: "New hem",
			support: oldSupport,
		}),
	]);
	expect(compare(r.sittings[1]!, incomparable)).toHaveLength(2);
	const p = { basis: 1, data: { input: i, cutoffs: {} } } as RevisionRow;
	expect(
		cutoffsFor(i, p, { now: r.now, today: r.today, basis: 2 }),
	).toMatchObject({
		hem: { at: r.now, day: r.today },
		tie: { at: r.now, day: r.today },
		sleeve: { at: r.now, day: r.today },
	});
});

test("T014 keeps age-limited values explicit and produces the three preparation states", () => {
	const style = "Straight pant";
	const values: Record<string, string> = {
		bottom_tie_round: "800",
		hip_full: "960",
		outseam: "940",
		crotch_depth: "260",
		crotch_length: "700",
		thigh_round: "570",
		knee_round: "390",
		heel_pass_round: "320",
	};
	const i = startInput(style);
	i.closure = "Waistband";
	i.confirmed = true;
	i.marks.tie = "Waist tie";
	const fs = fields(style)
		.filter((f) => values[f.id])
		.map((f) =>
			measured(f.key, values[f.id]!, {
				style,
				level: f.level ? "Waist tie" : "",
			}),
		);
	for (const f of fs) if (f.level) i.levels[f.key] = f.level;
	const r = records([sitting("pant", "2026-12-25", fs, style)]);
	for (const key of ["bottom_length", "bottom_opening", "leg_width_knee"])
		i.design[key] = {
			raw: key === "bottom_length" ? "940" : "400",
			unit: "mm",
		};
	expect(resolvePreparation(r, i, {}).state).toBe("Incomplete");
	for (const row of resolvePreparation(r, i, {}).bodyRows) {
		expect(row.eligible, row.field.key + ": " + row.reason).toBe(true);
		if (
			row.candidate &&
			[
				"bottom_tie_round",
				"hip_full",
				"outseam",
				"crotch_depth",
				"crotch_length",
			].includes(row.field.id)
		) {
			i.selected[row.field.key] = row.candidate.ref;
			if (row.stable) i.reconfirmed.push(row.candidate.ref);
		}
	}
	expect(resolvePreparation(r, i, {}).state).toBe("Enough to estimate");
	for (const row of resolvePreparation(r, i, {}).bodyRows) {
		i.selected[row.field.key] = row.candidate!.ref;
		if (row.stable) i.reconfirmed.push(row.candidate!.ref);
	}
	expect(resolvePreparation(r, i, {}).state).toBe("Enough to estimate");
	i.design.vertical_rise_ease = { raw: "20", unit: "mm" };
	i.design.through_crotch_ease = { raw: "30", unit: "mm" };
	i.design.leg_width_knee!.raw = "280";
	const tightKnee = resolvePreparation(r, i, {});
	expect(tightKnee.state).toBe("Enough to estimate");
	expect(tightKnee.warnings.join(" ")).toContain("bent BODY knee");
	i.design.leg_width_knee!.raw = "390";
	expect(resolvePreparation(r, i, {}).state).toBe("Enough to estimate");
	i.design.leg_width_knee!.raw = "400";
	const complete = resolvePreparation(r, i, {});
	expect(complete.state).toBe("Measurements complete");
	expect(display(complete.rise!.vertical.value, "mm")).toBe("280 mm");
	expect(display(complete.rise!.through.value, "mm")).toBe("730 mm");
	expect(complete.rise!.vertical.refs).toHaveLength(2);
	r.today = "2027-06-25";
	const atLimit = resolvePreparation(r, i, {});
	expect(
		atLimit.bodyRows.find((row) => row.field.id === "hip_full")?.aged,
	).toBe(true);
	expect(atLimit.state).toBe("Incomplete");
	i.estimateOnly = atLimit.bodyRows
		.filter((r) => r.aged)
		.map((r) => r.candidate!.ref);
	expect(resolvePreparation(r, i, {}).state).toBe("Enough to estimate");
});

test("T014 keeps the first capture order when an older same-day sitting is corrected", () => {
	const first = sitting("first", "2026-12-26", [
		measured("bust_full/both/front", "34½″"),
	]);
	const uncertain = {
		...sitting("second", first.day, [
			measured("bust_full/both/front", "35″", { partial: true }),
		]),
		saved: first.day + "T12:00:00.000Z",
	};
	const correction = {
		...first,
		action: "correct" as const,
		version: 2,
		saved: first.day + "T13:00:00.000Z",
	};
	const bust = resolvePreparation(
		records([correction, uncertain, first]),
		startInput("Darted blouse"),
		{},
	).bodyRows.find((row) => row.field.id === "bust_full");
	expect(bust?.candidate).toMatchObject({
		sitting: "second",
		fact: { state: "Provisional" },
	});
	expect(bust?.eligible).toBe(false);
});

test("T014 reuses matching BODY paths across styles without losing construction-specific marks", () => {
	const blouse = "Darted blouse";
	const kurti = "A-line kurti";
	const shoulder = "shoulder_full/both/back";
	const bust = "bust_full/both/front";
	const sleeve = "arm_round_at_sleeve_end/left/front";
	const level = "Sleeve end";
	const i = startInput(blouse);
	i.marks.sleeve = level;
	const older = sitting("blouse", "2026-12-24", [
		measured(shoulder, "389"),
		measured(bust, "895"),
		measured(sleeve, "315", { level }),
	]);
	const newer = sitting(
		"kurti",
		"2026-12-25",
		[
			measured(shoulder, "390", { style: kurti }),
			measured(bust, "896", { style: kurti, partial: true }),
			measured(sleeve, "315", { style: kurti, level }),
		],
		kurti,
	);
	const wrongWearer = {
		...newer,
		id: "other",
		day: "2026-12-26",
		wearer: "other",
	};
	const d = resolvePreparation(records([wrongWearer, newer, older]), i, {});
	const row = (key: string) => d.bodyRows.find((r) => r.field.key === key);
	expect(row(shoulder)?.candidate?.sitting).toBe(newer.id);
	expect(row(bust)).toMatchObject({
		eligible: false,
		candidate: { sitting: newer.id },
	});
	expect(row(sleeve)?.candidate?.sitting).toBe(older.id);
});

test("T014 a second report and a changed individual mark each demand fresh readings", () => {
	const i = startInput("Darted blouse");
	const key = "across_front/both/front";
	i.levels[key] = "Original mark";
	const former = records([]);
	former.now = "2026-11-12T09:00:00Z";
	former.today = "2026-11-12";
	i.changed = ["body"];
	const firstReport = cutoffsFor(i, undefined, former);
	const prior = {
		basis: 1,
		data: { input: i, cutoffs: firstReport },
	} as RevisionRow;
	const r = records([
		sitting("between", "2026-11-23", [
			measured(key, "310", { level: "New mark" }),
			measured("shoulder_full/both/back", "390"),
		]),
	]);
	const changed = { ...i, levels: { [key]: "New mark" }, changed: [] };
	const decision = (input: typeof i) =>
		resolvePreparation(r, input, cutoffsFor(input, prior, r));
	expect(
		decision(changed).bodyRows.find((row) => row.field.key === key)?.reason,
	).toMatch(/Retake after/);
	expect(
		decision(changed).bodyRows.find((row) => row.field.id === "shoulder_full")
			?.eligible,
	).toBe(true);
	const repeated = {
		...changed,
		changed: i.changed,
		changeNote: "Posture changed again",
	};
	expect(
		decision(repeated).bodyRows.find((row) => row.field.id === "shoulder_full")
			?.reason,
	).toMatch(/Retake after/);
	r.sittings.push(
		sitting("retaken", "2026-12-27", [
			measured(key, "312", { level: "New mark" }),
		]),
	);
	r.today = "2026-12-27";
	expect(
		decision(repeated).bodyRows.find((row) => row.field.key === key)?.eligible,
	).toBe(true);
});
test("T014 uses finished targets for a sample estimate while withholding BODY completeness", () => {
	const job = "Straight pant";
	const i = startInput(job);
	i.closure = "Waistband";
	i.confirmed = true;
	i.marks.tie = "Tie";
	i.design.bottom_length = { raw: "940", unit: "mm" };
	i.design.bottom_opening = { raw: "400", unit: "mm" };
	const r = { ...records([]), job };
	addSample(r, [
		["sample_waist_finished/both/front", "800", "Tie"],
		["sample_hip_finished/both/front", "980", "Hip"],
	]);
	const first = resolvePreparation(r, i, {});
	for (const row of first.bodyRows)
		if (row.options.length)
			i.selected[row.field.key] = row.options[0]!.source.ref;
	const estimate = resolvePreparation(r, i, {});
	expect(estimate.state).toBe("Enough to estimate");
	expect(estimate.notes.join(" ")).toContain("Missing BODY checks");
	expect(
		estimate.bodyRows.find((row) => row.field.id === "crotch_length")?.chosen,
	).toBeUndefined();
	expect(
		resolvePreparation(r, i, {
			tie: { at: r.today + "T12:00:00.000Z", day: r.today },
		}).state,
	).toBe("Incomplete");
	r.intakes[0]!.returned = r.today;
	expect(resolvePreparation(r, i, {}).selected).toEqual({});
});

function addSample(r: Records, readings: [string, string, string][]) {
	const job = r.job;
	const observations = readings.map(([key, raw, level]) =>
		resolve(samplePaths(job).find((path) => path.key === key)!, {
			key: key!,
			level: level!,
			support: "Fastened",
			status: "Measured",
			tick: "1 mm",
			confirmed: false,
			changed: "",
			note: "",
			reads: [
				{ raw: raw!, unit: "mm" },
				{ raw: raw!, unit: "mm" },
			],
		}),
	);
	const proposals = sources(job, observations).map(
		(s) => propose(s, { direction: "As measured", raw: "", unit: "mm" })!,
	);
	r.intakes.push({
		id: "test-sample",
		tag: "In hand",
		received: r.today,
		returned: null,
		observed: Object.fromEntries(
			proposals.flatMap((p) =>
				p.refs.map((ref) => [ref, r.today + "T10:00:00.000Z"]),
			),
		),
		revision: {
			item,
			wearer,
			article: "test-sample",
			version: 3,
			day: r.today,
			job,
			custom: "",
			protocol,
			action: "copy",
			target: proposals.at(-1)!.key,
			replacement: null,
			basisVersion: 1,
			saved: r.now,
			observations,
			proposals,
			assessment: {
				fits: "Yes",
				comparable: true,
				condition: "Intact",
				style: "Straight",
				closure: "Waistband",
				stretch: "",
				alterations: "",
				laundering: "",
				damage: "",
				instructions: "Copy",
			},
		},
	});
}

test("T014 matches the opening view and dates SAMPLE sources from actual captures", () => {
	const r = records([]);
	addSample(r, [
		["opening_length/both/front", "200", "Front fastening"],
		["opening_length/both/back", "240", "Back fastening"],
	]);
	const intake = r.intakes[0]!;
	intake.revision!.day = "2026-12-18";
	intake.observed[observationKey(intake.revision!.observations[0]!)] =
		"2026-12-25T23:00:00Z";
	intake.observed[observationKey(intake.revision!.observations[1]!)] =
		"2026-12-24T09:00:00Z";
	const i = {
		...startInput("Darted blouse"),
		closure: "Partial opening" as const,
	};
	expect(sampleCandidates(r, i, {})).toEqual([]);
	const p = { ...i, openingView: "front" as const };
	const cutoffs = { style: { day: "2026-12-25", at: "2026-12-25T09:00:00Z" } };
	const front = sampleCandidates(r, p, cutoffs);
	expect(front).toHaveLength(1);
	expect(front[0]?.source).toMatchObject({
		day: "2026-12-26",
		facts: [{ view: "front" }],
	});
	expect(sampleCandidates(r, { ...p, openingView: "back" }, cutoffs)).toEqual(
		[],
	);
	expect(
		sampleCandidates(r, { ...p, openingView: "back" }, {})[0]?.source.facts[0]
			?.view,
	).toBe("back");
});
