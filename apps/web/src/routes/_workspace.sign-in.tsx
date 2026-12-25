import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "@/features/access/sign-in/SignIn";
export const Route = createFileRoute("/_workspace/sign-in")({
	component: () => <SignIn signup={false} />,
});
