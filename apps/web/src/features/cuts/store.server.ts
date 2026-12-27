import { createHash } from "node:crypto";
import type { Context } from "../clients/store.server";
import { styles } from "../measurements/dictionary";
import { parse } from "../measurements/model";
import { garments, title } from "../orders/model";
import { loadOrder } from "../orders/store.server";
import { resolvePreparation } from "../preparation/model";
import { prepare } from "../preparation/store.server";
import {
	blockers,
	quotedSupplies,
	request,
	type Cut,
	type Result,
	type Review,
	type Write,
} from "./model";

const fields =
	"id,version,saved::text,day::text,prior,reason,snapshot,preparation";
const digest = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function recordCut(c: Context, input: unknown): Promise<Result> {
	const parsed = request.safeParse(input);
	if (!parsed.success) return { status: "invalid" };
	const q = parsed.data;
	const { workspace, actor, tx } = c;
	const order = await loadOrder(c, q.order);
	const item = order?.items.find(
		(i) => i.item === q.item && i.wearer === q.wearer,
	);
	if (!order || !item) return { status: "denied" };
	const cluster = [workspace, item.item, item.wearer];
	const reviews = async () =>
		(
			await tx.query<{ attempt: string; resolved: boolean }>(
				`select r.command as attempt,
			exists(select from receipt x where (x.workspace,x.actor,x.resource)=(r.workspace,r.actor,r.command)
				and x.operation='cut:clear') as resolved
		from receipt r where (r.workspace,r.actor,r.resource)=($1,$2,$3)
			and r.operation='cut:review' order by r.command`,
				[workspace, actor, q.item],
			)
		).rows;

	if (q.op === "resolve") {
		const attempt = (await reviews()).find(
			(review) => review.attempt === q.attempt,
		);
		if (!attempt || order.archived) return { status: "denied" };
		if (!attempt.resolved)
			await tx.query(
				"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,gen_random_uuid(),'cut:clear',$3,0,$4)",
				[workspace, actor, q.attempt, digest(q)],
			);
		return { status: "resolved" };
	}

	async function flag(command: string, fingerprint: string) {
		await tx.query(
			"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'cut:review',$4,0,$5)",
			[workspace, actor, command, q.item, fingerprint],
		);
		return { status: "discrepancy" } as const;
	}

	if (q.op !== "open") {
		const receipt = (
			await tx.query<{
				operation: string;
				resource: string;
				fingerprint: string;
			}>(
				"select operation,resource,fingerprint from receipt where (workspace,actor,command)=($1,$2,$3)",
				[workspace, actor, q.command],
			)
		).rows[0];
		if (receipt) {
			if (receipt.operation === "cut:review") {
				if (receipt.resource !== item.item) return { status: "denied" };
				if (q.op === "save" && receipt.fingerprint !== digest(q))
					return { status: "conflict" };
				return { status: "discrepancy" };
			}
			if (
				receipt.operation !== "cut:save" ||
				(q.op === "save" && receipt.fingerprint !== digest(q))
			)
				return { status: "conflict" };
			const cut = (
				await tx.query<Cut>(
					`select ${fields} from garment_cut where (workspace,item,wearer,id,actor,command)=($1,$2,$3,$4,$5,$6)`,
					[...cluster, receipt.resource, actor, q.command],
				)
			).rows[0];
			return cut ? { status: "saved", cut } : { status: "denied" };
		}
		if (q.op === "check")
			return q.flag ? flag(q.command, digest(cluster)) : { status: "missing" };
	}
	const history = (
		await tx.query<Cut & { preparation: number }>(
			`select ${fields} from garment_cut where (workspace,item,wearer)=($1,$2,$3) order by version desc`,
			cluster,
		)
	).rows;
	const current = history.find((cut) => cut.id === item.currentCut);
	const book =
		item.quantity === 1
			? await prepare(c, { op: "open", item: item.item, wearer: item.wearer })
			: undefined;
	const records = book?.status === "open" ? book : undefined;
	const prepared = records?.history[0];
	const linked =
		prepared &&
		records &&
		prepared.version === records.version &&
		prepared.basis === records.basis;
	const decision =
		linked &&
		resolvePreparation(
			records,
			{ ...prepared.data.input, changed: [] },
			prepared.data.cutoffs,
		);
	const valid =
		decision &&
		Object.entries(prepared.data.input.selected).every(
			([key, ref]) => decision.selected[key]?.ref === ref,
		);
	const bases: Write["basis"][] = [];
	if (valid && decision.currentBody) bases.push("BODY");
	if (valid && decision.sampleBasis) bases.push("SAMPLE");
	const measurementIssues = !decision
		? ["Save a preparation for the current wearer and piece design."]
		: [
				"Review preparation for this piece. Reconfirm current readings or a compatible checked sample in hand and agree the design.",
				...(!valid
					? [
							"One or more selected sources changed, became stale or left custody.",
						]
					: []),
				...decision.bodyCutGaps,
				...decision.designCutGaps,
				...decision.notes,
				...decision.warnings,
			];
	const materials = item.articles
		.filter((a) => a.kind !== "Sample garment")
		.map((a) => ({
			id: a.id,
			owner: a.owner,
			kind: a.kind,
			tag: a.tag,
			received: a.received,
			condition: a.condition,
			receivedVersion: a.receivedVersion,
			assessment: a.assessment,
			returned: a.returned,
			outcome: a.outcome,
		}));
	const confirmed = order.prices.filter(
		(p) =>
			p.state === "confirmed" &&
			p.allocations.some((a) => a.active && a.item === item.item),
	);
	const prices = confirmed.map((p) => ({
		id: p.id,
		version: p.version,
		allocations: p.allocations
			.filter((a) => a.active && a.item === item.item)
			.map(({ id, amount }) => ({ id, amount })),
	}));
	const attempts = await reviews();
	const ownerName = (owner: string) =>
		order.owners.find((p) => p.id === owner)?.name ?? "";
	const materialTokens = Object.fromEntries(
		materials.map((material) => [
			material.id,
			digest([material, ownerName(material.owner)]),
		]),
	);
	const review: Review = {
		booked: order.booked,
		booking: order.booking,
		garment: garments.some((g) => g === item.job),
		protocolAvailable: Object.hasOwn(styles, item.job),
		archived: order.archived,
		quantity: item.quantity,
		hold: item.hold,
		agreed: item.estimated ? null : item.agreed,
		today: records?.today ?? order.today,
		preparationDay: prepared?.data.shopDay ?? "",
		current: current ? { id: current.id, day: current.day } : null,
		freshPreparation:
			!current || (!!prepared && prepared.version > current.preparation),
		bases,
		measurementIssues,
		discrepancy: attempts.some((attempt) => !attempt.resolved),
		materials,
		supplies: item.supplies,
		requiredSupplies: quotedSupplies(confirmed, item.item),
	};
	// Bind the saved preparation and its live eligibility, then verify the chosen receipt separately.
	// Available but unused readings, samples and cloth are browsing options.
	const {
		materials: _materials,
		measurementIssues: _issues,
		today: _today,
		...readiness
	} = review;
	const token = digest([
		workspace,
		q.order,
		q.item,
		q.wearer,
		linked ? [prepared.version, prepared.basis] : null,
		[item.name, title(item), item.design, item.fit, item.instructions],
		prices,
		readiness,
	]);
	if (q.op === "open")
		return {
			status: "open",
			review,
			token,
			materialTokens,
			reviews: attempts,
			history,
			unit: records?.unit ?? "cm",
			name: item.name,
			work: title(item),
			position: item.position,
			design: item.design,
			fit: item.fit,
			prepared: linked ? prepared.data : null,
		};
	if (!q.independentDraft || !q.materialToken) return { status: "invalid" };
	const material = materials.find((m) => m.id === q.material);
	if (
		q.token !== token ||
		(material && materialTokens[material.id] !== q.materialToken)
	)
		return flag(q.command, digest(q));
	if ((current?.id ?? null) !== q.prior)
		return {
			status: "blocked",
			reasons: [
				"The current cut changed. Check its history before recording further work.",
			],
		};
	const reasons = blockers(review, q);
	if (reasons.length || !linked || review.agreed === null || !material)
		return { status: "blocked", reasons };
	const id = crypto.randomUUID();
	const version = order.version + 1;
	const snapshot: Cut["snapshot"] = {
		method: "Hand-drafted",
		basis: q.basis,
		name: item.name,
		work: title(item),
		design: item.design,
		fit: item.fit,
		instructions: item.instructions,
		prepared: prepared.data,
		material,
		ownerName: ownerName(material.owner),
		use: q.use,
		supplies: item.supplies,
		suppliesReady: q.suppliesReady,
		independentDraft: q.independentDraft,
		requiredSupplies: review.requiredSupplies,
		agreed: review.agreed,
		prices,
		marks: q.marks,
		extra: current
			? { ...q.extra, exact: parse(q.extra.raw, q.extra.unit)! }
			: null,
	};
	const cut = (
		await tx.query<Cut>(
			`insert into garment_cut(workspace,item,wearer,id,preparation,basis,material,prior,reason,extra,day,version,actor,command,snapshot)
		 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning ${fields}`,
			[
				...cluster,
				id,
				prepared.version,
				prepared.basis,
				q.material,
				q.prior,
				current ? q.reason : null,
				snapshot.extra?.exact ?? null,
				q.day,
				version,
				actor,
				q.command,
				snapshot,
			],
		)
	).rows[0]!;
	await tx.query(
		"update order_item set current_cut=$3 where (workspace,id)=($1,$2)",
		[workspace, item.item, id],
	);
	await tx.query(
		"update work_order set version=$3,saved=now() where (workspace,id)=($1,$2)",
		[workspace, order.id, version],
	);
	await tx.query(
		"insert into item_event(workspace,item,version,action,quantity,reason) values($1,$2,$3,$4,1,$5)",
		[workspace, item.item, version, current ? "recut" : "cut", cut.reason],
	);
	await tx.query(
		"insert into receipt(workspace,actor,command,operation,resource,version,fingerprint) values($1,$2,$3,'cut:save',$4,$5,$6)",
		[workspace, actor, q.command, id, version, digest(q)],
	);
	return { status: "saved", cut };
}
