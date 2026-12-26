import { execFileSync } from "node:child_process";
import { expect } from "@playwright/test";

export async function waitForMedia() {
	// The listener accepts requests before the private bucket can write.
	const probe = (...args: string[]) =>
		execFileSync(
			"docker",
			[
				"compose",
				"exec",
				"-T",
				"app",
				"bun",
				"src/server/media/check.ts",
				...args,
			],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		).trim();
	await expect
		.poll(
			() => {
				try {
					return probe(probe()) === "Verified and deleted";
				} catch {
					return false;
				}
			},
			{ timeout: 30000 },
		)
		.toBe(true);
}
