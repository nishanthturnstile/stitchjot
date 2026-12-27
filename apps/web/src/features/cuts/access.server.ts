import { getRequestHeaders } from "@tanstack/react-start/server";
import { pool } from "@/server/db";
import { identify } from "../clients/access.server";
import { run } from "../clients/store.server";
import { recordCut } from "./store.server";
import type { Request, Result } from "./model";

export async function access(data: Request): Promise<Result> {
	try {
		const identity = await identify(getRequestHeaders());
		if (!identity) return { status: "denied" };
		return await run(pool, identity, data.op !== "open", (c) =>
			recordCut(c, data),
		);
	} catch {
		return { status: "unavailable" };
	}
}
