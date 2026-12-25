import type { Setup } from "../profile/model";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth, pool } from "@/server/db";
import { scoped } from "./store.server";
import type { Command } from "../../settings/units/model";
export async function access(request?: Command | Setup | string) {
	try {
		const session = await auth.api.getSession({ headers: getRequestHeaders() });
		if (!session) return { status: "denied" } as const;
		return await scoped(pool, session.user.id, request, session.session.id);
	} catch {
		return { status: "unavailable" } as const;
	}
}
