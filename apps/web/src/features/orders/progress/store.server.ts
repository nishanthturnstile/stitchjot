import type { Context } from "../../clients/store.server";
import { fresh, services, type Item, type Order, type Write } from "../model";
import { estimateFor, maxPaise, paise } from "../quote/pricing";
import { discardEstimate } from "../quote/store.server";
import {
	canDeliver,
	canRecordProgress,
	cancellationMoney,
	closed,
	nextSteps,
	stageFor,
} from "./model";

export type Lifecycle = Extract<
	Write,
	{ op: "progress" | "deliver" | "cancel" }
>;

export async function recordProgress(c: Context, order: Order, q: Lifecycle) {
	if (!canRecordProgress(order)) return "blocked";
	const targets =
		q.op === "deliver"
			? q.pieces.map((id) => order.items.find((item) => item.item === id))
			: [order.items.find((item) => item.item === q.item)];
	if (targets.some((item) => !item)) return "missing";
	const pieces = targets as Item[];
	const item = pieces[0]!;
	const entry = q.op === "progress" ? q.progress : null;
	const cancellation = q.op === "cancel" ? q.cancellation : null;
	if (
		entry &&
		!nextSteps(
			item,
			services.some((job) => job === item.job),
		).includes(entry.step)
	)
		return "blocked";
	if (q.op === "deliver" && !pieces.every(canDeliver)) return "blocked";
	const fee = cancellation ? paise(cancellation.fee) : null;
	if (cancellation) {
		if (closed(item) || fee === null) return "blocked";
		const money = cancellationMoney(order, item, fee);
		if (money.charges > maxPaise) return "blocked";
		if (money.cash > 0n && cancellation.disposition === "No deposit")
			return "blocked";
		if (money.cash <= 0n && cancellation.disposition !== "No deposit")
			return "blocked";
		const estimate = estimateFor(order, item.item);
		if (estimate) await discardEstimate(c, order, estimate.id);
	}
	const action = entry?.step ?? q.op;
	const progress = entry
		? stageFor[entry.step]
		: q.op === "deliver"
			? "Delivered"
			: "Cancelled";
	const reason =
		entry && "reason" in entry ? entry.reason : (cancellation?.reason ?? null);
	const checks = entry?.step === "ready" ? entry.checks : null;
	for (const piece of pieces) {
		await c.tx.query(
			`insert into item_event(workspace,item,version,action,quantity,reason,day,checks,fee,disposition)
			 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
			[
				c.workspace,
				piece.item,
				order.version + 1,
				action,
				piece.quantity,
				reason,
				order.today,
				checks,
				fee,
				cancellation?.disposition ?? null,
			],
		);
		await c.tx.query(
			"update order_item set progress=$3,hold=case when $3='Cancelled' then null else hold end where (workspace,id)=($1,$2)",
			[c.workspace, piece.item, progress],
		);
	}
}

export async function createRepair(c: Context, order: Order, source: Item) {
	const id = crypto.randomUUID();
	const item = crypto.randomUUID();
	const work = fresh(source.wearer);
	await c.tx.query(
		"insert into work_order(workspace,id,contact,booking,version) values($1,$2,$3,$4,1)",
		[c.workspace, id, order.contact, order.today],
	);
	await c.tx.query(
		`insert into order_item(workspace,id,order_id,contact,wearer,job,custom,occasion,design,fit,cloth,instructions,notes,repair_of)
		 values($1,$2,$3,$4,$5,'Alteration',$6,$7,$8,$9,$10,$11,$12,$13)`,
		[
			c.workspace,
			item,
			id,
			order.contact,
			work.wearer,
			work.custom,
			work.occasion,
			work.design,
			work.fit,
			work.cloth,
			work.instructions,
			work.notes,
			source.item,
		],
	);
	await c.tx.query(
		"insert into item_event(workspace,item,version,action,quantity,day) values($1,$2,1,'repair',1,$3)",
		[c.workspace, item, order.today],
	);
	return id;
}
