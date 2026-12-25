import { readFileSync } from "node:fs";
import { z } from "zod";
export function secret(name: string) {
	return z
		.string()
		.min(24)
		.parse(readFileSync("/run/secrets/" + name, "utf8").trim());
}
export function connection(role = "stitch_app") {
	return {
		host: z.string().min(1).parse(process.env.DB_HOST),
		database: z.string().min(1).parse(process.env.DB_NAME),
		port: z.coerce.number().int().min(1).max(65535).parse(process.env.DB_PORT),
		user: role,
		password: secret(role),
		connectionTimeoutMillis: 3000,
		statement_timeout: 5000,
		query_timeout: 6500,
	};
}
export function origin() {
	return z
		.url()
		.refine(
			(s) =>
				new URL(s).origin === s &&
				(s.startsWith("https://") ||
					(s.startsWith("http://") && new URL(s).hostname === "localhost")),
		)
		.parse(process.env.APP_ORIGIN);
}
