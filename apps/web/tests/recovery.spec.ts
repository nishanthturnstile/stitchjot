import { expect, test, type Page } from "@playwright/test";

// Never let a missed assertion put a printable sheet in a failure snapshot.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
async function enter(
	page: Page,
	email: string,
	password: string,
	signup = false,
) {
	await page.goto(signup ? "/sign-up" : "/sign-in");
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password", { exact: true }).fill(password);
	await button(page, signup ? "Create account" : "Sign in").click();
}
async function studio(page: Page) {
	const email = crypto.randomUUID() + "@example.test",
		password = crypto.randomUUID();
	await enter(page, email, password, true);
	await page.getByLabel("Your name").fill("Test Owner");
	await page.getByLabel("Studio or shop name").fill("Blue Studio");
	await button(page, "Continue").click();
	await page.getByRole("radio", { name: /Centimetres/ }).click();
	await button(page, "Open dashboard").click();
	await page.getByRole("navigation").getByText("Settings").click();
	await expect(page.getByText(/No active codes/)).toBeVisible();
	return { email, password };
}
async function confirm(page: Page, label: string, password: string) {
	await button(page, label).click();
	const field = page.getByLabel("Current password");
	await expect(field).toBeFocused();
	await field.fill(password);
	await button(page, label).click();
}
async function resetForm(
	page: Page,
	email: string,
	code: string,
	password: string,
) {
	await page.goto("/sign-in");
	await button(page, "Forgot password?").click();
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Recovery code", { exact: true }).fill(code);
	await page.getByLabel("New password", { exact: true }).fill(password);
	await page.getByLabel("Confirm new password").fill(password);
	await button(page, "Reset password").click();
}
const generate = "Generate recovery codes",
	replace = "Replace recovery codes";

test("R01–R05, R08, R14 printable sheet, recovery and revoked history", async ({
	page,
	browser,
	browserName,
}) => {
	const owner = await studio(page);
	for (const width of [320, 390, 744, 820, 1280]) {
		await page.setViewportSize({ width, height: 800 });
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	}
	await button(page, generate).click();
	await page.keyboard.press("Escape");
	await expect(button(page, generate)).toBeFocused();
	const post = page.waitForRequest(
		(r) => r.method() === "POST" && r.url().includes("/_serverFn/"),
	);
	await confirm(page, generate, owner.password);
	const request = await post;
	const api = await browser.newContext({ ignoreHTTPSErrors: true });
	try {
		const origin = new URL(page.url()).origin;
		const headers = {
			"Content-Type": "application/json",
			"sec-fetch-site": "same-origin",
			"x-tsr-serverfn": "true",
			Origin: origin,
		};
		const data = request.postDataBuffer();
		if (!data) throw Error("Expected POST body");
		const denied = await api.request.post(request.url(), { headers, data });
		expect(await denied.text()).toContain("denied");
		const forged = await api.request.post(request.url(), {
			headers: { ...headers, Origin: "https://invalid.example" },
			data,
		});
		expect(forged.status()).toBe(403);
	} finally {
		await api.close();
	}
	const rows = page.locator(".print-codes code");
	await expect(rows).toHaveCount(8);
	const old = await rows.first().innerText();
	expect(
		await page.evaluate(
			(v) =>
				JSON.stringify([
					localStorage,
					sessionStorage,
					location.href,
					document.title,
				]).includes(v),
			old,
		),
	).toBe(false);
	// A shortcut must not expose unverified codes. Exercise the real
	// check before substituting the system print dialog.
	await page.emulateMedia({ media: "print" });
	await expect(page.locator(".print-codes")).toBeHidden();
	await page.emulateMedia({ media: "screen" });
	await page.evaluate(() => {
		window.print = () => {
			window.dispatchEvent(new Event("beforeprint"));
		};
	});
	await button(page, "Print or save as PDF").click();
	await expect(page.locator('[data-print-ready="true"]')).toHaveCount(1);
	await page.emulateMedia({ media: "print" });
	await expect(page.locator(".print-codes")).toBeVisible();
	await expect(page.getByRole("navigation")).toHaveCount(0);
	await expect(page.getByText("Measurement units")).not.toBeVisible();
	if (browserName === "chromium")
		expect((await page.pdf({ format: "A4" })).byteLength).toBeGreaterThan(1000);
	await page.emulateMedia({ media: "screen" });
	await page.reload();
	await expect(page.getByText(/8 unused codes/)).toBeVisible();
	await expect(rows).toHaveCount(0);
	await expect(page.getByText(/previous request created/)).toBeVisible();
	await confirm(page, replace, owner.password);
	await expect(rows).toHaveCount(8);
	const fresh = await rows.first().innerText();
	await button(page, "Close and hide codes").click();
	await expect(rows).toHaveCount(0);
	await page
		.getByRole("navigation")
		.getByText("Studio", { exact: true })
		.click();
	await expect(page).toHaveURL(/studio$/);
	const other = await browser.newPage({
		baseURL: process.env.APP_ORIGIN ?? "http://localhost:3000",
		ignoreHTTPSErrors: true,
	});
	try {
		const updated = crypto.randomUUID();
		await resetForm(other, owner.email, old, updated);
		await expect(other.getByText(/Couldn’t reset/)).toBeVisible();
		await resetForm(other, owner.email, fresh, updated);
		await expect(other.getByText("Password changed")).toBeVisible();
		await expect(other.locator(".print-codes code")).toHaveCount(8);
		await page.goBack();
		await expect(page.getByLabel("Email")).toBeVisible();
		await expect(page.getByText("Measurement units")).toHaveCount(0);
		await page.goForward();
		await expect(page.getByText("Blue Studio")).toHaveCount(0);
		await page.goto("/settings");
		await expect(page.getByLabel("Email")).toBeVisible();
		await button(other, "Return to sign in").click();
		await resetForm(other, owner.email, fresh, updated);
		await expect(other.getByText(/Couldn’t reset/)).toBeVisible();
		await enter(other, owner.email, owner.password);
		await expect(other.getByText(/Couldn’t sign in/)).toBeVisible();
		await enter(other, owner.email, updated);
		await other.getByRole("navigation").getByText("Settings").click();
		await expect(other.getByText("Saved: Centimetres")).toBeVisible();
		await expect(other.getByText(/8 unused codes/)).toBeVisible();
	} finally {
		await other.close();
	}
});
test("R06–R08 remove one then all others, revoke on resume, deny direct read", async ({
	page,
	browser,
	request,
}) => {
	const owner = await studio(page);
	const options = {
		baseURL: process.env.APP_ORIGIN ?? "http://localhost:3000",
		ignoreHTTPSErrors: true,
	};
	const one = await browser.newPage(options),
		two = await browser.newPage(options);
	try {
		for (const p of [one, two]) {
			await enter(p, owner.email, owner.password);
			await expect(p.getByRole("navigation")).toBeVisible();
		}
		const pending = page.waitForResponse((r) =>
			r.url().includes("/_serverFn/"),
		);
		await button(page, "Refresh list").click();
		const response = await pending;
		expect(response.headers()["cache-control"]).toContain("no-store");
		expect((await response.text()).includes('"token"')).toBe(false);
		const anon = await request.get(response.url(), {
			headers: { "sec-fetch-site": "same-origin", "x-tsr-serverfn": "true" },
		});
		expect(await anon.text()).toContain("denied");
		await expect(page.locator(".security li")).toHaveCount(3);
		await page.getByRole("button", { name: /End session 1/ }).click();
		await page.getByLabel("Current password").fill(owner.password);
		await button(page, "End this session").click();
		await expect(page.locator(".security li")).toHaveCount(2);
		await confirm(page, "End all other sessions", owner.password);
		await expect(page.locator(".security li")).toHaveCount(1);
		await expect(page.getByText(/This session/)).toBeVisible();
		for (const p of [one, two]) {
			await p.evaluate(() =>
				document.dispatchEvent(new Event("visibilitychange")),
			);
			await expect(p.getByLabel("Email")).toBeVisible();
		}
		await page.reload();
		await expect(page.getByText("Saved: Centimetres")).toBeVisible();
	} finally {
		await one.close();
		await two.close();
	}
});
// WebKit's worker owns the request before Playwright can drop its reply.
// Keep worker coverage in the other journeys and isolate only this fault.
test.describe("network interruption", () => {
	test.use({ serviceWorkers: "block" });
	test("R09 lost reset acknowledgement leaves only the new password usable", async ({
		page,
	}) => {
		const owner = await studio(page);
		await confirm(page, generate, owner.password);
		const code = await page.locator(".print-codes code").first().innerText();
		await button(page, "Close and hide codes").click();
		await button(page, "Sign out").click();
		await expect(page.getByLabel("Email")).toBeVisible();
		const password = crypto.randomUUID();
		let posts = 0;
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().method() !== "POST") return route.continue();
			posts++;
			await route.fetch();
			await route.abort();
		});
		await resetForm(page, owner.email, code, password);
		await expect(page.getByText(/Reset not confirmed/)).toBeVisible();
		expect(posts).toBe(1);
		await page.unroute("**/_serverFn/**");
		await enter(page, owner.email, owner.password);
		await expect(page.getByText(/Couldn’t sign in/)).toBeVisible();
		await enter(page, owner.email, password);
		await page.getByRole("navigation").getByText("Settings").click();
		await expect(button(page, replace)).toBeVisible();
		await expect(page.locator(".print-codes")).toHaveCount(0);
	});
	test("R09 dropped disclosure never reappears or auto-replays", async ({
		page,
	}) => {
		const owner = await studio(page);
		let posts = 0;
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().method() !== "POST") return route.continue();
			posts++;
			await route.fetch();
			await route.abort();
		});
		await confirm(page, generate, owner.password);
		await expect(page.getByText(/Change not confirmed/)).toBeVisible();
		await expect(page.getByText(/8 unused codes/)).toBeVisible();
		await page.reload();
		await expect(button(page, replace)).toBeVisible();
		await expect(page.locator(".print-codes")).toHaveCount(0);
		expect(posts).toBe(1);
	});
});
test("R05 wrong code and unknown address get identical errors, account limit applies", async ({
	page,
}) => {
	const { email } = await studio(page);
	await button(page, "Sign out").click();
	await expect(page.getByLabel("Email")).toBeVisible();
	for (let i = 0; i < 8; i++) {
		await resetForm(
			page,
			i === 0 ? crypto.randomUUID() + "@example.test" : email,
			"0".repeat(32),
			crypto.randomUUID(),
		);
		await expect(
			page.getByText(i === 7 ? /Too many attempts/ : /Couldn’t reset/),
		).toBeVisible();
	}
});

async function background(page: Page) {
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			value: true,
			configurable: true,
		});
		document.dispatchEvent(new Event("visibilitychange"));
		Reflect.deleteProperty(document, "hidden");
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(page.locator(".print-codes")).toHaveCount(0);
	await expect(page.getByText(/Codes hidden for privacy/)).toBeVisible();
}
test("R16 background clears Settings and signed-out disclosure; idle closes the sheet", async ({
	page,
}) => {
	await page.clock.install();
	const owner = await studio(page);
	await confirm(page, generate, owner.password);
	await expect(page.locator(".print-codes")).toBeVisible();
	await background(page);
	await confirm(page, replace, owner.password);
	await expect(page.locator(".print-codes")).toBeVisible();
	await page.clock.fastForward(121000);
	await expect(page.locator(".print-codes")).toHaveCount(0);
	await confirm(page, replace, owner.password);
	const code = await page.locator(".print-codes code").first().innerText();
	await button(page, "Close and hide codes").click();
	await button(page, "Sign out").click();
	await expect(page.getByLabel("Email")).toBeVisible();
	await resetForm(page, owner.email, code, crypto.randomUUID());
	await expect(page.locator(".print-codes")).toBeVisible();
	await background(page);
	await expect(button(page, "Sign in")).toBeVisible();
});
test("R17 replacement on a second device blocks printing the first sheet", async ({
	page,
	browser,
}) => {
	const owner = await studio(page);
	await confirm(page, generate, owner.password);
	await expect(page.locator(".print-codes")).toBeVisible();
	const second = await browser.newPage({
		baseURL: process.env.APP_ORIGIN ?? "http://localhost:3000",
		ignoreHTTPSErrors: true,
	});
	try {
		await enter(second, owner.email, owner.password);
		await second.getByRole("navigation").getByText("Settings").click();
		await confirm(second, replace, owner.password);
		await expect(second.locator(".print-codes")).toBeVisible();
		await page.evaluate(() => {
			window.print = () => {
				document.body.dataset.printed = "yes";
			};
		});
		await button(page, "Print or save as PDF").click();
		await expect(page.getByText(/no longer active/)).toBeVisible();
		await expect(page.locator(".print-codes")).toHaveCount(0);
		expect(await page.locator("body").getAttribute("data-printed")).toBeNull();
	} finally {
		await second.close();
	}
});
test.describe("unreliable connection", () => {
	test.use({ serviceWorkers: "block" });
	test("R18 interrupted replacement reconciles a receipt across reload without redisclosure", async ({
		page,
	}) => {
		const owner = await studio(page);
		await confirm(page, generate, owner.password);
		await button(page, "Close and hide codes").click();
		let posts = 0;
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().method() !== "POST") return route.continue();
			posts++;
			await route.fetch();
			await route.abort();
		});
		await confirm(page, replace, owner.password);
		await expect(page.getByText(/Change not confirmed/)).toBeVisible();
		await page.reload();
		await expect(page.getByText(/previous request created/)).toBeVisible();
		await expect(page.getByText(/8 unused codes/)).toBeVisible();
		await expect(page.locator(".print-codes")).toHaveCount(0);
		expect(
			await page.evaluate(() => sessionStorage.getItem("pending-recovery")),
		).toMatch(/^[a-f0-9-]{36}$/);
		expect(posts).toBe(1);
	});
	test("R19 Back and Forward recheck once and recover from an unavailable layout", async ({
		page,
	}) => {
		await studio(page);
		await page
			.getByRole("navigation")
			.getByText("Studio", { exact: true })
			.click();
		await expect(page.getByLabel("Your name")).toBeVisible();
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let reads = 0;
		await page.route("**/_serverFn/**", async (route) => {
			reads++;
			await gate;
			await route.continue();
		});
		const request = page.waitForRequest((r) => r.url().includes("/_serverFn/"));
		await page.evaluate(() => history.back());
		await request;
		await expect(page.getByLabel("Your name")).not.toBeVisible();
		expect(reads).toBe(1);
		release();
		await expect(page.getByText(/No active codes/)).toBeVisible();
		await page.unroute("**/_serverFn/**");
		await page.route("**/_serverFn/**", (route) => route.abort(), { times: 1 });
		await page.evaluate(() => history.forward());
		await expect(page.getByText("Couldn’t open your workspace.")).toBeVisible();
		await button(page, "Retry").click();
		await expect(page.getByLabel("Your name")).toBeVisible();
	});
});
