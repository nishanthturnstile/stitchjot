import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
const key = () => randomBytes(24).toString("hex");
mkdirSync(".secrets", { mode: 0o700 });
function put(name, value) {
	writeFileSync(".secrets/" + name, value + "\n", { flag: "wx", mode: 0o444 });
}
for (const role of ["postgres", "stitch_migrate", "stitch_app", "auth"])
	put(role, key());
put("owner", JSON.stringify({ email: "owner@example.test", password: key() }));
const credentials = { accessKey: key().slice(0, 20), secretKey: key() };
put(
	"media",
	JSON.stringify({
		identities: [
			{
				name: "stitch",
				credentials: [credentials],
				actions: [
					"Read:stitch-private",
					"Write:stitch-private",
					"List:stitch-private",
				],
			},
		],
	}),
);
await import("./media-secrets.mjs");
