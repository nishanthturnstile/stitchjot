import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Orders } from "@/features/orders/Orders";
export const Route = createFileRoute("/_workspace/orders")({
	validateSearch: z.object({
		id: z.uuid().optional(),
		create: z.boolean().optional(),
		wearer: z.uuid().optional(),
		item: z.uuid().optional(),
		focus: z.union([z.enum(["item", "payments"]), z.uuid()]).optional(),
	}),
	component: OrderBook,
});
function OrderBook() {
	const { id, create, wearer, item, focus } = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<Orders
			id={id}
			create={!id && !!create}
			wearer={wearer}
			item={item}
			destination={focus}
			open={(value) =>
				navigate({
					search: value ? { id: value } : {},
					replace: !!create,
					resetScroll: !!value,
				})
			}
		/>
	);
}
