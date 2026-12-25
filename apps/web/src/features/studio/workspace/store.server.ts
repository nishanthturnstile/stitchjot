import type { Setup } from "../profile/model";
import type { Pool } from "pg";
import { createHash } from "node:crypto";
import type { Command, Saved } from "../../settings/units/model";
const columns =
	"id as workspace,version,unit,saved::text,studio,tailor,onboarded,zone";
export async function scoped(
	pool: Pool,
	actor: string,
	request?: Command | Setup | string,
) {
	const tx = await pool.connect();
	try {
		await tx.query("begin");
		await tx.query("select set_config('app.actor',$1,true)", [actor]);
		const mapping = await tx.query(
			"select workspace from owner where actor=$1 and active",
			[actor],
		);
		if (!mapping.rowCount) {
			await tx.query("rollback");
			return { status: "denied" } as const;
		}
		const key = mapping.rows[0].workspace;
		await tx.query("select set_config('app.workspace',$1,true)", [key]);
		const { rows } = await tx.query<Saved>(
			"select " +
				columns +
				" from workspace where id=$1" +
				(typeof request === "object" ? " for update" : ""),
			[key],
		);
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
										: request.unit,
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
							: "unit=$2,onboarded=true") +
						",version=version+1,saved=now() where id=$1 returning " +
						columns,
					"studio" in request
						? [key, request.studio, request.tailor]
						: [key, request.unit],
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
