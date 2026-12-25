import { test, expect } from "vitest";
import { command } from "./model";
const input = { id: crypto.randomUUID(), version: 0, unit: "in" };
test.each(["in", "cm"])("accepts %s", (unit) =>
	expect(command.parse({ ...input, unit }).unit).toBe(unit),
);
test.each([
	{ unit: "mm" },
	{ version: -1 },
	{ version: 0.1 },
	{ id: "x" },
	{ actor: "x" },
	{ workspace: crypto.randomUUID() },
])("rejects %o", (change) =>
	expect(command.safeParse({ ...input, ...change }).success).toBe(false),
);
