import { recordCut } from "../src/features/cuts/store.server";
import { forecast, overview } from "../src/features/overview/store.server";
import { shiftDay, weekOf } from "../src/features/overview/model";
import { prepare } from "../src/features/preparation/store.server";
import {
	startInput,
	resolvePreparation,
} from "../src/features/preparation/model";
import { sample } from "../src/features/samples/store.server";
import { observationKey } from "../src/features/measurements/model";
import { body } from "../src/features/measurements/store.server";
import { slipRequest } from "../src/features/orders/slip/request";
import { sourceAllowed } from "../src/server/throttle";
import { boundAuth } from "../src/server/transaction";
import {
	change,
	recover,
	summary,
} from "../src/features/access/recovery/store.server";
import { code } from "../src/features/access/recovery/model";

import { test, expect, vi } from "vitest";
import { createHash } from "node:crypto";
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
		).toBe(23);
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
		expect(
			await act({
				op: "property",
				command: uuid(),
				id: familyId,
				version: 1,
				item: first.items[0]!.item,
				change: {
					action: "supply",
					supply: { name: "Zip", provider: "", state: "Not needed" },
				},
			}),
		).toMatchObject({ status: "blocked" });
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
		// T012 keeps measurements independent of property and order versions.
		const measure = (q: unknown, user: Identity = a) =>
			run(pool, user, true, (c) => body(c, q));
		const reading = {
			key: "bust_full/both/front",
			status: "Measured",
			support: "Usual",
			level: "",
			note: "",
			tick: "1/8 in",
			confirmed: false,
			changed: "",
			reads: [{ raw: "34½″", unit: "in" }],
		};
		const sitting = {
			op: "save",
			id: uuid(),
			command: uuid(),
			version: 0,
			wearer,
			item: first.items[1]!.item,
			action: "new",
			day: "2026-01-01",
			garment: "Kurti",
			style: "A-line kurti",
			target: null,
			changes: [reading],
		};
		expect(await measure({ ...sitting, wearer: contact })).toMatchObject({
			status: "denied",
		});
		expect(await measure(sitting, b)).toMatchObject({ status: "denied" });
		expect(await measure(sitting, { ...a, session: b.session })).toMatchObject({
			status: "denied",
		});
		expect(
			await measure({ ...sitting, changes: [{ ...reading, result: 123 }] }),
		).toMatchObject({ status: "invalid" });
		const abandoned = uuid();
		expect(
			await measure({ op: "check", command: abandoned, abandon: true }),
		).toEqual({ status: "abandoned" });
		expect(await measure({ ...sitting, command: abandoned })).toEqual({
			status: "abandoned",
		});
		const [original, duplicate] = await Promise.all([
			measure(sitting),
			measure(sitting),
		]);
		expect(original).toMatchObject({
			status: "saved",
			row: {
				version: 1,
				observations: [{ values: [8763000000], result: null }],
			},
		});
		expect(original).toEqual(duplicate);
		const fix = {
			...sitting,
			version: 1,
			action: "correct",
			command: uuid(),
			target: reading.key,
			changes: [{ ...reading, reads: [{ raw: "35", unit: "in" }] }],
		};
		const corrected = await measure(fix);
		expect(corrected).toMatchObject({ status: "saved", row: { version: 2 } });
		// The insert policy independently requires a predecessor with the same wearer and linkage.
		await expect(
			run(pool, a, true, ({ tx }) =>
				tx.query(
					`insert into sitting(workspace,id,version,wearer,item,actor,command,day,garment,style,protocol,action,target,observations)
					 select workspace,id,version+1,$2,item,actor,gen_random_uuid(),day,garment,style,protocol,action,target,observations
					 from sitting where id=$1 and version=2`,
					[sitting.id, contact],
				),
			),
		).rejects.toMatchObject({ code: "42501" });
		expect(await measure({ ...fix, command: uuid() })).toMatchObject({
			status: "stale",
		});
		expect(await measure({ ...fix, day: "2026-02-02" })).toMatchObject({
			status: "mismatch",
		});
		expect(
			await measure({
				...sitting,
				command: uuid(),
				id: uuid(),
				item: null,
				garment: sitting.style,
				day: "2026-02-02",
			}),
		).toMatchObject({ status: "saved" });
		expect(await measure(sitting)).toEqual(original);
		expect(await measure({ op: "check", command: fix.command })).toEqual(
			corrected,
		);
		expect(await measure({ op: "check", command: fix.command }, b)).toEqual({
			status: "missing",
		});
		expect((await pool.query("select * from sitting")).rowCount).toBe(0);
		const intake = {
			op: "property",
			id: familyId,
			item: pair,
			version: 5,
			command: uuid(),
			change: {
				action: "receive",
				owner: wearer,
				ownerVersion: 1,
				tag: "Green",
				kind: "Sample garment",
				received: "2026-01-02",
				condition: "New",
			},
		};
		expect(await act(intake, b)).toMatchObject({ status: "missing" });
		expect(await act(intake, { ...a, session: b.session })).toMatchObject({
			status: "denied",
		});
		expect(await act({ ...intake, item })).toMatchObject({ status: "blocked" });
		expect(
			await act({ ...intake, change: { ...intake.change, owner: other } }),
		).toMatchObject({ status: "blocked" });
		expect(
			await act({
				...intake,
				change: { ...intake.change, received: "9999-01-01" },
			}),
		).toMatchObject({ status: "invalid" });
		const resultsIntake = await Promise.all([act(intake), act(intake)]);
		expect(resultsIntake[0]).toEqual(resultsIntake[1]);
		expect(resultsIntake[0]).toMatchObject({ version: 6 });
		const received = await reopen();
		expect(received.items[0]!.articles).toHaveLength(1);
		expect(received.items[3]!.articles).toEqual([]);
		const article = received.items[0]!.articles[0]!.id;
		const photoFor = { ...photo, order: { item: pair, article, version: 6 } };
		expect(
			await run(pool, a, false, (c) => eligible(c, photoFor)),
		).toBeUndefined();
		expect(
			await run(pool, a, false, (c) =>
				eligible(c, { ...photoFor, id: contact }),
			),
		).toMatchObject({ status: "blocked" });
		expect(
			await run(pool, a, false, (c) =>
				eligible(c, {
					...photoFor,
					order: { ...photoFor.order, item: received.items[1]!.item },
				}),
			),
		).toMatchObject({ status: "blocked" });
		expect(
			await run(pool, b, false, (c) => eligible(c, photoFor)),
		).toMatchObject({
			status: "blocked",
		});
		expect(received.items[0]!.articles[0]!.receivedVersion).toBe(6);
		const image = await sharp({
			create: { width: 8, height: 8, channels: 3, background: "navy" },
		})
			.jpeg()
			.toBuffer();
		const uploadFor = { ...photoFor, digest: digest(image) };
		const savedPhoto = await attach(
			pool,
			a,
			uploadFor,
			image,
			"image/jpeg",
			async () => {},
		);
		if (savedPhoto.status !== "saved") throw Error("property photo save");
		expect((await reopen()).items[0]!.articles[0]!.photos).toEqual([
			savedPhoto.id,
		]);
		expect(
			await run(pool, a, false, (c) => readable(c, savedPhoto.id)),
		).toBeDefined();

		// The blouse is for the contact, and the sample belongs to a different
		// adult family member. A wearer flag must still apply to this photo.
		const flagWearer = (minor: boolean) =>
			run(pool, a, true, ({ tx, workspace }) =>
				tx.query("update person set minor=$3 where workspace=$1 and id=$2", [
					workspace,
					contact,
					minor,
				]),
			);
		await flagWearer(true);
		expect((await reopen()).items[0]!.articles[0]!.photos).toEqual([]);
		expect(
			await run(pool, a, false, (c) => readable(c, savedPhoto.id)),
		).toBeUndefined();
		const noPut = async () => {
			throw Error("flagged photo reached storage");
		};
		for (const command of [uploadFor.command, uuid()]) {
			expect(
				await attach(
					pool,
					a,
					{ ...uploadFor, command },
					image,
					"image/jpeg",
					noPut,
				),
			).toMatchObject({ status: "blocked" });
		}
		await flagWearer(false);
		const reassign = editable(received);
		reassign.items[0]!.wearer = wearer;
		expect(
			await act({ ...modify, ...reassign, version: 6, command: uuid() }),
		).toMatchObject({ status: "blocked" });
		const giveBack = {
			...intake,
			command: uuid(),
			version: 6,
			change: {
				action: "return",
				article,
				returned: "2026-01-03",
				outcome: "Clean",
			},
		};
		expect(
			await act({ ...giveBack, item: received.items[1]!.item }),
		).toMatchObject({ status: "blocked" });
		expect(
			await act({
				...giveBack,
				change: { ...giveBack.change, returned: "2026-01-01" },
			}),
		).toMatchObject({ status: "invalid" });
		// T013: article owner Priya, contact and actual wearer Meena.
		const sampleAction = (input: unknown, user: Identity = a) =>
			run(pool, user, true, (c) => sample(c, input));
		const scope = { item: pair, wearer: contact, article };
		const intakeHistory = await sampleAction({ op: "list", ...scope });
		if (intakeHistory.status !== "history")
			throw Error("Missing sample intake");
		const sampleBase = {
			op: "save",
			...scope,
			basisVersion: intakeHistory.basisVersion,
			job: "Saree blouse",
			custom: "",
			command: uuid(),
			version: 0,
		};
		const assess = {
			...sampleBase,
			edit: {
				action: "assess",
				day: "2026-01-02",
				assessment: {
					fits: "Yes",
					comparable: true,
					condition: "Intact",
					style: "Darted",
					closure: "Hooks",
					stretch: "None",
					laundering: "Washed",
					alterations: "None",
					damage: "None",
					instructions: "Bust only",
				},
			},
		};
		for (const bad of [
			{ wearer },
			{ item: received.items[3]!.item },
			{ article: uuid() },
		])
			expect(await sampleAction({ ...assess, ...bad })).toMatchObject({
				status: "denied",
			});
		expect(await sampleAction(assess, b)).toMatchObject({ status: "denied" });
		expect(
			await sampleAction(assess, { ...a, session: b.session }),
		).toMatchObject({ status: "denied" });
		expect(
			await sampleAction({
				...assess,
				edit: { ...assess.edit, day: "2026-01-01" },
			}),
		).toMatchObject({ status: "invalid" });
		const abandon = { op: "check", ...scope, abandon: true };
		// Cancellation requires a valid intake. Check an authorized but
		// different receipt as well as an invalid wearer on the original.
		expect(
			await sampleAction({ ...abandon, command: assess.command, wearer }),
		).toEqual({ status: "denied" });
		const differentArticle = uuid();
		await admin.query(
			`insert into customer_property(workspace,item,contact,wearer,id,owner,kind,tag,received,condition,returned,outcome,version)
             select workspace,item,contact,wearer,$2,owner,kind,'Earlier blouse','2026-01-01','Intact','2026-01-01','Clean',1
             from customer_property where id=$1`,
			[article, differentArticle],
		);
		expect(
			await sampleAction({
				...abandon,
				command: assess.command,
				article: differentArticle,
			}),
		).toEqual({ status: "abandoned" });
		expect(
			await sampleAction({
				...abandon,
				command: assess.command,
				abandon: false,
			}),
		).toEqual({ status: "missing" });
		const cancelled = { ...assess, command: uuid() };
		expect(
			await sampleAction({ ...abandon, command: cancelled.command }),
		).toEqual({ status: "abandoned" });
		expect(await sampleAction(cancelled)).toEqual({ status: "abandoned" });
		const beforeSample = await reopen();

		expect(await sampleAction(assess)).toMatchObject({
			status: "saved",
			row: { version: 1 },
		});
		const flat = {
			...reading,
			key: "sample_chest_flat/both/front",
			level: "Chest",
			reads: ["18", "18"].map((raw) => ({ raw, unit: "in" })),
		};
		const direct = {
			...flat,
			key: "sample_bust_finished/both/front",
			reads: ["36", "36"].map((raw) => ({ raw, unit: "in" })),
		};
		const recordSample = (version: number, entry: typeof flat) =>
			sampleAction({
				...sampleBase,
				version,
				command: uuid(),
				edit: { action: "continue", target: null, changes: [entry] },
			});
		const copy = {
			...sampleBase,
			command: uuid(),
			version: 2,
			edit: {
				action: "copy",
				target: observationKey(direct),
				change: { direction: "Increase", raw: "½″", unit: "in" },
			},
		};
		expect(await recordSample(1, flat)).toMatchObject({ status: "saved" });
		expect(await sampleAction(copy)).toMatchObject({ status: "invalid" });
		expect(
			await sampleAction({
				...copy,
				edit: { ...copy.edit, target: observationKey(flat) },
			}),
		).toMatchObject({ status: "invalid" });
		expect(await recordSample(2, direct)).toMatchObject({ status: "saved" });
		expect(await sampleAction(copy)).toMatchObject({ status: "stale" });
		copy.version = 3;
		expect(
			await sampleAction({ ...copy, edit: { ...copy.edit, result: 1 } }),
		).toMatchObject({ status: "invalid" });
		const [savedCopy, replayed] = await Promise.all([
			sampleAction(copy),
			sampleAction(copy),
		]);
		expect(replayed).toEqual(savedCopy);
		expect(savedCopy).toMatchObject({
			status: "saved",
			row: {
				version: 4,
				proposals: [
					{
						source: 9144000000,
						delta: 127000000,
						target: 9271000000,
						refs: [observationKey(direct)],
					},
				],
			},
		});
		expect(await sampleAction({ ...copy, version: 4 })).toEqual({
			status: "mismatch",
		});
		const preparation = (input: unknown, user: Identity = a) =>
			run(pool, user, true, (c) => prepare(c, input));
		const openPrep = { op: "open", item: pair, wearer: contact };
		const prep = await preparation(openPrep);
		if (prep.status !== "open") throw Error("Open preparation");
		expect(await preparation({ ...openPrep, wearer })).toEqual({
			status: "denied",
		});
		expect(
			await preparation({ ...openPrep, item: received.items[3]!.item }),
		).toMatchObject({ status: "open", history: [] });
		expect(await preparation(openPrep, b)).toEqual({ status: "denied" });
		const plan = startInput("Darted blouse");
		const candidate = resolvePreparation(prep, plan, {}).bodyRows.find(
			(r) => r.field.id === "bust_full",
		);
		const selected = candidate?.options[0]?.source;
		if (!candidate || !selected) throw Error("Available exact sample target");
		plan.selected[candidate.field.key] = selected.ref;
		const savePrep = {
			...openPrep,
			op: "save",
			command: uuid(),
			version: prep.version,
			token: prep.token,
			input: plan,
		};
		expect(
			await preparation({ ...savePrep, item: received.items[3]!.item }),
		).toEqual({ status: "stale" });
		const savedPrep = await preparation(savePrep);
		expect(savedPrep).toMatchObject({
			status: "saved",
			row: {
				version: 1,
				data: {
					state: "Incomplete",
					selected: {
						[candidate.field.key]: {
							kind: "SAMPLE",
							proposal: { target: 9271000000 },
						},
					},
				},
			},
		});
		expect(await preparation(savePrep)).toEqual(savedPrep);
		const cut = (q: unknown, user: Identity = a) =>
			run(pool, user, true, (c) => recordCut(c, q));
		const cutIdentity = { order: familyId, item: pair, wearer: contact };
		expect(await cut({ op: "open", ...cutIdentity }, b)).toEqual({
			status: "denied",
		});
		expect(await cut({ op: "open", ...cutIdentity, wearer })).toEqual({
			status: "denied",
		});
		expect(await cut({ op: "open", ...cutIdentity, item })).toEqual({
			status: "denied",
		});
		const review = await cut({ op: "open", ...cutIdentity });
		if (review.status !== "open") throw Error("Open cut review");
		expect(review.history).toEqual([]);
		expect(review.review.bases).toEqual([]);
		const cutCommand = uuid();
		const cutAttempt = {
			op: "save",
			...cutIdentity,
			command: cutCommand,
			token: review.token,
			materialToken: "0".repeat(64),
			material: uuid(),
			basis: "SAMPLE",
			use: "Agreed cloth",
			day: review.review.today,
			marks: "Synthetic marking check",
			markings: true,
			independentDraft: true,
			suppliesReady: true,
			actual: true,
			prior: null,
			reason: "",
			extra: { raw: "", unit: "in" },
		};
		expect(await cut(cutAttempt)).toMatchObject({ status: "blocked" });
		expect(
			await cut({
				op: "check",
				...cutIdentity,
				command: cutCommand,
				flag: false,
			}),
		).toEqual({ status: "missing" });
		const flagged = { ...cutAttempt, token: "0".repeat(64) };
		expect(await cut({ ...flagged, independentDraft: undefined })).toEqual({
			status: "invalid",
		});
		expect(await cut(flagged)).toEqual({ status: "discrepancy" });
		expect(await cut(flagged)).toEqual({ status: "discrepancy" });
		expect(await cut({ ...flagged, marks: "Different markings" })).toEqual({
			status: "conflict",
		});
		const resolve = {
			op: "resolve",
			...cutIdentity,
			attempt: cutCommand,
			noCut: true,
		};
		expect(await cut(resolve, b)).toEqual({ status: "denied" });
		expect(await cut(resolve)).toEqual({ status: "resolved" });
		expect(await cut(resolve)).toEqual({ status: "resolved" });
		expect(await cut({ op: "open", ...cutIdentity })).toMatchObject({
			review: { discrepancy: false },
			reviews: [{ attempt: cutCommand, resolved: true }],
			history: [],
		});
		expect(await cut(flagged)).toEqual({ status: "discrepancy" });

		const beforeReturn = await preparation(openPrep);
		if (beforeReturn.status !== "open") throw Error("Open preparation");
		const stalePrep = {
			...savePrep,
			command: uuid(),
			version: beforeReturn.version,
			token: beforeReturn.token,
		};

		const correction = {
			...sampleBase,
			command: uuid(),
			version: 4,
			edit: {
				action: "correct",
				target: observationKey(direct),
				changes: [
					{
						...direct,
						reads: ["35", "35"].map((raw) => ({ raw, unit: "in" })),
					},
				],
			},
		};
		expect(await sampleAction(correction)).toMatchObject({
			status: "saved",
			row: { version: 5, proposals: [] },
		});
		expect(await reopen()).toEqual({
			...beforeSample,
			items: beforeSample.items.map((piece) =>
				piece.item === pair
					? {
							...piece,
							hasPreparation: true,
							preparationStatus: "Review measurements",
						}
					: piece,
			),
		});
		const contest = { ...copy, command: uuid(), version: 5 };
		const [r1, r2, competing] = await Promise.all([
			act(giveBack),
			act({ ...giveBack, command: uuid() }),
			sampleAction(contest),
		]);

		const returns = [r1, r2];
		expect(["saved", "returned"]).toContain(competing.status);
		expect(await sampleAction({ ...contest, command: uuid() })).toMatchObject({
			status: "returned",
		});
		expect(await preparation(stalePrep)).toEqual({ status: "stale" });
		expect(
			await preparation({
				...openPrep,
				op: "check",
				command: savePrep.command,
				abandon: false,
			}),
		).toEqual(savedPrep);
		const afterReturn = await preparation(openPrep);
		if (afterReturn.status !== "open") throw Error("Open returned preparation");
		const currentPlan = resolvePreparation(afterReturn, plan, {});
		expect(currentPlan.selected).toEqual({});
		expect(
			await preparation({ ...stalePrep, token: afterReturn.token }),
		).toEqual({ status: "invalid" });

		expect(await sampleAction(copy)).toEqual(savedCopy);
		expect(
			await sampleAction({
				op: "check",
				...scope,
				command: copy.command,
				abandon: false,
			}),
		).toEqual(savedCopy);
		const history = await sampleAction({ op: "list", ...scope });
		if (history.status !== "history") throw Error("Missing sample history");
		expect(history).toMatchObject({
			returned: "2026-01-03",
			name: "Meena",
			owner: "Priya",
			family: "Meena",
		});
		expect(history.rows.length).toBe(competing.status === "saved" ? 6 : 5);
		expect((await pool.query("select * from sample_revision")).rowCount).toBe(
			0,
		);
		expect(returns.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		expect(await act(intake)).toEqual(resultsIntake[0]);
		expect(
			await act({ ...giveBack, command: uuid(), version: 7 }),
		).toMatchObject({
			status: "blocked",
		});
		expect((await reopen()).items[0]).toMatchObject({
			articles: [
				{ returned: "2026-01-03", outcome: "Clean" },
				{ returned: "2026-01-01", outcome: "Clean" },
			],
			events: received.items[0]!.events,
			hold: received.items[0]!.hold,
		});
		expect(
			await run(
				pool,
				b,
				false,
				async (c) =>
					(await c.tx.query("select * from customer_property")).rowCount,
			),
		).toBe(0);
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

import type { Order } from "../src/features/orders/model";
import type { PaymentInput } from "../src/features/orders/payment/ledger";

function readBalances({ money }: Order) {
	const charges = money.charges === null ? null : BigInt(money.charges);
	const cash = BigInt(money.received) - BigInt(money.returned);
	const credits = BigInt(money.credits);
	return {
		charges,
		cash,
		credits,
		balance: charges === null ? null : charges - cash - credits,
		incomplete: money.incomplete,
	};
}

type Movement = readonly [
	kind: PaymentInput["kind"],
	paise: bigint,
	source?: number,
];

// Exercise the read-only path. Keep expected amounts and wording independent
// of the order formatter, the ledger calculator and the production mapper.
async function preparedCopy(
	{ pool, a }: { pool: pg.Pool; a: Identity },
	order: Order,
) {
	const result = await run(pool, a, false, (c) =>
		orders(c, {
			op: "slip",
			id: order.id,
			version: order.version,
			contactVersion: order.contactVersion,
			wearers: order.items.map((item) => item.revision),
		}),
	);
	if (result.status !== "prepared") throw Error(result.status);
	expect(Object.keys(result).sort()).toEqual(["status", "text"]);
	expect(result.text).not.toMatch(
		/Mistyped|Returned in person|Discount|Waiting for lining|555 4321|https?:|[a-f0-9]{8}-[a-f0-9]{4}-/i,
	);
	return result.text;
}

async function expectLedger(
	{ pool, a }: { pool: pg.Pool; a: Identity },
	order: Order,
	charges: bigint | null,
	incomplete: boolean,
	movements: Movement[],
) {
	const raw = await run(pool, a, false, async ({ tx, workspace }) => {
		const key = [workspace, order.id];
		const { rows: shares } = await tx.query<{
			id: string;
			quote: string;
			parent: string | null;
			amount: string;
			quantity: number;
			wearer: string;
		}>(
			`select a.id,a.quote,a.parent,a.amount,a.quantity,a.wearer
			from price_allocation a join price_quote q using(workspace,order_id)
			where (a.workspace,a.order_id)=($1,$2) and q.id=a.quote and q.state='confirmed'`,
			key,
		);
		const { rows: payments } = await tx.query<{
			id: string;
			original: string | null;
			kind: PaymentInput["kind"];
			amount: string;
			day: string;
			method: string;
			note: string;
			version: number;
		}>(
			`select id,original,kind,amount,day::text,method,note,version
			from payment where (workspace,order_id)=($1,$2) order by version`,
			key,
		);
		const { rows: receipts } = await tx.query<{
			matches: string;
			receipts: string;
		}>(
			`select count(p.id) as matches,count(r.command) as receipts from receipt r
			left join payment p on (p.workspace,p.actor,p.command,p.order_id,p.version)=
			(r.workspace,r.actor,r.command,r.resource,r.version)
			where (r.workspace,r.resource)=($1,$2) and r.operation='order:payment'`,
			key,
		);
		const {
			rows: [view],
		} = await tx.query(
			`select charges::text,incomplete,
			received::text,returned::text,credits::text,entries::text from order_money
			where (workspace,order_id)=($1,$2)`,
			key,
		);
		return { shares, payments, receipts: receipts[0], view };
	});
	if ("status" in raw) throw Error(raw.status);

	const shareKey = (quote: string, id: string) => quote + ":" + id;
	const parents = new Set(
		raw.shares.flatMap((s) => (s.parent ? [shareKey(s.quote, s.parent)] : [])),
	);
	const leaves = raw.shares.filter(
		(s) => !parents.has(shareKey(s.quote, s.id)),
	);
	for (const parent of raw.shares.filter((s) =>
		parents.has(shareKey(s.quote, s.id)),
	)) {
		const children = raw.shares.filter(
			(s) => s.quote === parent.quote && s.parent === parent.id,
		);
		expect(children).toHaveLength(2);
		expect(children.every((child) => child.wearer === parent.wearer)).toBe(
			true,
		);
		expect(children.reduce((sum, child) => sum + child.quantity, 0)).toBe(
			parent.quantity,
		);
		expect(
			children.reduce((sum, child) => sum + BigInt(child.amount), 0n),
		).toBe(BigInt(parent.amount));
	}
	expect(
		leaves.length
			? leaves.reduce((sum, s) => sum + BigInt(s.amount), 0n)
			: null,
	).toBe(charges);
	expect(raw.payments).toHaveLength(movements.length);
	for (const [index, [kind, amount, source]] of movements.entries()) {
		const entry = raw.payments[index]!;
		const original = source === undefined ? null : raw.payments[source]!;
		expect(entry).toMatchObject({
			kind,
			amount: String(amount),
			original: original?.id ?? null,
		});
		if (original) {
			expect(entry).toMatchObject({
				kind: original.kind,
				method: original.method,
				day: original.day,
			});
			expect(BigInt(original.amount) * BigInt(entry.amount)).toBeLessThan(0n);
			expect(original.original).toBeNull();
		} else {
			const left = raw.payments
				.filter((p) => p.original === entry.id)
				.reduce((sum, p) => sum + BigInt(p.amount), BigInt(entry.amount));
			expect(BigInt(entry.amount) * left).toBeGreaterThanOrEqual(0n);
		}
		expect(order.payments.at(-index - 1)).toMatchObject(entry);
	}
	expect(raw.receipts).toEqual({
		matches: String(movements.length),
		receipts: String(movements.length),
	});
	const sum = (kind: PaymentInput["kind"]) =>
		movements.reduce(
			(total, [category, amount]) =>
				category === kind ? total + amount : total,
			0n,
		);
	const expectedMoney = {
		charges: charges === null ? null : String(charges),
		incomplete,
		received: String(sum("receipt")),
		returned: String(-sum("refund")),
		credits: String(sum("credit")),
	};
	expect(raw.view).toEqual({
		...expectedMoney,
		entries: String(movements.length),
	});
	expect(order.money).toEqual(expectedMoney);
	return leaves;
}

function paymentFor(
	o: Order,
	amount: string,
	changes: Partial<PaymentInput> = {},
) {
	return {
		op: "payment",
		id: o.id,
		command: crypto.randomUUID(),
		version: o.version,
		contact: o.contact,
		contactVersion: o.contactVersion,
		wearers: o.items.map(({ item, revision }) => ({ item, revision })),
		payment: {
			amount,
			kind: "receipt",
			day: "2026-02-01",
			method: "UPI",
			note: "",
			original: null,
			...changes,
		},
	};
}
pricingTest(
	"A–C, I · one festival deposit, retry, linked corrections, races and denied access",
	async ({ studio }) => {
		const {
			id,
			initial,
			open,
			act,
			book,
			price,
			line,
			pair,
			pant,
			kurti,
			uuid,
			create,
			a,
			b,
			pool,
			wearer,
			contact,
		} = studio;
		expect((await act(slipRequest(initial))).status).toBe("blocked");
		expect(await act(paymentFor(initial, "500"))).toMatchObject({
			status: "blocked",
		});
		await create({
			...book,
			id,
			version: 1,
			...editable(initial),
			booking: "2026-01-20",
			command: uuid(),
		});
		const confirm = {
			op: "confirm",
			id,
			command: uuid(),
			version: 2,
			quote: price,
		};
		await create(confirm);
		const partial = await open();
		expect(partial.money).toMatchObject({
			charges: "120000",
			incomplete: true,
		});
		const set = {
			...confirm,
			command: uuid(),
			version: 3,
			quote: {
				...price,
				lines: [{ ...line, quantity: "1", rate: "1000" }],
				shares: [
					{ item: kurti, amount: "650" },
					{ item: pant, amount: "350" },
				],
			},
		};
		await create(set);
		const festival = await open();
		expect(festival.money).toMatchObject({
			charges: "220000",
			incomplete: false,
		});
		const cmd = paymentFor(festival, "500");
		expect(
			(
				await act({
					...cmd,
					wearers: cmd.wearers.map((w) => ({ ...w, item: uuid() })),
				})
			).status,
		).toBe("conflict");
		expect((await act(cmd, b)).status).toBe("missing");
		expect((await act(cmd, { ...a, session: uuid() })).status).toBe("denied");
		for (const forged of [
			{ workspace: b.actor },
			{ actor: b.actor },
			{ total: "1" },
			{ payment: { ...cmd.payment, sign: -1 } },
			{ payment: { ...cmd.payment, amount: "-1" } },
		])
			expect(orderRequest.safeParse({ ...cmd, ...forged }).success).toBe(false);
		expect((await act({ ...cmd, contact: wearer })).status).toBe("conflict");
		await expect(
			run(pool, a, true, async (c) => {
				expect((await orders(c, orderRequest.parse(cmd))).status).toBe("saved");
				throw Error("interrupted");
			}),
		).rejects.toThrow("interrupted");
		expect(await open()).toEqual(festival);
		expect(
			(await act({ op: "check", command: cmd.command, abandon: false })).status,
		).toBe("missing");
		const same = await Promise.all([act(cmd), act(cmd)]);
		expect(same[0]).toEqual(same[1]);
		expect(same[0]).toMatchObject({ status: "saved", version: 5 });
		expect(
			await act({ ...cmd, payment: { ...cmd.payment, amount: "0500.00" } }),
		).toEqual(same[0]);
		for (const change of [
			{ amount: "500.01" },
			{ amount: "50000" },
			{ method: "Cash" },
			{ day: "2026-02-02" },
			{ original: uuid(), note: "Different source" },
			{ kind: "refund", note: "Different operation" },
		]) {
			expect(
				(await act({ ...cmd, payment: { ...cmd.payment, ...change } })).status,
			).toBe("conflict");
		}
		expect((await act({ ...cmd, id: uuid() })).status).toBe("conflict");
		expect((await act({ ...set, command: cmd.command })).status).toBe(
			"conflict",
		);
		const one = await open();
		const readSlip = (order: Order, user = a) =>
			run(pool, user, false, (c) => orders(c, slipRequest(order)));
		expect(await readSlip(one)).toEqual({
			status: "prepared",
			text: `Order for Meena
Booked 20 Jan 2026
₹1,700 due
Agreed ₹2,200
1 Feb 2026 · Received ₹500 · UPI

1. Saree blouse × 2 · Meena
Delivery 1 Jan 2027
Stitching · 2 × ₹600 = ₹1,200

2. Kurti · Priya · Set 1
Delivery 1 Jan 2027

3. Straight pant · Priya · Set 1
Delivery 1 Jan 2027

Set 1 · Items 2 + 3 together
Stitching · ₹1,000`,
		});
		expect(await readSlip(initial, b)).toEqual({ status: "missing" });
		expect(await readSlip(one, { ...a, session: uuid() })).toEqual({
			status: "denied",
		});
		for (const stale of [
			festival,
			{ ...one, contactVersion: one.contactVersion + 1 },
			{
				...one,
				items: one.items.map((i) => ({ ...i, revision: i.revision + 1 })),
			},
		]) {
			expect(await readSlip(stale)).toEqual({ status: "conflict" });
		}
		expect(await open()).toEqual(one);
		expect(one.items).toEqual(festival.items);
		expect(one.payments).toHaveLength(1);
		await expectLedger(studio, one, 220000n, false, [["receipt", 50000n]]);
		expect(readBalances(one)).toMatchObject({
			cash: 50000n,
			credits: 0n,
			balance: 170000n,
		});
		for (const who of [undefined, wearer, contact]) {
			const list = await act({
				op: "list",
				filter: "All",
				term: "Meena",
				page: 0,
				wearer: who,
			});
			expect(list).toMatchObject({ rows: [{ money: one.money }] });
		}
		for (const user of [undefined, b]) {
			const sql =
				"select (select count(*) from payment)+(select count(*) from order_money) as n";
			if (user)
				expect(
					await run(
						pool,
						user,
						false,
						async (c) => (await c.tx.query(sql)).rows[0].n,
					),
				).toBe("0");
			else expect((await pool.query(sql)).rows[0].n).toBe("0");
		}
		const original = one.payments[0]!.id;
		const correction = { original, note: "Mistyped" };
		for (const v of [
			{ method: "Cash" as const },
			{ kind: "refund" as const },
			{ day: "2026-02-02" },
			{ original: uuid() },
		])
			expect(
				(await act(paymentFor(one, "500", { ...correction, ...v }))).status,
			).toBe("blocked");
		await create(paymentFor(one, "500", correction));
		const fixed = await open();
		expect((await act(paymentFor(fixed, "1", correction))).status).toBe(
			"blocked",
		);
		expect(
			(
				await act(
					paymentFor(fixed, "1", {
						...correction,
						original: fixed.payments[0]!.id,
					}),
				)
			).status,
		).toBe("blocked");
		await create(paymentFor(fixed, "450"));
		const replacement = await open();
		await expectLedger(studio, replacement, 220000n, false, [
			["receipt", 50000n],
			["receipt", -50000n, 0],
			["receipt", 45000n],
		]);
		expect(readBalances(replacement)).toMatchObject({
			cash: 45000n,
			balance: 175000n,
		});
		expect(await act(cmd)).toEqual(same[0]);
		const second = { ...correction, original: replacement.payments[0]!.id };
		const race = await Promise.all([
			act(paymentFor(replacement, "250", second)),
			act(paymentFor(replacement, "250", second)),
		]);
		expect(race.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		expect((await act(paymentFor(await open(), "250", second))).status).toBe(
			"blocked",
		);
		await create(paymentFor(await open(), "200", second));
		const zero = await open();
		expect(zero.money.received).toBe("0");
		const other = await open(await create({ ...book, command: uuid() }));
		expect((await act(paymentFor(other, "1", correction))).status).toBe(
			"blocked",
		);
		expect((await act({ ...cmd, id: other.id })).status).toBe("conflict");
		const cancel = paymentFor(zero, "500");
		await act({ op: "check", command: cancel.command, abandon: true });
		expect((await act(cancel)).status).toBe("abandoned");
		for (const amount of ["500", "700", "1000"])
			await create(
				paymentFor(await open(), amount, {
					method: amount === "700" ? "Cash" : "UPI",
				}),
			);
		expect(readBalances(await open()).balance).toBe(0n);
		const settled = await open();
		const addition = {
			...confirm,
			command: uuid(),
			version: settled.version,
			quote: {
				...price,
				extraFor: settled.prices[0]!.id,
				shares: [{ item: pair, amount: "" }],
				lines: [{ ...line, quantity: "1", rate: "125" }],
			},
		};
		const race2 = await Promise.all([
			act(addition),
			act(paymentFor(settled, "500")),
		]);
		expect(race2.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		const current = await open();
		if (race2[0]!.status === "conflict")
			await create({ ...addition, version: current.version, command: uuid() });
		else await create(paymentFor(current, "500"));
		expect(readBalances(await open())).toMatchObject({
			charges: 232500n,
			cash: 270000n,
			balance: -37500n,
		});
		expect(
			await run(
				pool,
				a,
				false,
				async ({ tx }) =>
					(
						await tx.query(
							`select array_agg(amount order by version) as facts,count(distinct actor) as actors
 from payment where order_id=$1 and day>=date '2026-02-01' and day<date '2026-03-01'`,
							[id],
						)
					).rows[0],
			),
		).toEqual({
			facts: [
				"50000",
				"-50000",
				"45000",
				"-25000",
				"-20000",
				"50000",
				"70000",
				"100000",
				"50000",
			],
			actors: "1",
		});
		const beforeSplit = await open();
		const split = {
			op: "split",
			id,
			item: pair,
			version: beforeSplit.version,
			command: uuid(),
		};
		const pay = paymentFor(beforeSplit, "0.01");
		const [splitResult, payResult] = await Promise.all([act(split), act(pay)]);
		expect([splitResult.status, payResult.status].sort()).toEqual([
			"conflict",
			"saved",
		]);
		const winner = await open();
		if (splitResult.status === "saved") {
			expect(winner.payments).toEqual(beforeSplit.payments);
			await create(paymentFor(winner, "0.01"));
		} else {
			expect(winner.items).toEqual(beforeSplit.items);
			await create({ ...split, command: uuid(), version: winner.version });
		}
		const splitPaid = await open();
		expect(readBalances(splitPaid)).toMatchObject({
			charges: 232500n,
			cash: 270001n,
			balance: -37501n,
		});
		expect(splitPaid.payments).toHaveLength(beforeSplit.payments.length + 1);
		expect(splitPaid.items).toHaveLength(beforeSplit.items.length + 1);
	},
);

pricingTest(
	"B,C,I · fresh correction, exact and excessive races, winning replay and equal receipts",
	async ({ studio }) => {
		const {
			book,
			open,
			create,
			act,
			uuid,
			price,
			line,
			pool,
			a: identity,
		} = studio;
		const newAgreement = async () => {
			const id = await create({
				...book,
				command: uuid(),
				items: [{ ...book.items[0]!, quantity: 1 }],
			});
			const initial = await open(id);
			await create({
				op: "confirm",
				id,
				command: uuid(),
				version: initial.version,
				quote: {
					...price,
					shares: [{ item: initial.items[0]!.item, amount: "" }],
					lines: [{ ...line, quantity: "1", rate: "2200" }],
				},
			});
			return id;
		};
		const bId = await newAgreement();
		await create(paymentFor(await open(bId), "500"));
		const mistaken = await open(bId);
		const replace = {
			original: mistaken.payments[0]!.id,
			note: "Mistyped receipt",
		};
		await create(paymentFor(mistaken, "500", replace));
		await create(paymentFor(await open(bId), "450"));
		const replaced = await open(bId);
		expect(await preparedCopy(studio, replaced)).toContain(
			"₹1,750 due\nAgreed ₹2,200\n1 Feb 2026 · Received ₹450 · UPI",
		);
		expect(await preparedCopy(studio, replaced)).not.toMatch(/500|Mistyped/);
		await expectLedger(studio, replaced, 220000n, false, [
			["receipt", 50000n],
			["receipt", -50000n, 0],
			["receipt", 45000n],
		]);
		expect(readBalances(replaced)).toMatchObject({
			cash: 45000n,
			balance: 175000n,
		});
		expect((await act(paymentFor(replaced, "0.01", replace))).status).toBe(
			"blocked",
		);
		const legacy = paymentFor(replaced, "0.10");
		const legacyFingerprint = createHash("sha256")
			.update(JSON.stringify(orderRequest.parse(legacy)))
			.digest("hex");
		await run(pool, identity, true, async ({ tx, workspace, actor }) => {
			await tx.query(
				`insert into payment(workspace,id,order_id,contact,actor,command,version,kind,amount,method,day,note)
				values($1,gen_random_uuid(),$2,$3,$4,$5,$6,'receipt',10,'UPI','2026-02-01','')`,
				[
					workspace,
					bId,
					replaced.contact,
					actor,
					legacy.command,
					replaced.version + 1,
				],
			);
			await tx.query("update work_order set version=version+1 where id=$1", [
				bId,
			]);
			await tx.query(
				`insert into receipt(workspace,actor,command,operation,resource,version,fingerprint)
				values($1,$2,$3,'order:payment',$4,$5,$6)`,
				[
					workspace,
					actor,
					legacy.command,
					bId,
					replaced.version + 1,
					legacyFingerprint,
				],
			);
		});
		expect(await act(legacy)).toMatchObject({
			status: "saved",
			version: replaced.version + 1,
		});
		expect(
			await act({ ...legacy, payment: { ...legacy.payment, amount: "10" } }),
		).toMatchObject({ status: "conflict" });
		await expectLedger(studio, await open(bId), 220000n, false, [
			["receipt", 50000n],
			["receipt", -50000n, 0],
			["receipt", 45000n],
			["receipt", 10n],
		]);

		const id = await newAgreement();
		const load = () => open(id);
		const first = paymentFor(await load(), "500");
		await create(first);
		const a = await load();
		const second = paymentFor(a, "500");
		await create(second);
		const b = await load();
		await expectLedger(studio, b, 220000n, false, [
			["receipt", 50000n],
			["receipt", 50000n],
		]);
		expect(readBalances(b)).toMatchObject({ cash: 100000n, balance: 120000n });
		expect(await act(first)).toMatchObject({
			status: "saved",
			version: first.version + 1,
		});
		expect(await act(second)).toMatchObject({
			status: "saved",
			version: second.version + 1,
		});
		const twice = await preparedCopy(studio, await load());
		expect(twice).toContain("₹1,200 due\nAgreed ₹2,200\nReceived ₹1,000");
		expect(twice.match(/1 Feb 2026 · Received ₹500 · UPI/g)).toHaveLength(2);
		const correction = { original: a.payments[0]!.id, note: "Mistyped entry" };
		const exact = [
			paymentFor(b, "200", correction),
			paymentFor(b, "300", correction),
		];
		const exactRace = await Promise.all(exact.map((cmd) => act(cmd)));
		expect(exactRace.map((r) => r.status).sort()).toEqual([
			"conflict",
			"saved",
		]);
		const losing = exact[exactRace.findIndex((r) => r.status === "conflict")]!;
		const winning = exact[exactRace.findIndex((r) => r.status === "saved")]!;
		await create(paymentFor(await load(), losing.payment.amount, correction));
		expect(
			(await act(paymentFor(await load(), "0.01", correction))).status,
		).toBe("blocked");
		expect(await act(winning)).toMatchObject({
			status: "saved",
			version: winning.version + 1,
		});
		const exactDone = await load();
		const firstOffset = winning.payment.amount === "200" ? -20000n : -30000n;
		await expectLedger(studio, exactDone, 220000n, false, [
			["receipt", 50000n],
			["receipt", 50000n],
			["receipt", firstOffset, 0],
			["receipt", -50000n - firstOffset, 0],
		]);
		const other = { ...correction, original: b.payments[0]!.id };
		const excessive = [
			paymentFor(exactDone, "300", other),
			paymentFor(exactDone, "300", other),
		];
		const excessiveRace = await Promise.all(excessive.map((cmd) => act(cmd)));
		expect(excessiveRace.map((r) => r.status).sort()).toEqual([
			"conflict",
			"saved",
		]);
		const retry =
			excessive[excessiveRace.findIndex((r) => r.status === "saved")]!;
		expect((await act(paymentFor(await load(), "300", other))).status).toBe(
			"blocked",
		);
		await create(paymentFor(await load(), "200", other));
		expect(await act(retry)).toMatchObject({
			status: "saved",
			version: retry.version + 1,
		});
		expect((await act(paymentFor(await load(), "0.01", other))).status).toBe(
			"blocked",
		);
		const complete = await load();
		await expectLedger(studio, complete, 220000n, false, [
			["receipt", 50000n],
			["receipt", 50000n],
			["receipt", firstOffset, 0],
			["receipt", -50000n - firstOffset, 0],
			["receipt", -30000n, 1],
			["receipt", -20000n, 1],
		]);
		expect(readBalances(complete)).toMatchObject({
			cash: 0n,
			balance: 220000n,
		});
		expect(complete.items).toEqual(b.items);
		expect(complete.prices).toEqual(b.prices);
	},
);

pricingTest(
	"D,E,H · payments before agreement, refunds, credits and immutable SQL",
	async ({ studio }) => {
		const { book, open, create, act, uuid, price, line, pool, a } = studio;
		const id = await create({
			...book,
			command: uuid(),
			booking: "2026-01-30",
			items: [{ ...book.items[0], quantity: 1 }],
		});
		const load = () => open(id);
		const first = await load();
		const refund = {
			kind: "refund" as const,
			note: "Returned in person",
			method: "Cash" as const,
			day: "2026-03-02",
		};
		const credit = {
			kind: "credit" as const,
			note: "Discount",
			method: "" as const,
			day: "2026-04-03",
		};
		expect((await act(paymentFor(first, "0.01", credit))).status).toBe(
			"blocked",
		);
		expect(
			(await act(paymentFor(first, "0.01", { day: "9999-01-01" }))).status,
		).toBe("blocked");
		await create(paymentFor(first, "700"));
		const before = await load();
		expect(await preparedCopy(studio, before)).toContain("Received ₹700");
		expect(await preparedCopy(studio, before)).toContain(
			"Total not agreed yet",
		);
		await expectLedger(studio, before, null, true, [["receipt", 70000n]]);
		expect(readBalances(before)).toMatchObject({ cash: 70000n, balance: null });
		const quote = {
			...price,
			lines: [{ ...line, rate: "675", quantity: "1" }],
			shares: [{ item: first.items[0]!.item, amount: "" }],
		};
		await create({ op: "confirm", command: uuid(), version: 2, id, quote });
		const agreed = await load();
		expect(await preparedCopy(studio, agreed)).toContain(
			"₹25 owed back to customer",
		);
		expect(await preparedCopy(studio, agreed)).not.toMatch(
			/Refunded|Price reduction ₹25/,
		);
		expect(readBalances(agreed).balance).toBe(-2500n);
		expect((await act(paymentFor(agreed, "700.01", refund))).status).toBe(
			"blocked",
		);
		await create(paymentFor(agreed, "25", refund));
		const even = await load();
		expect(await preparedCopy(studio, even)).toContain(
			"2 Mar 2026 · Refunded ₹25 · Cash",
		);
		expect(await preparedCopy(studio, even)).toContain("₹0 due");
		await expectLedger(studio, even, 67500n, false, [
			["receipt", 70000n],
			["refund", -2500n],
		]);
		expect(readBalances(even)).toMatchObject({ cash: 67500n, balance: 0n });
		await create(
			paymentFor(even, "25", { ...refund, original: even.payments[0]!.id }),
		);
		const refundCorrected = await load();
		const afterCorrection = await preparedCopy(studio, refundCorrected);
		expect(afterCorrection).toContain("₹25 owed back to customer");
		expect(afterCorrection).not.toContain("Refunded");
		await expectLedger(studio, refundCorrected, 67500n, false, [
			["receipt", 70000n],
			["refund", -2500n],
			["refund", 2500n, 1],
		]);
		expect(readBalances(refundCorrected).balance).toBe(-2500n);
		await create(paymentFor(await load(), "200", refund));
		await create(paymentFor(await load(), "100", credit));
		const reduced = await load();
		expect(await preparedCopy(studio, reduced)).toContain(
			"₹75 due\nAgreed ₹675\nReceived after refunds ₹500\nPrice reductions ₹100",
		);
		expect(readBalances(reduced)).toMatchObject({
			cash: 50000n,
			credits: 10000n,
			balance: 7500n,
		});
		expect((await act(paymentFor(reduced, "575.01", credit))).status).toBe(
			"blocked",
		);
		const reverseCredit = { ...credit, original: reduced.payments[0]!.id };
		await create(paymentFor(reduced, "40", reverseCredit));
		const creditPartlyCorrected = await load();
		expect(await preparedCopy(studio, creditPartlyCorrected)).toContain(
			"₹115 due\nAgreed ₹675\nReceived after refunds ₹500\nPrice reductions ₹60",
		);
		expect(readBalances(creditPartlyCorrected)).toMatchObject({
			cash: 50000n,
			credits: 6000n,
			balance: 11500n,
		});
		await create(paymentFor(creditPartlyCorrected, "60", reverseCredit));
		const end = await load();
		await expectLedger(studio, end, 67500n, false, [
			["receipt", 70000n],
			["refund", -2500n],
			["refund", 2500n, 1],
			["refund", -20000n],
			["credit", 10000n],
			["credit", -4000n, 4],
			["credit", -6000n, 4],
		]);
		expect(readBalances(end)).toMatchObject({
			cash: 50000n,
			credits: 0n,
			balance: 17500n,
		});
		expect(end.booking).toBe("2026-01-30");
		expect(
			await run(
				pool,
				a,
				false,
				async ({ tx, workspace }) =>
					(
						await tx.query(
							`select to_char(day,'YYYY-MM') as month,
			coalesce(sum(amount) filter (where kind<>'credit'),0)::text as cash,
			coalesce(sum(amount) filter (where kind='credit'),0)::text as credit,
			count(*)::text as entries
			from payment where (workspace,order_id)=($1,$2) group by 1 order by 1`,
							[workspace, id],
						)
					).rows,
			),
		).toEqual([
			{ month: "2026-02", cash: "70000", credit: "0", entries: "1" },
			{ month: "2026-03", cash: "-20000", credit: "0", entries: "3" },
			{ month: "2026-04", cash: "0", credit: "0", entries: "3" },
		]);
		expect(end.prices).toEqual(agreed.prices);
		for (const sql of [
			"update payment set amount=1",
			"delete from payment",
			"truncate payment",
		])
			await expect(
				run(pool, a, true, (c) => c.tx.query(sql)),
			).rejects.toMatchObject({ code: "42501" });
		const source = before.payments[0]!.id;
		for (const [kind, amount, method, original] of [
			["receipt", -1, "UPI", null],
			["receipt", 0, "UPI", null],
			["credit", 1, "Cash", null],
			["receipt", -1, "UPI", "self"],
			["receipt", -70001, "UPI", source],
			["receipt", -1, "Cash", source],
			["refund", 1, "UPI", source],
			["credit", 67501, "", null],
			["refund", -50001, "Cash", null],
		]) {
			await expect(
				run(pool, a, true, async ({ tx, workspace, actor }) => {
					const command = uuid();
					const entry = uuid();
					await tx.query(
						`insert into payment(workspace,id,order_id,contact,actor,command,version,kind,amount,method,day,note,original)
 values($1,$11,$2,$3,$4,$5,$6,$7,$8,$9,'2026-02-01','Test',$10)`,
						[
							workspace,
							id,
							end.contact,
							actor,
							command,
							end.version + 1,
							kind,
							amount,
							method,
							original === "self" ? entry : original,
							entry,
						],
					);
					await tx.query(
						"update work_order set version=version+1 where id=$1",
						[id],
					);
					await tx.query(
						"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'order:payment',$4,$5,'test')",
						[workspace, actor, command, id, end.version + 1],
					);
				}),
			).rejects.toMatchObject({ code: "23514" });
		}
		expect(await load()).toEqual(end);

		expect(
			await run(pool, a, true, (c) =>
				clients(c, {
					op: "archive",
					id: end.contact,
					command: uuid(),
					version: end.contactVersion,
					archived: true,
				}),
			),
		).toMatchObject({ status: "saved" });
		const archived = await load();
		expect(archived.archived).toBe(true);
		expect(await preparedCopy(studio, archived)).toContain("₹175 due");
		await create(paymentFor(archived, "0.01", { method: "Other" }));
		const archivePaid = await load();
		expect(archivePaid.payments[0]).toMatchObject({
			method: "Other",
			amount: "1",
		});
		expect(readBalances(archivePaid)).toMatchObject({
			cash: 50001n,
			credits: 0n,
			balance: 17499n,
		});
		expect(archivePaid.prices).toEqual(agreed.prices);
		expect(archivePaid.items).toEqual(archived.items);
	},
);

pricingTest(
	"G,H · split, additional work, held order and precise month attribution",
	async ({ studio }) => {
		const {
			book,
			open,
			create,
			act,
			uuid,
			price,
			line,
			usual,
			contact,
			wearer,
			pool,
			a,
		} = studio;
		const id = await create({
			...book,
			command: uuid(),
			booking: "2026-01-31",
			items: [{ ...book.items[0], quantity: 3, wearer }],
		});
		const load = () => open(id);
		const first = await load();
		const item = first.items[0]!.item;
		const quote = {
			...price,
			lines: [{ ...line, rate: "350", quantity: "3", override: "1000" }],
			shares: [{ item, amount: "" }],
		};
		await create({ op: "confirm", command: uuid(), version: 1, id, quote });
		await create({
			op: "hold",
			command: uuid(),
			version: 2,
			id,
			item,
			reason: "Waiting for lining",
		});
		const waiting = await load();
		await create(paymentFor(waiting, "500"));
		const deposit = await load();
		expect(deposit.items).toEqual(waiting.items);
		expect(
			await act({ op: "list", page: 0, filter: "Booked", wearer: contact }),
		).toMatchObject({ rows: [{ items: [], money: deposit.money }] });
		for (const version of [4, 5])
			await create({ op: "split", id, item, version, command: uuid() });
		const split = await load();
		expect(split.items.map((i) => i.agreed)).toEqual([
			"33334",
			"33333",
			"33333",
		]);
		expect(split.money).toEqual(deposit.money);
		expect(split.payments).toEqual(deposit.payments);
		const extra = {
			...quote,
			extraFor: split.prices[0]!.id,
			lines: [{ ...line, quantity: "1", rate: "125" }],
		};
		await create({
			op: "estimate",
			id,
			version: 6,
			quote: extra,
			command: uuid(),
		});
		const pendingCopy = await preparedCopy(studio, await load());
		expect(pendingCopy).toContain("Additional price pending");
		expect(pendingCopy).not.toMatch(/125|Waiting for lining/);
		expect(pendingCopy).toContain("On hold");
		expect(pendingCopy).toContain("₹500 due on agreed work only");
		const estimate = await load();
		expect(readBalances(estimate)).toMatchObject({
			balance: 50000n,
			incomplete: true,
		});
		await create({
			op: "confirm",
			id,
			version: 7,
			quote: { ...extra, replaces: estimate.prices[1]!.id },
			command: uuid(),
		});
		const agreed = await load();
		expect(readBalances(agreed)).toMatchObject({
			balance: 62500n,
			incomplete: false,
		});
		expect(await act(slipRequest(estimate))).toEqual({ status: "conflict" });
		const confirmedCopy = await preparedCopy(studio, agreed);
		expect(confirmedCopy).toContain("₹625 due\nAgreed ₹1,125");
		expect(confirmedCopy).toContain("Stitching · ₹125");
		const rate = await create(usual);
		await create({
			...usual,
			id: rate,
			command: uuid(),
			version: 1,
			rate: { ...usual.rate, rate: "750" },
		});
		const edit = editable(agreed);
		edit.items[0]!.delivery = "2027-01-03";
		edit.items.push({ ...edit.items[0]!, item: null });
		await create({ ...edit, op: "update", command: uuid(), id, version: 8 });
		const copy = await load();
		expect(copy.items[3]!.agreed).toBeNull();
		expect(copy.payments).toEqual(deposit.payments);
		expect(readBalances(copy)).toMatchObject({
			balance: 62500n,
			incomplete: true,
		});
		expect(
			await run(
				pool,
				a,
				false,
				async ({ tx }) =>
					(
						await tx.query(
							`select sum(amount)::text as cash, count(*) as entries from payment
 where order_id=$1 and day >=date '2026-02-01' and day<date '2026-03-01'`,
							[id],
						)
					).rows[0],
			),
		).toEqual({ cash: "50000", entries: "1" });
		const splitLeaves = await expectLedger(studio, copy, 112500n, true, [
			["receipt", 50000n],
		]);
		expect(splitLeaves.map((s) => s.amount).sort()).toEqual([
			"12500",
			"33333",
			"33333",
			"33334",
		]);
		const withSet = editable(copy);
		withSet.items.push(
			{ ...book.items[1]!, job: "Kurti" },
			{ ...book.items[2]!, job: "Straight pant" },
		);
		await create({
			...withSet,
			op: "update",
			command: uuid(),
			id,
			version: copy.version,
		});
		const setOrder = await load();
		const [top, bottom] = setOrder.items.slice(-2);
		await create({
			op: "confirm",
			id,
			version: setOrder.version,
			command: uuid(),
			quote: {
				...price,
				shares: [
					{ item: top!.item, amount: "650" },
					{ item: bottom!.item, amount: "350" },
				],
				lines: [
					{ ...line, quantity: "1", rate: "650" },
					{ ...line, quantity: "1", rate: "350" },
				],
			},
		});
		await create(paymentFor(await load(), "101.01", { method: "Cash" }));
		await create(
			paymentFor(await load(), "50.25", {
				kind: "credit",
				method: "",
				note: "Agreed reduction",
			}),
		);
		// Add four independently dated jobs to exercise a ten-piece family.
		const ten = await load();
		const more = editable(ten);
		for (let n = 0; n < 4; n++)
			more.items.push({
				...more.items[3]!,
				wearer: contact,
				item: null,
				delivery: "2027-02-0" + (n + 1),
			});
		await create({
			...more,
			op: "update",
			command: uuid(),
			id,
			version: ten.version,
		});
		const mixed = await load();
		const slip = await preparedCopy(studio, mixed);
		expect(slip.match(/Delivery /g)).toHaveLength(10);
		expect(slip).toContain("Items 1 + 2 + 3 together");
		expect(slip).toContain("₹1,473.74 due on agreed work only");
		expect(slip.match(/₹125/g)).toHaveLength(1);
		expect(slip).not.toContain("₹666.67");
		expect(slip).toContain("Delivery 4 Feb 2027");
		await expectLedger(studio, mixed, 212500n, true, [
			["receipt", 50000n],
			["receipt", 10101n],
			["credit", 5025n],
		]);
		expect(readBalances(mixed).balance).toBe(147374n);
		for (const who of [contact, wearer]) {
			const history = await act({
				op: "list",
				page: 0,
				filter: "Booked",
				wearer: who,
			});
			expect(history).toMatchObject({ rows: [{ id, money: mixed.money }] });
			if (history.status !== "listed") throw Error(history.status);
			expect(history.rows[0]?.items.every((item) => item.wearer === who)).toBe(
				true,
			);
		}
	},
);

pricingTest(
	"F,H · recorded change of plan and paise boundaries stay exact",
	async ({ studio }) => {
		const { book, open, create, uuid, price, line } = studio;
		const confirm = async (order: Order, quote: Quote) => {
			await create({
				op: "confirm",
				id: order.id,
				version: order.version,
				command: uuid(),
				quote,
			});
			return open(order.id);
		};
		const booked = await open(
			await create({
				...book,
				command: uuid(),
				items: [{ ...book.items[0]!, quantity: 1 }, ...book.items.slice(1)],
			}),
		);
		const individual = await confirm(booked, {
			...price,
			shares: [{ item: booked.items[0]!.item, amount: "" }],
			lines: [{ ...line, quantity: "1", rate: "600" }],
		});
		const active = await confirm(individual, {
			...price,
			shares: [
				{ item: booked.items[1]!.item, amount: "650" },
				{ item: booked.items[2]!.item, amount: "350" },
			],
			lines: [{ ...line, quantity: "1", rate: "1000" }],
		});
		await create(paymentFor(active, "500"));
		await create(paymentFor(await open(active.id), "1100"));
		await create(
			paymentFor(await open(active.id), "100", {
				kind: "refund",
				method: "Cash",
				note: "Returned",
			}),
		);
		await create(
			paymentFor(await open(active.id), "100", {
				kind: "credit",
				method: "",
				note: "Reduction",
			}),
		);
		const changed = await open(active.id);
		expect(await preparedCopy(studio, changed)).toContain(
			"Settled · ₹0 due\nAgreed ₹1,600\nReceived after refunds ₹1,500\nPrice reductions ₹100",
		);
		const leaves = await expectLedger(studio, changed, 160000n, false, [
			["receipt", 50000n],
			["receipt", 110000n],
			["refund", -10000n],
			["credit", 10000n],
		]);
		expect(readBalances(changed)).toMatchObject({
			cash: 150000n,
			credits: 10000n,
			balance: 0n,
		});
		// Model a future excluded allocation in the input only. No refund is inferred.
		const allocations = [
			...leaves.map((s) => ({ active: true, amount: BigInt(s.amount) })),
			{ active: false, amount: 60000n },
		];
		expect(allocations.reduce((sum, s) => sum + s.amount, 0n)).toBe(220000n);
		expect(
			allocations
				.filter((s) => s.active)
				.reduce((sum, s) => sum + s.amount, 0n) -
				150000n -
				10000n,
		).toBe(0n);

		const onePiece = async () =>
			open(
				await create({
					...book,
					command: uuid(),
					items: [{ ...book.items[0]!, quantity: 1 }],
				}),
			);
		const decimal = await onePiece();
		const decimalPrice = await confirm(decimal, {
			...price,
			shares: [{ item: decimal.items[0]!.item, amount: "" }],
			lines: [{ ...line, quantity: "1", rate: "112.78" }],
		});
		await create(paymentFor(decimalPrice, "100.01"));
		await create(
			paymentFor(await open(decimal.id), "0.77", {
				kind: "credit",
				method: "",
				note: "Rounded",
			}),
		);
		const exact = await open(decimal.id);
		await expectLedger(studio, exact, 11278n, false, [
			["receipt", 10001n],
			["credit", 77n],
		]);
		expect(await preparedCopy(studio, exact)).toContain(
			"₹12 due\nAgreed ₹112.78\nReceived ₹100.01\nPrice reductions ₹0.77",
		);
		expect(readBalances(exact).balance).toBe(1200n);

		const halves = await onePiece();
		const half = { ...line, quantity: "0.5", rate: "0.01" };
		const rounded = await confirm(halves, {
			...price,
			shares: [{ item: halves.items[0]!.item, amount: "" }],
			lines: [half, half],
		});
		await create(paymentFor(rounded, "0.01"));
		const onePaise = await open(halves.id);
		await expectLedger(studio, onePaise, 2n, false, [["receipt", 1n]]);
		expect(readBalances(onePaise).balance).toBe(1n);
	},
);

pricingTest(
	"Limits · free work, cash overflow masked by refund, receipt-only forgery",
	async ({ studio }) => {
		const { open, create, act, uuid, book, price, line, a, pool } = studio;
		const id = await create({
			...book,
			command: uuid(),
			items: [{ ...book.items[0], quantity: 1 }],
		});
		const first = await open(id);
		const quote = {
			...price,
			shares: [{ item: first.items[0]!.item, amount: "" }],
			lines: [{ ...line, quantity: "1", rate: "0" }],
		};
		await create({ op: "confirm", id, version: 1, quote, command: uuid() });
		const free = await open(id);
		expect(readBalances(free)).toMatchObject({
			charges: 0n,
			incomplete: false,
			balance: 0n,
		});
		expect(await preparedCopy(studio, free)).toContain("No charge · ₹0 due");
		expect(await preparedCopy(studio, free)).toContain("₹0 due");
		await create(paymentFor(free, "92233720368547758.07"));
		await create(
			paymentFor(await open(id), "0.01", {
				kind: "refund",
				note: "Test return",
			}),
		);
		const paid = await open(id);
		await expectLedger(studio, paid, 0n, false, [
			["receipt", 9223372036854775807n],
			["refund", -1n],
		]);
		expect(readBalances(paid)).toMatchObject({
			cash: 9223372036854775806n,
			balance: -9223372036854775806n,
		});
		expect((await act(paymentFor(paid, "0.01"))).status).toBe("blocked");
		await expect(
			run(pool, a, true, ({ tx, actor, workspace }) =>
				tx.query(
					"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'order:payment',$4,$5,'forged')",
					[workspace, actor, uuid(), id, paid.version + 1],
				),
			),
		).rejects.toMatchObject({ code: "23514" });
		await expect(
			run(pool, a, true, async ({ tx, actor, workspace }) => {
				const command = uuid();
				await tx.query(
					`insert into payment(workspace,id,order_id,contact,actor,command,version,kind,amount,method,day,note)
 values($1,gen_random_uuid(),$2,$3,$4,$5,$6,'receipt',1,'Cash','2026-02-01','')`,
					[workspace, id, paid.contact, actor, command, paid.version + 1],
				);
				await tx.query("update work_order set version=version+1 where id=$1", [
					id,
				]);
				await tx.query(
					"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'order:payment',$4,$5,'test')",
					[workspace, actor, command, id, paid.version + 1],
				);
			}),
		).rejects.toMatchObject({ code: "23514" });
		expect(await open(id)).toEqual(paid);
	},
);

pricingTest(
	"T016 keeps allocations and settlements independent and serialises terminal actions",
	async ({ studio }) => {
		const { act, a, b, create, open, items, book, uuid, pool, line } = studio;
		const service = { ...items[0]!, quantity: 1, job: "Alteration" };
		const id = await create({
			...book,
			command: uuid(),
			items: [service, { ...service, job: "Saree fall" }, ...items.slice(1)],
		});
		const first = await open(id);
		const [one, two, top, bottom] = first.items.map((i) => i.item) as [
			string,
			string,
			string,
			string,
		];
		const command = async () => ({
			id,
			version: (await open(id)).version,
			command: uuid(),
		});
		const quote = async (shares: Quote["shares"], rate: string) =>
			create({
				...(await command()),
				op: "confirm",
				quote: {
					shares,
					lines: [{ ...line, quantity: "1", rate }],
					extraFor: null,
					replaces: null,
					final: "",
					discount: "",
					reason: "",
				},
			});
		await quote([{ item: one, amount: "" }], "600");
		await quote([{ item: two, amount: "" }], "600");
		await quote(
			[
				{ item: top, amount: "650" },
				{ item: bottom, amount: "350" },
			],
			"1000",
		);
		const payment = async (
			kind: "receipt" | "refund" | "credit",
			amount: string,
		) => {
			const current = await open(id);
			return act({
				...(await command()),
				op: "payment",
				contact: current.contact,
				contactVersion: current.contactVersion,
				wearers: current.items.map((i) => ({
					item: i.item,
					revision: i.revision,
				})),
				payment: {
					kind,
					amount,
					day: current.today,
					method: kind === "credit" ? "" : "Cash",
					original: null,
					note: "Fixture settlement",
				},
			});
		};
		expect(await payment("receipt", "500")).toMatchObject({ status: "saved" });
		const festival = await run(pool, a, false, (c) => overview(c, first.booking.slice(0, 7)));
		expect(festival).toMatchObject({
			monthly: { orders: 1, value: "220000" },
			collections: [{ order: id, money: { charges: "220000", received: "50000" } }],
		});
		const progress = async (item: string, progress: object) =>
			act({ ...(await command()), op: "progress", item, progress });
		expect(await progress(top, { step: "stitch" })).toMatchObject({
			status: "blocked",
		});
		expect(await progress(one, { step: "stitch" })).toMatchObject({
			status: "saved",
		});
		expect(
			await progress(one, { step: "ready", checks: Array(6).fill("Checked") }),
		).toMatchObject({ status: "saved" });
		const handover = {
			...(await command()),
			op: "deliver",
			pieces: [one, two],
		};
		expect(await act(handover)).toMatchObject({ status: "blocked" });
		expect((await open(id)).items[0]?.progress).toBe("Ready");
		const valid = { ...handover, pieces: [one] };
		expect(await act(valid, b)).toMatchObject({ status: "missing" });
		const delivered = await act(valid);
		expect(delivered).toMatchObject({ status: "saved" });
		expect(await act(valid)).toEqual(delivered);
		expect(await act(handover)).toMatchObject({ status: "conflict" });
		const cancel = async (item: string, fee = "0") => ({
			...(await command()),
			op: "cancel",
			item,
			cancellation: {
				reason: "Fixture cancellation",
				fee,
				disposition: "Keep on this order",
			},
		});
		expect(await act(await cancel(one))).toMatchObject({ status: "blocked" });
		const cancelTwo = await cancel(two);
		const committed = await act(cancelTwo);
		expect(committed).toMatchObject({ status: "saved" });
		expect(await act(cancelTwo)).toEqual(committed);
		expect(await payment("receipt", "1100")).toMatchObject({ status: "saved" });
		expect(await payment("credit", "100")).toMatchObject({ status: "saved" });
		expect(await payment("refund", "100")).toMatchObject({ status: "saved" });
		const settled = await open(id);
		expect(settled.stage).toBe("Partly delivered");
		expect(settled.money).toEqual({
			charges: "160000",
			incomplete: false,
			received: "160000",
			returned: "10000",
			credits: "10000",
		});
		const afterDelivery = await run(pool, a, false, (c) =>
			overview(c, settled.booking.slice(0, 7)),
		);
		expect(afterDelivery).toMatchObject({ monthly: { orders: 1, value: "160000" }, collections: [] });
		expect(await preparedCopy({ pool, a }, settled)).toContain(
			"Settled · ₹0 due",
		);
		expect(await act(await cancel(bottom))).toMatchObject({ status: "saved" });
		const reduced = await open(id);
		expect(reduced.money.charges).toBe("125000");
		expect(reduced.items.find((i) => i.item === top)?.agreed).toBe("65000");
		expect(await preparedCopy({ pool, a }, reduced)).toContain(
			"Remaining agreed price for Set 1 · ₹650",
		);
		expect(await act(await cancel(top, "25"))).toMatchObject({
			status: "saved",
		});
		expect((await open(id)).money.charges).toBe("62500");
		const repair = { ...(await command()), op: "repair", item: one };
		const repairId = await create(repair);
		expect(await create(repair)).toBe(repairId);
		const draft = await open(repairId);
		expect(draft.items[0]).toMatchObject({
			wearer: first.items[0]?.wearer,
			repairOf: { order: id, item: one },
			job: "Alteration",
		});
		expect(draft.booked).toBe(false);
		expect(draft.money.charges).toBeNull();
		expect((await open(id)).items[0]?.progress).toBe("Delivered");

		const suitId = await create({
			...book,
			command: uuid(),
			items: items.slice(1),
		});
		const suit = await open(suitId);
		const [left, right] = suit.items.map((i) => i.item) as [string, string];
		await create({
			op: "confirm",
			id: suitId,
			version: 1,
			command: uuid(),
			quote: {
				shares: [
					{ item: left, amount: "650" },
					{ item: right, amount: "350" },
				],
				lines: [{ ...line, quantity: "1", rate: "1000" }],
				extraFor: null,
				replaces: null,
				final: "",
				discount: "",
				reason: "",
			},
		});
		await create({
			op: "cancel",
			id: suitId,
			version: 2,
			command: uuid(),
			item: right,
			cancellation: {
				reason: "Drop the second piece",
				fee: "0",
				disposition: "No deposit",
			},
		});
		expect((await open(suitId)).money).toMatchObject({
			charges: "65000",
			incomplete: false,
		});

		const handoverId = await create({
			...book,
			command: uuid(),
			items: [service, { ...service, job: "Saree fall" }],
		});
		const readyWork = await open(handoverId);
		for (const item of readyWork.items) {
			for (const progress of [
				{ step: "stitch" },
				{ step: "ready", checks: Array(6).fill("Checked") },
			])
				await create({
					op: "progress",
					id: handoverId,
					item: item.item,
					progress,
					command: uuid(),
					version: (await open(handoverId)).version,
				});
		}
		const ready = await open(handoverId);
		const both = {
			op: "deliver",
			id: handoverId,
			command: uuid(),
			version: ready.version,
			pieces: ready.items.map((i) => i.item),
		};
		await create({
			op: "payment",
			id: handoverId,
			command: uuid(),
			version: ready.version,
			contact: ready.contact,
			contactVersion: ready.contactVersion,
			wearers: ready.items.map((i) => ({ item: i.item, revision: i.revision })),
			payment: {
				kind: "receipt",
				amount: "100",
				day: ready.today,
				method: "Cash",
				original: null,
				note: "Before handover",
			},
		});
		expect(await act(both)).toMatchObject({ status: "conflict" });
		expect((await open(handoverId)).items.map((i) => i.progress)).toEqual([
			"Ready",
			"Ready",
		]);
		await create({ ...both, command: uuid(), version: ready.version + 1 });
		const completed = await open(handoverId);
		expect(completed.stage).toBe("Delivered");
		for (const item of completed.items)
			expect(item.events.find((e) => e.action === "deliver")).toMatchObject({
				version: ready.version + 2,
				day: ready.today,
			});

		const raceId = await create({ ...book, command: uuid(), items: [service] });
		const race = await open(raceId);
		const item = race.items[0]!.item;
		const write = { id: raceId, item };
		await create({
			...write,
			version: 1,
			command: uuid(),
			op: "progress",
			progress: { step: "stitch" },
		});
		await create({
			...write,
			version: 2,
			command: uuid(),
			op: "progress",
			progress: { step: "ready", checks: Array(6).fill("Checked") },
		});
		const delivery = {
			id: raceId,
			version: 3,
			command: uuid(),
			op: "deliver",
			pieces: [item],
		};
		const cancellation = {
			...write,
			version: 3,
			command: uuid(),
			op: "cancel",
			cancellation: {
				reason: "Changed plan",
				fee: "0",
				disposition: "No deposit",
			},
		};
		const result = await Promise.all([act(delivery), act(cancellation)]);
		expect(result.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
		const winner = await open(raceId);
		expect(
			winner.items[0]?.events.filter(
				(e) => e.action === "deliver" || e.action === "cancel",
			),
		).toHaveLength(1);
	},
);

pricingTest("T016 guards booking dates and checks every dated progress fact", async ({ studio }) => {
	const { a, act, book, create, items, open, pool, uuid } = studio;
	const orderId = await create({
		...book,
		command: uuid(),
		items: [{ ...items[0]!, job: "Saree fall", quantity: 1 }],
	});
	const order = await open(orderId);
	const item = order.items[0]!.item;
	for (const [index, step] of ["stitch", "trial", "trial", "stitch"].entries())
		await create({
			op: "progress",
			id: orderId,
			item,
			version: index + 1,
			command: uuid(),
			progress: { step },
		});
	const saved = await open(orderId);
	expect(saved.firstWorkDay).toBe(saved.today);
	const input = editable(saved);
	const changeDate = {
		...input,
		op: "update",
		id: orderId,
		version: saved.version,
		command: uuid(),
		booking: "2099-01-01",
		items: input.items.map((i) => ({ ...i, trial: "", delivery: "2099-01-02" })),
	};
	expect(await act(changeDate)).toMatchObject({ status: "blocked" });
	await expect(
		run(pool, a, true, ({ tx, workspace }) =>
			tx.query("update work_order set booking=$3 where (workspace,id)=($1,$2)", [
				workspace,
				orderId,
				changeDate.booking,
			]),
		),
	).rejects.toMatchObject({ code: "23514" });
	const rows = await run(pool, a, false, async ({ tx, workspace }) =>
		(await tx.query(
			`select piece_integrity_ready() as ready,
			 piece_event_matches_history(e) as saved,
			 piece_event_matches_history(jsonb_populate_record(e, jsonb_build_object('day',e.day-1))) as out_of_sequence,
			 piece_event_matches_history(jsonb_populate_record(e, jsonb_build_object('day',e.day+1))) as future,
			 piece_event_matches_history(jsonb_populate_record(e, '{"action":"deliver"}'::jsonb)) as invalid_stage
			 from item_event e where (workspace,item,version)=($1,$2,4)`,
			[workspace, item],
		)).rows,
	);
	expect(rows).toEqual([
		{ ready: true, saved: true, out_of_sequence: false, future: false, invalid_stage: false },
	]);
	expect((await open(orderId)).version).toBe(saved.version);
});

pricingTest("T017 saves scoped service fittings, corrections and feedback without changing the ledger", async ({ studio }) => {
	const { a, b, act, book, create, items, open, pool, uuid } = studio;
	const id = await create({
		...book, command: uuid(),
		items: [{ ...items[0]!, job: "Alteration", quantity: 1 }],
	});
	const first = await open(id);
	const item = first.items[0]!.item;
	const fitting = {
		kind: "fitting",
		day: first.today,
		cut: null,
		replaces: null,
		area: "Hem",
		scope: "Full round at the marked edge",
		issue: "Too narrow",
		direction: "Increase",
		amount: { raw: "½", unit: "in" },
		cause: "Sewing error",
		action: "Release the seam",
		outcome: "Checked after sewing",
		charge: "Included fix",
		quote: null,
		reuse: null,
	};
	const capture = { op: "fitting", id, item, version: 1, command: uuid(), fitting };
	expect(await act(capture, b)).toMatchObject({ status: "missing" });
	expect(await act({ ...capture, item: uuid() })).toMatchObject({ status: "missing" });
	expect(await act({ ...capture, fitting: { ...fitting, cut: uuid() } })).toMatchObject({ status: "blocked" });
	expect(await act({ ...capture, fitting: { ...fitting, reuse: "blouse_hem_round/both/front" } })).toMatchObject({ status: "blocked" });
	const result = await act(capture);
	expect(result).toMatchObject({ status: "saved", version: 2 });
	expect(await act(capture)).toEqual(result);
	expect(await act({ ...capture, command: uuid() })).toMatchObject({ status: "conflict" });
	expect(await act({ ...capture, fitting: { ...fitting, area: "Sleeve" } })).toMatchObject({ status: "conflict" });
	const evidence = (await open(id)).items[0]!.fittingBook?.history[0];
	expect(evidence).toMatchObject({ cut: null, facts: { delta: 127000000, cause: "Sewing error" } });
	expect(await act({ ...capture, version: 2, command: uuid(), fitting: {
		...fitting, replaces: evidence!.id, outcome: "Released one seam",
	} })).toMatchObject({ status: "saved", version: 3 });
	const money = (await open(id)).money;
	for (const step of [{ step: "stitch" }, { step: "ready", checks: Array(6).fill("Checked") }]) {
		await create({ op: "progress", id, item, command: uuid(), version: (await open(id)).version, progress: step });
	}
	await create({ op: "deliver", id, command: uuid(), version: 5, pieces: [item] });
	expect(await act({ ...capture, version: 6, command: uuid() })).toMatchObject({ status: "blocked" });
	await create({ ...capture, version: 6, command: uuid(), fitting: {
		kind: "feedback", day: first.today, cut: null, replaces: null, outcome: "Comfortable at handover",
	} });
	const saved = await open(id);
	expect(saved.items[0]?.progress).toBe("Delivered");
	expect(saved.items[0]?.fittingBook?.history).toHaveLength(3);
	expect(saved.money).toEqual(money);
	const integrity = await run(pool, a, false, async ({ tx, workspace }) =>
		(await tx.query("select bool_and(fitting_integrity(f)) valid from fitting f where workspace=$1", [workspace])).rows[0],
	);
	expect(integrity).toEqual({ valid: true });
});

pricingTest("T018 derives scoped capacity and month totals from the saved stages and ledger", async ({ studio }) => {
	const { pool, a, b, open, book, items, create, uuid, initial, line, price } = studio;
	const currentMonth = initial.today.slice(0, 7);
	const booking = shiftDay(currentMonth + "-01", -2);
	const delivery = shiftDay(weekOf(initial.today), 9);
	const planning = { id: uuid(), version: 0, unit: "cm" as const, weeklyCapacity: 4, deliveryBufferDays: 2 };
	const settings = await scoped(pool, a.actor, planning);
	expect(settings).toMatchObject({ status: "saved", committed: 1 });
	expect(await scoped(pool, a.actor, planning)).toEqual(settings);
	expect(await scoped(pool, a.actor, { ...planning, weeklyCapacity: 5 })).toMatchObject({ status: "conflict" });
	expect(await scoped(pool, a.actor, { ...planning, id: uuid(), weeklyCapacity: 5 }))
		.toMatchObject({ status: "conflict", current: { weeklyCapacity: 4 } });
	expect(await scoped(pool, a.actor, { stop: planning.id })).toEqual(settings);
	const delayed = { ...planning, id: uuid(), version: 1, weeklyCapacity: 17, deliveryBufferDays: 3 };
	expect(await scoped(pool, a.actor, delayed.id)).toMatchObject({ status: "missing" });
	const stopped = await scoped(pool, a.actor, { stop: delayed.id });
	expect(stopped).toMatchObject({
		status: "abandoned",
		committed: null,
		current: { version: 1, weeklyCapacity: 4, deliveryBufferDays: 2 },
	});
	expect(await scoped(pool, a.actor, { stop: delayed.id })).toEqual(stopped);
	expect(await scoped(pool, a.actor, delayed)).toEqual(stopped);
	expect(await scoped(pool, a.actor, delayed.id)).toEqual(stopped);
	expect(await scoped(pool, b.actor, delayed.id)).toMatchObject({ status: "missing" });

	const id = await create({
		...book, booking, command: uuid(),
		items: [{ ...items[0]!, quantity: 1, job: "Alteration", delivery }],
	});
	const first = await open(id);
	const item = first.items[0]!.item;
	const request = { op: "forecast" as const, order: id, version: first.version,
		pieces: [{ item, delivery, quantity: 1 }] };
	expect(await run(pool, b, false, (c) => forecast(c, request))).toEqual({ status: "missing" });
	expect(await run(pool, a, false, (c) => forecast(c, request))).toMatchObject({
		status: "forecast", weeklyCapacity: 4, deliveryBufferDays: 2,
		weeks: [{ week: weekOf(delivery), current: 1, projected: 1 }],
	});
	expect(await open(id)).toEqual(first);

	await create({ op: "confirm", id, version: first.version, command: uuid(),
		quote: { ...price, shares: [{ item, amount: "" }], lines: [{ ...line, quantity: "1", rate: "600" }] },
	});
	await create(paymentFor(await open(id), "500", { day: initial.today }));
	const now = await run(pool, a, false, (c) => overview(c, currentMonth));
	expect(now).toMatchObject({ monthly: { orders: 0, value: "0", net: "50000" } });
	const before = await run(pool, a, false, (c) => overview(c, booking.slice(0, 7)));
	expect(before).toMatchObject({ monthly: { orders: 1, value: "60000", net: "0" } });

	await create({ op: "cancel", id, item, version: (await open(id)).version, command: uuid(),
		cancellation: { reason: "Cancelled after preparation", fee: "25", disposition: "Refund separately" },
	});
	await create(paymentFor(await open(id), "10", { kind: "refund", day: initial.today, note: "Partial cash refund" }));
	const cancelled = await run(pool, a, false, (c) => overview(c, booking.slice(0, 7)));
	expect(cancelled).toMatchObject({ work: [], monthly: { orders: 0, value: "2500", net: "0" } });
	expect(await run(pool, a, false, (c) => overview(c, currentMonth))).toMatchObject({ monthly: { net: "49000" } });
	expect(await run(pool, b, false, (c) => overview(c, currentMonth))).toMatchObject({
		weeklyCapacity: null, collections: [], monthly: { orders: 0, value: "0", net: "0" },
	});
});
