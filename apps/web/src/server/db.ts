import { pricingAccess, propertyAccess } from "./pricing-access.ts";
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
			await pool.query(`select version from foundation_version where version=23 and piece_integrity_ready() and fitting_integrity_ready() and privacy_recovery_ready() and
 (select count(*) from pg_class where oid in ('workspace'::regclass,'receipt'::regclass,'owner'::regclass,'recovery_code'::regclass,'person'::regclass,'attachment'::regclass,'photo_consent'::regclass,'upload_attempt'::regclass,'work_order'::regclass,'order_item'::regclass,'item_event'::regclass) and relrowsecurity and relforcerowsecurity)=11
 and not exists (select position,quantity,set_no,progress,repair_of from order_item limit 0)
 and (select count(*) from pg_class where oid in ('sitting'::regclass,'sample_revision'::regclass,'preparation'::regclass,'garment_cut'::regclass) and relrowsecurity and relforcerowsecurity
 and has_table_privilege('stitch_app',oid,'SELECT') and has_table_privilege('stitch_app',oid,'INSERT')
 and not has_table_privilege('stitch_app',oid,'DELETE,TRUNCATE') and not has_any_column_privilege('stitch_app',oid,'UPDATE'))=4
 and ${propertyAccess}
 and ${pricingAccess}
 and has_column_privilege('order_item','quantity','UPDATE')
 and has_column_privilege('order_item','set_no','UPDATE')
 and has_column_privilege('order_item','progress','UPDATE')
 and not exists (select quantity,day,checks,fee,disposition from item_event limit 0)
 and not exists (select item,fitting from attachment limit 0)
 and not exists (select security_version, studio, tailor, onboarded, unit, saved, version from workspace limit 0)
 and not exists (select generation from recovery_code limit 0) and has_function_privilege('public.current_sheet(uuid)','EXECUTE')
 and not exists (select token from session limit 0)
 and not exists (select resource,fingerprint from receipt limit 0)`);
		return rows.length === 1;
	} catch {
		return false;
	}
}
