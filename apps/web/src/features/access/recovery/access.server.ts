import { z } from "zod";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth, pool } from "../../../server/db";
import { allow, sourceAllowed } from "../../../server/throttle";
import { resetInput, securityInput, sheetCheck } from "./model";
import { change, recover, summary } from "./store.server";
const unavailable = { status: "unavailable" } as const;
const limited = { status: "limited" } as const;

async function principal() {
	const result = await auth.api.getSession({ headers: getRequestHeaders() });
	return result ? { actor: result.user.id, session: result.session.id } : null;
}

export async function readSecurity(pending: unknown) {
	try {
		const owner = await principal();
		return owner
			? await summary(pool, owner, z.uuid().safeParse(pending).data)
			: ({ status: "denied" } as const);
	} catch {
		return unavailable;
	}
}
export async function updateSecurity(data: unknown) {
	try {
		const owner = await principal();
		if (!owner) return { status: "denied" } as const;
		if (
			!(await sourceAllowed(pool, getRequestHeaders(), "security")) ||
			!(await allow(pool, "security:account:" + owner.actor, 6))
		)
			return limited;
		const input = securityInput.safeParse(data);
		if (!input.success) return { status: "invalid" } as const;
		return await change(pool, owner, input.data);
	} catch {
		return unavailable;
	}
}
export async function reset(data: unknown) {
	try {
		if (!(await sourceAllowed(pool, getRequestHeaders(), "recover")))
			return limited;
		const input = resetInput.safeParse(data);
		if (!input.success) return { status: "invalid" } as const;
		if (!(await allow(pool, "recover:account:" + input.data.email, 6)))
			return limited;
		return await recover(pool, input.data);
	} catch {
		return unavailable;
	}
}

export async function checkSheet(data: unknown) {
	try {
		const input = sheetCheck.parse(data);
		if (!input.recovered && !(await principal())) return "denied" as const;
		const result = await pool.query<{ current: boolean }>(
			"select public.current_sheet($1) as current",
			[input.generation],
		);
		return result.rows[0]?.current
			? ("current" as const)
			: ("replaced" as const);
	} catch {
		return "unavailable" as const;
	}
}
