import { Security } from "@/features/access/recovery/Security";
import { createFileRoute } from "@tanstack/react-router";
import { UnitsEditor } from "@/features/settings/units/UnitsEditor";
import { useWorkspace } from "@/features/access/session/useWorkspace";
import { z } from "zod";
export const Route = createFileRoute("/_workspace/settings")({
	validateSearch: z.object({ focus: z.literal("planning").optional() }),
	component: Settings,
});
function Settings() {
	const saved = useWorkspace();
	const { focus } = Route.useSearch();
	return saved ? (
		<main className="access-page settings-page">
			<UnitsEditor key={saved.workspace} saved={saved} focusPlanning={focus === "planning"} />
			<Security workspace={saved.workspace} />
		</main>
	) : null;
}
