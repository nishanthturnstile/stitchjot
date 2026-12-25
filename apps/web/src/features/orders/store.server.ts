import { digits } from "../clients/model";
import { createHash } from "node:crypto";
import type { Context } from "../clients/store.server";
import type { RequestData, Result, Row, Order, Write } from "./model";

const summary = `o.id, o.booked is not null as booked, coalesce(o.contact::text,'') as contact,
 coalesce(i.wearer::text,'') as wearer, coalesce(p.name,'') as name, coalesce(f.name,'') as family,
 coalesce(o.booking::text,'') as booking, coalesce(i.trial::text,'') as trial, coalesce(i.delivery::text,'') as delivery,
 i.job,i.custom,i.hold`;
const joins = `from work_order o join order_item i on (i.workspace,i.order_id)=(o.workspace,o.id)
 left join person f on (f.workspace,f.id)=(o.workspace,o.contact)
 left join person p on (p.workspace,p.id)=(i.workspace,i.wearer)
 where o.workspace=$1`;
async function read(
	{ tx, workspace }: Context,
	q: Extract<RequestData, { op: "list" | "open" }>,
): Promise<Result> {
	if (q.op === "list") {
		const limit = 20;
		const term = q.term ?? "";
		const phone = /^[+() .0-9-]+$/.test(term) ? digits(term) : "";
		const { rows } = await tx.query<Row>(
			`select ${summary} ${joins}
 and ($2::uuid is null or i.wearer=$2)
 and ($3='All' or ($3='Drafts' and o.booked is null) or ($3='Booked' and o.booked is not null) or ($3='On hold' and i.hold is not null))
 and ($6='' or strpos(lower(f.name),lower($6))>0 or strpos(lower(p.name),lower($6))>0
 or strpos(lower(i.job),lower($6))>0 or strpos(lower(i.custom),lower($6))>0
 or ($7<>'' and strpos(f.digits,$7)>0))
 order by o.saved desc,o.id limit $4 offset $5`,
			[
				workspace,
				q.wearer ?? null,
				q.filter,
				limit + 1,
				q.page * limit,
				term,
				phone,
			],
		);
		return {
			status: "listed",
			rows: rows.slice(0, limit),
			more: rows.length > limit,
		};
	}
	// One statement keeps the history, consent visibility and revision on one snapshot.
	const order = (
		await tx.query<Order>(
			`select ${summary},o.version,i.id as item,i.occasion,i.design,i.fit,i.cloth,i.instructions,i.notes,
 coalesce(f.phone,'') as phone,f.archived is not null as archived,coalesce(p.minor,false) as minor,coalesce(p.version,0) as revision,
 array(select a.id from attachment a where a.workspace=i.workspace and a.item=i.id and a.subject=i.wearer and a.active and not p.minor order by a.saved desc) as photos,
 (select json_agg(json_build_object('action',e.action,'reason',e.reason,'at',e.at,'version',e.version) order by e.version desc)
 from item_event e where e.workspace=i.workspace and e.item=i.id) as events
 ${joins} and o.id=$2`,
			[workspace, q.id],
		)
	).rows[0];
	return order ? { status: "opened", order } : { status: "missing" };
}
function digest(q: Write) {
	return createHash("sha256").update(JSON.stringify(q)).digest("hex");
}
export async function orders(c: Context, q: RequestData): Promise<Result> {
	if (q.op === "list" || q.op === "open") return read(c, q);
	const { workspace, actor, tx } = c;
	const key = [workspace, actor, q.command];
	const prior = (
		await tx.query(
			`select r.operation,r.fingerprint,r.resource,r.version,o.id from receipt r
 left join work_order o on (o.workspace,o.id)=(r.workspace,r.resource)
 where r.workspace=$1 and r.actor=$2 and r.command=$3`,
			key,
		)
	).rows[0];
	if (prior) {
		if (prior.operation === "order:abandoned") return { status: "abandoned" };
		if (
			!prior.operation.startsWith("order:") ||
			(q.op !== "check" &&
				(prior.operation !== "order:" + q.op ||
					prior.fingerprint !== digest(q)))
		)
			return { status: "conflict" };
		if (!prior.id) return { status: "missing" };
		return {
			status: "saved",
			op: prior.operation.slice(6),
			id: prior.id,
			version: prior.version,
		};
	}
	if (q.op === "check") {
		if (!q.abandon) return { status: "missing" };
		await tx.query(
			"insert into receipt(workspace,actor,command,operation,fingerprint,version) values($1,$2,$3,'order:abandoned','-',0)",
			key,
		);
		return { status: "abandoned" };
	}
	const old = q.id
		? (
				await tx.query(
					`select o.version,o.booked,i.id as item,i.hold ${joins} and o.id=$2`,
					[workspace, q.id],
				)
			).rows[0]
		: null;
	if (q.id && !old) return { status: "missing" };
	if ((old?.version ?? 0) !== q.version) return { status: "conflict" };
	const id = q.id ?? crypto.randomUUID(),
		item = old?.item ?? crypto.randomUUID(),
		version = q.version + 1;
	if (q.op === "hold" || q.op === "resume") {
		if (!old?.booked || !!old.hold !== (q.op === "resume"))
			return { status: "blocked" };
		await tx.query(
			"update work_order set version=$3,saved=now() where workspace=$1 and id=$2",
			[workspace, id, version],
		);
		await tx.query(
			"update order_item set hold=$3 where workspace=$1 and id=$2",
			[workspace, item, q.op === "hold" ? q.reason : null],
		);
	} else {
		if (!!old?.booked !== (q.op === "update")) return { status: "blocked" };
		const d = q.details;
		if (
			d.contact &&
			!(
				await tx.query(
					`select 1 from person f where f.workspace=$1 and f.id=$2 and f.root and f.archived is null
 and ($3::uuid is null or exists(select from person p where p.workspace=f.workspace and p.id=$3 and p.family=f.id))`,
					[workspace, d.contact, d.wearer || null],
				)
			).rowCount
		)
			return { status: "blocked" };
		const orderArgs = [
			workspace,
			id,
			d.contact || null,
			d.booking || null,
			version,
			q.op === "book",
		];
		const itemArgs = [
			workspace,
			item,
			d.contact || null,
			d.wearer || null,
			d.job,
			d.custom,
			d.trial || null,
			d.delivery || null,
			d.occasion,
			d.design,
			d.fit,
			d.cloth,
			d.instructions,
			d.notes,
		];
		if (old) {
			await tx.query(
				`update work_order set contact=$3,booking=$4,version=$5,booked=case when $6 then now() else booked end,saved=now() where workspace=$1 and id=$2`,
				orderArgs,
			);
			await tx.query(
				`update order_item set contact=$3,wearer=$4,job=$5,custom=$6,trial=$7,delivery=$8,occasion=$9,design=$10,fit=$11,cloth=$12,instructions=$13,notes=$14 where workspace=$1 and id=$2`,
				itemArgs,
			);
		} else {
			await tx.query(
				`insert into work_order(workspace,id,contact,booking,version,booked) values($1,$2,$3,$4,$5,case when $6 then now() end)`,
				orderArgs,
			);
			await tx.query(
				`insert into order_item(workspace,id,contact,wearer,job,custom,trial,delivery,occasion,design,fit,cloth,instructions,notes,order_id)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
				[...itemArgs, id],
			);
		}
	}
	await tx.query(
		"insert into item_event(workspace,item,version,action,reason) values($1,$2,$3,$4,$5)",
		[workspace, item, version, q.op, q.op === "hold" ? q.reason : null],
	);
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,fingerprint,resource,version) values($1,$2,$3,$4,$5,$6,$7)",
		[...key, "order:" + q.op, digest(q), id, version],
	);
	return { status: "saved", id, version, op: q.op };
}
