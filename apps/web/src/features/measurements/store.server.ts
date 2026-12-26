import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import type { Context } from "../clients/store.server";
import { fields, options, protocol, unsupported } from "./dictionary";
import {
	observation,
	observationKey,
	request,
	resolve,
	valid,
	type Sitting,
	type Result,
	type Write,
	type Fact,
} from "./model";

const columns =
	"protocol,id,version,wearer,item,day::text,garment,style,action,target,observations,saved::text";
// Do not reinterpret snapshots under a different protocol or return
// unchecked JSON from a restored archive.
function verify(row: Sitting & { protocol?: string }) {
	if (row.protocol !== protocol || !Array.isArray(row.observations))
		throw Error("Unknown sitting format");
	const list = fields(row.style);
	const seen = new Set<string>();
	for (const stored of row.observations) {
		const raw = observation.strip().parse(stored);
		const field = list.find((f) => f.key === raw.key);
		const key = observationKey(raw);
		if (
			!field ||
			seen.has(key) ||
			!isDeepStrictEqual(resolve(field, raw), stored) ||
			!valid(field, stored)
		)
			throw Error("Invalid observation");
		seen.add(key);
	}
	return row;
}
function extendsReading(old: Fact, next: Fact) {
	if (old.status === "Missing") return true;
	return (
		old.status === "Measured" &&
		!old.result &&
		!old.changed &&
		next.status === "Measured" &&
		old.level === next.level &&
		old.support === next.support &&
		old.tick === next.tick &&
		old.reads.every(
			(r, i) => next.reads[i]?.raw === r.raw && next.reads[i]?.unit === r.unit,
		) &&
		(next.reads.length > old.reads.length || !!next.changed)
	);
}
function merge(q: Write, prior?: Sitting) {
	const facts = new Map(prior?.observations.map((f) => [observationKey(f), f]));
	const list = fields(q.style);
	const keys = q.changes.map(observationKey);
	if (q.action === "correct") {
		const key = keys[0];
		if (keys.length !== 1 || key !== q.target || !facts.has(key)) return;
	} else if (q.target !== null) return;
	if ((prior && !q.changes.length) || new Set(keys).size !== keys.length)
		return;
	for (const change of q.changes) {
		const field = list.find((f) => f.key === change.key);
		if (!field) return;
		const fact = resolve(field, change);
		const key = observationKey(change);
		const old = facts.get(key);
		if (
			!valid(field, fact) ||
			(old && q.action !== "correct" && !extendsReading(old, fact))
		)
			return;
		facts.set(key, fact);
	}
	return Array.from(facts.values());
}
export async function body(
	{ tx, workspace, actor }: Context,
	input: unknown,
): Promise<Result> {
	const parsed = request.safeParse(input);
	if (!parsed.success) return { status: "invalid" };
	const q = parsed.data;
	const hash = createHash("sha256").update(JSON.stringify(q)).digest("hex");
	if (q.op !== "list") {
		const receipt = (
			await tx.query(
				"select * from receipt where workspace=$1 and actor=$2 and command=$3",
				[workspace, actor, q.command],
			)
		).rows[0];
		if (receipt) {
			if (receipt.operation === "body:abandoned")
				return { status: "abandoned" };
			if (
				receipt.operation !== "body:save" ||
				(q.op === "save" && receipt.fingerprint !== hash)
			)
				return { status: "mismatch" };
			const row = (
				await tx.query<Sitting>(
					"select " +
						columns +
						" from sitting where workspace=$1 and id=$2 and version=$3 and actor=$4 and command=$5",
					[workspace, receipt.resource, receipt.version, actor, q.command],
				)
			).rows[0];
			return row ? { status: "saved", row: verify(row) } : { status: "denied" };
		}
		if (q.op === "check") {
			if (!q.abandon) return { status: "missing" };
			await tx.query(
				"insert into receipt(workspace,actor,command,operation,fingerprint,version) values($1,$2,$3,'body:abandoned','-',0)",
				[workspace, actor, q.command],
			);
			return { status: "abandoned" };
		}
	}
	const liveItem = q.op === "list" || q.action === "new" ? q.item : null;
	const context = (
		await tx.query(
			`select p.name,w.unit,(now() at time zone w.zone)::date::text today,
 family.archived is not null archived,coalesce(i.job,'') job,coalesce(i.custom,'') custom
 from person p join workspace w on w.id=p.workspace join person family on (family.workspace,family.id)=(p.workspace,p.family)
 left join order_item i on (i.workspace,i.wearer,i.id)=(p.workspace,p.id,$3)
 where p.workspace=$1 and p.id=$2 and ($3::uuid is null or i.id is not null)`,
			[workspace, q.wearer, liveItem],
		)
	).rows[0];
	if (!context) return { status: "denied" };
	if (q.op === "list") {
		const rows = (
			await tx.query<Sitting>(
				"select " +
					columns +
					" from sitting where workspace=$1 and wearer=$2 and ($3::uuid is null or item=$3) order by day desc,saved desc,version desc",
				[workspace, q.wearer, q.item],
			)
		).rows;
		return { ...context, status: "history", rows: rows.map(verify) };
	}
	if (context.archived) return { status: "denied" };
	const old = (
		await tx.query<Sitting>(
			"select " +
				columns +
				" from sitting where workspace=$1 and id=$2 order by version desc limit 1",
			[workspace, q.id],
		)
	).rows[0];
	if (old && (old.wearer !== q.wearer || old.item !== q.item))
		return { status: "denied" };
	if ((old?.version ?? 0) !== q.version || !!old === (q.action === "new"))
		return { status: "stale" };
	if (
		old &&
		(old.day !== q.day || old.garment !== q.garment || old.style !== q.style)
	)
		return { status: "mismatch" };
	if (
		!old &&
		q.item &&
		(q.garment !== (context.custom || context.job) ||
			!options(context.job).includes(q.style))
	)
		return { status: "stale" };
	if (
		q.day > context.today ||
		!q.garment.trim() ||
		!options("").includes(q.style) ||
		(!q.item && q.style !== unsupported && q.garment !== q.style)
	)
		return { status: "invalid" };
	let observations;
	try {
		observations = merge(q, old && verify(old));
	} catch {
		return { status: "invalid" };
	}
	if (!observations) return { status: "invalid" };
	const row = (
		await tx.query<Sitting>(
			`insert into sitting(workspace,id,version,wearer,item,actor,command,day,garment,style,protocol,action,target,observations)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning ${columns}`,
			[
				workspace,
				q.id,
				q.version + 1,
				q.wearer,
				q.item,
				actor,
				q.command,
				q.day,
				q.garment,
				q.style,
				protocol,
				q.action,
				q.target,
				JSON.stringify(observations),
			],
		)
	).rows[0]!;
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,fingerprint,version,resource) values($1,$2,$3,'body:save',$4,$5,$6)",
		[workspace, actor, q.command, hash, row.version, row.id],
	);
	return { status: "saved", row };
}
