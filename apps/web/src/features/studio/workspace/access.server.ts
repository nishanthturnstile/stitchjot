import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth, pool } from "@/server/db";
import { scoped, type WorkspaceRequest } from "./store.server";
export async function access(request?: WorkspaceRequest) {
	try {
		const session = await auth.api.getSession({ headers: getRequestHeaders() });
		if (!session) return { status: "denied" } as const;
		return await scoped(pool, session.user.id, request, session.session.id);
	} catch {
		return { status: "unavailable" } as const;
	}
}
