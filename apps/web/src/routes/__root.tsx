import { useKeyboardClearance } from "@/ui/viewport";
import {
	HeadContent,
	Scripts,
	createRootRouteWithContext,
} from "@tanstack/react-router";

import "../styles.css";

export const Route = createRootRouteWithContext<{
	query: import("@tanstack/react-query").QueryClient;
}>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content:
					"width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
			},
			{ name: "theme-color", content: "#F5F7FA" },
			{ name: "color-scheme", content: "light" },
			{ name: "mobile-web-app-capable", content: "yes" },
			{ name: "apple-mobile-web-app-capable", content: "yes" },
			{ name: "apple-mobile-web-app-title", content: "StitchJot" },
			{ name: "apple-mobile-web-app-status-bar-style", content: "default" },
			{
				title: "StitchJot",
			},
		],
		links: [
			{
				rel: "icon",
				href: "/icon-192.png",
			},
			{ rel: "manifest", href: "/manifest.webmanifest" },
			{ rel: "apple-touch-icon", href: "/icon-180.png" },
		],
	}),
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	useKeyboardClearance();
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				<div className="app-shell">{children}</div>

				<Scripts />
			</body>
		</html>
	);
}
