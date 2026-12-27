import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { erasureRequest } from "./request";

export const personErasure = createServerFn({ method: "POST" })
	.validator(erasureRequest)
	.handler(({ data }) => import("./erasure.server").then((m) => m.erase(data)));

const erasureStatus = createServerFn({ method: "GET" })
	.handler(() => import("./erasure.server").then((m) => m.status()));

export const erasureQueue = (workspace: string, enabled = true) => queryOptions({
	queryKey: [workspace, "erasure-status"],
	queryFn: ({ signal }) => erasureStatus({ signal }),
	enabled,
	retry: false,
	refetchInterval: 10000,
});
