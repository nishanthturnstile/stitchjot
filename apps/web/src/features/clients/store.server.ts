import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { scope, transaction, live } from "../../server/transaction";
import { pendingErasures } from "../../server/privacy/pending";
import {
	digits,
	contactsPerPage,
	type Edit,
	type Person,
	type RequestData,
	type Result,
	type Summary,
	type Photo,
} from "./model";

// The property owner and the wearer can differ. Filter both private reads
// and saved upload acknowledgements against their current eligibility.
export const visiblePhoto = `
 from attachment a
 join photo_consent c on (c.workspace,c.subject,c.id)=(a.workspace,a.subject,a.id)
 join person p on (p.workspace,p.id)=(a.workspace,a.subject)
 where a.workspace=$1 and a.id=$2 and a.active and c.capture and not p.minor and not p.erased
 and (a.article is null or exists (
  select from customer_property article
  join person wearer on (wearer.workspace,wearer.id)=(article.workspace,article.wearer)
  where (article.workspace,article.item,article.id)=(a.workspace,a.item,a.article)
  and not wearer.minor and not wearer.erased
 ))`;

export type Identity = { actor: string; session: string };
export type Context = { tx: PoolClient; workspace: string; actor: string };
export function run<T>(
	pool: Pool,
	user: Identity,
	write: boolean,
	work: (c: Context) => Promise<T>,
	mode?: "erasure-recovery",
) {
	return transaction(pool, async (tx) => {
		const access = await scope(tx, user.actor, write);
		if (
			!access ||
			!(await live(tx, user.actor, user.session)) ||
			!(
				await tx.query("select 1 from workspace where id=$1 and onboarded", [
					access.workspace,
				])
			).rowCount
		)
			return { status: "denied" } as const;
		const { workspace } = access;
		const actor = user.actor;
		if (!mode && (await pendingErasures(tx, workspace, actor)).fenced)
			throw Error("Private records awaiting erasure recovery");
		const result = await work({ tx, workspace, actor });
		if (!write && !mode && (await pendingErasures(tx, workspace, actor)).fenced)
			throw Error("Private records awaiting erasure recovery");
		return result;
	});
}
export function fingerprint(input: Edit | Photo) {
	return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
export async function receipt(
	{ tx, workspace, actor }: Context,
	input: Edit | Photo | Extract<RequestData, { op: "check" }>,
): Promise<Result | undefined> {
	const values = [workspace, actor, input.command];
	const row = (
		await tx.query(
			"select operation,version,resource,fingerprint from receipt where workspace=$1 and actor=$2 and command=$3",
			values,
		)
	).rows[0];
	if (!row) {
		if (input.op !== "check") return;
		if (!input.abandon) return { status: "missing" };
		// A locked tombstone fences a delayed request when the original input was lost.
		await tx.query(
			"insert into receipt(workspace,actor,command,operation,fingerprint,version) values($1,$2,$3,'client:abandoned','-',0)",
			values,
		);
		return { status: "abandoned" };
	}
	if (row.operation === "client:abandoned") return { status: "abandoned" };
	if (
		!row.resource ||
		!row.operation.startsWith("client:") ||
		(input.op !== "check" &&
			(row.operation !== "client:" + input.op ||
				row.fingerprint !== fingerprint(input)))
	)
		return { status: "conflict" };
	const op = row.operation.slice(7);
	const visible =
		op === "photo"
			? "select 1" + visiblePhoto
			: "select 1 from person where workspace=$1 and id=$2";
	if (!(await tx.query(visible, [workspace, row.resource])).rowCount)
		return { status: "blocked" };
	return { status: "saved", op, id: row.resource, version: row.version };
}
export async function record(
	{ tx, workspace, actor }: Context,
	input: Edit | Photo,
	id: string,
	version: number,
): Promise<Result> {
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,fingerprint,version,resource) values($1,$2,$3,$4,$5,$6,$7)",
		[
			workspace,
			actor,
			input.command,
			"client:" + input.op,
			fingerprint(input),
			version,
			id,
		],
	);
	return { status: "saved", op: input.op, id, version };
}
export async function person({ tx, workspace }: Context, id: string, includeErased = false) {
	return (
		await tx.query<Person>(
			"select id,contact,name,phone,email,address,whatsapp,preferences,instructions,minor,version,erased,archived is not null as archived from person where workspace=$1 and id=$2 and ($3 or not erased)",
			[workspace, id, includeErased],
		)
	).rows[0];
}
export async function clients(c: Context, q: RequestData): Promise<Result> {
	const { tx, workspace } = c;
	if (q.op === "find") {
		// Page the matching contacts, not the joined people: never split a family.
		const matches = await tx.query<{ id: string }>(
			`select f.id from person f
 where f.workspace=$1 and f.root and (f.archived is not null)=$2 and
 (not f.erased or exists(select from person m where m.workspace=f.workspace and m.contact=f.id and not m.erased)) and
 ($3='' or ($4<>'' and strpos(f.digits,$4)>0) or strpos(lower(f.name),lower($3))>0
 or exists(select from person m where m.workspace=f.workspace and m.contact=f.id and not m.erased and strpos(lower(m.name),lower($3))>0))
 order by lower(f.name),f.id limit $5 offset $6`,
			[
				workspace,
				q.archived,
				q.term,
				/^[+() .0-9-]+$/.test(q.term) ? digits(q.term) : "",
				contactsPerPage + 1,
				(q.page ?? 0) * contactsPerPage,
			],
		);
		const ids = matches.rows.slice(0, contactsPerPage).map((m) => m.id);
		const rows = await tx.query<Summary>(
			`select p.id,p.contact,p.name,f.name as family,f.phone
 from person f join person p on p.workspace=f.workspace and (p.id=f.id or p.contact=f.id)
 where f.workspace=$1 and f.id=any($2::uuid[]) and (f.archived is not null)=$3 and not p.erased
 order by lower(f.name),f.id,p.root desc,lower(p.name),p.id`,
			[workspace, ids, q.archived],
		);
		return {
			status: "found",
			rows: rows.rows,
			more: matches.rows.length > contactsPerPage,
		};
	}
	if (q.op === "open") {
		const p = await person(c, q.id);
		if (!p) return { status: "missing" };
		const family = p.contact ? await person(c, p.contact, true) : p;
		if (!family) return { status: "missing" };
		// Siblings share a contact, not necessarily a unique phone number.
		const members = (
			await tx.query<Pick<Person, "id" | "name">>(
				"select id,name from person where workspace=$1 and (id=$2 or contact=$2) and not erased order by root desc,lower(name),id",
				[workspace, family.id],
			)
		).rows;
		const photos = p.minor
			? []
			: (
					await tx.query<{ id: string }>(
						"select id from attachment where workspace=$1 and subject=$2 and article is null and fitting is null and active order by saved desc",
						[workspace, q.id],
					)
				).rows.map((r) => r.id);
		return { status: "opened", record: { person: p, family, members, photos } };
	}
	const previous = await receipt(c, q);
	if (previous) return previous;
	if (q.op === "check") return { status: "missing" };
	const existing = q.id ? await person(c, q.id) : undefined;
	if (q.id && !existing) return { status: "missing" };
	if (existing && existing.version !== q.version) return { status: "conflict" };
	if (q.op === "archive") {
		if (!existing || existing.contact || existing.archived === q.archived)
			return { status: "blocked" };
		await tx.query(
			"update person set archived=case when $3 then now() else null end,version=version+1,saved=now() where workspace=$1 and id=$2",
			[workspace, q.id, q.archived],
		);
		return record(c, q, q.id, q.version + 1);
	}
	if (existing && (existing.contact !== q.contact || existing.archived))
		return { status: "blocked" };
	if (q.contact) {
		const family = await person(c, q.contact, !!q.id);
		if (!family || family.contact || family.archived)
			return { status: "blocked" };
		if (!q.id && family.version !== q.version) return { status: "conflict" };
	}
	const id = q.id ?? crypto.randomUUID();
	const d = q.details;
	const args = [
		workspace,
		id,
		d.name,
		d.phone,
		digits(d.phone),
		d.email,
		d.address,
		d.whatsapp,
		d.preferences,
		d.instructions,
		d.minor,
	];
	if (q.id)
		await tx.query(
			"update person set name=$3,phone=$4,digits=$5,email=$6,address=$7,whatsapp=$8,preferences=$9,instructions=$10,minor=$11,version=version+1,saved=now() where workspace=$1 and id=$2",
			args,
		);
	else
		await tx.query(
			"insert into person(workspace,id,name,phone,digits,email,address,whatsapp,preferences,instructions,minor,contact,root) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
			[...args, q.contact, !q.contact],
		);
	return record(c, q, id, q.id ? q.version + 1 : 1);
}
