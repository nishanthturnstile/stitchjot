import { pricingAccess } from "./pricing-access.ts";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connection } from "./config.ts";
const client = new pg.Client(connection("stitch_migrate"));
try {
	await client.connect();
	await client.query("select pg_advisory_lock(3001)");
	await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
	if (
		!(
			await client.query(
				"select version from foundation_version where version=9",
			)
		).rowCount
	)
		throw Error();
	const { rows } = await client.query(
		`select 1 from pg_roles where rolname='stitch_app' and not rolsuper and not rolbypassrls
 and has_table_privilege(oid,'workspace','SELECT')
 and ${pricingAccess}
 and has_column_privilege(oid,'order_item','quantity','UPDATE')
 and has_column_privilege(oid,'order_item','set_no','UPDATE')`,
	);
	if (!rows.length) throw Error();
	await client.query("select pg_advisory_unlock(3001)");
} catch (e) {
	console.error(
		"Migration failed; inspect schema and grants.",
		e instanceof pg.DatabaseError ? e.code : "configuration or journal",
	);
	process.exitCode = 1;
} finally {
	await client.end();
}
