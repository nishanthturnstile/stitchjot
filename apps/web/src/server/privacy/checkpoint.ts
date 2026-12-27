import { createHash } from "node:crypto";
import { readJournal } from "./journal";

const archive = process.argv[2];
if (!archive || !/^[a-f0-9]{64}$/.test(archive) || process.argv.length !== 3)
	throw Error("Supply the verified backup inventory digest");
const { manifest } = await readJournal(process.env.ERASURE_JOURNAL ?? "/erasures", true);
console.log(JSON.stringify({ archive, journal: createHash("sha256").update(manifest).digest("hex") }));
