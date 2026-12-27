import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { link, mkdir, open, readFile, readdir, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const uuid = z.uuid();
const record = z.strictObject({
	workspace: uuid, subject: uuid, command: uuid, version: z.int().positive(), objects: z.array(uuid),
});
export type Instruction = z.infer<typeof record>;
const name = (i: Instruction) => `${i.workspace}-${i.command}.json`;
const journal = () => process.env.ERASURE_JOURNAL ?? "/erasures";

async function sync(directory: string) {
	const handle = await open(directory, constants.O_RDONLY);
	try { await handle.sync(); }
	finally { await handle.close(); }
}

export async function recordErasure(input: Instruction, dir = journal()) {
	// The dedicated volume exists independently of pg_dump and the media bucket.
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const next = join(dir, "." + crypto.randomUUID());
	const file = await open(next, "wx", 0o600);
	let replaced = false;
	try {
		try {
			await file.writeFile(JSON.stringify(record.parse(input)) + "\n");
			await file.sync();
		} finally { await file.close(); }
		try { await link(next, join(dir, name(input))); }
		catch (error) {
			if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
			const existing = await erasureInstruction(input.workspace, input.command, dir);
			if (!existing || existing.subject !== input.subject || existing.version !== input.version ||
				existing.objects.some((object) => !input.objects.includes(object)))
				throw Error("Erasure intent changed");
			if (existing.objects.length < input.objects.length) {
				await rename(next, join(dir, name(input)));
				replaced = true;
			}
		}
		await sync(dir);
	} finally {
		if (!replaced) await unlink(next);
	}
}

export async function erasureInstruction(workspace: string, command: string, dir = journal()) {
	try {
		const filename = `${uuid.parse(workspace)}-${uuid.parse(command)}.json`;
		const parsed = record.parse(JSON.parse(await readFile(join(dir, filename), "utf8")));
		if (name(parsed) !== filename) throw Error("Erasure instruction identity differs");
		return parsed;
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
		throw error;
	}
}

export async function readJournal(directory: string, includeManifest = false) {
	// A missing directory fails. Partial temporary files have never been accepted.
	const entries = (await readdir(directory)).filter((file) => !file.startsWith(".")).sort();
	const instructions: Instruction[] = [];
	const manifest = [];
	for (const file of entries) {
		const bytes = await readFile(join(directory, file));
		const instruction = record.parse(JSON.parse(bytes.toString("utf8")));
		if (name(instruction) !== file) throw Error("Erasure instruction identity differs");
		instructions.push(instruction);
		if (includeManifest) manifest.push(file + " " + createHash("sha256").update(bytes).digest("hex"));
	}
	return { instructions, manifest: ["stitchjot-erasure-journal-1", ...manifest, ""].join("\n") };
}

export async function journalInstructions(directory: string, seal?: string) {
	const { instructions, manifest } = await readJournal(directory, seal !== undefined);
	if (seal !== undefined && seal !== manifest)
		throw Error("Erasure journal differs from its sealed manifest");
	return instructions;
}

export async function journalDeniesObject(object: string) {
	return (await journalInstructions(journal())).some((entry) => entry.objects.includes(object));
}

export async function journalDeniesPerson(workspace: string, subject: string) {
	return (await journalInstructions(journal())).some((entry) => entry.workspace === workspace && entry.subject === subject);
}
