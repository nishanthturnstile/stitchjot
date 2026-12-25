import { createHmac } from "node:crypto";
import { credentials, registration } from "../features/access/sign-in/model";
import { drizzle } from "drizzle-orm/node-postgres";
import { identity } from "./identity";
import { origin } from "./config";
import * as schema from "./auth-schema";
import { auth, pool } from "./db";
import { secret } from "./config";
const denied = (status = 401) =>
	Response.json({ message: "Sign-in unavailable" }, { status });
async function allow(value: string, max: number) {
	const key = createHmac("sha256", secret("auth")).update(value).digest("hex");
	const { rows } = await pool.query(
		`insert into throttle values($1,1,now()) on conflict(key) do update set
 count=case when throttle.starts<now()-interval '1 minute' then 1 else throttle.count+1 end,
 starts=case when throttle.starts<now()-interval '1 minute' then now() else throttle.starts end returning count`,
		[key],
	);
	return rows[0].count <= max;
}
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
		const source =
			process.env.TRUST_PROXY === "yes"
				? request.headers.get("x-real-ip")
				: "loopback";
		if (!source || !(await allow("ip:" + source, 60))) return denied(429);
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
		if (!(await allow((signup ? "register:" : "email:") + body.data.email, 12)))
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
		const signedIn = signup ? null : await auth.handler(input);
		if (signedIn && !signedIn.ok)
			return denied(signedIn.status >= 500 ? 503 : 401);
		const tx = await pool.connect();
		try {
			await tx.query("begin");
			// Bind the registration adapter to this connection. No cookie leaves the
			// server until identity, credential, trigger-created studio and session commit.
			const response =
				signedIn ??
				(await identity(
					drizzle(tx),
					schema,
					origin(),
					secret("auth"),
					"register",
				).handler(input));
			if (!response.ok) {
				await tx.query("rollback");
				return denied(response.status >= 500 ? 503 : signup ? 409 : 401);
			}
			const data = await response.json();
			if (!data.token || !data.user?.id) throw Error();
			await tx.query("select set_config('app.actor',$1,true)", [data.user.id]);
			const owner = await tx.query(
				"select 1 from owner where actor=$1 and active",
				[data.user.id],
			);
			if (!owner.rowCount) {
				if (signup) throw Error();
				await tx.query("delete from session where token=$1", [data.token]);
			}
			await tx.query("commit");
			if (!owner.rowCount) return denied();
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
