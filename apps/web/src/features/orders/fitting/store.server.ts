import type { Context } from "../../clients/store.server";
import type { Cut } from "../../cuts/model";
import { markedLevel } from "../../measurements/model";
import { fresh, services, type Item, type Order, type Write } from "../model";
import {
	fixPeriod,
	signed,
	targets,
	type Compatible,
	type CutReference,
	type Fitting,
	type FittingBook,
	type Preference,
	type Scope,
} from "./model";

type CutRow = {
	id: string;
	item: string;
	order: string;
	number: number;
	day: string;
	prior: string | null;
	snapshot: Cut["snapshot"];
};
const cutColumns =
	`c.id,c.item,i.order_id as "order",c.day::text,c.prior,c.snapshot,
		(select count(*)::int from garment_cut earlier
		 where (earlier.workspace,earlier.item)=(c.workspace,c.item)
		  and earlier.version<=c.version) as number`;
function describe({ snapshot, ...row }: CutRow): CutReference {
	const input = snapshot.prepared.input;
	const compatible = Object.keys(targets).flatMap((key) => {
		const scope = key as Scope;
		const source = snapshot.prepared.selected[key];
		const mark =
			scope === "blouse_hem_round/both/front"
				? input.marks.hem
				: scope === "bottom_tie_round/both/front"
					? input.marks.tie
					: "";
		return (source || snapshot.prepared.design[key] !== undefined) &&
			(!["blouse_hem_round/both/front", "bottom_tie_round/both/front"].includes(
				scope,
			) ||
				markedLevel(mark))
			? [{ key: scope, style: input.style, mark, support: input.support }]
			: [];
	});
	return {
		...row,
		work: snapshot.work,
		design: snapshot.design,
		fit: snapshot.fit,
		basis: snapshot.basis,
		style: input.style,
		targets: compatible,
		prepared: snapshot.prepared,
	};
}
async function cuts(c: Context, order: Order, item: Item, original: boolean) {
	const { rows } = await c.tx.query<CutRow>(
		`select ${cutColumns}
		 from garment_cut c join order_item i on (i.workspace,i.id)=(c.workspace,c.item)
		 where c.workspace=$1 and c.wearer=$2 and i.contact=$3
		  and (case when $5 then i.id<>$4 and i.progress='Delivered'
		    and ($6::uuid is null or i.id=$6 or exists (
		      select from fitting f
		      where (f.workspace,f.item,f.cut_item,f.cut)=(c.workspace,$4,c.item,c.id)
		    ))
		   else i.id=$4 end)
		 order by c.day desc,c.version desc,c.id`,
		[
			c.workspace,
			item.wearer,
			order.contact,
			item.item,
			original,
			item.repairOf?.item ?? null,
		],
	);
	return rows.map(describe);
}
async function history(c: Context, item: string) {
	const { rows } = await c.tx.query<Fitting>(
		`select f.id,f.cut,f.replaces,f.quote,f.day::text,f.facts,
		  array(select a.id from attachment a where (a.workspace,a.fitting)=(f.workspace,f.id)
		   and a.active and not p.minor order by a.saved,a.id) photos
		 from fitting f join person p on (p.workspace,p.id)=(f.workspace,f.wearer)
		 where (f.workspace,f.item)=($1,$2) order by f.version desc`,
		[c.workspace, item],
	);
	return rows;
}

async function aftercare(c: Context, item: Item) {
	const { rows } = await c.tx.query<{ handover: string; days: number | null }>(
		`select e.day::text as handover,w.free_fix_days as days
		 from item_event e join workspace w on w.id=e.workspace
		 where (e.workspace,e.item,e.action)=($1,$2,'deliver')`,
		[c.workspace, item.repairOf?.item ?? item.item],
	);
	return rows[0] ? fixPeriod(rows[0].handover, rows[0].days) : null;
}

export async function fittingBook(
	c: Context,
	order: Order,
	item: Item,
): Promise<FittingBook> {
	const { rows } = await c.tx.query<CutRow>(
		`select ${cutColumns} from repeat_work r
		 join garment_cut c on (c.workspace,c.item,c.id)=(r.workspace,r.source,r.cut)
		 join order_item i on (i.workspace,i.id)=(c.workspace,c.item)
		 where (r.workspace,r.item,r.wearer)=($1,$2,$3)`,
		[c.workspace, item.item, item.wearer],
	);
	const service = services.some((type) => type === item.job);
	const repairSource = item.repairOf?.item;
	const originals =
		service && !item.currentCut ? await cuts(c, order, item, true) : [];
	return {
		cuts: item.currentCut ? await cuts(c, order, item, false) : [],
		originalCuts: repairSource
			? originals.filter((cut) => cut.item === repairSource)
			: originals,
		historicalRepairCuts: repairSource
			? originals.filter((cut) => cut.item !== repairSource)
			: [],
		history: item.hasFitting ? await history(c, item.item) : [],
		fix:
			item.repairOf || item.progress === "Delivered"
				? await aftercare(c, item)
				: null,
		repeat: rows[0] ? describe(rows[0]) : null,
	};
}

export async function recordFitting(
	c: Context,
	order: Order,
	q: Extract<Write, { op: "fitting" }>,
) {
	const item = order.items.find((i) => i.item === q.item);
	if (!item) return "missing";
	const { cut, day, replaces, ...input } = q.fitting;
	if (
		!order.booked ||
		order.archived ||
		item.quantity !== 1 ||
		!item.wearer ||
		item.progress === "Cancelled" ||
		day < order.booking ||
		day > order.today
	)
		return "blocked";
	const book = await fittingBook(c, order, item);
	const previous = book.history.find((f) => f.id === replaces);
	if (
		replaces &&
		(!previous ||
			book.history.some((f) => f.replaces === replaces) ||
			previous.day !== day ||
			previous.cut !== cut ||
			previous.facts.kind !== input.kind)
	)
		return "conflict";
	const handover = item.events.find((e) => e.action === "deliver")?.day;
	if (
		input.kind === "feedback" &&
		(item.progress !== "Delivered" || !handover || day < handover)
	)
		return "blocked";
	if (input.kind === "fitting" && !previous && item.progress === "Delivered")
		return "blocked";
	const reference = [...book.cuts, ...book.originalCuts].find(
		(entry) => entry.id === cut,
	);
	if (
		(cut && (!reference || reference.day > day)) ||
		(!cut && !services.some((type) => type === item.job))
	)
		return "blocked";

	let facts: Fitting["facts"];
	let quote: string | null = null;
	if (input.kind === "feedback") facts = input;
	else {
		const delta = signed(input);
		if (delta === null) return "invalid";
		const preference: Compatible | undefined = input.reuse
			? reference?.targets.find((entry) => entry.key === input.reuse)
			: undefined;
		if (
			input.reuse &&
			(!preference ||
				!reference ||
				reference.item !== item.item ||
				!delta ||
				!input.outcome ||
				!["Wearer preference", "Pattern correction"].includes(input.cause))
		)
			return "blocked";
		quote = input.quote;
		if (
			(input.charge === "Agreed charge") !== !!quote ||
			(quote &&
				!order.prices.some(
					(p) =>
						p.id === quote &&
						p.state === "confirmed" &&
						(p.added ||
							item.repairOf ||
							services.some((type) => type === item.job)) &&
						p.allocations.some((a) => a.active && a.item === item.item),
				))
		)
			return "blocked";
		// For a correction preserve the policy that was in force on that visit.
		const fix =
			previous?.facts.kind === "fitting"
				? previous.facts.fix
				: (book.fix ?? undefined);
		facts = {
			...input,
			delta,
			...(preference && { preference }),
			...(fix && { fix }),
		};
	}
	await c.tx.query(
		`insert into fitting(workspace,id,order_id,item,contact,wearer,cut_item,cut,replaces,quote,kind,day,version,actor,command,facts)
		 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
		[
			c.workspace,
			crypto.randomUUID(),
			order.id,
			item.item,
			order.contact,
			item.wearer,
			reference?.item ?? null,
			cut,
			replaces,
			quote,
			input.kind,
			day,
			order.version + 1,
			c.actor,
			q.command,
			facts,
		],
	);
}

export async function makeRepeat(
	c: Context,
	order: Order,
	q: Extract<Write, { op: "repeat" }>,
) {
	const item = order.items.find((i) => i.item === q.item);
	if (!item || order.archived || !order.booked || item.progress === "Cancelled")
		return;
	const source = (await cuts(c, order, item, false)).find(
		(entry) => entry.id === q.cut,
	);
	if (!source) return;
	const id = crypto.randomUUID();
	const target = crypto.randomUUID();
	const draft = fresh(item.wearer);
	await c.tx.query(
		"insert into work_order(workspace,id,contact,booking,version) values($1,$2,$3,$4,1)",
		[c.workspace, id, order.contact, order.today],
	);
	await c.tx.query(
		`insert into order_item(workspace,id,order_id,contact,wearer,job,custom,occasion,design,fit,cloth,instructions,notes)
		 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		[
			c.workspace,
			target,
			id,
			order.contact,
			item.wearer,
			item.job,
			item.custom,
			draft.occasion,
			q.design ? source.design : "",
			q.fit ? source.fit : "",
			draft.cloth,
			draft.instructions,
			draft.notes,
		],
	);
	await c.tx.query(
		"insert into repeat_work(workspace,item,contact,wearer,source,cut,actor,command) values($1,$2,$3,$4,$5,$6,$7,$8)",
		[
			c.workspace,
			target,
			order.contact,
			item.wearer,
			item.item,
			source.id,
			c.actor,
			q.command,
		],
	);
	await c.tx.query(
		"insert into item_event(workspace,item,version,action,quantity) values($1,$2,1,'draft',1)",
		[c.workspace, target],
	);
	return id;
}

export async function repeatPreferences(
	c: Context,
	item: string,
	wearer: string,
) {
	const { rows } = await c.tx.query<{
		source: string;
		cut: string;
		job: string;
		sourceJob: string;
		cancelled: boolean;
	}>(
		`select r.source,r.cut,i.job,s.job as "sourceJob",s.progress is not distinct from 'Cancelled' as cancelled
		 from repeat_work r join order_item i on (i.workspace,i.id)=(r.workspace,r.item)
		 join order_item s on (s.workspace,s.id)=(r.workspace,r.source)
		 where (r.workspace,r.item,r.wearer)=($1,$2,$3)`,
		[c.workspace, item, wearer],
	);
	const source = rows[0];
	if (!source || source.cancelled || source.job !== source.sourceJob) return [];
	const events = await history(c, source.source);
	const superseded = new Set(events.map((e) => e.replaces));
	const usedScopes = new Set<Scope>();
	// Order by the visit date. The saved revision order still breaks same-day ties.
	events.sort((a, b) => b.day.localeCompare(a.day));
	return events.flatMap((e): Preference[] => {
		if (
			e.cut !== source.cut ||
			superseded.has(e.id) ||
			e.facts.kind !== "fitting" ||
			!e.facts.preference ||
			!e.facts.delta ||
			(e.facts.cause !== "Wearer preference" &&
				e.facts.cause !== "Pattern correction") ||
			usedScopes.has(e.facts.preference.key)
		)
			return [];
		usedScopes.add(e.facts.preference.key);
		return [
			{
				...e.facts.preference,
				fitting: e.id,
				day: e.day,
				cause: e.facts.cause,
				delta: e.facts.delta,
				amount: e.facts.amount,
				outcome: e.facts.outcome,
			},
		];
	});
}
