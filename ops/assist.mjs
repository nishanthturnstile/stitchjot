import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { issueCode } from "../apps/web/src/server/codes.ts";
// The temporary code never enters Docker, its logs, argv or the environment.
try {
	const request = JSON.parse(readFileSync(0, "utf8"));
	const { printed, verifier } = issueCode();
	if (!process.env.COMPOSE_PROJECT_NAME || !process.argv[2]) throw Error();
	writeFileSync(process.argv[2], printed + "\n", { mode: 0o600, flag: "wx" });
	const result = spawnSync(
		"docker",
		["compose", "run", "--rm", "--no-deps", "-T", "assist"],
		{
			input: JSON.stringify({ ...request, verifier }),
			stdio: ["pipe", "ignore", "ignore"],
		},
	);
	if (result.status !== 0) throw Error();
	console.log(
		"Access disabled. Deliver the temporary code privately within 15 minutes.",
	);
} catch {
	console.error(
		"Reset not confirmed. Do not deliver the file. Reconcile the approval record before another attempt.",
	);
	process.exitCode = 1;
}
