import { createFileRoute } from "@tanstack/react-router";
import { Studio } from "@/features/studio/profile/Studio";
export const Route = createFileRoute("/_workspace/studio")({
	component: Studio,
});
