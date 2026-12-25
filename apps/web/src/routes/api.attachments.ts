import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/attachments")({
	server: {
		handlers: {
			POST: ({ request }) =>
				import("@/features/clients/reference-photo/http.server").then((m) =>
					m.post(request),
				),
		},
	},
});
