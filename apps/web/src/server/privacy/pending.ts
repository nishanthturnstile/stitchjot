import type { PoolClient } from "pg";
import { journalInstructions } from "./journal";

export async function pendingErasures(tx: PoolClient, workspace: string, actor: string) {
	const instructions = (await journalInstructions(process.env.ERASURE_JOURNAL ?? "/erasures"))
		.filter((entry) => entry.workspace === workspace);
	const { rows } = await tx.query<{ command: string; fence: boolean }>(
		`select j.command, true as fence
		 from unnest($3::uuid[], $4::uuid[]) j(command,subject)
		 left join receipt r on (r.workspace,r.actor,r.command)=($1,$2,j.command)
		 join person p on (p.workspace,p.id)=($1,j.subject)
		 where r.operation is null and p.erased is false
		 union all
		 select command, false from receipt where workspace=$1 and actor=$2 and operation='privacy:pending'
		 order by fence desc,command`,
		[workspace, actor, instructions.map((entry) => entry.command), instructions.map((entry) => entry.subject)],
	);
	return { fenced: rows.some((row) => row.fence), commands: rows.map((row) => row.command) };
}
