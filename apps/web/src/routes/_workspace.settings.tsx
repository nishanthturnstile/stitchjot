import { Security } from "@/features/access/recovery/Security";
import { createFileRoute } from "@tanstack/react-router";
import { UnitsEditor } from "@/features/settings/units/UnitsEditor";
import { useWorkspace } from "@/features/access/session/useWorkspace";
export const Route = createFileRoute("/_workspace/settings")({
	component: Settings,
});
function Settings() {
	const saved = useWorkspace();
	return saved ? (
		<main className="access-page settings-page">
			<UnitsEditor key={saved.workspace} saved={saved} />
			<Security workspace={saved.workspace} />
		</main>
	) : null;
}
