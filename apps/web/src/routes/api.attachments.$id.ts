import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/attachments/$id")({
	server: {
		handlers: {
			GET: ({ request, params }) =>
				import("@/features/clients/reference-photo/http.server").then((m) =>
					m.get(request, params.id),
				),
		},
	},
});
