export const erasureUpdateKey = (workspace: string) => "stitch-privacy:" + workspace;

export function announceErasure(workspace: string, status: "done" | "pending" | "uncertain") {
	const key = erasureUpdateKey(workspace);
	window.dispatchEvent(new CustomEvent(key, { detail: status }));
	localStorage.setItem(key, crypto.randomUUID());
}
