import { getRequestHeaders } from "@tanstack/react-start/server";
import { pool } from "@/server/db";
import { identify } from "../clients/access.server";
import { run } from "../clients/store.server";
import { body } from "./store.server";
import type { Request, Result } from "./model";
export async function access(data: Request): Promise<Result> {
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" };
		return await run(pool, user, data.op !== "list", (c) => body(c, data));
	} catch {
		return { status: "unavailable" };
	}
}
