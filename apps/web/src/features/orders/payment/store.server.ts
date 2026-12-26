import type { Context } from "../../clients/store.server";
import type { Order, Write } from "../model";
import { project } from "./ledger";

export const moneySql = `(select json_build_object('charges',m.charges::text,'incomplete',m.incomplete,
 'received',m.received::text,'returned',m.returned::text,'credits',m.credits::text)
 from order_money m where (m.workspace,m.order_id)=(o.workspace,o.id)) as money`;
export const historySql = `array(select json_build_object('id',p.id,'kind',p.kind,'amount',p.amount::text,'day',p.day,
 'method',p.method,'original',p.original,'note',p.note,'at',p.at,'version',p.version)
 from payment p where (p.workspace,p.order_id)=(o.workspace,o.id) order by p.version desc) as payments`;
export async function recordPayment(
	{ workspace, actor, tx }: Context,
	order: Order,
	q: Extract<Write, { op: "payment" }>,
) {
	if (!order.booked) return "blocked";
	if (
		order.contactVersion !== q.contactVersion ||
		order.contact !== q.contact ||
		order.items.length !== q.wearers.length ||
		order.items.some(
			(i, n) =>
				i.item !== q.wearers[n]?.item || i.revision !== q.wearers[n]?.revision,
		)
	)
		return "conflict";
	const v = q.payment;
	const result = project(order.money, order.payments, v, order.today);
	if ("error" in result) return "blocked";
	await tx.query(
		`insert into payment(workspace,id,order_id,contact,actor,command,version,kind,amount,method,day,note,original)
 values($1,gen_random_uuid(),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
		[
			workspace,
			order.id,
			order.contact,
			actor,
			q.command,
			order.version + 1,
			v.kind,
			result.amount,
			v.method,
			v.day,
			v.note,
			v.original,
		],
	);
}
