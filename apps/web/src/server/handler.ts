import { allow, source } from "./throttle";
import { boundAuth, scope } from "./transaction";
import { credentials, registration } from "../features/access/sign-in/model";
import { auth, pool } from "./db";

const denied = (status = 401) =>
	Response.json({ message: "Sign-in unavailable" }, { status });
export async function handle(request: Request) {
	const path = new URL(request.url).pathname;
	try {
		if (request.method === "GET" && path === "/api/auth/get-session")
			return Response.json(
				(await auth.api.getSession({ headers: request.headers }))
					? { authenticated: true }
					: null,
			);
		if (request.method !== "POST") return denied(404);
		if (path === "/api/auth/sign-out") {
			const session = await auth.api.getSession({ headers: request.headers });
			const reply = await auth.handler(request);
			if (
				session &&
				(
					await pool.query("select 1 from session where id=$1", [
						session.session.id,
					])
				).rowCount
			)
				return denied(503);
			return reply;
		}
		const signup = path === "/api/auth/sign-up/email";
		if (!signup && path !== "/api/auth/sign-in/email") return denied(404);
		const ip = source(request.headers);
		if (!ip || !(await allow(pool, "ip:" + ip, 60))) return denied(429);
		if (
			request.headers.get("content-type")?.split(";")[0] !==
				"application/json" ||
			Number(request.headers.get("content-length")) > 4096
		)
			return denied();
		const body = (signup ? registration : credentials).safeParse(
			await request.json().catch(() => null),
		);
		if (!body.success) return denied(400);
		if (
			!(await allow(
				pool,
				(signup ? "register:" : "email:") + body.data.email,
				12,
			))
		)
			return denied(429);
		const incoming = new Headers(request.headers);
		incoming.delete("content-length");
		incoming.set("content-type", "application/json");
		const payload = {
			email: body.data.email,
			password: body.data.password,
			rememberMe: true,
			...(signup ? { name: "Owner" } : {}),
		};
		const input = new Request(request.url, {
			method: "POST",
			headers: incoming,
			body: JSON.stringify(payload),
		});

		const tx = await pool.connect();
		try {
			await tx.query("begin");
			// Check that the credential used for sign-in wasn't superseded while
			// Argon2 ran. Hold the workspace lock only during finalisation.
			const credential =
				"select a.password from account a join \"user\" u on u.id=a.user_id where u.email=$1 and a.provider_id='credential'";
			const before = signup
				? null
				: (await tx.query(credential, [payload.email])).rows[0]?.password;
			const response = await boundAuth(
				tx,
				signup ? "register" : "login",
			).handler(input);
			if (!response.ok) {
				await tx.query("rollback");
				return denied(response.status >= 500 ? 503 : signup ? 409 : 401);
			}
			const data = await response.json();
			if (!data.token || !data.user?.id) throw Error();

			const owner = await scope(tx, data.user.id, true);
			if (
				!owner ||
				(!signup &&
					(!before ||
						before !==
							(await tx.query(credential, [payload.email])).rows[0]?.password))
			) {
				await tx.query("rollback");
				return denied();
			}
			await tx.query("commit");
			const headers = new Headers(response.headers);
			headers.delete("content-length");
			return Response.json({ user: { id: data.user.id } }, { headers });
		} catch (error) {
			await tx.query("rollback");
			throw error;
		} finally {
			tx.release();
		}
	} catch {
		return denied(503);
	}
}
