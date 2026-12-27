export * from "./auth-schema";
import {
	pgTable,
	jsonb,
	bigint,
	date,
	text,
	uuid,
	integer,
	boolean,
	primaryKey,
	foreignKey,
	unique,
	uniqueIndex,
	index,
	check,
	timestamp,
	type PgTableExtraConfigValue,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth-schema";
export const workspace = pgTable(
	"workspace",
	{
		id: uuid().primaryKey(),
		securityVersion: integer("security_version").default(0).notNull(),
		zone: text().default("Asia/Kolkata").notNull(),
		freeFixDays: integer("free_fix_days"),
		weeklyCapacity: integer("weekly_capacity"),
		deliveryBufferDays: integer("delivery_buffer_days").default(0).notNull(),
		unit: text(),
		studio: text(),
		tailor: text(),
		onboarded: boolean().notNull().default(false),
		version: integer().default(0).notNull(),
		saved: timestamp({ withTimezone: true }),
	},
	(t): PgTableExtraConfigValue[] => [
		check("valid_unit", sql`${t.unit} in ('in','cm')`),
		check("valid_version", sql`${t.version} >= 0`),
		check("valid_free_fix", sql`${t.freeFixDays} >= 0`),
		check("valid_weekly_capacity", sql`${t.weeklyCapacity} between 1 and 100000`),
		check("valid_delivery_buffer", sql`${t.deliveryBufferDays} between 0 and 36500`),
	],
);
export const owner = pgTable("owner", {
	actor: text()
		.primaryKey()
		.references(() => user.id),
	workspace: uuid()
		.unique()
		.notNull()
		.references(() => workspace.id),
	active: boolean().notNull().default(true),
});
export const receipt = pgTable(
	"receipt",
	{
		workspace: uuid()
			.notNull()
			.references(() => workspace.id),
		actor: text()
			.notNull()
			.references(() => user.id),
		command: uuid().notNull(),
		fingerprint: text().notNull(),
		operation: text().notNull(),
		resource: uuid(),
		version: integer().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.actor, t.command] }),
		uniqueIndex("sample_cancel_scope")
			.on(t.workspace, t.actor, t.fingerprint)
			.where(sql`${t.operation}='sample:cancel'`),
	],
);
export const throttle = pgTable("throttle", {
	key: text().primaryKey(),
	count: integer().notNull(),
	starts: timestamp({ withTimezone: true }).notNull(),
});

export const recoveryCode = pgTable(
	"recovery_code",
	{
		workspace: uuid()
			.notNull()
			.references(() => workspace.id),
		actor: text()
			.notNull()
			.references(() => owner.actor),
		verifier: text().notNull(),
		generation: uuid().notNull().defaultRandom(),
		expires: timestamp({ withTimezone: true }).notNull(),
		used: timestamp({ withTimezone: true }),
		revoked: timestamp({ withTimezone: true }),
	},
	(t) => [primaryKey({ columns: [t.workspace, t.actor, t.verifier] })],
);

export const operatorAudit = pgTable("operator_audit", {
	approval: uuid().primaryKey(),
	workspace: uuid()
		.notNull()
		.references(() => workspace.id),
	at: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

const businessKey = () => ({
	workspace: uuid()
		.notNull()
		.references(() => workspace.id),
	id: uuid().notNull(),
});
export const privacyRestore = pgTable("privacy_restore", {
	id: boolean().primaryKey(),
	pending: boolean().notNull(),
	archive: text(),
});
export const person = pgTable(
	"person",
	{
		...businessKey(),
		contact: uuid(),
		family: uuid().generatedAlwaysAs(sql`coalesce(contact,id)`),
		root: boolean().notNull(),
		parentRoot: boolean("parent_root").notNull().default(true),
		name: text().notNull(),
		phone: text().notNull(),
		digits: text().notNull(),
		address: text().notNull(),
		email: text().notNull(),
		whatsapp: text().notNull(),
		preferences: text().notNull(),
		instructions: text().notNull(),
		minor: boolean().notNull(),
		archived: timestamp({ withTimezone: true }),
		erased: boolean().notNull().default(false),
		version: integer().notNull().default(1),
		saved: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique().on(t.workspace, t.id, t.root),
		unique().on(t.workspace, t.id, t.family),
		foreignKey({
			columns: [t.workspace, t.contact, t.parentRoot],
			foreignColumns: [t.workspace, t.id, t.root],
		}),
		check(
			"family_shape",
			sql`${t.parentRoot} and ${t.root}=(${t.contact} is null) and (${t.root} or ${t.archived} is null) and ${t.version}>0 and length(trim(${t.name})) between 1 and 100`,
		),
		check(
			"contact_phone",
			sql`${t.digits}=regexp_replace(${t.phone},'[^0-9]','','g') and (case when ${t.root} and not ${t.erased} then length(${t.digits}) between 6 and 15 else ${t.phone}='' and ${t.address}='' and ${t.email}='' and ${t.whatsapp}='' end)`,
		),
		index().on(t.workspace, t.contact),
		index().on(t.workspace, t.digits),
		index().on(t.workspace, t.name),
	],
);
export const photoConsent = pgTable(
	"photo_consent",
	{
		...businessKey(),
		subject: uuid().notNull(),
		actor: text()
			.notNull()
			.references(() => owner.actor),
		capture: boolean().notNull(),
		sharing: boolean().notNull().default(false),
		revision: integer().notNull(),
		recorded: timestamp({ withTimezone: true }).defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique().on(t.workspace, t.subject, t.id),
		foreignKey({
			columns: [t.workspace, t.subject],
			foreignColumns: [person.workspace, person.id],
		}),
		check(
			"capture_only",
			sql`${t.capture} and not ${t.sharing} and ${t.revision}>0`,
		),
	],
);
export const attachment = pgTable(
	"attachment",
	{
		...businessKey(),
		subject: uuid().notNull(),
		item: uuid(),
		article: uuid(),
		fitting: uuid(),
		object: uuid().unique().notNull(),
		bytes: integer().notNull(),
		checksum: text().notNull(),
		mime: text().notNull(),
		width: integer().notNull(),
		height: integer().notNull(),
		active: boolean().default(true).notNull(),
		version: integer().default(1).notNull(),
		saved: timestamp({ withTimezone: true }).defaultNow().notNull(),
	},
	(t): PgTableExtraConfigValue[] => [
		primaryKey({ columns: [t.workspace, t.id] }),
		foreignKey({
			columns: [t.workspace, t.subject, t.id],
			foreignColumns: [
				photoConsent.workspace,
				photoConsent.subject,
				photoConsent.id,
			],
		}),
		check(
			"photo_limits",
			sql`${t.bytes} between 1 and 2097152 and ${t.mime}='image/webp' and ${t.checksum} ~ '^[0-9a-f]{64}$' and ${t.width} between 1 and 2048 and ${t.height} between 1 and 2048`,
		),
		index().on(t.workspace, t.subject),
		foreignKey({
			columns: [t.workspace, t.item],
			foreignColumns: [orderItem.workspace, orderItem.id],
		}),
		index().on(t.workspace, t.item),
		check(
			"photo_article_item",
			sql`${t.article} is null or ${t.item} is not null`,
		),
		check(
			"photo_fitting_item",
			sql`${t.fitting} is null or (${t.item} is not null and ${t.article} is null)`,
		),
		foreignKey({
			name: "photo_fitting",
			columns: [t.workspace, t.item, t.subject, t.fitting],
			foreignColumns: [fitting.workspace, fitting.item, fitting.wearer, fitting.id],
		}),
		foreignKey({
			name: "photo_article",
			columns: [t.workspace, t.item, t.article, t.subject],
			foreignColumns: [
				property.workspace,
				property.item,
				property.id,
				property.owner,
			],
		}),
	],
);
export const uploadAttempt = pgTable(
	"upload_attempt",
	{
		...businessKey(),
		actor: text()
			.notNull()
			.references(() => owner.actor),
		command: uuid().notNull(),
		fingerprint: text().notNull(),
		state: text().notNull().default("pending"),
		expires: timestamp({ withTimezone: true }).notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique().on(t.id),
		index().on(t.workspace, t.actor, t.command),
		check(
			"attempt_state",
			sql`${t.state} in ('pending','discard','committed')`,
		),
	],
);

export const workOrder = pgTable(
	"work_order",
	{
		...businessKey(),
		contact: uuid(),
		root: boolean().notNull().default(true),
		booking: date(),
		booked: timestamp({ withTimezone: true }),
		version: integer().notNull(),
		saved: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique().on(t.workspace, t.id, t.contact),
		foreignKey({
			columns: [t.workspace, t.contact, t.root],
			foreignColumns: [person.workspace, person.id, person.root],
		}),
		check(
			"booking_identity",
			sql`${t.root} and ${t.version}>0 and (${t.booked} is null or (${t.contact} is not null and ${t.booking} is not null))`,
		),
		index().on(t.workspace, t.saved),
	],
);

export const orderItem = pgTable(
	"order_item",
	{
		...businessKey(),
		orderId: uuid("order_id").notNull(),
		contact: uuid(),
		wearer: uuid(),
		job: text().notNull(),
		custom: text().notNull(),
		trial: date(),
		delivery: date(),
		occasion: text().notNull(),
		design: text().notNull(),
		sampleBasisVersion: integer("sample_basis_version").notNull().default(1),
		fit: text().notNull(),
		cloth: text().notNull(),
		instructions: text().notNull(),
		notes: text().notNull(),
		hold: text(),
		currentCut: uuid("current_cut"),
		progress: text(),
		repairOf: uuid("repair_of"),
		position: integer().notNull().default(1),
		quantity: integer().notNull().default(1),
		setNo: integer("set_no"),
	},
	(t): PgTableExtraConfigValue[] => [
		primaryKey({ columns: [t.workspace, t.id] }),
		foreignKey({
			name: "item_current_cut",
			columns: [t.workspace, t.id, t.currentCut],
			foreignColumns: [garmentCut.workspace, garmentCut.item, garmentCut.id],
		}),
		foreignKey({
			name: "item_repair_source",
			columns: [t.workspace, t.repairOf, t.contact, t.wearer],
			foreignColumns: [t.workspace, t.id, t.contact, t.wearer],
		}),
		check(
			"item_repair",
			sql`${t.repairOf} is null or (${t.repairOf}<>${t.id} and ${t.contact} is not null and ${t.wearer} is not null)`,
		),
		check(
			"item_progress",
			sql`${t.progress} is null or (${t.progress} in ('Stitching','Trial','Ready','Delivered','Cancelled') and
			(${t.progress}='Cancelled' or ${t.quantity}=1) and
			(${t.progress} not in ('Delivered','Cancelled') or ${t.hold} is null))`,
		),
		foreignKey({
			columns: [t.workspace, t.orderId],
			foreignColumns: [workOrder.workspace, workOrder.id],
		}),
		foreignKey({
			name: "item_contact",
			columns: [t.workspace, t.orderId, t.contact],
			foreignColumns: [workOrder.workspace, workOrder.id, workOrder.contact],
		}),
		foreignKey({
			name: "item_family",
			columns: [t.workspace, t.wearer, t.contact],
			foreignColumns: [person.workspace, person.id, person.family],
		}),
		check(
			"item_identity",
			sql`${t.wearer} is null or ${t.contact} is not null`,
		),
		check(
			"hold_reason",
			sql`${t.hold} is null or length(trim(${t.hold})) between 1 and 500`,
		),
		unique().on(t.workspace, t.orderId, t.id),
		unique().on(t.workspace, t.id, t.contact, t.wearer),
		uniqueIndex("item_position").on(t.workspace, t.orderId, t.position),
		check(
			"item_count",
			sql`${t.position}>0 and ${t.quantity}>0 and (${t.setNo} is null or (${t.setNo}>0 and ${t.quantity}=1))`,
		),
		index().on(t.workspace, t.wearer),
		index().on(t.workspace, t.delivery),
		index().on(t.workspace, t.trial),
	],
);

export const itemEvent = pgTable(
	"item_event",
	{
		workspace: uuid().notNull(),
		item: uuid().notNull(),
		version: integer().notNull(),
		action: text().notNull(),
		reason: text(),
		day: date(),
		checks: text().array(),
		fee: bigint({ mode: "bigint" }),
		disposition: text(),
		quantity: integer(),
		at: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.item, t.version] }),
		foreignKey({
			columns: [t.workspace, t.item],
			foreignColumns: [orderItem.workspace, orderItem.id],
		}),
		check(
			"item_action",
			sql`${t.version}>0 and ${t.action} in ('draft','book','update','hold','resume','split','add','cut','recut','stitch','trial','ready','restitch','retry-trial','deliver','cancel','repair') and (${t.action} in ('hold','recut','restitch','retry-trial','cancel'))=(${t.reason} is not null)`,
		),
		check(
			"event_lifecycle",
			sql`(${t.day} is not null)=(${t.action} in ('stitch','trial','ready','restitch','retry-trial','deliver','cancel','repair')) and
			(${t.checks} is not null)=(${t.action}='ready') and
			(${t.checks} is null or (cardinality(${t.checks})=6 and array_position(${t.checks},null) is null and
			${t.checks}<@array['Checked','Not applicable']::text[])) and
			(${t.fee} is not null)=(${t.action}='cancel') and (${t.disposition} is not null)=(${t.action}='cancel') and
			(${t.fee} is null or ${t.fee}>=0) and
			(${t.disposition} is null or ${t.disposition} in ('No deposit','Keep on this order','Refund separately','Credit separately'))`,
		),
		uniqueIndex("item_cancel_once")
			.on(t.workspace, t.item)
			.where(sql`${t.action}='cancel'`),
		uniqueIndex("item_deliver_once")
			.on(t.workspace, t.item)
			.where(sql`${t.action}='deliver'`),
		// T006 history has no quantity. Split and add first appear in T007.
		check(
			"event_quantity",
			sql`case when ${t.quantity} is null then ${t.action} not in ('split','add') else ${t.quantity}>0 end`,
		),
	],
);

const money = (key: string) => bigint(key, { mode: "bigint" });
const category = sql.raw(
	"category in ('Stitching','Fabric','Lining','Padding','Accessories and decoration','Customisation and alteration','Other charges')",
);
export const usualRate = pgTable(
	"usual_rate",
	{
		...businessKey(),
		version: integer().notNull(),
		category: text().notNull(),
		description: text().notNull(),
		unit: text().notNull(),
		rate: money("rate").notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		check(
			"valid_rate",
			sql`${category} and version>0 and rate>=0 and length(trim(description)) between 1 and 120 and length(trim(unit)) between 1 and 24`,
		),
	],
);

export const priceQuote = pgTable(
	"price_quote",
	{
		...businessKey(),
		orderId: uuid("order_id").notNull(),
		version: integer().notNull(),
		state: text().notNull(),
		replaces: uuid(),
		extraFor: uuid("extra_for"),
		added: boolean().notNull(),
		setNo: integer("set_no"),
		discount: money("discount"),
		final: money("final"),
		reason: text().notNull(),
		total: money("total"),
		at: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.orderId, t.id] }),
		unique().on(t.workspace, t.orderId, t.version),
		unique().on(t.workspace, t.orderId, t.replaces),
		foreignKey({
			columns: [t.workspace, t.orderId],
			foreignColumns: [workOrder.workspace, workOrder.id],
		}),
		foreignKey({
			name: "estimate_source",
			columns: [t.workspace, t.orderId, t.replaces],
			foreignColumns: [t.workspace, t.orderId, t.id],
		}),
		foreignKey({
			name: "extra_source",
			columns: [t.workspace, t.orderId, t.extraFor],
			foreignColumns: [t.workspace, t.orderId, t.id],
		}),
		check(
			"quote_state",
			sql`version>0 and state in ('estimate','confirmed','discarded') and (state<>'discarded' or replaces is not null)
 and (extra_for is null or (added and set_no is null)) and set_no>0 is not false
 and coalesce(discount,0)>=0 and coalesce(final,0)>=0 and coalesce(total,0)>=0 and length(reason)<=500
 and (state<>'confirmed' or (total is not null and (final is not null)=(length(trim(reason))>0) and (extra_for is null or total>0)))`,
		),
	],
);

export const priceLine = pgTable(
	"price_line",
	{
		workspace: uuid().notNull(),
		orderId: uuid("order_id").notNull(),
		quote: uuid().notNull(),
		position: integer().notNull(),
		category: text().notNull(),
		description: text().notNull(),
		supplier: text().notNull(),
		unit: text().notNull(),
		thousandths: integer(),
		rate: money("rate"),
		override: money("override"),
		amount: money("amount"),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.orderId, t.quote, t.position] }),
		foreignKey({
			name: "line_quote",
			columns: [t.workspace, t.orderId, t.quote],
			foreignColumns: [priceQuote.workspace, priceQuote.orderId, priceQuote.id],
		}),
		check(
			"valid_line",
			sql`${category} and position>0 and length(description)<=120 and length(unit)<=24 and supplier in ('','Customer','Tailor')
 and coalesce(thousandths,1)>0 and coalesce(rate,0)>=0 and coalesce(override,0)>=0
 and (supplier<>'Customer' or (rate is null and override is null))
 and amount is not distinct from (case when supplier='Customer' then 0 else coalesce(override,div(thousandths::numeric*rate+500,1000)) end)`,
		),
	],
);

export const priceAllocation = pgTable(
	"price_allocation",
	{
		...businessKey(),
		orderId: uuid("order_id").notNull(),
		quote: uuid().notNull(),
		parent: uuid(),
		item: uuid().notNull(),
		wearer: uuid().notNull(),
		quantity: integer().notNull(),
		amount: money("amount"),
		version: integer().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.orderId, t.quote, t.id] }),
		uniqueIndex("root_share")
			.on(t.workspace, t.orderId, t.quote, t.item)
			.where(sql`parent is null`),
		unique().on(t.workspace, t.orderId, t.quote, t.parent, t.item),
		index().on(t.workspace, t.orderId, t.item),
		foreignKey({
			name: "allocation_quote",
			columns: [t.workspace, t.orderId, t.quote],
			foreignColumns: [priceQuote.workspace, priceQuote.orderId, priceQuote.id],
		}),
		foreignKey({
			name: "allocation_item",
			columns: [t.workspace, t.orderId, t.item],
			foreignColumns: [orderItem.workspace, orderItem.orderId, orderItem.id],
		}),
		foreignKey({
			name: "allocation_wearer",
			columns: [t.workspace, t.wearer],
			foreignColumns: [person.workspace, person.id],
		}),
		foreignKey({
			name: "allocation_parent",
			columns: [t.workspace, t.orderId, t.quote, t.parent],
			foreignColumns: [t.workspace, t.orderId, t.quote, t.id],
		}),
		check(
			"valid_share",
			sql`version>0 and quantity>0 and coalesce(amount,0)>=0`,
		),
	],
);

export const payment = pgTable(
	"payment",
	{
		...businessKey(),
		orderId: uuid("order_id").notNull(),
		contact: uuid().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
		version: integer().notNull(),
		kind: text().notNull(),
		amount: money("amount").notNull(),
		method: text().notNull(),
		day: date().notNull(),
		note: text().notNull(),
		original: uuid(),
		at: timestamp({ withTimezone: true })
			.default(sql`clock_timestamp()`)
			.notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.orderId, t.id] }),
		unique().on(t.workspace, t.orderId, t.version),
		unique().on(t.workspace, t.actor, t.command),
		index().on(t.workspace, t.orderId, t.day),
		index().on(t.workspace, t.orderId, t.original),
		foreignKey({
			name: "payment_order",
			columns: [t.workspace, t.orderId, t.contact],
			foreignColumns: [workOrder.workspace, workOrder.id, workOrder.contact],
		}),
		foreignKey({
			name: "payment_command",
			columns: [t.workspace, t.actor, t.command],
			foreignColumns: [receipt.workspace, receipt.actor, receipt.command],
		}),
		foreignKey({
			name: "payment_source",
			columns: [t.workspace, t.orderId, t.original],
			foreignColumns: [t.workspace, t.orderId, t.id],
		}),
		check(
			"payment_direction",
			sql`version>1 and amount<>0 and amount>=-9223372036854775807 and
 (amount<0)=((kind='refund')<>(original is not null)) and
 ((kind='credit' and method='') or (kind in ('receipt','refund') and method in ('Cash','UPI','Other')))`,
		),
		check(
			"payment_context",
			sql`day between date '0001-01-01' and date '9999-12-31' and length(note)<=500 and
 ((kind='receipt' and original is null) or note ~ '[^[:space:]]')`,
		),
	],
);

const propertyLink = () => ({
	workspace: uuid().notNull(),
	item: uuid().notNull(),
	contact: uuid().notNull(),
	wearer: uuid().notNull(),
});
export const property = pgTable(
	"customer_property",
	{
		...propertyLink(),
		id: uuid().notNull(),
		owner: uuid(),
		kind: text().notNull(),
		tag: text().notNull(),
		received: date().notNull(),
		condition: text().notNull(),
		assessment: jsonb(),
		returned: date(),
		outcome: text(),
		version: integer().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique().on(t.workspace, t.item, t.id, t.owner),
		unique().on(t.workspace, t.item, t.id, t.wearer),
		foreignKey({
			name: "article_item",
			columns: [t.workspace, t.item, t.contact, t.wearer],
			foreignColumns: [
				orderItem.workspace,
				orderItem.id,
				orderItem.contact,
				orderItem.wearer,
			],
		}),
		foreignKey({
			name: "article_owner",
			columns: [t.workspace, t.owner, t.contact],
			foreignColumns: [person.workspace, person.id, person.family],
		}),
		index().on(t.workspace, t.returned),
		uniqueIndex("active_tag")
			.on(t.workspace, t.item, sql`lower(${t.tag})`)
			.where(sql`${t.returned} is null`),
		check(
			"article_intake",
			sql`${t.kind} in ('Cloth','Saree','Sample garment','Leftovers') and length(trim(${t.tag})) between 1 and 80 and length(trim(${t.condition})) between 1 and 300 and ${t.version}>0`,
		),
		check(
			"article_return",
			sql`(${t.returned} is null)=(${t.outcome} is null) and ${t.returned}>=${t.received} and length(trim(${t.outcome})) between 1 and 300`,
		),
		check(
			"studio_cloth",
			sql`${t.owner} is not null or (${t.kind}='Cloth' and ${t.returned} is null)`,
		),
	],
);
export const supply = pgTable(
	"item_supply",
	{
		...propertyLink(),
		name: text().notNull(),
		provider: text().notNull(),
		state: text().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.item, t.name] }),
		foreignKey({
			name: "supply_item",
			columns: [t.workspace, t.item, t.contact, t.wearer],
			foreignColumns: [
				orderItem.workspace,
				orderItem.id,
				orderItem.contact,
				orderItem.wearer,
			],
		}),
		check(
			"supply_details",
			sql`length(trim(${t.name})) between 1 and 80 and ${t.state} in ('Received','Still needed','Not needed') and ${t.provider} in ('Customer','Tailor','') and (${t.state}='Not needed')=(${t.provider}='')`,
		),
	],
);

// Each revision freezes the qualified BODY observations and their resolutions.
export const sitting = pgTable(
	"sitting",
	{
		workspace: uuid().notNull(),
		id: uuid().notNull(),
		version: integer().notNull(),
		wearer: uuid().notNull(),
		item: uuid(),
		actor: text().notNull(),
		command: uuid().notNull(),
		day: date().notNull(),
		garment: text().notNull(),
		style: text().notNull(),
		protocol: text().notNull(),
		action: text().notNull(),
		target: text(),
		observations: jsonb().notNull(),
		saved: timestamp({ withTimezone: true }).defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id, t.version] }),
		unique().on(t.workspace, t.actor, t.command),
		foreignKey({
			columns: [t.workspace, t.wearer],
			foreignColumns: [person.workspace, person.id],
		}),
		foreignKey({
			columns: [t.workspace, t.item],
			foreignColumns: [orderItem.workspace, orderItem.id],
		}),
		index().on(t.workspace, t.wearer, t.day),
		check(
			"sitting_revision",
			sql`${t.version}>0 and (${t.version}=1)=(${t.action}='new') and ${t.action} in ('new','continue','correct') and (${t.target} is not null)=(${t.action}='correct') and jsonb_typeof(${t.observations})='array'`,
		),
	],
);

// A revision belongs to one physical intake, even when a tag is reused.
export const sampleRevision = pgTable(
	"sample_revision",
	{
		workspace: uuid().notNull(),
		item: uuid().notNull(),
		wearer: uuid().notNull(),
		article: uuid().notNull(),
		version: integer().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
		day: date().notNull(),
		job: text().notNull(),
		custom: text().notNull(),
		protocol: text().notNull(),
		action: text().notNull(),
		target: text(),
		basisVersion: integer("basis_version"),
		replacement: text(),
		assessment: jsonb().notNull(),
		observations: jsonb().notNull(),
		proposals: jsonb().notNull(),
		saved: timestamp({ withTimezone: true }).defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.article, t.version] }),
		unique().on(t.workspace, t.actor, t.command),
		foreignKey({
			name: "sample_intake",
			columns: [t.workspace, t.item, t.article, t.wearer],
			foreignColumns: [
				property.workspace,
				property.item,
				property.id,
				property.wearer,
			],
		}),
		check(
			"sample_snapshot",
			sql`${t.version}>0 and ${t.action} in ('assess','reassess','continue','correct','retake','copy') and (${t.target} is not null)=(${t.action} in ('correct','retake','copy') and (${t.replacement} is not null)=(${t.action}='retake') and (${t.basisVersion} is null or ${t.basisVersion}>0)) and jsonb_typeof(${t.assessment})='object' and jsonb_typeof(${t.observations})='array' and jsonb_typeof(${t.proposals})='array'`,
		),
	],
);

export const preparation = pgTable(
	"preparation",
	{
		workspace: uuid().notNull(),
		item: uuid().notNull(),
		wearer: uuid().notNull(),
		version: integer().notNull(),
		basis: integer().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
		data: jsonb().notNull(),
		saved: timestamp({ withTimezone: true }).defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.item, t.version] }),
		unique("preparation_cut_source").on(
			t.workspace,
			t.item,
			t.wearer,
			t.version,
			t.basis,
		),
		unique().on(t.workspace, t.actor, t.command),
		foreignKey({
			columns: [t.workspace, t.item],
			foreignColumns: [orderItem.workspace, orderItem.id],
		}),
		foreignKey({
			columns: [t.workspace, t.wearer],
			foreignColumns: [person.workspace, person.id],
		}),
		check(
			"preparation_snapshot",
			sql`${t.version}>0 and ${t.basis}>0 and jsonb_typeof(${t.data})='object'`,
		),
	],
);

export const garmentCut = pgTable(
	"garment_cut",
	{
		...businessKey(),
		item: uuid().notNull(),
		wearer: uuid().notNull(),
		preparation: integer().notNull(),
		basis: integer().notNull(),
		material: uuid().notNull(),
		prior: uuid(),
		reason: text(),
		extra: bigint({ mode: "number" }),
		day: date().notNull(),
		version: integer().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
		snapshot: jsonb().notNull(),
		saved: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique("cut_item_identity").on(t.workspace, t.item, t.id),
		unique("cut_command").on(t.workspace, t.actor, t.command),
		unique("cut_item_event").on(t.workspace, t.item, t.version),
		unique("cut_snapshot_once").on(t.workspace, t.item, t.preparation),
		uniqueIndex("cut_original")
			.on(t.workspace, t.item)
			.where(sql`${t.prior} is null`),
		uniqueIndex("cut_successor")
			.on(t.workspace, t.item, t.prior)
			.where(sql`${t.prior} is not null`),
		foreignKey({
			name: "cut_preparation",
			columns: [t.workspace, t.item, t.wearer, t.preparation, t.basis],
			foreignColumns: [
				preparation.workspace,
				preparation.item,
				preparation.wearer,
				preparation.version,
				preparation.basis,
			],
		}),
		foreignKey({
			name: "cut_material",
			columns: [t.workspace, t.item, t.material, t.wearer],
			foreignColumns: [
				property.workspace,
				property.item,
				property.id,
				property.wearer,
			],
		}),
		foreignKey({
			name: "cut_predecessor",
			columns: [t.workspace, t.item, t.prior],
			foreignColumns: [t.workspace, t.item, t.id],
		}),
		check(
			"cut_facts",
			sql`${t.version}>0 and (${t.snapshot}->>'method') is not distinct from 'Hand-drafted' and jsonb_typeof(${t.snapshot})='object'
			and ((${t.prior} is null and ${t.reason} is null and ${t.extra} is null) or
			(${t.prior} is not null and ${t.prior}<>${t.id} and trim(coalesce(${t.reason},''))<>'' and coalesce(${t.extra},0)>0))`,
		),
	],
);

export const fitting = pgTable(
	"fitting",
	{
		...businessKey(),
		orderId: uuid("order_id").notNull(),
		item: uuid().notNull(),
		contact: uuid().notNull(),
		wearer: uuid().notNull(),
		cutItem: uuid("cut_item"),
		cut: uuid(),
		replaces: uuid(),
		quote: uuid(),
		kind: text().notNull(),
		day: date().notNull(),
		version: integer().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
		facts: jsonb().notNull(),
	},
	(t): PgTableExtraConfigValue[] => [
		primaryKey({ columns: [t.workspace, t.id] }),
		unique("fitting_identity").on(t.workspace, t.item, t.wearer, t.id),
		unique("fitting_version").on(t.workspace, t.orderId, t.version),
		unique("fitting_successor").on(t.workspace, t.item, t.replaces),
		foreignKey({
			name: "fitting_piece",
			columns: [t.workspace, t.item, t.contact, t.wearer],
			foreignColumns: [orderItem.workspace, orderItem.id, orderItem.contact, orderItem.wearer],
		}),
		foreignKey({
			name: "fitting_order",
			columns: [t.workspace, t.orderId, t.item],
			foreignColumns: [orderItem.workspace, orderItem.orderId, orderItem.id],
		}),
		foreignKey({
			name: "fitting_cut",
			columns: [t.workspace, t.cutItem, t.cut],
			foreignColumns: [garmentCut.workspace, garmentCut.item, garmentCut.id],
		}),
		foreignKey({
			name: "fitting_prior",
			columns: [t.workspace, t.item, t.wearer, t.replaces],
			foreignColumns: [t.workspace, t.item, t.wearer, t.id],
		}),
		foreignKey({
			name: "fitting_quote",
			columns: [t.workspace, t.orderId, t.quote],
			foreignColumns: [priceQuote.workspace, priceQuote.orderId, priceQuote.id],
		}),
		foreignKey({
			name: "fitting_receipt",
			columns: [t.workspace, t.actor, t.command],
			foreignColumns: [receipt.workspace, receipt.actor, receipt.command],
		}),
		check("fitting_record", sql`${t.kind} in ('fitting','feedback') and ${t.version}>0
			and (${t.cutItem} is null)=(${t.cut} is null) and ${t.replaces} is distinct from ${t.id}
			and jsonb_typeof(${t.facts})='object'`),
	],
);

export const repeatWork = pgTable(
	"repeat_work",
	{
		workspace: uuid().notNull().references(() => workspace.id),
		item: uuid().notNull(),
		contact: uuid().notNull(),
		wearer: uuid().notNull(),
		source: uuid().notNull(),
		cut: uuid().notNull(),
		actor: text().notNull(),
		command: uuid().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.item] }),
		foreignKey({
			name: "repeat_piece",
			columns: [t.workspace, t.item, t.contact, t.wearer],
			foreignColumns: [orderItem.workspace, orderItem.id, orderItem.contact, orderItem.wearer],
		}),
		foreignKey({
			name: "repeat_source",
			columns: [t.workspace, t.source, t.contact, t.wearer],
			foreignColumns: [orderItem.workspace, orderItem.id, orderItem.contact, orderItem.wearer],
		}),
		foreignKey({
			name: "repeat_cut",
			columns: [t.workspace, t.source, t.cut],
			foreignColumns: [garmentCut.workspace, garmentCut.item, garmentCut.id],
		}),
		foreignKey({
			name: "repeat_receipt",
			columns: [t.workspace, t.actor, t.command],
			foreignColumns: [receipt.workspace, receipt.actor, receipt.command],
		}),
		check("repeat_distinct", sql`${t.source}<>${t.item}`),
	],
);
