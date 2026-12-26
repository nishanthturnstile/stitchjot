import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Context } from "../clients/store.server";
import { protocol } from "../measurements/dictionary";
import {
	merge,
	observation,
	resolve,
	valid,
	observationKey,
} from "../measurements/model";
import { paths } from "./dictionary";
import {
	assessment,
	change,
	incomplete,
	propose,
	request,
	sources,
	type Revision,
	type SampleFact,
	type Result,
	type Write,
	type History,
} from "./model";

const columns = `article,item,wearer,version,day::text,job,custom,basis_version AS "basisVersion",protocol,action,target,replacement,assessment,observations,proposals,saved::text`;
function verify(r: Revision) {
	if (
		r.protocol !== protocol ||
		!Array.isArray(r.observations) ||
		!Array.isArray(r.proposals)
	)
		throw Error("Unknown sample format");
	assessment.parse(r.assessment);
	const legacy = r.basisVersion === null;
	const list = paths(r.job, legacy);
	const keys = new Set<string>();
	for (const f of r.observations) {
		const { rechecked, ...fact } = f;
		if (
			rechecked !== undefined &&
			(!Number.isInteger(rechecked) ||
				rechecked < 2 ||
				rechecked > r.version ||
				!fact.note.trim() ||
				fact.result === null)
		)
			throw Error("Invalid sample recheck");
		const raw = observation.strip().parse(fact);
		const field = list.find((p) => p.key === raw.key);
		const key = observationKey(raw);
		if (
			!field ||
			keys.has(key) ||
			!valid(field, f) ||
			!isDeepStrictEqual(resolve(field, raw), fact)
		)
			throw Error("Invalid sample reading");
		keys.add(key);
	}
	if (
		r.action === "retake" &&
		(!r.replacement ||
			r.replacement === r.target ||
			!keys.has(r.replacement) ||
			keys.has(r.target!))
	)
		throw Error("Invalid sample replacement");
	const available = sources(r.job, r.observations, legacy);
	const targets = new Set<string>();
	for (const p of r.proposals) {
		const s = available.find((s) => s.key === p.key);
		if (
			!s ||
			targets.has(p.key) ||
			incomplete(r.assessment) ||
			!isDeepStrictEqual(p, propose(s, change.parse(p.change)))
		)
			throw Error("Invalid sample proposal");
		targets.add(p.key);
	}
	return r;
}
function revise(q: Write, old: Revision | undefined, context: History) {
	const e = q.edit;
	if (e.action === "assess") {
		if (e.day < context.received || e.day > context.today) return;
		return {
			day: e.day,
			assessment: e.assessment,
			observations: [],
			proposals: [],
			target: null,
			replacement: null,
		};
	}
	if (
		!old ||
		old.basisVersion !== q.basisVersion ||
		old.job !== q.job ||
		old.custom !== q.custom
	)
		return;
	const { day, assessment, observations, proposals } = old;
	if (e.action === "reassess") {
		return {
			day,
			assessment: e.assessment,
			observations,
			proposals: [],
			target: null,
			replacement: null,
		};
	}
	if (e.action === "copy") {
		if (incomplete(assessment)) return;
		const s = sources(q.job, observations).find((s) => s.key === e.target);
		const proposal = s && propose(s, e.change);
		if (!proposal) return;
		return {
			day,
			assessment,
			observations,
			target: e.target,
			replacement: null,
			proposals: [...proposals.filter((p) => p.key !== e.target), proposal],
		};
	}
	const list = paths(q.job);
	let replacement: string | null = null;
	let next: SampleFact[] | undefined;
	if (e.action === "retake") {
		const prior = observations.find((f) => observationKey(f) === e.target);
		const reading = e.changes[0]!;
		replacement = observationKey(reading);
		if (
			!prior ||
			prior.key !== reading.key ||
			replacement === e.target ||
			reading.status !== "Measured" ||
			reading.reads.length === 0 ||
			!reading.note.trim() ||
			observations.some((f) => observationKey(f) === replacement)
		)
			return;
		next = merge(
			{ action: "continue", target: null, changes: e.changes },
			list,
			{
				observations: observations.filter(
					(f) => observationKey(f) !== e.target,
				),
			},
		);
	} else {
		next = merge({ ...e, action: e.action }, list, old);
	}
	if (!next) return;
	// A range is a prompt, never a population limit. Only a fresh correction
	// with agreeing repeats and the tailor’s reason can confirm an unusual path.
	if (e.action === "correct") {
		const f = next.find((f) => observationKey(f) === e.target)!;
		const prior = observations.find((p) => observationKey(p) === e.target)!;
		if (
			prior.result !== null &&
			f.result !== null &&
			f.note.trim() &&
			f.support === prior.support
		)
			f.rechecked = q.version + 1;
	}
	const available = sources(q.job, next);
	const changed = new Set(e.changes.map(observationKey));
	if (e.target) changed.add(e.target);
	return {
		day,
		assessment,
		observations: next,
		target: e.target,
		replacement,
		proposals: proposals.filter((p) => {
			const s = available.find((s) => s.key === p.key);
			return (
				s &&
				!p.refs.some((k) => changed.has(k)) &&
				isDeepStrictEqual(p, propose(s, p.change))
			);
		}),
	};
}

export async function sample(
	{ tx, workspace, actor }: Context,
	input: unknown,
): Promise<Result> {
	const parsed = request.safeParse(input);
	if (!parsed.success) return { status: "invalid" };
	const q = parsed.data;
	const link = [workspace, q.item, q.wearer, q.article];
	const hash = createHash("sha256").update(JSON.stringify(q)).digest("hex");
	if (q.op !== "list") {
		const receipt = (
			await tx.query(
				"select * from receipt where workspace=$1 and actor=$2 and command=$3",
				[workspace, actor, q.command],
			)
		).rows[0];
		if (receipt) {
			if (
				receipt.operation !== "sample:save" ||
				(q.op === "save" && hash !== receipt.fingerprint)
			)
				return { status: "mismatch" };
			const row = (
				await tx.query<Revision>(
					`select ${columns} from sample_revision where workspace=$1 and item=$2 and wearer=$3 and article=$4 and actor=$5 and command=$6 and version=$7 and article=$8`,
					[...link, actor, q.command, receipt.version, receipt.resource],
				)
			).rows[0];
			return row ? { status: "saved", row: verify(row) } : { status: "denied" };
		}
	}
	const c = (
		await tx.query<History>(
			`select i.job,i.custom,i.sample_basis_version AS "basisVersion",p.name,f.name family,m.name owner,f.archived is not null archived,
 a.tag,a.condition,a.received::text,a.returned::text,w.unit,(clock_timestamp() at time zone w.zone)::date::text today
 from customer_property a join workspace w on w.id=a.workspace
 join order_item i on (i.workspace,i.id,i.wearer,i.contact)=(a.workspace,a.item,a.wearer,a.contact)
 join work_order o on (o.workspace,o.id,o.contact)=(i.workspace,i.order_id,i.contact)
 join person p on (p.workspace,p.id,p.family)=(a.workspace,a.wearer,a.contact)
 join person f on (f.workspace,f.id)=(a.workspace,a.contact)
 join person m on (m.workspace,m.id,m.family)=(a.workspace,a.owner,a.contact)
 where (a.workspace,a.item,a.wearer,a.id)=($1,$2,$3,$4) and a.kind='Sample garment' and o.booked is not null and i.quantity=1`,
			link,
		)
	).rows[0];
	if (!c) return { status: "denied" };
	if (q.op !== "list") {
		// A cancellation on another intake must not claim the original command ID.
		const scope = createHash("sha256")
			.update(JSON.stringify([...link, q.command]))
			.digest("hex");
		const cancelled = await tx.query(
			"select 1 from receipt where workspace=$1 and actor=$2 and operation='sample:cancel' and fingerprint=$3 and resource=$4",
			[workspace, actor, scope, q.article],
		);
		if (cancelled.rowCount) return { status: "abandoned" };
		if (q.op === "check") {
			if (!q.abandon) return { status: "missing" };
			await tx.query(
				"insert into receipt(workspace,actor,command,operation,fingerprint,resource,version) values($1,$2,gen_random_uuid(),'sample:cancel',$3,$4,0)",
				[workspace, actor, scope, q.article],
			);
			return { status: "abandoned" };
		}
	}

	const rows = (
		await tx.query<Revision>(
			`select ${columns} from sample_revision where workspace=$1 and item=$2 and wearer=$3 and article=$4 order by version desc ${q.op === "save" ? "limit 1" : ""}`,
			link,
		)
	).rows.map(verify);
	if (q.op === "list") return { ...c, status: "history", rows };
	if (c.archived) return { status: "denied" };
	if (c.returned) return { status: "returned" };
	const old = rows[0];
	if (
		(old?.version ?? 0) !== q.version ||
		q.job !== c.job ||
		q.custom !== c.custom ||
		q.basisVersion !== c.basisVersion
	)
		return { status: "stale" };
	if (q.edit.action !== "assess" && old?.basisVersion !== c.basisVersion)
		return { status: "stale" };
	let next;
	try {
		next = revise(q, old, c);
	} catch {
		return { status: "invalid" };
	}
	if (!next) return { status: "invalid" };
	const row = (
		await tx.query<Revision>(
			`insert into sample_revision(workspace,item,wearer,article,version,actor,command,day,job,custom,basis_version,protocol,action,target,replacement,assessment,observations,proposals)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning ${columns}`,
			[
				...link,
				q.version + 1,
				actor,
				q.command,
				next.day,
				q.job,
				q.custom,
				c.basisVersion,
				protocol,
				q.edit.action,
				next.target,
				next.replacement,
				next.assessment,
				JSON.stringify(next.observations),
				JSON.stringify(next.proposals),
			],
		)
	).rows[0]!;
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,fingerprint,version,resource) values($1,$2,$3,'sample:save',$4,$5,$6)",
		[workspace, actor, q.command, hash, row.version, q.article],
	);
	return { status: "saved", row: verify(row) };
}
