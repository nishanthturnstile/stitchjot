import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { hash, verify } from "@node-rs/argon2";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
let busy = 0;
async function bounded<T>(work: () => Promise<T>) {
	if (busy >= 2) throw Error("Busy");
	busy++;
	try {
		return await work();
	} finally {
		busy--;
	}
}
export function identity(
	db: NodePgDatabase,
	schema: Record<string, unknown>,
	baseURL: string,
	secret: string,
	mode: "login" | "register" | "operator" = "login",
) {
	return betterAuth({
		baseURL,
		secret,
		trustedOrigins: [baseURL],
		logger: { disabled: true },
		database: drizzleAdapter(db, { provider: "pg", schema }),
		advanced: {
			useSecureCookies: true,
			ipAddress: { disableIpTracking: true },
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: "lax",
				secure: true,
				path: "/",
			},
		},
		session: {
			expiresIn: 604800,
			disableSessionRefresh: true,
			cookieCache: { enabled: false },
		},
		rateLimit: { enabled: false },
		emailAndPassword: {
			enabled: true,
			disableSignUp: mode === "login",
			autoSignIn: mode === "register",
			requireEmailVerification: false,
			minPasswordLength: 12,
			password: {
				hash: (password) =>
					bounded(() =>
						hash(password, {
							algorithm: 2,
							memoryCost: 65536,
							timeCost: 3,
							parallelism: 1,
						}),
					),
				verify: ({ hash, password }) => bounded(() => verify(hash, password)),
			},
		},
	});
}
