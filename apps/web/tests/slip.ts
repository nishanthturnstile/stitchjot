import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";

// Compare every column independently of order_money or the projection.
// The synthetic test owns its workspace. Never print rows in the test log.
export function facts(page: Page) {
	if (
		!process.env.SJ_DISPOSABLE ||
		!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation-")
	)
		return null;
	const id = new URL(page.url()).searchParams.get("id");
	if (!id || !/^[a-f0-9-]{36}$/.test(id)) throw Error("Expected saved order");
	const input = [
		"work_order",
		"order_item",
		"item_event",
		"price_quote",
		"price_line",
		"price_allocation",
		"payment",
		"receipt",
		"attachment",
	]
		.map(
			(table) =>
				"select '" +
				table +
				"',count(*),md5(string_agg(r::text,'|' order by r::text)) from " +
				table +
				" r where workspace=(select workspace from work_order where id='" +
				id +
				"')",
		)
		.join(" union all ");
	return execFileSync(
		"docker",
		[
			"compose",
			"exec",
			"-T",
			"db",
			"psql",
			"-X",
			"-U",
			"postgres",
			"-d",
			"stitch",
			"-Atq",
			"-v",
			"ON_ERROR_STOP=1",
		],
		{ input, encoding: "utf8" },
	);
}

export async function festivalCopy(page: Page) {
	const before = facts(page);
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const preview = button("Preview customer copy");
	await page.evaluate(() => {
		const calls: ShareData[] = [];
		Object.assign(window, { calls });
		Object.defineProperties(navigator, {
			canShare: { configurable: true, value: (data: ShareData) => !!data.text },
			share: {
				configurable: true,
				value: (data: ShareData) => {
					calls.push(data);
					if (calls.length === 1)
						return new Promise((_, reject) =>
							Object.assign(window, {
								dismiss: () => reject(new DOMException("", "AbortError")),
							}),
						);
					return Promise.resolve();
				},
			},
		});
	});
	const response = page.waitForResponse(
		(r) => !!r.request().postData()?.includes('"slip"'),
	);
	await page.setViewportSize({ width: 390, height: 800 });
	await preview.click();
	const r = await response;
	expect(r.headers()["cache-control"]).toContain("no-store");
	const body = await r.text();
	expect(body).toContain("prepared");
	expect(body).not.toMatch(
		/Festival advance|555 4321|[a-f0-9]{8}-[a-f0-9]{4}-|photos|notes|wearers|command/,
	);
	const sheet = page.getByRole("region", { name: "Message to share" });
	await expect(sheet).toBeVisible();
	const text = `Order for Meena
Booked 25 Dec 2026
₹1,700 due
Agreed ₹2,200
25 Dec 2026 · Received ₹500 · UPI

1. Saree blouse × 2 · Meena
Delivery 3 Jan 2027
Stitching · 2 × ₹600 = ₹1,200

2. Kurti · Priya · Set 1
Trial 2 Jan 2027
Delivery 4 Jan 2027

3. Straight pant · Priya · Set 1
Delivery 5 Jan 2027

Set 1 · Items 2 + 3 together
Stitching · ₹1,000`;
	expect(await sheet.textContent()).toEqual(text);
	// Start escapes newlines inside the serialised result's string value.
	const envelope = JSON.parse(body).p;
	expect(envelope.k).toEqual(["result"]);
	const payload = envelope.v[0].p;
	expect(payload.k).toEqual(["status", "text"]);
	expect(payload.v.map((value: { s: string }) => value.s)).toEqual([
		"prepared",
		text.replaceAll("\n", "\\n"),
	]);
	await expect(sheet.locator(".copy-balance")).toBeInViewport({ ratio: 1 });
	await expect(button("Share via…")).toBeInViewport({ ratio: 1 });
	await expect(button("Copy text")).toBeInViewport({ ratio: 1 });
	await page.setViewportSize({ width: 390, height: 420 });
	await expect(page.locator(".copy-handoff")).toHaveCSS("position", "static");
	await page.setViewportSize({ width: 390, height: 800 });
	await button("Share via…").evaluate((el) => {
		if (el instanceof HTMLElement) {
			el.click();
			el.click();
		}
	});
	await expect(button("Copy text")).toBeDisabled();
	await page.evaluate(() =>
		(window as unknown as { dismiss: () => void }).dismiss(),
	);
	await expect(page.getByRole("status")).toContainText("Sharing cancelled");
	expect(facts(page)).toEqual(before);
	await button("Share via…").click();
	await expect(page.getByRole("status")).toContainText(
		"Share request finished",
	);
	expect(await page.evaluate(() => Reflect.get(window, "calls"))).toEqual([
		{ text },
		{ text },
	]);
	if (page.context().browser()?.browserType().name() === "chromium") {
		await page
			.context()
			.grantPermissions(["clipboard-read", "clipboard-write"]);
		// On entry focus is on the heading. A page-wide selection and a
		// drag starting above the paper both bypass a region-only copy handler.
		const manual = async (expected: string) => {
			await page.evaluate(() => navigator.clipboard.writeText("test"));
			await page.keyboard.press("ControlOrMeta+c");
			await expect
				.poll(() => page.evaluate(() => navigator.clipboard.readText()))
				.toBe(expected);
			expect(
				await page.evaluate(async () =>
					(await navigator.clipboard.read()).flatMap((item) => item.types),
				),
			).toEqual(["text/plain"]);
		};
		await page.getByRole("heading", { name: "Customer copy" }).focus();
		await page.keyboard.press("ControlOrMeta+a");
		await manual(text);
		await sheet.evaluate((node) => {
			const selection = window.getSelection()!;
			const range = document.createRange();
			range.setStartBefore(document.querySelector(".copy-heading")!);
			range.setEndAfter(node.querySelector(".copy-balance")!);
			selection.removeAllRanges();
			selection.addRange(range);
		});
		await manual(text.split("\n").slice(0, 3).join("\n"));
		await button("Copy text").click();
		await expect(page.getByRole("status")).toContainText("Text copied");
		const actual = await page.evaluate(() => navigator.clipboard.readText());
		expect(Buffer.from(actual)).toEqual(Buffer.from(text));
	}
	await button("Select text").click();
	expect(await page.evaluate(() => getSelection()?.toString())).toBe(text);
	if (page.context().browser()?.browserType().name() === "chromium") {
		await page.keyboard.press("ControlOrMeta+a");
		expect(await page.evaluate(() => getSelection()?.toString())).toBe(text);
		await page.evaluate(() => navigator.clipboard.writeText("test"));
		await page.keyboard.press("ControlOrMeta+c");
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe(text);
		expect(
			await page.evaluate(async () =>
				(await navigator.clipboard.read()).flatMap((item) => item.types),
			),
		).toEqual(["text/plain"]);
	}
	await button("Refresh copy").click();
	await expect(sheet).toHaveText(text);
	await page.keyboard.press("Escape");
	await expect(preview).toBeFocused();
	expect(facts(page)).toEqual(before);
}

// Exercise the actual read after changing the saved order, including the
// browser Back path. Never use text from the preview to derive expectations.
export async function checkCopy(
	page: Page,
	contains: string[],
	excludes?: RegExp,
) {
	const trigger = page.locator("[data-return=slip]");
	await expect(trigger).toBeEnabled();
	await trigger.click();
	const sheet = page.getByRole("region", { name: "Message to share" });
	for (const part of contains) await expect(sheet).toContainText(part);
	if (excludes) await expect(sheet).not.toContainText(excludes);
	await page.goBack();
	await expect(trigger).toBeFocused();
	await expect(sheet).toHaveCount(0);
}
