import { test, expect } from "vitest";
import pg from "pg";
import { connection } from "../src/server/config";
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
		).toBe(2);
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
