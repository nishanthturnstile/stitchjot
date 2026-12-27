import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { reportingMonth } from "@/features/overview/model";
import { Dashboard } from "@/features/studio/dashboard/Dashboard";
export const Route = createFileRoute("/_workspace/dashboard")({
	validateSearch: z.object({ month: reportingMonth.optional().catch(undefined) }),
	component: Overview,
});
function Overview() {
	const { month } = Route.useSearch();
	const navigate = Route.useNavigate();
	return <Dashboard month={month} setMonth={(next) => void navigate({
		search: next ? { month: next } : {},
		replace: true,
		resetScroll: false,
	})} />;
}
