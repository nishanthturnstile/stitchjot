import { unavailable } from "./diagnostics.server";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth, pool } from "@/server/db";
import { clients, run } from "./store.server";
import { requestSchema, type Result } from "./model";
export async function identify(headers: Headers) {
	const session = await auth.api.getSession({ headers });
	return session
		? { actor: session.user.id, session: session.session.id }
		: null;
}
export async function access(data: unknown): Promise<Result> {
	const started = performance.now();
	const parsed = requestSchema.safeParse(data);
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" };

		if (!parsed.success) return { status: "invalid" };
		const q = parsed.data;
		return await run(
			pool,
			user,
			q.op === "save" || q.op === "archive" || (q.op === "check" && q.abandon),
			(c) => clients(c, q),
		);
	} catch {
		return unavailable(
			parsed.success ? parsed.data.op : "access",
			started,
			"database",
		);
	}
}
