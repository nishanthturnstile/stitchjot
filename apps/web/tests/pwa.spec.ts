import { expect, test, type Page } from "@playwright/test";

const launchPath = async (page: Page) => {
	const response = await page.request.get("/manifest.webmanifest");
	const { start_url, id, display } = await response.json();
	expect({ start_url, id, display }).toEqual({
		start_url: "/", id: "/settings", display: "standalone",
	});
	return start_url as string;
};

const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();

async function startStudio(page: Page, stamp: string, name: string) {
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(stamp + "@example.test");
	await page.getByLabel("Password").fill(stamp);
	await click(page, "Create account");
	await page.getByLabel("Your name").fill(name);
	await page.getByLabel("Studio or shop name").fill(name + " Studio");
	await click(page, "Continue");
}

async function finishStudio(page: Page) {
	await page.getByRole("radio", { name: /Inches/ }).click();
	await click(page, "Open dashboard");
	await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
}

test("T020 private launch resumes onboarding and masks earlier history across account changes", async ({ page, context }) => {
	const original = "Synthetic Owner One";
	const start = await launchPath(page);
	const entry = await page.goto(start);
	expect(entry?.headers()["cache-control"]).toContain("no-store");
	await expect(page.getByLabel("Password")).toBeVisible();
	await startStudio(page, crypto.randomUUID(), original);
	await expect(page.getByText("Step 2 of 2")).toBeVisible();
	await page.goto(start);
	await expect(page.getByText("Step 2 of 2")).toBeVisible();
	await finishStudio(page);
	await page.goto(start);
	await expect(page.getByRole("heading", { name: new RegExp(original) })).toBeVisible();
	await page.getByRole("navigation").getByRole("link", { name: "Clients", exact: true }).click();
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill("T020 Private History");
	await page.getByLabel("Phone (required)").fill("555 2040");
	await click(page, "Save contact");
	const privateProfile = page.getByRole("heading", { name: "For T020 Private History" });
	await expect(privateProfile).toBeVisible();
	const savedLink = page.url();
	const stored = await page.evaluate(() =>
		JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
	);
	expect(stored).not.toMatch(/T020 Private History|555\s?2040/);
	const tab = await context.newPage();
	await tab.goto(start);
	await expect(tab.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
	await click(tab, "Sign out");
	await expect(page.getByLabel("Password")).toBeVisible();
	await page.goBack();
	await expect(page.getByLabel("Password")).toBeVisible();
	await expect(privateProfile).toHaveCount(0);
	await startStudio(tab, crypto.randomUUID(), "Synthetic Owner Two");
	await finishStudio(tab);
	await page.addInitScript((target) => {
		if (location.href !== target) return;
		const send = window.fetch.bind(window);
		const access = new Promise<void>((resolve) =>
			window.addEventListener("test:allow-access", () => resolve(), { once: true }),
		);
		window.fetch = async (input, init) => {
			const url = input instanceof Request ? input.url : input.toString();
			if (url.includes("/_serverFn/")) {
				document.documentElement.dataset.waitingForAccess = "";
				await access;
			}
			return send(input, init);
		};
	}, savedLink);
	try {
		await page.goto(savedLink, { waitUntil: "domcontentloaded" });
		await page.locator("html[data-waiting-for-access]").waitFor({ state: "attached" });
		await expect(privateProfile).toBeHidden();
		await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden();
	} finally {
		await page.evaluate(() => window.dispatchEvent(new Event("test:allow-access")));
	}
	await expect(page.getByRole("heading", { name: "Couldn’t open this wearer." })).toBeVisible();
	await expect(privateProfile).toHaveCount(0);
	await page.goto(start);
	await expect(page.getByRole("heading", { name: /Synthetic Owner Two/ })).toBeVisible();
	await tab.close();
});

test("T020 cold offline launch and saved links use the public retry page only", async ({ page, context }) => {
	const start = await launchPath(page);
	await startStudio(page, crypto.randomUUID(), "Offline Owner");
	await finishStudio(page);
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await page.reload();
	await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
	expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
	await context.setOffline(true);
	try {
		for (const url of [start, "/orders/?focus=payments"]) {
			await page.goto(url);
			await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
			await expect(page.getByText("Offline Owner")).toHaveCount(0);
		}
	} finally {
		await context.setOffline(false);
	}
	await click(page, "Retry");
	await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
	const paths = await page.evaluate(async () =>
		(await Promise.all((await caches.keys()).map(async (key) =>
			(await (await caches.open(key)).keys()).map((entry) => new URL(entry.url).pathname),
		))).flat(),
	);
	expect(paths).toEqual(["/offline.html"]);
});
