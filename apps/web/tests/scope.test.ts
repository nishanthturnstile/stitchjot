import { sourceAllowed } from "../src/server/throttle";
import { boundAuth } from "../src/server/transaction";
import {
	change,
	recover,
	summary,
} from "../src/features/access/recovery/store.server";
import { code } from "../src/features/access/recovery/model";

import { test, expect, vi } from "vitest";
import pg from "pg";
import { connection, origin } from "../src/server/config";
import { scoped } from "../src/features/studio/workspace/store.server";
test("scoped transactions, lost reply, forged scope, rollback and concurrent saves", async () => {
	const admin = new pg.Client(connection("stitch_migrate"));
	const pool = new pg.Pool({ ...connection(), max: 1 });
	const race = new pg.Pool({ ...connection(), max: 2 });
	const a = crypto.randomUUID(),
		b = crypto.randomUUID();
	try {
		await admin.connect();
		expect(
			(
				await admin.query(
					"select count(*)::int as n from drizzle.__drizzle_migrations",
				)
			).rows[0].n,
		).toBe(4);
		expect((await admin.query("select 1 from owner")).rowCount).toBe(0);
		for (const id of [a, b]) {
			await admin.query(
				"insert into \"user\"(id,name,email) values($1,'test',$2)",
				[id, id + "@example.test"],
			);
			await admin.query(
				"insert into workspace(id,studio,tailor,onboarded,unit) values($1,'studio','owner',true,'cm')",
				[id],
			);
			await admin.query(
				"insert into owner(actor,workspace) values($1,$1::text::uuid)",
				[id],
			);
		}
		// A fresh owner cannot skip the details step or use the ordinary units write.
		await admin.query(
			"update workspace set studio=null,tailor=null,unit=null,onboarded=false where id=$1",
			[b],
		);
		const skip = { id: crypto.randomUUID(), unit: "cm" as const, version: 0 };
		expect(await scoped(pool, b, skip)).toMatchObject({ status: "conflict" });
		expect(
			await scoped(pool, b, { ...skip, action: "complete" }),
		).toMatchObject({ status: "conflict" });
		const profile = {
			action: "profile" as const,
			id: crypto.randomUUID(),
			studio: "Tailor Studio",
			tailor: "Test Owner",
			version: 0,
		};
		expect(await scoped(pool, b, profile)).toMatchObject({
			status: "saved",
			committed: 1,
		});
		expect(await scoped(pool, b, profile)).toMatchObject({
			status: "saved",
			committed: 1,
		});
		expect(
			await scoped(pool, b, { ...profile, studio: "Other" }),
		).toMatchObject({ status: "conflict" });
		expect(
			await scoped(pool, b, { ...skip, version: 1, action: "complete" }),
		).toMatchObject({ status: "saved", current: { onboarded: true } });
		expect(await scoped(pool, a, profile.id)).toMatchObject({
			status: "missing",
			current: { version: 0 },
		});
		const input = { version: 0, id: crypto.randomUUID(), unit: "in" as const };
		expect(await scoped(pool, "unmapped", input)).toEqual({ status: "denied" });
		expect(await scoped(pool, a, input)).toMatchObject({
			status: "saved",
			committed: 1,
		});
		expect(await scoped(pool, b, input.id)).toMatchObject({
			status: "missing",
			current: { unit: "cm", version: 2 },
		});
		expect(await scoped(pool, a, input)).toMatchObject({
			status: "saved",
			committed: 1,
		});
		expect(await scoped(pool, a, { ...input, unit: "cm" })).toMatchObject({
			status: "conflict",
		});
		expect((await pool.query("select * from workspace")).rowCount).toBe(0);
		await pool.query("begin");
		await pool.query(
			"select set_config('app.actor',$1,true),set_config('app.workspace',$2,true)",
			[b, a],
		);
		for (const sql of [
			"select * from workspace",
			"select * from receipt",
			"update workspace set unit='cm'",
		])
			expect((await pool.query(sql)).rowCount).toBe(0);
		await pool.query("rollback");
		expect((await pool.query("select * from owner")).rowCount).toBe(0);
		const statuses = await Promise.all(
			[1, 2].map(() =>
				scoped(race, a, { ...input, id: crypto.randomUUID(), version: 1 }),
			),
		);
		expect(statuses.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		expect(await scoped(pool, a, input)).toMatchObject({
			status: "saved",
			committed: 1,
			current: { version: 2 },
		});
		await admin.query("update owner set active=false where actor=$1", [a]);
		expect(await scoped(pool, a)).toEqual({ status: "denied" });
	} finally {
		await Promise.all([pool.end(), race.end(), admin.end()]);
	}
});

test("R02–R09 security receipts, scoped revocation, atomic reset and rotation", async () => {
	const pool = new pg.Pool({ ...connection(), max: 3 });
	const admin = new pg.Client(connection("stitch_migrate"));
	const password = crypto.randomUUID();
	const email = crypto.randomUUID() + "@example.test";
	async function register(address: string) {
		const tx = await pool.connect();
		try {
			const { user } = await boundAuth(tx, "register").api.signUpEmail({
				body: { email: address, password, name: "Owner" },
			});
			const row = (
				await tx.query("select id from session where user_id=$1", [user.id])
			).rows[0];
			return { actor: user.id, session: row.id as string };
		} finally {
			tx.release();
		}
	}
	try {
		await admin.connect();
		const a = await register(email),
			b = await register(crypto.randomUUID() + "@example.test");
		const generate = {
			id: crypto.randomUUID(),
			version: 0,
			password,
			action: { kind: "generate" as const },
		};
		expect(
			(await change(pool, { ...a, session: b.session }, generate)).status,
		).toBe("denied");
		expect(
			(await change(pool, a, { ...generate, password: crypto.randomUUID() }))
				.status,
		).toBe("invalid");
		const first = await change(pool, a, generate);
		if (first.status !== "changed" || !first.codes)
			throw Error("Missing sheet");
		expect(await summary(pool, a, generate.id)).toMatchObject({
			receipt: true,
		});
		expect(await summary(pool, b, generate.id)).toMatchObject({
			receipt: false,
		});
		expect(await change(pool, a, generate)).toEqual({ status: "recorded" });
		expect(
			(await change(pool, a, { ...generate, id: crypto.randomUUID() })).status,
		).toBe("conflict");
		expect(
			(
				await change(pool, a, {
					...generate,
					version: 1,
					id: crypto.randomUUID(),
					action: { kind: "remove", target: b.session },
				})
			).status,
		).toBe("invalid");
		expect((await summary(pool, b)).status).toBe("ok");
		const next = await change(pool, a, {
			...generate,
			version: 1,
			id: crypto.randomUUID(),
			action: { kind: "replace" },
		});
		if (next.status !== "changed" || !next.codes)
			throw Error("Missing replacement");
		const current = async (marker: string | null) =>
			(await pool.query("select public.current_sheet($1) as active", [marker]))
				.rows[0].active;
		expect(await current(first.generation)).toBe(false);
		expect(await current(next.generation)).toBe(true);
		const updated = crypto.randomUUID();
		const input = {
			email,
			code: code.parse(next.codes[0]),
			password: updated,
			confirmation: updated,
		};
		expect(
			(await recover(pool, { ...input, code: code.parse(first.codes[0]) }))
				.status,
		).toBe("invalid");
		expect((await pool.query("select * from recovery_code")).rowCount).toBe(0);
		expect(
			(await recover(pool, { ...input, password, confirmation: password }))
				.status,
		).toBe("unchanged");
		const saved = await admin.query(
			"select password from account where user_id=$1",
			[a.actor],
		);
		await admin.query(`create function fail_sheet() returns trigger language plpgsql as $$ begin raise exception 'interrupted'; end $$;
 create trigger interrupt before insert on recovery_code for each row execute function fail_sheet()`);
		try {
			await expect(recover(pool, input)).rejects.toThrow();
		} finally {
			await admin.query(
				"drop trigger interrupt on recovery_code;drop function fail_sheet()",
			);
		}
		expect(
			(
				await admin.query("select password from account where user_id=$1", [
					a.actor,
				])
			).rows[0].password === saved.rows[0].password,
		).toBe(true);
		expect(await summary(pool, a)).toMatchObject({
			status: "ok",
			remaining: 8,
		});
		// R20: pause a real Better Auth login after old-password verification,
		// before its session insert. Only the Nitro pool binding is substituted.
		vi.doMock("../src/server/db", () => ({ pool }));
		const { handle } = await import("../src/server/handler");
		await admin.query(
			"create function hold_login() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(3006); return new; end $$; create trigger hold_login before insert on session for each row execute function hold_login();select pg_advisory_lock(3006)",
		);
		let race: Awaited<ReturnType<typeof recover>>[];
		const pendingLogin = handle(
			new Request(origin() + "/api/auth/sign-in/email", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: origin(),
					"x-real-ip": "192.0.2.55",
				},
				body: JSON.stringify({ email, password }),
			}),
		);
		try {
			await vi.waitFor(
				async () => {
					expect(
						(
							await admin.query(
								"select 1 from pg_locks where locktype='advisory' and objid=3006 and not granted",
							)
						).rowCount,
					).toBe(1);
				},
				{ timeout: 3000 },
			);
			race = await Promise.all([recover(pool, input), recover(pool, input)]);
			expect(race.map((r) => r.status).sort()).toEqual(["changed", "invalid"]);
		} finally {
			await admin.query("select pg_advisory_unlock(3006)");
			await pendingLogin;
			await admin.query(
				"drop trigger hold_login on session;drop function hold_login()",
			);
			vi.doUnmock("../src/server/db");
		}
		const denied = await pendingLogin;
		expect(denied.status).toBe(401);
		expect(denied.headers.has("set-cookie")).toBe(false);
		expect(
			(await pool.query("select 1 from session where user_id=$1", [a.actor]))
				.rowCount,
		).toBe(0);
		expect(await current(next.generation)).toBe(false);
		expect((await summary(pool, a)).status).toBe("denied");
		expect(
			(await recover(pool, { ...input, code: code.parse(next.codes[1]) }))
				.status,
		).toBe("invalid");
		expect((await summary(pool, b)).status).toBe("ok");
		const fresh = race.find((r) => r.status === "changed");
		if (!fresh) throw Error();
		await admin.query(
			"update recovery_code set expires=now()-interval '1 second' where actor=$1",
			[a.actor],
		);
		expect(
			(await recover(pool, { ...input, code: code.parse(fresh.codes[0]) }))
				.status,
		).toBe("invalid");
		await admin.query(
			"update session set expires_at=now()-interval '1 second' where user_id=$1",
			[b.actor],
		);
		expect((await summary(pool, b)).status).toBe("denied");
	} finally {
		await Promise.all([pool.end(), admin.end()]);
	}
}, 30000);

test("R05 concurrent attempts share a trusted source even with forged forwarding headers", async () => {
	const pool = new pg.Pool(connection());
	const previous = process.env.TRUST_PROXY;
	try {
		process.env.TRUST_PROXY = "no";
		const allowed = await Promise.all(
			Array.from({ length: 31 }, (_, i) =>
				sourceAllowed(
					pool,
					new Headers({ "x-real-ip": "192.0.2." + i }),
					"recover",
				),
			),
		);
		expect(allowed.filter(Boolean)).toHaveLength(30);
		process.env.TRUST_PROXY = "yes";
		expect(await sourceAllowed(pool, new Headers(), "recover")).toBe(false);
		expect(
			await sourceAllowed(
				pool,
				new Headers({ "x-real-ip": "192.0.2.1" }),
				"recover",
			),
		).toBe(true);
	} finally {
		if (previous === undefined) delete process.env.TRUST_PROXY;
		else process.env.TRUST_PROXY = previous;
		await pool.end();
	}
});
