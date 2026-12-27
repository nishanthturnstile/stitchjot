import { setup } from "../profile/model";
import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { command } from "../../settings/units/model";
export const read = createServerFn().handler(() =>
	import("./access.server").then((m) => m.access()),
);
export const lookup = createServerFn({ method: "POST" })
	.validator(z.uuid())
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
export const save = createServerFn({ method: "POST" })
	.validator(command)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
export const stopSettingsSave = createServerFn({ method: "POST" })
	.validator(z.uuid())
	.handler(({ data }) => import("./access.server").then((m) => m.access({ stop: data })));
export const settings = (workspace: string) =>
	queryOptions({
		queryKey: ["workspace", workspace],
		queryFn: () => read(),
		retry: false,
		networkMode: "always",
		refetchOnWindowFocus: false,
	});
export const saveStudio = createServerFn({ method: "POST" })
	.validator(setup)
	.handler(({ data }) => import("./access.server").then((m) => m.access(data)));
