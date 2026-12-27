import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { erasureRequest } from "./request";

export const personErasure = createServerFn({ method: "POST" })
	.validator(erasureRequest)
	.handler(({ data }) => import("./erasure.server").then((m) => m.erase(data)));

const erasureStatus = createServerFn({ method: "GET" })
	.handler(() => import("./erasure.server").then((m) => m.status()));

export const erasureQueue = (workspace: string, enabled = true) =>
	queryOptions({
		queryKey: [workspace, "erasure-status"],
		queryFn: async ({ signal }) => {
			const result = await erasureStatus({
				signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
			});
			// Keep the last confirmed result during a background outage.
			if (result.status === "unavailable") throw Error("Couldn’t check erasure status");
			return result;
		},
		enabled,
		networkMode: "always",
		retry: false,
		refetchOnWindowFocus: false,
		refetchInterval: 10000,
	});
