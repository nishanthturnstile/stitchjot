import { test, expect, type Page } from "@playwright/test";
const synthetic = () => ({
	email: crypto.randomUUID() + "@example.test",
	password: crypto.randomUUID(),
});
async function enter(
	page: Page,
	data: ReturnType<typeof synthetic>,
	signup = false,
) {
	await page.goto(signup ? "/sign-up" : "/sign-in");
	await page.getByLabel("Email").fill(data.email);
	await page.getByLabel("Password").fill(data.password);
	await page
		.getByRole("button", { name: signup ? "Create account" : "Sign in" })
		.click();
}
test("two-step studio, retry, resume and returning owner", async ({
	page,
	context,
}) => {
	const owner = synthetic();
	await page.setViewportSize({ width: 390, height: 800 });
	await enter(page, owner, true);
	await expect(page).toHaveURL(/onboarding$/);
	await page.goto("/dashboard");
	await expect(page.getByText("Step 1 of 2")).toBeVisible();
	await page.getByText("Continue", { exact: true }).click();
	await expect(page.getByText(/Enter a studio name/)).toBeVisible();
	await page.getByLabel("Your name").fill("Mira");
	await page.getByLabel("Studio or shop name").fill("Blue Thread");
	await page.route(
		"**/_serverFn/**",
		async (r) => {
			await r.fetch();
			await r.abort();
		},
		{ times: 1 },
	);
	await page.getByText("Continue", { exact: true }).click();
	await page.getByText("Retry save").click();
	await expect(page.getByText("Step 2 of 2")).toBeVisible();
	await page.reload();
	await page.getByRole("button", { name: "Back" }).click();
	await expect(page.getByLabel("Your name")).toHaveValue("Mira");
	await page.getByText("Continue", { exact: true }).click();
	await page.getByText("Sign out").click();
	await expect(page.getByLabel("Password")).toBeVisible();
	await enter(page, { ...owner, email: owner.email.toUpperCase() });
	await expect(page.getByText("Step 2 of 2")).toBeVisible();
	await page.getByText("Open dashboard").click();
	await expect(page.getByText("Choose a measurement unit.")).toBeVisible();
	await page.getByRole("radio", { name: /Centimetres/ }).click();
	await page.getByText("Open dashboard").click();
	await expect(page).toHaveURL(/dashboard$/);
	await expect(page.getByText("Blue Thread")).toBeVisible();
	const nav = page.getByRole("navigation");
	for (const [width, height, side] of [
		[320, 640, false],
		[390, 844, false],
		[844, 390, false],
		[744, 1133, true],
		[768, 1024, true],
		[1024, 768, true],
		[1440, 900, true],
	] as const) {
		await page.setViewportSize({ width, height });
		const toggle = nav.getByRole("button", { name: "Collapse sidebar" });
		if (side) await expect(toggle).toBeVisible();
		else await expect(nav).toHaveClass("workspace-nav");
		const box = (await nav.boundingBox())!;
		if (side) {
			expect(box.x).toBe(0);
			expect(box.height).toBe(height);
			expect(box.width).toBeLessThan(260);
		} else {
			expect(box.y + box.height).toBe(height);
			expect(box.width).toBe(width);
		}
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(width);
	}
	const original = await nav.elementHandle();
	const collapse = nav.getByRole("button", { name: "Collapse sidebar" });
	await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	await collapse.click();
	await expect(nav).toHaveAttribute("data-state", "collapsed");
	expect((await nav.boundingBox())!.width).toBe(80);
	for (const target of await nav.locator("button,a").all()) {
		const box = await target.boundingBox();
		expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(48);
	}
	const studio = nav.getByRole("link", { name: "Studio", exact: true });
	await studio.hover();
	await expect(page.getByRole("tooltip")).toHaveText("Studio");
	await studio.click();
	await expect(studio).toHaveAttribute("aria-current", "page");
	await expect(nav).toHaveAttribute("data-state", "collapsed");
	await page.keyboard.press("Control+b");
	await expect(collapse).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByLabel("Studio or shop name")).toBeVisible();
	let calls = 0;
	page.on("request", (r) => {
		if (r.url().includes("_serverFn")) calls++;
	});
	await page.getByLabel("Studio or shop name").fill("Green Thread");
	await page.keyboard.press("Control+b");
	await expect(collapse).toHaveAttribute("aria-expanded", "true");
	await collapse.click();
	await expect(page.getByLabel("Studio or shop name")).toHaveValue(
		"Green Thread",
	);
	await nav.getByRole("button", { name: "Expand sidebar" }).click();
	expect(calls).toBe(0);
	expect(await original.evaluate((el) => el.isConnected)).toBe(true);
	await page.getByText("Save changes").click();
	await expect(page.getByText("Saved", { exact: true })).toBeVisible();
	await nav.getByText("Dashboard").click();
	await expect(page.getByText("Green Thread")).toBeVisible();
	await page.getByText("Sign out").click();
	await expect(page.getByLabel("Password")).toBeVisible();
	await page.goBack();
	await expect(page.getByText("Green Thread")).toHaveCount(0);
	await enter(page, owner);
	await expect(page.getByText("Welcome, Mira")).toBeVisible();
	await page.goto("/onboarding");
	await expect(page).toHaveURL(/dashboard$/);
	await context.clearCookies();
	await page.reload();
	await expect(page.getByLabel("Password")).toBeVisible();
	await enter(page, synthetic(), true);
	await expect(page.getByLabel("Your name")).toHaveValue("");
	await expect(page.getByLabel("Studio or shop name")).toHaveValue("");
});
test("email uniqueness handles races, rejects forged setup and does not replace credentials", async ({
	request,
	baseURL,
}) => {
	const owner = synthetic();
	const url = "/api/auth/sign-up/email";
	const headers = { Origin: baseURL! };
	for (const data of [
		{ ...owner, workspace: crypto.randomUUID() },
		{ ...owner, password: "short" },
		{ ...owner, email: "bad" },
	])
		expect((await request.post(url, { data, headers })).status()).toBe(400);
	expect((await request.post(url, { data: owner })).status()).toBe(403);
	const responses = await Promise.all(
		[owner.email, " " + owner.email.toUpperCase() + " "].map((email) =>
			request.post(url, { headers, data: { ...owner, email } }),
		),
	);
	expect(responses.filter((r) => r.ok())).toHaveLength(1);
	expect(responses.find((r) => !r.ok())?.status()).toBe(409);
	expect(
		(
			await request.post(url, {
				headers,
				data: { ...owner, password: crypto.randomUUID() },
			})
		).status(),
	).toBe(409);
	expect(
		(
			await request.post("/api/auth/sign-in/email", { headers, data: owner })
		).ok(),
	).toBe(true);
});
