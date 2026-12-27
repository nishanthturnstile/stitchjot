import { basename, join } from "node:path";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import pg from "pg";
import { z } from "zod";
import { connection, secret } from "../config";
import { download, eraseObject, type Stored } from "../media/objects";
import { journalInstructions, recordErasure } from "./journal";

const client = new pg.Client(connection("stitch_restore"));
let stage = "checking the isolated target";
try {
	await client.connect();
	await client.query("select pg_advisory_lock(3004)");
	const target = await client.query<{ archive: string }>("select begin_person_replay() as archive");
	stage = "checking the sealed journal";
	const directory = process.env.ERASURE_JOURNAL;
	if (!directory || basename(directory) !== "journal") throw Error("Missing journal");
	const digest = z.string().regex(/^[a-f0-9]{64}$/);
	const checkpoint = z.strictObject({ archive: digest, journal: digest })
		.parse(JSON.parse(secret("erasure_checkpoint")));
	if (target.rows[0]?.archive !== checkpoint.archive)
		throw Error("Checkpoint belongs to a different archive");
	const seal = await readFile(join(directory, ".source-journal"), "utf8");
	if (createHash("sha256").update(seal).digest("hex") !== checkpoint.journal)
		throw Error("Journal does not match the trusted checkpoint");
	const instructions = await journalInstructions(directory, seal);
	for (const instruction of instructions) {
		stage = "applying the recorded erasure";
		await client.query("begin");
		const { rows } = await client.query<{ objects: string[] }>(
			"select replay_person_erasure($1,$2) as objects", [instruction.workspace, instruction.subject],
		);
		const actual = rows[0]!.objects;
		stage = "deleting and verifying affected objects";
		for (const object of new Set([...actual, ...instruction.objects])) await eraseObject(object);
		stage = "recording the replay";
		await client.query("select finish_replayed_erasure($1,$2,$3)", [
			instruction.workspace, instruction.subject, instruction.command,
		]);
		await recordErasure(instruction, "/erasures");
		await client.query("commit");
	}
	stage = "reconciling the surviving records and objects";
	const check = await client.query<{ valid: boolean }>(
		"select archive_counts() is not null and archive_counts()=visible_archive_counts() as valid",
	);
	if (!check.rows[0]?.valid) throw Error("Restored records disagree");
	const survivors = await client.query<Stored>("select object,bytes,checksum from attachment order by object");
	for (const file of survivors.rows) await download(file);
	await client.query("select finish_person_replay()");
	console.log("Erasure replay verified. The application role remains closed.");
} catch {
	await client.query("rollback").catch(() => {});
	console.error("Erasure replay failed while " + stage + ". Keep the restore target closed.");
	process.exitCode = 1;
} finally {
	await client.end();
}
