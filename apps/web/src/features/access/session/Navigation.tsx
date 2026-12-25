import { memo, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import {
	LayoutDashboard,
	ClipboardList,
	Store,
	Settings,
	UsersRound,
	UserRound,
} from "lucide-react";
import { Brand } from "@/ui/Brand";
import {
	Sidebar,
	SidebarProvider,
	SidebarTrigger,
	SidebarHeader,
	SidebarContent,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarGroupContent,
	SidebarMenu,
	SidebarMenuItem,
	SidebarMenuButton,
	SidebarFooter,
	SidebarSeparator,
} from "@/ui/sidebar";
import { useWorkspace } from "./useWorkspace";

const destinations = [
	{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
	{ to: "/clients", label: "Clients", icon: UsersRound },
	{ to: "/orders", label: "Orders", icon: ClipboardList },
	{ to: "/studio", label: "Studio", icon: Store },
	{ to: "/settings", label: "Settings", icon: Settings },
] as const;

// Match the usable work area, including compact iPads and landscape phones.
const wide = "(min-width: 44rem) and (min-height: 30rem), (min-width: 64rem)";
function subscribe(notify: () => void) {
	const media = window.matchMedia(wide);
	media.addEventListener("change", notify);
	return () => media.removeEventListener("change", notify);
}
const desktop = () => window.matchMedia(wide).matches;

function OwnerFooter() {
	const owner = useWorkspace()?.tailor;
	return (
		<SidebarFooter>
			<span className="owner-mark" aria-hidden>
				<UserRound />
			</span>
			<div className="min-w-0 group-data-[collapsible=icon]:sr-only">
				<strong className="block truncate" title={owner ?? undefined}>
					{owner}
				</strong>
				<span className="text-sm text-muted-foreground">Studio owner</span>
			</div>
		</SidebarFooter>
	);
}

export const Navigation = memo(function Navigation() {
	const sidebar = useSyncExternalStore(subscribe, desktop, () => false);
	if (!sidebar)
		return (
			<nav aria-label="Workspace" className="workspace-nav">
				{destinations.map(({ to, label, icon: Icon }) => (
					<Link key={to} to={to} preload={false}>
						<Icon aria-hidden />
						{label}
					</Link>
				))}
			</nav>
		);
	return (
		<SidebarProvider>
			<Sidebar aria-label="Workspace">
				<SidebarHeader>
					<Brand />
					<SidebarTrigger aria-controls="studio-menu" />
				</SidebarHeader>
				<SidebarContent id="studio-menu">
					<SidebarGroup>
						<SidebarGroupLabel>Workspace</SidebarGroupLabel>
						<SidebarGroupContent>
							<SidebarMenu>
								{destinations.map(({ to, label, icon: Icon }) => (
									<SidebarMenuItem key={to}>
										<SidebarMenuButton
											tooltip={label}
											aria-label={label}
											render={<Link to={to} preload={false} />}
										>
											<Icon aria-hidden />
											<span>{label}</span>
										</SidebarMenuButton>
									</SidebarMenuItem>
								))}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				</SidebarContent>
				<SidebarSeparator />
				<OwnerFooter />
			</Sidebar>
		</SidebarProvider>
	);
});
