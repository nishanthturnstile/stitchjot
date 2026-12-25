import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync(".secrets/ops", { mode: 0o700 });
for (const role of ["stitch_backup", "stitch_restore", "stitch_assist"])
	writeFileSync(
		".secrets/ops/" + role,
		randomBytes(32).toString("hex") + "\n",
		{ mode: 0o444, flag: "wx" },
	);
