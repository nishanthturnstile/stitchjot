import { live, resolveWorkspace } from "../../../server/transaction";
import type { Setup } from "../profile/model";
import type { Pool } from "pg";
import { createHash } from "node:crypto";
import type { Command, Saved } from "../../settings/units/model";
const columns =
	'id as workspace,version,unit,saved::text,studio,tailor,onboarded,zone,free_fix_days as "freeFixDays"';
export async function scoped(
	pool: Pool,
	actor: string,
	request?: Command | Setup | string,
	sessionId?: string,
) {
	const tx = await pool.connect();
	try {
		await tx.query("begin");
		const key = await resolveWorkspace(tx, actor);
		if (!key) {
			await tx.query("rollback");
			return { status: "denied" } as const;
		}

		const { rows } = await tx.query<Saved>(
			"select " +
				columns +
				" from workspace where id=$1" +
				(typeof request === "object" ? " for update" : ""),
			[key],
		);
		if (sessionId && !(await live(tx, actor, sessionId))) {
			await tx.query("rollback");
			return { status: "denied" } as const;
		}
		const current = rows[0];
		if (!current) throw Error();
		let status: "read" | "missing" | "saved" | "conflict" = "read";
		let committed: number | null = null;
		if (request) {
			const id = typeof request === "string" ? request : request.id;
			const previous = (
				await tx.query(
					"select version,fingerprint from receipt where workspace=$1 and actor=$2 and command=$3",
					[key, actor, id],
				)
			).rows[0];
			const operation =
				typeof request === "string"
					? null
					: "action" in request
						? request.action
						: "units";
			const fingerprint =
				typeof request === "string"
					? null
					: createHash("sha256")
							.update(
								JSON.stringify([
									operation,
									request.version,
									"studio" in request
										? [request.studio, request.tailor]
										: request.freeFixDays === undefined
											? request.unit : [request.unit, request.freeFixDays],
								]),
							)
							.digest("hex");
			if (previous) {
				status =
					fingerprint && previous.fingerprint !== fingerprint
						? "conflict"
						: "saved";
				if (status === "saved") committed = previous.version;
			} else if (typeof request === "string") status = "missing";
			else if (
				request.version !== current.version ||
				(operation === "complete" && (current.onboarded || !current.studio)) ||
				(operation === "units" && !current.onboarded)
			)
				status = "conflict";
			else {
				const updated = await tx.query<Saved>(
					"update workspace set " +
						("studio" in request
							? "studio=$2,tailor=$3"
							: request.freeFixDays === undefined
								? "unit=$2,onboarded=true"
								: "unit=$2,free_fix_days=$3,onboarded=true") +
						",version=version+1,saved=now() where id=$1 returning " +
						columns,
					"studio" in request
						? [key, request.studio, request.tailor]
						: request.freeFixDays === undefined
							? [key, request.unit] : [key, request.unit, request.freeFixDays],
				);
				if (!updated.rows[0]) throw Error();
				Object.assign(current, updated.rows[0]);
				committed = current.version;
				await tx.query(
					"insert into receipt(workspace,actor,command,fingerprint,operation,version) values($1,$2,$3,$4,$6,$5)",
					[key, actor, id, fingerprint, committed, operation],
				);
				status = "saved";
			}
		}
		await tx.query("commit");
		return { status, current, committed } as const;
	} catch (error) {
		await tx.query("rollback").catch(() => {});
		throw error;
	} finally {
		tx.release();
	}
}
