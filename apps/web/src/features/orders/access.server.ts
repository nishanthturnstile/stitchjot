import { getRequestHeaders } from "@tanstack/react-start/server";
import { pool } from "@/server/db";
import { identify } from "../clients/access.server";
import { run } from "../clients/store.server";
import { orders } from "./store.server";
import { requestSchema, type Result } from "./model";
export async function access(input: unknown): Promise<Result> {
	const start = performance.now();
	const parsed = requestSchema.safeParse(input);
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" };
		if (!parsed.success) return { status: "invalid" };
		const q = parsed.data;
		return await run(
			pool,
			user,
			q.op !== "rates" &&
				q.op !== "open" &&
				q.op !== "slip" &&
				q.op !== "list" &&
				(q.op !== "check" || q.abandon),
			(c) => orders(c, q),
		);
	} catch {
		const requestId = crypto.randomUUID();
		console.error(
			JSON.stringify({
				operation: "orders." + (parsed.success ? parsed.data.op : "access"),
				requestId,
				durationMs: Math.round(performance.now() - start),
				result: "unavailable",
				category: "database",
			}),
		);
		return { status: "unavailable", requestId };
	}
}
