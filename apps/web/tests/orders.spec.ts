import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();
const link = (page: Page, name: string) =>
	page.getByRole("link", { name, exact: true }).click();
async function family(page: Page) {
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.test");
	await page.getByLabel("Password").fill(crypto.randomUUID());
	await click(page, "Create account");
	await page.getByLabel("Your name").fill("Test tailor");
	await page.getByLabel("Studio or shop name").fill("Test studio");
	await click(page, "Continue");
	await page.getByRole("radio", { name: /Inches/ }).click();
	await click(page, "Open dashboard");
	await link(page, "Clients");
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill("Meena");
	await page.getByLabel("Phone (required)").fill("555 4321");
	await click(page, "Save contact");
	await click(page, "Add wearer");
	await page.getByLabel("Name (required)").fill("Priya");
	await click(page, "Save wearer");
	await expect(
		page.getByRole("heading", { level: 1, name: "For Priya" }),
	).toBeVisible();
}
async function optional(page: Page) {
	const trigger = page.getByRole("button", { name: "Design, fit and notes" });
	if ((await trigger.getAttribute("aria-expanded")) !== "true")
		await trigger.click();
}
async function dates(page: Page, job: string) {
	await page.getByLabel("Garment or service").selectOption(job);
	await page.getByLabel("Booking date").fill("2026-12-25");
	await page.getByLabel("Delivery date").fill("2027-01-03");
}
async function layout(page: Page) {
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 800 });
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(width);
	}
}
test("B04: Orders → partial draft → review churidar, wearer history and hold", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await family(page);
	await link(page, "Orders");
	await expect(page.getByText("No orders yet.")).toBeVisible();
	await link(page, "New order");
	await click(page, "Review booking");
	await expect(page.locator('[data-slot="alert"]')).toBeFocused();
	await page.getByLabel("Garment or service").selectOption("Churidar");
	await click(page, "Save draft");
	await expect(
		page.getByRole("heading", { level: 1, name: "Churidar", exact: true }),
	).toBeVisible();
	await page.reload();
	await expect(page.getByText(/Not booked\./)).toBeVisible();
	await click(page, "Edit draft");
	await click(page, "Choose contact");
	const search = page.getByRole("combobox", { name: "Search name or phone" });
	await expect(search).toBeFocused();
	await search.fill("43 21");
	await expect(page.getByRole("option")).toHaveCount(2);
	await search.press("ArrowDown");
	await search.press("ArrowDown");
	await search.press("Enter");
	await expect(
		page.getByLabel("Wearer", { exact: true }).locator("option:checked"),
	).toHaveText("Priya");
	await dates(page, "Churidar");
	await page.getByLabel("Trial date").fill("2027-01-05");
	await click(page, "Review booking");
	await expect(page.locator('[data-slot="alert"]')).toContainText(
		"between booking and delivery",
	);
	await page.getByLabel("Trial date").fill("2027-01-02");
	await optional(page);
	for (const [field, value] of Object.entries({
		Occasion: "Festival",
		Design: "Gathered",
		Fit: "Comfortable",
		"Cloth source": "Customer",
		Instructions: "Call first",
		"Private notes": "Private note",
	}))
		await page.getByLabel(field, { exact: true }).fill(value);
	await layout(page);
	await click(page, "Save draft");
	await click(page, "Orders");
	await click(page, "Booked");
	await expect(page.getByText("No matching orders.")).toBeVisible();
	await click(page, "Drafts");
	await page.getByRole("link", { name: /Churidar for Priya/ }).click();
	await click(page, "Edit draft");
	await expect(page.getByLabel("Private notes")).toHaveValue("Private note");
	await click(page, "Review booking");
	await expect(
		page.getByRole("heading", { level: 1, name: "Review booking" }),
	).toBeFocused();
	await click(page, "Keep editing");
	await click(page, "Review booking");
	await click(page, "Book order");
	await expect(
		page.getByText("Missing: measurements", { exact: true }).last(),
	).toBeVisible();
	await expect(page.locator("main")).not.toContainText("Straight pant");
	await click(page, "Put on hold");
	await click(page, "Confirm hold");
	await expect(page.getByLabel("Reason for hold")).toBeFocused();
	await page.getByLabel("Reason for hold").fill("Waiting for lining");
	await click(page, "Confirm hold");
	await click(page, "Edit details");
	await page.getByLabel("Instructions").fill("Call tomorrow");
	await click(page, "Save changes");
	await expect(
		page.getByRole("definition").filter({ hasText: "Call tomorrow" }),
	).toBeVisible();
	await page.reload();
	await expect(
		page.getByText("On hold · Waiting for lining", { exact: true }).last(),
	).toBeVisible();
	await expect(
		page.getByRole("definition").filter({ hasText: "Call tomorrow" }),
	).toBeVisible();
	await layout(page);
	await link(page, "Wearer profile");
	await expect(
		page.getByRole("link", { name: /Churidar for Priya.*On hold/ }),
	).toBeVisible();
	await click(page, "Meena");
	await expect(page.getByText("No work recorded for Meena yet.")).toBeVisible();
	await click(page, "Priya");
	await page.getByRole("link", { name: /Churidar for Priya/ }).click();
	await click(page, "Resume work");
	await expect(page.getByText("Resumed")).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: "Put on hold" })).toBeVisible();
	await expect(
		page.getByText("Placed on hold: Waiting for lining"),
	).toBeVisible();
	await expect(
		page.getByRole("definition").filter({ hasText: /3 Jan 2027/ }),
	).toBeVisible();
});
test("B05: profile booking reconciles lost reply, stale edits compare before replacing", async ({
	page,
	context,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Alteration");
	await optional(page);
	await page.getByLabel("Design").fill("HemBlue");
	await click(page, "Review booking");
	let sends = 0;
	await page.route("**/_serverFn/**", async (r) => {
		if (r.request().postData()?.includes("HemBlue")) {
			sends++;
			await r.fetch();
			await r.abort();
		} else await r.continue();
	});
	await click(page, "Book order");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	expect(
		await page.evaluate(() =>
			JSON.stringify([
				sessionStorage,
				localStorage,
				location.href,
				document.title,
			]),
		),
	).not.toContain("HemBlue");
	await page.reload();
	await click(page, "Check previous save");
	await expect(
		page.getByRole("heading", { level: 1, name: "Alteration for Priya" }),
	).toBeVisible();
	expect(sends).toBe(1);
	await page.unroute("**/_serverFn/**");
	const other = await context.newPage();
	await other.goto(page.url());
	await click(page, "Edit details");
	await page.getByLabel("Fit").fill("My edit");
	await click(other, "Edit details");
	await other.getByLabel("Fit").fill("Other edit");
	await click(other, "Save changes");
	await expect(other.getByText("Other edit")).toBeVisible();
	await click(page, "Save changes");
	await expect(page.getByText("Other edit")).toBeVisible();
	await expect(page.getByLabel("Fit")).toHaveValue("My edit");
	await click(page, "Confirm new changes");
	await expect(page.getByText("My edit")).toBeVisible();
	await click(page, "Orders");
	await expect(page.locator(".order-ledger li")).toHaveCount(1);
	await layout(page);
});
test("B06: private order photo, no automatic transfer and denied order link", async ({
	page,
	browser,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Add photo");
	await expect(page.locator("input[type=file]")).toHaveCount(0);
	await page.getByRole("checkbox").click();
	const picture = {
		name: "reference.png",
		mimeType: "image/png",
		buffer: await sharp({
			create: { width: 12, height: 10, channels: 3, background: "navy" },
		})
			.png()
			.toBuffer(),
	};

	const picker = page.locator("input[type=file]");
	await picker.setInputFiles(picture);
	await expect(page.getByAltText("Unsaved reference preview")).toBeVisible();
	await click(page, "Remove preview");
	await expect(picker).toBeFocused();
	await expect(page.getByAltText("Unsaved reference preview")).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Save photo" })).toHaveCount(0);
	await picker.setInputFiles(picture);
	await page.route(
		"**/api/attachments",
		async (r) => {
			await r.fetch();
			await r.abort();
		},
		{ times: 1 },
	);
	await click(page, "Save photo");
	await click(page, "Check and retry");
	const img = page.getByAltText("Private reference for Priya");
	await expect(img).toBeVisible();
	await page.reload();
	await expect(img).toHaveCount(1);
	const other = await browser.newPage();
	await other.goto(page.url());
	await expect(other.getByLabel("Email")).toBeVisible();
	await other.close();
	await click(page, "Edit details");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await click(page, "Save changes");
	await expect(
		page.getByRole("heading", { level: 1, name: "Saree fall for Meena" }),
	).toBeVisible();
	await expect(
		page.getByText("No reference photos for this job."),
	).toBeVisible();
});
test("B05–06: media down, retry the same interrupted request before commit", async ({
	page,
}) => {
	test.setTimeout(60000);
	test.skip(
		!process.env.SJ_DISPOSABLE ||
			!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation-"),
		"Disposable stacks only",
	);
	await family(page);
	try {
		execFileSync("docker", ["compose", "stop", "media"]);
		await link(page, "New order");
		await dates(page, "Saree fall");
		await click(page, "Review booking");
		const intents: string[] = [];
		await page.route("**/_serverFn/**", async (r) => {
			const data = r.request().postData();
			if (data?.includes("Saree fall")) {
				intents.push(data);
				if (intents.length === 1) {
					await r.abort();
					return;
				}
			}
			await r.continue();
		});
		await click(page, "Book order");
		await click(page, "Check and retry");
		await expect(
			page.getByRole("heading", { level: 1, name: "Saree fall for Priya" }),
		).toBeVisible();
		expect(intents).toHaveLength(2);
		expect(intents[0]).toEqual(intents[1]);
		await page.reload();
		await expect(
			page.getByRole("button", { name: "Put on hold" }),
		).toBeVisible();
		await click(page, "Add photo");
		await page.getByRole("checkbox").click();
		await page.locator("input[type=file]").setInputFiles({
			name: "synthetic.png",
			mimeType: "image/png",
			buffer: await sharp({
				create: { width: 12, height: 10, channels: 3, background: "navy" },
			})
				.png()
				.toBuffer(),
		});
		await click(page, "Save photo");
		await expect(
			page.getByText(/Photo save not confirmed. The order is still saved/),
		).toBeVisible();
		await expect(page.getByAltText("Unsaved reference preview")).toHaveCount(1);
		await expect(page.getByAltText("Private reference for Priya")).toHaveCount(
			0,
		);
		execFileSync("docker", ["compose", "start", "media"]);
		// The listener can accept requests before the private bucket can write.
		const probe = (...args: string[]) =>
			execFileSync(
				"docker",
				[
					"compose",
					"exec",
					"-T",
					"app",
					"bun",
					"src/server/media/check.ts",
					...args,
				],
				{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
			).trim();
		await expect
			.poll(
				() => {
					try {
						return probe(probe()) === "Verified and deleted";
					} catch {
						return false;
					}
				},
				{ timeout: 20000 },
			)
			.toBe(true);
		await click(page, "Check and retry");
		await expect(
			page.getByAltText("Private reference for Priya"),
		).toBeVisible();
		await page.reload();
		await expect(page.getByAltText("Private reference for Priya")).toHaveCount(
			1,
		);
		await expect(page.getByText("Promised delivery")).toBeVisible();
	} finally {
		execFileSync("docker", ["compose", "start", "media"]);
	}
});

test("B05: retry loading, stop interrupted draft, keep input and recover an offline launch", async ({
	page,
	context,
}) => {
	await family(page);
	let fail = true;
	await page.route("**/_serverFn/**", async (route) => {
		if (fail && route.request().postData()?.includes("list")) {
			fail = false;
			await route.abort();
		} else await route.continue();
	});
	await link(page, "Orders");
	await expect(page.getByText(/Couldn’t load orders/)).toBeVisible();
	await click(page, "Retry");
	await expect(page.getByText("No orders yet.")).toBeVisible();
	await link(page, "New order");
	await optional(page);
	await page.getByLabel("Design").fill("UnsentDraft");
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes("UnsentDraft"))
			await route.abort();
		else await route.fallback();
	});
	await click(page, "Save draft");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await click(page, "Stop attempt");
	await expect(page.getByText(/Attempt stopped/)).toBeVisible();
	await expect(page.getByLabel("Design")).toHaveValue("UnsentDraft");
	await page.unroute("**/_serverFn/**");
	await page.getByLabel("Design").fill("SavedDraft");
	await click(page, "Save draft");
	await expect(
		page.getByRole("definition").filter({ hasText: "SavedDraft" }),
	).toBeVisible();
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await page.reload();
	await expect(page.getByText("SavedDraft")).toBeVisible();
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByText("Retry")).toBeVisible();
	await expect(page.getByText("SavedDraft")).toHaveCount(0);
	await context.setOffline(false);
	await page.reload();
	await expect(page.getByText("SavedDraft")).toBeVisible();
});
test("B06: flagged wearer can book but cannot capture a photo", async ({
	page,
}) => {
	await family(page);
	await click(page, "Edit wearer");
	await page.getByRole("checkbox").click();
	await click(page, "Save wearer");
	await expect(page.getByText("Photos are blocked for minors.")).toBeVisible();
	await link(page, "New order");
	await dates(page, "Other garment");
	await page.getByLabel("Name of work").fill("Skirt");
	await click(page, "Review booking");
	await click(page, "Book order");
	await expect(
		page.getByRole("heading", { level: 1, name: "Skirt for Priya" }),
	).toBeVisible();
	await expect(page.getByText("Photos are blocked for minors.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Add photo" })).toHaveCount(0);
	await page.setViewportSize({ width: 320, height: 720 });
	await page.addStyleTag({ content: "html{font-size:200%}" });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
});

test("B09: search, return to result, review a saved draft and retain its proposed date", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await family(page);
	await link(page, "New order");
	await page.getByLabel("Garment or service").selectOption("Kurti");
	await click(page, "In 1 week");
	const date = await page.getByLabel("Delivery date").inputValue();
	expect(date).toMatch(/^\d{4}-\d\d-\d\d$/);
	await click(page, "Save draft");
	await expect(
		page.getByRole("heading", { level: 1, name: "Kurti for Priya" }),
	).toBeVisible();
	await click(page, "Orders");
	await click(page, "Drafts");
	const search = page.getByRole("textbox", { name: /Search orders/ });
	await search.fill("different");
	await expect(page.getByText("No matching orders.")).toBeVisible();
	await search.fill("43 21");
	const row = page.getByRole("link", { name: /Kurti for Priya/ });
	await expect(row).toBeVisible();
	expect(page.url()).not.toContain("43");
	await search.press("ArrowDown");
	await expect(row).toBeFocused();
	await page.keyboard.press("Enter");
	await click(page, "Orders");
	await expect(row).toBeFocused();
	await expect(search).toHaveValue("43 21");
	await expect(page.getByRole("button", { name: "Drafts" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await row.click();
	await click(page, "Review booking");
	await expect(
		page.getByRole("heading", { level: 1, name: "Review booking" }),
	).toBeFocused();
	await click(page, "Keep editing");
	await expect(page.getByLabel("Delivery date")).toHaveValue(date);
	await click(page, "Review booking");
	await click(page, "Book order");
	await expect(page.getByText("Promised delivery")).toBeVisible();
	await click(page, "Orders");
	await expect(page.getByText("No matching orders.")).toBeVisible();
	await click(page, "Clear filters");
	await expect(row).toBeVisible();
	await expect(search).toHaveValue("");
	await search.fill("Kurti");
	await expect(row).toBeVisible();
	await search.press("Escape");
	await expect(search).toHaveValue("");
	// Returning to a result below the fold must restore more than DOM focus.
	for (let i = 0; i < 5; i++) {
		await link(page, "New order");
		await page.getByLabel("Garment or service").selectOption("Saree fall");
		await click(page, "Save draft");
		await expect(
			page.getByRole("heading", { level: 1, name: "Saree fall" }),
		).toBeVisible();
		await click(page, "Orders");
	}
	await row.scrollIntoViewIfNeeded();
	await row.focus();
	await row.press("Enter");
	await expect(
		page.getByRole("heading", { level: 1, name: "Kurti for Priya" }),
	).toBeVisible();
	await click(page, "Orders");
	await expect(row).toBeFocused();
	await expect
		.poll(() =>
			row.evaluate((el) => {
				const rect = el.getBoundingClientRect();
				return (
					window.scrollY > 0 &&
					rect.top >= 0 &&
					rect.bottom <=
						document.querySelector("nav")!.getBoundingClientRect().top
				);
			}),
		)
		.toBe(true);
});
test("B10: sticky controls never hide focused fields, Escape and return preserve edits", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Kurti");
	await optional(page);
	const footer = page.locator(".job-actions");
	await expect(footer).toHaveCSS("position", "sticky");
	await expect(footer).toBeInViewport({ ratio: 0.99 });
	for (const id of [
		"delivery",
		"trial",
		"design",
		"fit",
		"instructions",
		"notes",
	]) {
		const field = page.locator("#job-" + id);
		await field.focus();
		if (id === "notes") await field.fill("Keep this edit");
		await expect
			.poll(() =>
				field.evaluate((el) => {
					const rect = el.getBoundingClientRect(),
						bar = document
							.querySelector(".job-actions")!
							.getBoundingClientRect();
					return rect.top >= 0 && rect.bottom <= bar.top - 4;
				}),
			)
			.toBe(true);
	}
	await click(page, "Change contact");
	await page.keyboard.press("Escape");
	await expect(
		page.getByRole("button", { name: "Change contact" }),
	).toBeFocused();
	await click(page, "Review booking");
	await page.keyboard.press("Escape");
	await expect(page.getByLabel("Private notes")).toHaveValue("Keep this edit");
	await page.setViewportSize({ width: 844, height: 390 });
	await expect(footer).toHaveCSS("position", "static");
	await page.setViewportSize({ width: 320, height: 720 });
	await expect(footer).toHaveCSS("position", "static");
	await page
		.getByRole("button", { name: "Save draft" })
		.scrollIntoViewIfNeeded();
	await expect(footer).toBeInViewport();
	await click(page, "Save draft");
	await expect(
		page.getByRole("definition").filter({ hasText: "Keep this edit" }),
	).toBeVisible();
});
test("B11: long names and custom work at 200% text wrap across entry, review, detail and ledger", async ({
	page,
}) => {
	await family(page);
	await click(page, "Edit wearer");
	const name = "Priya".repeat(19),
		work = "Handwork".repeat(12);
	await page.getByLabel("Name (required)").fill(name);
	await click(page, "Save wearer");
	await expect(
		page.getByRole("heading", { level: 1, name: "For " + name }),
	).toBeVisible();
	await link(page, "New order");
	await dates(page, "Other service");
	await page.getByLabel("Name of work").fill(work);
	await page.setViewportSize({ width: 320, height: 720 });
	await page.addStyleTag({ content: "html{font-size:200%}" });
	const fits = () =>
		expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(320);
	await fits();
	await click(page, "Review booking");
	await fits();
	await click(page, "Book order");
	await expect(
		page.getByRole("heading", { level: 1, name: work + " for " + name }),
	).toBeVisible();
	await fits();
	await click(page, "Orders");
	await expect(
		page.getByRole("link", { name: new RegExp(work) }),
	).toBeVisible();
	await fits();
	await link(page, "New order");
	await click(page, "Choose contact");
	await expect(
		page.getByRole("option", { name: new RegExp(name) }),
	).toBeVisible();
	await fits();
});

test("B12: a stalled acknowledgement unlocks receipt check without rebooking", async ({
	page,
}) => {
	// Shorten this order-specific deadline without changing application timings.
	await page.addInitScript(() => {
		const timeout = AbortSignal.timeout.bind(AbortSignal);
		AbortSignal.timeout = (ms) =>
			timeout(ms === 12000 && sessionStorage.getItem("test-stall") ? 1200 : ms);
	});
	await family(page);
	await link(page, "New order");
	await dates(page, "Alteration");
	await click(page, "Review booking");
	let submissions = 0;
	let release = () => {};
	const stalled = new Promise<void>((resolve) => {
		release = resolve;
	});
	let committed = false;
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes('"book"'))
			return route.continue();
		submissions++;
		const response = await route.fetch();
		committed = response.ok();
		await stalled;
		await route.abort().catch(() => {});
	});
	try {
		await page.evaluate(() => sessionStorage.setItem("test-stall", "1"));
		await click(page, "Book order");
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		await expect.poll(() => committed).toBe(true);
		await click(page, "Check and retry");
		await expect(
			page.getByRole("heading", { level: 1, name: "Alteration for Priya" }),
		).toBeVisible();
		expect(submissions).toBe(1);
		await click(page, "Orders");
		await expect(page.locator(".order-ledger li")).toHaveCount(1);
	} finally {
		release();
	}
});

test("B13: open wearer history refreshes on booking and reassignment across tabs", async ({
	page,
	context,
	browser,
}) => {
	await family(page);
	const profile = await context.newPage();
	await profile.goto(page.url());
	await expect(
		profile.getByText("No work recorded for Priya yet."),
	).toBeVisible();
	await link(page, "New order");
	await dates(page, "Alteration");
	await click(page, "Review booking");
	await click(page, "Book order");
	await expect(
		page.getByRole("heading", { level: 1, name: "Alteration for Priya" }),
	).toBeVisible();
	await expect(
		profile.getByRole("link", { name: /Alteration for Priya/ }),
	).toBeVisible();
	const otherOwner = await browser.newPage();
	try {
		await family(otherOwner);
		await otherOwner.goto(page.url());
		await expect(
			otherOwner.getByRole("heading", { name: "Couldn’t open this order." }),
		).toBeVisible();
		await expect(
			otherOwner.getByRole("button", { name: "Edit details" }),
		).toHaveCount(0);
	} finally {
		await otherOwner.close();
	}
	await click(page, "Edit details");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await click(page, "Save changes");
	await expect(
		page.getByRole("heading", { level: 1, name: "Alteration for Meena" }),
	).toBeVisible();
	await expect(
		profile.getByText("No work recorded for Priya yet."),
	).toBeVisible();
	await click(profile, "Meena");
	await expect(
		profile.getByRole("link", { name: /Alteration for Meena/ }),
	).toBeVisible();
});

test("B14: invalid proposed dates and an archived assignment are recoverable on a draft", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await family(page);
	const wearerProfile = page.url();
	await link(page, "New order");
	await dates(page, "Churidar");
	await page.getByLabel("Delivery date").fill("2026-12-24");
	await page.getByLabel("Trial date").fill("2027-01-05");
	await click(page, "Save draft");
	await expect(page.getByText(/Check dates before booking/)).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Review booking" }),
	).toHaveCount(0);
	const draftUrl = page.url();
	await page.goto(wearerProfile);
	await click(page, "Archive contact");
	await click(page, "Archive contact");
	await page.goto(draftUrl);
	await click(page, "Edit draft");
	await click(page, "Clear contact and wearer");
	await click(page, "Save draft");
	await expect(
		page.getByRole("heading", { level: 1, name: "Churidar", exact: true }),
	).toBeVisible();
	await expect(page.getByText(/Check dates before booking/)).toBeVisible();
	await click(page, "Orders");
	const nav = page
		.getByRole("navigation")
		.getByRole("link", { name: "Orders" });
	const font = await nav.evaluate((el) =>
		Number.parseFloat(getComputedStyle(el).fontSize),
	);
	await page.addStyleTag({ content: "html{font-size:200%}" });
	await expect
		.poll(() =>
			nav.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
		)
		.toBe(font * 2);
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBe(390);
});
