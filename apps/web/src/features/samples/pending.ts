import type { Article } from "../orders/property/model";

export const pendingKey = (workspace: string, item: string, article: string) =>
	["sample", workspace, item, article].join(":");

export function pendingReceipt(
	workspace: string,
	item: string,
	articles: Article[],
) {
	return articles.find(
		(a) =>
			a.kind === "Sample garment" &&
			sessionStorage.getItem(pendingKey(workspace, item, a.id)),
	)?.id;
}
