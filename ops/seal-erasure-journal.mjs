import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const directory = process.argv[2];
if (!directory || process.argv.length !== 3) throw Error("Supply the protected journal copy");
const files = (await readdir(directory)).filter((name) => !name.startsWith(".")).sort();
const manifest = ["stitchjot-erasure-journal-1"];
for (const filename of files) {
	if (!/^[0-9a-f-]{73}\.json$/.test(filename)) throw Error("Unexpected journal file");
	const checksum = createHash("sha256").update(await readFile(join(directory, filename))).digest("hex");
	manifest.push(filename + " " + checksum);
}
await writeFile(join(directory, ".source-journal"), [...manifest, ""].join("\n"), { flag: "wx", mode: 0o600 });
