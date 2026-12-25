import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "@/features/access/sign-in/SignIn";
export const Route = createFileRoute("/_workspace/sign-up")({
	component: () => <SignIn signup={true} />,
});
