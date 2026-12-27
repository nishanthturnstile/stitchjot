import { getRequestHeaders } from "@tanstack/react-start/server";
import { pool } from "@/server/db";
import { eraseObject } from "@/server/media/objects";
import { erasureInstruction, recordErasure } from "@/server/privacy/journal";
import { pendingErasures } from "@/server/privacy/pending";
import { identify } from "../access.server";
import { person, run } from "../store.server";
import type { ErasureRequest, ErasureResult } from "./request";

export async function status() {
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" } as const;
		return await run(pool, user, false, async ({ tx, workspace, actor }) => {
			const pending = await pendingErasures(tx, workspace, actor);
			const { rows: [redaction] } = await tx.query<{ count: string }>(
				"select count(*) from person where workspace=$1 and erased",
				[workspace],
			);
			return { status: "available" as const, ...pending, redactions: redaction!.count };
		}, "erasure-recovery");
	} catch {
		return { status: "unavailable" } as const;
	}
}

export async function erase(input: ErasureRequest): Promise<ErasureResult> {
	try {
		const user = await identify(getRequestHeaders());
		if (!user) return { status: "denied" };
		const ack = await run(pool, user, true, async (c): Promise<ErasureResult | { workspace: string }> => {
			const { workspace, tx, actor } = c;
			const { rows: [old] } = await tx.query<{ operation: string; fingerprint: string }>(
				"select operation,fingerprint from receipt where workspace=$1 and actor=$2 and command=$3",
				[workspace, actor, input.command],
			);
			const identity = input.op === "erase" ? input.id + "/" + input.version : null;
			if (old) {
				if (old.operation === "privacy:abandoned") return { status: "stopped" };
				if (!["privacy:pending", "privacy:erased"].includes(old.operation) ||
					(identity !== null && old.fingerprint !== identity)) return { status: "conflict" };
				return old.operation === "privacy:erased" ? { status: "done" } : { workspace };
			}
			const persisted = await erasureInstruction(workspace, input.command);
			if (input.op === "erase" && !persisted && (await pendingErasures(tx, workspace, actor)).fenced)
				return { status: "unavailable" };
			if (input.op !== "erase" && !persisted) {
				if (input.op === "check") return { status: "missing" };
				await tx.query(
					"insert into receipt(workspace,actor,command,operation,version,fingerprint) values($1,$2,$3,'privacy:abandoned',0,'-')",
					[workspace, actor, input.command],
				);
				return { status: "stopped" };
			}
			const subject = input.op === "erase" ? input.id : persisted!.subject;
			const version = input.op === "erase" ? input.version : persisted!.version;
			if (persisted && (persisted.subject !== subject || persisted.version !== version))
				return { status: "conflict" };
			const saved = await person(c, subject);
			if (!saved) return { status: persisted ? "pending" : "missing" };
			// A durable instruction passed its original version check. If the
			// database commit failed, reconcile the currently stored facts too.
			if (!persisted && saved.version !== version) return { status: "conflict" };
			const uploads = await tx.query(
				"select 1 from upload_attempt where workspace=$1 and state='pending' and expires>clock_timestamp() limit 1",
				[workspace],
			);
			if (uploads.rowCount) return { status: persisted ? "pending" : "blocked" };
			const objects = (await tx.query<{ object: string }>(
				"select object from person_erasure_objects($1,$2)", [workspace, subject],
			)).rows.map((row) => row.object);
			await recordErasure({
				workspace, command: input.command, subject, version,
				objects: [...new Set([...(persisted?.objects ?? []), ...objects])].sort(),
			});
			const result = await tx.query<{ applied: boolean }>(
				"select apply_person_erasure($1,$2,$3,$4) as applied",
				[subject, input.command, saved.version, subject + "/" + version],
			);
			if (!result.rows[0]?.applied) throw Error("Erasure did not apply");
			return { workspace };
		}, "erasure-recovery");
		if ("status" in ack) return ack;
		try {
			const instruction = await erasureInstruction(ack.workspace, input.command);
			if (!instruction) return { status: "pending" };
			for (const object of instruction.objects) await eraseObject(object);
			const confirmed = await run(pool, user, true, async ({ tx, workspace, actor }) => {
				if (workspace !== ack.workspace) throw Error("Workspace changed");
				await tx.query("select complete_person_erasure($1)", [input.command]);
				return (await tx.query("select 1 from receipt where workspace=$1 and actor=$2 and command=$3 and operation='privacy:erased'",
					[workspace, actor, input.command])).rowCount === 1;
			}, "erasure-recovery");
			return { status: confirmed === true ? "done" : "pending" };
		} catch {
			return { status: "pending" };
		}
	} catch {
		return { status: "unavailable" };
	}
}
