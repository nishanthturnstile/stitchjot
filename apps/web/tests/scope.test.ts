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
		).toBe(10);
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

import sharp from "sharp";
import {
	clients,
	run,
	type Identity,
} from "../src/features/clients/store.server";
import {
	blank,
	type RequestData,
	type Photo,
} from "../src/features/clients/model";
import {
	attach,
	cleanup,
	fence,
	readable,
} from "../src/features/clients/reference-photo/photo.server";
import { digest } from "../src/server/media/images";
test("C03–16: command replay, session scope, fenced uploads and one visible photo", async () => {
	const admin = new pg.Client(connection("stitch_migrate"));
	const pool = new pg.Pool({ ...connection(), max: 2 });
	const uuid = () => crypto.randomUUID();
	const a = { actor: uuid(), session: uuid() },
		b = { actor: uuid(), session: uuid() };
	const act = (user: Identity, q: RequestData) =>
		run(pool, user, true, (c) => clients(c, q));
	try {
		await admin.connect();
		for (const { actor, session } of [a, b]) {
			await admin.query(
				"insert into \"user\"(id,name,email) values($1,'Test',$2)",
				[actor, actor + "@example.test"],
			);
			await admin.query(
				"insert into workspace(id,studio,tailor,onboarded,unit) values($1,'Test','Test',true,'cm')",
				[actor],
			);
			await admin.query("insert into owner(actor,workspace) values($1,$2)", [
				actor,
				actor,
			]);
			await admin.query(
				"insert into session(id,user_id,token,expires_at,updated_at) values($1,$2,$3,now()+interval '1 hour',now())",
				[session, actor, uuid()],
			);
		}
		const create = {
			op: "save" as const,
			id: null,
			contact: null,
			version: 0,
			command: uuid(),
			details: { ...blank, name: "Meena", phone: "555 4321" },
		};
		const saved = await act(a, create);
		if (saved.status !== "saved") throw Error("Create");
		expect(await act(a, create)).toEqual(saved);
		expect(
			await act(a, {
				...create,
				details: { ...create.details, name: "Someone else" },
			}),
		).toMatchObject({ status: "conflict" });
		expect(await act(b, { op: "open", id: saved.id })).toMatchObject({
			status: "missing",
		});
		expect(await act({ ...a, session: b.session }, create)).toMatchObject({
			status: "denied",
		});
		const child = {
			...create,
			command: uuid(),
			contact: saved.id,
			version: 1,
			details: { ...blank, name: "Priya" },
		};
		expect(await act(b, child)).toMatchObject({ status: "blocked" });
		const wearer = await act(a, child);
		if (wearer.status !== "saved") throw Error("Add wearer");
		await act(a, { ...create, command: uuid() });
		const opened = await act(a, { op: "open", id: wearer.id });
		if (opened.status !== "opened") throw Error("Open wearer");
		expect(opened.record.members).toEqual([
			{ id: saved.id, name: "Meena" },
			{ id: wearer.id, name: "Priya" },
		]);
		const list = await act(a, { op: "find", term: "43 21", archived: false });
		expect(list.status === "found" && list.rows.length).toBe(3);
		// Both contacts have identical names and phone digits. The UUID tie-break
		// must keep their pages stable, and Priya must travel with her own contact.
		for (let i = 0; i < 19; i++)
			await act(a, {
				...create,
				command: uuid(),
				details: { ...create.details, name: "A" + i },
			});
		for (const term of ["", "4321"]) {
			const first = await act(a, {
				op: "find",
				term,
				archived: false,
				page: 0,
			});
			const second = await act(a, {
				op: "find",
				term,
				archived: false,
				page: 1,
			});
			if (first.status !== "found" || second.status !== "found")
				throw Error("Directory");
			expect(first.more).toBe(true);
			expect(second.more).toBe(false);
			expect(first.rows.filter((r) => !r.contact)).toHaveLength(20);
			expect(second.rows.filter((r) => !r.contact)).toHaveLength(1);
			expect(
				new Set([...first.rows, ...second.rows].map((r) => r.id)).size,
			).toBe(22);
			for (const part of [first, second]) {
				expect(part.rows.some((r) => r.id === wearer.id)).toBe(
					part.rows.some((r) => r.id === saved.id),
				);
			}
		}
		expect(
			await act(b, { op: "find", term: "", archived: false }),
		).toMatchObject({ rows: [], more: false });
		expect(
			await act(a, { op: "find", term: "priy", archived: false }),
		).toMatchObject({
			rows: [{ id: saved.id }, { id: wearer.id }],
			more: false,
		});
		const file = await sharp({
			create: { width: 8, height: 8, channels: 3, background: "navy" },
		})
			.jpeg()
			.toBuffer();
		const photo: Photo = {
			command: uuid(),
			op: "photo",
			id: wearer.id,
			capture: true,
			version: 1,
			digest: digest(file),
		};
		const candidates: string[] = [];
		await expect(
			attach(pool, a, photo, file, "image/jpeg", async (f) => {
				candidates.push(f.object);
				expect(await run(pool, a, true, fence)).toEqual([]);
				expect(await attach(pool, a, photo, file, "image/jpeg")).toMatchObject({
					status: "processing",
				});
				throw Error("Interrupted after put");
			}),
		).rejects.toThrow("Interrupted");
		expect(await run(pool, a, true, fence)).toEqual([{ id: candidates[0] }]);
		const success = await attach(
			pool,
			a,
			photo,
			file,
			"image/jpeg",
			async (f) => {
				candidates.push(f.object);
			},
		);
		if (success.status !== "saved") throw Error("Commit");
		expect(
			await attach(pool, a, photo, file, "image/jpeg", async () => {
				throw Error("Duplicate");
			}),
		).toEqual(success);
		expect(await run(pool, a, true, fence)).toEqual([{ id: candidates[0] }]);
		expect(
			await run(pool, b, false, (c) => readable(c, success.id)),
		).toBeUndefined();
		expect(await act(a, { op: "open", id: wearer.id })).toMatchObject({
			record: { photos: [success.id] },
		});
		expect(await act(a, { op: "open", id: saved.id })).toMatchObject({
			record: { photos: [] },
		});
		// A timed-out PUT may become visible *after* a first sweep. Absent
		// objects must stay tracked, and a later retry's successful key is off limits.
		const late = candidates[0]!;
		const objects = new Set([candidates[1]!]);
		const reap = async (key: string) => objects.delete(key);
		await cleanup(pool, a, reap);
		expect(await run(pool, a, true, fence)).toEqual([{ id: late }]);
		objects.add(late);
		await cleanup(pool, b, reap);
		expect(objects.has(late)).toBe(true);
		await cleanup(pool, a, reap);
		expect(objects).toEqual(new Set([candidates[1]]));
		expect(await run(pool, a, true, fence)).toEqual([]);
		const edit = {
			...child,
			id: wearer.id,
			command: uuid(),
			details: { ...child.details, minor: true },
		};
		expect(
			await attach(
				pool,
				a,
				{ ...photo, command: uuid() },
				file,
				"image/jpeg",
				async () => {
					await act(a, edit);
				},
			),
		).toMatchObject({ status: "blocked" });
		expect(
			await run(pool, a, false, (c) => readable(c, success.id)),
		).toBeUndefined();
		expect(await act(a, { ...edit, command: uuid() })).toMatchObject({
			status: "conflict",
		});
		expect(await act(a, edit)).toMatchObject({ status: "saved", version: 2 });
		const delayed = { ...create, command: uuid() };
		await act(a, { op: "check", command: delayed.command, abandon: true });
		expect(await act(a, delayed)).toMatchObject({ status: "abandoned" });
		for (const table of [
			"person",
			"photo_consent",
			"attachment",
			"upload_attempt",
		])
			expect((await pool.query("select * from " + table)).rowCount).toBe(0);
	} finally {
		await Promise.all([pool.end(), admin.end()]);
	}
});

import { orders } from "../src/features/orders/store.server";
import {
	fresh,
	editable,
	requestSchema as orderRequest,
} from "../src/features/orders/model";
import { eligible } from "../src/features/clients/reference-photo/photo.server";
test("B02–03 order lifecycle, scope, fencing, rollback, family and attachment boundaries", async () => {
	const admin = new pg.Client(connection("stitch_migrate"));
	const pool = new pg.Pool({ ...connection(), max: 3 });
	const uuid = () => crypto.randomUUID();
	const a = { actor: uuid(), session: uuid() },
		b = { actor: uuid(), session: uuid() };
	const act = (q: unknown, user: Identity = a) =>
		run(pool, user, true, (c) => orders(c, orderRequest.parse(q)));
	try {
		await admin.connect();
		for (const { actor, session } of [a, b]) {
			await admin.query(
				"insert into \"user\"(id,name,email) values($1,'Test',$2)",
				[actor, actor + "@example.test"],
			);
			await admin.query(
				"insert into workspace(id,studio,tailor,onboarded,unit) values($1,'Test','Test',true,'cm')",
				[actor],
			);
			await admin.query("insert into owner(actor,workspace) values($1,$2)", [
				actor,
				actor,
			]);
			await admin.query(
				"insert into session(id,user_id,token,expires_at,updated_at) values($1,$2,$3,now()+interval '1 hour',now())",
				[session, actor, uuid()],
			);
		}
		async function person(name: string, contact: string | null = null) {
			const result = await run(pool, a, true, (c) =>
				clients(c, {
					op: "save",
					command: uuid(),
					version: contact ? 1 : 0,
					id: null,
					contact,
					details: { ...blank, name, phone: contact ? "" : "555 4321" },
				}),
			);
			if (result.status !== "saved") throw Error("create");
			return result.id;
		}
		const contact = await person("Meena"),
			wearer = await person("Priya", contact),
			other = await person("Other");
		const draft = {
			op: "draft",
			id: null,
			version: 0,
			command: uuid(),
			contact: "",
			booking: "",
			items: [{ ...fresh(), job: "Churidar" }],
		};
		const saved = await act(draft);
		if (saved.status !== "saved") throw Error("draft");
		const { id } = saved;
		const open = { op: "open", id };
		expect(await act(open, b)).toMatchObject({ status: "missing" });
		expect(await act(open, { ...a, session: b.session })).toMatchObject({
			status: "denied",
		});
		const loaded = await act(open);
		if (loaded.status !== "opened") throw Error("draft missing");
		const item = loaded.order.items[0]!.item;
		const details = {
			...draft.items[0],
			item,
			wearer,
			delivery: "2027-01-03",
			notes: "Private",
		};
		const edit = {
			...draft,
			id,
			version: 1,
			command: uuid(),
			contact,
			booking: "2026-12-25",
			items: [details],
		};
		await expect(
			run(pool, a, true, ({ tx, workspace }) =>
				tx.query(
					"insert into work_order(workspace,id,contact,booking,booked,version) values($1,$2,$3,'2026-12-25',now(),1)",
					[workspace, uuid(), contact],
				),
			),
		).rejects.toMatchObject({ code: "23514", constraint: "order_integrity" });
		expect(await act({ ...edit, contact: other })).toMatchObject({
			status: "blocked",
		});
		expect(
			await act(
				{ ...edit, items: [{ ...details, item: null }], id: null, version: 0 },
				b,
			),
		).toMatchObject({
			status: "blocked",
		});
		expect(await act(edit)).toMatchObject({ version: 2 });
		await expect(
			run(pool, a, true, ({ tx, workspace }) =>
				tx.query(
					"update order_item set contact=null,wearer=null where workspace=$1 and order_id=$2",
					[workspace, id],
				),
			),
		).rejects.toMatchObject({ code: "23514", constraint: "order_integrity" });
		await expect(
			run(pool, a, true, ({ tx, workspace }) =>
				tx.query(
					`insert into order_item(workspace,id,order_id,contact,wearer,job,custom,occasion,design,fit,cloth,instructions,notes)
				select workspace,$3,order_id,contact,wearer,job,custom,occasion,design,fit,cloth,instructions,notes
				from order_item where workspace=$1 and order_id=$2`,
					[workspace, id, uuid()],
				),
			),
		).rejects.toMatchObject({
			code: "23505",
			constraint: "item_position",
		});
		const list = { op: "list", filter: "Booked", page: 0 };
		expect(await act(list)).toMatchObject({ rows: [] });
		const hold = {
			op: "hold",
			item,
			id,
			version: 2,
			command: uuid(),
			reason: "Waiting for cloth",
		};
		expect(await act(hold)).toMatchObject({ status: "blocked" });
		const book = { ...edit, op: "book", command: uuid(), version: 2 };
		const [one, two] = await Promise.all([act(book), act(book)]);
		expect(one).toMatchObject({ status: "saved", version: 3 });
		expect(two).toEqual(one);
		for (const assignment of [
			"delivery=null",
			"wearer=null",
			"job=''",
			"trial='2027-01-04'",
		]) {
			await expect(
				run(pool, a, true, ({ tx, workspace }) =>
					tx.query(
						`update order_item set ${assignment} where workspace=$1 and order_id=$2`,
						[workspace, id],
					),
				),
			).rejects.toMatchObject({ code: "23514", constraint: "order_integrity" });
		}
		expect(
			await act({ ...book, op: "update", version: 3, command: uuid() }, b),
		).toMatchObject({ status: "missing" });
		expect(
			await act({ ...book, items: [{ ...details, notes: "Changed" }] }),
		).toMatchObject({ status: "conflict" });
		expect(await act({ ...book, command: uuid() })).toMatchObject({
			status: "conflict",
		});
		expect(await act({ ...edit, version: 3, command: uuid() })).toMatchObject({
			status: "blocked",
		});
		expect(await act({ ...list, wearer: contact })).toMatchObject({ rows: [] });
		expect(await act({ ...list, wearer })).toMatchObject({
			rows: [
				{ id, family: "Meena", items: [{ name: "Priya", job: "Churidar" }] },
			],
		});
		expect(await act({ ...hold, version: 3 })).toMatchObject({ version: 4 });
		expect(await act({ ...hold, version: 4, command: uuid() })).toMatchObject({
			status: "blocked",
		});
		const update = {
			...edit,
			op: "update",
			command: uuid(),
			version: 4,
			items: [{ ...details, cloth: "Customer" }],
		};
		await expect(
			run(pool, a, true, async (c) => {
				await orders(c, orderRequest.parse(update));
				throw Error("forced rollback");
			}),
		).rejects.toThrow("forced rollback");
		expect(
			await act({ op: "check", abandon: false, command: update.command }),
		).toMatchObject({ status: "missing" });
		expect(await act(update)).toMatchObject({ version: 5 });
		const held = await act(open);
		if (held.status !== "opened") throw Error("open");
		expect(held.order).toMatchObject({
			booked: true,
			items: [
				{ hold: hold.reason, cloth: "Customer", delivery: details.delivery },
			],
		});
		expect(held.order.items[0]!.events.map((e) => e.action)).toEqual([
			"update",
			"hold",
			"book",
			"draft",
			"draft",
		]);
		const photo: Photo = {
			op: "photo",
			command: uuid(),
			id: wearer,
			version: 1,
			order: { item: item, version: 5 },
			capture: true,
			digest: "a".repeat(64),
		};
		expect(
			await run(pool, a, false, (c) => eligible(c, photo)),
		).toBeUndefined();
		expect(
			await run(pool, a, false, (c) => eligible(c, { ...photo, id: contact })),
		).toMatchObject({ status: "blocked" });
		const resume = { op: "resume", item, id, version: 5, command: uuid() };
		expect(await act(resume)).toMatchObject({ version: 6 });
		expect(await run(pool, a, false, (c) => eligible(c, photo))).toMatchObject({
			status: "conflict",
		});
		expect(await act({ ...resume, command: uuid(), version: 6 })).toMatchObject(
			{ status: "blocked" },
		);
		expect(await act(book)).toEqual(one);
		expect(await act(open)).toMatchObject({
			order: { items: [{ hold: null }], booked: true, version: 6 },
		});
		// Order search is scoped before pagination. Private notes are never an index.
		for (const term of ["prIy", "mEEn", "43 21", "uridar"]) {
			expect(await act({ ...list, term })).toMatchObject({ rows: [{ id }] });
			expect(await act({ ...list, term }, b)).toMatchObject({ rows: [] });
		}
		for (const term of ["Private", "%", "_"])
			expect(await act({ ...list, term })).toMatchObject({ rows: [] });
		for (let i = 0; i < 21; i++) {
			const result = await act({
				...draft,
				command: uuid(),
				items: [{ ...fresh(), job: "Other service", custom: "Border " + i }],
			});
			expect(result.status).toBe("saved");
		}
		const drafts = { ...list, filter: "Drafts" };
		expect(await act(drafts)).toMatchObject({ more: true });
		expect(await act({ ...drafts, term: "Border 0" })).toMatchObject({
			rows: [{ items: [{ custom: "Border 0" }] }],
			more: false,
		});
		expect(await act({ ...drafts, page: 1 })).toMatchObject({
			rows: [{ items: [{ custom: "Border 0" }] }],
			more: false,
		});
		// F02–05: one family, two wearers and a shared set. Partition a held pair exactly once.
		const blouse = {
			...fresh(contact),
			job: "Saree blouse",
			delivery: details.delivery,
			quantity: 2,
			design: "Short",
		};
		const top = {
			...fresh(wearer),
			job: "Kurti",
			delivery: details.delivery,
			setNo: 1,
		};
		const pant = { ...top, job: "Straight pant" };
		const family = {
			...book,
			id: null,
			version: 0,
			command: uuid(),
			items: [blouse, top, pant],
		};
		expect(
			await act({
				...family,
				items: [blouse, top, { ...pant, wearer: other }],
			}),
		).toMatchObject({ status: "blocked" });
		const committed = await act(family);
		if (committed.status !== "saved") throw Error("family booking");
		const familyId = committed.id;
		async function reopen() {
			const r = await act({ op: "open", id: familyId });
			if (r.status !== "opened") throw Error("reopen family");
			return r.order;
		}
		const first = await reopen();
		const pair = first.items[0]!.item;
		const pause = {
			...hold,
			id: familyId,
			item: pair,
			version: 1,
			command: uuid(),
		};
		expect(await act({ ...pause, item })).toMatchObject({ status: "missing" });
		expect(await act(pause, b)).toMatchObject({ status: "missing" });
		expect(await act(pause)).toMatchObject({ version: 2 });
		const split = {
			op: "split",
			command: uuid(),
			id: familyId,
			item: pair,
			version: 2,
		};
		const heldFamily = await reopen();
		expect(await act(split, b)).toMatchObject({ status: "missing" });
		// A failed commit must undo both piece changes, both events and the
		// receipt. Reusing this command after rollback must still work.
		await expect(
			run(pool, a, true, async (c) => {
				const result = await orders(c, orderRequest.parse(split));
				expect(result.status).toBe("saved");
				throw Error("interrupted split");
			}),
		).rejects.toThrow("interrupted split");
		expect(await reopen()).toEqual(heldFamily);
		const checkSplit = { op: "check", abandon: false, command: split.command };
		expect(await act(checkSplit)).toMatchObject({ status: "missing" });
		const results = await Promise.all([act(split), act(split)]);
		expect(results[0]).toEqual(results[1]);
		expect(results[0]).toMatchObject({ version: 3 });
		expect(await act(checkSplit)).toEqual(results[0]);
		expect(await act(checkSplit, b)).toMatchObject({ status: "missing" });
		const four = await reopen();
		expect(four.items.map((i) => i.quantity)).toEqual([1, 1, 1, 1]);
		// Legacy event types can lack a count. A new split/add always
		// records a positive piece count, including during restore.
		for (const [action, quantity] of [
			["split", null],
			["add", null],
			["split", 0],
			["update", -1],
		]) {
			await expect(
				run(pool, a, true, ({ tx, workspace }) =>
					tx.query(
						"insert into item_event(workspace,item,version,action,quantity) values($1,$2,4,$3,$4)",
						[workspace, pair, action, quantity],
					),
				),
			).rejects.toMatchObject({ code: "23514", constraint: "event_quantity" });
		}
		expect(four.items.map((i) => i.hold)).toEqual([
			hold.reason,
			null,
			null,
			hold.reason,
		]);
		expect(four.items[3]!.events.map((e) => e.action)).toEqual(["split"]);
		expect(four.items.slice(1, 3)).toEqual(first.items.slice(1));
		expect(await act({ ...split, command: uuid(), version: 3 })).toMatchObject({
			status: "blocked",
		});
		expect(await act({ ...split, command: uuid() })).toMatchObject({
			status: "conflict",
		});
		const modify = {
			...editable(four),
			op: "update",
			id: familyId,
			command: uuid(),
			version: 3,
		};
		for (const items of [
			modify.items.slice(1),
			modify.items.map((i, n) => (n ? i : { ...i, item })),
			modify.items.map((i, n) => (n ? i : { ...i, quantity: 2 })),
		]) {
			expect(await act({ ...modify, items })).toMatchObject({
				status: "blocked",
			});
		}
		modify.items[3]!.design = "Long";
		expect(await act(modify)).toMatchObject({ version: 4 });
		const sleeve = await reopen();
		expect(sleeve.items.slice(0, 3)).toEqual(four.items.slice(0, 3));
		expect(sleeve.items[3]!.design).toBe("Long");
		modify.items[2]!.delivery = "2027-01-08";
		expect(await act({ ...modify, command: uuid(), version: 4 })).toMatchObject(
			{ version: 5 },
		);
		const delayed = await reopen();
		expect(delayed.items.filter((_, n) => n !== 2)).toEqual(
			sleeve.items.filter((_, n) => n !== 2),
		);
		expect(delayed.items[2]!.delivery).toBe("2027-01-08");
		expect(
			await act({ ...list, term: "pant", filter: "On hold" }),
		).toMatchObject({ rows: [{ id: familyId, items: [{}, {}, {}, {}] }] });
		expect(await act({ ...list, term: "pant", wearer })).toMatchObject({
			rows: [
				{
					id: familyId,
					items: [
						{ position: 2, job: "Kurti" },
						{ position: 3, job: "Straight pant" },
					],
				},
			],
		});
		expect(await act({ ...list, term: "pant", wearer: contact })).toMatchObject(
			{ rows: [] },
		);
		for (const [assignment, constraint] of [
			["quantity=0", "item_count"],
			["quantity=2", "item_count"],
			["set_no=-1", "item_count"],
			["delivery=null", "order_integrity"],
			["trial='2027-02-01'", "order_integrity"],
			["wearer=null", "order_integrity"],
			["job=''", "order_integrity"],
			["set_no=null", "order_integrity"],
		]) {
			await expect(
				run(pool, a, true, ({ tx, workspace }) =>
					tx.query(
						`update order_item set ${assignment} where workspace=$1 and order_id=$2 and position=2`,
						[workspace, familyId],
					),
				),
			).rejects.toMatchObject({ code: "23514", constraint });
		}
		expect(await act(split)).toEqual(results[0]);
		const stopped = { ...draft, command: uuid() };
		await act({ op: "check", abandon: true, command: stopped.command });
		expect(await act(stopped)).toMatchObject({ status: "abandoned" });
		await run(pool, a, true, (c) =>
			clients(c, {
				op: "archive",
				id: contact,
				version: 1,
				command: uuid(),
				archived: true,
			}),
		);
		expect(
			await act({
				...book,
				items: [{ ...details, item: null }],
				id: null,
				version: 0,
				command: uuid(),
			}),
		).toMatchObject({ status: "blocked" });
		expect(await act(open)).toMatchObject({ order: { archived: true } });
		for (const table of ["work_order", "order_item", "item_event"])
			expect((await pool.query("select * from " + table)).rowCount).toBe(0);
	} finally {
		await Promise.all([pool.end(), admin.end()]);
	}
});

import { pricingLabel, type Quote } from "../src/features/orders/quote/pricing";
const pricingTest = test.extend("studio", async ({ onTestFinished }) => {
	const admin = new pg.Client(connection("stitch_migrate"));
	const pool = new pg.Pool({ ...connection(), max: 3 });
	const uuid = () => crypto.randomUUID();
	const a = { actor: uuid(), session: uuid() },
		b = { actor: uuid(), session: uuid() };
	const act = (q: unknown, user: Identity = a) =>
		run(pool, user, true, (c) => orders(c, orderRequest.parse(q)));
	onTestFinished(async () => {
		await Promise.all([pool.end(), admin.end()]);
	});
	await admin.connect();
	for (const { actor, session } of [a, b]) {
		await admin.query(
			"insert into \"user\"(id,name,email) values($1,'Test',$2)",
			[actor, actor + "@example.test"],
		);
		await admin.query(
			"insert into workspace(id,studio,tailor,onboarded,unit) values($1,'Test','Test',true,'cm')",
			[actor],
		);
		await admin.query("insert into owner(actor,workspace) values($1,$2)", [
			actor,
			actor,
		]);
		await admin.query(
			"insert into session(id,user_id,token,expires_at,updated_at) values($1,$2,$3,now()+interval '1 hour',now())",
			[session, actor, uuid()],
		);
	}
	async function person(name: string, contact: string | null = null) {
		const result = await run(pool, a, true, (c) =>
			clients(c, {
				op: "save",
				command: uuid(),
				version: contact ? 1 : 0,
				id: null,
				contact,
				details: { ...blank, name, phone: contact ? "" : "555 4321" },
			}),
		);
		if (result.status !== "saved") throw Error("create");
		return result.id;
	}
	const contact = await person("Meena"),
		wearer = await person("Priya", contact);

	const items = [
		{ ...fresh(contact), job: "Saree blouse", quantity: 2 },
		{ ...fresh(wearer), job: "Kurti", setNo: 1 },
		{ ...fresh(wearer), job: "Straight pant", setNo: 1 },
	].map((i) => ({ ...i, delivery: "2027-01-01" }));
	const book = {
		op: "book",
		command: uuid(),
		contact,
		booking: "2026-12-26",
		id: null,
		version: 0,
		items,
	};
	const create = async (data: unknown) => {
		const result = await act(data);
		if (result.status !== "saved") throw Error(result.status);
		return result.id;
	};
	const id = await create({ ...book, op: "draft" });
	async function open(key = id) {
		const r = await act({ op: "open", id: key });
		if (r.status !== "opened") throw Error(r.status);
		return r.order;
	}
	const initial = await open();
	expect(initial.prices).toEqual([]);
	expect(initial.items.map((i) => i.agreed)).toEqual([null, null, null]);
	const [pair, kurti, pant] = initial.items.map((i) => i.item) as [
		string,
		string,
		string,
	];
	const rate = {
		category: "Stitching" as const,
		description: "Blouse",
		rate: "600",
		unit: "piece",
	};
	const usual = { op: "rate", rate, id: null, version: 0, command: uuid() };

	const line = {
		...rate,
		supplier: "" as const,
		quantity: "2",
		override: "",
	};
	const price: Quote = {
		extraFor: null,
		replaces: null,
		shares: [{ item: pair, amount: "" }],
		lines: [line],
		final: "",
		discount: "",
		reason: "",
	};
	return {
		admin,
		pool,
		uuid,
		a,
		b,
		act,
		create,
		open,
		initial,
		book,
		items,
		id,
		contact,
		wearer,
		pair,
		kurti,
		pant,
		usual,
		line,
		price,
	};
});

pricingTest(
	"Q03–09 pricing scope, replay, concurrency, split conservation and immutable history",
	async ({ studio }) => {
		const {
			pool,
			uuid,
			a,
			b,
			act,
			create,
			open,
			book,
			items,
			id,
			wearer,
			pair,
			kurti,
			pant,
			usual,
			line,
			price,
		} = studio;
		const rate = usual.rate;
		const rateId = await create(usual);
		expect(await create(usual)).toBe(rateId);
		expect(await act({ op: "rates" }, b)).toMatchObject({ rates: [] });
		expect(
			await act({ ...usual, id: rateId, version: 1, command: uuid() }, b),
		).toMatchObject({ status: "conflict" });
		const draft = {
			op: "estimate",
			command: uuid(),
			id,
			version: 1,
			quote: { ...price, lines: [{ ...line, rate: "" }] },
		};
		expect(await act({ ...draft, op: "confirm", quote: price })).toMatchObject({
			status: "blocked",
		});
		expect(await act(draft)).toMatchObject({ version: 2 });
		const estimate = await open();
		expect(estimate.prices[0]?.total).toBeNull();
		expect(estimate.prices[0]?.quote.lines[0]?.rate).toBe("");
		expect(
			await act({
				...book,
				id,
				command: uuid(),
				version: 2,
				...editable(estimate),
			}),
		).toMatchObject({ version: 3 });
		const confirm = {
			op: "confirm",
			command: uuid(),
			id,
			version: 3,
			quote: { ...price, replaces: estimate.prices[0]!.id },
		};
		expect(await act(confirm, b)).toMatchObject({ status: "missing" });
		expect(await act(confirm, { ...a, session: b.session })).toMatchObject({
			status: "denied",
		});
		expect(
			await act({
				...confirm,
				quote: { ...confirm.quote, lines: [{ ...line, rate: "-1" }] },
			}),
		).toMatchObject({ status: "blocked" });
		// A failed last insert must not consume a receipt or replace the estimate.
		await expect(
			run(pool, a, true, async (c) => {
				const saved = await orders(c, orderRequest.parse(confirm));
				expect(saved.status).toBe("saved");
				throw Error("rollback agreement");
			}),
		).rejects.toThrow("rollback agreement");
		expect((await open()).prices).toEqual(estimate.prices);
		expect(
			await act({ op: "check", command: confirm.command, abandon: false }),
		).toMatchObject({ status: "missing" });
		const win = await Promise.all([act(confirm), act(confirm)]);
		expect(win[0]).toMatchObject({ version: 4 });
		expect(win[0]).toEqual(win[1]);
		expect(await act({ ...confirm, quote: price })).toMatchObject({
			status: "conflict",
		});
		expect(
			await act({ ...confirm, command: uuid(), version: 4, quote: price }),
		).toMatchObject({ status: "blocked" });
		const suit = {
			...price,
			lines: [{ ...line, quantity: "1", unit: "set", rate: "1000" }],
			shares: [
				{ item: kurti, amount: "650" },
				{ item: pant, amount: "350" },
			],
		};
		const agree = { ...confirm, version: 4, command: uuid(), quote: suit };
		for (const shares of [
			[{ item: kurti, amount: "649" }, suit.shares[1]],
			[{ item: pair, amount: "650" }, suit.shares[1]],
			[{ item: uuid(), amount: "650" }, suit.shares[1]],
			[suit.shares[0], suit.shares[0]],
		])
			expect(await act({ ...agree, quote: { ...suit, shares } })).toMatchObject(
				{ status: "blocked" },
			);
		const race = await Promise.all([
			act(agree),
			act({ ...agree, command: uuid() }),
		]);
		expect(race.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		const family = await open();
		expect(family.items.map((i) => i.agreed)).toEqual([
			"120000",
			"65000",
			"35000",
		]);
		expect(pricingLabel(family.items)).toBe("Agreed ₹2,200");
		expect(
			await act({
				...agree,
				command: uuid(),
				version: 5,
				quote: { ...price, shares: [{ item: pant, amount: "" }] },
			}),
		).toMatchObject({ status: "blocked" });
		const list = { op: "list", filter: "All", page: 0, wearer };
		const result = await act(list);
		if (result.status !== "listed") throw Error();
		expect(pricingLabel(result.rows[0]!.items)).toBe("Agreed ₹1,000");
		const changeRate = {
			...usual,
			command: uuid(),
			id: rateId,
			version: 1,
			rate: { ...rate, rate: "750" },
		};
		expect(await act(changeRate)).toMatchObject({ version: 2 });
		expect(await act({ ...changeRate, command: uuid() })).toMatchObject({
			status: "conflict",
		});
		expect(await act({ op: "rates" })).toMatchObject({
			rates: [{ rate: "750" }],
		});
		expect((await open()).prices).toEqual(family.prices);
		const update = {
			op: "update",
			id,
			version: 5,
			command: uuid(),
			...editable(family),
		};
		expect(
			await act({
				...update,
				items: update.items.map((i) => ({ ...i, setNo: null })),
			}),
		).toMatchObject({ status: "blocked" });
		const copy = { ...update.items[0]!, quantity: 1, item: null };
		expect(
			await act({ ...update, items: [...update.items, copy] }),
		).toMatchObject({ version: 6 });
		expect((await open()).items[3]?.agreed).toBeNull();
		const copied = (await open()).items[3]!.item;
		const addition = {
			...confirm,
			version: 6,
			command: uuid(),
			quote: {
				...price,
				lines: [{ ...line, quantity: "1", rate: "750" }],
				shares: [{ item: copied, amount: "" }],
			},
		};
		expect(await act(addition)).toMatchObject({ version: 7 });
		const extended = await open();
		expect(extended.prices[2]).toMatchObject({ added: true, total: "75000" });
		expect(pricingLabel(extended.items)).toBe("Agreed ₹2,950");
		expect(extended.prices.slice(0, 2)).toEqual(family.prices);
		await expect(
			run(pool, a, true, (c) =>
				c.tx.query(
					"update order_item set set_no=null where workspace=$1 and order_id=$2",
					[c.workspace, id],
				),
			),
		).rejects.toMatchObject({ code: "23514" });
		// Even a correctly scoped direct insert with the right price and references
		// cannot charge the same item under another base agreement.
		await expect(
			run(pool, a, true, async (c) => {
				const args = [c.workspace, id, uuid()];
				await c.tx.query(
					"insert into price_quote(workspace,order_id,id,version,state,added,reason,total) values($1,$2,$3,8,'confirmed',false,'',100)",
					args,
				);
				await c.tx.query(
					"insert into price_line(workspace,order_id,quote,position,category,description,supplier,unit,thousandths,rate,amount) values($1,$2,$3,1,'Stitching','','','piece',1000,100,100)",
					args,
				);
				await c.tx.query(
					"insert into price_allocation(workspace,order_id,quote,version,id,item,wearer,quantity,amount) values($1,$2,$3,8,gen_random_uuid(),$4,$5,1,100)",
					[...args, pant, wearer],
				);
				await c.tx.query(
					"update work_order set version=8 where workspace=$1 and id=$2",
					[c.workspace, id],
				);
			}),
		).rejects.toMatchObject({ code: "23514" });
		expect(await open()).toEqual(extended);
		const triple = await create({
			...book,
			command: uuid(),
			items: [{ ...items[0], quantity: 3 }],
		});
		const item = (await open(triple)).items[0]!.item;
		const three = {
			...confirm,
			id: triple,
			version: 1,
			command: uuid(),
			quote: {
				...price,
				lines: [{ ...line, quantity: "3", override: "1000" }],
				shares: [{ item, amount: "" }],
			},
		};
		expect(await act(three)).toMatchObject({ version: 2 });
		const original = (await open(triple)).prices[0]!;
		const extra = {
			...three,
			version: 2,
			command: uuid(),
			quote: {
				...three.quote,
				extraFor: original.id,
				lines: [
					{ ...line, description: "Gold piping", quantity: "1", rate: "50" },
				],
			},
		};
		expect(
			await act({
				...extra,
				quote: { ...extra.quote, extraFor: family.prices[0]!.id },
			}),
		).toMatchObject({ status: "blocked" });
		expect(await act(extra)).toMatchObject({ version: 3 });
		const withExtra = await open(triple);
		expect(withExtra.prices[0]).toEqual(original);
		expect(withExtra.prices[1]?.added).toBe(true);
		expect(withExtra.items[0]?.agreed).toBe("105000");
		const split = {
			op: "split",
			command: uuid(),
			version: 3,
			item,
			id: triple,
		};
		await expect(
			run(pool, a, true, async (c) => {
				await orders(c, orderRequest.parse(split));
				throw Error("rollback");
			}),
		).rejects.toThrow("rollback");
		expect(await open(triple)).toEqual(withExtra);
		const splits = await Promise.all([act(split), act(split)]);
		expect(splits[0]).toEqual(splits[1]);
		expect(await act({ ...split, command: uuid(), version: 4 })).toMatchObject({
			version: 5,
		});
		expect(await act(split)).toEqual(splits[0]);
		expect(await act(three)).toMatchObject({ version: 2 });
		const done = await open(triple);
		expect(done.items.map((i) => i.quantity)).toEqual([1, 1, 1]);
		expect(pricingLabel(done.items)).toBe("Agreed ₹1,050");
		const shares = done.prices[0]!.allocations;
		expect(shares).toHaveLength(5);
		expect(shares[0]).toEqual({ ...original.allocations[0], active: false });
		expect(
			shares
				.filter((s) => s.active)
				.map((s) => s.amount)
				.sort(),
		).toEqual(["33333", "33333", "33334"]);
		// PostgreSQL numeric division can round at this scale before floor().
		// Verify exact agreement with the bigint calculator through readback.
		const boundary = await create({
			...book,
			command: uuid(),
			items: [{ ...items[0], quantity: 1 }],
		});
		const boundaryItem = (await open(boundary)).items[0]!.item;
		await create({
			...three,
			command: uuid(),
			id: boundary,
			quote: {
				...price,
				shares: [{ item: boundaryItem, amount: "" }],
				lines: [
					{ ...line, quantity: "1", rate: "92233720368547758.06" },
					{ ...line, quantity: "0.005", rate: "1" },
				],
			},
		});
		const maximum = await open(boundary);
		expect(maximum.items[0]?.agreed).toBe("9223372036854775807");
		// Go through the runtime database role independently of the order API.
		// None of these writes may change the work or reopen a sealed breakdown.
		for (const statement of [
			"update order_item set job='Kurti' where workspace=$1 and order_id=$2",
			"update order_item set custom='Different work' where workspace=$1 and order_id=$2",
			"update work_order set booked=null where workspace=$1 and id=$2",
			"update work_order set version=1 where workspace=$1 and id=$2",
		]) {
			await expect
				.soft(
					run(pool, a, true, async ({ tx, workspace }) => {
						await tx.query(statement, [workspace, boundary]);
						if (statement.includes("version=1")) {
							await tx.query(
								`insert into price_line select workspace,order_id,quote,3,category,description,supplier,unit,thousandths,rate,override,amount
							 from price_line where workspace=$1 and order_id=$2 and position=2`,
								[workspace, boundary],
							);
							await tx.query(
								"update work_order set version=2 where workspace=$1 and id=$2",
								[workspace, boundary],
							);
						}
						await tx.query("set constraints all immediate");
						throw Error("Database accepted: " + statement);
					}),
				)
				.rejects.toMatchObject({ code: "23514" });
		}
		expect(maximum.prices[0]?.quote.lines[0]?.rate).toBe(
			"92233720368547758.06",
		);
		expect(maximum.prices[0]?.quote.lines[1]?.quantity).toBe("0.005");
		for (const table of [
			"price_line",
			"price_allocation",
			"price_quote",
			"usual_rate",
			"current_share",
			"current_quote",
		]) {
			expect((await pool.query("select * from " + table)).rowCount).toBe(0);
			expect(
				await run(
					pool,
					b,
					false,
					async (c) => (await c.tx.query("select * from " + table)).rowCount,
				),
			).toBe(0);
		}
		await expect(
			run(pool, a, true, (c) => c.tx.query("update price_quote set total=0")),
		).rejects.toMatchObject({ code: "42501" });
		await expect(
			run(pool, a, true, (c) =>
				c.tx.query(
					"insert into price_line select workspace,order_id,quote,50,category,description,supplier,unit,thousandths,rate,override,amount from price_line limit 1",
				),
			),
		).rejects.toMatchObject({ code: "23514" });
	},
	20000,
);

// Use literal paise from the worked examples. Read base tables independently
// of the application snapshots, leaf views and UI formatting.
pricingTest(
	"Q01–03 raw prices, discount, supplies, line rounding and all categories",
	async ({ studio }) => {
		const { admin, uuid, act, create, open, book, items, price, line } = studio;
		const id = await create({
			...book,
			command: uuid(),
			items: [
				{ ...items[0], quantity: 1 },
				{ ...items[1], job: "Saree fall", setNo: null },
				{ ...items[2], setNo: null },
			],
		});
		const [first, second, third] = (await open(id)).items.map((i) => i.item);
		const one = { ...line, quantity: "1" };
		const charges = [
			one,
			{ ...one, category: "Lining", supplier: "Tailor", rate: "150" },
		];
		const negotiated = {
			...price,
			shares: [{ item: first, amount: "" }],
			lines: charges,
			discount: "50",
		};
		const common = { id, op: "confirm", version: 1, command: uuid() };
		expect(
			await act({ ...common, op: "estimate", quote: negotiated }),
		).toMatchObject({ version: 2 });
		const estimate = (await open(id)).prices[0]!;
		await create({
			...common,
			version: 2,
			command: uuid(),
			quote: {
				...negotiated,
				replaces: estimate.id,
				final: "675",
				reason: "Festival",
			},
		});
		const half = { ...one, quantity: "0.5", rate: "0.01" };
		await create({
			...common,
			version: 3,
			command: uuid(),
			quote: {
				...price,
				shares: [{ item: second, amount: "" }],
				lines: [half, half],
			},
		});
		await create({
			...common,
			version: 4,
			command: uuid(),
			quote: {
				...price,
				shares: [{ item: third, amount: "" }],
				lines: [
					{ ...one, category: "Fabric", supplier: "Customer", rate: "" },
					{ ...one, category: "Padding", supplier: "Tailor", rate: "35" },
					{
						...half,
						category: "Accessories and decoration",
						supplier: "Tailor",
						quantity: "0.499",
					},
					{
						...one,
						category: "Customisation and alteration",
						rate: "100.25",
						quantity: "1.125",
					},
					{
						...one,
						category: "Other charges",
						rate: "18.15",
						quantity: "5",
						override: "11.12",
					},
				],
			},
		});
		const persisted = await admin.query(
			`select q.state,q.discount,q.final,q.total,
	array(select amount::text from price_line where quote=q.id order by position) as lines,
	array(select amount::text from price_allocation where quote=q.id) as shares
	from price_quote q where q.order_id=$1 order by q.version`,
			[id],
		);
		expect(persisted.rows).toEqual([
			{
				state: "estimate",
				discount: "5000",
				final: null,
				total: "70000",
				lines: ["60000", "15000"],
				shares: ["70000"],
			},
			{
				state: "confirmed",
				discount: "5000",
				final: "67500",
				total: "67500",
				lines: ["60000", "15000"],
				shares: ["67500"],
			},
			{
				state: "confirmed",
				discount: null,
				final: null,
				total: "2",
				lines: ["1", "1"],
				shares: ["2"],
			},
			{
				state: "confirmed",
				discount: null,
				final: null,
				total: "15890",
				lines: ["0", "3500", "0", "11278", "1112"],
				shares: ["15890"],
			},
		]);
		expect((await open(id)).items.map((i) => i.agreed)).toEqual([
			"67500",
			"2",
			"15890",
		]);
	},
);

pricingTest(
	"Q06–08 split added work before price, conserve allocations on repeated splits and serialize competing changes",
	async ({ studio }) => {
		const { admin, uuid, act, create, open, book, items, price, line } = studio;
		const id = await create({ ...book, command: uuid(), items: [items[0]] });
		const single = await open(id);
		const original = single.items[0]!.item;
		const extra = { ...items[0], quantity: 2 };
		await create({
			op: "update",
			id,
			...editable(single),
			items: [...editable(single).items, extra],
			version: 1,
			command: uuid(),
		});
		const added = (await open(id)).items[1]!.item;
		await create({ op: "split", id, command: uuid(), item: added, version: 2 });
		const child = (await open(id)).items[2]!.item;
		const quote = {
			...price,
			shares: [{ item: child, amount: "" }],
			lines: [{ ...line, quantity: "1" }],
		};
		await create({ op: "confirm", id, command: uuid(), version: 3, quote });
		expect((await open(id)).prices[0]).toMatchObject({
			added: true,
			total: "60000",
		});
		for (const op of ["split", "update"]) {
			const key = await create({
				...book,
				command: uuid(),
				items: [{ ...items[0], quantity: 3 }],
			});
			const before = await open(key);
			const item = before.items[0]!.item;
			const other =
				op === "split"
					? { op, id: key, version: 1, item, command: uuid() }
					: {
							op,
							id: key,
							version: 1,
							command: uuid(),
							...editable(before),
							items: [{ ...editable(before).items[0], design: "Long sleeves" }],
						};
			const confirm = {
				op: "confirm",
				id: key,
				version: 1,
				command: uuid(),
				quote: {
					...price,
					lines: [{ ...line, quantity: "3", override: "1000" }],
					shares: [{ item, amount: "" }],
				},
			};
			const race = await Promise.all([act(confirm), act(other)]);
			expect(race.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
			const after = await open(key);
			expect(after.version).toBe(2);
			expect(after.prices.length).toBe(race[0]!.status === "saved" ? 1 : 0);
			expect(after.items.map((i) => i.quantity)).toEqual(
				race[1]!.status === "saved" && op === "split" ? [2, 1] : [3],
			);
			expect(after.items[0]!.design).toBe(
				race[1]!.status === "saved" && op === "update" ? "Long sleeves" : "",
			);
		}
		const triple = await create({
			...book,
			command: uuid(),
			items: [{ ...items[0], quantity: 3 }],
		});
		const item = (await open(triple)).items[0]!.item;
		const command = {
			op: "confirm",
			id: triple,
			command: uuid(),
			version: 1,
			quote: {
				...price,
				lines: [{ ...line, quantity: "3", override: "1000" }],
				shares: [{ item, amount: "" }],
			},
		};
		expect(
			await act({
				...command,
				quote: { ...command.quote, shares: [{ item: original, amount: "" }] },
			}),
		).toMatchObject({ status: "blocked" });
		await create(command);
		for (const version of [2, 3]) {
			const split = { op: "split", command: uuid(), item, id: triple, version };
			const result = await act(split);
			expect(result).toMatchObject({ version: version + 1 });
			expect(await act(split)).toEqual(result);
		}
		expect((await open(triple)).items.map((i) => i.agreed)).toEqual([
			"33334",
			"33333",
			"33333",
		]);
		const history = await admin.query(
			`select a.amount,a.quantity,i.position,a.version,
	p.amount as previous from price_allocation a join order_item i on i.id=a.item
	left join price_allocation p on p.id=a.parent where a.order_id=$1 order by a.version,i.position`,
			[triple],
		);
		expect(history.rows).toEqual([
			{
				amount: "100000",
				quantity: 3,
				position: 1,
				version: 2,
				previous: null,
			},
			{
				amount: "66667",
				quantity: 2,
				position: 1,
				version: 3,
				previous: "100000",
			},
			{
				amount: "33333",
				quantity: 1,
				position: 2,
				version: 3,
				previous: "100000",
			},
			{
				amount: "33334",
				quantity: 1,
				position: 1,
				version: 4,
				previous: "66667",
			},
			{
				amount: "33333",
				quantity: 1,
				position: 3,
				version: 4,
				previous: "66667",
			},
		]);
	},
);

pricingTest(
	"Q09 invalid requests and forged breakdowns fail without allocating money",
	async ({ studio }) => {
		const {
			uuid,
			act,
			create,
			open,
			book,
			items,
			price,
			line,
			pool,
			a,
			b,
			contact,
		} = studio;
		const id = await create({ ...book, command: uuid(), items: [items[0]] });
		const before = await open(id);
		const item = before.items[0]!.item;
		const quote = { ...price, shares: [{ item, amount: "" }] };
		const attempt = { op: "confirm", command: uuid(), id, version: 1 };
		const fabric = {
			...line,
			category: "Fabric",
			supplier: "Customer",
			rate: "",
		};
		const foreign = await act(
			{ ...book, op: "draft", contact: "", command: uuid(), items: [fresh()] },
			b,
		);
		if (foreign.status !== "saved") throw Error(foreign.status);
		const wrong = await act({ op: "open", id: foreign.id }, b);
		if (wrong.status !== "opened") throw Error(wrong.status);
		for (const changes of [
			{
				lines: [fabric],
				final: "5",
				reason: "Customer is supplying the cloth",
			},
			{ lines: [{ ...fabric, override: "20" }] },
			{ lines: [{ ...line, category: "Lining" }] },
			{ discount: "1200.01" },
			{ discount: "-1" },
			{ final: "1100", reason: "\t  " },
			{ shares: [{ item: wrong.order.items[0]!.item, amount: "" }] },
			...[
				{ quantity: "0" },
				{ quantity: "-1" },
				{ quantity: "1.0001" },
				{ quantity: "2147483.648" },
				{ rate: "NaN" },
				{ rate: "Infinity" },
				{ rate: "-1" },
				{ rate: "10,25" },
				{ rate: "1.111" },
				{ rate: "92233720368547758.08" },
				{ rate: "92233720368547758.07", override: "1" },
			].map((invalid) => ({ lines: [{ ...line, ...invalid }] })),
		]) {
			expect(
				await act({ ...attempt, quote: { ...quote, ...changes } }),
			).toMatchObject({ status: "blocked" });
		}
		for (const changed of [
			{ total: "1" },
			{ lines: [{ ...line, amount: "1" }] },
			{ lines: [{ ...line, rate: Infinity }] },
		]) {
			expect(
				orderRequest.safeParse({ ...attempt, quote: { ...quote, ...changed } })
					.success,
			).toBe(false);
		}
		// Attempt the same classes of invalid records directly under RLS. The
		// prices and allocation must also agree for an estimate with a stated total.
		for (const [state, total, rate, override, amount, share] of [
			["estimate", 101, 100, null, 100, 101],
			["estimate", 100, 100, null, 100, 99],
			["confirmed", 100, 100, null, 100, 99],
			["confirmed", 100, 100, null, 99, 100],
			["confirmed", 100, "9223372036854775807", 100, 100, 100],
		] as const) {
			await expect(
				run(pool, a, true, async ({ workspace, tx }) => {
					const args = [workspace, id, uuid()];
					await tx.query(
						"insert into price_quote(workspace,order_id,id,version,state,added,reason,total) values($1,$2,$3,2,$4,false,'',$5)",
						[...args, state, total],
					);
					await tx.query(
						"insert into price_line(workspace,order_id,quote,position,category,description,supplier,unit,thousandths,rate,override,amount) values($1,$2,$3,1,'Stitching','','','piece',$4,$5,$6,$7)",
						[...args, override ? 2000 : 1000, rate, override, amount],
					);
					await tx.query(
						"insert into price_allocation(workspace,order_id,quote,version,id,item,wearer,quantity,amount) values($1,$2,$3,2,gen_random_uuid(),$4,$5,2,$6)",
						[...args, item, contact, share],
					);
					await tx.query(
						"update work_order set version=2 where workspace=$1 and id=$2",
						[workspace, id],
					);
				}),
			).rejects.toMatchObject({ code: "23514" });
		}
		expect(await open(id)).toEqual(before);
		expect(
			await act({ op: "check", command: attempt.command, abandon: false }),
		).toMatchObject({ status: "missing" });
		expect(await act({ ...attempt, quote })).toMatchObject({ version: 2 });
	},
);
