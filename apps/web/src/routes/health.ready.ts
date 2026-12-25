import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/health/ready")({
	server: {
		handlers: {
			GET: async () =>
				(await import("@/server/db").then((m) => m.ready()))
					? new Response("ready")
					: new Response("unavailable", { status: 503 }),
		},
	},
});
