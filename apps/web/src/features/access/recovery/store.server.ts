import type { Pool, PoolClient } from "pg";
import {
	boundAuth,
	resolveWorkspace,
	live,
	scope,
	transaction,
} from "../../../server/transaction";
import { issueCode, verifyKey } from "../../../server/codes";
import type { ResetInput, SecurityInput } from "./model";

type Principal = { actor: string; session: string };
const denied = { status: "denied" } as const;
const invalid = { status: "invalid" } as const;
const conflict = { status: "conflict" } as const;
const active = "used is null and revoked is null and expires>clock_timestamp()";
function device(agent: string | null) {
	return agent?.match(/Edg\//)
		? "Edge"
		: agent?.match(/Firefox|FxiOS/)
			? "Firefox"
			: agent?.match(/Chrome|CriOS/)
				? "Chrome"
				: agent?.includes("Safari")
					? "Safari"
					: "Browser";
}
async function count(tx: PoolClient, workspace: string, actor: string) {
	const result = await tx.query<{ remaining: number }>(
		`select count(*)::int as remaining from recovery_code where workspace=$1 and actor=$2 and ${active}`,
		[workspace, actor],
	);
	return result.rows[0]?.remaining ?? 0;
}
export function summary(
	pool: Pool,
	{ actor, session }: Principal,
	pending?: string,
) {
	return transaction(pool, async (tx) => {
		const owner = await scope(tx, actor, false);
		if (!owner || !(await live(tx, actor, session))) return denied;
		const receipt = pending
			? (
					await tx.query(
						"select 1 from receipt where workspace=$1 and actor=$2 and command=$3 and operation in ('security:generate','security:replace')",
						[owner.workspace, actor, pending],
					)
				).rowCount === 1
			: null;
		const devices = await tx.query<{
			id: string;
			user_agent: string | null;
			created_at: Date;
			expires_at: Date;
		}>(
			`select id,user_agent,created_at,expires_at from session
 where user_id=$1 and expires_at>clock_timestamp() order by (id=$2) desc,created_at desc limit 51`,
			[actor, session],
		);
		return {
			status: "ok",
			receipt,
			version: owner.version,
			remaining: await count(tx, owner.workspace, actor),
			more: devices.rows.length > 50,
			sessions: devices.rows.slice(0, 50).map((row) => ({
				id: row.id,
				current: row.id === session,
				device: device(row.user_agent),
				created: row.created_at.toISOString(),
				expires: row.expires_at.toISOString(),
			})),
		} as const;
	});
}

async function rotate(tx: PoolClient, workspace: string, actor: string) {
	const generation = crypto.randomUUID();
	const sheet = Array.from({ length: 8 }, issueCode);
	await tx.query(
		"update recovery_code set revoked=now() where workspace=$1 and actor=$2 and used is null and revoked is null",
		[workspace, actor],
	);
	await tx.query(
		`insert into recovery_code(workspace,actor,verifier,expires,generation)
 select $1,$2,d,statement_timestamp()+interval '1 year',$4 from unnest($3::text[]) d`,
		[workspace, actor, sheet.map((c) => c.verifier), generation],
	);
	return { codes: sheet.map((c) => c.printed), generation };
}
async function advance(tx: PoolClient, workspace: string) {
	if (
		(
			await tx.query(
				"update workspace set security_version=security_version+1 where id=$1",
				[workspace],
			)
		).rowCount !== 1
	)
		throw Error();
}
export function change(
	pool: Pool,
	{ actor, session }: Principal,
	input: SecurityInput,
) {
	return transaction(pool, async (tx) => {
		const { action, id, version } = input;
		const fingerprint = verifyKey(
			JSON.stringify(["security", version, action]),
		);
		async function check(lock: boolean) {
			const owner = await scope(tx, actor, lock);
			if (!owner || !(await live(tx, actor, session))) return denied;
			const previous = (
				await tx.query<{ fingerprint: string }>(
					"select fingerprint from receipt where workspace=$1 and actor=$2 and command=$3",
					[owner.workspace, actor, id],
				)
			).rows[0];
			if (previous)
				return previous.fingerprint === fingerprint
					? ({ status: "recorded" } as const)
					: conflict;
			if (owner.version !== version) return conflict;
			return owner;
		}
		const before = await check(false);
		if ("status" in before) return before;
		const context = await boundAuth(tx).$context;
		const hash = (
			await tx.query<{ password: string | null }>(
				"select password from account where user_id=$1 and provider_id='credential'",
				[actor],
			)
		).rows[0]?.password;
		if (
			!hash ||
			!(await context.password.verify({ hash, password: input.password }))
		)
			return invalid;
		const owner = await check(true);
		if ("status" in owner) return owner;
		const { workspace } = owner;
		let sheet = null;
		if (action.kind === "generate" || action.kind === "replace") {
			if (
				(action.kind === "generate") !==
				((await count(tx, workspace, actor)) === 0)
			)
				return conflict;
			sheet = await rotate(tx, workspace, actor);
		} else {
			if (action.kind === "remove" && action.target === session) return invalid;
			// The adapter accepts IDs, unlike the public endpoint which expects a token.
			const removed = await context.adapter.deleteMany({
				model: "session",
				where: [
					{ field: "userId", value: actor },
					action.kind === "remove"
						? { field: "id", value: action.target }
						: { field: "id", operator: "ne", value: session },
				],
			});
			if (action.kind === "remove" && removed !== 1) return invalid;
			if (!(await live(tx, actor, session))) throw Error();
		}
		await advance(tx, workspace);
		await tx.query(
			"insert into receipt(workspace,actor,command,fingerprint,operation,version) values($1,$2,$3,$4,$5,$6)",
			[
				workspace,
				actor,
				id,
				fingerprint,
				"security:" + action.kind,
				version + 1,
			],
		);
		return {
			status: "changed",
			codes: sheet?.codes ?? null,
			generation: sheet?.generation ?? null,
		} as const;
	});
}

export function recover(pool: Pool, input: ResetInput) {
	return transaction(pool, async (tx) => {
		const context = await boundAuth(tx).$context;
		// Identical bounded Argon2 work even for a plausible but unknown address.
		const password = await context.password.hash(input.password);
		// Same lookup sequence for an unknown address and an invalid code.
		// The empty actor cannot authorise recovery, even if the DB is malformed.
		const actor =
			(
				await tx.query<{ id: string }>('select id from "user" where email=$1', [
					input.email,
				])
			).rows[0]?.id ?? "";
		const candidate = await resolveWorkspace(tx, actor);
		const match = await tx.query(
			"select 1 from recovery_code where actor=$1 and workspace=$2 and verifier=$3 and " +
				active,
			[actor, candidate ?? null, verifyKey(input.code)],
		);
		if (!actor || !candidate || !match.rowCount) return invalid;
		const prior = (
			await tx.query<{ password: string | null }>(
				"select password from account where user_id=$1 and provider_id='credential'",
				[actor],
			)
		).rows[0]?.password;
		if (
			prior &&
			(await context.password.verify({ hash: prior, password: input.password }))
		)
			return { status: "unchanged" } as const;
		const owner = await scope(tx, actor, true);
		if (!owner || owner.workspace !== candidate) return invalid;
		const { workspace } = owner;
		const taken = await tx.query(
			`update recovery_code set used=clock_timestamp() where workspace=$1 and actor=$2 and verifier=$3 and ${active}`,
			[workspace, actor, verifyKey(input.code)],
		);
		if (taken.rowCount !== 1) return invalid;
		await context.internalAdapter.updatePassword(actor, password);
		await context.internalAdapter.deleteUserSessions(actor);
		const verified = await tx.query(
			`select 1 from account where user_id=$1 and account_id=$1 and provider_id='credential' and password=$2
 and not exists(select from session where user_id=$1)`,
			[actor, password],
		);
		if (verified.rowCount !== 1) throw Error();
		const sheet = await rotate(tx, workspace, actor);
		await advance(tx, workspace);
		return { status: "changed", ...sheet } as const;
	});
}
