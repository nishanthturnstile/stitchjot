import type { Order } from "../model";

export function slipRequest(order: Order) {
	return {
		op: "slip" as const,
		id: order.id,
		version: order.version,
		contactVersion: order.contactVersion,
		wearers: order.items.map((i) => i.revision),
	};
}
