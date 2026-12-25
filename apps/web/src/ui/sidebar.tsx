// shadcn/ui base-nova Sidebar, narrowed to the left icon rail.
// Phone navigation is a bottom bar, so there is no Sheet or mobile menu state.
import * as React from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Separator } from "@/ui/separator";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	TooltipProvider,
} from "@/ui/tooltip";

type SidebarContextProps = {
	state: "expanded" | "collapsed";
	toggleSidebar: () => void;
};
const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
	const context = React.useContext(SidebarContext);
	if (!context) {
		throw new Error("useSidebar must be used within a SidebarProvider.");
	}

	return context;
}

function SidebarProvider({ children }: React.PropsWithChildren) {
	const [open, setOpen] = React.useState(true);
	const toggleSidebar = React.useCallback(
		() => setOpen((previous) => !previous),
		[],
	);
	const value = React.useMemo<SidebarContextProps>(
		() => ({ state: open ? "expanded" : "collapsed", toggleSidebar }),
		[open, toggleSidebar],
	);
	React.useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (
				event.defaultPrevented ||
				event.repeat ||
				event.altKey ||
				event.shiftKey ||
				!(event.metaKey || event.ctrlKey) ||
				event.key.toLowerCase() !== "b" ||
				(event.target instanceof HTMLElement &&
					(event.target.isContentEditable ||
						event.target.closest("input,textarea,select")))
			)
				return;
			event.preventDefault();
			toggleSidebar();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [toggleSidebar]);
	return (
		<SidebarContext.Provider value={value}>
			<TooltipProvider delay={250}>{children}</TooltipProvider>
		</SidebarContext.Provider>
	);
}

function Sidebar({ className, ...props }: React.ComponentProps<"nav">) {
	const { state } = useSidebar();
	return (
		<nav
			data-slot="sidebar"
			data-side="left"
			data-state={state}
			data-collapsible={state === "collapsed" ? "icon" : ""}
			className={cn(
				"group fixed inset-y-0 left-0 z-10 flex flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarTrigger({
	className,
	...props
}: React.ComponentProps<typeof Button>) {
	const { state, toggleSidebar } = useSidebar();
	const open = state === "expanded";
	const label = open ? "Collapse sidebar" : "Expand sidebar";
	return (
		<Button
			data-slot="sidebar-trigger"
			data-sidebar="trigger"
			type="button"
			variant="ghost"
			size="icon"
			className={cn(
				"shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-5",
				className,
			)}
			aria-label={label}
			aria-expanded={open}
			aria-keyshortcuts="Control+b Meta+b"
			title={label}
			onClick={toggleSidebar}
			{...props}
		>
			{open ? <PanelLeftClose aria-hidden /> : <PanelLeftOpen aria-hidden />}
		</Button>
	);
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-header"
			data-sidebar="header"
			className={cn(
				"flex min-h-12 items-center justify-between gap-1",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-footer"
			data-sidebar="footer"
			className={cn("flex items-center gap-3 py-4 px-1", className)}
			{...props}
		/>
	);
}

function SidebarSeparator({
	className,
	...props
}: React.ComponentProps<typeof Separator>) {
	return (
		<Separator
			data-slot="sidebar-separator"
			data-sidebar="separator"
			className={cn("w-full bg-sidebar-border", className)}
			{...props}
		/>
	);
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-content"
			data-sidebar="content"
			className={cn(
				"flex min-h-0 flex-1 flex-col overflow-y-auto -mx-2 px-2 py-4",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-group"
			data-sidebar="group"
			className={cn("relative flex w-full min-w-0 flex-col gap-2", className)}
			{...props}
		/>
	);
}

function SidebarGroupLabel({
	className,
	render,
	...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
	return useRender({
		defaultTagName: "div",
		props: mergeProps<"div">(
			{
				className: cn(
					"flex h-8 items-center px-3 text-sm font-semibold text-muted-foreground group-data-[collapsible=icon]:hidden",
					className,
				),
			},
			props,
		),
		render,
		state: {
			slot: "sidebar-group-label",
			sidebar: "group-label",
		},
	});
}

function SidebarGroupContent({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-group-content"
			data-sidebar="group-content"
			className={cn("w-full text-sm", className)}
			{...props}
		/>
	);
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
	return (
		<ul
			data-slot="sidebar-menu"
			data-sidebar="menu"
			className={cn("flex w-full min-w-0 flex-col gap-2", className)}
			{...props}
		/>
	);
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
	return (
		<li
			data-slot="sidebar-menu-item"
			data-sidebar="menu-item"
			className={cn("group/menu-item relative", className)}
			{...props}
		/>
	);
}

function SidebarMenuButton({
	render,
	tooltip,
	className,
	...props
}: useRender.ComponentProps<"a"> & { tooltip: string }) {
	const { state } = useSidebar();
	const comp = useRender({
		defaultTagName: "a",
		props: mergeProps<"a">(
			{
				className: cn(
					"flex min-h-12 min-w-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-base font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-accent-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 [&_svg]:size-5 [&_svg]:shrink-0 [&>span]:truncate group-data-[collapsible=icon]:[&>span]:sr-only",
					className,
				),
			},
			props,
		),
		render: <TooltipTrigger render={render} />,
		state: { slot: "sidebar-menu-button", sidebar: "menu-button" },
	});
	return (
		<Tooltip disabled={state !== "collapsed"}>
			{comp}
			<TooltipContent side="right">{tooltip}</TooltipContent>
		</Tooltip>
	);
}
export {
	SidebarProvider,
	Sidebar,
	SidebarHeader,
	SidebarFooter,
	SidebarContent,
	SidebarSeparator,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarGroupContent,
	SidebarMenu,
	SidebarMenuItem,
	SidebarMenuButton,
	SidebarTrigger,
};
