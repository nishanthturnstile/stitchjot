import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { connection, origin, secret } from "./config";
import { identity } from "./identity";
import * as schema from "./auth-schema";
import { z } from "zod";
const client = new pg.Client(connection("stitch_migrate"));
try {
	const input = z
		.strictObject({ email: z.email(), password: z.string().min(12).max(128) })
		.parse(JSON.parse(secret("owner")));
	await client.connect();
	await client.query("select pg_advisory_lock(3002)");
	if ((await client.query("select 1 from owner")).rowCount) throw Error();
	const existing = await client.query('select id,email from "user"');
	const auth = identity(
		drizzle(client),
		schema,
		origin(),
		secret("auth"),
		"operator",
	);
	const resume = process.env.RESUME_ID;
	let id: string;
	if (resume) {
		if (
			existing.rowCount !== 1 ||
			existing.rows[0].id !== resume ||
			existing.rows[0].email !== input.email.toLowerCase()
		)
			throw Error();
		const { rows } = await client.query(
			"select password from account where user_id=$1 and provider_id='credential'",
			[resume],
		);
		if (
			!(await (
				await auth.$context
			).password.verify({ hash: rows[0].password, password: input.password }))
		)
			throw Error();
		id = resume;
	} else {
		if (existing.rowCount) throw Error();
		const start = performance.now();
		id = (await auth.api.signUpEmail({ body: { ...input, name: "Owner" } }))
			.user.id;
		console.log(
			"Identity created in ms:",
			Math.round(performance.now() - start),
		);
	}
	await client.query("begin");
	const workspace = crypto.randomUUID();
	await client.query("insert into workspace(id) values ($1)", [workspace]);
	await client.query("insert into owner(actor,workspace) values ($1,$2)", [
		id,
		workspace,
	]);
	await client.query("commit");
	console.log("Owner provisioned");
} catch {
	console.error(
		"Provisioning refused. Check credentials, existing owner and interrupted identities.",
	);
	process.exitCode = 1;
} finally {
	await client.end();
}
