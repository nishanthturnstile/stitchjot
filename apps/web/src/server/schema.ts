export * from "./auth-schema";
import {
	pgTable,
	text,
	uuid,
	integer,
	boolean,
	primaryKey,
	check,
	timestamp,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth-schema";
export const workspace = pgTable(
	"workspace",
	{
		id: uuid().primaryKey(),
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
		version: integer().notNull(),
	},
	(t) => [primaryKey({ columns: [t.workspace, t.actor, t.command] })],
);
export const throttle = pgTable("throttle", {
	key: text().primaryKey(),
	count: integer().notNull(),
	starts: timestamp({ withTimezone: true }).notNull(),
});
