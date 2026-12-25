import { useRouteContext } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { settings } from "../../studio/workspace/api";
export function useWorkspace() {
	const id = useRouteContext({
		from: "/_workspace",
		select: (ctx) => ctx.entry,
	});
	return useQuery({
		...settings(id),
		staleTime: Infinity,
		select: (result) => ("current" in result ? result.current : undefined),
	}).data;
}
