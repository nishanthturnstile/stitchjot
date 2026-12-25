import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { connection, origin, secret } from "./config";
import { identity } from "./identity";
import * as schema from "./auth-schema";
import { useNitroHooks } from "nitro/app";
export const pool = new pg.Pool({
	...connection(),
	max: 8,
	idleTimeoutMillis: 15000,
});
useNitroHooks().hook("close", () => pool.end());
pool.on("error", () => console.error("Database connection lost"));
export const auth = identity(drizzle(pool), schema, origin(), secret("auth"));
export async function ready() {
	try {
		const { rows } =
			await pool.query(`select version from foundation_version where version=4 and
 (select count(*) from pg_class where oid in ('workspace'::regclass,'receipt'::regclass,'owner'::regclass,'recovery_code'::regclass) and relrowsecurity and relforcerowsecurity)=4
 and not exists (select security_version, studio, tailor, onboarded, unit, saved, version from workspace limit 0)
 and not exists (select generation from recovery_code limit 0) and has_function_privilege('public.current_sheet(uuid)','EXECUTE')
 and not exists (select token from session limit 0)
 and not exists (select fingerprint from receipt limit 0)`);
		return rows.length === 1;
	} catch {
		return false;
	}
}
