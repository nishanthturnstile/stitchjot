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
		).toBe(8);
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
