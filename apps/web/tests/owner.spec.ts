import { test, expect } from "@playwright/test";
import { login } from "./login";
test("phone save and sign out", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto("/settings");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByText("Enter your password.")).toBeVisible();
	await login(page);
	if (await page.getByRole("radio", { name: /Inches/ }).isChecked())
		await page.getByRole("radio", { name: /Centimetres/ }).click();
	await page.locator("label").filter({ hasText: "Inches" }).click();
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect(page.locator("div[role=status]")).toHaveText("Saved");
	await page.reload();
	await expect(page.locator("div[role=status]")).toHaveText("Saved: Inches");
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByLabel("Password")).toBeVisible();
});
test("desktop reopen and metric save", async ({ page }) => {
	await login(page);
	await expect(page.locator("div[role=status]")).toHaveText("Saved: Inches");
	await page.getByRole("radio", { name: /Inches/ }).focus();
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("radio", { name: /Centimetres/ })).toBeChecked();
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect(page.locator("div[role=status]")).toHaveText("Saved");
	await page.reload();
	await expect(page.locator("div[role=status]")).toHaveText(
		"Saved: Centimetres",
	);
});
test("lost reply, stale tab and logout", async ({ page, context }) => {
	await login(page);
	const other = await context.newPage();
	await other.goto("/settings");
	await expect(other.getByRole("heading", { name: "Settings" })).toBeVisible();
	const target = (await page.getByRole("radio", { name: /Inches/ }).isChecked())
		? "Centimetres"
		: "Inches";
	for (const tab of [page, other])
		await tab.locator("label").filter({ hasText: target }).click();
	await page.route(
		"**/_serverFn/**",
		async (route) => {
			if (route.request().method() !== "POST") return route.continue();
			await route.fetch();
			await route.abort();
		},
		{ times: 1 },
	);
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect(page.getByText("Save not confirmed")).toBeVisible();
	await page.getByText("Retry save").click();
	await expect(page.locator("div[role=status]")).toHaveText("Saved");
	await other.getByRole("button", { name: "Save", exact: true }).click();
	await expect(other.getByText(/Changed elsewhere/)).toBeVisible();
	await other.getByText("Use saved choice").click();
	await page.getByText("Sign out").click();
	for (const tab of [page, other])
		await expect(tab.getByLabel("Password")).toBeVisible();
	await other.goBack();
	await expect(other.getByText("Measurement units")).toHaveCount(0);
});
test("responsive controls, offline fallback and private cache", async ({
	page,
	context,
}) => {
	await login(page);
	await expect(
		page.getByRole("heading", { name: "Active sessions" }),
	).toBeVisible();
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 720 });
		// Wait for the new navigation variant before enumerating its controls.
		await expect(
			page
				.getByRole("navigation")
				.getByRole("button", { name: "Collapse sidebar" }),
		).toHaveCount(width >= 768 ? 1 : 0);
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBeLessThanOrEqual(width);
		const sizes = await page.locator("button,.choice").evaluateAll((nodes) =>
			nodes.map((node) => {
				const box = node.getBoundingClientRect();
				return Math.min(box.height, box.width);
			}),
		);
		expect(Math.min(...sizes)).toBeGreaterThanOrEqual(48);
	}
	await page.emulateMedia({ forcedColors: "active" });
	await page.reload();
	await expect(page.getByText("Measurement units")).toBeVisible();
	await page.keyboard.press("Tab");
	await expect(page.getByText("Sign out")).toBeFocused();
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await page.reload();
	await expect(page.getByText("Measurement units")).toBeVisible();
	expect(
		await page.evaluate(async () =>
			Promise.all(
				(await caches.keys()).map(async (k) =>
					(await (await caches.open(k)).keys()).map(
						(r) => new URL(r.url).pathname,
					),
				),
			),
		),
	).toEqual([["/offline.html"]]);
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByText("Retry")).toBeVisible();
	await expect(page.getByText("Measurement units")).toHaveCount(0);
	await context.setOffline(false);
	await page.getByText("Retry").click();
	await expect(page.getByText("Measurement units")).toBeVisible();
});
test("registration and origin checks", async ({ request, baseURL }) => {
	for (const headers of [{}, { Origin: "https://invalid.example" }]) {
		expect(
			(
				await request.post("/api/auth/sign-in/email", { headers, data: {} })
			).status(),
		).toBe(403);
	}
	expect(
		(
			await request.post("/api/auth/sign-up/email", {
				headers: { Origin: baseURL! },
				data: {},
			})
		).status(),
	).toBe(400);
});
test("wrong credentials and account throttle", async ({ request, baseURL }) => {
	const email = crypto.randomUUID() + "@example.test";
	for (let i = 0; i < 13; i++) {
		const r = await request.post("/api/auth/sign-in/email", {
			headers: { Origin: baseURL!, "X-Forwarded-For": "192.0.2." + i },
			data: { email, password: "synthetic-wrong" },
		});
		expect(r.status()).toBe(i === 12 ? 429 : 401);
		expect(await r.json()).toEqual({ message: "Sign-in unavailable" });
	}
});
test("revoked cookie and sign-out recovery", async ({ page, context }) => {
	await login(page);
	const cookie = (await context.cookies()).find((c) =>
		c.name.includes("session_token"),
	);
	expect(
		cookie?.secure &&
			cookie.httpOnly &&
			cookie.sameSite === "Lax" &&
			cookie.path === "/",
	).toBeTruthy();
	await page.route("**/api/auth/sign-out", (r) => r.abort(), { times: 1 });
	await page.getByText("Sign out").click();
	await expect(page.getByText("Sign-out not confirmed.")).toBeVisible();
	await expect(page.getByText("Measurement units")).toHaveCount(0);
	await page.getByText("Retry sign-out").click();
	await expect(page.getByLabel("Password")).toBeVisible();
	await context.addCookies([cookie!]);
	await page.reload();
	await expect(page.getByLabel("Password")).toBeVisible();
});
test("reload reconciles an opaque pending ID without submitting again", async ({
	page,
}) => {
	await login(page);
	const target = (await page.getByRole("radio", { name: /Inches/ }).isChecked())
		? "Centimetres"
		: "Inches";
	await page.locator("label").filter({ hasText: target }).click();
	await page.route(
		"**/_serverFn/**",
		async (route) => {
			await route.fetch();
			await new Promise((resolve) => setTimeout(resolve, 400));
			await route.abort();
		},
		{ times: 1 },
	);
	await page.getByText("Save", { exact: true }).click();
	await expect(page.locator("button[type=submit]")).toBeDisabled();
	await expect(page.getByText("Save not confirmed")).toBeVisible();
	expect(
		await page.evaluate(() => sessionStorage.getItem("pending-unit")),
	).toMatch(/^[a-f0-9-]{36}$/);
	let posts = 0;
	page.on("request", (r) => {
		if (r.method() === "POST") posts++;
	});
	await page.reload();
	await expect(page.getByText("Check save")).toBeVisible();
	expect(posts).toBe(0);
	await page.getByText("Check save").click();
	await expect(page.locator("div[role=status]")).toHaveText("Saved");
	expect(posts).toBe(1);
});

test("double text size on the narrowest phone", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await login(page);
	await page.addStyleTag({ content: "html { font-size: 200% }" });
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBe(320);
	await page.getByText("Sign out").click();
	await expect(page.getByLabel("Password")).toBeVisible();
	await page.addStyleTag({ content: "html { font-size: 200% }" });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
});
