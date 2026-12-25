import { createHash, randomBytes } from "node:crypto";

export function issueCode() {
	const raw = randomBytes(16).toString("hex");
	return {
		printed: raw.toUpperCase().replace(/(.{4})(?=.)/g, "$1-"),
		verifier: verifyKey(raw),
	};
}
export function verifyKey(raw: string) {
	return createHash("sha256").update(raw).digest("hex");
}
