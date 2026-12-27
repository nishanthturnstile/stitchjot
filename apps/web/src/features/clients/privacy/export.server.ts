import { pool } from "@/server/db";
import { download, type Stored } from "@/server/media/objects";
import { journalDeniesObject, journalDeniesPerson } from "@/server/privacy/journal";
import { identify } from "../access.server";
import { person, run, type Context } from "../store.server";
import { exportRequest, type ExportRequest } from "./request";

// A payer gets their own ledger. A wearer gets allocations to their own
// pieces. Neither role grants the other wearers' garment or reference data.
async function packageFor(c: Context, input: ExportRequest) {
	const { tx, workspace } = c;
	const selected = await person(c, input.id);
	if (!selected || await journalDeniesPerson(workspace, selected.id)) return { status: "missing" } as const;
	if (selected.version !== input.version) return { status: "conflict" } as const;
	const key = [workspace, selected.id];
	const { rows: [records] } = await tx.query<{
		items: unknown[];
		quotes: unknown[];
		priceHistory: unknown[];
		settlements: unknown[];
		custody: unknown[];
		sittings: unknown[];
		samples: unknown[];
		preparation: unknown[];
		cuts: unknown[];
		fittings: unknown[];
		repeats: unknown[];
	}>(
		`with pieces as (
			select * from order_item where workspace=$1 and wearer=$2
		)
		select
		array(select json_build_object('order',o.id,'booking',o.booking,'position',i.position,
			'garment',i.job,'quantity',i.quantity,'delivery',i.delivery,'trial',i.trial,
			'cancellationFeePaise',e.fee::text,
			'stage',coalesce(i.progress,case when i.current_cut is not null then 'Cut' when o.booked is null then 'Draft' else 'Booked' end))
			from pieces i join work_order o on (o.workspace,o.id)=(i.workspace,i.order_id)
			left join item_event e on (e.workspace,e.item,e.action)=(i.workspace,i.id,'cancel')
			order by o.booking,i.order_id,i.position) as items,
		array(select json_build_object('order',s.order_id,'position',i.position,'quantity',s.quantity,
			'amountPaise',s.amount::text,'state',s.state)
			from current_share s join pieces i on (i.workspace,i.order_id,i.id)=(s.workspace,s.order_id,s.item)
			where s.wearer=$2 order by s.order_id,i.position,s.version) as quotes,
		array(select json_build_object('order',a.order_id,'position',i.position,'quantity',a.quantity,
			'amountPaise',a.amount::text,'state',q.state,'saved',q.at)
			from price_allocation a join pieces i on (i.workspace,i.order_id,i.id)=(a.workspace,a.order_id,a.item)
			join price_quote q on (q.workspace,q.order_id,q.id)=(a.workspace,a.order_id,a.quote)
			where a.wearer=$2 order by a.order_id,i.position,q.version,a.id) as "priceHistory",
		array(select json_build_object('order',p.order_id,'entry',p.id,'corrects',p.original,'kind',p.kind,
			'amountPaise',p.amount::text,'method',p.method,'day',p.day)
			from payment p where p.workspace=$1 and p.contact=$2 order by p.order_id,p.version) as settlements,
		array(select json_build_object('kind',a.kind,'received',a.received,'returned',a.returned)
			from customer_property a where a.workspace=$1 and a.owner=$2 order by a.received,a.id) as custody,
		array(select json_build_object('day',s.day,'garment',s.garment,'revision',s.version,'action',s.action,
			'readings',array(select json_build_object('key',v->'key','status',v->'status','reads',v->'reads',
				'confirmed',v->'confirmed') from jsonb_array_elements(s.observations) v))
			from sitting s where s.workspace=$1 and s.wearer=$2 order by s.day,s.id,s.version) as sittings,
		array(select json_build_object('day',s.day,'garment',s.job,'revision',s.version,'action',s.action,
			'readings',array(select json_build_object('key',v->'key','status',v->'status','reads',v->'reads')
				from jsonb_array_elements(s.observations) v))
			from sample_revision s join customer_property a on (a.workspace,a.id)=(s.workspace,s.article)
			where s.workspace=$1 and s.wearer=$2 and (a.owner is null or a.owner=$2)
			order by s.day,s.article,s.version) as samples,
		array(select json_build_object('order',i.order_id,'position',i.position,'revision',p.version,
			'day',p.data->'shopDay','state',p.data->'state')
			from preparation p join pieces i on (i.workspace,i.id)=(p.workspace,p.item)
			where p.wearer=$2 order by i.order_id,i.position,p.version) as preparation,
		array(select json_build_object('order',i.order_id,'position',i.position,'revision',g.version,
			'day',g.day,'cut',g.id,'previousCut',g.prior,'method',g.snapshot->'method','basis',g.snapshot->'basis')
			from garment_cut g join pieces i on (i.workspace,i.id)=(g.workspace,g.item)
			where g.wearer=$2 order by i.order_id,i.position,g.version) as cuts,
		array(select json_build_object('order',f.order_id,'position',i.position,'day',f.day,'kind',f.kind,
			'direction',f.facts->'direction','amount',f.facts->'amount','adjustment',f.facts->'delta',
			'cause',f.facts->'cause','charge',f.facts->'charge')
			from fitting f join pieces i on (i.workspace,i.id)=(f.workspace,f.item)
			where f.wearer=$2 order by f.order_id,f.version) as fittings,
		array(select json_build_object('order',i.order_id,'position',i.position,'sourceCut',r.cut)
			from repeat_work r join pieces i on (i.workspace,i.id)=(r.workspace,r.item)
			where r.wearer=$2 order by i.order_id,i.position) as repeats`,
		key,
	);
	const photos = input.photos && !selected.minor
		? (await tx.query<Stored & { id: string; saved: string }>(
				`select a.id,a.object,a.bytes,a.checksum,a.saved
				from attachment a join photo_consent c on (c.workspace,c.subject,c.id)=(a.workspace,a.subject,a.id)
				left join order_item i on (i.workspace,i.id)=(a.workspace,a.item)
				where a.workspace=$1 and a.subject=$2 and a.active and c.capture
				and (a.item is null or i.wearer=$2) order by a.saved,a.id`,
				key,
			)).rows
		: [];
	const { name, contact, phone, email, address, whatsapp, minor } = selected;
	const archived = contact ? (await person(c, contact, true))?.archived ?? selected.archived : selected.archived;
	return { status: "ready", records, photos, subject: {
		name, role: contact ? "Linked wearer" : "Contact and wearer", archived, minor,
		...(contact ? {} : { phone, email, address, whatsapp }),
	} } as const;
}

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (status: string, code: number) => Response.json({ status }, { status: code, headers });

export async function exportPerson(request: Request) {
	try {
		const user = await identify(request.headers);
		if (!user) return fail("denied", 401);
		const input = exportRequest.safeParse(await request.json().catch(() => null));
		if (!input.success) return fail("invalid", 400);
		const result = await run(pool, user, false, (c) => packageFor(c, input.data));
		if (result.status !== "ready")
			return fail(result.status, result.status === "conflict" ? 409 : result.status === "denied" ? 401 : 404);
		const images = [];
		for (const [index, file] of result.photos.entries()) {
			if (request.signal.aborted) return fail("unavailable", 503);
			if (await journalDeniesObject(file.object)) return fail("conflict", 409);
			images.push({
				filename: `photo-${index + 1}.webp`,
				saved: file.saved,
				base64: Buffer.from(await download(file)).toString("base64"),
			});
		}
		// A download can overlap a session revocation or an erasure. Recheck
		// the subject before releasing the buffered material.
		const stillAllowed = await run(pool, user, false, async (c) => {
			const p = await person(c, input.data.id);
			return !!p && p.version === input.data.version && !await journalDeniesPerson(c.workspace, p.id);
		});
		if (stillAllowed !== true) return fail("conflict", 409);
		for (const file of result.photos)
			if (await journalDeniesObject(file.object)) return fail("conflict", 409);
		return new Response(JSON.stringify({
			format: "stitchjot-person-1", subject: result.subject, ...result.records, photos: images,
		}, null, 2), {
			headers: {
				...headers,
				"Content-Type": "application/json; charset=utf-8",
				"Content-Disposition": 'attachment; filename="stitchjot-person.json"',
			},
		});
	} catch {
		return fail("unavailable", 503);
	}
}
