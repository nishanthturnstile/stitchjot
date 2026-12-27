import { bookingAfterWork, closed, orderStage } from "./progress/model";
import { createRepair, recordProgress } from "./progress/store.server";
import { fittingBook, makeRepeat, recordFitting } from "./fitting/store.server";
import {
	propertySql,
	ownersSql,
	recordProperty,
} from "./property/store.server";
import { customerText } from "./slip/copy";
import { slipRequest } from "./slip/request";
import { moneySql, historySql, recordPayment } from "./payment/store.server";
import {
	rates,
	saveRate,
	savePrice,
	summarySql,
	snapshotsSql,
	snapshot,
	splitPrices,
	type Stored,
} from "./quote/store.server";
import { paise, priceGuard } from "./quote/pricing";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { digits } from "../clients/model";
import type { Context } from "../clients/store.server";
import { currentPreparation } from "../preparation/model";
import { prepare } from "../preparation/store.server";
import {
	editable,
	type RequestData,
	type Result,
	type Row,
	type Order,
	type Write,
	type Piece,
	type Brief,
	services,
} from "./model";

const header = `${moneySql},o.id,o.booked is not null as booked,coalesce(o.contact::text,'') as contact,
 coalesce(f.name,'') as family,coalesce(o.booking::text,'') as booking`;
const brief = `${summarySql},'item',i.id,'position',i.position,'wearer',coalesce(i.wearer::text,''),'name',coalesce(p.name,''),
 'trial',coalesce(i.trial::text,''),'delivery',coalesce(i.delivery::text,''),
 'job',i.job,'custom',i.custom,'hold',i.hold,'currentCut',i.current_cut,'progress',i.progress,'erased',coalesce(p.erased,false),'linkedRepair',i.repair_of is not null,'quantity',i.quantity,'setNo',i.set_no,
 'retainedFee',(select e.fee::text from item_event e where (e.workspace,e.item)=(i.workspace,i.id) and e.action='cancel'),
 'hasPreparation',exists(select from preparation ready where (ready.workspace,ready.item,ready.wearer)=(i.workspace,i.id,i.wearer))`;
const joins = `from work_order o join order_item i on (i.workspace,i.order_id)=(o.workspace,o.id)
 left join person f on (f.workspace,f.id)=(o.workspace,o.contact)
 left join person p on (p.workspace,p.id)=(i.workspace,i.wearer)
 where o.workspace=$1`;
async function annotatePreparation(c: Context, items: Brief[]) {
	for (const item of items) {
		if (
			closed(item) ||
			item.currentCut ||
			!item.hasPreparation ||
			item.quantity !== 1
		)
			continue;
		const book = await prepare(c, {
			op: "open",
			item: item.item,
			wearer: item.wearer,
		});
		const current =
			book.status === "open" ? currentPreparation(book) : undefined;
		item.preparationStatus = current?.valid
			? current.decision.state
			: "Review measurements";
	}
}
async function read(
	c: Context,
	q: Extract<RequestData, { op: "list" | "open" }>,
): Promise<Result> {
	if (q.op === "open") {
		const order = await loadOrder(c, q.id);
		if (order) {
			if (order.booked) await annotatePreparation(c, order.items);
			for (const item of order.items) {
				if (!item.erased && item.wearer && (item.currentCut || item.hasRepeat || item.hasFitting ||
					(order.booked && item.quantity === 1 && services.some((job) => job === item.job))))
					item.fittingBook = await fittingBook(c, order, item);
			}
		}
		return order ? { status: "opened", order } : { status: "missing" };
	}
	const limit = 20;
	const term = q.term ?? "";
	const phone = /^[+() .0-9-]+$/.test(term) ? digits(term) : "";
	// Restrict profile visibility before grouping. Match work and holds across
	// the visible pieces without truncating siblings or paging by item.
	const { rows } = await c.tx.query<Row>(
		`select ${header},
 coalesce(json_agg(json_build_object(${brief}) order by i.position)
 filter(where $2::uuid is null or i.wearer=$2),'[]'::json) as items
 ${joins} and ($2::uuid is null or i.wearer=$2 or
 (o.contact=$2 and exists(select from order_money m where (m.workspace,m.order_id)=(o.workspace,o.id)
 and (m.entries>0 or m.charges is not null)) and not exists(select from order_item j
 where (j.workspace,j.order_id,j.wearer)=(o.workspace,o.id,$2))))
 group by o.workspace,o.id,f.workspace,f.id
 having ($3='All' or ($3='Drafts' and o.booked is null) or ($3='Booked' and o.booked is not null)
 or ($3='On hold' and bool_or(i.hold is not null)))
 and ($6='' or strpos(lower(f.name),lower($6))>0 or ($7<>'' and strpos(f.digits,$7)>0)
 or bool_or(strpos(lower(p.name),lower($6))>0 or strpos(lower(i.job),lower($6))>0 or strpos(lower(i.custom),lower($6))>0))
 order by o.saved desc,o.id limit $4 offset $5`,
		[
			c.workspace,
			q.wearer ?? null,
			q.filter,
			limit + 1,
			q.page * limit,
			term,
			phone,
		],
	);
	const visible = rows.slice(0, limit);
	for (const row of visible) {
		row.stage = orderStage(row.booked, row.items);
		if (row.booked) await annotatePreparation(c, row.items.slice(0, 2));
	}
	return {
		status: "listed",
		rows: visible,
		more: rows.length > limit,
	};
}
// One statement keeps history, photo visibility and revision on one snapshot.
export async function loadOrder({ tx, workspace }: Context, id: string) {
	const row = (
		await tx.query<Omit<Order, "prices"> & { prices: Stored[] }>(
			`select ${header},${ownersSql},${snapshotsSql},${historySql},coalesce(f.version,0) as "contactVersion",
 (select (now() at time zone zone)::date::text from workspace where id=o.workspace) as today,
 first_work_day(o.workspace,o.id)::text as "firstWorkDay",o.version,coalesce(f.phone,'') as phone,f.archived is not null as archived,
 json_agg(json_build_object(${brief},
 'repairOf',(select json_build_object('order',src.order_id,'item',src.id,'position',src.position,'job',src.job)
 from order_item src where (src.workspace,src.id)=(i.workspace,i.repair_of)),
 'occasion',i.occasion,'design',i.design,'fit',i.fit,'cloth',i.cloth,'instructions',i.instructions,'notes',i.notes,
 'minor',coalesce(p.minor,false),'revision',coalesce(p.version,0),
 'hasFitting',exists(select from fitting f where (f.workspace,f.item)=(i.workspace,i.id)),
 'hasRepeat',exists(select from repeat_work r where (r.workspace,r.item)=(i.workspace,i.id)),
 ${propertySql},'photos',array(select a.id from attachment a where a.workspace=i.workspace and a.article is null and a.fitting is null and a.item=i.id and a.subject=i.wearer and a.active and not p.minor order by a.saved desc),
 'events',coalesce((select json_agg(json_build_object('action',e.action,'reason',e.reason,'at',e.at,'version',e.version,'quantity',e.quantity,'day',e.day,'checks',e.checks,'fee',e.fee::text,'disposition',e.disposition) order by e.version desc)
 from item_event e where e.workspace=i.workspace and e.item=i.id),'[]'::json)
 ) order by i.position) as items
 ${joins} and o.id=$2 group by o.workspace,o.id,f.workspace,f.id`,
			[workspace, id],
		)
	).rows[0];
	return (
		row && {
			...row,
			stage: orderStage(row.booked, row.items),
			prices: row.prices.map(snapshot),
		}
	);
}

async function storePiece(
	{ tx, workspace }: Context,
	order: string,
	contact: string,
	d: Piece,
	position: number,
	hold: string | null,
) {
	const item = d.item ?? crypto.randomUUID();
	const args = [
		workspace,
		item,
		contact || null,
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
		d.quantity,
		d.setNo,
	];
	if (d.item) {
		await tx.query(
			`update order_item set contact=$3,wearer=$4,job=$5,custom=$6,trial=$7,delivery=$8,
 occasion=$9,design=$10,fit=$11,cloth=$12,instructions=$13,notes=$14,quantity=$15,set_no=$16
 where workspace=$1 and id=$2 and order_id=$17`,
			[...args, order],
		);
	} else {
		await tx.query(
			`insert into order_item(workspace,id,contact,wearer,job,custom,trial,delivery,
 occasion,design,fit,cloth,instructions,notes,quantity,set_no,order_id,position,hold)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
			[...args, order, position, hold],
		);
	}
	return item;
}
function digest(q: Write, legacy = false) {
	let intent: object = q;
	if (q.op === "cancel")
		intent = {
			...q,
			cancellation: {
				...q.cancellation,
				fee: String(paise(q.cancellation.fee)),
			},
		};
	if (q.op === "payment" && !legacy) {
		const { amount, ...entry } = q.payment;
		intent = {
			...q,
			payment: { ...entry, amountPaise: String(paise(amount)) },
		};
	}
	return createHash("sha256").update(JSON.stringify(intent)).digest("hex");
}
function matchesIntent(q: Write, fingerprint: string) {
	// Preserve exact retries for entries made before amount normalization.
	return (
		fingerprint === digest(q) ||
		(q.op === "payment" && fingerprint === digest(q, true))
	);
}
export async function orders(c: Context, q: RequestData): Promise<Result> {
	if (q.op === "slip") {
		const order = await loadOrder(c, q.id);
		if (!order) return { status: "missing" };
		if (!order.booked) return { status: "blocked" };
		if (!isDeepStrictEqual(q, slipRequest(order)))
			return { status: "conflict" };
		return { status: "prepared", text: customerText(order) };
	}
	if (q.op === "rates") return { status: "rates", rates: await rates(c) };
	if (q.op === "list" || q.op === "open") return read(c, q);
	const { workspace, actor, tx } = c;
	const key = [workspace, actor, q.command];
	// A committed split advances the order version. Resolve a lost response
	// from its receipt before comparing versions, even after another edit.
	const prior = (
		await tx.query(
			`select r.operation,r.fingerprint,r.resource,r.version,case when r.operation='order:rate' then u.id else o.id end as id from receipt r
 left join usual_rate u on (u.workspace,u.id)=(r.workspace,r.resource)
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
					!matchesIntent(q, prior.fingerprint)))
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
	const old = q.op !== "rate" && q.id ? await loadOrder(c, q.id) : undefined;
	if (q.op !== "rate" && q.id && !old) return { status: "missing" };
	if (q.op !== "rate" && (old?.version ?? 0) !== q.version)
		return { status: "conflict" };
	let id = q.id ?? crypto.randomUUID(),
		version = q.version + 1;
	const advanceOrder = () =>
		tx.query(
			"update work_order set version=$3,saved=now() where workspace=$1 and id=$2",
			[workspace, id, version],
		);
	const event = async (
		item: string,
		action: Write["op"] | "add",
		quantity: number,
		reason: string | null = null,
	) => {
		await tx.query(
			"insert into item_event(workspace,item,version,action,quantity,reason) values($1,$2,$3,$4,$5,$6)",
			[workspace, item, version, action, quantity, reason],
		);
	};
	if (q.op === "rate") {
		if (!(await saveRate(c, q, id))) return { status: "conflict" };
	} else if (q.op === "progress" || q.op === "deliver" || q.op === "cancel") {
		if (!old) return { status: "missing" };
		const status = await recordProgress(c, old, q);
		if (status) return { status };
		await advanceOrder();
	} else if (q.op === "repair") {
		const source = old?.items.find((i) => i.item === q.item);
		if (!old || !source) return { status: "missing" };
		if (source.erased || source.progress !== "Delivered" || old.archived)
			return { status: "blocked" };
		id = await createRepair(c, old, source);
		version = 1;
	} else if (q.op === "fitting") {
		if (!old) return { status: "missing" };
		const failure = await recordFitting(c, old, q);
		if (failure) return { status: failure };
		await advanceOrder();
	} else if (q.op === "repeat") {
		if (!old) return { status: "missing" };
		const draft = await makeRepeat(c, old, q);
		if (!draft) return { status: "blocked" };
		id = draft;
		version = 1;
	} else if (
		q.op === "property" ||
		q.op === "payment" ||
		"quote" in q ||
		q.op === "discard"
	) {
		if (!old) return { status: "blocked" };
		if (q.op === "property") {
			if (old.items.some((i) => i.item === q.item && i.erased) && q.change.action !== "return")
				return { status: "blocked" };
			const failure = await recordProperty(c, old, q);
			if (failure) return { status: failure };
		} else if (q.op === "payment") {
			const failure = await recordPayment(c, old, q);
			if (failure) return { status: failure };
		} else if (!(await savePrice(c, old, q))) return { status: "blocked" };
		await advanceOrder();
	} else if ("item" in q) {
		const target = old?.items.find((i) => i.item === q.item);
		if (!old || !target) return { status: "missing" };
		if (closed(target)) return { status: "blocked" };
		if (q.op === "split") {
			// Derive the partition exclusively from the locked record. No new
			// commitment, duplicated photo, or implicit release of a hold.
			if (
				target.currentCut ||
				target.progress ||
				target.estimated ||
				target.quantity <= 1 ||
				old.archived
			)
				return { status: "blocked" };
			const remaining = target.quantity - 1;
			const child = await storePiece(
				c,
				id,
				old.contact,
				{ ...target, item: null, quantity: 1 },
				old.items.length + 1,
				target.hold,
			);
			await tx.query(
				"update order_item set quantity=$3 where workspace=$1 and id=$2",
				[workspace, q.item, remaining],
			);
			await splitPrices(c, old, target, child);
			await event(q.item, "split", remaining);
			await event(child, "split", 1);
		} else {
			if (!old.booked || !!target.hold !== (q.op === "resume"))
				return { status: "blocked" };
			const reason = q.op === "hold" ? q.reason : null;
			await tx.query(
				"update order_item set hold=$3 where workspace=$1 and id=$2",
				[workspace, q.item, reason],
			);
			await event(q.item, q.op, target.quantity, reason);
		}
		await advanceOrder();
	} else {
		if (!!old?.booked !== (q.op === "update")) return { status: "blocked" };
		const bookingChanged = !!old?.booked && old.booking !== q.booking;
		if (bookingChanged && bookingAfterWork(old, q.booking))
			return { status: "blocked" };
		const correctingBooking =
			bookingChanged && bookingAfterWork(old, old.booking);
		const before = old ? editable(old).items : [];
		// Existing rows stay in stable order. Never infer deletion from omission.
		if (
			q.items.length < before.length ||
			q.items.some(
				(d, n) =>
					d.item !== (before[n]?.item ?? null) ||
					(old?.booked && before[n] && d.quantity !== before[n].quantity),
			)
		)
			return { status: "blocked" };
		if (
			old?.items.some(
				(i, n) =>
					((i.currentCut ||
						i.progress ||
						i.repairOf ||
						i.hasFitting ||
						i.hasRepeat ||
						i.articles.length ||
						i.supplies.length) &&
						(old.contact !== q.contact || i.wearer !== q.items[n]?.wearer)) ||
					(i.repairOf && !services.some((job) => job === q.items[n]?.job)) ||
					(i.hasRepeat && q.items[n]?.quantity !== 1) ||
					(i.hasFitting && i.job !== q.items[n]?.job) ||
					(i.progress && i.job !== q.items[n]?.job) ||
					(closed(i) &&
						((bookingChanged && !correctingBooking) ||
							!isDeepStrictEqual(before[n], q.items[n]))),
			)
		)
			return { status: "blocked" };
		if (old && priceGuard(old, q.items, q.contact))
			return { status: "blocked" };
		if (q.contact) {
			const wearers = [
				...new Set(q.items.filter((i) => !old?.items.some((p) => p.erased && p.item === i.item)).map((i) => i.wearer).filter(Boolean)),
			];
			const family = await tx.query(
				`select 1 from person f where f.workspace=$1 and f.id=$2 and f.root and f.archived is null
 and (select count(*) from person p where p.workspace=f.workspace and p.family=f.id and not p.erased and p.id=any($3::uuid[]))=cardinality($3::uuid[])`,
				[workspace, q.contact, wearers],
			);
			if (!family.rowCount) return { status: "blocked" };
		}
		const args = [
			workspace,
			id,
			q.contact || null,
			q.booking || null,
			version,
			q.op === "book",
		];
		if (old)
			await tx.query(
				`update work_order set contact=$3,booking=$4,version=$5,booked=case when $6 then now() else booked end,saved=now() where workspace=$1 and id=$2`,
				args,
			);
		else
			await tx.query(
				`insert into work_order(workspace,id,contact,booking,version,booked) values($1,$2,$3,$4,$5,case when $6 then now() end)`,
				args,
			);
		for (const [n, d] of q.items.entries()) {
			const changed =
				old?.contact !== q.contact || !isDeepStrictEqual(before[n], d);
			if (!changed && old?.booking === q.booking && q.op !== "book") continue;
			const item = changed
				? await storePiece(c, id, q.contact, d, n + 1, null)
				: d.item!;
			await event(item, old?.booked && !d.item ? "add" : q.op, d.quantity);
		}
	}
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,fingerprint,resource,version) values($1,$2,$3,$4,$5,$6,$7)",
		[...key, "order:" + q.op, digest(q), id, version],
	);
	return { status: "saved", id, version, op: q.op };
}
