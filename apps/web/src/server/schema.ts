export * from "./auth-schema";
import {
	pgTable,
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
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth-schema";
export const workspace = pgTable(
	"workspace",
	{
		id: uuid().primaryKey(),
		securityVersion: integer("security_version").default(0).notNull(),
		zone: text().default("Asia/Kolkata").notNull(),
		unit: text(),
		studio: text(),
		tailor: text(),
		onboarded: boolean().notNull().default(false),
		version: integer().default(0).notNull(),
		saved: timestamp({ withTimezone: true }),
	},
	(t) => [
		check("valid_unit", sql`${t.unit} in ('in','cm')`),
		check("valid_version", sql`${t.version} >= 0`),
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
	(t) => [primaryKey({ columns: [t.workspace, t.actor, t.command] })],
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
			sql`${t.digits}=regexp_replace(${t.phone},'[^0-9]','','g') and (case when ${t.root} then length(${t.digits}) between 6 and 15 else ${t.phone}='' and ${t.address}='' and ${t.email}='' and ${t.whatsapp}='' end)`,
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
	(t) => [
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
		fit: text().notNull(),
		cloth: text().notNull(),
		instructions: text().notNull(),
		notes: text().notNull(),
		hold: text(),
		position: integer().notNull().default(1),
		quantity: integer().notNull().default(1),
		setNo: integer("set_no"),
	},
	(t) => [
		primaryKey({ columns: [t.workspace, t.id] }),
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
			sql`${t.version}>0 and ${t.action} in ('draft','book','update','hold','resume','split','add') and (${t.action}='hold')=(${t.reason} is not null)`,
		),
		// T006 history has no quantity. Split and add first appear in T007.
		check(
			"event_quantity",
			sql`case when ${t.quantity} is null then ${t.action} not in ('split','add') else ${t.quantity}>0 end`,
		),
	],
);
