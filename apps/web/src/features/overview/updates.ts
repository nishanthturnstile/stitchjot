import type { QueryClient } from "@tanstack/react-query";

function refresh(client: QueryClient, workspace: string) {
	const filters = { queryKey: [workspace, "overview"] };
	// A read started before the write acknowledgement can still return old data.
	void client.cancelQueries(filters).then(() => client.invalidateQueries(filters));
}

export function subscribeToOverview(client: QueryClient, workspace: string) {
	if (!("BroadcastChannel" in window)) return;
	const channel = new BroadcastChannel("stitch-overview:" + workspace);
	channel.onmessage = () => refresh(client, workspace);
	return () => channel.close();
}

export function overviewChanged(client: QueryClient, workspace: string) {
	refresh(client, workspace);
	if (!("BroadcastChannel" in window)) return;
	const channel = new BroadcastChannel("stitch-overview:" + workspace);
	channel.postMessage("refresh");
	channel.close();
}
