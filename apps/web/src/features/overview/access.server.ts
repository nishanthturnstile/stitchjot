import { getRequestHeaders } from "@tanstack/react-start/server";
import { pool } from "@/server/db";
import { identify } from "../clients/access.server";
import { run } from "../clients/store.server";
import { forecast, overview } from "./store.server";
import type { PlanningRequest } from "./model";

export async function access(request: PlanningRequest) {
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" } as const;
		return await run(pool, user, false, async (context) =>
			request.op === "forecast"
				? forecast(context, request)
				: { status: "overview" as const, data: await overview(context, request.month) },
		);
	} catch {
		const requestId = crypto.randomUUID();
		console.error(JSON.stringify({ operation: "overview." + request.op, requestId, result: "unavailable" }));
		return { status: "unavailable", requestId } as const;
	}
}
