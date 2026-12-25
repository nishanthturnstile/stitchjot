import { createFileRoute, redirect } from "@tanstack/react-router";
import { read, settings } from "@/features/studio/workspace/api";
import { Workspace } from "@/features/access/session/Workspace";
export const Route = createFileRoute("/_workspace")({
	beforeLoad: async ({ context, location }) => {
		const result = await read({ signal: AbortSignal.timeout(10000) }).catch(
			() => ({
				status: "unavailable" as const,
			}),
		);
		const path = location.pathname.replace(/\/$/, "");
		const publicPage = path === "/sign-in" || path === "/sign-up";
		if (!("current" in result)) {
			if (result.status === "denied") context.query.clear();
			if (result.status === "denied" && !publicPage)
				throw redirect({ to: "/sign-in", replace: true });
			return { entry: result.status, ready: false };
		}
		const { workspace, onboarded } = result.current;
		if (!onboarded && path !== "/onboarding")
			throw redirect({ to: "/onboarding", replace: true });
		if (onboarded && (publicPage || path === "/onboarding"))
			throw redirect({ to: "/dashboard", replace: true });
		context.query.setQueryData(settings(workspace).queryKey, result);
		return { entry: workspace, ready: onboarded };
	},
	component: Layout,
});
function Layout() {
	const entry = Route.useRouteContext({ select: (c) => c.entry });
	const ready = Route.useRouteContext({ select: (c) => c.ready });
	return <Workspace key={entry} entry={entry} ready={ready} />;
}
