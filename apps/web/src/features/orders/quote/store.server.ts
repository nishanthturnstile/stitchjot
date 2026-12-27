import type { Context } from "../../clients/store.server";
import type { Item, Order, Write } from "../model";
import {
	addedAfterBooking,
	calculate,
	decimal,
	paise,
	partition,
	type Rate,
	type Snapshot,
	type Line,
	quoteSchema,
} from "./pricing";

// Scalar subqueries leave each item in the ledger exactly once, even for
// additional work, multiple lines and historical allocations.
export const summarySql = `
 'agreed',case when i.progress='Cancelled' then coalesce((select e.fee::text from item_event e
 where (e.workspace,e.item)=(i.workspace,i.id) and e.action='cancel'),'0') else (select sum(s.amount)::text from current_share s where
 (s.workspace,s.order_id,s.item)=(i.workspace,i.order_id,i.id) and s.state='confirmed') end,
 'estimated',case when i.progress='Cancelled' then null else (select json_build_object('amount',case when q.total is not null then s.amount::text end)
 from current_share s join price_quote q on (q.workspace,q.order_id,q.id)=(s.workspace,s.order_id,s.quote) where
 (s.workspace,s.order_id,s.item)=(i.workspace,i.order_id,i.id) and s.state='estimate') end`;
export const snapshotsSql = `array(select json_build_object(
 'id',q.id,'state',q.state,'version',q.version,'setNo',q.set_no,'at',q.at,'added',q.added,
 'total',q.total::text,'extraFor',q.extra_for,'discount',q.discount::text,'final',q.final::text,'reason',q.reason,
 'lines',array(select json_build_object('category',l.category,'description',l.description,'supplier',l.supplier,
 'unit',l.unit,'quantity',l.thousandths,'rate',l.rate::text,'override',l.override::text)
 from price_line l where (l.workspace,l.order_id,l.quote)=(q.workspace,q.order_id,q.id) order by l.position),
 'allocations',array(select json_build_object('item',a.item,'wearer',a.wearer,'amount',a.amount::text,
 'id',a.id,'quantity',a.quantity,'version',a.version,'parent',a.parent)
 from price_allocation a join order_item j on (j.workspace,j.id)=(a.workspace,a.item)
 where (a.workspace,a.order_id,a.quote)=(q.workspace,q.order_id,q.id) order by a.version,j.position))
 from current_quote q where (q.workspace,q.order_id)=(o.workspace,o.id) order by q.version) as prices`;

export type Stored = Omit<Snapshot, "quote" | "allocations"> & {
	allocations: Omit<Snapshot["allocations"][number], "active">[];
	lines: (Omit<Line, "quantity" | "rate" | "override"> & {
		quantity: number | null;
		rate: string | null;
		override: string | null;
	})[];
	extraFor: string | null;
	discount: string | null;
	final: string | null;
	reason: string;
};
export function snapshot({
	lines,
	extraFor,
	discount,
	final,
	reason,
	...row
}: Stored): Snapshot {
	const parents = new Set(row.allocations.map((a) => a.parent));
	return {
		...row,
		allocations: row.allocations.map((a) => ({
			...a,
			active: !parents.has(a.id),
		})),
		quote: quoteSchema.parse({
			extraFor,
			discount: decimal(discount),
			final: decimal(final),
			reason,
			replaces: row.state === "estimate" ? row.id : null,
			lines: lines.map((l) => ({
				...l,
				rate: decimal(l.rate),
				override: decimal(l.override),
				quantity: decimal(l.quantity, 3),
			})),
			shares: row.allocations
				.filter((a) => !a.parent)
				.map((a) => ({
					item: a.item,
					amount: row.setNo ? decimal(a.amount) : "",
				})),
		}),
	};
}

export async function rates({ tx, workspace }: Context) {
	const result = await tx.query<Rate>(
		"select id,version,category,description,unit,rate::text from usual_rate where workspace=$1 order by lower(description),id",
		[workspace],
	);
	return result.rows.map((r) => ({ ...r, rate: decimal(r.rate) }));
}
export async function saveRate(
	{ tx, workspace }: Context,
	q: Extract<Write, { op: "rate" }>,
	id: string,
) {
	const { category, description, unit, rate } = q.rate;
	if (!!q.id !== !!q.version) return false;
	const values = [workspace, id, category, description, unit, paise(rate)];
	const r = q.id
		? await tx.query(
				"update usual_rate set category=$3,description=$4,unit=$5,rate=$6,version=version+1 where workspace=$1 and id=$2 and version=$7",
				[...values, q.version],
			)
		: await tx.query(
				"insert into usual_rate(workspace,id,category,description,unit,rate,version) values($1,$2,$3,$4,$5,$6,1)",
				values,
			);
	return r.rowCount === 1;
}
type PricingWrite = Extract<Write, { op: "estimate" | "confirm" | "discard" }>;
export async function discardEstimate(
	{ tx, workspace }: Context,
	order: Order,
	estimate: string,
) {
	await tx.query(
		"insert into price_quote(workspace,order_id,id,version,state,replaces,added,reason) values($1,$2,$3,$4,'discarded',$5,false,'')",
		[workspace, order.id, crypto.randomUUID(), order.version + 1, estimate],
	);
}
export async function savePrice(
	c: Context,
	order: Order,
	q: PricingWrite,
) {
	const { tx, workspace } = c;
	if (order.archived) return false;
	const confirmed = q.op === "confirm";
	const id = crypto.randomUUID(),
		version = q.version + 1;
	const key = [workspace, order.id, id, version];
	if (q.op === "discard") {
		if (
			!order.prices.some((p) => p.id === q.estimate && p.state === "estimate")
		)
			return false;
		await discardEstimate(c, order, q.estimate);
		return true;
	}
	const input = q.quote;
	const { shares, replaces, extraFor } = input;
	const ids = new Set(shares.map((s) => s.item));
	const targets = order.items.filter((i) => ids.has(i.item));
	// Stable positions determine both manual shares and remainder assignment.
	if (
		targets.length !== shares.length ||
		targets.some(
			(i, n) =>
				i.item !== shares[n]?.item ||
				i.progress === "Cancelled" ||
				!i.wearer ||
				!i.job ||
				(i.job.startsWith("Other ") && !i.custom),
		)
	)
		return false;
	const first = targets[0]!;
	const setNo = targets.length > 1 ? first.setNo : null;
	if (
		targets.length > 1 &&
		(!setNo ||
			targets.some((i) => i.setNo !== setNo) ||
			order.items.filter(
				(i) => i.setNo === setNo && i.progress !== "Cancelled",
			).length !== targets.length)
	)
		return false;
	if (!setNo && shares[0]!.amount !== "") return false;
	const pending = order.prices.find((p) => p.id === replaces);
	if (
		replaces &&
		(!pending ||
			pending.state !== "estimate" ||
			pending.quote.extraFor !== extraFor ||
			pending.quote.shares.length !== ids.size ||
			pending.quote.shares.some((s) => !ids.has(s.item)))
	)
		return false;
	const related = order.prices.filter(
		(p) =>
			p !== pending && p.allocations.some((a) => a.active && ids.has(a.item)),
	);
	if (extraFor) {
		if (
			setNo ||
			!related.some(
				(p) =>
					p.id === extraFor && p.state === "confirmed" && !p.quote.extraFor,
			) ||
			related.some((p) => p.state === "estimate")
		)
			return false;
	} else if (related.length) return false;
	const already = order.items.reduce((a, i) => a + BigInt(i.agreed ?? 0), 0n);
	const result = calculate(input, confirmed, already);
	if (Object.keys(result.errors).length || (confirmed && !order.booked))
		return false;

	const added = !!extraFor || addedAfterBooking(order, targets);
	await tx.query(
		`insert into price_quote(workspace,order_id,id,version,state,replaces,extra_for,added,set_no,discount,final,reason,total)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		[
			...key,
			confirmed ? "confirmed" : "estimate",
			replaces,
			extraFor,
			added,
			setNo,
			result.discount,
			result.final,
			input.reason,
			result.complete ? result.total : null,
		],
	);
	for (const [n, l] of input.lines.entries()) {
		const { thousandths, rate, override, amount } = result.lines[n]!;
		await tx.query(
			`insert into price_line(workspace,order_id,quote,position,category,description,supplier,unit,thousandths,rate,override,amount)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
			[
				workspace,
				order.id,
				id,
				n + 1,
				l.category,
				l.description,
				l.supplier,
				l.unit,
				thousandths,
				rate,
				override,
				amount,
			],
		);
	}
	for (const [n, i] of targets.entries()) {
		await tx.query(
			`insert into price_allocation(workspace,order_id,quote,version,id,item,wearer,quantity,amount)
 values($1,$2,$3,$4,gen_random_uuid(),$5,$6,$7,$8)`,
			[...key, i.item, i.wearer, i.quantity, result.shares[n]],
		);
	}
	return true;
}

export async function splitPrices(
	{ tx, workspace }: Context,
	order: Order,
	target: Item,
	child: string,
) {
	for (const q of order.prices) {
		const old = q.allocations.find((a) => a.item === target.item && a.active);
		if (!old) continue;
		if (
			q.state !== "confirmed" ||
			old.quantity !== target.quantity ||
			old.amount === null
		)
			throw Error("Invalid allocation");
		const [left, right] = partition(BigInt(old.amount), old.quantity);
		if (left + right !== BigInt(old.amount)) throw Error("Invalid partition");
		await tx.query(
			`insert into price_allocation(workspace,order_id,quote,version,parent,wearer,id,item,quantity,amount)
 values ($1,$2,$3,$4,$5,$6,gen_random_uuid(),$7,$8,$9),($1,$2,$3,$4,$5,$6,gen_random_uuid(),$10,1,$11)`,
			[
				workspace,
				order.id,
				q.id,
				order.version + 1,
				old.id,
				old.wearer,
				target.item,
				target.quantity - 1,
				left,
				child,
				right,
			],
		);
	}
}
