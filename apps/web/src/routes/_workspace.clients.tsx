import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Clients } from "@/features/clients/Clients";
export const Route = createFileRoute("/_workspace/clients")({
	validateSearch: z.object({ wearer: z.uuid().optional() }),
	component: Directory,
});
function Directory() {
	const { wearer } = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<Clients
			id={wearer}
			select={(id) =>
				void navigate({ search: id ? { wearer: id } : {}, resetScroll: false })
			}
		/>
	);
}
