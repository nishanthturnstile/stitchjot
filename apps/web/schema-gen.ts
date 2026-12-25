import { identity } from "./src/server/identity";
import { drizzle } from "drizzle-orm/node-postgres";
export const auth = identity(
	drizzle.mock(),
	{},
	"https://localhost",
	crypto.randomUUID(),
);
