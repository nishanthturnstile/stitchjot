import { createServerFn } from "@tanstack/react-start";
import { planningRequest } from "./model";

export const planningAction = createServerFn({ method: "POST" })
	.validator(planningRequest)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
