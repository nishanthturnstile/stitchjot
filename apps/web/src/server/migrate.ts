import { readMigrationFiles } from "drizzle-orm/migrator";
import { pricingAccess, propertyAccess } from "./pricing-access.ts";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connection } from "./config.ts";
const client = new pg.Client(connection("stitch_migrate"));
client.on("error", () => {
	console.error("Migration connection lost.");
	process.exitCode = 1;
});
try {
	await client.connect();
	await client.query("select pg_advisory_lock(3001)");
	const config = { migrationsFolder: "./drizzle" };
	const journal = readMigrationFiles(config);
	async function verifyJournal(complete: boolean) {
		const { rows } = await client.query(
			"select created_at,hash from drizzle.__drizzle_migrations order by created_at",
		);
		if (
			(complete && rows.length !== journal.length) ||
			rows.some(
				(r, n) =>
					journal[n]?.folderMillis !== Number(r.created_at) ||
					journal[n]?.hash !== r.hash,
			)
		)
			throw Error("Unexpected migration history");
	}
	if (
		(
			await client.query(
				"select to_regclass('drizzle.__drizzle_migrations') as migrations",
			)
		).rows[0].migrations
	)
		await verifyJournal(false);
	await migrate(drizzle(client), config);
	await verifyJournal(true);
	if (
		!(
			await client.query(
				"select version from foundation_version where version=22 and piece_integrity_ready() and fitting_integrity_ready()",
			)
		).rowCount
	)
		throw Error();
	const { rows } = await client.query(
		`select 1 from pg_roles where rolname='stitch_app' and not rolsuper and not rolbypassrls
 and has_table_privilege(oid,'workspace','SELECT')
 and (select count(*) from pg_class where oid in ('sitting'::regclass,'sample_revision'::regclass,'preparation'::regclass,'garment_cut'::regclass) and relrowsecurity and relforcerowsecurity
 and has_table_privilege('stitch_app',oid,'SELECT') and has_table_privilege('stitch_app',oid,'INSERT')
 and not has_table_privilege('stitch_app',oid,'DELETE,TRUNCATE') and not has_any_column_privilege('stitch_app',oid,'UPDATE'))=4
 and ${propertyAccess}
 and ${pricingAccess}
 and has_column_privilege(oid,'order_item','quantity','UPDATE')
 and has_column_privilege(oid,'order_item','set_no','UPDATE')
 and has_column_privilege(oid,'order_item','progress','UPDATE')`,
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
