import { live, resolveWorkspace } from "../../../server/transaction";
import type { Setup } from "../profile/model";
import type { Pool } from "pg";
import { createHash } from "node:crypto";
import type { Command, Saved } from "../../settings/units/model";
const columns =
	`id as workspace,version,unit,saved::text,studio,tailor,onboarded,zone,free_fix_days as "freeFixDays",
	weekly_capacity as "weeklyCapacity",delivery_buffer_days as "deliveryBufferDays"`;
export type WorkspaceRequest = Command | Setup | string | { stop: string };
const stoppedOperation = "units:abandoned";

export async function scoped(
	pool: Pool,
	actor: string,
	request?: WorkspaceRequest,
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
		let status: "read" | "missing" | "saved" | "conflict" | "abandoned" = "read";
		let committed: number | null = null;
		if (request) {
			const stop = typeof request !== "string" && "stop" in request;
			const id = typeof request === "string" ? request : stop ? request.stop : request.id;
			const previous = (
				await tx.query<{ version: number; fingerprint: string; operation: string }>(
					"select version,fingerprint,operation from receipt where workspace=$1 and actor=$2 and command=$3",
					[key, actor, id],
				)
			).rows[0];
			const operation =
				typeof request === "string" || stop
					? null
					: "action" in request
						? request.action
						: "units";
			const fingerprint =
				typeof request === "string" || stop
					? null
					: createHash("sha256")
							.update(
								JSON.stringify([
									operation,
									request.version,
									"studio" in request
										? [request.studio, request.tailor]
										: settingsIntent(request),
								]),
							)
							.digest("hex");
			if (previous?.operation === stoppedOperation) status = "abandoned";
			else if (stop) {
				if (!current.onboarded || (previous && previous.operation !== "units"))
					status = "conflict";
				else if (previous) {
					status = "saved";
					committed = previous.version;
				} else {
					// The settings write takes this same workspace lock. Either its receipt
					// exists already or this marker prevents a delayed request from saving.
					await tx.query(
						"insert into receipt(workspace,actor,command,fingerprint,operation,version) values($1,$2,$3,'-',$4,$5)",
						[key, actor, id, stoppedOperation, current.version],
					);
					status = "abandoned";
				}
			} else if (previous) {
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
				const changes =
					"studio" in request
						? { studio: request.studio, tailor: request.tailor }
						: {
								unit: request.unit,
								onboarded: true,
								free_fix_days: request.freeFixDays,
								weekly_capacity: request.weeklyCapacity,
								delivery_buffer_days: request.deliveryBufferDays,
							};
				const fields = Object.entries(changes).filter(([, value]) => value !== undefined);
				const updated = await tx.query<Saved>(
					"update workspace set " +
						fields.map(([column], index) => column + "=$" + (index + 2)).join(",") +
						",version=version+1,saved=now() where id=$1 returning " +
						columns,
					[key, ...fields.map(([, value]) => value)],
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

function settingsIntent(request: Command) {
	const { unit, freeFixDays, weeklyCapacity, deliveryBufferDays } = request;
	// Exact retries from older releases retain their original receipt fingerprint.
	if (weeklyCapacity === undefined && deliveryBufferDays === undefined)
		return freeFixDays === undefined ? unit : [unit, freeFixDays];
	return { unit, freeFixDays, weeklyCapacity, deliveryBufferDays };
}
