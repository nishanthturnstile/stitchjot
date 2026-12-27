import { tagIssue } from "./model";
import type { Context } from "../../clients/store.server";
import type { Order, Write } from "../model";

export const ownersSql = `(select coalesce(json_agg(json_build_object('id',m.id,'name',m.name,'version',m.version,'minor',m.minor,'erased',m.erased) order by m.root desc,m.name,m.id),'[]')
 from person m where m.workspace=o.workspace and m.family=o.contact) as owners`;
export const propertySql = `
 'articles',array(select json_build_object('id',a.id,'owner',a.owner,'kind',a.kind,'tag',a.tag,'condition',a.condition,'received',a.received,'receivedVersion',a.version,'assessment',a.assessment,'returned',a.returned,'outcome',a.outcome,
 'lastCut',(select max(c.day) from garment_cut c where (c.workspace,c.item)=(a.workspace,a.item) and
 (c.material=a.id or (a.kind='Sample garment' and exists (
 select from jsonb_each(c.snapshot->'prepared'->'selected') evidence
 where evidence.value->>'kind'='SAMPLE' and evidence.value->>'article'=a.id::text)))),
 'photos',array(select x.id from attachment x join person subject on (subject.workspace,subject.id)=(x.workspace,x.subject)
 where (x.workspace,x.item,x.article,x.subject)=(a.workspace,a.item,a.id,a.owner) and x.active and not subject.minor and p.minor is false order by x.saved desc))
 from customer_property a where (a.workspace,a.item)=(i.workspace,i.id) order by a.returned is not null,a.version desc),
 'supplies',array(select json_build_object('name',s.name,'provider',s.provider,'state',s.state) from item_supply s where (s.workspace,s.item)=(i.workspace,i.id) order by s.name)`;

export async function recordProperty(
	{ workspace, tx }: Context,
	order: Order,
	q: Extract<Write, { op: "property" }>,
) {
	const i = order.items.find((i) => i.item === q.item);
	if (!i || !order.booked || i.quantity !== 1) return "blocked";
	const d = q.change;
	const link = [workspace, i.item, order.contact, i.wearer];
	if (d.action === "receive" || d.action === "stock") {
		if (order.archived) return "blocked";
		if (d.action === "receive") {
			const owner = order.owners.find((o) => o.id === d.owner);
			if (!owner || owner.erased) return "blocked";
			if (owner.version !== d.ownerVersion) return "conflict";
		}
		if (d.received > order.today || tagIssue(i.articles, d.tag, d.received))
			return "invalid";
		const result = await tx.query(
			`insert into customer_property(workspace,item,contact,wearer,id,owner,kind,tag,received,condition,version)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing`,
			[
				...link,
				crypto.randomUUID(),
				d.action === "receive" ? d.owner : null,
				d.action === "receive" ? d.kind : "Cloth",
				d.tag,
				d.received,
				d.condition,
				q.version + 1,
			],
		);
		if (!result.rowCount) return "blocked";
	} else if (d.action === "supply") {
		const { name, provider, state } = d.supply;
		const existing = i.supplies.find(
			(s) => s.name.toLowerCase() === name.toLowerCase(),
		);
		await tx.query(
			`insert into item_supply(workspace,item,contact,wearer,name,provider,state) values($1,$2,$3,$4,$5,$6,$7)
 on conflict(workspace,item,name) do update set provider=excluded.provider,state=excluded.state`,
			[...link, existing?.name ?? name, provider, state],
		);
	} else {
		const a = i.articles.find((a) => a.id === d.article);
		if (!a || a.returned) return "blocked";
		const key = [workspace, i.item, a.id];
		if (d.action === "return") {
			if (!a.owner) return "blocked";
			if (
				d.returned < a.received ||
				d.returned > order.today ||
				(a.lastCut && d.returned < a.lastCut)
			)
				return "invalid";
			await tx.query(
				"update customer_property set returned=$4,outcome=$5 where workspace=$1 and item=$2 and id=$3 and returned is null",
				[...key, d.returned, d.outcome],
			);
		} else {
			if (
				a.kind === "Sample garment" ||
				(a.kind !== "Saree" && d.assessment.detach !== "Not asked")
			)
				return "blocked";
			await tx.query(
				"update customer_property set assessment=$4 where workspace=$1 and item=$2 and id=$3 and returned is null",
				[...key, d.assessment],
			);
		}
	}
}
