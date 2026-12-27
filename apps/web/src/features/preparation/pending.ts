export function keys(workspace: string, item: string, wearer: string) {
	const key = "prepare:" + workspace + ":" + item + ":" + wearer;
	return { save: key, reading: key + ":reading" };
}
export function pendingPreparation(
	workspace: string,
	item: string,
	wearer: string,
) {
	if (typeof window === "undefined") return false;
	const k = keys(workspace, item, wearer);
	return !!(
		sessionStorage.getItem(k.save) || sessionStorage.getItem(k.reading)
	);
}
