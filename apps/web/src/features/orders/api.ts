import { createServerFn } from "@tanstack/react-start";
import type { RequestData } from "./model";

// A timed-out write is still uncertain. The caller keeps its receipt key.
export function orderDeadline(signal?: AbortSignal) {
	const deadline = AbortSignal.timeout(12000);
	return signal ? AbortSignal.any([signal, deadline]) : deadline;
}
export const orderAction = createServerFn({ method: "POST" })
	.validator((input: RequestData) => input)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
