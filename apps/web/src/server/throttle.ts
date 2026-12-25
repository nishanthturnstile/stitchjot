import { createHmac } from "node:crypto";
import { secret } from "./config";
import type { Pool } from "pg";
export async function allow(pool: Pool, value: string, max: number) {
	const key = createHmac("sha256", secret("auth")).update(value).digest("hex");
	const { rows } = await pool.query(
		`insert into throttle values($1,1,now()) on conflict(key) do update set
 count=case when throttle.starts<now()-interval '1 minute' then 1 else throttle.count+1 end,
 starts=case when throttle.starts<now()-interval '1 minute' then now() else throttle.starts end returning count`,
		[key],
	);
	return rows[0].count <= max;
}

export function source(headers: Headers) {
	return process.env.TRUST_PROXY === "yes"
		? headers.get("x-real-ip")
		: "loopback";
}

export async function sourceAllowed(
	pool: Pool,
	headers: Headers,
	prefix: "security" | "recover",
) {
	const ip = source(headers);
	return !!ip && (await allow(pool, prefix + ":ip:" + ip, 30));
}
