import type { Context } from "../clients/store.server";
import { clothIssues, quotedSupplies, supplyIssues, type Material } from "../cuts/model";
import { styles } from "../measurements/dictionary";
import { garments, title, type Piece } from "../orders/model";
import { moneySql } from "../orders/payment/store.server";
import type { Supply } from "../orders/property/model";
import { snapshot, snapshotsSql, type Stored } from "../orders/quote/store.server";
import { currentPreparation } from "../preparation/model";
import { prepare } from "../preparation/store.server";
import { projectWeeks, weekOf, type ForecastRequest, type Overview, type Planning } from "./model";

// Promises can remain open for pickup without occupying the sewing schedule.
const sewing = `(i.progress is null or i.progress in ('Stitching','Trial'))`;
const active = `(i.progress is distinct from 'Delivered' and i.progress is distinct from 'Cancelled')`;

async function planning(c: Context) {
	return (await c.tx.query<Planning>(
		`select (now() at time zone zone)::date::text as today,weekly_capacity as "weeklyCapacity",
		 delivery_buffer_days as "deliveryBufferDays" from workspace where id=$1`,
		[c.workspace],
	)).rows[0]!;
}

async function workload(c: Context, weeks: string[]) {
	const { rows } = await c.tx.query<{ week: string; pieces: number }>(
		`select date_trunc('week',i.delivery::timestamp)::date::text as week,sum(i.quantity)::float8 as pieces
		 from order_item i join work_order o on (o.workspace,o.id)=(i.workspace,i.order_id)
		 join person p on (p.workspace,p.id)=(i.workspace,i.wearer)
		 where i.workspace=$1 and o.booked is not null and not p.erased and ${sewing}
		  and date_trunc('week',i.delivery::timestamp)::date=any($2::date[])
		 group by 1`,
		[c.workspace, weeks],
	);
	return new Map(rows.map((row) => [row.week, row.pieces]));
}

export async function forecast(c: Context, request: ForecastRequest) {
	const settings = await planning(c);
	const order = request.order ? (await c.tx.query<{ version: number; booked: boolean }>(
		"select version,booked is not null as booked from work_order where (workspace,id)=($1,$2)",
		[c.workspace, request.order],
	)).rows[0] : undefined;
	if (request.order && !order) return { status: "missing" } as const;
	if ((order?.version ?? 0) !== request.version) return { status: "stale" } as const;
	const saved = request.order ? (await c.tx.query<{
		item: string; delivery: string; quantity: number; sewing: boolean;
	}>(
		`select i.id as item,coalesce(i.delivery::text,'') as delivery,i.quantity,${sewing} and not coalesce(p.erased,false) as sewing
		 from order_item i left join person p on (p.workspace,p.id)=(i.workspace,i.wearer)
		 where (i.workspace,i.order_id)=($1,$2)`,
		[c.workspace, request.order],
	)).rows : [];
	const ids = new Set(saved.map((row) => row.item));
	for (const proposal of request.pieces) {
		if (proposal.item && !ids.delete(proposal.item)) return { status: "invalid" } as const;
	}
	// Drafts may have saved item IDs, but none contributes to the baseline.
	const differences = projectWeeks(order?.booked ? saved : [], request.pieces);
	const weeks = [...differences.keys()].sort();
	const baseline = await workload(c, weeks);
	return {
		status: "forecast" as const,
		...settings,
		weeks: weeks.map((week) => {
			const current = baseline.get(week) ?? 0;
			return { week, current, projected: current + differences.get(week)! };
		}),
	};
}

type PieceRow = Omit<Overview["work"][number], "work" | "issues" | "stage"> & {
	wearerId: string;
	job: Piece["job"];
	custom: string;
	stage: string;
	hasPreparation: boolean;
	currentCut: string | null;
	supplies: Supply[];
	materials: Material[];
};

async function workRows(c: Context): Promise<Overview["work"]> {
	const { rows } = await c.tx.query<PieceRow>(
		`select o.id as "order",i.id as item,p.name as wearer,i.wearer as "wearerId",i.job,i.custom,
		 i.quantity,i.delivery::text,case when not exists (
		   select from item_event e where (e.workspace,e.item)=(i.workspace,i.id)
		    and e.action in ('trial','retry-trial') and e.day>=i.trial
		 ) then i.trial::text end as trial,i.hold,i.current_cut as "currentCut",
		 coalesce(i.progress,case when i.current_cut is not null then 'Cut' else 'Booked' end) as stage,
		 exists(select from preparation r where (r.workspace,r.item,r.wearer)=(i.workspace,i.id,i.wearer)) as "hasPreparation",
		 array(select json_build_object('name',s.name,'provider',s.provider,'state',s.state)
		  from item_supply s where (s.workspace,s.item)=(i.workspace,i.id) order by s.name) as supplies,
		 array(select json_build_object('id',a.id,'owner',a.owner,'kind',a.kind,'tag',a.tag,'condition',a.condition,
		  'received',a.received,'receivedVersion',a.version,'assessment',a.assessment,'returned',a.returned,'outcome',a.outcome)
		  from customer_property a where (a.workspace,a.item)=(i.workspace,i.id)
		   and a.returned is null and a.kind <> 'Sample garment') as materials
		 from order_item i join work_order o on (o.workspace,o.id)=(i.workspace,i.order_id)
		 join person p on (p.workspace,p.id)=(i.workspace,i.wearer)
		 where i.workspace=$1 and o.booked is not null and not p.erased and ${active}
		 order by i.delivery,i.trial,o.id,i.position`,
		[c.workspace],
	);
	const needsSupplies = rows.filter((p) => p.stage !== "Ready" && !p.currentCut).map((p) => p.order);
	const agreements = await c.tx.query<{ id: string; prices: Stored[] }>(
		`select o.id,${snapshotsSql} from work_order o where o.workspace=$1 and o.id=any($2::uuid[])`,
		[c.workspace, [...new Set(needsSupplies)]],
	);
	const prices = new Map(agreements.rows.map((row) => [row.id, row.prices.map(snapshot)]));
	const work: Overview["work"] = [];
	for (const piece of rows) {
		const { job, custom, wearerId, hasPreparation, currentCut, supplies, materials, ...row } = piece;
		const issues: string[] = [];
		if (row.stage !== "Ready") {
			const garment = garments.some((g) => g === job);
			if (garment && !currentCut) {
				if (!hasPreparation) issues.push("Prepare measurements");
				else {
					const book = await prepare(c, { op: "open", item: row.item, wearer: wearerId });
					const current = book.status === "open" ? currentPreparation(book) : undefined;
					if (!current?.valid || (!current.decision.currentBody && !current.decision.sampleBasis))
						issues.push("Review measurements");
				}
				if (Object.hasOwn(styles, job) && !materials.some((cloth) => clothIssues(cloth).length === 0))
					issues.push("Check cloth in Customer property");
			}
			const confirmed = (prices.get(row.order) ?? []).filter((p) =>
				p.state === "confirmed" && p.allocations.some((a) => a.active && a.item === row.item),
			);
			issues.push(...supplyIssues(supplies, quotedSupplies(confirmed, row.item)));
		}
		work.push({ ...row, work: title({ job, custom }), issues });
	}
	return work;
}

export async function overview(c: Context, selectedMonth?: string): Promise<Overview> {
	const settings = await planning(c);
	const month = selectedMonth ?? settings.today.slice(0, 7);
	const week = weekOf(settings.today);
	const current = (await workload(c, [week])).get(week) ?? 0;
	const work = await workRows(c);
	const collections = (await c.tx.query<Overview["collections"][number]>(
		`select o.id as "order",p.name as contact,${moneySql}
		 from work_order o join person p on (p.workspace,p.id)=(o.workspace,o.contact)
		 join order_money m on (m.workspace,m.order_id)=(o.workspace,o.id)
		 where o.workspace=$1 and o.booked is not null
		  and m.charges <> m.received-m.returned+m.credits
		 order by o.booking,o.id`,
		[c.workspace],
	)).rows;
	const property = (await c.tx.query<Overview["property"][number]>(
		`select i.order_id as "order",a.item,a.id,a.tag,a.kind,owner.name as owner,
		  coalesce(nullif(i.custom,''),i.job) as work,wearer.name as wearer,a.received::text
		 from customer_property a join order_item i on (i.workspace,i.id)=(a.workspace,a.item)
		 join person owner on (owner.workspace,owner.id)=(a.workspace,a.owner)
		 join person wearer on (wearer.workspace,wearer.id)=(i.workspace,i.wearer)
		 where a.workspace=$1 and a.returned is null order by a.received,i.order_id,i.position,a.id`,
		[c.workspace],
	)).rows;
	const reporting = (await c.tx.query<Overview["monthly"] & Pick<Overview, "previousMonth" | "nextMonth">>(
		`with period as (select $2::date as first,($2::date+interval '1 month')::date as last)
		 select count(*) filter (where exists (
		   select from order_item i where (i.workspace,i.order_id)=(o.workspace,o.id) and i.progress is distinct from 'Cancelled'
		 ))::float8 as orders, coalesce(sum(m.charges),0)::text as value,
		 (select coalesce(sum(p.amount),0)::text from payment p,period
		  where p.workspace=$1 and p.kind in ('receipt','refund') and p.day>=period.first and p.day<period.last) as net,
		 case when $2::date>date '0001-01-01' then to_char($2::date-interval '1 month','YYYY-MM') end as "previousMonth",
		 case when $2::date<date '9999-12-01' then to_char($2::date+interval '1 month','YYYY-MM') end as "nextMonth"
		 from period join work_order o on o.workspace=$1 and o.booked is not null and o.booking>=period.first and o.booking<period.last
		 join order_money m on (m.workspace,m.order_id)=(o.workspace,o.id)`,
		[c.workspace, month + "-01"],
	)).rows[0]!;
	const { previousMonth, nextMonth, ...monthly } = reporting;
	return {
		...settings, month, previousMonth, nextMonth, weekly: { week, current, projected: current },
		work, collections, property, monthly,
	};
}
