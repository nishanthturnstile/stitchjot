import type { Pool, PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./auth-schema";
import { identity } from "./identity";
import { origin, secret } from "./config";

export function boundAuth(
	client: PoolClient,
	mode: "login" | "register" = "login",
) {
	return identity(drizzle(client), schema, origin(), secret("auth"), mode);
}
export async function transaction<T>(
	pool: Pool,
	work: (client: PoolClient) => Promise<T>,
) {
	const client = await pool.connect();
	let discard = false;
	try {
		await client.query("begin");
		const result = await work(client);
		await client.query("commit");
		return result;
	} catch (error) {
		try {
			await client.query("rollback");
		} catch {
			discard = true;
		}
		throw error;
	} finally {
		client.release(discard);
	}
}
export async function resolveWorkspace(tx: PoolClient, actor: string) {
	await tx.query("select set_config('app.actor',$1,true)", [actor]);
	const mapping = await tx.query<{ workspace: string }>(
		"select workspace from owner where actor=$1 and active and public.privacy_recovery_ready()",
		[actor],
	);
	const workspace = mapping.rows[0]?.workspace;
	await tx.query("select set_config('app.workspace',$1,true)", [
		workspace ?? "",
	]);
	return workspace;
}
export async function scope(tx: PoolClient, actor: string, lock: boolean) {
	const workspace = await resolveWorkspace(tx, actor);
	if (!workspace) return;
	const row = (
		await tx.query<{ security_version: number }>(
			"select security_version from workspace where id=$1" +
				(lock ? " for update" : ""),
			[workspace],
		)
	).rows[0];
	if (row) return { workspace, version: row.security_version };
}
export async function live(tx: PoolClient, actor: string, id: string) {
	return (
		(
			await tx.query(
				"select 1 from session where id=$1 and user_id=$2 and expires_at>clock_timestamp()",
				[id, actor],
			)
		).rowCount === 1
	);
}
