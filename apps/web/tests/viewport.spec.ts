import { expect, test } from "@playwright/test";

test("the shell and offline fallback preserve zoom and avoid every unsafe edge", async ({
	page,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "Requires Chromium inset emulation");
	const device = await page.context().newCDPSession(page);
	for (const url of ["/settings", "/offline.html"]) {
		await page.goto(url);
		const viewport = await page
			.locator("meta[name=viewport]")
			.getAttribute("content");
		expect(viewport).toContain("viewport-fit=cover");
		expect(viewport).toContain("interactive-widget=resizes-content");
		expect(viewport).not.toMatch(/maximum-scale|user-scalable/);
		const surface = page.locator(url === "/settings" ? ".app-shell" : "body");
		for (const [width, height, top, right, bottom, left, bottomMax] of [
			[320, 568, 0, 0, 0, 0, 0],
			[393, 852, 59, 0, 34, 0, 34],
			[411, 840, 0, 0, 0, 0, 24],
			[852, 393, 0, 0, 21, 59, 21],
			[852, 393, 0, 59, 21, 0, 21],
			[844, 390, 0, 47, 21, 47, 21],
		] as const) {
			await page.setViewportSize({ width, height });
			await device.send("Emulation.setSafeAreaInsetsOverride", {
				insets: { top, right, bottom, left, bottomMax },
			});
			const gutter = url === "/settings" && width >= 768 ? 24 : 16;
			await expect
				.poll(() =>
					surface.evaluate((el) => {
						const s = getComputedStyle(el);
						return [
							s.paddingTop,
							s.paddingRight,
							s.paddingBottom,
							s.paddingLeft,
						].map((x) => parseFloat(x));
					}),
				)
				.toEqual([16 + top, gutter + right, 16 + bottomMax, gutter + left]);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBe(width);
			await page.evaluate(() =>
				window.scrollTo(0, document.documentElement.scrollHeight),
			);
			const box = await page.locator("button").last().boundingBox();
			expect(box!.y + box!.height).toBeLessThanOrEqual(height - bottom);
			expect(box!.x).toBeGreaterThanOrEqual(left);
			expect(box!.x + box!.width).toBeLessThanOrEqual(width - right);
		}
	}
});
test("stable install identity, standalone launch and no orientation lock", async ({
	page,
}) => {
	await page.goto("/settings");
	const manifest = await (
		await page.request.get("/manifest.webmanifest")
	).json();
	expect(manifest).toMatchObject({
		id: "/settings",
		scope: "/",
		display: "standalone",
		start_url: "/",
	});
	expect(manifest.orientation).toBeUndefined();
	await expect(page.locator("meta[name=theme-color]")).toHaveAttribute(
		"content",
		manifest.theme_color,
	);
	await expect(
		page.locator("meta[name=apple-mobile-web-app-status-bar-style]"),
	).toHaveAttribute("content", "default");
	await expect(page.locator("link[rel=apple-touch-icon]")).toHaveAttribute(
		"href",
		"/icon-180.png",
	);
});
test("visual-only keyboard resize reveals focus, ignores pan feedback and releases space", async ({
	page,
}) => {
	await page.setViewportSize({ width: 852, height: 393 });
	await page.goto("/settings");
	await page.getByLabel("Password").focus();
	await page.evaluate(() => {
		const vv = window.visualViewport!;
		Object.defineProperties(vv, {
			height: { configurable: true, value: 101 },
			offsetTop: { configurable: true, get: () => scrollY },
		});
		window.addEventListener("scroll", () =>
			vv.dispatchEvent(new Event("resize")),
		);
		vv.dispatchEvent(new Event("resize"));
	});
	const field = page.getByLabel("Password");
	await expect
		.poll(async () => {
			const r = await field.boundingBox();
			return r!.y >= 8 && r!.y + r!.height <= 93;
		})
		.toBe(true);
	// Let the native focus transition settle before emulating a user pan.
	await page.waitForTimeout(550);
	const before = await field.boundingBox();
	expect(before!.y).toBeGreaterThanOrEqual(8);
	expect(before!.y + before!.height).toBeLessThanOrEqual(93);
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(100);
	expect(await page.evaluate(() => scrollY)).toBe(0);
	await field.blur();
	await expect
		.poll(() =>
			page.evaluate(() =>
				document.documentElement.style.getPropertyValue("--keyboard-overlap"),
			),
		)
		.toBe("");
});
