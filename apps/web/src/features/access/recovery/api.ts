import type { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import type { ResetInput, SecurityInput, sheetCheck } from "./model";

// Parse inside the server boundary so validation failures never serialise
// a submitted secret in a framework error.
export const readSecurity = createServerFn()
	.validator((id: string | undefined) => id)
	.handler(({ data }) =>
		import("./access.server").then((m) => m.readSecurity(data)),
	);
export const updateSecurity = createServerFn({ method: "POST" })
	.validator((value: SecurityInput) => value)
	.handler(({ data }) =>
		import("./access.server").then((m) => m.updateSecurity(data)),
	);
export const reset = createServerFn({ method: "POST" })
	.validator((value: ResetInput) => value)
	.handler(({ data }) => import("./access.server").then((m) => m.reset(data)));

export const checkSheet = createServerFn({ method: "POST" })
	.validator((data: z.infer<typeof sheetCheck>) => data)
	.handler(({ data }) =>
		import("./access.server").then((m) => m.checkSheet(data)),
	);
