import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/auth/$")({
	server: {
		handlers: {
			GET: ({ request }) =>
				import("@/server/handler").then((m) => m.handle(request)),
			POST: ({ request }) =>
				import("@/server/handler").then((m) => m.handle(request)),
		},
	},
});
