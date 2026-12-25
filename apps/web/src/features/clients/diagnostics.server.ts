import type { RequestData } from "./model";

type Operation =
	RequestData["op"] | "access" | "upload" | "download" | "cleanup";
type Category = "database" | "capacity" | "media" | "transfer" | "finalisation";

// Never pass an exception, request, actor, object key or command payload to logs.
export function unavailable(
	operation: Operation,
	started: number,
	category: Category,
) {
	const requestId = crypto.randomUUID();
	console.error(
		JSON.stringify({
			operation: "clients." + operation,
			requestId,
			durationMs: Math.round(performance.now() - started),
			result: "unavailable",
			category,
		}),
	);
	return { status: "unavailable", requestId } as const;
}
