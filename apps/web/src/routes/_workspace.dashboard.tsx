import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/features/studio/dashboard/Dashboard";
export const Route = createFileRoute("/_workspace/dashboard")({
	component: Dashboard,
});
