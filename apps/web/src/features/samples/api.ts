import { createServerFn } from "@tanstack/react-start";
import type { Request } from "./model";
export const sampleRequest = createServerFn({ method: "POST" })
	.validator((data: Request) => data)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
