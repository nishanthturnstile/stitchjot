import { isDeepStrictEqual } from "node:util";
import { observationKey } from "../measurements/model";
import type { Revision } from "../samples/model";
import { createHash } from "node:crypto";
import type { Context } from "../clients/store.server";
import { body } from "../measurements/store.server";
import { options } from "../measurements/dictionary";
import { sample } from "../samples/store.server";
import { repeatPreferences } from "../orders/fitting/store.server";
import {
	cutoffsFor,
	request,
	resolvePreparation,
	type HistorySitting,
	type Intake,
	type Records,
	type Result,
	type RevisionRow,
} from "./model";

function capturedReadings(rows: Revision[]) {
	return Object.fromEntries(
		(rows[0]?.observations ?? []).map((fact) => {
			const key = observationKey(fact);
			let captured = rows[0]!.saved;
			for (const row of rows) {
				const earlier = row.observations.find((f) => observationKey(f) === key);
				if (!isDeepStrictEqual(earlier, fact)) break;
				captured = row.saved;
				if (
					(row.action === "correct" && row.target === key) ||
					(row.action === "retake" && row.replacement === key)
				)
					break;
			}
			return [key, captured];
		}),
	);
}
const columns = "item,wearer,version,basis,data,saved::text";
const digest = (input: unknown) =>
	createHash("sha256").update(JSON.stringify(input)).digest("hex");

export async function prepare(c: Context, input: unknown): Promise<Result> {
	const parsed = request.safeParse(input);
	if (!parsed.success) return { status: "invalid" };
	const q = parsed.data;
	const { tx, workspace, actor } = c;
	const r = (
		await tx.query<Omit<Records, "sittings" | "intakes">>(
			`select i.id item,i.wearer,i.job,i.custom,i.design as "designNote",i.fit as "fitNote",
         i.sample_basis_version basis,w.unit,w.zone,p.name,f.archived is not null archived,
         (transaction_timestamp() at time zone w.zone)::date::text today, transaction_timestamp()::text now
         from order_item i join workspace w on w.id=i.workspace
         join person p on (p.workspace,p.id,p.family)=(i.workspace,i.wearer,i.contact)
         join person f on (f.workspace,f.id)=(i.workspace,i.contact)
         where (i.workspace,i.id,i.wearer)=($1,$2,$3) and i.quantity=1`,
			[workspace, q.item, q.wearer],
		)
	).rows[0];
	if (!r) return { status: "denied" };

	if (q.op !== "open") {
		const receipt = (
			await tx.query(
				"select operation,resource,version,fingerprint from receipt where workspace=$1 and actor=$2 and command=$3",
				[workspace, actor, q.command],
			)
		).rows[0];
		if (receipt) {
			if (
				receipt.operation !== "prepare:save" ||
				(q.op === "save" && receipt.fingerprint !== digest(q))
			)
				return { status: "mismatch" };
			const row = (
				await tx.query<RevisionRow>(
					`select ${columns} from preparation
                where (workspace,item,wearer,version,actor,command)=($1,$2,$3,$4,$5,$6) and item=$7`,
					[
						workspace,
						q.item,
						q.wearer,
						receipt.version,
						actor,
						q.command,
						receipt.resource,
					],
				)
			).rows[0];
			return row ? { status: "saved", row } : { status: "denied" };
		}
		const fingerprint = digest([workspace, q.item, q.wearer, q.command]);
		const cancelled = (
			await tx.query(
				"select 1 from receipt where workspace=$1 and actor=$2 and operation='prepare:cancel' and resource=$3 and fingerprint=$4",
				[workspace, actor, q.item, fingerprint],
			)
		).rowCount;
		if (cancelled) return { status: "abandoned" };
		if (q.op === "check") {
			if (!q.abandon) return { status: "missing" };
			await tx.query(
				"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,gen_random_uuid(),'prepare:cancel',$3,0,$4)",
				[workspace, actor, q.item, fingerprint],
			);
			return { status: "abandoned" };
		}
	}
	const version = (
		await tx.query<{ version: number }>(
			"select coalesce(max(version),0) version from preparation where workspace=$1 and item=$2",
			[workspace, q.item],
		)
	).rows[0]!.version;
	const history = (
		await tx.query<RevisionRow>(
			`select ${columns} from preparation where workspace=$1 and item=$2 and wearer=$3 order by version desc`,
			[workspace, q.item, q.wearer],
		)
	).rows;
	const measured = await body(c, { op: "list", wearer: q.wearer, item: null });
	if (measured.status !== "history") return { status: "denied" };
	const sittings = measured.rows as HistorySitting[];
	const intakes: Intake[] = [];
	const articles = await tx.query<{ id: string }>(
		"select id from customer_property where (workspace,item,wearer)=($1,$2,$3) and kind='Sample garment' order by id",
		[workspace, q.item, q.wearer],
	);
	for (const { id } of articles.rows) {
		const record = await sample(c, {
			op: "list",
			item: q.item,
			wearer: q.wearer,
			article: id,
		});
		if (record.status === "history")
			intakes.push({
				id,
				observed: capturedReadings(record.rows),
				tag: record.tag,
				received: record.received,
				returned: record.returned,
				revision: record.rows[0] ?? null,
			});
	}
	const preferences = await repeatPreferences(c, q.item, q.wearer);
	const records = { ...r, sittings, intakes, preferences };
	const token = digest([
		workspace,
		r.item,
		r.wearer,
		r.basis,
		r.today,
		version,
		sittings.map((s) => [s.id, s.version]),
		articles.rows.map((a) => a.id),
		intakes.map((i) => [i.returned, i.revision?.version]),
		preferences.map((p) => p.fitting),
	]);
	if (q.op === "open")
		return { ...records, status: "open", version, history, token };
	if (r.archived) return { status: "denied" };
	if (q.token !== token || q.version !== version) return { status: "stale" };
	if (!options(r.job).includes(q.input.style)) return { status: "invalid" };
	const previous = history[0]?.version === version ? history[0] : undefined;
	const cutoffs = cutoffsFor(q.input, previous, records);
	const decision = resolvePreparation(records, q.input, cutoffs);
	if (
		decision.fitting.errors.length > 0 ||
		decision.designRows.some((row) => row.invalid) ||
		Object.entries(q.input.selected).some(
			([key, ref]) => decision.selected[key]?.ref !== ref,
		)
	)
		return { status: "invalid" };
	const row = (
		await tx.query<RevisionRow>(
			`insert into preparation(workspace,item,wearer,version,basis,actor,command,data)
         values($1,$2,$3,$4,$5,$6,$7,$8) returning ${columns}`,
			[
				workspace,
				q.item,
				q.wearer,
				version + 1,
				r.basis,
				actor,
				q.command,
				{
					input: q.input,
					cutoffs,
					state: decision.state,
					shopDay: r.today,
					checks: [...decision.notes, ...decision.warnings],
					selected: decision.selected,
					design: decision.design,
					rise: decision.rise,
					...(decision.fitting.adjustments.length && { adjustments: decision.fitting.adjustments }),
				},
			],
		)
	).rows[0]!;
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'prepare:save',$4,$5,$6)",
		[workspace, actor, q.command, q.item, row.version, digest(q)],
	);
	return { status: "saved", row };
}
