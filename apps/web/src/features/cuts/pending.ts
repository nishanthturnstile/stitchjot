export function cutKey(workspace: string, item: string, wearer: string) {
	return ["cut", workspace, item, wearer].join(":");
}

export function pendingCut(workspace: string, item: string, wearer: string) {
	return (
		typeof window !== "undefined" &&
		!!sessionStorage.getItem(cutKey(workspace, item, wearer))
	);
}
