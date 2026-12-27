import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/person-export")({
	server: {
		handlers: {
			POST: ({ request }) =>
				import("@/features/clients/privacy/export.server").then((m) => m.exportPerson(request)),
		},
	},
});
