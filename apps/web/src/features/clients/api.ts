import { createServerFn } from "@tanstack/react-start";
import type { RequestData } from "./model";
export const clientAction = createServerFn({ method: "POST" })
	.validator((input: RequestData) => input)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
