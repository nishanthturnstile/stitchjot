import type { Pool } from "pg";
import {
	type Context,
	type Identity,
	run,
	person,
	receipt,
	record,
	fingerprint,
	visiblePhoto,
} from "../store.server";
import type { Photo, Result } from "../model";
import { digest, sanitise } from "../../../server/media/images";
import { unavailable } from "../diagnostics.server";
import {
	upload,
	removeIfPresent,
	type Stored,
} from "../../../server/media/objects";

export async function eligible(
	c: Context,
	q: Photo,
): Promise<Result | undefined> {
	const old = await receipt(c, q);
	if (old) return old;
	const p = await person(c, q.id);
	if (!p || p.minor || p.archived || !q.capture) return { status: "blocked" };
	if (p.contact && (await person(c, p.contact, true))?.archived !== false)
		return { status: "blocked" };
	if (q.order) {
		const match = (
			await c.tx.query(
				`select o.version from order_item i
 join work_order o on (o.workspace,o.id)=(i.workspace,i.order_id)
 join person wearer on (wearer.workspace,wearer.id)=(i.workspace,i.wearer)
 where i.workspace=$1 and i.id=$2 and not wearer.minor and not wearer.erased and
 (($4::uuid is null and i.wearer=$3) or exists(
  select from customer_property a where
  (a.workspace,a.item,a.id,a.owner)=(i.workspace,i.id,$4,$3) and a.returned is null
 )) and ($5::uuid is null or exists(
  select from fitting f where (f.workspace,f.item,f.wearer,f.id)=(i.workspace,i.id,$3,$5)
 ))`,
				[c.workspace, q.order.item, q.id, q.order.article ?? null, q.order.fitting ?? null],
			)
		).rows[0];
		if (!match) return { status: "blocked" };
		if (match.version !== q.order.version) return { status: "conflict" };
	}
	if (p.version !== q.version) return { status: "conflict" };
}
export async function readable({ tx, workspace }: Context, id: string) {
	return (
		await tx.query<Stored>(
			"select a.object,a.bytes,a.checksum" + visiblePhoto,
			[workspace, id],
		)
	).rows[0];
}
// Only a transaction that has acquired the same workspace lock as finalisation
// can fence an attempt. Age/transport failure alone never authorises deletion.
export async function fence({ tx, workspace }: Context) {
	await tx.query(
		`update upload_attempt set state='discard' where workspace=$1 and state='pending' and expires<clock_timestamp()
 and not exists(select from attachment a where a.workspace=$1 and a.object=upload_attempt.id)`,
		[workspace],
	);
	// Sample older tombstones too: a permanently missing key must not starve
	// a later candidate. Each storage operation happens outside the write lock.
	return (
		await tx.query<{ id: string }>(
			`select u.id from upload_attempt u where u.workspace=$1 and u.state='discard'
 and not exists(select from attachment a where a.workspace=u.workspace and a.object=u.id)
 order by random() limit 10`,
			[workspace],
		)
	).rows;
}
export async function cleanup(
	pool: Pool,
	user: Identity,
	reap = removeIfPresent,
) {
	const keys = await run(pool, user, true, fence);
	if (!Array.isArray(keys)) return;
	for (const { id } of keys) {
		const started = performance.now();
		try {
			if (!(await reap(id))) continue;
			await run(pool, user, true, async ({ tx, workspace }) => {
				await tx.query(
					"delete from upload_attempt where workspace=$1 and id=$2 and state='discard'",
					[workspace, id],
				);
			});
		} catch {
			unavailable("cleanup", started, "media");
		}
	}
}
export async function attach(
	pool: Pool,
	user: Identity,
	q: Photo,
	data: Uint8Array,
	mime: string,
	put = upload,
): Promise<Result> {
	if (digest(data) !== q.digest) return { status: "invalid" };
	const object = crypto.randomUUID();
	const started = performance.now();
	const start = await run(
		pool,
		user,
		true,
		async (c): Promise<Result | undefined> => {
			const stop = await eligible(c, q);
			if (stop) return stop;
			const { tx, workspace, actor } = c;
			const match = (
				await tx.query(
					"select fingerprint,state,expires>clock_timestamp() as busy from upload_attempt where workspace=$1 and actor=$2 and command=$3 order by expires desc limit 1",
					[workspace, actor, q.command],
				)
			).rows[0];
			if (match && match.fingerprint !== fingerprint(q))
				return { status: "conflict" };
			if (match?.state === "pending" && match.busy)
				return { status: "processing" };
			await tx.query(
				"update upload_attempt set state='discard' where workspace=$1 and actor=$2 and command=$3 and state='pending' and expires<=clock_timestamp()",
				[workspace, actor, q.command],
			);
			await tx.query(
				"insert into upload_attempt(workspace,id,actor,command,fingerprint,expires) values($1,$2,$3,$4,$5,clock_timestamp()+interval '2 minutes')",
				[workspace, object, actor, q.command, fingerprint(q)],
			);
		},
	);
	if (start) return start;
	let putStarted = false;
	try {
		const image = await sanitise(data, mime);
		if (!image) return { status: "invalid" };
		// A long decode can outlive the lease. Never start a storage request
		// after a sweep, cancellation or eligibility change.
		const check = await run(pool, user, true, async (c) => {
			const stop = await eligible(c, q);
			if (stop) return stop;
			const pending = await c.tx.query(
				"select 1 from upload_attempt where workspace=$1 and id=$2 and state='pending' and expires>clock_timestamp()",
				[c.workspace, object],
			);
			if (!pending.rowCount)
				return unavailable("upload", started, "finalisation");
		});
		if (check) return check;
		putStarted = true;
		await put(
			{ object, bytes: image.bytes, checksum: image.checksum },
			image.data,
		);
		return await run(pool, user, true, async (c): Promise<Result> => {
			const stop = await eligible(c, q);
			if (stop) return stop;
			const { tx, workspace, actor } = c;
			const claim = await tx.query(
				"update upload_attempt set state='committed' where workspace=$1 and id=$2 and command=$3 and actor=$4 and state='pending' and fingerprint=$5",
				[workspace, object, q.command, actor, fingerprint(q)],
			);
			if (!claim.rowCount)
				return unavailable("upload", started, "finalisation");
			const id = crypto.randomUUID();
			// One permission confirmation per photo, never reusable for another subject.
			await tx.query(
				"insert into photo_consent(workspace,id,subject,actor,capture,revision) values($1,$2,$3,$4,true,$5)",
				[workspace, id, q.id, actor, q.version],
			);
			await tx.query(
				"insert into attachment(workspace,id,subject,object,bytes,checksum,mime,width,height,item,article,fitting) values($1,$2,$3,$4,$5,$6,'image/webp',$7,$8,$9,$10,$11)",
				[
					workspace,
					id,
					q.id,
					object,
					image.bytes,
					image.checksum,
					image.width,
					image.height,
					q.order?.item ?? null,
					q.order?.article ?? null,
					q.order?.fitting ?? null,
				],
			);
			return record(c, q, id, 1);
		});
	} finally {
		// A lost COMMIT reply is not a rollback. Reacquiring the lock resolves it;
		// if PostgreSQL is unreachable leave the attempt untouched for a later sweep.
		await run(pool, user, true, async ({ tx, workspace }) => {
			await tx.query(
				putStarted
					? "update upload_attempt set state='discard' where workspace=$1 and id=$2 and state='pending'"
					: "delete from upload_attempt where workspace=$1 and id=$2 and state<>'committed'",
				[workspace, object],
			);
		}).catch(() => unavailable("cleanup", started, "database"));
	}
}
