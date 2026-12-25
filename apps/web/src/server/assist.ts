import { readFileSync } from "node:fs";
import pg from "pg";
import { z } from "zod";
import { connection } from "./config";
const db = new pg.Client(connection("stitch_assist"));
try {
	const input = z
		.strictObject({
			actor: z.string().min(1).max(128),
			workspace: z.uuid(),
			email: z.email(),
			approval: z.uuid(),
			independentlyVerified: z.literal(true),
			verifier: z.string().regex(/^[a-f0-9]{64}$/),
		})
		.parse(JSON.parse(readFileSync(0, "utf8")));
	await db.connect();
	await db.query("select public.assist($1,$2,$3,$4,$5)", [
		input.actor,
		input.workspace,
		input.email,
		input.approval,
		input.verifier,
	]);
} catch {
	console.error("Assistance refused or unconfirmed.");
	process.exitCode = 1;
} finally {
	await db.end();
}
