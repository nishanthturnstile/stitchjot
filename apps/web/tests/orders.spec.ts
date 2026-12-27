import {
	preparePant,
	receiveCutCloth,
	fillActualCut,
	selectCutMaterial,
	revisePantLength,
} from "./manual-cut";
import { fields as bodyPaths } from "../src/features/measurements/dictionary";
import { festivalCopy, facts, checkCopy } from "./slip";
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { waitForMedia } from "./media";
const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();
const link = (page: Page, name: string) =>
	page.getByRole("link", { name, exact: true }).click();
async function studio(
	page: Page,
	credentials: { email: string; password: string } = {
		email: crypto.randomUUID() + "@example.test",
		password: crypto.randomUUID(),
	},
) {
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(credentials.email);
	await page.getByLabel("Password").fill(credentials.password);
	await click(page, "Create account");
	await page.getByLabel("Your name").fill("Test tailor");
	await page.getByLabel("Studio or shop name").fill("Test studio");
	await click(page, "Continue");
	await page.getByRole("radio", { name: /Inches/ }).click();
	await click(page, "Open dashboard");
	await expect(
		page.getByRole("link", { name: "Clients", exact: true }),
	).toBeVisible();
}
async function family(
	page: Page,
	credentials?: { email: string; password: string },
) {
	await studio(page, credentials);
	await addFamily(page, "555 4321");
}
async function addFamily(page: Page, phone: string) {
	await link(page, "Clients");
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill("Meena");
	await page.getByLabel("Phone (required)").fill(phone);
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
	await expect(page.locator("[data-return=slip]")).toHaveCount(0);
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
		page.getByText("Measurements to prepare", { exact: true }).last(),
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
	// The payment summary can put the lazy image below the viewport.
	await page.locator(".job-sheet .client-photos").scrollIntoViewIfNeeded();
	await expect(img).toBeVisible();
	await page.reload();
	await page.locator(".job-sheet .client-photos").scrollIntoViewIfNeeded();
	await expect(img).toHaveCount(1);
	await click(page, "Preview customer copy");
	await expect(page.locator(".slip-text")).toContainText("Saree fall · Priya");
	await expect(page.locator(".customer-copy img")).toHaveCount(0);
	await click(page, "Back to order");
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
		await waitForMedia();
		await click(page, "Check and retry");
		await page.locator(".job-sheet .client-photos").scrollIntoViewIfNeeded();
		await expect(
			page.getByAltText("Private reference for Priya"),
		).toBeVisible();
		await page.reload();
		await page.locator(".job-sheet .client-photos").scrollIntoViewIfNeeded();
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
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("Adult sample");
	await page.getByLabel("Condition at receipt").fill("Clean");
	await click(page, "Save receipt");
	const row = page.getByRole("article", { name: "Adult sample" });
	await expect(row.getByText("Owner · Meena")).toBeVisible();
	await expect(
		row.getByText("Property photos are blocked for minors."),
	).toBeVisible();
	await expect(
		row.getByRole("button", { name: "Add property photo" }),
	).toHaveCount(0);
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
	await expect(page.getByRole("button", { name: "Edit draft" })).toBeVisible();
	await page.goBack();
	await expect(row).toBeFocused();
	await expect(search).toHaveValue("43 21");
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
	const delivery = await page.locator("#job-delivery").boundingBox();
	const trial = await page.locator("#job-trial").boundingBox();
	expect(trial!.y).toBeGreaterThan(delivery!.y + delivery!.height);
	for (const date of ["delivery", "trial", "booking"]) {
		const field = page.locator("#job-" + date);
		expect(
			await field.evaluate((input) => {
				const box = input.getBoundingClientRect();
				const parent = input.parentElement!.getBoundingClientRect();
				return box.left >= parent.left && box.right <= parent.right + 1;
			}),
		).toBe(true);
	}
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
	await click(page, "Quote item");
	await expect(page.locator(".quote-context")).toContainText(name);
	await page.locator("#line-0-rate").fill("123456.78");
	await expect(page.locator(".quote-footer")).toHaveCSS("position", "static");
	await expect(page.locator(".quote-footer")).toContainText("₹1,23,456.78");
	await fits();
	await click(page, "Review price");
	await fits();
	await click(page, "Confirm price");
	await page.locator(".quote-history summary").click();
	await expect(page.locator(".quote-history")).toContainText("₹1,23,456.78");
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

function pieceButton(page: Page, number: number) {
	return page
		.getByRole("list", { name: "Order items" })
		.getByRole("button")
		.nth(number - 1);
}
// Exercise multiple families in one synthetic studio. Each test gets its own
// browser context and contact. Keep the session only in this worker's memory.
test.describe("Family orders", () => {
	let session: Awaited<ReturnType<BrowserContext["cookies"]>>;
	let counter = 0;
	test.beforeAll(async ({ browser, baseURL }) => {
		const setup = await browser.newPage({ baseURL: baseURL! });
		try {
			await studio(setup);
			session = await setup.context().cookies();
		} finally {
			await setup.close();
		}
	});
	test.beforeEach(async ({ page }) => {
		await page.context().addCookies(session);
		await page.goto("/dashboard");
		await addFamily(page, "555 43" + String(++counter).padStart(2, "0"));
	});
	test("F02, F04–06: one festival order, separate promises, photos and histories", async ({
		page,
		context,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });

		await click(page, "Meena");
		await link(page, "New order");
		await dates(page, "Saree blouse");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill("Short sleeves");
		await page.getByLabel("Private notes").fill("Only for the first blouse");
		await click(page, "Copy item");
		await expect(page.getByLabel("Wearer", { exact: true })).toBeFocused();
		await expect(page.getByLabel("Design", { exact: true })).toHaveValue(
			"Short sleeves",
		);
		await expect(page.getByLabel("Private notes")).toHaveValue("");
		await click(page, "Add item");
		await page
			.getByLabel("Wearer", { exact: true })
			.selectOption({ label: "Priya" });
		await dates(page, "Kurti");
		await click(page, "Group into a set");
		await page.getByLabel("Garment set").selectOption({ label: "Start Set 1" });
		await click(page, "Add item");
		await page.getByLabel("Garment or service").selectOption("Straight pant");
		await page.getByLabel("Garment set").selectOption({ label: "Set 1" });
		await click(page, "All items (4)");
		await pieceButton(page, 1).click();
		await click(page, "Review booking");
		await page.getByRole("link", { name: /Item 4 .*Delivery date/ }).click();
		await expect(page.getByLabel("Delivery date")).toBeFocused();
		await page.getByLabel("Delivery date").fill("2027-01-04");
		await page.getByLabel("Trial date").fill("2027-01-02");
		await layout(page);
		await click(page, "Save draft");
		await expect(
			page.getByRole("button", { name: "Edit draft" }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "4 pieces", exact: true }),
		).toBeVisible();
		await page.reload();
		await click(page, "Review booking");
		await expect(page.locator(".job-review")).toHaveCount(4);
		await expect(page.locator(".job-review").last()).toContainText(
			"Straight pant for Priya",
		);
		await layout(page);
		await page.route("**/_serverFn/**", async (r) => {
			if (r.request().postData()?.includes("Only for the first blouse")) {
				await r.fetch();
				await r.abort();
			} else await r.continue();
		});
		await click(page, "Book order");
		await click(page, "Check and retry");
		await page.unroute("**/_serverFn/**");
		await expect(page.getByText("Promised delivery")).toBeVisible();
		await click(page, "Add photo");
		await page.getByRole("checkbox").click();
		await page.locator("input[type=file]").setInputFiles({
			name: "synthetic.png",
			mimeType: "image/png",
			buffer: await sharp({
				create: { width: 10, height: 10, channels: 3, background: "navy" },
			})
				.png()
				.toBuffer(),
		});
		await click(page, "Save photo");
		const img = page.getByAltText("Private reference for Meena");
		await page.locator(".client-photos").scrollIntoViewIfNeeded();
		await expect(img).toBeVisible();
		await pieceButton(page, 2).focus();
		await page.keyboard.press("Enter");
		await expect(img).toHaveCount(0);
		await expect(page.getByText("Only for the first blouse")).toHaveCount(0);
		await click(page, "Edit details");
		await page.getByLabel("Design", { exact: true }).fill("Elbow sleeves");
		await click(page, "Save changes");
		await expect(
			page.getByText("Elbow sleeves", { exact: true }),
		).toBeVisible();
		const other = await context.newPage();
		await other.goto(page.url());
		await click(other, "Edit details");
		await other.getByLabel("Design", { exact: true }).fill("My local change");
		await pieceButton(page, 4).click();
		await click(page, "Edit details");
		await page.getByLabel("Delivery date").fill("2027-01-08");
		await click(page, "Save changes");
		await expect(
			page.getByRole("definition").filter({ hasText: "8 Jan 2027" }),
		).toBeVisible();
		await click(other, "Save changes");
		await expect(other.getByText(/Changed elsewhere. Compare/)).toBeVisible();
		await expect(other.getByLabel("Design", { exact: true })).toHaveValue(
			"My local change",
		);
		await click(other, "Confirm new changes");
		await expect(
			other.getByText("My local change", { exact: true }),
		).toBeVisible();
		await pieceButton(other, 4).click();
		await expect(
			other.getByRole("definition").filter({ hasText: "8 Jan 2027" }),
		).toBeVisible();
		await other.close();
		await expect(pieceButton(page, 1)).toContainText("My local change");
		await click(page, "Put on hold");
		await page.getByLabel("Reason for hold").fill("Lining due");
		await click(page, "Confirm hold");
		await expect(
			page.getByRole("heading", { name: "4 pieces · 1 on hold" }),
		).toBeVisible();
		await layout(page);
		await page.reload();
		await expect(
			page.getByText("My local change", { exact: true }),
		).toBeVisible();
		await page.locator(".client-photos").scrollIntoViewIfNeeded();
		await expect(img).toBeVisible();
		await expect(page.getByText("Details updated")).toHaveCount(1);
		await pieceButton(page, 2).click();
		await expect(
			page.getByText("Elbow sleeves", { exact: true }),
		).toBeVisible();
		await pieceButton(page, 3).click();
		await expect(
			page.getByRole("definition").filter({ hasText: "3 Jan 2027" }),
		).toBeVisible();
		await expect(page.getByText("Details updated")).toHaveCount(0);
		await link(page, "Wearer profile");
		const ledger = page.locator(".order-ledger");
		await expect(ledger).toContainText("3. Kurti");
		await expect(ledger).toContainText("4. Straight pant");
		await expect(ledger).toContainText("Item 4 · Straight pant");
		await expect(ledger).not.toContainText("blouse");
		await click(page, "Meena");
		await expect(ledger).toContainText("blouse");
		await expect(ledger).not.toContainText("Straight pant");
		await link(page, "Orders");
		await click(page, "On hold");
		await page.getByLabel("Search orders by name, phone or work").fill("pant");
		await expect(ledger.locator("li")).toHaveCount(1);
		await expect(ledger).toContainText("4 pieces");
		await layout(page);
		await ledger.getByRole("link").click();
		await page.setViewportSize({ width: 320, height: 720 });
		await page.addStyleTag({ content: "html{font-size:200%}" });
		await expect(pieceButton(page, 4)).toContainText("On hold");
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(320);
		await pieceButton(page, 4).click();
		await click(page, "Resume work");
		await expect(page.getByText("Resumed")).toBeVisible();
		await expect(
			page.getByRole("definition").filter({ hasText: "8 Jan 2027" }),
		).toBeVisible();
	});
	test("F03: a saved quantity splits without adding work and accepts an independent service", async ({
		page,
	}) => {
		await link(page, "New order");
		await dates(page, "Saree blouse");
		await page.getByLabel("Quantity", { exact: true }).fill("1.5");
		await click(page, "Save draft");
		await expect(page.locator("[data-slot=alert]")).toContainText(
			"positive whole",
		);
		await page.getByLabel("Quantity", { exact: true }).fill("2");
		await click(page, "Save draft");
		await click(page, "Split off one");
		await expect(
			page.getByText("1 remaining + 1 separate = 2 total"),
		).toBeVisible();
		await click(page, "Confirm split");
		await expect(pieceButton(page, 2)).toContainText("Saree blouse");
		await page.reload();
		await expect(page.getByRole("heading", { name: "2 pieces" })).toBeVisible();
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Add item");
		await dates(page, "Dupatta finishing");
		await click(page, "Review additions");
		await click(page, "Confirm additions");
		await pieceButton(page, 3).click();
		await expect(page.getByText("Added after booking")).toBeVisible();
		await expect(page.getByRole("heading", { name: "3 pieces" })).toBeVisible();
	});

	test("F09: five identical blouses, cancel then split and change one sleeve", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });

		await link(page, "New order");
		await dates(page, "Saree blouse");
		const quantity = page.getByLabel("Quantity", { exact: true });
		await expect(quantity).toHaveValue("1");
		await expect(page.getByLabel("Garment set")).toHaveCount(0);
		for (let i = 0; i < 4; i++) await click(page, "Increase quantity");
		await expect(quantity).toHaveValue("5");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill("Short sleeves");
		await click(page, "Review booking");
		await expect(page.getByText(/5 identical pieces/)).toBeVisible();
		await click(page, "Book order");
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("600");
		await expect(page.locator(".quote-footer")).toContainText("₹3,000");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹3,000");
		await click(page, "Split off one");
		await expect(
			page.getByRole("button", { name: "Cancel", exact: true }),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(
			page.getByRole("button", { name: "Split off one" }),
		).toBeFocused();
		await click(page, "Split off one");
		await expect(
			page.getByText("4 remaining + 1 separate = 5 total"),
		).toBeVisible();
		await expect(page.locator(".split-line")).toContainText(
			"separate piece gets ₹600",
		);
		await click(page, "Confirm split");
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		await expect(pieceButton(page, 1)).toContainText("× 4");
		await click(page, "Edit details");
		await page.getByLabel("Design", { exact: true }).fill("Puffed sleeves");
		await click(page, "Save changes");
		await expect(pieceButton(page, 2)).toContainText("Puffed sleeves");
		await page.reload();
		await expect(pieceButton(page, 1)).toContainText("Short sleeves");
		await expect(pieceButton(page, 2)).toContainText("Puffed sleeves");
		await expect(
			page.getByRole("heading", { name: "5 pieces", exact: true }),
		).toBeVisible();
		await pieceButton(page, 2).click();
		await click(page, "Quote additional work");
		await expect(page.locator(".quote-context")).toContainText(
			"Puffed sleeves",
		);
		await page.locator("#line-0-description").fill("Puffed sleeves");
		await page.locator("#line-0-rate").fill("100");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(pieceButton(page, 1)).toContainText("Agreed ₹2,400");
		await expect(pieceButton(page, 2)).toContainText("Agreed ₹700");
		await click(page, "Copy item");
		await expect(page.getByLabel("Design", { exact: true })).toHaveValue(
			"Puffed sleeves",
		);
		await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("1");
		await click(page, "Review additions");
		await expect(
			page.getByRole("heading", { name: "6 pieces", exact: true }),
		).toBeVisible();
		page.once("dialog", (d) => d.accept());
		await click(page, "Back to edit");
		await click(page, "Back to order");
		await expect(
			page.getByRole("button", { name: "Copy item", exact: true }),
		).toBeFocused();
		await expect(
			page.getByRole("heading", { name: "5 pieces", exact: true }),
		).toBeVisible();
	});

	test("F11: reconcile interrupted additions, copies and splits on the intended garment", async ({
		page,
	}) => {
		const writes = "**/_serverFn/**";
		async function interrupt(token: string, commit: boolean) {
			let intercepted = false;
			await page.route(writes, async (route) => {
				if (!intercepted && route.request().postData()?.includes(token)) {
					intercepted = true;
					if (commit) await route.fetch();
					await route.abort();
				} else await route.continue();
			});
		}
		async function reconcile(reload: boolean) {
			await expect(page.getByText(/Save not confirmed/)).toBeVisible();
			await page.unroute(writes);
			if (reload) await page.reload();
			await click(page, reload ? "Check previous save" : "Check and retry");
			await expect(page.getByText(/Save confirmed/)).toBeVisible();
		}
		await link(page, "New order");
		await dates(page, "Kurti");
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Add item");
		await dates(page, "Saree blouse");
		await click(page, "Increase quantity");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill("First sleeves");
		await click(page, "Review additions");
		await interrupt("First sleeves", false);
		await click(page, "Confirm additions");
		await reconcile(false);
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		await expect(pieceButton(page, 2)).toContainText("× 2");
		await click(page, "Copy item");
		await page.getByLabel("Design", { exact: true }).fill("Copy sleeves");
		await click(page, "Review additions");
		await interrupt("Copy sleeves", true);
		await click(page, "Confirm additions");
		await reconcile(true);
		await expect(pieceButton(page, 3)).toHaveAttribute("aria-pressed", "true");
		await expect(pieceButton(page, 3)).toContainText("Copy sleeves");
		await pieceButton(page, 2).click();
		await click(page, "Split off one");
		await interrupt("split", true);
		await click(page, "Confirm split");
		await reconcile(true);
		await expect(pieceButton(page, 4)).toHaveAttribute("aria-pressed", "true");
		await expect(pieceButton(page, 4)).toContainText("First sleeves");
		await expect(
			page.getByRole("heading", { name: "4 pieces", exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("list", { name: "Order items" }).getByRole("button"),
		).toHaveCount(4);
		await expect(page.getByText("Quantity split · Quantity 1")).toHaveCount(1);
		await expect(
			page.getByRole("button", { name: "Split off one" }),
		).toHaveCount(0);
	});
	test("F12: complete a partial set across a draft reload, keeping other validation errors", async ({
		page,
	}) => {
		await link(page, "New order");
		await dates(page, "Kurti");
		await click(page, "Group into a set");
		await page.getByLabel("Garment set").selectOption("1");
		await click(page, "Add item");
		await page.getByLabel("Garment or service").selectOption("Saree blouse");
		await click(page, "Save draft");
		await expect(
			page.getByRole("button", { name: "Edit draft" }),
		).toBeVisible();
		await page.reload();
		await expect(
			page.getByRole("button", { name: "Review booking" }),
		).toHaveCount(0);
		await click(page, "Edit draft");
		await click(page, "Review booking");
		const setError = page.getByRole("link", { name: /Item 1 .*Set/ });
		const dateError = page.getByRole("link", {
			name: /Item 2 .*Delivery date/,
		});
		await setError.click();
		await expect(page.getByLabel("Garment set")).toBeFocused();
		await click(page, "Add to Set 1");
		await expect(setError).toHaveCount(0);
		await expect(dateError).toBeVisible();
		await page.getByLabel("Garment or service").selectOption("Straight pant");
		await page.getByLabel("Delivery date").fill("2027-01-09");
		await dateError.click();
		await expect(page.getByLabel("Delivery date")).toBeFocused();
		await page.getByLabel("Delivery date").fill("2027-01-05");
		await click(page, "Review booking");
		await expect(page.locator("[data-piece]")).toHaveText([
			/Kurti/,
			/Straight pant/,
			/Saree blouse/,
		]);
		await click(page, "Book order");
		await page.locator('[data-piece="2"]').click();
		await click(page, "Put on hold");
		await page.getByLabel("Reason for hold").fill("Wait for trim");
		await click(page, "Confirm hold");
		await expect(page.locator('[data-piece="2"]')).toContainText("On hold");
		await page.locator('[data-piece="0"]').click();
		await click(page, "Edit details");
		await page.getByLabel("Delivery date").fill("2027-01-08");
		await click(page, "Save changes");
		await expect(page.locator('[data-piece="0"]')).toContainText("8 Jan 2027");
		await page.reload();
		await expect(page.locator('[data-piece="2"]')).toContainText("9 Jan 2027");
		await expect(page.locator('[data-piece="2"]')).toContainText("On hold");
		await expect(page.locator('[data-piece="1"]')).toContainText("5 Jan 2027");
	});
	test("F13: compare a local custom work name with a concurrent garment change", async ({
		page,
		context,
	}) => {
		await link(page, "New order");
		await dates(page, "Other garment");
		await page.getByLabel("Name of work").fill("Skirt");
		await click(page, "Add item");
		await dates(page, "Straight pant");
		await click(page, "Review booking");
		await click(page, "Book order");
		await expect(pieceButton(page, 1)).toContainText("Skirt");
		const other = await context.newPage();
		await other.goto(page.url());
		await click(other, "Edit details");
		await other.getByLabel("Name of work").fill("Pleated skirt");
		await click(page, "Edit details");
		await page.getByLabel("Garment or service").selectOption("Kurti");
		await click(page, "Save changes");
		await expect(pieceButton(page, 1)).toContainText("Kurti");
		await click(other, "Save changes");
		await expect(other.getByText(/Changed elsewhere. Compare/)).toBeVisible();
		await expect(other.locator(".job-compare")).toContainText("Kurti");
		await expect(other.getByLabel("Name of work")).toHaveValue("Pleated skirt");
		await expect(other.getByLabel("Garment or service")).toHaveValue(
			"Other garment",
		);
		await click(other, "Confirm new changes");
		await expect(pieceButton(other, 1)).toContainText("Pleated skirt");
		await expect(pieceButton(other, 2)).toContainText("Straight pant");
	});

	test("F14: reject invalid counts and a different family's wearer, then reassign only the eligible piece", async ({
		page,
	}) => {
		const outsider = new URL(page.url()).searchParams.get("wearer");
		expect(outsider).toBeTruthy();
		await addFamily(page, "555 7014");
		await link(page, "New order");
		await dates(page, "Kurti");
		await click(page, "Add item");
		await dates(page, "Straight pant");
		const quantity = page.getByLabel("Quantity", { exact: true });
		for (const invalid of ["0", "-1", "1.2", "2147483648"]) {
			await quantity.fill(invalid);
			await click(page, "Review booking");
			await expect(
				page.getByRole("link", { name: /Item 2 .*positive whole/ }),
			).toBeVisible();
		}
		await quantity.fill("1");
		const wearer = page.getByLabel("Wearer", { exact: true });
		const linked = await wearer.inputValue();
		expect(linked).not.toBe(outsider);
		await click(page, "Review booking");
		// Leave the contact and first item valid and substitute just one wearer.
		const writes = "**/_serverFn/**";
		await page.route(writes, async (route) => {
			const body = route.request().postData() ?? "";
			const at = body.lastIndexOf(linked);
			if (at > body.indexOf(linked))
				return route.continue({
					postData:
						body.slice(0, at) + outsider + body.slice(at + linked.length),
				});
			return route.continue();
		});
		await click(page, "Book order");
		await expect(page.getByText(/Action unavailable/)).toBeVisible();
		await page.unroute(writes);
		await click(page, "Book order");
		await expect(pieceButton(page, 1)).toContainText("Priya");
		await pieceButton(page, 2).click();
		await click(page, "Add photo");
		await page.getByRole("checkbox").click();
		await page.locator("input[type=file]").setInputFiles({
			name: "synthetic.png",
			mimeType: "image/png",
			buffer: await sharp({
				create: { width: 12, height: 12, channels: 3, background: "navy" },
			})
				.png()
				.toBuffer(),
		});
		await click(page, "Save photo");
		await page.locator(".client-photos").scrollIntoViewIfNeeded();
		await expect(
			page.getByAltText("Private reference for Priya"),
		).toBeVisible();
		await click(page, "Edit details");
		await wearer.selectOption({ label: "Meena (contact)" });
		await expect(page.getByText(/Reference photos stay/)).toBeVisible();
		await click(page, "Save changes");
		await expect(pieceButton(page, 2)).toContainText("Meena");
		await page.reload();
		for (const n of [1, 2]) {
			await pieceButton(page, n).click();
			await expect(
				page.getByText("No reference photos for this job."),
			).toBeVisible();
			await expect(page.locator(".client-photos img")).toHaveCount(0);
		}
		await expect(pieceButton(page, 1)).toContainText("Priya");
		await expect(pieceButton(page, 2)).toContainText("Meena");
	});

	test("F15: readable ledger and correct held item from wearer history", async ({
		page,
	}) => {
		const name = "Priya".repeat(18);
		await click(page, "Edit wearer");
		await page.getByLabel("Name (required)").fill(name);
		await click(page, "Save wearer");
		await link(page, "New order");
		await dates(page, "Kurti");
		await click(page, "Add item");
		await dates(page, "Straight pant");
		await click(page, "Add item");
		await page
			.getByLabel("Wearer", { exact: true })
			.selectOption({ label: "Meena (contact)" });
		await dates(page, "Saree blouse");
		await click(page, "Review booking");
		await click(page, "Book order");
		await expect(page.locator(".family-heading")).toContainText("Booked");
		await pieceButton(page, 2).press("Enter");
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		await click(page, "Put on hold");
		await page.getByLabel("Reason for hold").fill("Awaiting a sample");
		await click(page, "Confirm hold");
		await expect(pieceButton(page, 2)).toContainText("On hold");
		await link(page, "Wearer profile");
		const result = page.locator(".order-ledger a:visible");
		await expect(result).toContainText("Item 2 · Straight pant");
		await result.press("Enter");
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		await click(page, "Resume work");
		await expect(pieceButton(page, 2)).not.toContainText("On hold");
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		await pieceButton(page, 3).press("Enter");
		await link(page, "Wearer profile");
		await expect(result).toContainText("Item 3 · Saree blouse");
		await expect(result).not.toContainText("Straight pant");
		await link(page, "Orders");
		await page.getByLabel("Search orders by name, phone or work").fill(name);
		await expect(result).toHaveCount(1);
		for (const width of [390, 768, 1440]) {
			await page.setViewportSize({ width, height: 844 });
			await expect
				.poll(() =>
					result.locator(".job-person strong").evaluate((el) => el.clientWidth),
				)
				.toBeGreaterThan(100);
		}
	});

	test("F10: three-piece set, ten items, change one from review then find the last by name", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await link(page, "New order");
		await dates(page, "Kurti");
		await click(page, "Group into a set");
		await page.getByLabel("Garment set").selectOption("1");
		for (const work of ["Straight pant", "Dupatta"]) {
			await click(page, "Add to Set 1");
			await page.getByLabel("Garment or service").selectOption(work);
			await click(page, "Use 3 Jan 2027 for this item");
		}
		const works = [
			"Churidar",
			"Saree fall",
			"Alteration",
			"Saree blouse",
			"Kameez",
			"Salwar",
			"Other service",
		];
		for (const [n, work] of works.entries()) {
			await click(page, "Add item");
			if (n === 0)
				await page
					.getByLabel("Wearer", { exact: true })
					.selectOption({ label: "Meena (contact)" });
			await page.getByLabel("Garment or service").selectOption(work);
			if (work === "Other service")
				await page.getByLabel("Name of work").fill("Hand embroidery");
			await page
				.getByLabel("Delivery date")
				.fill("2027-01-" + String(n + 4).padStart(2, "0"));
		}
		await expect(page.locator(".edit-identity")).toContainText("Item 10");
		await expect(page.getByRole("list", { name: "Order items" })).toHaveCount(
			0,
		);
		await click(page, "All items (10)");
		await expect(page.locator(".set-label")).toContainText("Set 1 · 3 pieces");
		await pieceButton(page, 2).focus();
		await page.keyboard.press("Escape");
		await expect(
			page.getByRole("button", { name: "All items (10)" }),
		).toBeFocused();
		await click(page, "Review booking");
		await expect(page.locator(".job-review")).toHaveCount(10);
		await layout(page);
		await pieceButton(page, 2).press("Enter");
		await expect(page.getByLabel("Wearer", { exact: true })).toHaveValue(/.+/);
		await expect(page.locator(".edit-identity")).toContainText(
			"Item 2 · Straight pant",
		);
		await page.getByLabel("Delivery date").fill("2027-01-12");
		await page.getByLabel("Trial date").fill("2027-01-08");
		await click(page, "Review booking");
		await expect(pieceButton(page, 2)).toContainText("Trial · 8 Jan 2027");
		await expect(pieceButton(page, 3)).toContainText("3 Jan 2027");
		await click(page, "Book order");
		await expect(page.locator(".family-heading")).toContainText("Booked");
		await pieceButton(page, 1).click();
		await click(page, "Quote Set 1");
		await page.locator("#line-0-rate").fill("1000");
		await expect(page.locator(".share-check")).toContainText("₹1,000 left");
		await click(page, "Divide equally");
		await expect(page.locator("#share-0")).toHaveValue("333.34");
		await expect(page.locator("#share-2")).toHaveValue("333.33");
		await click(page, "Review price");
		await click(page, "Edit shares");
		await expect(page.locator("#share-0")).toBeFocused();
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".set-label")).toContainText("Agreed ₹1,000");
		await pieceButton(page, 10).click();
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("225");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".order-price")).toContainText(
			"Partly agreed ₹1,225",
		);
		await click(page, "Quote additional work");
		await page.locator("#line-0-description").fill("Additional beads");
		await page.locator("#line-0-rate").fill("125");
		await click(page, "Save estimate");
		await reviewMoney(page, "Record payment", "500", "Family advance");
		await click(page, "I received ₹500");
		await expect(page.locator(".money-balance")).toHaveText(
			"₹725 due on agreed work only",
		);
		await click(page, "Preview customer copy");
		const message = page.locator(".slip-text");
		await expect(message).toContainText("10. Hand embroidery");
		await expect(message).toContainText(
			"Trial 8 Jan 2027\nDelivery 12 Jan 2027",
		);
		await expect(message).toContainText("Additional price pending");
		await expect(message).not.toContainText("₹125");
		await expect(message).toContainText("₹725 due on agreed work only");
		await page.emulateMedia({
			reducedMotion: "reduce",
			forcedColors: "active",
		});
		await message.focus();
		await page.keyboard.press("Tab");
		await expect(page.locator(".copy-actions button").first()).toBeFocused();
		await expect(page.locator(".copy-actions button").first()).toBeInViewport();
		await page.emulateMedia({ reducedMotion: null, forcedColors: null });
		await layout(page);
		await click(page, "Back to order");
		await expect(pieceButton(page, 10)).toHaveAttribute("aria-pressed", "true");
		await click(page, "Record payment");
		await expect(page.getByText(/Use balance/)).toHaveCount(0);
		await expect(page.locator(".money-work li")).toHaveCount(10);
		await expect(page.locator(".money-work")).not.toHaveAttribute("open");
		await page.locator(".money-work summary").click();
		await expect(page.locator(".money-work")).toContainText("Hand embroidery");
		await click(page, "Cancel");
		await page.reload();
		await expect(pieceButton(page, 10)).toContainText("10 Jan 2027");
		await expect(pieceButton(page, 2)).toContainText("12 Jan 2027");
		await layout(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await pieceButton(page, 10).press("Enter");
		await expect(page.locator(".job-identity h2")).toBeFocused();
		await expect(
			page.getByRole("button", { name: "Edit details" }),
		).toBeInViewport();
		await click(page, "Back to items");
		await expect(pieceButton(page, 10)).toBeFocused();
		await click(page, "Orders");
		await page
			.getByLabel("Search orders by name, phone or work")
			.fill("embroidery");
		const result = page.locator(".order-ledger a");
		await expect(result).toContainText("10. Hand embroidery");
		await expect(result).toContainText("Matched delivery");
		await expect(result).toContainText("10 Jan 2027");
		await expect(result).not.toContainText("3 Jan 2027");
		await result.press("Enter");
		await expect(pieceButton(page, 10)).toHaveAttribute("aria-pressed", "true");
		await page.setViewportSize({ width: 320, height: 740 });
		await page.addStyleTag({ content: "html{font-size:200%}" });
		await page.emulateMedia({
			reducedMotion: "reduce",
			forcedColors: "active",
		});
		const fits = async () =>
			expect
				.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
				.toBe(320);
		await fits();
		await pieceButton(page, 10).click();
		await click(page, "Edit details");
		await page.getByLabel("Name of work").fill("Embroidery".repeat(10));
		await click(page, "All items (10)");
		await fits();
		await expect(page.locator(".pieces button").first()).toHaveCSS(
			"transition-property",
			"none",
		);
		await expect(
			page
				.locator(".pieces button")
				.evaluateAll((rows) =>
					rows.every((row) => row.clientHeight >= 48 && row.clientWidth >= 48),
				),
		).resolves.toBe(true);
	});
	test("Q01, Q03, Q05, Q08: usual rates, paused estimate, negotiated agreement and lost reply", async ({
		page,
		context,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const profile = page.url();
		await link(page, "Orders");
		await click(page, "Usual rates");
		await page.getByLabel("Work or material").fill("Cotton blouse");
		await page.getByLabel("Usual rate (₹)").fill("600");
		await layout(page);
		await click(page, "Save usual rate");
		await expect(page.getByText(/Usual rate saved/)).toBeVisible();
		await page.goto(profile);
		await link(page, "New order");
		await dates(page, "Saree blouse");
		await click(page, "Save draft");
		await click(page, "Quote item");
		await page.getByRole("button", { name: /Use Cotton blouse/ }).click();
		await expect(page.locator("#line-0-rate")).toHaveValue("600");
		await click(page, "Add charge");
		await click(page, "Lining");
		await page.locator("#line-1-supplier").selectOption("Tailor");
		await click(page, "Save estimate");
		await expect(page.getByText(/Estimate saved/)).toBeVisible();
		await page.reload();
		await click(page, "Edit estimate");
		await expect(page.locator("#line-1-rate")).toHaveValue("");
		await expect(
			page.getByRole("button", { name: "Review price" }),
		).toHaveCount(0);
		await click(page, "Cancel");
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Edit estimate");
		await page.locator("#line-1-rate").fill("150");
		await click(page, "Discount or final price");
		await page.locator("#discount").fill("50");
		await page.locator("#final").fill("675");
		await click(page, "Review price");
		await expect(page.locator('[data-slot="alert"]')).toBeFocused();
		await click(page, "Explain the negotiated price.");
		await expect(page.locator("#reason")).toBeFocused();
		await page.locator("#reason").fill("Festival price");
		await layout(page);
		await click(page, "Review price");
		await expect(
			page.getByRole("heading", { name: "Review agreement" }),
		).toBeFocused();
		await expect(page.locator(".quote-totals")).toContainText("₹700");
		await expect(page.locator(".quote-totals")).toContainText("₹675");
		await page.getByRole("button", { name: /Edit charge 2/ }).click();
		await expect(page.locator("#line-1-rate")).toBeFocused();
		await page.locator("#line-1-rate").fill("155");
		await expect(page.locator(".quote-totals")).toContainText("₹705");
		await page.locator("#line-1-rate").fill("150");
		await click(page, "Review price");
		await page.keyboard.press("Escape");
		await expect(page.locator("#reason")).toHaveValue("Festival price");
		await click(page, "Review price");
		const other = await context.newPage();
		await other.goto(page.url());
		await click(other, "Edit estimate");
		await other.locator("#line-1-rate").fill("140");
		let sent = 0;
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().postData()?.includes("Festival price")) {
				sent++;
				await route.fetch();
				await route.abort();
			} else await route.continue();
		});
		await click(page, "Confirm price");
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		await page.reload();
		await click(page, "Check previous save");
		await expect(page.getByText(/Save confirmed/)).toBeVisible();
		expect(sent).toBe(1);
		await expect(page.locator(".quote-history")).toHaveCount(1);
		await page.locator(".quote-history summary").click();
		await expect(page.locator(".quote-history")).toContainText(
			"Festival price",
		);
		await click(other, "Save estimate");
		await expect(other.getByText(/changed elsewhere/)).toBeVisible();
		await expect(other.locator("#line-1-rate")).toHaveValue("140");
		await other.close();
		const order = page.url();
		await click(page, "Orders");
		await click(page, "Usual rates");
		await page.getByRole("button", { name: /Cotton blouse.*Edit/ }).click();
		await page.getByLabel("Usual rate (₹)").fill("750");
		await click(page, "Save usual rate");
		await expect(page.getByText(/Usual rate saved/)).toBeVisible();
		await page.goto(order);
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹675");
		await click(page, "Copy item");
		await click(page, "Review additions");
		await click(page, "Confirm additions");
		await click(page, "Quote item");
		await page.getByRole("button", { name: /Use Cotton blouse/ }).click();
		await expect(page.locator("#line-0-rate")).toHaveValue("750");
	});

	test("Q04,Q07,A,B: festival set shares, profile totals, separate extra work", async ({
		page,
	}) => {
		await click(page, "Meena");
		const profile = page.url();
		await link(page, "New order");
		await dates(page, "Saree blouse");
		await click(page, "Increase quantity");
		await click(page, "Add item");
		await page
			.getByLabel("Wearer", { exact: true })
			.selectOption({ label: "Priya" });
		await dates(page, "Kurti");
		await page.getByLabel("Delivery date").fill("2027-01-04");
		await page.getByLabel("Trial date").fill("2027-01-02");
		await click(page, "Group into a set");
		await page.getByLabel("Garment set").selectOption({ label: "Start Set 1" });
		await click(page, "Add to Set 1");
		await dates(page, "Straight pant");
		await page.getByLabel("Delivery date").fill("2027-01-05");
		await click(page, "Review booking");
		await click(page, "Book order");
		await pieceButton(page, 1).click();
		await click(page, "Quote item");
		await expect(page.locator("#line-0-quantity")).toHaveValue("2");
		await page.locator("#line-0-rate").fill("600");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹1,200");
		await pieceButton(page, 2).click();
		await click(page, "Quote Set 1");
		await page.locator("#line-0-rate").fill("1000");
		await click(page, "Divide equally");
		await page.locator("#share-0").fill("650");
		await expect(page.locator(".share-check")).toContainText("₹150 over");
		await click(page, "Review price");
		await expect(page.getByRole("alert")).toContainText("Enter every share");
		await page.locator("#share-1").fill("350");
		await expect(page.locator(".share-check")).toContainText(
			"All ₹1,000 divided",
		);
		await layout(page);
		await click(page, "Review price");
		await layout(page);
		await click(page, "Confirm price");
		await expect(page.getByText("Order · Agreed ₹2,200")).toBeVisible();
		await pieceButton(page, 3).click();
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹350");
		await expect(page.locator(".quote-panel")).toContainText(
			"share is included",
		);
		await expect(page.getByRole("button", { name: "Quote item" })).toHaveCount(
			0,
		);
		await click(page, "Record payment");
		await page.getByLabel("Amount (₹)").fill("500");
		await click(page, "UPI");
		await page.getByLabel("Shop date").fill("2026-12-25");
		await page.getByLabel("Note (optional)").fill("Festival advance");
		await layout(page);
		await click(page, "Review entry");
		await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
		await layout(page);
		let sends = 0;
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().postData()?.includes("Festival advance")) {
				sends++;
				await route.fetch();
				await route.abort();
			} else await route.continue();
		});
		await click(page, "I received ₹500");
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		const pending = await page.evaluate(() => {
			const key = Object.keys(sessionStorage).find((key) =>
				key.startsWith("pending-payment:"),
			);
			return key ? sessionStorage.getItem(key) : null;
		});
		expect(pending).toMatch(/^payment:[a-f0-9-]+:[a-f0-9-]+:[a-f0-9-]+$/);
		await expect(
			page.getByRole("button", { name: "Preview customer copy" }),
		).toHaveCount(0);
		await click(page, "Check and retry");
		await expect(page.getByText(/Save confirmed/)).toBeVisible();
		expect(sends).toBe(1);
		await page.unroute("**/_serverFn/**");
		await page.reload();
		await expect(page.getByText("Order · Agreed ₹2,200")).toBeVisible();
		await expect(page.locator(".order-money")).toContainText("₹1,700 due");
		await expect(page.locator(".order-money")).toContainText(
			"Received after refunds₹500",
		);
		await expect(page.locator(".order-money")).toContainText(
			"Price reductions₹0",
		);
		await page.locator(".order-money summary").click();
		await expect(page.locator(".order-money li")).toHaveCount(1);
		await expect(page.locator(".order-money li")).toContainText(
			"Received ₹500 · UPI",
		);
		await layout(page);
		const bookingRef =
			"#" + new URL(page.url()).searchParams.get("id")!.slice(0, 8);
		await festivalCopy(page);
		await click(page, "Orders");
		await page.getByLabel("Search orders by name, phone or work").fill("pant");
		const found = page
			.locator(".order-ledger a")
			.filter({ hasText: bookingRef })
			.filter({ hasText: "Straight pant" });
		await found.click();
		const festival = [
			"₹1,700 due",
			"Saree blouse × 2 · Meena",
			"Straight pant · Priya",
		];
		await checkCopy(page, festival);
		await expect(pieceButton(page, 3)).toHaveAttribute("aria-pressed", "true");
		await page.goto(profile);
		await expect(page.locator("[data-order]")).toContainText("Agreed ₹1,200");
		await expect(page.locator("[data-order]")).toContainText(
			"Whole order · ₹1,700 due",
		);
		await click(page, "Priya");
		await expect(page.locator("[data-order]")).toContainText("Agreed ₹1,000");
		await expect(page.locator("[data-order]")).toContainText(
			"Whole order · ₹1,700 due",
		);
		await page.locator("[data-order]").click();
		await checkCopy(page, festival);
		await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
		for (const [method, amount, confirm] of [
			["Cash", "700", "₹700"],
			["UPI", "1000", "₹1,000"],
		] as const) {
			await click(page, "Record payment");
			await page.getByLabel("Amount (₹)").fill(amount);
			await click(page, method);
			await click(page, "Review entry");
			await click(page, "I received " + confirm);
		}
		await expect(page.locator(".order-money")).toContainText(
			"Received after refunds₹2,200",
		);
		await expect(page.locator(".money-balance")).toHaveText("₹0 due");
		await click(page, "Quote additional work");
		await page.locator("#line-0-description").fill("Extra embroidery");
		await page.locator("#line-0-rate").fill("125");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.getByText("Order · Agreed ₹2,325")).toBeVisible();
		await expect(page.locator(".quote-history")).toHaveCount(2);
		await expect(page.locator(".quote-history").last()).toContainText(
			"Added after booking",
		);
		await expect(page.locator(".money-balance")).toHaveText("₹125 due");
		await checkCopy(
			page,
			["₹125 due", "Added after booking", "Extra embroidery", "Agreed ₹2,325"],
			/₹1,700/,
		);
		await click(page, "Orders");
		await expect(page.getByRole("link", { name: /Agreed ₹2,325/ })).toHaveCount(
			1,
		);
	});

	test("Q06, Q11: override, no-charge fabric, precommit retry, split and reopen", async ({
		page,
	}) => {
		await link(page, "New order");
		await dates(page, "Saree blouse");
		await page.getByLabel("Quantity", { exact: true }).fill("3");
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("350");
		await click(page, "Charge details");
		await page.locator("#line-0-override").fill("1000");
		await expect(page.locator("#line-0-override")).toHaveValue("1000");
		await expect(page.locator(".quote-footer")).toContainText("₹1,000");
		await click(page, "Add charge");
		await click(page, "Fabric");
		await page.locator("#line-1-supplier").selectOption("Customer");
		await page.locator("#line-1-quantity").fill("2.125");
		await page.locator("#line-1-unit").fill("metre");
		await click(page, "Add charge");
		await click(page, "Other charges");
		await click(page, "Remove charge");
		await page.setViewportSize({ width: 320, height: 700 });
		await page.addStyleTag({ content: "html{font-size:200%}" });
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(320);
		await click(page, "Review price");
		await expect(page.locator(".charge-row").first()).toContainText(
			"Calculated ₹1,050 · Fixed amount",
		);
		await expect(page.locator(".quote-totals")).toContainText("₹1,000");
		const writes: string[] = [];
		await page.route("**/_serverFn/**", async (route) => {
			const data = route.request().postData();
			if (data?.includes("2.125")) {
				writes.push(data);
				if (writes.length === 1) {
					await route.abort();
					return;
				}
			}
			await route.continue();
		});
		await click(page, "Confirm price");
		await click(page, "Check and retry");
		await expect(page.getByText(/Save confirmed/)).toBeVisible();
		expect(writes).toHaveLength(2);
		expect(writes[0]).toBe(writes[1]);
		await page.reload();
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().postData()?.includes('"split"')) {
				await route.fetch();
				await route.abort();
			} else await route.continue();
		});
		for (let n = 0; n < 2; n++) {
			if (n) await pieceButton(page, 1).click();
			await click(page, "Split off one");
			await click(page, "Confirm split");
			if (!n) {
				await click(page, "Check and retry");
				await expect(page.getByText(/Save confirmed/)).toBeVisible();
				await page.unroute("**/_serverFn/**");
			}
			await expect(page.locator(".pieces li")).toHaveCount(n + 2);
		}
		await page.reload();
		await expect(page.getByText("Order · Agreed ₹1,000")).toBeVisible();
		await expect(pieceButton(page, 1)).toContainText("₹333.34");
		await expect(pieceButton(page, 2)).toContainText("₹333.33");
		await expect(pieceButton(page, 3)).toContainText("₹333.33");
		await page.locator(".quote-history summary").click();
		await expect(page.locator(".quote-history")).toContainText("No charge");
		await expect(page.locator(".quote-history")).toContainText("Replaced");
		await layout(page);
	});

	test("Q03: a flat service price, discard an incomplete estimate and hold without repricing", async ({
		page,
	}) => {
		await link(page, "New order");
		await dates(page, "Saree fall");
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Quote item");
		await click(page, "Save estimate");
		await expect(page.locator(".quote-panel")).toContainText(
			"Estimate incomplete",
		);
		await click(page, "Edit estimate");
		await click(page, "Charge details");
		await page.locator("#line-0-override").fill("85.25");
		await click(page, "Save estimate");
		await expect(page.locator(".quote-panel")).toContainText("Estimate ₹85.25");
		await click(page, "Edit estimate");
		page.once("dialog", (d) => d.accept());
		await click(page, "Discard estimate");
		await expect(page.locator(".quote-panel")).toContainText("Price not set");
		await click(page, "Quote item");
		await click(page, "Charge details");
		await page.locator("#line-0-override").fill("85.25");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹85.25");
		await click(page, "Put on hold");
		await page.getByLabel("Reason for hold").fill("Waiting for thread");
		await click(page, "Confirm hold");
		await click(page, "Edit details");
		await page.getByLabel("Delivery date").fill("2027-01-05");
		await click(page, "Save changes");
		await expect(
			page.getByRole("button", { name: "Resume work" }),
		).toBeVisible();
		await page.reload();
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹85.25");
		await expect(page.locator(".quote-history")).toHaveCount(1);
	});
});

test("Q13: rate loading, retry, search, local changes and keyboard return", async ({
	page,
}) => {
	await family(page);
	const profile = page.url();
	await link(page, "Orders");
	let release!: () => void;
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	let stopped = false;
	await page.route("**/_serverFn/**", async (route) => {
		if (!stopped && route.request().postData()?.includes('"rates"')) {
			stopped = true;
			await blocked;
			await route.abort();
		} else await route.continue();
	});
	await click(page, "Usual rates");
	try {
		await expect(page.getByText("Loading usual rates…")).toBeVisible();
	} finally {
		release();
	}
	await expect(page.getByText(/Couldn’t load rates/)).toBeVisible();
	await click(page, "Retry");
	await expect(page.getByText("Add your first rate")).toBeVisible();
	await click(page, "Save usual rate");
	await expect(page.locator("#description")).toBeFocused();
	for (const [name, price] of [
		["Cotton blouse", "600"],
		["Silk blouse with hand embroidery", "123456.78"],
	] as const) {
		if (price !== "600") await click(page, "Add rate");
		await page.locator("#description").fill(name);
		await page.locator("#rate").fill(price);
		await click(page, "Save usual rate");
		await expect(page.locator(".rate-list")).toContainText(name);
	}
	await page.getByLabel("Find a usual rate").fill("zip");
	await expect(page.getByText(/No matching rates/)).toBeVisible();
	await page.getByLabel("Find a usual rate").fill("silk");
	await expect(page.locator(".rate-list button")).toHaveCount(1);
	await expect(page.locator(".rate-list")).toContainText("₹1,23,456.78");
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 844 });
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(width);
		const lines = await page
			.locator(".rate-list .workshop-value")
			.evaluate((el) => {
				const amount = document.createRange();
				amount.selectNodeContents(el.firstChild!);
				return amount.getClientRects().length;
			});
		expect(lines).toBe(1);
	}
	await page.keyboard.press("Escape");
	await expect(
		page.getByRole("button", { name: "Usual rates", exact: true }),
	).toBeFocused();
	await page.goto(profile);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await page.setViewportSize({ width: 390, height: 844 });
	await click(page, "Quote item");
	await expect(page.getByRole("button", { name: "All rates" })).toBeVisible();
	await expect(page.locator(".quote-editor :is(input,select)")).toHaveCount(1);
	await click(page, "All rates");
	await expect(page.locator("#rate-search")).toBeFocused();
	await page.locator("#rate-search").fill("cotton");
	await page.locator(".rate-list button").press("Enter");
	const rate = page.locator("#line-0-rate");
	await expect(rate).toBeFocused();
	await expect(rate).toHaveValue("600");
	await expect(rate).toHaveAttribute("inputmode", "decimal");
	await rate.fill("650.50");
	await expect(page.locator(".quote-footer [aria-live=polite]")).toContainText(
		"₹650.50",
	);
	page.once("dialog", (d) => d.dismiss());
	await click(page, "Cancel");
	await expect(rate).toHaveValue("650.50");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹650.50");
	await click(page, "Orders");
	await click(page, "Usual rates");
	await expect(page.locator(".rate-list button").first()).toContainText("₹600");
});
test("Q14: materials, hidden error links, fractional charges, focus and zoom", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await page.setViewportSize({ width: 390, height: 844 });
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("600");
	await click(page, "Add charge");
	await click(page, "Fabric");
	await page.locator("#line-1-supplier").selectOption("Customer");
	await expect(page.locator("#line-1-rate")).toHaveCount(0);
	await click(page, "Add charge");
	await click(page, "Lining");
	await page.locator("#line-2-rate").fill("100.25");
	await page.locator("#line-2-quantity").fill("1.125");
	await page.locator("#line-2-unit").fill("metre");
	await click(page, "Add charge");
	await click(page, "Padding");
	await page.locator("#line-3-supplier").selectOption("Tailor");
	await page.locator("#line-3-rate").fill("35");
	await expect(page.locator(".charge-edit")).toHaveCount(1);
	await click(page, "Review price");
	await page.getByRole("button", { name: /Charge 3.*supplies/ }).click();
	await expect(page.locator("#line-2-supplier")).toBeFocused();
	await page.locator("#line-2-supplier").selectOption("Tailor");
	await expect(page.locator(".quote-footer")).toContainText("₹747.78");
	await expect(page.locator(".quote-footer")).toHaveCSS("position", "sticky");
	await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
	for (let n = 0; n < 8; n++) {
		await page.keyboard.press("Tab");
		await page.waitForFunction(
			() => {
				const el = document.activeElement!;
				const footer = document.querySelector(".quote-footer")!;
				const rect = el.getBoundingClientRect();
				return (
					rect.top >= 0 &&
					rect.bottom <=
						(footer.contains(el)
							? innerHeight
							: footer.getBoundingClientRect().top)
				);
			},
			undefined,
			{ timeout: 1500 },
		);
	}
	await page.setViewportSize({ width: 390, height: 370 });
	await expect(page.locator(".quote-footer")).toHaveCSS("position", "static");
	await page.setViewportSize({ width: 320, height: 720 });
	await expect(page.locator(".quote-editor button").first()).toHaveCSS(
		"transition-property",
		"none",
	);
	const check = async () => {
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBe(320);
		const small = await page
			.locator(".quote-editor :is(button,summary,input,select):visible")
			.evaluateAll((nodes) =>
				nodes
					.filter(
						(e) =>
							Math.min(
								e.getBoundingClientRect().width,
								e.getBoundingClientRect().height,
							) < 48,
					)
					.map((e) => e.outerHTML.slice(0, 100)),
			);
		expect(small).toEqual([]);
	};
	await check();
	await click(page, "Review price");
	await expect(page.locator(".quote-editor")).toContainText("1.125 metre");
	await expect(page.locator(".quote-editor")).toContainText("No charge");
	await check();
	await click(page, "Confirm price");
	await page.reload();
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹747.78");
});

test("Q15: half paise per line, retry estimate, duplicate confirmation and denied access", async ({
	page,
	browser,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	for (const n of [0, 1]) {
		if (n) {
			await click(page, "Add charge");
			await click(page, "Customisation and alteration");
		}
		await page.locator("#line-" + n + "-rate").fill("0.01");
		await click(page, "Charge details");
		await page.locator("#line-" + n + "-quantity").fill("0.5");
	}
	await expect(page.locator(".quote-footer")).toContainText("₹0.02");
	const writes: string[] = [];
	await page.route("**/_serverFn/**", async (route) => {
		const data = route.request().postData();
		if (data?.includes('"estimate"')) {
			writes.push(data);
			if (writes.length === 1) return route.abort();
		}
		if (data?.includes('"confirm"')) {
			const first = await route.fetch();
			const repeat = await route.fetch();
			expect(await first.text()).toContain('"saved"');
			expect(await repeat.text()).toContain('"saved"');
			return route.fulfill({ response: repeat });
		}
		return route.continue();
	});
	await click(page, "Save estimate");
	await click(page, "Check and retry");
	await expect(page.locator(".quote-panel")).toContainText("Estimate ₹0.02");
	expect(writes).toHaveLength(2);
	expect(writes[0]).toBe(writes[1]);
	await page.reload();
	await click(page, "Edit estimate");
	await click(page, "Review price");
	await expect(page.locator(".charge-row .workshop-value")).toHaveText([
		"₹0.01",
		"₹0.01",
	]);
	await click(page, "Confirm price");
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹0.02");
	await page.reload();
	await expect(page.locator(".quote-history")).toHaveCount(1);
	const visitor = await browser.newPage();
	await visitor.goto(page.url());
	await expect(visitor.getByLabel("Email")).toBeVisible();
	await studio(visitor);
	await visitor.goto(page.url());
	await expect(visitor.getByText("Couldn’t open this order.")).toBeVisible();
	await expect(visitor.getByText(/₹0\.02/)).toHaveCount(0);
	await visitor.close();
});

test("Q16: customer supplies cannot be charged through a negotiated total", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await click(page, "Charge details");
	await page.locator("#line-0-category").selectOption("Lining");
	await page.locator("#line-0-rate").fill("125");
	page.once("dialog", (d) => d.accept());
	await page.locator("#line-0-supplier").selectOption("Customer");
	await expect(page.locator("#line-0-rate")).toHaveCount(0);
	await click(page, "Discount or final price");
	await page.locator("#final").fill("125");
	await page.locator("#reason").fill("Lining");
	await click(page, "Review price");
	await expect(page.getByRole("alert").first()).toContainText(
		"Customer supplies are free",
	);
	await expect(page.getByRole("button", { name: "Confirm price" })).toHaveCount(
		0,
	);
	await page.locator("#final").clear();
	await page.locator("#reason").clear();
	await click(page, "Add charge");
	await click(page, "Stitching");
	await page.locator("#line-1-rate").fill("600");
	await click(page, "Review price");
	await expect(page.locator(".quote-totals")).toContainText("₹600");
	await expect(page.locator(".charge-row").first()).toContainText("No charge");
	await click(page, "Confirm price");
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹600");
});

test("Q17: large prices remain readable and a separately priced set leaves its other garment unpriced", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Kurti");
	await click(page, "Group into a set");
	await page.getByLabel("Garment set").selectOption("1");
	await click(page, "Add to Set 1");
	await dates(page, "Straight pant");
	await click(page, "Review booking");
	await click(page, "Book order");
	await page.setViewportSize({ width: 320, height: 844 });
	await pieceButton(page, 1).click();
	await click(page, "Quote item");
	const rate = page.locator("#line-0-rate");
	await rate.fill("92233720368547758.07");
	await expect(
		rate.evaluate((el) => el.scrollWidth <= el.clientWidth),
	).resolves.toBe(true);
	await click(page, "Review price");
	const total = page.locator(".quote-totals .workshop-value");
	await expect(total).toHaveText("₹92,23,37,20,36,85,47,758.07");
	await expect(
		total.evaluate((el) => {
			const range = document.createRange();
			range.selectNodeContents(el);
			return range.getClientRects().length;
		}),
	).resolves.toBe(1);
	await click(page, "Confirm price");
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(pieceButton(page, 1)).toContainText(
		"Agreed ₹92,23,37,20,36,85,47,758.07",
	);
	await pieceButton(page, 2).click();
	await expect(page.locator(".quote-panel")).toContainText("Price not set");
	await expect(page.locator(".quote-panel")).toContainText(
		"Each piece is priced separately",
	);
	await expect(page.locator(".quote-panel")).not.toContainText(
		"Includes this item",
	);
});

test("Q18: confirmation races a design edit and a split without accepting a stale price", async ({
	page,
	context,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Increase quantity");
	await click(page, "Review booking");
	await click(page, "Book order");
	await expect(page.locator(".quote-panel")).toBeVisible();
	const other = await context.newPage();
	await other.goto(page.url());
	for (const action of ["design", "split"]) {
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("600");
		await click(page, "Review price");
		let release!: () => void;
		const paused = new Promise<void>((resolve) => {
			release = resolve;
		});
		const request = page.waitForRequest(
			(r) => !!r.postData()?.includes('"confirm"'),
		);
		await page.route("**/_serverFn/**", async (route) => {
			if (route.request().postData()?.includes('"confirm"')) {
				await paused;
			}
			return route.continue();
		});
		await click(page, "Confirm price");
		await request;
		try {
			if (action === "design") {
				await click(other, "Edit details");
				await optional(other);
				await other.getByLabel("Design", { exact: true }).fill("Puff sleeves");
				await click(other, "Save changes");
				await expect(other.getByText("Puff sleeves")).toBeVisible();
			} else {
				await click(other, "Split off one");
				await click(other, "Confirm split");
				await expect(other.locator(".pieces li")).toHaveCount(2);
			}
		} finally {
			release();
		}
		await expect(page.getByText(/changed elsewhere/)).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Confirm price" }),
		).toBeDisabled();
		await expect(page.locator(".quote-totals")).toContainText("₹1,200");
		if (action === "design")
			await expect(page.locator(".quote-editor [role=alert]")).toContainText(
				"Puff sleeves",
			);
		page.once("dialog", (d) => d.accept());
		await click(page, "Use saved order");
		await page.unroute("**/_serverFn/**");
		await expect(page.locator(".quote-panel")).toContainText("Price not set");
	}
	await expect(page.locator(".pieces li")).toHaveCount(2);
	await other.close();
});

test("Q19: rate changes preserve a held garment and its copy starts unpriced", async ({
	page,
}) => {
	await family(page);
	const profile = page.url();
	await link(page, "Orders");
	await click(page, "Usual rates");
	await page.getByLabel("Work or material").fill("Blouse");
	await page.getByLabel("Usual rate (₹)").fill("600");
	await click(page, "Save usual rate");
	await expect(page.locator(".rate-list")).toContainText("₹600");
	await page.goto(profile);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.getByRole("button", { name: /Use Blouse/ }).click();
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹600");
	const order = page.url();
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Missing fabric");
	await click(page, "Confirm hold");
	await click(page, "Orders");
	await click(page, "Usual rates");
	await page.locator(".rate-list button").click();
	await page.getByLabel("Usual rate (₹)").fill("750");
	await click(page, "Save usual rate");
	await expect(page.locator(".rate-list")).toContainText("₹750");
	await page.goto(order);
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹600");
	await click(page, "Copy item");
	await click(page, "Review additions");
	await click(page, "Confirm additions");
	await expect(page.locator(".quote-panel")).toContainText("Price not set");
	await expect(page.locator(".quote-history")).toHaveCount(0);
	await click(page, "Quote item");
	await page.getByRole("button", { name: /Use Blouse/ }).click();
	await expect(page.locator("#line-0-rate")).toHaveValue("750");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".order-price")).toContainText("Agreed ₹1,350");
	await page.reload();
	await expect(pieceButton(page, 1)).toContainText("On hold");
	await expect(pieceButton(page, 1)).toContainText("Agreed ₹600");
	await expect(pieceButton(page, 2)).toContainText("Agreed ₹750");
	await expect(pieceButton(page, 2)).not.toContainText("On hold");
});

async function simpleBooking(
	page: Page,
	price?: string,
	credentials?: { email: string; password: string },
) {
	await family(page, credentials);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	if (price) {
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill(price);
		await click(page, "Review price");
		await click(page, "Confirm price");
	}
	await expect(page.locator(".order-money")).toBeVisible();
}
async function reviewMoney(
	page: Page,
	button: string,
	amount: string,
	note: string,
) {
	await click(page, button);
	await page.locator("#pay-amount").fill(amount);
	if (button !== "Give credit") await click(page, "Cash");
	await page.locator("#pay-note").fill(note);
	await click(page, "Review entry");
}
async function correctLast(page: Page, amount: string) {
	await page.locator(".money-history summary").click();
	await page.locator(".money-history li").first().getByRole("button").click();
	await click(page, "Undo all " + amount);
	await page.locator("#pay-note").fill("Typing mistake");
	await click(page, "Review entry");
	await click(page, "Correct by " + amount);
	await expect(page.locator(".client-feedback")).toContainText(
		"Money entry saved",
	);
}
test("M11: shop date uses the server and a failed refresh locks money actions", async ({
	page,
}) => {
	await simpleBooking(page, "675");
	const shopToday = new Intl.DateTimeFormat("sv-SE", {
		timeZone: "Asia/Kolkata",
	}).format(new Date());
	await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
	await click(page, "Record payment");
	await expect(page.getByLabel("Shop date")).toHaveValue(shopToday);
	await expect(page.getByLabel("Shop date")).toHaveAttribute("max", shopToday);
	await page.locator("#pay-amount").fill("500");
	await click(page, "UPI");
	await page.locator("#pay-note").fill("Committed entry");
	await click(page, "Review entry");
	let failRead = false;
	await page.route("**/_serverFn/**", async (route) => {
		const data = route.request().postData();
		if (data?.includes("Committed entry")) failRead = true;
		if (failRead && data?.includes('"open"')) return route.abort();
		await route.continue();
	});
	await click(page, "I received ₹500");
	await expect(page.locator(".client-feedback")).toContainText(
		"Money entry saved. Couldn’t load the new balance",
	);
	await expect(
		page.getByRole("button", { name: "Record payment" }),
	).toBeDisabled();
	await expect(
		page.getByRole("button", { name: "Give credit" }),
	).toBeDisabled();
	await expect(page.locator("[data-return=slip]")).toBeDisabled();
	failRead = false;
	await click(page, "Retry");
	await expect(page.locator(".money-balance")).toHaveText("₹175 due");
	await expect(
		page.getByRole("button", { name: "Record payment" }),
	).toBeEnabled();
	await expect(page.locator(".money-history li")).toHaveCount(1);
});
test("M12: recover an unacknowledged committed entry after signing in again", async ({
	page,
}) => {
	const credentials = {
		email: crypto.randomUUID() + "@example.test",
		password: crypto.randomUUID(),
	};
	await simpleBooking(page, "675", credentials);
	const originalOrder = page.url();
	await reviewMoney(page, "Record payment", "500", "Before sign-out");
	let writes = 0;
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes("Before sign-out")) {
			writes++;
			const committed = await route.fetch();
			expect(committed.ok()).toBe(true);
			expect(await committed.text()).toContain('"saved"');
			return route.abort();
		}
		await route.continue();
	});
	await click(page, "I received ₹500");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await click(page, "Sign out");
	await expect(page).toHaveURL(/\/sign-in$/);
	await expect(page.getByText("Meena", { exact: true })).toHaveCount(0);
	await studio(page);
	await page.goto(originalOrder);
	await expect(page.getByText("Couldn’t open this order.")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Check previous save" }),
	).toHaveCount(0);
	await click(page, "Sign out");
	await expect(page).toHaveURL(/\/sign-in$/);
	await page.getByLabel("Email").fill(credentials.email);
	await page.getByLabel("Password").fill(credentials.password);
	await click(page, "Sign in");
	await link(page, "Orders");
	await expect(
		page.getByText(/Don’t collect or enter money again/),
	).toBeVisible();
	await click(page, "Check previous save");
	await expect(page.locator(".client-feedback")).toContainText(
		"Save confirmed",
	);
	await expect(page.locator(".money-balance")).toHaveText("₹175 due");
	await expect(page.locator(".money-history li")).toHaveCount(1);
	expect(writes).toBe(1);
});
test("M13: refund, credit and correction each recover from both write interruptions", async ({
	page,
}) => {
	await simpleBooking(page, "675");
	await reviewMoney(page, "Record payment", "700", "Cash received");
	await click(page, "I received ₹700");
	for (const entry of [
		{
			button: "Record refund",
			amount: "25",
			confirm: "I returned ₹25",
			due: "₹0 due",
		},
		{
			button: "Give credit",
			amount: "100",
			confirm: "Give credit of ₹100",
			due: "₹100 owed back to customer",
		},
		{
			button: null,
			amount: "40",
			confirm: "Correct by ₹40",
			due: "₹60 owed back to customer",
		},
	]) {
		const note = `${entry.confirm} interrupted`;
		if (entry.button) await reviewMoney(page, entry.button, entry.amount, note);
		else {
			await page.locator(".money-history summary").click();
			await page
				.locator(".money-history li")
				.first()
				.getByRole("button")
				.click();
			await page.locator("#pay-amount").fill(entry.amount);
			await page.locator("#pay-note").fill(note);
			await click(page, "Review entry");
		}
		const writes: string[] = [];
		const poll = "**/_serverFn/**";
		await page.route(poll, async (route) => {
			const data = route.request().postData();
			if (!data?.includes(note)) return route.continue();
			writes.push(data);
			if (writes.length === 2) await route.fetch();
			return route.abort();
		});
		await click(page, entry.confirm);
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		await click(page, "Check and retry");
		await expect.poll(() => writes.length).toBe(2);
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		await click(page, "Check and retry");
		await expect(page.getByText(/Save confirmed/)).toBeVisible();
		await expect(page.locator(".money-balance")).toHaveText(entry.due);
		expect(writes).toHaveLength(2);
		expect(writes[0]).toBe(writes[1]);
		await page.unroute(poll);
	}
	await expect(page.locator(".money-history li")).toHaveCount(4);
	await expect(page.locator(".order-money")).toContainText(
		"Received after refunds₹675",
	);
});
test("M01: refund, corrections and non-cash credit keep the ₹675 agreement", async ({
	page,
}) => {
	await simpleBooking(page, "675");
	await reviewMoney(page, "Record payment", "700", "Advance");
	await click(page, "I received ₹700");
	const balance = page.locator(".money-balance");
	await expect(balance).toHaveText("₹25 owed back to customer");
	await checkCopy(page, ["₹25 owed back to customer"], /Refunded/);
	await reviewMoney(page, "Record refund", "25", "Change");
	await click(page, "I returned ₹25");
	await expect(balance).toHaveText("₹0 due");
	await checkCopy(
		page,
		["Settled · ₹0 due", "Refunded ₹25", "Received after refunds ₹675"],
		/delivered/i,
	);
	await correctLast(page, "₹25");
	await expect(balance).toHaveText("₹25 owed back to customer");
	await reviewMoney(page, "Record refund", "200", "Returned today");
	await click(page, "I returned ₹200");
	await reviewMoney(page, "Give credit", "100", "Agreed reduction");
	await expect(page.locator("#pay-method")).toHaveCount(0);
	await click(page, "Give credit of ₹100");
	await expect(balance).toHaveText("₹75 due");
	await checkCopy(
		page,
		["Price reductions ₹100", "₹75 due", "Refunded ₹200"],
		/Refunded ₹25/,
	);
	await correctLast(page, "₹100");
	await page.reload();
	await expect(balance).toHaveText("₹175 due");
	await expect(page.locator(".order-money")).toContainText(
		"Received after refunds₹500",
	);
	await expect(page.locator(".quote-panel")).toContainText("Agreed ₹675");
	await page.locator(".money-history summary").click();
	await expect(page.locator(".money-history li")).toHaveCount(6);
	await expect(page.locator(".money-history")).toContainText("Fully corrected");
	await layout(page);
});
test("M02: before pricing, precommit retry, stale receipt and reload after commit", async ({
	page,
	context,
}) => {
	await simpleBooking(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await reviewMoney(other, "Record payment", "500", "Second entry");
	await reviewMoney(page, "Record payment", "500", "First entry");
	const writes: string[] = [];
	await page.route("**/_serverFn/**", async (route) => {
		const data = route.request().postData();
		if (data?.includes("First entry")) {
			writes.push(data);
			if (writes.length === 1) return route.abort();
		}
		await route.continue();
	});
	await click(page, "I received ₹500");
	await click(page, "Check and retry");
	await expect(page.locator(".order-money")).toContainText(
		"Received after refunds₹500",
	);
	expect(writes).toHaveLength(2);
	expect(writes[0]).toEqual(writes[1]);
	await expect(page.locator(".money-balance")).toHaveText(
		"Total not agreed yet",
	);
	await expect(other.getByText(/Saved order changed/)).toBeVisible();
	await expect(
		other.getByRole("button", { name: "I received ₹500" }),
	).toBeDisabled();
	await click(other, "Review with saved details");
	await expect(other.locator("#pay-note")).toHaveValue("Second entry");
	await click(other, "Review entry");
	await expect(other.getByText(/same amount, date and method/)).toBeVisible();
	let sent = 0;
	await other.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes("Second entry")) {
			sent++;
			await route.fetch();
			return route.abort();
		}
		await route.continue();
	});
	await other.getByRole("button", { name: "I received ₹500" }).dblclick();
	await expect(other.getByText(/Save not confirmed/)).toBeVisible();
	await other.reload();
	await click(other, "Check previous save");
	await expect(other.getByText(/Save confirmed/)).toBeVisible();
	expect(sent).toBe(1);
	await expect(other.locator(".order-money")).toContainText(
		"Received after refunds₹1,000",
	);
	await correctLast(other, "₹500");
	await reviewMoney(other, "Record payment", "450", "Corrected amount");
	await click(other, "I received ₹450");
	await expect(other.locator(".order-money")).toContainText(
		"Received after refunds₹950",
	);
	await other.close();
});
test("M03: paise, keyboard errors, large money, date and contact-only history", async ({
	page,
}) => {
	await simpleBooking(page, "112.78");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 320, height: 680 });
	await click(page, "Record payment");
	await expect(page.locator("#pay-amount")).toHaveAttribute(
		"inputmode",
		"decimal",
	);
	await page.locator("#pay-amount").fill("100.001");
	await click(page, "Review entry");
	await expect(
		page.getByRole("alert").filter({ hasText: "Check the entry" }),
	).toBeFocused();
	await page
		.getByRole("alert")
		.filter({ hasText: "Check the entry" })
		.getByRole("button")
		.first()
		.click();
	await expect(page.locator("#pay-amount")).toBeFocused();
	await page.locator("#pay-amount").fill("92233720368547758.07");
	await click(page, "UPI");
	await page.locator("#pay-day").fill("2026-01-31");
	await click(page, "Review entry");
	await expect(page.locator(".money-review")).toContainText(
		"₹92,23,37,20,36,85,47,758.07",
	);
	await page.addStyleTag({ content: "html{font-size:200%}" });
	await layout(page);
	await page.keyboard.press("Escape");
	await expect(page.locator("#pay-day")).toHaveValue("2026-01-31");
	await layout(page);
	await page.locator("#pay-amount").fill("100.01");
	await click(page, "Review entry");
	await click(page, "I received ₹100.01");
	await reviewMoney(page, "Give credit", "0.77", "Rounding");
	await click(page, "Give credit of ₹0.77");
	await expect(page.locator(".money-balance")).toHaveText("₹12 due");
	await page.locator(".money-history summary").click();
	await expect(page.locator(".money-history")).toContainText("31 Jan 2026");
	await link(page, "Wearer profile");
	await click(page, "Meena");
	await expect(page.locator("[data-order]")).toContainText("Contact only");
	await expect(page.locator("[data-order]")).toContainText(
		"Whole order · ₹12 due",
	);
	await expect(page.locator("[data-order]")).not.toContainText("blouse");
});

test("M04: held work, long wearer, denied visitor and fencing an uncommitted payment after reload", async ({
	page,
	browser,
}) => {
	await family(page);
	await click(page, "Edit wearer");
	await page.getByLabel("Name (required)").fill("Priya".repeat(19));
	await click(page, "Save wearer");
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Waiting for cloth");
	await click(page, "Confirm hold");
	await click(page, "Record payment");
	await page.setViewportSize({ width: 320, height: 720 });
	await page.locator("#pay-amount").fill("123456.78");
	await click(page, "UPI");
	await page.locator("#pay-note").fill("Fence test");
	await expect(
		page
			.locator(".money-editor :is(button,input,select)")
			.evaluateAll((controls) =>
				controls.every((el) => {
					const box = el.getBoundingClientRect();
					return box.width >= 48 && box.height >= 48;
				}),
			),
	).resolves.toBe(true);
	await page.addStyleTag({ content: "html{font-size:200%}" });
	await layout(page);
	await click(page, "Review entry");
	await layout(page);
	const visitor = await browser.newContext();
	let refused = false;
	await page.route("**/_serverFn/**", async (route) => {
		const request = route.request();
		if (!request.postData()?.includes("Fence test")) return route.continue();
		const response = await visitor.request.post(request.url(), {
			headers: {
				"Content-Type": "application/json",
				origin: new URL(page.url()).origin,
				"x-tsr-serverfn": "true",
			},
			data: request.postData()!,
		});
		refused =
			[401, 403].includes(response.status()) ||
			(await response.text()).includes("denied");
		await route.abort();
	});
	await click(page, "I received ₹1,23,456.78");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await visitor.close();
	expect(refused).toBe(true);
	await page.reload();
	await click(page, "Check previous save");
	await expect(page.getByText(/No confirmed save yet/)).toBeVisible();
	await expect(
		page.locator(".client-profile[inert] [data-return=payment]"),
	).toHaveCount(1);
	await expect(
		page.locator(".client-profile[inert] [data-return=slip]"),
	).toHaveCount(1);
	await click(page, "Stop attempt");
	await expect(page.getByText(/Attempt stopped/)).toBeVisible();
	await reviewMoney(page, "Record payment", "0.01", "Token");
	await click(page, "I received ₹0.01");
	await expect(page.locator(".order-money")).toContainText(
		"Received after refunds₹0.01",
	);
	await expect(page.getByRole("button", { name: "Resume work" })).toBeVisible();
	await click(page, "Orders");
	await page.getByLabel("Search orders by name, phone or work").fill("555");
	await expect(page.locator("[data-order]")).toContainText(
		"Received after refunds ₹0.01",
	);
});

test("M05: deliberate confirmation, exact remainder, short keyboard viewport and held work", async ({
	page,
}) => {
	await simpleBooking(page, "675");
	await page.setViewportSize({ width: 320, height: 400 });
	await click(page, "Record payment");
	const amount = page.locator("#pay-amount");
	await expect(amount).toHaveValue("");
	await expect(page.locator(".money-method [aria-pressed=true]")).toHaveCount(
		0,
	);
	await amount.fill("200");
	await page.evaluate(() => {
		const vv = window.visualViewport!;
		Object.defineProperty(vv, "height", { configurable: true, value: 195 });
		vv.dispatchEvent(new Event("resize"));
	});
	await expect
		.poll(async () => {
			const r = (await amount.boundingBox())!;
			return r.y >= 0 && r.y + r.height <= 195;
		})
		.toBe(true);
	await page.evaluate(() => {
		Reflect.deleteProperty(window.visualViewport!, "height");
		window.visualViewport!.dispatchEvent(new Event("resize"));
	});
	await click(page, "Cash");
	await expect(page.locator(".money-preview")).toContainText("₹475 due");
	await amount.press("Enter");
	await expect(page.locator(".money-editor h1")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.locator(".money-review")).toContainText("₹200");
	await page.keyboard.press("Escape");
	await expect(amount).toHaveValue("200");
	await page.getByRole("button", { name: "Review entry" }).dblclick();
	await click(page, "I received ₹200");
	await expect(page.locator(".client-feedback")).toContainText("₹475 due");
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Waiting for cloth");
	await click(page, "Confirm hold");
	await click(page, "Record payment");
	await click(page, "Use balance ₹475");
	await expect(amount).toHaveValue("475");
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	await page.getByRole("button", { name: "UPI" }).press("Space");
	await expect(
		page.getByRole("button", { name: "UPI", pressed: true }),
	).toBeFocused();
	await expect(page.locator(".money-preview")).toContainText("₹0 due");
	await click(page, "Review entry");
	await click(page, "I received ₹475");
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	await expect(page.locator(".order-money")).toContainText("held work");
	await expect(
		page.locator(".job-sheet").getByText("3 Jan 2027", { exact: true }).first(),
	).toBeVisible();
	await click(page, "Record payment");
	await expect(page.getByText(/Use balance/)).toHaveCount(0);
});

test("M06: cancel to original entry, partial corrections and navigating back from a correction", async ({
	page,
}) => {
	await simpleBooking(page, "2200");
	await reviewMoney(page, "Record payment", "500", "Misread amount");
	await click(page, "I received ₹500");
	await page.locator(".money-history summary").click();
	const correct = page.getByRole("button", { name: /Correct entry/ });
	await correct.click();
	await expect(page.locator("#pay-amount")).toHaveValue("");
	await page.keyboard.press("Escape");
	await expect(correct).toBeFocused();
	await correct.click();
	await expect(page.locator(".money-editor")).toContainText("Misread amount");
	await page.locator("#pay-amount").fill("50");
	await page.locator("#pay-note").fill("Extra zero");
	await expect(page.locator(".money-preview")).toContainText(
		"₹450 will remain",
	);
	await click(page, "Review entry");
	await click(page, "Correct by ₹50");
	await expect(page.locator(".client-feedback")).toContainText("₹1,750 due");
	await expect(page.locator(".client-feedback")).toContainText(
		"₹450 remains on entry",
	);
	await page.locator(".money-history summary").click();
	await page.getByRole("button", { name: /Correction to/ }).click();
	await expect(page.locator(".money-history li").last()).toBeFocused();
	await correct.click();
	await expect(page.locator(".money-editor")).toContainText(
		"Already corrected",
	);
	await expect(
		page.getByRole("button", { name: "Undo all ₹450" }),
	).toBeVisible();
	await page.locator("#pay-amount").fill("500");
	await page.locator("#pay-note").fill("Too much");
	await click(page, "Review entry");
	await expect(page.locator(".money-editor")).toContainText("only ₹450");
});

test("M07: a single advance survives two splits and extra work", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await page.getByLabel("Quantity", { exact: true }).fill("3");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("350");
	await click(page, "Charge details");
	await page.locator("#line-0-override").fill("1000");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await reviewMoney(page, "Record payment", "500", "Advance");
	await click(page, "I received ₹500");
	for (const n of [2, 3]) {
		await click(page, "Split off one");
		await click(page, "Confirm split");
		await expect(page.locator(".pieces li")).toHaveCount(n);
		await expect(page.locator(".money-balance")).toHaveText("₹500 due");
		await pieceButton(page, 1).click();
	}
	await click(page, "Quote additional work");
	await page.locator("#line-0-description").fill("Extra embroidery");
	await page.locator("#line-0-rate").fill("125");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".money-balance")).toHaveText("₹625 due");
	await expect(page.locator(".money-history li")).toHaveCount(1);
});

test("M08: repeated payments, dated history and two tabs correcting the same receipt", async ({
	page,
	context,
}) => {
	await simpleBooking(page, "2200");
	for (let i = 0; i < 6; i++) {
		await click(page, "Record payment");
		await page.locator("#pay-amount").fill("500");
		await click(page, "UPI");
		await page.locator("#pay-day").fill(i < 3 ? "2026-01-31" : "2026-02-01");
		await click(page, "Review entry");
		if (i % 3 !== 0)
			await expect(
				page.getByText(/same amount, date and method/),
			).toBeVisible();
		await click(page, "I received ₹500");
		await expect(page.locator(".money-history li")).toHaveCount(i + 1);
	}
	const other = await context.newPage();
	await other.goto(page.url());
	for (const tab of [page, other]) {
		await tab.locator(".money-history summary").click();
		await tab.locator(".money-history li").first().getByRole("button").click();
		await click(tab, "Undo all ₹500");
		await tab.locator("#pay-note").fill("Misread amount");
		await click(tab, "Review entry");
	}
	await click(page, "Correct by ₹500");
	await expect(page.locator(".money-balance")).toHaveText(
		"₹300 owed back to customer",
	);
	await expect(
		other.getByRole("button", { name: "Correct by ₹500" }),
	).toBeDisabled();
	await click(other, "Review with saved details");
	await expect(other.getByText(/Already fully corrected/)).toBeVisible();
	await expect(
		other.getByRole("button", { name: "Review entry" }),
	).toBeDisabled();
	await other.close();
	await reviewMoney(page, "Record refund", "300", "Change given");
	await click(page, "I returned ₹300");
	await reviewMoney(page, "Give credit", "25", "Concession");
	await click(page, "Give credit of ₹25");
	await page.locator(".money-history summary").click();
	await page.locator(".money-history li").first().getByRole("button").click();
	await page.locator("#pay-amount").fill("10");
	await page.locator("#pay-note").fill("Credit too high");
	await click(page, "Review entry");
	await click(page, "Correct by ₹10");
	await expect(page.locator(".money-balance")).toHaveText(
		"₹15 owed back to customer",
	);
	await page.locator(".money-history summary").click();
	await expect(page.locator(".money-history li")).toHaveCount(10);
	await expect(page.locator(".money-history")).toContainText("31 Jan 2026");
	await expect(page.locator(".money-history")).toContainText("1 Feb 2026");
	await layout(page);
});

test("M09: maximum amount stays readable in entry, review and reopened history", async ({
	page,
}) => {
	await simpleBooking(page);
	await page.setViewportSize({ width: 320, height: 568 });
	await click(page, "Record payment");
	await expect(page.getByText(/Use balance/)).toHaveCount(0);
	const amount = page.locator("#pay-amount");
	await amount.fill("92233720368547758.07");
	expect(await amount.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
		true,
	);
	await click(page, "UPI");
	await click(page, "Review entry");
	const maximum = "₹92,23,37,20,36,85,47,758.07";
	await expect(page.locator(".money-review")).toContainText(maximum);
	await click(page, "I received " + maximum);
	await expect(page.locator(".client-feedback")).toContainText(maximum);
	await page.reload();
	await page.locator(".money-history summary").click();
	await expect(page.locator(".money-history li")).toContainText(maximum);
	await click(page, "Preview customer copy");
	await expect(page.locator(".slip-text")).toContainText(maximum);
	await layout(page);
	await click(page, "Back to order");
	await page.addStyleTag({ content: "html{font-size:200%}" });
	await layout(page);
});

test("M10: estimate, agreement, full undo and explicit replacement", async ({
	page,
}) => {
	await simpleBooking(page);
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("600");
	await click(page, "Save estimate");
	await expect(page.locator(".money-balance")).toHaveText(
		"Total not agreed yet",
	);
	await click(page, "Edit estimate");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".money-balance")).toHaveText("₹600 due");
	await expect(page.locator(".order-money")).toContainText(
		"No payments recorded",
	);
	await reviewMoney(page, "Record payment", "500", "Wrong amount");
	await click(page, "I received ₹500");
	await correctLast(page, "₹500");
	await expect(page.locator(".client-feedback")).toContainText(
		"fully corrected",
	);
	await reviewMoney(page, "Record payment", "450", "Correct amount");
	await click(page, "I received ₹450");
	await expect(page.locator(".money-balance")).toHaveText("₹150 due");
	await checkCopy(
		page,
		["₹150 due", "Received ₹450"],
		/₹500|Wrong amount|Typing mistake/,
	);
	await page.locator(".money-history summary").click();
	await expect(page.locator(".money-history li").last()).toContainText(
		"Fully corrected",
	);
	await expect(
		page.locator(".money-history li").last().getByRole("button"),
	).toHaveCount(0);
});

test("S01: unavailable share, private fields, copy denial, stale preview and access", async ({
	page,
	browser,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Other service");
	await page.getByLabel("Name of work").fill("PRIVATEwork waist 47 cm");
	await optional(page);
	for (const [label, value] of Object.entries({
		Occasion: "PRIVATEoccasion",
		Design: "Gathered PRIVATEdesign",
		Fit: "PRIVATEfit",
		"Cloth source": "Tailor PRIVATEcloth",
		Instructions: "https://PRIVATEinstructions.test",
		"Private notes": "PRIVATEnote",
	}))
		await page.getByLabel(label, { exact: true }).fill(value);
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("112.78");
	await click(page, "Charge details");
	await page.locator("#line-0-description").fill("PRIVATEcharge");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await reviewMoney(page, "Record payment", "100.01", "PRIVATEpayment");
	await click(page, "I received ₹100.01");
	await reviewMoney(page, "Give credit", "0.77", "PRIVATEcredit");
	await click(page, "Give credit of ₹0.77");
	await expect(page.locator(".money-balance")).toHaveText("₹12 due");
	await page.evaluate(() => {
		Object.defineProperties(navigator, {
			share: { configurable: true, value: undefined },
			clipboard: {
				value: {
					writeText: async (text: string) => {
						Object.assign(window, { attemptedCopy: text });
						throw new DOMException("", "NotAllowedError");
					},
				},
			},
		});
	});
	const response = page.waitForResponse(
		(r) => !!r.request().postData()?.includes('"slip"'),
	);
	await click(page, "Preview customer copy");
	const reply = await response;
	const sheet = page.locator(".slip-text");
	await expect(sheet).toContainText("Other service · Priya");
	const text = await sheet.textContent();
	expect(text).toContain(
		"₹12 due\nAgreed ₹112.78\nReceived ₹100.01\nPrice reductions ₹0.77",
	);
	for (const output of [text, await reply.text()])
		expect(output).not.toMatch(
			/PRIVATE|47 cm|555 4321|https?:|[a-f0-9]{8}-[a-f0-9]{4}-/,
		);
	await expect(
		page.getByRole("button", { name: "Share via…", exact: true }),
	).toHaveCount(0);
	await click(page, "Copy text");
	await expect(page.getByRole("status")).toContainText(
		"Couldn’t use the clipboard",
	);
	expect(await page.evaluate(() => getSelection()?.toString())).toBe(text);
	expect(
		await page.evaluate(() => Reflect.get(window, "attemptedCopy")),
	).toEqual(text);
	await page.evaluate(() => {
		Object.defineProperties(navigator, {
			canShare: { value: () => true },
			share: {
				value: async (data: ShareData) => {
					Object.assign(window, { attemptedShare: data });
				},
			},
		});
	});
	await click(page, "Refresh copy");
	await click(page, "Share via…");
	expect(
		await page.evaluate(() => Reflect.get(window, "attemptedShare")),
	).toEqual({ text });
	const session = await page.request.get("/api/auth/get-session");
	expect(session.headers()["cache-control"]).toContain("no-store");
	expect(
		(await session.text()).match(/PRIVATE|Priya|₹|Order for|112\.78/),
	).toBeNull();
	await page.addStyleTag({ content: "html{font-size:200%}" });
	await layout(page);
	expect(
		await page.locator(".client-task button").evaluateAll((els) =>
			els.every((e) => {
				const rect = e.getBoundingClientRect();
				return rect.height >= 48 && rect.width >= 48;
			}),
		),
	).toBe(true);
	const storage = await page.evaluate(async () => ({
		local: { ...localStorage },
		session: { ...sessionStorage },
		cache: await Promise.all(
			(await caches.keys()).map(async (k) =>
				(await (await caches.open(k)).keys()).map(
					(r) => new URL(r.url).pathname,
				),
			),
		),
	}));
	expect(JSON.stringify(storage)).not.toMatch(
		/PRIVATE|Priya|₹|Order for|112\.78|_serverFn/,
	);
	expect(storage.cache.flat().every((path) => path === "/offline.html")).toBe(
		true,
	);
	const other = await browser.newPage();
	try {
		for (const refusal of ["denied", "missing"]) {
			if (refusal === "missing") await studio(other);
			const res = await other.request.post(reply.url(), {
				headers: {
					"Content-Type": "application/json",
					origin: new URL(page.url()).origin,
					"x-tsr-serverfn": "true",
				},
				data: reply.request().postData()!,
			});
			const body = await res.text();
			expect(body).toContain(refusal);
			expect(body).not.toMatch(/PRIVATE|Priya|₹|Order for|112\.78/);
		}
	} finally {
		await other.close();
	}
	const second = await page.context().newPage();
	await second.goto(page.url());
	await reviewMoney(second, "Record payment", "12", "Remainder");
	await click(second, "I received ₹12");
	await expect(sheet).toHaveCount(0);
	await click(page, "Prepare again");
	await expect(sheet).toContainText("₹0 due");
	expect(text).toContain("₹12 due");
	await click(second, "Sign out");
	await expect(page.getByLabel("Email")).toBeVisible();
	await expect(sheet).toHaveCount(0);
	await second.close();
});

test("S02: interrupted preparation, offline, page restoration and reopening", async ({
	page,
	context,
}) => {
	await simpleBooking(page, "123456.78");
	await page.route("**/_serverFn/**", async (r) => {
		if (!r.request().postData()?.includes('"slip"')) return r.continue();
		await context.setOffline(true);
		await r.abort().catch(() => {});
	});
	await click(page, "Preview customer copy");
	await expect(page.getByText(/Couldn’t prepare/)).toBeVisible();
	await expect(page.locator(".slip-text")).toHaveCount(0);
	await page.unroute("**/_serverFn/**");
	await context.setOffline(false);
	await click(page, "Prepare again");
	await expect(page.locator(".slip-text")).toContainText("₹1,23,456.78 due");
	await page.evaluate(() => {
		dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
		dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
	});
	await expect(page.getByText(/Preview cleared for privacy/)).toBeVisible();
	await expect(page.locator(".slip-text")).toHaveCount(0);
	await click(page, "Prepare again");
	await expect(page.locator(".slip-text")).toBeVisible();
	await click(page, "Back to order");
	await expect(page.locator("[data-return=slip]")).toBeFocused();
	await click(page, "Preview customer copy");
	await expect(page.locator(".slip-text")).toBeVisible();
	await page.reload();
	await expect(page.locator("[data-return=slip]")).toBeVisible();
	await expect(page.locator(".slip-text")).toHaveCount(0);
	await click(page, "Preview customer copy");
	await expect(page.locator(".slip-text")).toBeVisible();
	// Phones hide the navigation while the private preview is open.
	if ((page.viewportSize()?.width ?? 0) < 704) {
		await expect(page.getByRole("navigation")).toBeHidden();
		await page.goBack();
		await expect(page.locator("[data-return=slip]")).toBeFocused();
		await expect(page.locator(".slip-text")).toHaveCount(0);
	}
	await link(page, "Clients");
	await page.goBack();
	await expect(page.locator("[data-return=slip]")).toBeVisible();
	await expect(page.locator(".slip-text")).toHaveCount(0);
});

test("S03: dates, wearer and new agreement require fresh review, switch bookings", async ({
	page,
	context,
}) => {
	await family(page);
	const profile = page.url();
	await link(page, "New order");
	await dates(page, "Churidar");
	await click(page, "Review booking");
	await click(page, "Book order");
	const sheet = page.locator(".slip-text");
	await click(page, "Preview customer copy");
	await expect(sheet).toContainText("Total not agreed yet");
	const second = await context.newPage();
	await second.goto(page.url());
	await click(second, "Edit details");
	await second.getByLabel("Delivery date").fill("2027-01-09");
	await click(second, "Save changes");
	async function reissue() {
		await expect(sheet).toHaveCount(0);
		await expect(page.getByRole("status")).toBeFocused();
		await expect(page.getByRole("button", { name: "Copy text" })).toHaveCount(
			0,
		);
		await click(page, "Prepare again");
	}
	await reissue();
	await expect(sheet).toContainText("Delivery 9 Jan 2027");
	await click(second, "Quote item");
	await second.locator("#line-0-rate").fill("600");
	await click(second, "Review price");
	await click(second, "Confirm price");
	await reissue();
	await expect(sheet).toContainText("₹600 due");
	await second.goto(profile);
	await click(second, "Edit wearer");
	const long = "Anita".repeat(19);
	await second.getByLabel("Name (required)").fill(long);
	await click(second, "Save wearer");
	await reissue();
	await expect(sheet).toContainText(long);
	await page.setViewportSize({ width: 320, height: 740 });
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBe(320);
	await second.close();
	await click(page, "Back to order");
	await click(page, "Orders");
	await link(page, "Clients");
	await page.locator(".client-ledger [data-row]").first().click();
	await link(page, "New order");
	await dates(page, "Kameez");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Preview customer copy");
	await expect(sheet).toContainText("Kameez");
	await expect(sheet).not.toContainText("Churidar");
	await expect(sheet).not.toContainText("₹600");
});

test("S04: share failure, unsupported data and remote session loss while open", async ({
	page,
	browser,
}) => {
	const credentials = {
		email: crypto.randomUUID() + "@example.test",
		password: crypto.randomUUID(),
	};
	await simpleBooking(page, "675", credentials);
	const before = facts(page);
	await page.evaluate(() => {
		Object.defineProperties(navigator, {
			share: {
				value: () =>
					Promise.reject(new DOMException("private-error", "NotAllowedError")),
			},
			canShare: { configurable: true, value: () => true },
			clipboard: { value: undefined },
		});
	});
	await click(page, "Preview customer copy");
	await click(page, "Share via…");
	await expect(page.getByRole("status")).toContainText("Couldn’t share");
	await expect(page.locator("main")).not.toContainText("private-error");
	await page.evaluate(() =>
		Object.defineProperty(navigator, "canShare", { value: () => false }),
	);
	await click(page, "Refresh copy");
	await page.setViewportSize({ width: 320, height: 218 });
	await expect(page.getByText(/Select the message/)).toBeVisible();
	await expect(page.getByRole("button", { name: "Copy text" })).toHaveCount(0);
	await click(page, "Select text");
	await expect(page.locator(".slip-text")).toBeFocused();
	await expect(page.locator(".slip-text")).toBeInViewport();
	expect(await page.evaluate(() => getSelection()?.toString())).toContain(
		"₹675 due",
	);
	expect(facts(page)).toEqual(before);
	const other = await browser.newPage();
	try {
		await other.goto("/sign-in");
		await other.getByLabel("Email").fill(credentials.email);
		await other
			.getByLabel("Password", { exact: true })
			.fill(credentials.password);
		await click(other, "Sign in");
		await link(other, "Settings");
		await click(other, "End all other sessions");
		await other.getByLabel("Current password").fill(credentials.password);
		await click(other, "End all other sessions");
		await expect(other.getByText("Other sessions ended.")).toBeVisible();
		await expect(page.getByLabel("Email")).toBeVisible({ timeout: 18000 });
		await expect(page.locator(".slip-text")).toHaveCount(0);
	} finally {
		await other.close();
	}
});

test("S05: same family and work, different promises, slow preparation, keyboard return", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await simpleBooking(page, "0");
	await checkCopy(page, ["No charge · ₹0 due"], /pending|Settled/);
	await link(page, "Wearer profile");
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await page.getByLabel("Delivery date").fill("2027-01-07");
	await click(page, "Review booking");
	await click(page, "Book order");
	await reviewMoney(page, "Record payment", "500", "Private advance");
	await click(page, "I received ₹500");
	await expect(page.locator(".money-balance")).toHaveText(
		"Total not agreed yet",
	);
	const reference =
		"#" + new URL(page.url()).searchParams.get("id")!.slice(0, 8);
	await click(page, "Orders");
	await page.getByLabel("Search orders by name, phone or work").fill("Priya");
	const rows = page.locator(".order-ledger a");
	await expect(rows).toHaveCount(2);
	await rows.filter({ hasText: "3 Jan 2027" }).click();
	await checkCopy(
		page,
		["Delivery 3 Jan 2027", "No charge"],
		/7 Jan 2027|₹500/,
	);
	await click(page, "Orders");
	await rows.filter({ hasText: reference }).click();
	const trigger = page.locator("[data-return=slip]");
	await trigger.scrollIntoViewIfNeeded();
	await trigger.focus();
	const top = await page.evaluate(() => scrollY);
	let resume!: () => void;
	const pause = new Promise<void>((resolve) => {
		resume = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes('"slip"')) await pause;
		await route.continue();
	});
	await page.keyboard.press("Enter");
	await expect(page.getByRole("status")).toContainText(
		"Preparing customer copy",
	);
	await expect(page.locator(".copy-actions")).toHaveCount(0);
	resume();
	const sheet = page.locator(".slip-text");
	await expect(sheet).toContainText("Delivery 7 Jan 2027");
	await expect(sheet).toContainText("Received ₹500");
	await expect(sheet).toContainText("Total not agreed yet");
	await expect(sheet).not.toContainText(
		/Private|#|3 Jan 2027|No charge|₹0 due/,
	);
	await expect(page.locator(".copy-heading")).toContainText(reference);
	await page.keyboard.press("Tab");
	await expect(sheet).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(trigger).toBeFocused();
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
});

test("S06: reissue after an addition and preserve held work on an archived booking", async ({
	page,
	context,
}) => {
	await simpleBooking(page, "600");
	const url = page.url();
	const other = await context.newPage();
	await other.goto(url);
	await click(page, "Preview customer copy");
	const sheet = page.locator(".slip-text");
	await expect(sheet).toContainText("₹600 due");
	const reviewed = await sheet.textContent();
	await click(other, "Quote additional work");
	await other.locator("#line-0-description").fill("Piping");
	await other.locator("#line-0-rate").fill("75");
	await click(other, "Review price");
	await click(other, "Confirm price");
	await expect(sheet).toHaveCount(0);
	await expect(page.getByRole("status")).toBeFocused();
	await expect(page.locator(".copy-actions")).toHaveCount(0);
	await click(page, "Prepare again");
	await expect(sheet).toContainText("₹675 due");
	await expect(sheet).toContainText("Piping");
	expect(reviewed).not.toMatch(/Piping|₹675/);
	await other.close();
	await click(page, "Back to order");
	await reviewMoney(page, "Record payment", "675", "PRIVATE settlement");
	await click(page, "I received ₹675");
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	await checkCopy(
		page,
		["Settled · ₹0 due", "Received ₹675"],
		/PRIVATE|delivered/i,
	);
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("PRIVATE sample size");
	await click(page, "Confirm hold");
	await expect(page.getByRole("button", { name: "Resume work" })).toBeVisible();
	await link(page, "Wearer profile");
	await click(page, "Archive contact");
	await click(page, "Archive contact");
	await expect(page.getByRole("option", { name: /Priya/ })).toBeVisible();
	await page.goto(url);
	await expect(page.getByText(/This contact is archived/)).toBeVisible();
	const before = facts(page);
	await checkCopy(
		page,
		["On hold", "Piping", "Settled · ₹0 due"],
		/PRIVATE|archive|sample size|delivered/i,
	);
	expect(facts(page)).toEqual(before);
});

test("Back unwinds wearer selection, booking review and payment without losing input", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Kurti");
	await click(page, "Change contact");
	await page.goBack();
	await expect(
		page.getByRole("button", { name: "Change contact" }),
	).toBeFocused();
	await click(page, "Review booking");
	await expect(
		page.getByRole("button", { name: "Back to edit" }),
	).toBeVisible();
	await page.goBack();
	await expect(page.getByLabel("Delivery date")).toHaveValue("2027-01-03");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Record payment");
	await page.locator("#pay-amount").fill("500");
	await click(page, "Cash");
	await click(page, "Review entry");
	await page.goBack();
	await expect(page.locator("#pay-amount")).toHaveValue("500");
	page.once("dialog", (dialog) => dialog.accept());
	await page.goBack();
	await expect(
		page.getByRole("button", { name: "Record payment" }),
	).toBeFocused();
	await expect(page.getByText(/No payments recorded/)).toBeVisible();
});

test("T011 property survives lost acknowledgement, stale tab and failed photo", async ({
	page,
	context,
}) => {
	test.setTimeout(75000);
	await page.setViewportSize({ width: 390, height: 844 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Kurti");
	await click(page, "Copy item");
	await click(page, "Review booking");
	await click(page, "Book order");
	await pieceButton(page, 2).click();
	const panel = page.locator(".property");
	const receive = page.getByRole("button", { name: "Receive article" });
	await receive.focus();
	await page.keyboard.press("Enter");
	await click(page, "Save receipt");
	await expect(page.getByLabel("Article type")).toBeFocused();
	await page.getByLabel("Article type").selectOption("Leftovers");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("PrivateBundle");
	await page.getByLabel("Condition at receipt").fill("Tied");
	await layout(page);
	const sent: string[] = [];
	await page.route("**/_serverFn/**", async (r) => {
		const data = r.request().postData();
		if (!data?.includes("PrivateBundle")) return r.continue();
		sent.push(data);
		if (sent.length === 2) await r.fetch();
		await r.abort();
	});
	await click(page, "Save receipt");
	await expect(page.getByLabel("Article tag")).toHaveValue("PrivateBundle");
	await click(page, "Check and retry");
	await click(page, "Check and retry");
	const receipt = panel.getByRole("article", { name: "PrivateBundle" });
	await expect(receipt).toContainText("Owner · Meena");
	await expect(receipt).toBeFocused();
	expect(sent).toHaveLength(2);
	expect(sent[0]).toEqual(sent[1]);
	await page.unroute("**/_serverFn/**");
	await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
	await layout(page);
	await click(page, "Add property photo");
	await page.getByRole("checkbox").click();
	await page.locator("input[type=file]").setInputFiles({
		name: "invalid.png",
		mimeType: "image/png",
		buffer: Buffer.from("invalid"),
	});
	await click(page, "Save photo");
	await expect(page.getByText(/Choose a smaller single-frame/)).toBeVisible();
	page.once("dialog", (d) => d.accept());
	await click(page, "Cancel");
	await expect(panel).toContainText("Return pending");
	const stale = await context.newPage();
	await stale.goto(page.url());
	await pieceButton(stale, 2).click();
	await click(stale, "Record return");
	await stale.getByLabel("Condition at return").fill("Local entry");
	await click(stale, "Review return");
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Waiting");
	await click(page, "Confirm hold");
	await click(page, "Record return");
	await page.getByLabel("Condition at return").fill("Intact");
	await click(page, "Review return");
	await expect(
		page.getByRole("button", { name: "Back to edit" }),
	).toBeFocused();
	await expect(page.locator(".property-task")).toContainText("Owner · Meena");
	await expect(page.locator(".property-task")).toContainText("Item 2");
	await page.keyboard.press("Escape");
	await expect(page.getByLabel("Condition at return")).toBeFocused();
	await expect(page.getByLabel("Condition at return")).toHaveValue("Intact");
	await click(page, "Review return");
	await page.goBack();
	await expect(page.getByLabel("Condition at return")).toHaveValue("Intact");
	await click(page, "Review return");
	await click(page, "Confirm return");
	await expect(receipt).toBeFocused();
	await expect(receipt).toContainText("Intact");
	await click(stale, "Confirm return");
	await expect(stale.getByLabel("Condition at return")).toHaveValue(
		"Local entry",
	);
	await expect(stale.locator(".property")).toContainText("Intact");
	await expect(
		stale.getByRole("button", { name: "Review return" }),
	).toBeDisabled();
	await page.reload();
	await pieceButton(page, 1).click();
	await expect(panel).not.toContainText("PrivateBundle");
	await pieceButton(page, 2).click();
	await expect(panel).toContainText("Intact");
	await expect(page.getByText("Placed on hold: Waiting")).toBeVisible();
});

test("T011 rechecks a committed supply after signing back in", async ({
	page,
}) => {
	const credentials = {
		email: crypto.randomUUID() + "@example.test",
		password: crypto.randomUUID(),
	};
	await simpleBooking(page, undefined, credentials);
	await click(page, "Add supply");
	await page.getByLabel("Supply name").fill("PrivateTrim");
	await page.getByLabel("Provided by").selectOption("Tailor");
	await page.getByLabel("Supply status").selectOption("Received");
	let sends = 0;
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("PrivateTrim"))
			return route.continue();
		sends++;
		expect(await (await route.fetch()).text()).toContain('"saved"');
		await route.abort();
	});
	await click(page, "Save supply");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	expect(
		await page.evaluate(() => JSON.stringify(sessionStorage)),
	).not.toContain("PrivateTrim");
	await click(page, "Sign out");
	await expect(page).toHaveURL(/\/sign-in$/);
	await page.getByLabel("Email").fill(credentials.email);
	await page.getByLabel("Password").fill(credentials.password);
	await click(page, "Sign in");
	await link(page, "Orders");
	await click(page, "Check previous save");
	await expect(page.locator(".property")).toContainText(
		/PrivateTrim\s*Tailor · Received/,
	);
	expect(sends).toBe(1);
});

test("T011 property targets, focus and reflow at the counter", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 300 });
	await family(page);
	await click(page, "Edit wearer");
	const wearer = "Priya Chandrasekaran Venkatasubramanian ".repeat(2).trim();
	await page.getByLabel("Name (required)").fill(wearer);
	await click(page, "Save wearer");
	await link(page, "New order");
	await dates(page, "Kurti");
	await click(page, "Copy item");
	await click(page, "Review booking");
	await click(page, "Book order");
	await link(page, "Wearer profile");
	await page.locator('a[href^="/orders?id="]').click();
	await pieceButton(page, 2).click();
	await page
		.getByRole("button", { name: "Customer property", exact: true })
		.click();
	const heading = page.getByRole("heading", { name: "Customer property" });
	await expect(heading).toBeFocused();
	await page.keyboard.press("Tab");
	const receive = page.getByRole("button", { name: "Receive article" });
	await expect(receive).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(
		page.getByRole("heading", { name: "Receive article" }),
	).toBeFocused();
	await page.getByLabel("Article tag").fill("Unfinished");
	page.once("dialog", (d) => d.dismiss());
	await page.keyboard.press("Escape");
	await expect(page.getByLabel("Article tag")).toHaveValue("Unfinished");
	page.once("dialog", (d) => d.accept());
	await page.keyboard.press("Escape");
	await expect(receive).toBeFocused();
	await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
	await receive.click();
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	await page.keyboard.press("Tab");
	const focus = await page.locator(":focus").evaluate((el) => ({
		outline: getComputedStyle(el).outlineStyle,
		width: getComputedStyle(el).outlineWidth,
		duration: getComputedStyle(el).transitionDuration,
	}));
	expect(focus.outline).toBe("solid");
	expect(parseFloat(focus.width)).toBeGreaterThanOrEqual(2);
	expect(parseFloat(focus.duration)).toBeLessThan(0.001);
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 240 });
		const measured = await page.locator(".property-task").evaluate((task) => {
			const targets = [...task.querySelectorAll("button, select, input")].map(
				(el) => el.getBoundingClientRect(),
			);
			const footer = task.querySelector(".client-footer")!;
			return {
				viewport: innerWidth,
				scroll: document.documentElement.scrollWidth,
				target: Math.min(...targets.flatMap((r) => [r.height, r.width])),
				gap: parseFloat(getComputedStyle(footer).gap),
				position: getComputedStyle(footer).position,
			};
		});
		expect(measured.scroll).toBe(measured.viewport);
		expect(measured.target).toBeGreaterThanOrEqual(48);
		expect(measured.gap).toBeGreaterThanOrEqual(8);
		expect(measured.position).toBe("static");
	}
	await page.setViewportSize({ width: 320, height: 300 });
	await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBe(320);
	await page.getByLabel("Condition at receipt").focus();
	await expect(page.getByLabel("Condition at receipt")).toBeInViewport();
});

test("T011 delayed intake acknowledgement focuses the returned original", async ({
	page,
	context,
}) => {
	await simpleBooking(page);
	const second = await context.newPage();

	async function fillReceipt(screen: Page, condition: string) {
		await click(screen, "Receive article");
		await screen.getByLabel("Article type").selectOption("Sample garment");
		await screen
			.getByLabel("Article owner")
			.selectOption({ label: "Meena (contact)" });
		await screen.getByLabel("Article tag").fill("Repeat sample");
		await screen.getByLabel("Condition at receipt").fill(condition);
	}

	let markCommitted!: () => void;
	const committed = new Promise<void>((resolve) => {
		markCommitted = resolve;
	});
	let acknowledge!: () => void;
	const release = new Promise<void>((resolve) => {
		acknowledge = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("First receipt"))
			return route.continue();
		const response = await route.fetch();
		expect(await response.text()).toContain('"saved"');
		markCommitted();
		await release;
		await route.fulfill({ response });
	});
	try {
		await fillReceipt(page, "First receipt");
		await click(page, "Save receipt");
		await committed;
		await second.goto(page.url());
		await click(second, "Record return");
		await second.getByLabel("Condition at return").fill("Returned intact");
		await click(second, "Review return");
		await click(second, "Confirm return");
		await expect(second.getByText(/Returned intact/)).toBeVisible();
		await fillReceipt(second, "Second receipt");
		await click(second, "Save receipt");
		await expect(second.getByText(/Second receipt/)).toBeVisible();
	} finally {
		acknowledge();
	}
	const original = page
		.locator("[data-property-history]")
		.getByRole("article", { name: "Repeat sample" });
	await expect(original).toBeFocused();
	await expect(original).toContainText("First receipt");
	await expect(original).toContainText("Returned intact");
	await expect(page.getByText(/Second receipt/)).toBeVisible();
	await expect(page.getByText(/Receipt saved/)).toBeVisible();
});

test("T012 profile, recovery, correction and independent repeat", async ({
	page,
}) => {
	test.setTimeout(60000);
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await click(page, "Body measurements");
	await click(page, "New sitting");
	await page.getByLabel("Sitting date").fill("2026-01-01");
	await page.getByLabel("Intended garment").selectOption("Darted blouse");
	const book = page.getByRole("dialog");
	await book.getByLabel("Body reading").selectOption("bust_full/both/front");
	await expect(book.getByRole("img")).toHaveAccessibleName(/full bust round/);
	await book.getByLabel("Reading 1").fill("34½″");
	await page.keyboard.press("Enter");
	await expect(book.getByLabel("Reading 2")).toBeFocused();
	await expect(book).not.toContainText("34½");
	await book.getByLabel("Reading 2").fill("34 1/2");
	await click(page, "Check reading");
	await book.getByLabel("Notes").fill("LostReply");
	const sent: string[] = [];
	await page.route("**/_serverFn/**", async (r) => {
		const body = r.request().postData();
		if (!body?.includes("LostReply")) return r.continue();
		sent.push(body);
		if (sent.length === 2) await r.fetch();
		await r.abort();
	});
	await click(page, "Save sitting");
	await expect(book.getByRole("alert")).toContainText("unconfirmed");
	await click(page, "Check save and retry if missing");
	await expect.poll(() => sent.length).toBe(2);
	await expect(
		book.getByRole("button", { name: "Check save and retry if missing" }),
	).toBeVisible();
	await page.unroute("**/_serverFn/**");
	await click(page, "Check save and retry if missing");
	await expect(book).toContainText("Saved · Priya");
	expect(sent[0]).toBe(sent[1]);
	await book.getByLabel("Display unit").selectOption("cm");
	await expect(book).toContainText("87.63 cm");
	await page.reload();
	await click(page, "Body measurements");
	await book.getByRole("button", { name: /revision 1/ }).click();
	await expect(book).toContainText("34½″");
	await click(page, "Correct reading");
	await book.getByLabel("Reading 1").fill("35");
	await book.getByLabel("Inch fraction").selectOption("1/16");
	await click(page, "Save correction");
	await expect(book).toContainText("35 1/16");
	await click(page, "Continue sitting");
	await book.getByLabel("Body reading").selectOption("shoulder_full/both/back");
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("mm");
	await book.getByLabel("Reading 1").fill("400");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("409");
	await click(page, "Check reading");
	await book.getByRole("checkbox").check();
	await book.getByLabel("Reading 3").fill("401");
	await click(page, "Save sitting");
	await book.getByLabel("Display unit").selectOption("mm");
	await expect(book).toContainText("median 401 mm");
	await click(page, "All sittings");
	await click(page, "New sitting");
	await book.getByLabel("Sitting date").fill("2026-01-02");
	await book.getByLabel("Intended garment").selectOption("Darted blouse");
	await book.getByLabel("Body reading").selectOption("bust_full/both/front");
	await book.getByLabel("Source").selectOption("Declined");
	await click(page, "Save sitting");
	await expect(book).toContainText("Declined");
	await click(page, "All sittings");
	await expect(book.getByRole("button", { name: /revision/ })).toHaveCount(4);
	await page.keyboard.press("Escape");
	await expect(book).toHaveCount(0);
});

test("T012 selected family item, delayed acknowledgement and stale correction", async ({
	page,
	context,
}) => {
	await family(page);
	await click(page, "Meena");
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Priya" });
	await dates(page, "Kurti");
	await click(page, "Review booking");
	await click(page, "Book order");
	async function open(tab: Page) {
		await pieceButton(tab, 2).click();
		await click(tab, "Body measurements");
		const book = tab.getByRole("dialog");
		await expect(book).toContainText("Kurti · for Priya");
		return book;
	}
	const book = await open(page);
	await click(page, "New sitting");
	await book.getByLabel("Intended garment").selectOption("A-line kurti");
	await book.getByLabel("Body reading").selectOption("shoulder_full/both/back");
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 640 });
		expect(await book.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
			true,
		);
	}
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("mm");
	await book.getByLabel("Reading 1").fill("400");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("409");
	await click(page, "Check reading");
	await book.getByRole("checkbox").check();
	await book.getByLabel("Reading 3").fill("418");
	await click(page, "Save sitting");
	await expect(book).toContainText("Disputed · re-mark and retake");
	const tab = await context.newPage();
	await tab.goto(page.url());
	const second = await open(tab);
	await second.getByRole("button", { name: /revision 1/ }).click();
	async function correct(
		p: Page,
		value: string,
		action = "Re-mark and retake",
	) {
		await click(p, action);
		const d = p.getByRole("dialog");
		await expect(d).toContainText("Original · revision");
		await d
			.getByRole("combobox", { name: "Unit", exact: true })
			.selectOption("in");
		await d.getByLabel("Reading 1").fill(value);
		await expect(d.locator(".body-review")).toContainText(value);
	}
	await correct(page, "15 1/8");
	await correct(tab, "15 1/4");
	let release!: () => void, committed!: () => void;
	const delayed = new Promise<void>((r) => {
		release = r;
	});
	const saved = new Promise<void>((r) => {
		committed = r;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("shoulder_full"))
			return route.continue();
		const response = await route.fetch();
		committed();
		await delayed;
		await route.fulfill({ response });
	});
	await click(page, "Save correction");
	await saved;
	try {
		await click(tab, "Save correction");
		await expect(second.getByRole("alert")).toContainText("newer revision");
		await expect(second.getByLabel("Reading 1")).toHaveValue("15 1/4");
		tab.once("dialog", (d) => d.accept());
		await click(tab, "Discard edits");
		await click(tab, "All sittings");
		await second.getByRole("button", { name: /revision 2/ }).click();
		await correct(tab, "16", "Correct reading");
		await click(tab, "Save correction");
		await expect(second).toContainText("revision 3");
	} finally {
		release();
	}
	await expect(
		book.getByRole("heading", { name: /Saved · Priya.*revision 2/ }),
	).toBeFocused();
	await expect(book).toContainText("15 1/8");
	await expect(
		book.getByRole("button", { name: "Correct reading" }),
	).toHaveCount(0);
	await tab.close();
	await click(page, "Close");
	await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
	await expect(
		page.getByRole("button", { name: "Body measurements" }),
	).toBeFocused();
	await pieceButton(page, 1).click();
	await click(page, "Body measurements");
	await expect(book).toContainText("Saree blouse · for Meena");
	await expect(book).toContainText("No sittings");
});

test("T012 continues and corrects distinct marked levels in one sitting", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await click(page, "Body measurements");
	const book = page.getByRole("dialog");
	const picker = book.getByLabel("Body reading");
	const path = "blouse_hem_round/both/front";
	const mark = book.getByLabel(/Marked level or position/);
	const unit = book.getByRole("combobox", { name: "Unit", exact: true });
	await click(page, "New sitting");
	await book.getByLabel("Intended garment").selectOption("Darted blouse");
	await picker.selectOption(path);
	await expect(mark).toBeFocused();
	await mark.fill("Hem mark A");
	await unit.selectOption("mm");
	await book.getByLabel("Reading 1").fill("800");
	await click(page, "Save sitting");
	await click(page, "Continue sitting");
	await picker.selectOption({
		label: "round at blouse end · New marked level",
	});
	await mark.fill(" hem MARK A ");
	await unit.selectOption("mm");
	await book.getByLabel("Reading 1").fill("840");
	await click(page, "Independent repeat");
	await expect(book.getByRole("alert")).toContainText("already recorded");
	await mark.fill("Hem mark B");
	await click(page, "Keep and choose another");
	await picker.selectOption("blouse_hem_front_arc/both/front");
	await expect(mark).toBeFocused();
	await mark.fill("Hem mark B");
	await book.getByLabel("Reading 1").fill("600");
	await click(page, "Save sitting");
	const entries = book.locator(".body-history-entry");
	await expect(entries).toHaveCount(3);
	await expect(book).toContainText("Hem mark A");
	await expect(book).toContainText("Hem mark B");
	await expect(book).toContainText("Check again");
	await expect(
		book.getByText(/repeat the full loop and front share together/),
	).not.toContainText("Hem mark A");
	await click(page, "Continue sitting");
	await picker.selectOption({
		label: "Continue round at blouse end · Hem mark A",
	});
	await expect(book.getByLabel("Reading 2")).toBeFocused();
	await expect(book).not.toContainText("800 mm");
	await book.getByLabel("Reading 2").fill("808");
	await click(page, "Save sitting");
	await book.getByLabel("Display unit").selectOption("mm");
	await expect(entries.filter({ hasText: "Hem mark A" })).toContainText(
		"Mean 804 mm",
	);
	const secondRound = entries.filter({
		hasText: /round at blouse end.*Hem mark B/s,
	});
	await secondRound.getByRole("button", { name: "Correct reading" }).click();
	await expect(mark).toHaveAttribute("readonly", "");
	await expect(mark).toHaveValue("Hem mark B");
	await book.getByLabel("Reading 1").fill("850");
	await click(page, "Save correction");
	await expect(
		book.getByRole("heading", { name: /Saved · Priya.*revision 4/ }),
	).toBeFocused();
	await expect(
		entries.filter({ hasText: "Corrected in this revision" }),
	).toContainText("850 mm");
	await click(page, "View previous revision");
	await expect(secondRound).toContainText("840 mm");
});

test("T012 corrects the original wearer's history after draft-piece reassignment", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await family(page);
	await click(page, "Meena");
	await link(page, "New order");
	await dates(page, "Straight pant");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Priya" });
	await click(page, "Save draft");
	await expect(page.getByRole("button", { name: "Edit draft" })).toBeVisible();
	const draft = page.url();
	await link(page, "Wearer profile");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeVisible();
	const profile = page.url();
	await page.goto(draft);
	await click(page, "Body measurements");
	const book = page.getByRole("dialog");
	await click(page, "New sitting");
	await book.getByLabel("Body reading").selectOption("hip_full/both/front");
	await book.getByLabel("Reading 1").fill("34½″");
	await click(page, "Save sitting");
	await expect(book).toContainText("34½″");
	await click(page, "Close");
	await click(page, "Edit draft");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await click(page, "Save draft");
	await click(page, "Body measurements");
	await expect(book).toContainText("Straight pant · for Meena");
	await expect(book).toContainText("No sittings");
	await click(page, "Close");
	await page.goto(profile);
	await click(page, "Body measurements");
	await book.getByRole("button", { name: /Sitting · revision 1/ }).click();
	await click(page, "Correct reading");
	await book.getByLabel("Reading 1").fill("35⅛″");
	await click(page, "Save correction");
	await expect(
		book.getByRole("heading", { name: /Saved · Priya.*revision 2/ }),
	).toBeFocused();
	await expect(book).toContainText("35⅛″");
	await click(page, "View previous revision");
	await expect(book).toContainText("34½″");
	await page.goto(draft);
	await click(page, "Body measurements");
	await expect(book).toContainText("No sittings");
});

test("T012 incomplete protocol, finishing a saved reading and checking after reload", async ({
	page,
}) => {
	await family(page);
	await click(page, "Body measurements");
	const book = page.getByRole("dialog");
	await click(page, "New sitting");
	await book
		.getByLabel("Intended garment")
		.selectOption("No matching protocol");
	await book.getByLabel("Garment name").fill("Cape");
	await expect(book.getByLabel("Body reading")).toHaveCount(0);
	await click(page, "Save sitting");
	await expect(book).toContainText("Incomplete");
	await click(page, "All sittings");
	await click(page, "New sitting");
	await book.getByLabel("Intended garment").selectOption("Straight kameez");
	await book.getByLabel("Body reading").selectOption("shoulder_full/both/back");
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("mm");
	await book.getByLabel("Reading 1").fill("15-4");
	await click(page, "Save sitting");
	await expect(book.getByRole("alert")).toContainText("tape tick");
	await expect(book.getByRole("alert")).toBeFocused();
	await book.getByLabel("Reading 1").fill("400");
	await click(page, "Save sitting");
	await expect(book).toContainText("Provisional");
	await click(page, "Close");
	await page.reload();
	await click(page, "Body measurements");
	await book.getByRole("button", { name: /Straight kameez/ }).click();
	await click(page, "Continue sitting");
	await book.getByLabel("Body reading").selectOption("shoulder_full/both/back");
	await expect(book).not.toContainText("400");
	await book.getByLabel("Reading 2").fill("405");
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("405")) return route.continue();
		await route.fetch();
		await route.abort();
	});
	await click(page, "Save sitting");
	await expect(book.getByRole("alert")).toContainText("unconfirmed");
	await page.unroute("**/_serverFn/**");
	page.once("dialog", (d) => d.accept());
	await click(page, "Leave and check later");
	await page.reload();
	await click(page, "Body measurements");
	await click(page, "Check save");
	await expect(book).toContainText("revision 2");
	await book.getByLabel("Display unit").selectOption("mm");
	await expect(book).toContainText("Mean 402.5 mm");
	await click(page, "View previous revision");
	await expect(book).toContainText("Provisional");
});

test("T012 phone accessibility, enlarged text, offline recovery and returning to profile", async ({
	page,
	context,
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await studio(page);
	await link(page, "Clients");
	await click(page, "New client");
	const name = "Synthetic" + "LongName".repeat(10);
	await page.getByLabel("Name (required)").fill(name);
	await page.getByLabel("Phone (required)").fill("555 4099");
	await click(page, "Save contact");
	const trigger = page.getByRole("button", { name: "Body measurements" });
	await trigger.focus();
	await page.keyboard.press("Enter");
	const book = page.getByRole("dialog");
	await click(page, "New sitting");
	await expect(book).toContainText(name);
	await book.getByLabel("Intended garment").selectOption("Darted blouse");
	await book
		.getByLabel("Body reading")
		.selectOption("armhole_round/right/front");
	await expect(book.getByRole("img")).toHaveAccessibleName(/right.*over tip/);
	await expect(book.locator("figure")).toContainText("wearer’s right");
	const input = book.getByLabel("Reading 1");
	await expect(input).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(
		book.getByRole("combobox", { name: "Unit", exact: true }),
	).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(book.getByLabel("Inch fraction")).toBeFocused();
	await expect(book.getByRole("option", { name: /one sixteenth/ })).toHaveCount(
		1,
	);
	await expect(
		book
			.getByLabel("Inch fraction")
			.evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth)),
	).resolves.toBeGreaterThanOrEqual(2);
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	for (const [width, height, size] of [
		[390, 700, 100],
		[320, 480, 100],
		[320, 256, 100],
		[320, 640, 150],
		[768, 800, 100],
		[1440, 900, 100],
		[390, 300, 100],
	] as const) {
		await page.setViewportSize({ width, height });
		await page.evaluate((n) => {
			document.documentElement.style.fontSize = n + "%";
		}, size);
		await expect
			.poll(() => book.evaluate((el) => el.scrollWidth <= el.clientWidth))
			.toBe(true);
		const metrics = await book.evaluate((el) => {
			const boxes = [...el.querySelectorAll("button,select,summary,input")]
				.map((node) => node.getBoundingClientRect())
				.filter((r) => r.width && r.height);
			const row = el.querySelector(".body-fractions")!;
			const [a, b] = Array.from(row.querySelectorAll("button"), (button) =>
				button.getBoundingClientRect(),
			);
			return {
				targets: boxes.every((r) => r.width >= 48 && r.height >= 48),
				gap: b!.left - a!.right,
				font: getComputedStyle(el).fontFamily,
			};
		});
		expect(metrics.targets).toBe(true);
		expect(metrics.gap).toBeGreaterThanOrEqual(8);
		expect(metrics.font).toContain("Source Sans 3");
		for (const el of [
			input,
			book.getByRole("button", { name: "Save sitting" }),
		]) {
			await page.evaluate(
				() =>
					new Promise<void>((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
					),
			);
			await el.focus();
			await el.evaluate((e) => e.scrollIntoView({ block: "center" }));

			await expect(el).toBeInViewport({ ratio: 0.99 });
			expect(
				await el.evaluate((e) => {
					const r = e.getBoundingClientRect();
					const hit = document.elementFromPoint(
						r.x + r.width / 2,
						r.y + r.height / 2,
					);
					return e.contains(hit)
						? true
						: [
								innerWidth,
								innerHeight,
								e.tagName,
								r.top,
								r.bottom,
								hit?.tagName,
								hit?.className,
								e.closest("dialog")?.getBoundingClientRect().height,
							];
				}),
			).toBe(true);
		}
	}
	await page.emulateMedia({
		forcedColors: "none",
		reducedMotion: "no-preference",
	});
	await input.fill("16");
	await click(page, "Add one sixteenth");
	await expect(input).toHaveValue("16 1/16");
	page.once("dialog", (dialog) => dialog.dismiss());
	await page.keyboard.press("Escape");
	await expect(input).toHaveValue("16 1/16");
	await context.setOffline(true);
	await expect(book.getByRole("status")).toContainText("Offline");
	await click(page, "Save sitting");
	await expect(book.getByRole("alert")).toContainText("Reconnect");
	await expect(input).toHaveValue("16 1/16");
	await context.setOffline(false);
	await click(page, "Save sitting");
	await expect(book).toContainText("Provisional");
	await page.keyboard.press("Escape");
	await expect(trigger).toBeFocused();
	await trigger.click();
	await click(page, "New sitting");
	page.once("dialog", (d) => d.accept());
	await page.goBack();
	await expect(book.getByText("Dated history")).toBeVisible();
	await click(page, "Close");
	await expect(trigger).toBeFocused();
});

test("T013 Meena’s sample, exact requests, lost reply and a return in another tab", async ({
	page,
	context,
}) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await click(page, "Meena");
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Priya" });
	await dates(page, "Kurti");
	await click(page, "Review booking");
	await click(page, "Book order");
	await pieceButton(page, 2).click();
	await click(page, "Sample measurements");
	const book = page.getByRole("dialog");
	await expect(book).toContainText("Priya · Kurti · No sample");
	await click(page, "Close");
	await pieceButton(page, 1).click();
	async function receive() {
		await click(page, "Receive article");
		await page.getByLabel("Article type").selectOption("Sample garment");
		await page
			.getByLabel("Article owner")
			.selectOption({ label: "Meena (contact) (wearer)" });
		await page.getByLabel("Article tag").fill("Leaf-13");
		await page.getByLabel("Condition at receipt").fill("Intact");
		await click(page, "Save receipt");
		await expect(
			page
				.locator(".property")
				.getByRole("article", { name: "Leaf-13" })
				.first(),
		).toContainText("Return pending");
	}
	await receive();
	await click(page, "Sample measurements");
	await click(page, "Assess sample");
	await book.getByLabel("Does it fit now?").selectOption("Yes");
	await book.getByLabel("Style", { exact: true }).fill("Darted");
	await book.getByLabel("Closure and position").fill("Front hooks");
	await book.getByLabel("What to copy").fill("Copy the bust");
	await book.getByRole("checkbox").check();
	await click(page, "Save assessment");
	await click(page, "Record readings");
	const choose = async (key: string) => {
		await book.getByLabel("Sample reading").selectOption(key + "/both/front");
		await expect(book.getByRole("img")).toBeVisible();
		await book.getByLabel(/Marked level/).fill("Bust line");
	};
	const read = async (value: string) => {
		await book.getByLabel("Reading 1").fill(value);
		await page.keyboard.press("Enter");
		await expect(book.getByLabel("Reading 2")).toBeFocused();
		await expect(book.getByText(/Reading 1/)).toHaveCount(0);
		await book.getByLabel("Reading 2").fill(value);
	};
	await choose("sample_chest_flat");
	await read("18");
	await click(page, "Save readings");
	await expect(book).toContainText("Flat width only");
	await expect(
		book.getByRole("button", { name: "Propose target" }),
	).toHaveCount(0);
	await click(page, "Record readings");
	await choose("sample_bust_finished");
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 640 });
		expect(await book.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
			true,
		);
	}
	await book.getByLabel("Reading 1").fill("35⅛″");
	await click(page, "Save readings");
	await expect(book).toContainText("Provisional");
	await page.reload();
	await pieceButton(page, 1).click();
	await click(page, "Sample measurements");
	await expect(book).toContainText("35⅛″");
	await book
		.locator(".body-history-entry")
		.filter({ hasText: "35⅛″" })
		.getByRole("button", { name: "Correct reading" })
		.click();
	await read("36");
	await expect(book.getByText(/35⅛/)).toHaveCount(0);
	await click(page, "Save correction");
	await book.getByText(/Compare original · revision 3/).click();
	await expect(book.locator("details.body-original")).toContainText("35⅛″");
	await expect(book).toContainText("Mean 36″");
	await click(page, "Propose target");
	await book.getByLabel("Copy this dimension").selectOption("As measured");
	await click(page, "Save proposed target");
	await expect(book.locator(".body-review")).toContainText(
		"Proposed finished target36″",
	);
	await click(page, "Revise request");
	await book.getByLabel("Copy this dimension").selectOption("Increase");
	await book.getByLabel("Agreed increase").fill("-1");
	await expect(book.getByLabel("Agreed increase")).toHaveAttribute(
		"aria-invalid",
		"true",
	);
	await expect(
		book.getByRole("button", { name: "Save proposed target" }),
	).toBeDisabled();
	await book.getByLabel("Agreed increase").fill("½″");
	await expect(book.locator(".sample-equation")).toContainText(
		"Sample source36″Agreed change+½″Proposed finished target36½″",
	);
	const sent: string[] = [];
	await page.route("**/_serverFn/**", async (r) => {
		const data = r.request().postData();
		if (!data?.includes("Increase")) return r.continue();
		sent.push(data);
		if (sent.length === 2) await r.fetch();
		await r.abort();
	});
	await click(page, "Save proposed target");
	await expect(book.getByLabel("Agreed increase")).toHaveValue("½″");
	await click(page, "Check save and retry if missing");
	await click(page, "Check save and retry if missing");
	await expect(
		book.getByRole("heading", { name: /Saved .*revision 6/ }),
	).toBeFocused();
	expect(sent).toHaveLength(2);
	expect(sent[0]).toEqual(sent[1]);
	await page.unrouteAll();
	await page.reload();
	await pieceButton(page, 1).click();
	await click(page, "Sample measurements");
	await expect(book.locator(".body-review")).toContainText("36½″");
	await book.getByLabel("Display unit").selectOption("cm");
	await expect(book.locator(".body-review")).toContainText("92.71 cm");
	await book.getByLabel("Display unit").selectOption("in");
	await expect(book.locator(".body-review")).toContainText("36½″");
	await click(page, "Revise request");
	await book.getByLabel("Copy this dimension").selectOption("Decrease");
	await book.getByLabel("Agreed decrease").fill("½");
	await click(page, "Save proposed target");
	await expect(book.locator(".body-review")).toContainText("35½″");
	await click(page, "Revise request");
	await book.getByLabel("Copy this dimension").selectOption("As measured");
	const second = await context.newPage();
	await second.goto(page.url());
	await pieceButton(second, 1).click();
	await click(second, "Record return");
	await second.getByLabel("Condition at return").fill("Clean");
	await click(second, "Review return");
	await click(second, "Confirm return");
	await expect(second.locator(".property")).toContainText("Returned articles");
	await click(page, "Save proposed target");
	await expect(book.getByRole("alert")).toContainText("Returned sample");
	page.once("dialog", (d) => d.accept());
	await click(page, "Discard edits");
	await book.getByLabel("Revision history").selectOption("6");
	await expect(book.locator(".body-review")).toContainText("36½″");
	await expect(
		book.getByRole("button", { name: "Revise request" }),
	).toHaveCount(0);
	await click(page, "Close");
	await second.close();
	await page.reload();
	await pieceButton(page, 1).click();
	await receive();
	await click(page, "Sample measurements");
	await expect(book).toContainText("No assessment for this receipt");
	await book.getByLabel("Article receipt").selectOption({ index: 1 });
	await expect(book).toContainText("History only");
	await book.getByLabel("Revision history").selectOption("3");
	await expect(book).toContainText("35⅛″");
	await page.keyboard.press("Escape");
	await expect(
		page.getByRole("button", { name: "Sample measurements" }),
	).toBeFocused();
	await pieceButton(page, 2).click();
	await click(page, "Sample measurements");
	await expect(book).not.toContainText("Leaf-13");
});

test("T013 restores the pending piece and exact calculated proposal after correction and return", async ({
	page,
	context,
}) => {
	test.setTimeout(60000);
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Copy item");
	await click(page, "Review booking");
	await click(page, "Book order");
	await pieceButton(page, 2).click();
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("Mint");
	await page.getByLabel("Condition at receipt").fill("Clean");
	await click(page, "Save receipt");
	await click(page, "Sample measurements");
	const book = page.getByRole("dialog");
	await expect(book).toContainText("Priya · Item 2");
	await click(page, "Assess sample");
	await book.getByLabel("Does it fit now?").selectOption("Yes");
	await book.getByLabel("Style", { exact: true }).fill("Darted");
	await book.getByLabel("Closure and position").fill("Front hooks");
	await book.getByLabel("What to copy").fill("Both panels");
	await book.getByRole("checkbox").check();
	await click(page, "Save assessment");
	await click(page, "Record readings");
	for (const [view, raw] of [
		["front", "18⅛″"],
		["back", "17⅞″"],
	] as const) {
		await book
			.getByLabel("Sample reading")
			.selectOption("sample_bust_finished_" + view + "/both/" + view);
		await book.getByLabel(/Marked level/).fill("Side pins");
		await book.getByLabel("Reading 1").fill(raw);
		await click(page, "Independent repeat");
		await book.getByLabel("Reading 2").fill(raw);
		await click(
			page,
			view === "front" ? "Keep and choose another" : "Save readings",
		);
	}
	await expect(book.locator(".body-review")).toContainText(
		"Calculated · Bust · front span + Bust · back span = 36″",
	);
	await click(page, "Propose target");
	await book.getByLabel("Copy this dimension").selectOption("Increase");
	await book.getByLabel("Agreed increase").fill("½");
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes("Increase"))
			return route.continue();
		await route.fetch();
		await route.abort();
	});
	await click(page, "Save proposed target");
	await expect(book.getByRole("alert")).toContainText("Save unconfirmed");
	const other = await context.newPage();
	await other.goto(page.url());
	await pieceButton(other, 2).click();
	await click(other, "Sample measurements");
	await expect(other.getByRole("dialog")).toContainText("36½″");
	await other.getByRole("button", { name: "Correct reading" }).first().click();
	await other.getByLabel("Reading 1").fill("18¹⁄₁₆″");
	await click(other, "Save correction");
	await expect(other.getByRole("dialog")).toContainText("Provisional");
	await expect(other.getByRole("dialog")).not.toContainText("36½″");
	await click(other, "Close");
	await click(other, "Record return");
	await other.getByLabel("Condition at return").fill("Clean");
	await click(other, "Review return");
	await click(other, "Confirm return");
	await expect(other.locator(".property")).toContainText("Returned articles");
	await other.close();
	page.once("dialog", (d) => d.accept());
	await click(page, "Leave and check later");
	await page.reload();
	await expect(pieceButton(page, 2)).toHaveAttribute("aria-pressed", "true");
	await click(page, "Sample measurements");
	await click(page, "Check save");
	await expect(
		book.getByRole("heading", { name: /Saved .*revision 3/ }),
	).toBeFocused();
	await expect(book).toContainText("Earlier revision");
	await expect(book).toContainText("Returned · History only");
	await expect(book).toContainText("36½″");
	await expect(
		book.getByRole("button", { name: "Revise request" }),
	).toHaveCount(0);
	await book.getByLabel("Revision history").selectOption("4");
	await expect(book).toContainText("18¹⁄₁₆″");
	await click(page, "Close");
	await click(page, "Prepare measurements");
	await expect(book).toContainText(
		"Returned · History only. A new copy needs a new intake and assessment.",
	);
	await expect(book.getByLabel(/Finished sample for/)).toHaveCount(0);
	await click(page, "Close");
	await pieceButton(page, 1).click();
	await click(page, "Sample measurements");
	await expect(book).toContainText("No sample for this piece");
});

test("T013 phone tape guide, fit, disputed set and offline recovery", async ({
	page,
	context,
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	const tag = "Mint".repeat(10);
	await page.getByLabel("Article tag").fill(tag);
	await page.getByLabel("Condition at receipt").fill("Intact");
	await click(page, "Save receipt");
	await expect(page.locator(".property")).toContainText(tag);
	const book = page.getByRole("dialog");
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (!route.request().postData()?.includes('"list"'))
			return route.continue();
		await gate;
		await route.abort();
	});
	await click(page, "Sample measurements");
	await expect(book).toContainText("Opening receipt");
	release();
	await expect(book.getByRole("alert")).toContainText(
		"Cannot refresh sample history",
	);
	await page.unrouteAll();
	await click(page, "Try again");
	await click(page, "Assess sample");
	await expect(book).toContainText("Fit unknown");
	await book.getByLabel("Does it fit now?").selectOption("Declined");
	await click(page, "Save assessment");
	await expect(book).toContainText("Fits now? Declined");
	await click(page, "Record readings");
	await book
		.getByLabel("Sample reading")
		.selectOption("sample_armhole_back/right/back");
	await expect(book.getByRole("img")).toHaveAccessibleName(
		/back view · wearer’s right.*shoulder join/,
	);
	await expect(book.locator("header")).toContainText(tag);
	await expect(book.locator("figure")).toContainText("Repeat within 5 mm");
	await book.getByLabel(/Marked level/).fill("Shoulder seam");
	const input = book.getByLabel("Reading 1");
	await input.focus();
	await page.keyboard.press("Tab");
	await expect(
		book.getByRole("combobox", { name: "Unit", exact: true }),
	).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(book.getByLabel("Inch fraction")).toBeFocused();
	await expect(book.getByRole("option", { name: /one sixteenth/ })).toHaveCount(
		1,
	);
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	for (const [width, height, size] of [
		[320, 256, 100],
		[320, 640, 200],
		[390, 300, 100],
		[768, 800, 100],
		[1440, 900, 100],
	] as const) {
		await page.setViewportSize({ width, height });
		await page.evaluate((n) => {
			document.documentElement.style.fontSize = n + "%";
		}, size);
		// Let the viewport and the context ResizeObserver settle before moving focus.
		await page.evaluate(
			() =>
				new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
				),
		);
		const metrics = await book.evaluate((el) => {
			const boxes = Array.from(
				el.querySelectorAll("button,select,input,summary"),
				(n) => n.getBoundingClientRect(),
			).filter((r) => r.width && r.height);
			const [a, b] = Array.from(
				el.querySelectorAll(".body-fractions button"),
				(n) => n.getBoundingClientRect(),
			);
			const guide = el.querySelector("figure")!.getBoundingClientRect();
			const fields = el
				.querySelector(".body-work > div")!
				.getBoundingClientRect();
			return {
				overflow: el.scrollWidth - el.clientWidth,
				small: boxes.filter((r) => r.width < 48 || r.height < 48).length,
				gap: b!.left - a!.right,
				beside: guide.right <= fields.left,
				font: getComputedStyle(el).fontFamily,
			};
		});
		expect(metrics.overflow).toBeLessThanOrEqual(0);
		expect(metrics.small).toBe(0);
		expect(metrics.gap).toBeGreaterThanOrEqual(8);
		expect(metrics.beside).toBe(width >= 768);
		expect(metrics.font).toContain("Source Sans 3");
		for (const control of [
			input,
			book.getByRole("button", { name: "Save readings" }),
		]) {
			await control.focus();
			await control.evaluate((e) => e.scrollIntoView({ block: "center" }));
			await expect(
				control,
				width + " × " + height + " at " + size + "%",
			).toBeInViewport({ ratio: 0.99 });
			await expect
				.poll(() =>
					control.evaluate((e) => {
						const r = e.getBoundingClientRect();
						return e.contains(
							document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
						);
					}),
				)
				.toBe(true);
		}
	}
	await page.setViewportSize({ width: 390, height: 700 });
	await input.fill("8");
	await click(page, "Add one eighth");
	await expect(input).toHaveValue("8 1/8");
	page.once("dialog", (d) => d.dismiss());
	await page.keyboard.press("Escape");
	await expect(input).toHaveValue("8 1/8");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("9");
	await click(page, "Check reading");
	await expect(book).toContainText("third reading needed");
	await book.getByRole("checkbox").check();
	await book.getByLabel("Reading 3").fill("10");
	await context.setOffline(true);
	await expect(book.getByRole("status")).toContainText("Offline");
	await click(page, "Save readings");
	await expect(book.getByRole("alert")).toContainText("Offline");
	await expect(book.getByLabel("Reading 3")).toHaveValue("10");
	await context.setOffline(false);
	await click(page, "Save readings");
	await expect(book).toContainText("Disputed · re-mark and retake");
	await expect(
		book.getByRole("button", { name: "Propose target" }),
	).toHaveCount(0);
	await click(page, "Re-mark and retake");
	page.once("dialog", (d) => d.accept());
	await page.goBack();
	await expect(book.getByLabel("Revision history")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(
		page.getByRole("button", { name: "Sample measurements" }),
	).toBeFocused();
	await context.clearCookies();
	await click(page, "Sample measurements");
	await expect(book).toContainText("Access denied");
	await expect(book).not.toContainText(tag);
});

test("T013 keeps compatible notes, replaces a mark and blocks a changed design", async ({
	page,
	context,
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("Aster");
	await page.getByLabel("Condition at receipt").fill("Intact");
	await click(page, "Save receipt");
	await click(page, "Sample measurements");
	const book = page.getByRole("dialog");
	await click(page, "Assess sample");
	await click(page, "Save assessment");
	await click(page, "Record readings");
	await book
		.getByLabel("Sample reading")
		.selectOption("opening_length/both/back");
	await expect(book.getByRole("img")).toHaveAccessibleName(
		/back view.*Unfasten the back closure/,
	);
	await expect(book.getByLabel("Support and fastening")).toHaveValue(
		"Unfastened and relaxed",
	);
	await book.getByLabel(/Marked level/).fill("Back hooks");
	await book
		.getByRole("combobox", { name: "Source", exact: true })
		.selectOption("Missing");
	await click(page, "Save readings");
	await click(page, "Record readings");
	await book
		.getByLabel("Sample reading")
		.selectOption({ label: "Continue Usable opening · back · Back hooks" });
	await expect(book.getByLabel("Support and fastening")).toHaveValue(
		"Unfastened and relaxed",
	);
	await book.getByLabel("Reading 1").fill("8⅛″");
	await click(page, "Keep and choose another");
	await book
		.getByLabel("Sample reading")
		.selectOption("sample_hem_finished/both/front");
	await book.getByLabel(/Marked level/).fill("Original hem");
	const reading = book.getByLabel("Reading 1");
	const unit = book.getByRole("combobox", { name: "Unit", exact: true });
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 700 });
		for (const select of [
			book.getByRole("combobox", { name: "Source", exact: true }),
			book.getByLabel("Tape tick"),
			unit,
			book.getByLabel("Inch fraction"),
		]) {
			expect((await select.boundingBox())?.height).toBeGreaterThanOrEqual(48);
		}
	}
	await reading.focus();
	await page.keyboard.press("Tab");
	await expect(unit).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(book.getByLabel("Inch fraction")).toBeFocused();
	await reading.fill("36");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("36");
	await click(page, "Save readings");
	await expect(
		book.locator(".body-history-entry").filter({ hasText: "Back hooks" }),
	).toContainText("SAMPLE · Developed · back");
	await expect(
		book.getByRole("button", { name: "Propose target" }),
	).toHaveCount(0);
	await click(page, "Update assessment");
	await book.getByLabel("Does it fit now?").selectOption("Yes");
	await book.getByLabel("Style", { exact: true }).fill("Darted");
	await book.getByLabel("Closure and position").fill("Back hooks");
	await book.getByLabel("What to copy or change").fill("Copy the hem");
	await book.getByRole("checkbox", { name: /I checked the condition/ }).check();
	await expect(
		book.getByRole("button", { name: "Save assessment" }),
	).toBeDisabled();
	await book
		.getByRole("checkbox", { name: /Keep their original entries and dates/ })
		.check();
	await click(page, "Save assessment");
	await expect(book).toContainText("8⅛″");
	await expect(book).toContainText("Mean 36″");

	async function propose() {
		await click(page, "Propose target");
		await book.getByLabel("Copy this dimension").selectOption("Increase");
		await book.getByLabel("Agreed increase").fill("½″");
		await click(page, "Save proposed target");
		await expect(book.locator(".body-review")).toContainText("36½″");
	}
	await propose();
	await book
		.locator(".body-history-entry")
		.filter({ hasText: "Original hem" })
		.getByRole("button", { name: "Retake at a different mark" })
		.click();
	await book.getByLabel(/Marked level/).fill("Trial hem mark");
	await book.getByLabel("New Reading 1").fill("36");
	await click(page, "Independent repeat");
	await book.getByLabel("New Reading 2").fill("36");
	await book
		.getByLabel("Why did the mark move?")
		.fill("Used the marked seam line at review");
	await click(page, "Save retake");
	await expect(book).toContainText("Retaken at a new mark");
	await expect(book.locator(".body-review")).toContainText("Trial hem mark");
	await expect(book.locator(".body-review")).not.toContainText("36½″");
	await book.getByText(/Compare original · revision 5/).click();
	await expect(book.locator("details.body-original")).toContainText(
		"Original hem",
	);
	await propose();

	await click(page, "Revise request");
	await book.getByLabel("Copy this dimension").selectOption("As measured");
	const other = await context.newPage();
	await other.goto(page.url());
	await click(other, "Edit details");
	await optional(other);
	await other
		.getByLabel("Design", { exact: true })
		.fill("Raise blouse hem by one inch");
	await click(other, "Save changes");
	await expect(
		other.getByText("Raise blouse hem by one inch", { exact: true }),
	).toBeVisible();
	await click(page, "Save proposed target");
	await expect(book.getByRole("alert")).toContainText("changed piece");
	page.once("dialog", (d) => d.accept());
	await click(page, "Discard edits");
	await expect(book).toContainText("The piece changed since this assessment");
	await expect(
		book.getByRole("button", { name: "Revise request" }),
	).toHaveCount(0);
	await expect(book.locator(".body-review")).toContainText("36½″");
	await click(page, "Close");
	await click(page, "Sample measurements");
	await expect(book).toContainText("The piece changed since this assessment");
	await expect(
		book.getByRole("button", { name: "Update assessment" }),
	).toHaveCount(0);
	await click(page, "Start fresh assessment");
	await click(page, "Save assessment");
	await expect(book).toContainText("No readings recorded");
	await other.close();
});

test("T014 compares profile sittings, reconciles preparation and takes a new hem reading", async ({
	page,
	context,
}) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await click(page, "Meena");
	const book = page.getByRole("dialog");
	const newSitting = async (day?: string) => {
		await click(page, "Body measurements");
		await click(page, "New sitting");
		if (day) await book.getByLabel("Sitting date").fill(day);
		await book.getByLabel("Intended garment").selectOption("Darted blouse");
	};
	const read = async (key: string, raw: string, level?: string) => {
		await book.getByLabel("Body reading").selectOption(key);
		if (level) await book.getByLabel(/Marked level/).fill(level);
		await book.getByLabel("Reading 1").fill(raw);
		await click(page, "Independent repeat");
		await book.getByLabel("Reading 2").fill(raw);
	};
	await newSitting("2026-12-19");
	await read("shoulder_full/both/back", "15½″");
	await click(page, "Keep and choose another");
	await read("bust_full/both/front", "34½″");
	await click(page, "Keep and choose another");
	await read("blouse_hem_round/both/front", "35″", "Original hem");
	await click(page, "Save sitting");
	await click(page, "Close");
	await newSitting("2026-12-19");
	await book.getByLabel("Body reading").selectOption("bust_full/both/front");
	await book.getByLabel("Reading 1").fill("35⅛″");
	await click(page, "Keep and choose another");
	await read("blouse_hem_round/both/front", "34″", "Lower edge");
	await click(page, "Save sitting");
	await click(page, "Close");
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Priya" });
	await dates(page, "Kurti");
	await click(page, "Review booking");
	await click(page, "Book order");
	await pieceButton(page, 1).click();
	let ready!: () => void;
	const waitForPreparation = new Promise<void>((resolve) => {
		ready = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if ((route.request().postData() ?? "").includes('"open"')) {
			await waitForPreparation;
			return route.abort();
		}
		return route.continue();
	});
	await click(page, "Prepare measurements");
	await expect(book.getByRole("status")).toContainText("Opening preparation");
	ready();
	await expect(book.getByRole("alert")).toContainText("Could not refresh");
	await page.unrouteAll();
	await click(page, "Try again");
	await expect(book).toContainText("Meena · Item 1");
	await click(page, "Compare sittings");
	await expect(book).toContainText("Not retaken");
	await expect(book).toContainText("35⅛″");
	await expect(book).toContainText("Incompatible reading");
	await expect(
		book.getByRole("heading", { name: "Compare BODY sittings" }),
	).toBeFocused();
	await page.goBack();
	await expect(
		book.getByRole("button", { name: "Prepare piece" }),
	).toHaveAttribute("aria-pressed", "true");
	await click(page, "Compare sittings");
	const firstSitting = book.getByLabel("First sitting");
	await expect(
		firstSitting.getByRole("option", { name: /19 Dec 2026 · Sitting 1/ }),
	).toHaveCount(1);
	await expect(
		firstSitting.getByRole("option", { name: /19 Dec 2026 · Sitting 2/ }),
	).toHaveCount(1);
	await firstSitting.focus();
	await page.keyboard.press("Tab");
	await expect(book.getByLabel("Second sitting")).toBeFocused();
	await book.getByLabel("Display unit").selectOption("cm");
	await expect(book).toContainText("87.63 cm");
	const secondSitting = book.getByLabel("Second sitting");
	const older = await firstSitting.inputValue();
	const newer = await secondSitting.inputValue();
	await firstSitting.selectOption(newer);
	await expect(book).toContainText("Choose two different revisions.");
	await secondSitting.selectOption(older);
	const comparisonShoulder = book.locator(".prep-compare-row").filter({
		has: page.getByRole("heading", {
			name: "Shoulder tip to tip",
			exact: true,
		}),
	});
	await expect(comparisonShoulder.locator(".prep-side").first()).toContainText(
		"Not retaken",
	);
	await firstSitting.selectOption(older);
	await secondSitting.selectOption(newer);
	await book.getByLabel("Display unit").selectOption("in");
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: 700 });
		await expect
			.poll(() => book.evaluate((el) => el.scrollWidth <= el.clientWidth))
			.toBe(true);
		const columns = await book
			.locator(".prep-picker-grid")
			.first()
			.evaluate(
				(el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
			);
		expect(columns).toBe(width < 640 ? 1 : 2);
	}
	await page.setViewportSize({ width: 390, height: 700 });
	await page.keyboard.press("Escape");
	await expect(
		book.getByRole("button", { name: "Prepare piece" }),
	).toHaveAttribute("aria-pressed", "true");
	await book.getByText("Construction and changes", { exact: true }).click();
	const shoulder = book.locator(".prep-row").filter({
		has: page.getByRole("heading", {
			name: "Shoulder tip to tip",
			exact: true,
		}),
	});
	await expect(shoulder).toContainText("Not retaken");
	const filter = book.getByLabel("Show readings");
	await filter.selectOption("ready");
	await expect(shoulder).toBeVisible();
	await shoulder.getByRole("button", { name: /Reconfirm and use/ }).click();
	await filter.selectOption("selected");
	await expect(shoulder).toContainText("Selected for this piece.");
	await filter.selectOption("all");
	const bust = book.locator(".prep-row").filter({
		has: page.getByRole("heading", { name: "Full bust round", exact: true }),
	});
	await expect(bust).toContainText("Provisional");
	await expect(bust.getByRole("button", { name: /Use reading/ })).toHaveCount(
		0,
	);
	await book.getByLabel("Hem mark", { exact: true }).fill("Original hem");
	const hem = book.locator(".prep-row").filter({
		has: page.getByRole("heading", {
			name: "Round at blouse end",
			exact: true,
		}),
	});
	await hem.getByRole("button", { name: /Use reading/ }).click();
	const sent: string[] = [];
	let drop!: () => void;
	const delayed = new Promise<void>((resolve) => {
		drop = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		const data = route.request().postData();
		if (!data?.includes("T014 lost reply")) return route.continue();
		sent.push(data);
		await route.fetch();
		await delayed;
		await route.abort();
	});
	await book.getByLabel("Change notes").fill("T014 lost reply");
	await context.setOffline(true);
	await expect(book).toContainText("Offline");
	await click(page, "Save preparation");
	await expect(book.getByRole("alert")).toContainText("Offline");
	await expect(book.getByLabel("Change notes")).toHaveValue("T014 lost reply");
	await context.setOffline(false);
	await click(page, "Save preparation");
	await expect(book.getByText("Saving or checking the receipt…")).toBeVisible();
	await expect(
		book.getByRole("button", { name: "Save preparation", exact: true }),
	).toBeDisabled();
	drop();
	await expect(book.getByRole("alert")).toContainText("Save unconfirmed");
	await page.unrouteAll();
	await click(page, "Check save and retry if missing");
	await expect(
		book.getByRole("heading", { name: "Saved preparation · revision 1" }),
	).toBeFocused();
	await expect(book).toContainText("15½″");
	await expect(
		book.getByRole("region", { name: "Saved preparation evidence" }),
	).toContainText("Reconfirmed");
	expect(sent).toHaveLength(1);

	await click(page, "Prepare piece");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByLabel("Hem mark", { exact: true })
		.fill(
			"One inch higher at the pinned finished edge beside the centre front closure",
		);
	await book.getByRole("checkbox", { name: "Hem or band mark moved" }).check();
	await expect(hem).toContainText("No compatible observation");
	await click(page, "Save preparation");
	await expect(
		book.getByRole("heading", { name: "Saved preparation · revision 2" }),
	).toBeFocused();
	await click(page, "Prepare piece");
	await hem.getByRole("button", { name: /Take reading/ }).click();
	page.once("dialog", (dialog) => dialog.accept());
	await page.keyboard.press("Escape");
	await expect(hem.getByRole("heading")).toBeFocused();
	await hem.getByRole("button", { name: /Take reading/ }).click();
	await expect(
		book.getByRole("img", { name: /round at blouse end/i }),
	).toBeVisible();
	await expect(
		book.getByText(/Start and finish at the same mark/),
	).toBeVisible();
	await expect(book.getByLabel(/Marked level/)).toHaveValue(/One inch higher/);
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("in");
	const firstReading = book.getByLabel("Reading 1");
	const eighth = book.getByRole("button", { name: "Add one eighth" });
	const sixteenth = book.getByRole("button", { name: "Add one sixteenth" });
	await page.setViewportSize({ width: 390, height: 300 });
	await firstReading.fill("oops");
	await click(page, "Independent repeat");
	await expect(book.getByRole("alert")).toBeFocused();
	await firstReading.fill("36");
	await page.evaluate(() => {
		const viewport = window.visualViewport!;
		Object.defineProperty(viewport, "height", {
			configurable: true,
			value: 205,
		});
		viewport.dispatchEvent(new Event("resize"));
	});
	await expect
		.poll(async () => {
			const box = await firstReading.boundingBox();
			return !!box && box.y >= 0 && box.y + box.height <= 205;
		})
		.toBe(true);
	await expect(firstReading).toBeFocused();
	await page.evaluate(() => {
		const viewport = window.visualViewport!;
		Reflect.deleteProperty(viewport, "height");
		viewport.dispatchEvent(new Event("resize"));
	});
	await eighth.click();
	await expect(firstReading).toHaveValue("36 1/8");
	await firstReading.fill("36");
	await sixteenth.click();
	await expect(firstReading).toHaveValue("36 1/16");
	await firstReading.fill("36");
	await firstReading.press("Enter");
	await expect(book.getByLabel("Reading 2")).toBeFocused();
	await expect(book.getByLabel("Reading 2")).toHaveValue("");
	await book.getByLabel("Reading 2").fill("36");
	await page.setViewportSize({ width: 390, height: 700 });
	await click(page, "Save sitting");
	await expect(book).toContainText("Readings saved");
	await expect(hem.getByRole("heading")).toBeFocused();
	await expect(hem).toContainText("36″");
	await hem.getByRole("button", { name: /Use reading/ }).click();
	await page.setViewportSize({ width: 320, height: 256 });
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	const initialSize = await page
		.locator("html")
		.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
	await page.locator("html").evaluate((el, size) => {
		el.style.fontSize = size * 2 + "px";
	}, initialSize);
	await expect(page.locator("html")).toHaveCSS(
		"font-size",
		initialSize * 2 + "px",
	);
	await expect
		.poll(() => book.evaluate((el) => el.scrollWidth <= el.clientWidth))
		.toBe(true);
	const design = book.getByText(/^Design dimensions ·/);
	await design.click();
	const prepareNav = book.getByRole("navigation", {
		name: "Preparation views",
	});
	const geometry = await book.evaluate((el) => {
		const targets = [
			...el.querySelectorAll(
				"button, select, input:not([type=checkbox]), summary",
			),
		];
		return {
			undersized: targets
				.filter((target) => {
					const rect = target.getBoundingClientRect();
					return (
						target.checkVisibility() && (rect.width < 48 || rect.height < 48)
					);
				})
				.map(
					(target) =>
						target.getAttribute("aria-label") ||
						target.closest("label")?.textContent ||
						target.textContent,
				),
			font: getComputedStyle(el).fontFamily,
		};
	});
	expect(geometry.undersized).toEqual([]);
	await expect
		.poll(() => book.evaluate((el) => el.scrollWidth <= el.clientWidth))
		.toBe(true);
	expect(geometry.font).toContain("Source Sans 3");
	const buttons = await prepareNav
		.getByRole("button")
		.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
	for (const rect of buttons) {
		expect(rect.width).toBeGreaterThanOrEqual(48);
		expect(rect.height).toBeGreaterThanOrEqual(48);
	}
	expect(buttons[1].left - buttons[0].right).toBeGreaterThanOrEqual(8);
	const save = book.getByRole("button", {
		name: "Save preparation",
		exact: true,
	});
	await book.getByLabel("Display unit").focus();
	await page.keyboard.press("Tab");
	await expect(save).toBeFocused();
	await expect
		.poll(() =>
			save.evaluate((el) => {
				const { x, y, width, height } = el.getBoundingClientRect();
				const dialog = el.closest("dialog")!.getBoundingClientRect();
				return (
					y >= dialog.top &&
					y + height <= dialog.bottom &&
					el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
				);
			}),
		)
		.toBe(true);
	await expect(book.getByRole("alert")).toHaveCount(0);
	await page.evaluate(() => {
		document.documentElement.style.removeProperty("font-size");
	});
	await page.emulateMedia({
		forcedColors: "none",
		reducedMotion: "no-preference",
	});
	await page.setViewportSize({ width: 390, height: 700 });

	await click(page, "Save preparation");
	await expect(
		book.getByRole("heading", { name: "Saved preparation · revision 3" }),
	).toBeFocused();
	await expect(book).toContainText("One inch higher");
	await book.getByLabel("Preparation revision").focus();
	await book.getByLabel("Preparation revision").selectOption("1");
	await expect(book.getByLabel("Preparation revision")).toBeFocused();
	await expect(book).toContainText("Original hem");
	await expect(book).toContainText("Earlier revision");
	await page.keyboard.press("Escape");
	await expect(hem).toContainText("Selected for this piece.");
	await expect(shoulder).toContainText("Selected for this piece.");
	await click(page, "Close");

	const other = await context.newPage();
	await other.goto(page.url());
	await pieceButton(other, 1).click();
	await click(page, "Prepare measurements");
	await expect(book).toContainText("Selected for this piece");
	await click(other, "Edit details");
	await optional(other);
	await other.getByLabel("Design", { exact: true }).fill("Raise hem again");
	await click(other, "Save changes");
	await expect(
		other.getByText("Raise hem again", { exact: true }),
	).toBeVisible();
	await click(page, "Save preparation");
	await expect(book.getByRole("alert")).toContainText(
		"piece or a measurement source changed",
	);
	await other.close();
	page.once("dialog", (d) => d.accept());
	await click(page, "Close");
	await pieceButton(page, 2).click();
	await click(page, "Prepare measurements");
	await expect(book).toContainText("Priya · Item 2");
	await click(page, "Compare sittings");
	await expect(book).toContainText("No BODY sittings for this wearer");
	await click(page, "Saved preparations");
	await expect(book).toContainText("No saved preparation");
	await expect(book).not.toContainText("15½″");
	await click(page, "Close");
	await context.clearCookies();
	await click(page, "Prepare measurements");
	await expect(book.getByRole("alert")).toContainText("Access denied");
	await expect(book).not.toContainText("Priya");
});

test("T014 keeps the mark after guided entry and clears a changed opening position", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree blouse");
	await click(page, "Save draft");
	await click(page, "Prepare measurements");
	const book = page.getByRole("dialog");
	const setup = book.getByText("Construction and changes", { exact: true });
	await setup.click();
	await book
		.getByRole("combobox", { name: "Closure", exact: true })
		.selectOption("Partial opening");
	const position = book.getByRole("combobox", {
		name: "Opening position",
		exact: true,
	});
	await position.selectOption("back");
	const design = book.getByText(/^Design dimensions ·/);
	await design.click();
	const opening = book.getByLabel("Usable opening length", { exact: true });
	await opening.fill("8");
	await position.selectOption("front");
	await expect(opening).toHaveValue("");
	const heading = book.getByRole("heading", {
		name: "Round at blouse end",
		exact: true,
	});
	const hem = book.locator(".prep-row").filter({
		has: page.getByRole("heading", {
			name: "Round at blouse end",
			exact: true,
		}),
	});
	await expect(hem).toContainText("Name the current mark");
	await hem.getByRole("button", { name: /Take reading/ }).click();
	await book.getByLabel(/Marked level/).fill("Pinned lower edge");
	await book.getByLabel("Reading 1").fill("34½″");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("34½″");
	await click(page, "Save sitting");
	await expect(heading).toBeFocused();
	await expect(hem).toContainText("34½″");
	await hem.getByRole("button", { name: /Use reading/ }).click();
	await click(page, "Save preparation");
	await expect(book).toContainText("Opening at front");
	await expect(book).toContainText("Pinned lower edge");
});

test("T014 clears current selections on draft reassignment, copy and split", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await click(page, "Save draft");
	await click(page, "Prepare measurements");
	const book = page.getByRole("dialog");
	await expect(book).toContainText("Priya");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book.getByLabel("Change notes").fill("Priya's prep");
	await click(page, "Save preparation");
	await expect(book).toContainText("Priya's prep");
	await click(page, "Close");
	await click(page, "Edit draft");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await click(page, "Save draft");
	await click(page, "Prepare measurements");
	await expect(book).toContainText("Meena");
	await click(page, "Saved preparations");
	await expect(book).toContainText("No saved preparation");
	await expect(book).not.toContainText("Priya's prep");
	await click(page, "Close");
	await click(page, "Edit draft");
	await click(page, "Copy item");
	await page.getByLabel("Quantity", { exact: true }).fill("2");
	await click(page, "Save draft");
	await pieceButton(page, 2).click();
	await expect(
		page.getByRole("button", { name: "Prepare measurements" }),
	).toHaveCount(0);
	await click(page, "Split off one");
	await click(page, "Confirm split");
	await pieceButton(page, 3).click();
	await click(page, "Prepare measurements");
	await click(page, "Saved preparations");
	await expect(book).toContainText("No saved preparation");
});

test("T014 distinguishes the three measurement states on a straight pant", async ({
	page,
}) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 1440, height: 900 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await click(page, "Save draft");
	await click(page, "Prepare measurements");
	const book = page.getByRole("dialog");
	const status = book.getByRole("region", { name: "Current completeness" });
	await expect(status).toContainText("Incomplete");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("combobox", { name: "Closure", exact: true })
		.selectOption("Waistband");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Display unit").selectOption("mm");
	await book.getByLabel("Finished side length").fill("940");
	await book.getByLabel("Finished leg opening round").fill("400");
	await book.getByLabel("Finished knee round").fill("280");
	await book.getByLabel("Agreed vertical rise ease").fill("20");
	await book.getByLabel("Agreed through-crotch ease").fill("30");
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await click(page, "Record missing or stale readings");
	const values: Record<string, string> = {
		bottom_tie_round: "800",
		hip_full: "960",
		outseam: "940",
		crotch_depth: "260",
		crotch_length: "700",
		thigh_round: "570",
		knee_round: "390",
		heel_pass_round: "320",
	};
	const paths = bodyPaths("Straight pant").filter((f) => values[f.id]);
	for (const [index, f] of paths.entries()) {
		await book.getByLabel("Body reading").selectOption(f.key);
		if (f.level) {
			const mark = book.getByLabel(/Marked level/);
			if (await mark.isEditable()) await mark.fill("Waist tie");
		}
		await book.getByLabel("Reading 1").fill(values[f.id]!);
		await click(page, "Independent repeat");
		await book.getByLabel("Reading 2").fill(values[f.id]!);
		await click(
			page,
			index + 1 === paths.length ? "Save sitting" : "Keep and choose another",
		);
	}
	await expect(book).toContainText("Readings saved");
	await book.getByText("Construction and changes", { exact: true }).click();
	await expect(book.getByLabel("Tie mark", { exact: true })).toHaveValue(
		"Waist tie",
	);
	for (const f of paths.filter((f) => f.id === "thigh_round")) {
		await expect(book.getByLabel("Current mark for " + f.label)).toHaveValue(
			"Waist tie",
		);
	}

	const choose = async (label: string) => {
		await book
			.getByRole("button", { name: "Use reading · " + label, exact: true })
			.or(
				book.getByRole("button", {
					name: "Reconfirm and use · " + label,
					exact: true,
				}),
			)
			.click();
	};
	const estimate = new Set([
		"bottom_tie_round",
		"hip_full",
		"outseam",
		"crotch_depth",
		"crotch_length",
	]);
	for (const f of paths.filter((f) => estimate.has(f.id)))
		await choose(f.label);
	await expect(status).toContainText("Enough to estimate");
	for (const f of paths.filter((f) => !estimate.has(f.id)))
		await choose(f.label);
	await expect(status).toContainText("Enough to estimate");
	await expect(
		book.getByText(/finished knee round needs clearance.*left/),
	).toBeVisible();
	await click(page, "Save preparation");
	await expect(book).toContainText("Saved result · Enough to estimate");
	await click(page, "Prepare piece");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Finished knee round").fill("400");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await expect(status).toContainText("Measurements complete");
	await expect(book).toContainText("Calculated through-crotch target · 730 mm");
	await expect(status).toContainText("Cutting requires separate checks");
	await click(page, "Save preparation");
	await expect(
		book.getByRole("heading", { name: "Saved preparation · revision 2" }),
	).toBeFocused();
	await expect(book).toContainText(
		"Saved result · Measurements complete at the time of save",
	);
	await expect(book).toContainText("DESIGN · Finished side length · 940 mm");
	await click(page, "Close");
	await expect(page.getByRole("button", { name: "Edit draft" })).toBeVisible();
});

test("T015 records one actual cut and preserves it through a linked re-cut", async ({
	page,
	context,
	browserName,
}) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 390, height: 720 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await optional(page);
	await page
		.getByLabel("Design", { exact: true })
		.fill("Agreed straight pocket");
	await page.getByLabel("Fit", { exact: true }).fill("Room at the knee");
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await dates(page, "Saree blouse");
	await page.getByLabel("Quantity", { exact: true }).fill("2");
	await click(page, "Add item");
	await dates(page, "Saree fall");
	await click(page, "Add item");
	await dates(page, "Dupatta");
	await click(page, "Review booking");
	await click(page, "Book order");
	const book = page.getByRole("dialog");
	const issues = book.getByRole("region", { name: "Unmet cut conditions" });
	for (const [piece, message] of [
		[2, "Split the quantity"],
		[3, "This service does not require a production cut"],
		[4, "Cut recording is unavailable for this garment"],
	] as const) {
		await pieceButton(page, piece).click();
		await click(page, "Review hand-drafted cut");
		await expect(issues).toContainText(message);
		await expect(
			book.getByRole("button", { name: "Record actual cut" }),
		).toBeDisabled();
		await click(page, "Close");
	}
	await pieceButton(page, 1).click();
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("800");
	await click(page, "Add charge");
	await click(page, "Lining");
	await page.locator("#line-1-supplier").selectOption("Customer");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await receiveCutCloth(page, "Narrow", false);
	await receiveCutCloth(page, "Cotton");
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("Unused trial pant");
	await page.getByLabel("Condition at receipt").fill("Intact");
	await click(page, "Save receipt");
	await click(page, "Put on hold");
	await page.getByLabel(/Reason for hold/).fill("Waiting for lining");
	await click(page, "Confirm hold");
	await click(page, "Review hand-drafted cut");
	await expect(
		book.getByRole("heading", { name: "Review hand-drafted cut" }),
	).toBeFocused();
	await selectCutMaterial(page, "Narrow");
	for (const message of [
		"Waiting for lining",
		"required Lining",
		"Too narrow",
		"Save a preparation",
	])
		await expect(issues).toContainText(message);
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeDisabled();
	page.once("dialog", (dialog) => dialog.accept());
	await click(page, "Go to Resume work");
	await expect(page.getByRole("button", { name: "Resume work" })).toBeFocused();
	await click(page, "Resume work");
	await click(page, "Review hand-drafted cut");
	await expect(issues).not.toContainText("Waiting for lining");
	await expect(issues).toContainText("required Lining");
	await click(page, "Go to Customer property");
	await expect(
		page.getByRole("heading", { name: "Customer property" }),
	).toBeFocused();
	await expect(page.getByText("Lining · Not checked")).toBeVisible();
	await click(page, "Body measurements");
	await click(page, "New sitting");
	await book.getByLabel("Sitting date").fill("2023-01-15");
	await book.getByLabel("Intended garment").selectOption("Straight pant");
	await book.getByLabel("Body reading").selectOption("hip_full/both/front");
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("mm");
	await book.getByLabel("Reading 1").fill("960");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("960");
	await click(page, "Save sitting");
	await click(page, "Close");
	await click(page, "Prepare measurements");
	await click(page, "Save preparation");
	await click(page, "Close");
	await click(page, "Review hand-drafted cut");
	await expect(issues).toContainText("past its remeasurement date");
	await expect(issues).toContainText("hip/seat");
	await expect(issues).toContainText("Finished side length");
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeDisabled();
	await click(page, "Go to preparation");
	await expect(
		page.getByRole("button", { name: "Prepare measurements" }),
	).toBeFocused();
	await preparePant(page);
	await click(page, "Review hand-drafted cut");
	await fillActualCut(page, "Cotton");
	await expect(issues).toContainText("required Lining");
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeDisabled();
	page.once("dialog", (dialog) => dialog.accept());
	await click(page, "Go to Customer property");
	await click(page, "Add supply");
	await page.getByLabel("Supply name").fill("Lining");
	await page.getByLabel("Provided by").selectOption("Customer");
	await page.getByLabel("Supply status").selectOption("Received");
	await click(page, "Save supply");
	await click(page, "Review hand-drafted cut");
	await fillActualCut(page, "Cotton");
	await click(page, "Record actual cut");
	await expect(
		book.getByRole("heading", { name: "Confirm what was cut" }),
	).toBeFocused();
	await expect(
		book.getByText("Agreed straight pocket", { exact: false }),
	).toBeVisible();
	await expect(
		book.getByText("Room at the knee", { exact: false }),
	).toBeVisible();
	await expect(
		book.getByText("Direction · One way · Border · None"),
	).toBeVisible();
	await click(page, "Cancel confirmation");
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeFocused();
	await click(page, "Record actual cut");
	await page.keyboard.press("Escape");
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeFocused();
	await click(page, "Record actual cut");
	await book
		.getByRole("heading", { name: "Confirm what was cut" })
		.press("Tab");
	await expect(
		book.getByRole("button", { name: "Cancel confirmation" }),
	).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(
		book.getByRole("button", { name: "I cut this piece" }),
	).toBeFocused();
	const other = await context.newPage();
	await other.goto(page.url());
	await pieceButton(other, 1).click();
	await other
		.getByRole("article", { name: "Unused trial pant", exact: true })
		.getByRole("button", { name: "Record return" })
		.click();
	await other.getByLabel("Condition at return").fill("Returned intact");
	await click(other, "Review return");
	await click(other, "Confirm return");
	await expect(
		other.getByRole("article", { name: "Unused trial pant", exact: true }),
	).toContainText("Returned");
	if (browserName === "chromium") {
		const sends: string[] = [];
		await page.route("**/_serverFn/**", async (route) => {
			const data = route.request().postData();
			if (!data?.includes("Checked the waist")) return route.continue();
			sends.push(data);
			if (sends.length === 1) return route.abort();
			await route.fetch();
			await other.goto(page.url());
			await pieceButton(other, 1).click();
			await click(other, "Put on hold");
			await other
				.getByLabel("Reason for hold")
				.fill("Hold committed after cut");
			await click(other, "Confirm hold");
			await expect(
				other.getByText("On hold · Hold committed after cut", { exact: true }),
			).toBeVisible();
			await route.abort();
		});
		await context.setOffline(true);
		await click(page, "I cut this piece");
		await expect(book.getByRole("alert")).toContainText("Offline");
		await expect(
			book.getByRole("button", { name: "I cut this piece" }),
		).toHaveCount(0);
		await context.setOffline(false);
		await click(page, "Check cut receipt");
		await expect(book.getByRole("alert")).toContainText("Cut save unconfirmed");
		await click(page, "Check cut receipt");
		await expect(book.getByRole("alert")).toContainText(
			"Cut save unconfirmed",
			{
				timeout: 20000,
			},
		);
		await page.unrouteAll();
		page.once("dialog", (dialog) => dialog.accept());
		await page.reload();
		await expect(pieceButton(page, 1)).toHaveAttribute("aria-pressed", "true");
		await click(page, "Check pending cut entry");
		await click(page, "Check cut receipt");
		await expect(
			book.getByRole("heading", { name: "Cut 1 recorded" }),
		).toBeFocused();
		expect(sends).toHaveLength(2);
		expect(sends[1]).toBe(sends[0]);
		await expect(book).toContainText("Checked the waist");
		await click(other, "Resume work");
		await expect(
			other.getByText("Resumed", { exact: true }).last(),
		).toBeVisible();
	} else {
		await click(page, "I cut this piece");
		await expect(
			book.getByRole("heading", { name: "Cut 1 recorded" }),
		).toBeFocused();
	}
	await click(page, "Close");
	await pieceButton(page, 2).click();
	await expect(
		page.getByRole("button", { name: "Review hand-drafted cut" }),
	).toBeVisible();
	await expect(page.locator(".order-events")).not.toContainText(
		"Hand-drafted cut recorded",
	);
	await pieceButton(page, 1).click();
	await page.reload();
	await pieceButton(page, 1).click();
	await expect(page.locator(".money-balance")).toContainText("₹800");
	await click(page, "Prepare measurements");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Finished side length").fill("950");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await click(page, "Save preparation");
	await expect(book).toContainText("Measurements complete");
	await click(page, "Close");
	for (const width of [320, 390, 768, 1440]) {
		await page.setViewportSize({ width, height: width === 320 ? 310 : 720 });
		await click(page, "Cut history and re-cut");
		await expect
			.poll(() => book.evaluate((el) => el.scrollWidth <= el.clientWidth))
			.toBe(true);
		const touch = await book
			.getByRole("button", { name: "Close", exact: true })
			.boundingBox();
		expect(touch!.height).toBeGreaterThanOrEqual(48);
		expect(touch!.width).toBeGreaterThanOrEqual(48);
		await click(page, "Close");
	}
	await click(page, "Cut history and re-cut");
	await page.evaluate(() => history.back());
	await expect(book).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Cut history and re-cut" }),
	).toBeFocused();
	await expect(pieceButton(page, 1)).toHaveAttribute("aria-pressed", "true");
	await click(page, "Cut history and re-cut");
	await click(page, "View current cut 1");
	await expect(book.getByText(/^Cut 1 ·/)).toBeFocused();
	await expect(book.getByText(/^Cut 1 ·/)).toContainText("Current · Original");
	await click(page, "Review a re-cut");
	await fillActualCut(page, "Cotton", true);
	await click(page, "Record actual re-cut");
	await book.getByRole("button", { name: "I cut this piece" }).dblclick();
	await expect(
		book.getByRole("heading", { name: "Cut 2 recorded" }),
	).toBeFocused();
	await expect(book).toContainText("Re-cut of cut 1");
	await expect(book).toContainText("Extra cloth ½″ in");
	await click(page, "View cut 1");
	await expect(book.getByText(/^Cut 1 ·/)).toBeFocused();
	await expect(book).toContainText("Checked the waist");
	await expect(book.getByText(/^Cut 3 ·/)).toHaveCount(0);
	await click(page, "Close");
	await revisePantLength(page, "960");
	await click(page, "Cut history and re-cut");
	await fillActualCut(page, "Cotton", true);
	await click(page, "Record actual re-cut");
	await other.goto(page.url());
	await pieceButton(other, 1).click();
	await other
		.getByRole("article", { name: "Cotton", exact: true })
		.getByRole("button", { name: "Record return" })
		.click();
	await other.getByLabel("Condition at return").fill("Returned intact");
	await click(other, "Review return");
	await click(other, "Confirm return");
	await expect(
		other.getByRole("article", { name: "Cotton", exact: true }),
	).toContainText("Returned");
	await click(page, "I cut this piece");
	await expect(book.getByRole("alert")).toContainText("needs reconciliation");
	page.once("dialog", (dialog) => dialog.accept());
	await click(page, "I checked and no cut took place");
	await expect(
		book.getByRole("region", { name: "Cut entry reconciliation" }),
	).toContainText("Reconciled · No cut took place");
	await click(page, "Cut history");
	await expect(
		book.locator("summary").filter({ hasText: /^Cut [123] ·/ }),
	).toHaveCount(2);
	await other.close();
	await click(page, "Close");
	await click(page, "Body measurements");
	await book
		.getByRole("button", { name: /Straight pant.*revision 1/ })
		.first()
		.click();
	await book
		.locator(".body-history-entry")
		.filter({ hasText: "hip/seat" })
		.getByRole("button", { name: "Correct reading" })
		.click();
	await book.getByLabel("Reading 1").fill("965");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("965");
	await click(page, "Save correction");
	await expect(book.getByText("Corrected in this revision")).toBeVisible();
	await expect(
		book.locator(".body-history-entry").filter({ hasText: "hip/seat" }),
	).toContainText("965 mm");
	await click(page, "Close");
	await click(page, "Cut history and re-cut");
	await click(page, "Cut history");
	const original = book.locator("details").filter({
		has: page.getByText(/^Cut 1 ·/),
	});
	await original.locator("summary").first().click();
	await original.getByText("Readings and design used", { exact: true }).click();
	await expect(
		original.locator(".prep-row").filter({ hasText: "hip/seat" }),
	).toContainText("960 mm");
});

test("T015 cuts from a checked sample and preserves its exact target after return", async ({
	page,
}) => {
	test.setTimeout(60000);
	await page.setViewportSize({ width: 390, height: 720 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("750");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await receiveCutCloth(page, "Linen", true, "2026-12-25");
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact)" });
	await page.getByLabel("Article tag").fill("Fitted pant");
	await page.getByLabel("Received date").fill("2026-12-25");
	await page.getByLabel("Condition at receipt").fill("Intact");
	await click(page, "Save receipt");
	await click(page, "Sample measurements");
	const book = page.getByRole("dialog");
	await click(page, "Assess sample");
	await book.getByLabel("Does it fit now?").selectOption("Yes");
	await book.getByLabel("Style", { exact: true }).fill("Straight");
	await book.getByLabel("Closure and position").fill("Waistband");
	await book
		.getByLabel("What to copy or change")
		.fill("Copy waist and allow half an inch at the hip");
	await book.getByRole("checkbox", { name: /I checked the condition/ }).check();
	await click(page, "Save assessment");
	await click(page, "Record readings");
	for (const [index, source] of [
		["sample_waist_finished/both/front", "Waist tie", "32"],
		["sample_hip_finished/both/front", "Full hip", "36"],
	].entries()) {
		const [path, mark, raw] = source as [string, string, string];
		await book.getByLabel("Sample reading").selectOption(path);
		await book.getByLabel(/Marked level/).fill(mark);
		await book.getByLabel("Reading 1").fill(raw);
		await click(page, "Independent repeat");
		await book.getByLabel("Reading 2").fill(raw);
		await click(page, index ? "Save readings" : "Keep and choose another");
	}
	const reading = (mark: string) =>
		book.locator(".body-review").filter({ hasText: mark });
	await reading("Waist tie")
		.getByRole("button", { name: "Propose target" })
		.click();
	await book.getByLabel("Copy this dimension").selectOption("As measured");
	await click(page, "Save proposed target");
	await reading("Full hip")
		.getByRole("button", { name: "Propose target" })
		.click();
	await book.getByLabel("Copy this dimension").selectOption("Increase");
	await book.getByLabel("Agreed increase").fill("½");
	await click(page, "Save proposed target");
	await click(page, "Close");

	await click(page, "Prepare measurements");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("combobox", { name: "Closure", exact: true })
		.selectOption("Waistband");
	await book.getByLabel("Tie mark", { exact: true }).fill("Waist tie");
	await book.getByLabel("Display unit").selectOption("mm");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Finished side length").fill("940");
	await book.getByLabel("Finished leg opening round").fill("400");
	for (const pattern of [
		/Finished sample for actual tie waist/,
		/Finished sample for hip\/seat/,
	]) {
		const select = book.getByRole("combobox", { name: pattern });
		await select.selectOption({ index: 1 });
	}
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await expect(book).toContainText("Finished sample estimate only");
	await click(page, "Save preparation");
	await expect(book).toContainText("Saved result · Enough to estimate");
	await click(page, "Close");

	await click(page, "Review hand-drafted cut");
	await expect(book.getByRole("combobox", { name: "Cut basis" })).toHaveValue(
		"SAMPLE",
	);
	await fillActualCut(page, "Linen");
	await click(page, "Record actual cut");
	await click(page, "I cut this piece");
	await expect(
		book.getByRole("heading", { name: "Cut 1 recorded" }),
	).toBeFocused();
	await click(page, "Close");
	for (const tag of ["Linen", "Fitted pant"]) {
		await page
			.getByRole("article", { name: tag, exact: true })
			.getByRole("button", { name: "Record return" })
			.click();
		await page.getByLabel("Return date").fill("2026-12-25");
		await page.getByLabel("Condition at return").fill("Clean");
		await click(page, "Review return");
		await expect(
			page
				.getByRole("alert")
				.filter({ hasText: /Return date cannot be before the recorded cut/ }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Confirm return" }),
		).toHaveCount(0);
		page.once("dialog", (d) => d.accept());
		await click(page, "Cancel");
	}
	await page
		.getByRole("article", { name: "Fitted pant", exact: true })
		.getByRole("button", { name: "Record return" })
		.click();
	await page.getByLabel("Condition at return").fill("Clean");
	await click(page, "Review return");
	await click(page, "Confirm return");
	await click(page, "Cut history and re-cut");
	await expect(
		book.getByRole("region", { name: "Unmet cut conditions" }),
	).toContainText("left custody");
	await click(page, "Cut history");
	await book.getByText(/^Cut 1 ·/).click();
	const frozen = book.locator("[data-cut-entry]");
	await frozen.getByText("Readings and design used", { exact: true }).click();
	await expect(frozen).toContainText("36½″");
});

test("T015 draft review, constrained viewport, unavailable and denied opening", async ({
	page,
	context,
	browserName,
}) => {
	await page.setViewportSize({ width: 390, height: 480 });
	await studio(page);
	await link(page, "Clients");
	await click(page, "New client");
	const name = "Meenakshi Ammal Subramanian Venkataraman Ramaswamy";
	await page.getByLabel("Name (required)").fill(name);
	await page.getByLabel("Phone (required)").fill("555 4321");
	await click(page, "Save contact");
	await link(page, "New order");
	await dates(page, "Straight pant");
	await click(page, "Save draft");
	await click(page, "Review hand-drafted cut");
	const dialog = page.getByRole("dialog");
	await expect(
		dialog.getByRole("region", { name: "Unmet cut conditions" }),
	).toContainText("Book this garment");
	await expect(dialog).toContainText(name);
	await expect(
		dialog.getByRole("button", { name: "Record actual cut" }),
	).toBeDisabled();
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	await page.addStyleTag({ content: "html { font-size: 200%; }" });
	await page.setViewportSize({ width: 320, height: 350 });
	await expect
		.poll(() => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
		.toBe(true);
	const close = dialog.getByRole("button", { name: "Close", exact: true });
	await expect(close).toBeVisible();
	if (browserName === "chromium") {
		const notes = dialog.getByLabel("Marking checks");
		await notes.focus();
		await page.evaluate(() => {
			Object.defineProperty(visualViewport!, "height", {
				configurable: true,
				value: 245,
			});
			visualViewport!.dispatchEvent(new Event("resize"));
		});
		await expect
			.poll(async () => {
				const rect = await notes.boundingBox();
				return rect!.y >= 0 && rect!.y + rect!.height <= 245;
			})
			.toBe(true);
		await page.evaluate(() => {
			Reflect.deleteProperty(visualViewport!, "height");
			visualViewport!.dispatchEvent(new Event("resize"));
		});
	}
	await page.keyboard.press("Escape");
	const launch = page.getByRole("button", { name: "Review hand-drafted cut" });
	await expect(launch).toBeFocused();
	if (browserName === "chromium") {
		await page.route("**/_serverFn/**", (route) => route.abort());
		await launch.click();
		await expect(dialog).toContainText("Cut review is unavailable");
		await page.unrouteAll();
		await click(page, "Try again");
		await expect(dialog).toContainText("Book this garment");
		await click(page, "Close");
	}
	await context.clearCookies();
	await launch.click();
	await expect(dialog.getByRole("alert")).toContainText("Access denied");
	await expect(
		dialog.getByRole("button", { name: "Record actual cut" }),
	).toHaveCount(0);
});

test("T011–T015 review: studio cloth, selective correction and cut status on Orders", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await optional(page);
	await page
		.getByLabel("Cloth source")
		.fill("Tailor supplies fabric from studio stock");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("800");
	await click(page, "Add charge");
	await click(page, "Fabric");
	await page.locator("#line-1-supplier").selectOption("Tailor");
	await page.locator("#line-1-rate").fill("300");
	await click(page, "Review price");
	await click(page, "Confirm price");

	const actions = page.locator(".piece-work-actions");
	const payments = page.getByRole("region", { name: "Order payments" });
	expect((await actions.boundingBox())!.y).toBeLessThan(
		(await payments.boundingBox())!.y,
	);
	const dashboard = page.getByRole("link", { name: "Dashboard", exact: true });
	expect(
		await dashboard.evaluate((el) => {
			const range = document.createRange();
			range.selectNodeContents(el.lastChild!);
			return range.getClientRects().length;
		}),
	).toBe(1);

	await receiveCutCloth(page, "Narrow", false);
	await click(page, "Review hand-drafted cut");
	const book = page.getByRole("dialog");
	const issues = book.getByRole("region", { name: "Unmet cut conditions" });
	await expect(issues).toContainText("Narrow · Too narrow · Needs 90 cm");
	await expect(
		book.getByRole("button", { name: "Record actual cut" }),
	).toBeDisabled();
	await click(page, "Go to Customer property");
	await click(page, "Add studio cloth");
	await page.getByLabel("Cloth tag").fill("Studio cotton");
	await page.getByLabel("Cloth condition").fill("Pre-washed");
	await click(page, "Save studio cloth");
	const stock = page.getByRole("article", { name: "Studio cotton" });
	await expect(stock).toContainText("Owner · Tailor");
	await expect(
		stock.getByRole("button", { name: "Record return" }),
	).toHaveCount(0);
	await stock.getByRole("button", { name: "Check material" }).click();
	await page
		.getByText("Usable dimensions and cloth checks", { exact: true })
		.click();
	await page.getByLabel("Unit for length and width").selectOption("in");
	await page.getByLabel("Usable length").fill("75");
	await page.getByLabel("Usable width").fill("44½");
	await page.getByLabel("Direction or nap").fill("One way");
	await page.getByLabel("Border").fill("None");
	await page.getByLabel("Shrinkage or pre-wash decision").fill("Washed");
	await page.getByLabel("Tailor’s assessment").selectOption("Suitable");
	await click(page, "Save assessment");
	await expect(stock).toContainText("Suitable");

	await preparePant(page);
	await expect(page.locator(".piece-work")).toContainText(
		"Measurements complete",
	);
	await click(page, "Body measurements");
	await book.getByRole("button", { name: /revision 1/ }).click();
	await book
		.locator(".body-history-entry")
		.filter({ hasText: /hip\/seat/i })
		.getByRole("button", { name: "Correct reading" })
		.click();
	await book.getByLabel("Reading 1").fill("965");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("965");
	await click(page, "Save correction");
	await expect(book.getByRole("heading", { name: /revision 2/ })).toBeVisible();
	await click(page, "Close");
	await expect(page.locator(".piece-work")).toContainText(
		"Review measurements",
	);
	await click(page, "Prepare measurements");
	const overview = book.getByRole("region", { name: "Current completeness" });
	await expect(overview).toContainText("12 selected");
	await expect(overview).toContainText("1 ready to select");
	await click(page, "Use reading · hip/seat");
	await expect(overview).toContainText("13 selected");
	await click(page, "Save preparation");
	await expect(book).toContainText("Saved result · Measurements complete");
	await click(page, "Close");

	await click(page, "Orders");
	const row = page.getByRole("link", { name: /Straight pant for Priya/ });
	await expect(row).toContainText("Measurements complete");
	await row.click();
	await click(page, "Review hand-drafted cut");
	await fillActualCut(page, "Studio cotton");
	await click(page, "Record actual cut");
	await expect(book).toContainText("44½");
	await click(page, "I cut this piece");
	await expect(
		book.getByRole("heading", { name: "Cut 1 recorded" }),
	).toBeFocused();
	await click(page, "Close");
	await click(page, "Orders");
	await expect(row.getByText("Cut", { exact: true })).toBeVisible();
	await expect(row).not.toContainText(
		/Missing: measurements|Measurements to prepare|Review measurements/,
	);
});

test("T014 review: a large change offers a specific new-sitting recheck", async ({
	page,
}) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Straight pant");
	await click(page, "Review booking");
	await click(page, "Book order");
	const book = page.getByRole("dialog");
	for (const [day, amount] of [
		["2026-12-20", "960"],
		["2026-12-21", "1000"],
	]) {
		await click(page, "Body measurements");
		await click(page, "New sitting");
		await book.getByLabel("Sitting date").fill(day!);
		await book.getByLabel("Intended garment").selectOption("Straight pant");
		await book.getByLabel("Body reading").selectOption("hip_full/both/front");
		await book
			.getByRole("combobox", { name: "Unit", exact: true })
			.selectOption("mm");
		await book.getByLabel("Reading 1").fill(amount!);
		await click(page, "Independent repeat");
		await book.getByLabel("Reading 2").fill(amount!);
		await click(page, "Save sitting");
		await expect(book).toContainText("Saved · Priya");
		await click(page, "Close");
	}
	await click(page, "Prepare measurements");
	await book.getByLabel("Display unit").selectOption("mm");
	const hip = book.locator(".prep-row").filter({
		has: page.getByRole("heading", { name: "Hip/seat", exact: true }),
	});
	await expect(hip).toContainText("Previous · 960 mm");
	await expect(hip).toContainText(/Current · 1.?000 mm/);
	await expect(hip.getByRole("button", { name: /Use reading/ })).toHaveCount(0);
	await click(page, "Recheck in a new sitting · hip/seat");
	await book
		.getByRole("combobox", { name: "Unit", exact: true })
		.selectOption("mm");
	await book.getByLabel("Reading 1").fill("1000");
	await click(page, "Independent repeat");
	await book.getByLabel("Reading 2").fill("1000");
	await click(page, "Save sitting");
	await expect(
		hip.getByRole("button", { name: "Use reading · hip/seat" }),
	).toBeEnabled();
});

async function finishPiece(page: Page, repeatTrial = false) {
	await click(page, "Start stitching");
	await click(page, "Save stitching");
	if (repeatTrial) {
		for (let n = 0; n < 2; n++) {
			await click(page, "Record trial");
			await click(page, "Save trial");
		}
		await click(page, "Return to stitching");
		await click(page, "Save stitching");
	}
	await click(page, "Check finishing");
	for (const label of [
		"Seams",
		"Lining",
		"Closures",
		"Hems",
		"Final measurements",
		"Pressing",
	])
		await page
			.getByRole("combobox", { name: label, exact: true })
			.selectOption(label === "Lining" ? "Not applicable" : "Checked");
	await click(page, "Mark ready");
	await expect(page.locator(".job-identity")).toContainText("Ready");
}

async function cutFestivalBlouse(page: Page) {
	const dialog = page.getByRole("dialog");
	await receiveCutCloth(page, "Festival cotton");
	await click(page, "Sample measurements");
	await click(page, "Assess sample");
	await dialog.getByLabel("Does it fit now?").selectOption("Yes");
	await dialog.getByLabel("Style", { exact: true }).fill("Darted blouse");
	await dialog.getByLabel("Closure and position").fill("Front opening");
	await dialog
		.getByLabel("What to copy or change")
		.fill("Copy checked dimensions");
	await dialog
		.getByRole("checkbox", { name: /I checked the condition/ })
		.check();
	await click(page, "Save assessment");
	await click(page, "Record readings");
	const measures = [
		["sample_bust_finished/both/front", "Bust mark", "36"],
		["sample_hem_finished/both/front", "Hem mark", "33"],
		["sample_shoulder_span/both/back", "Shoulder joins", "15"],
		["sample_armhole_loop/left/front", "Left armhole seam", "17"],
		["sample_armhole_loop/right/front", "Right armhole seam", "17"],
	] as const;
	for (const [n, [key, mark, reading]] of measures.entries()) {
		await dialog.getByLabel("Sample reading").selectOption(key);
		await dialog.getByLabel(/Marked level/).fill(mark);
		await dialog.getByLabel("Reading 1").fill(reading);
		await click(page, "Independent repeat");
		await dialog.getByLabel("Reading 2").fill(reading);
		await click(
			page,
			n === measures.length - 1 ? "Save readings" : "Keep and choose another",
		);
	}
	for (const [, mark] of measures) {
		await dialog
			.locator(".body-review")
			.filter({ hasText: mark })
			.getByRole("button", { name: "Propose target" })
			.click();
		await dialog.getByLabel("Copy this dimension").selectOption("As measured");
		await click(page, "Save proposed target");
	}
	await click(page, "Close");
	await click(page, "Prepare measurements");
	await dialog.getByText("Construction and changes", { exact: true }).click();
	await dialog
		.getByRole("combobox", { name: "Closure", exact: true })
		.selectOption("Full opening");
	await dialog
		.getByRole("combobox", { name: "Opening position", exact: true })
		.selectOption("front");
	await dialog
		.getByRole("combobox", { name: "Sleeve", exact: true })
		.selectOption("Sleeveless");
	await dialog.getByLabel("Hem mark", { exact: true }).fill("Hem mark");
	await dialog.getByLabel("Display unit").selectOption("mm");
	await dialog.getByText(/^Design dimensions ·/).click();
	for (const [label, value] of [
		["Front neck depth", "105"],
		["Back neck depth", "65"],
		["Finished neck width", "155"],
		["Front blouse length", "390"],
		["Back blouse length", "370"],
	])
		await dialog.getByLabel(label!, { exact: true }).fill(value!);
	const picked = dialog.getByRole("combobox", { name: /^Finished sample for/ });
	await expect(picked).toHaveCount(2);
	for (const select of await picked.all())
		await select.selectOption({ index: 1 });
	const dimensions = dialog.locator("details").filter({
		has: page.getByText("Finished sample dimensions", { exact: true }),
	});
	await dimensions.locator("summary").click();
	await expect(dimensions.getByRole("combobox")).toHaveCount(3);
	for (const select of await dimensions.getByRole("combobox").all())
		await select.selectOption({ index: 1 });
	await dialog
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await expect(dialog).toContainText("Finished sample estimate only");
	await click(page, "Save preparation");
	await expect(dialog).toContainText("Saved result · Enough to estimate");
	await click(page, "Close");
	await click(page, "Review hand-drafted cut");
	await expect(dialog.getByRole("combobox", { name: "Cut basis" })).toHaveValue(
		"SAMPLE",
	);
	await fillActualCut(page, "Festival cotton");
	await dialog
		.getByLabel("Marking checks")
		.fill("Checked neckline, matching seams and grain");
	await dialog
		.getByRole("checkbox", { name: /I verified my own markings/ })
		.check();
	await dialog.getByRole("checkbox", { name: /All required supplies/ }).check();
	await click(page, "Record actual cut");
	await click(page, "I cut this piece");
	await expect(
		dialog.getByRole("heading", { name: "Cut 1 recorded" }),
	).toBeFocused();
	await click(page, "Close");
}

async function bookFestivalOrder(page: Page, bookedOn?: string, startingDesign?: string) {
	async function chooseJob(job: string, days: number) {
		await dates(page, job);
		if (!bookedOn) return;
		const promise = new Date(bookedOn + "T00:00:00Z");
		promise.setUTCDate(promise.getUTCDate() + days);
		await page.getByLabel("Delivery date").fill(promise.toISOString().slice(0, 10));
	}
	await link(page, "New order");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await chooseJob("Saree blouse", 7);
	if (startingDesign) {
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill(startingDesign);
	}
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Meena (contact)" });
	await chooseJob("Saree blouse", 8);
	await click(page, "Add item");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: "Priya" });
	await chooseJob("Kurti", 9);
	await click(page, "Group into a set");
	await page.getByLabel("Garment set").selectOption("1");
	await click(page, "Add to Set 1");
	await chooseJob("Straight pant", 10);
	if (bookedOn) await page.getByLabel("Booking date").fill(bookedOn);
	await click(page, "Review booking");
	await click(page, "Book order");
	for (const n of [1, 2]) {
		await pieceButton(page, n).click();
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("600");
		await click(page, "Review price");
		await click(page, "Confirm price");
	}
	await pieceButton(page, 3).click();
	await click(page, "Quote Set 1");
	await page.locator("#line-0-rate").fill("1000");
	await page.locator("#share-0").fill("650");
	await page.locator("#share-1").fill("350");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await pieceButton(page, 1).click();
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page
		.getByLabel("Article owner")
		.selectOption({ label: "Meena (contact) (wearer)" });
	await page.getByLabel("Article tag").fill("Festival sample");
	await page.getByLabel("Condition at receipt").fill("Clean");
	await click(page, "Save receipt");
}

test("T016 partial handover, independent settlements, property and linked repair", async ({
	page,
}) => {
	test.setTimeout(75000);
	await page.setViewportSize({ width: 390, height: 650 });
	await family(page);
	await bookFestivalOrder(page);
	await reviewMoney(page, "Record payment", "500", "Festival deposit");
	await click(page, "I received ₹500");
	await expect(
		page.getByRole("button", { name: "Start stitching" }),
	).toHaveCount(0);
	await cutFestivalBlouse(page);
	await finishPiece(page, true);
	await click(page, "Review handover");
	await expect(
		page.getByRole("heading", { name: "Review handover" }),
	).toBeFocused();
	await expect(page.getByText("Item 1 · Festival sample")).toBeVisible();
	await layout(page);
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await expect(page.locator(".family-heading")).toContainText(
		"Partly delivered",
	);
	await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
	await page.reload();
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	await expect(
		page.getByRole("button", { name: "Cancel piece", exact: true }),
	).toHaveCount(0);
	await pieceButton(page, 2).click();
	await click(page, "Cancel piece");
	await page.getByLabel("Cancellation reason").fill("Private festival change");
	await page
		.getByRole("combobox", { name: "Deposit disposition" })
		.selectOption("Keep on this order");
	await click(page, "Confirm cancellation");
	await expect(page.locator(".job-identity")).toContainText("Cancelled");
	await reviewMoney(page, "Record payment", "1100", "Second collection");
	await click(page, "I received ₹1,100");
	await reviewMoney(page, "Give credit", "100", "Courtesy credit");
	await click(page, "Give credit of ₹100");
	await reviewMoney(page, "Record refund", "100", "Returned separately");
	await click(page, "I returned ₹100");
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	await click(page, "Preview customer copy");
	await expect(page.locator(".slip-text")).toContainText(
		"Received after refunds ₹1,500",
	);
	await expect(page.locator(".slip-text")).toContainText("Cancelled");
	await expect(page.locator(".slip-text")).not.toContainText(
		"Private festival change",
	);
	await click(page, "Back to order");
	await pieceButton(page, 1).click();
	await page
		.getByRole("article", { name: "Festival sample" })
		.getByRole("button", { name: "Record return" })
		.click();
	await page.getByLabel("Condition at return").fill("Returned clean");
	await click(page, "Review return");
	await click(page, "Confirm return");
	await expect(
		page.getByRole("article", { name: "Festival sample" }),
	).toContainText("Returned");
	await click(page, "Start linked repair");
	await click(page, "Create repair draft");
	await page.setViewportSize({ width: 320, height: 640 });
	const source = page.getByRole("link", { name: /Original delivery · Item 1/ });
	await expect(source).toBeVisible();
	await expect(
		source.evaluate((element) => element.getBoundingClientRect().height),
	).resolves.toBeGreaterThanOrEqual(48);
	await expect(page.locator(".job-identity")).toContainText("Draft");
	await click(page, "Edit draft");
	await page.getByLabel("Delivery date").fill("2027-01-03");
	await click(page, "Review booking");
	await click(page, "Book order");
	await finishPiece(page);
	await click(page, "Review handover");
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	await source.click();
	await expect(page.locator(".family-heading")).toContainText(
		"Partly delivered",
	);
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
});

test("T016 handover reconciles after interruption and respects holds", async ({
	page,
}) => {
	test.setTimeout(60000);
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await finishPiece(page);
	await click(page, "Return to stitching");
	await page
		.getByLabel("Reason for returning this piece")
		.fill("Check the hem again");
	await click(page, "Return to stitching");
	await expect(page.locator(".job-identity")).toContainText("Stitching");
	await click(page, "Check finishing");
	for (const label of [
		"Seams",
		"Lining",
		"Closures",
		"Hems",
		"Final measurements",
		"Pressing",
	])
		await page
			.getByRole("combobox", { name: label, exact: true })
			.selectOption("Checked");
	await click(page, "Mark ready");
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Waiting for collection");
	await click(page, "Confirm hold");
	await expect(
		page.getByRole("button", { name: "Review handover" }),
	).toHaveCount(0);
	await click(page, "Resume work");
	await click(page, "Review handover");
	const sends: string[] = [];
	let release!: () => void;
	const paused = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		const payload = route.request().postData();
		if (!payload?.includes('"deliver"')) return route.continue();
		sends.push(payload);
		if (sends.length !== 1) return route.continue();
		await paused;
		await route.abort();
	});
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	try {
		await expect(page.locator(".client-feedback")).toContainText("Saving");
		await expect(page.locator(".client-task")).toHaveAttribute("inert", "");
	} finally {
		release();
	}
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	// Let the browser send the retry with its native request headers. Drop only
	// the reply that reaches the order client, after checking the server's receipt.
	await page.evaluate(() => {
		const fetchFromBrowser = window.fetch.bind(window);
		window.fetch = async (input, init) => {
			const body =
				typeof init?.body === "string"
					? init.body
					: input instanceof Request && input.method === "POST"
						? await input.clone().text()
						: "";
			const response = await fetchFromBrowser(input, init);
			if (!body.includes('"deliver"')) return response;
			const saved =
				response.ok && (await response.clone().text()).includes('"saved"');
			document.documentElement.dataset.handoverCommit = String(saved);
			throw new TypeError("Simulated loss of the handover response");
		};
	});
	await click(page, "Check and retry");
	await expect.poll(() => sends.length).toBe(2);
	await expect(page.locator("html")).toHaveAttribute(
		"data-handover-commit",
		"true",
	);
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await page.reload();
	await click(page, "Check previous save");
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	expect(sends[0]).toBe(sends[1]);
	await expect(page.getByText("Handed over", { exact: true })).toHaveCount(1);
});

test("T016 review requires deliberate handover and reloads a stale selection before set cancellation", async ({
	page,
	context,
}) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 320, height: 640 });
	await family(page);
	await click(page, "Edit wearer");
	await page
		.getByLabel("Name (required)")
		.fill("Priya Narayanan ".repeat(5).trim());
	await click(page, "Save wearer");
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Group into a set");
	await page.getByLabel("Garment set").selectOption("1");
	await click(page, "Add to Set 1");
	await dates(page, "Alteration");
	await click(page, "Review booking");
	await click(page, "Book order");
	await pieceButton(page, 1).click();
	await click(page, "Quote Set 1");
	await page.locator("#line-0-rate").fill("1000");
	await page.locator("#share-0").fill("650");
	await page.locator("#share-1").fill("350");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await finishPiece(page);
	await pieceButton(page, 2).click();
	await finishPiece(page);
	const orderUrl = page.url();
	const other = await context.newPage();
	try {
		await other.goto(orderUrl);
		await pieceButton(other, 2).click();
		await page.evaluate(() => scrollTo(0, 0));
		const handover = page.getByRole("button", {
			name: "Review handover",
			exact: true,
		});
		await expect(handover).toBeInViewport();
		await handover.press("Enter");
		const confirmDelivery = page.getByRole("button", {
			name: "Confirm handover",
		});
		await expect(confirmDelivery).toBeDisabled();
		const one = page.getByRole("checkbox", { name: /^Item 1 ·/ });
		const two = page.getByRole("checkbox", { name: /^Item 2 ·/ });
		await expect(one).not.toBeChecked();
		await expect(two).not.toBeChecked();
		await one.focus();
		await page.keyboard.press("Space");
		// Option-Tab includes native checkboxes under WebKit's macOS tab settings.
		await page.keyboard.press("Alt+Tab");
		await expect(two).toBeFocused();
		await page.keyboard.press("Space");
		await expect(
			page.getByRole("status").filter({ hasText: "2 selected" }),
		).toBeVisible();

		await click(other, "Put on hold");
		await other.getByLabel("Reason for hold").fill("Collect next week");
		await click(other, "Confirm hold");
		await expect(
			other.getByRole("button", { name: "Resume work" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Review saved order" }),
		).toBeVisible();
		await expect(confirmDelivery).toBeDisabled();
		await click(page, "Review saved order");
		await expect(
			page.getByRole("heading", { name: "Review handover" }),
		).toBeFocused();
		await expect(two).toHaveCount(0);
		await expect(one).not.toBeChecked();
		await expect(confirmDelivery).toBeDisabled();
		await one.check();
		await click(page, "Confirm handover");
		await expect(page.locator(".family-heading")).toContainText(
			"Partly delivered",
		);
		await page.reload();
		await expect(pieceButton(page, 1)).toContainText("Delivered");
		await expect(pieceButton(page, 2)).toContainText("On hold");

		await pieceButton(page, 2).click();
		await click(page, "Cancel piece");
		await page.keyboard.press("Escape");
		await expect(
			page.getByRole("button", { name: "Cancel piece" }),
		).toBeFocused();
		await click(page, "Cancel piece");
		const reason = page.getByRole("textbox", { name: "Cancellation reason" });
		const fee = page.getByRole("textbox", { name: "Agreed retained fee (₹)" });
		await fee.fill("3.333");
		await click(page, "Confirm cancellation");
		await expect(reason).toBeFocused();
		await expect(reason).toHaveAttribute("aria-invalid", "true");
		await expect(fee).toHaveAttribute("aria-invalid", "true");
		await reason.fill(
			"A long cancellation reason stays editable and readable. ".repeat(8),
		);
		await click(page, "Confirm cancellation");
		await expect(fee).toBeFocused();
		await fee.fill("0");
		await expect(page.locator(".progress-balance")).toContainText("₹650 due");
		await page.addStyleTag({ content: "html { font-size: 200%; }" });
		await page.emulateMedia({
			forcedColors: "active",
			reducedMotion: "reduce",
		});
		await layout(page);
		await page.setViewportSize({ width: 320, height: 330 });
		await click(page, "Confirm cancellation");
		await expect(page.locator(".family-heading")).toContainText("Delivered");
		await expect(page.locator(".money-balance")).toHaveText("₹650 due");
		await expect(pieceButton(page, 2)).toContainText("Cancelled");
		await expect(
			page.getByRole("button", { name: "Record payment", exact: true }),
		).toBeVisible();
	} finally {
		await other.close();
	}
});

test("T016 rejects a booking date after actual work and still saves a new promise", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 650 });
	await family(page);
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Start stitching");
	await click(page, "Save stitching");
	await click(page, "Edit details");
	const booking = page.getByLabel("Booking date");
	const delivery = page.getByLabel("Delivery date");
	await booking.fill("2099-01-01");
	await delivery.fill("2099-01-02");
	await click(page, "Save changes");
	await expect(booking).toHaveAttribute("aria-invalid", "true");
	await expect(page.locator("#error-booking")).toContainText(
		"Work was already recorded on that date.",
	);
	await page.getByRole("alert").getByRole("link", { name: /Work was already recorded/ }).click();
	await expect(booking).toBeFocused();
	await booking.fill("2026-12-25");
	await delivery.fill("2027-01-04");
	await click(page, "Save changes");
	await expect(page.locator(".job-identity")).toContainText("Stitching");
	await expect(page.getByRole("definition").filter({ hasText: /^4 Jan 2027$/ })).toBeVisible();
	await page.reload();
	await expect(page.locator(".job-identity")).toContainText("Stitching");
	await expect(page.getByRole("button", { name: "Check finishing" })).toBeEnabled();
});

for (const hasEstimate of [false, true]) {
	test(`T016 remaining set can share one price after cancellation ${hasEstimate ? "with" : "without"} a saved estimate`, async ({
		page,
	}) => {
		test.setTimeout(60000);
		await page.setViewportSize({ width: 390, height: 650 });
		await family(page);
		await link(page, "New order");
		await dates(page, "Saree fall");
		await page.getByLabel("Delivery date").fill("2027-01-02");
		await click(page, "Group into a set");
		await page.getByLabel("Garment set").selectOption("1");
		await click(page, "Add to Set 1");
		await dates(page, "Alteration");
		await click(page, "Add to Set 1");
		await dates(page, "Dupatta finishing");
		await page.getByLabel("Delivery date").fill("2027-01-01");
		await click(page, "Review booking");
		await click(page, "Book order");
		await pieceButton(page, 1).click();
		if (hasEstimate) {
			await click(page, "Quote Set 1");
			await page.locator("#line-0-rate").fill("900");
			await click(page, "Save estimate");
			await expect(page.getByRole("button", { name: "Edit estimate" })).toBeVisible();
		}
		await pieceButton(page, 3).click();
		await click(page, "Cancel piece");
		if (hasEstimate)
			await expect(page.getByText(/Cancelling will close the saved estimate/)).toBeVisible();
		await page.getByLabel("Cancellation reason").fill("Excluded from the new set quote");
		await click(page, "Confirm cancellation");
		await expect(pieceButton(page, 3)).toContainText("Cancelled");
		await pieceButton(page, 1).click();
		await click(page, "Quote Set 1");
		await page.locator("#line-0-rate").fill("650");
		await page.locator("#share-0").fill("350");
		await page.locator("#share-1").fill("300");
		await expect(page.locator("#share-2")).toHaveCount(0);
		await click(page, "Review price");
		await click(page, "Confirm price");
		await expect(page.locator(".money-balance")).toHaveText("₹650 due");
		await page.reload();
		await expect(pieceButton(page, 1)).toContainText("₹350");
		await expect(pieceButton(page, 2)).toContainText("₹300");
		await expect(pieceButton(page, 3)).toContainText("Cancelled");
		await page.goto("/orders");
		await page.getByRole("textbox", { name: "Search orders by name, phone or work" })
			.fill("Dupatta finishing");
		const row = page.getByRole("link", { name: /Dupatta finishing/ });
		await expect(row).toContainText("Order delivery");
		await expect(row).toContainText("Next · 2 Jan 2027");
		await expect(row).toContainText("Item 1");
		await row.click();
		await expect(page.locator(".job-identity")).toContainText("Cancelled");
	});
}

test("T017 preserves a blouse fitting and applies Meena's confirmed change only to the chosen repeat", async ({
	page,
	browser,
}) => {
	test.setTimeout(120000);
	await page.setViewportSize({ width: 390, height: 650 });
	await family(page);
	const priyaProfile = page.url();
	async function bookFittedBlouse(design: string) {
		await link(page, "New order");
		await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Meena (contact)" });
		await dates(page, "Saree blouse");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill(design);
		await click(page, "Review booking");
		await click(page, "Book order");
		await click(page, "Quote item");
		await page.locator("#line-0-rate").fill("600");
		await click(page, "Review price");
		await click(page, "Confirm price");
		await click(page, "Receive article");
		await page.getByLabel("Article type").selectOption("Sample garment");
		await page.getByLabel("Article owner").selectOption({ label: "Meena (contact) (wearer)" });
		await page.getByLabel("Article tag").fill("Festival sample");
		await page.getByLabel("Condition at receipt").fill("Clean");
		await click(page, "Save receipt");
		await cutFestivalBlouse(page);
	}
	await bookFittedBlouse("Original neckline");
	const source = page.url();
	const history = page.getByRole("region", { name: "Fittings and repeat work" });
	const repeat = history.getByRole("button", { name: "Like last time", exact: true });
	await repeat.press("Enter");
	await expect(page.getByRole("heading", { name: "Like last time", exact: true })).toBeFocused();
	await click(page, "Back");
	await expect(repeat).toBeFocused();
	await history.getByRole("button", { name: "Record fitting", exact: true }).press("Enter");
	await expect(page.getByRole("heading", { level: 1, name: "Record fitting" })).toBeFocused();
	await page.setViewportSize({ width: 320, height: 340 });
	await page.locator("html").evaluate((el) => { el.style.fontSize = "200%"; });
	await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	await page.locator("html").evaluate((el) => el.style.removeProperty("font-size"));
	await page.setViewportSize({ width: 390, height: 650 });
	await expect(page.getByRole("combobox", { name: "Cut being fitted", exact: true }).locator("option:checked")).toContainText("First cut");
	await page.getByRole("button", { name: "Save fitting", exact: true }).press("Enter");
	await expect(page.locator('[role="alert"]:focus')).toBeVisible();
	await page.getByLabel("Area", { exact: true }).fill("Blouse waist");
	await page.getByLabel("Measurement scope", { exact: true }).fill("Full round at Hem mark");
	await page.getByLabel("Issue", { exact: true }).fill("Meena wants more room");
	await page.getByRole("combobox", { name: "Direction", exact: true }).selectOption("Increase");
	await page.getByLabel("Adjustment amount", { exact: true }).fill("½");
	await page.getByRole("combobox", { name: "Cause", exact: true }).selectOption("Wearer preference");
	await page.getByLabel("Action", { exact: true }).fill("Allow more room at the marked level");
	await page.getByLabel("Outcome", { exact: true }).fill("Private fitting outcome approved by wearer");
	await page.getByRole("combobox", { name: "Confirm for repeat work", exact: true }).selectOption("blouse_hem_round/both/front");
	await page.evaluate(() => {
		const fetchFromBrowser = window.fetch.bind(window);
		let dropped = false;
		window.fetch = async (url, init) => {
			const body = typeof init?.body === "string" ? init.body :
				url instanceof Request && url.method === "POST" ? await url.clone().text() : "";
			const result = await fetchFromBrowser(url, init);
			if (!dropped && body.includes('"fitting"') &&
				result.ok && (await result.clone().text()).includes('"saved"')) {
				dropped = true;
				throw new TypeError("Simulated lost fitting acknowledgement");
			}
			return result;
		};
	});
	await click(page, "Save fitting");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await click(page, "Check and retry");
	await expect(history.getByRole("article")).toHaveCount(1);
	await expect(history).toContainText("Confirmed for repeat work");
	await expect(history).toContainText("Increase · ½″");
	const correct = history.getByRole("button", { name: "Correct record", exact: true });
	await correct.press("Enter");
	await expect(page.getByRole("heading", { name: "Correct fitting record" })).toBeFocused();
	await click(page, "Back");
	await expect(correct).toBeFocused();
	await click(page, "Add fitting photo");
	await page.getByRole("checkbox").click();
	await page.locator("input[type=file]").setInputFiles({
		name: "unsupported.txt",
		mimeType: "text/plain",
		buffer: Buffer.from("not a photo"),
	});
	await expect(page.getByText("Choose a JPEG, PNG or WebP up to 10 MiB.")).toBeVisible();
	await page.locator("input[type=file]").setInputFiles({
		name: "fitting.png",
		mimeType: "image/png",
		buffer: await sharp({ create: { width: 12, height: 10, channels: 3, background: "navy" } }).png().toBuffer(),
	});
	await click(page, "Save photo");
	await page.getByRole("button", { name: "Like last time", exact: true }).scrollIntoViewIfNeeded();
	await expect(history.getByRole("img", { name: /Fitting photo/ })).toBeVisible();
	await click(page, "Record fitting");
	for (const [label, value] of [
		["Area", "Hem"],
		["Measurement scope", "Full round at Hem mark"],
		["Issue", "Seam sewn too far in"],
		["Action", "Resew on the original line"],
	] as const) await page.getByLabel(label, { exact: true }).fill(value);
	await page.getByRole("combobox", { name: "Cause", exact: true }).selectOption("Sewing error");
	await expect(page.getByRole("combobox", { name: "Confirm for repeat work", exact: true })).toHaveCount(0);
	await click(page, "Save fitting");
	await expect(history.getByRole("article")).toHaveCount(2);
	await finishPiece(page);
	await click(page, "Review handover");
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await click(page, "Record handover feedback");
	await page.getByLabel("Feedback", { exact: true }).fill("Comfortable when seated");
	await click(page, "Save feedback");
	await expect(history).toContainText("Comfortable when seated");
	await click(page, "Preview customer copy");
	const privateFitting = /Private fitting outcome|Comfortable when seated|Sewing error/;
	await expect(page.locator(".slip-text")).not.toContainText(privateFitting);
	await page.evaluate(() => {
		Object.defineProperties(navigator, {
			share: { configurable: true, value: undefined },
			clipboard: {
				configurable: true,
				value: { writeText: async () => { throw new DOMException("", "NotAllowedError"); } },
			},
		});
	});
	await click(page, "Copy text");
	await expect(page.getByRole("status")).toContainText("Couldn’t use the clipboard");
	expect(await page.evaluate(() => getSelection()?.toString())).not.toMatch(privateFitting);
	await click(page, "Back to order");

	for (const [choice, expected, includes] of [
		["Keep", "927.1 mm", false],
		["Change", "908.05 mm", false],
		["Ignore", "", false],
		["Keep", "", true],
	] as const) {
		await click(page, "Like last time");
		await expect(page.getByText("Agreed design · Original neckline", { exact: true })).toBeVisible();
		await expect(page.getByText("Comfortable when seated", { exact: true })).toBeVisible();
		await page.getByRole("checkbox", { name: "Agreed design notes", exact: true }).check();
		await click(page, "Create repeat draft");
		await expect(history).toContainText("Repeat source");
		await click(page, "Edit draft");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill("Different neckline");
		await click(page, "Save draft");
		await expect(page.locator(".job-identity")).toContainText("Draft");
		if (includes) {
			await click(page, "Edit draft");
			await page.getByLabel("Delivery date").fill("2027-01-03");
			await click(page, "Review booking");
			await click(page, "Book order");
			await click(page, "Receive article");
			await page.getByLabel("Article type").selectOption("Sample garment");
			await page.getByLabel("Article owner").selectOption({ label: "Meena (contact) (wearer)" });
			await page.getByLabel("Article tag").fill("Sample includes the waist change");
			await page.getByLabel("Condition at receipt").fill("Clean");
			await click(page, "Save receipt");
			await click(page, "Sample measurements");
			const sample = page.getByRole("dialog");
			await click(page, "Assess sample");
			await sample.getByLabel("Does it fit now?").selectOption("Yes");
			await sample.getByLabel("Style", { exact: true }).fill("Darted blouse");
			await sample.getByLabel("Closure and position").fill("Front opening");
			await sample.getByLabel("What to copy or change").fill("Waist already includes the fitting");
			await sample.getByRole("checkbox", { name: /I checked the condition/ }).check();
			await click(page, "Save assessment");
			await click(page, "Record readings");
			await sample.getByLabel("Sample reading").selectOption("sample_hem_finished/both/front");
			await sample.getByLabel(/Marked level/).fill("Hem mark");
			await sample.getByLabel("Reading 1").fill("36½");
			await click(page, "Independent repeat");
			await sample.getByLabel("Reading 2").fill("37");
			await click(page, "Check reading");
			await sample.getByRole("checkbox").check();
			await sample.getByLabel("Reading 3").fill("38");
			await click(page, "Save readings");
			await expect(sample).toContainText("Disputed · re-mark and retake");
			await expect(sample.getByRole("button", { name: "Propose target", exact: true })).toHaveCount(0);
			await click(page, "Re-mark and retake");
			await sample.getByLabel("Reading 1").fill("36½");
			await click(page, "Independent repeat");
			await sample.getByLabel("Reading 2").fill("36½");
			await click(page, "Save correction");
			await click(page, "Propose target");
			await sample.getByLabel("Copy this dimension").selectOption("As measured");
			await click(page, "Save proposed target");
			await click(page, "Close");
		}
		await click(page, "Prepare measurements");
		const book = page.getByRole("dialog");
		await book.getByText("Construction and changes", { exact: true }).click();
		await book.getByLabel("Hem mark", { exact: true }).fill("Hem mark");
		await book.getByLabel("Display unit").selectOption("mm");
		if (choice === "Ignore") {
			const choices = book.getByRole("combobox", { name: "Use the fitting change", exact: true });
			const construction = book.getByRole("combobox", { name: "Construction", exact: true });
			await construction.selectOption("Princess blouse");
			await expect(choices.getByRole("option", { name: "Keep" })).toBeDisabled();
			await construction.selectOption("Darted blouse");
			await book.getByRole("checkbox", { name: "Body or posture changed" }).check();
			await expect(choices.getByRole("option", { name: "Keep" })).toBeDisabled();
			await expect(book).toContainText("The wearer’s body changed");
			await book.getByRole("checkbox", { name: "Body or posture changed" }).uncheck();
			await book.getByLabel("Hem mark", { exact: true }).fill("Different waist level");
			await expect(choices.getByRole("option", { name: "Change" })).toBeDisabled();
			await expect(book).toContainText("same construction, tape level and support");
		}
		if (includes) {
			await book.getByRole("combobox", { name: "Closure", exact: true }).selectOption("Full opening");
			await book.getByRole("combobox", { name: "Opening position", exact: true }).selectOption("front");
			await book.getByRole("combobox", { name: /Finished sample for round at blouse end/ }).selectOption({ index: 1 });
		}
		await book.getByRole("combobox", { name: "Use the fitting change", exact: true }).selectOption(choice);
		if (includes) {
			await expect(book.getByRole("button", { name: "Save preparation", exact: true })).toBeDisabled();
			await book.getByRole("combobox", { name: "Does the selected sample already include this change?", exact: true })
				.selectOption("Includes change");
		} else if (choice !== "Ignore") {
			await book.getByLabel("Base finished measurement before this change").fill("36");
			await book.getByRole("combobox", { name: "Base finished unit", exact: true }).selectOption("in");
		}
		if (choice === "Change") {
			await book.getByLabel("New adjustment amount").fill("¼");
			await book.getByRole("combobox", { name: "New adjustment unit", exact: true }).selectOption("in");
			await book.getByRole("combobox", { name: "New direction", exact: true }).selectOption("Decrease");
		}
		await click(page, "Save preparation");
		await expect(book.getByRole("heading", { name: "Saved preparation · revision 1" })).toBeVisible();
		if (expected) await expect(book.getByText(expected + " finished", { exact: true })).toBeVisible();
		else await expect(book.getByText(includes ? /Confirmed in the sample · no added change/ : /Ignore · No added change/)).toBeVisible();
		await click(page, "Close");
		await page.reload();
		await click(page, "Prepare measurements");
		await book.getByLabel("Display unit").selectOption("mm");
		if (expected) await expect(book.getByText(expected + " finished", { exact: true })).toBeVisible();
		else await expect(book.getByText(includes ? /Confirmed in the sample · no added change/ : /Ignore · No added change/)).toBeVisible();
		await click(page, "Close");
		await link(page, "View original garment");
		expect(new URL(page.url()).searchParams.get("id")).toBe(new URL(source).searchParams.get("id"));
		await expect(history.getByRole("article")).toHaveCount(3);
	}
	await layout(page);
	await page.goto(priyaProfile);
	await bookFittedBlouse("Square neckline on another blouse");
	await finishPiece(page);
	await click(page, "Review handover");
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	await page.goto(source);
	await click(page, "Start linked repair");
	await click(page, "Create repair draft");
	await click(page, "Edit draft");
	await page.getByLabel("Delivery date").fill("2027-01-03");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Record fitting");
	const repairCut = page.getByRole("combobox", { name: "Cut being fitted", exact: true });
	await expect(repairCut.locator("option")).toHaveCount(2);
	await expect(repairCut.locator("option:checked")).toHaveText("Original cut unknown");
	await repairCut.selectOption({ index: 1 });
	await expect(page.getByText("Agreed design · Original neckline", { exact: true })).toBeVisible();
	for (const [label, value] of [
		["Area", "Waist seam"],
		["Measurement scope", "Full round at Hem mark"],
		["Issue", "Needs finish check"],
		["Action", "Check the original cut"],
	] as const) await page.getByLabel(label, { exact: true }).fill(value);
	await click(page, "Save fitting");
	await expect(history.getByRole("article")).toContainText("First cut");
	await page.getByRole("link", { name: /Original delivery/ }).click();
	await expect(history.getByRole("article")).toHaveCount(3);
	await page.goto(priyaProfile);
	await link(page, "New order");
	await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Priya" });
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Prepare measurements");
	await expect(page.getByRole("dialog").getByRole("heading", { name: "Incomplete" })).toBeVisible();
	await expect(page.getByRole("dialog").getByRole("region", { name: "Fitting adjustments" })).toHaveCount(0);
	const other = await browser.newPage({ baseURL: new URL(source).origin });
	try {
		await studio(other);
		await other.goto(source);
		await expect(other.getByText(/Private fitting outcome/)).toHaveCount(0);
	} finally {
		await other.close();
	}
});

test("T017 records a free-fix decision and links an agreed charge on the repair only", async ({ page }) => {
	test.setTimeout(65000);
	await page.setViewportSize({ width: 1440, height: 900 });
	await family(page);
	const profile = page.url();
	await link(page, "Settings");
	await page.getByLabel("Free-fix period in days").fill("14");
	await click(page, "Save");
	await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
	await page.goto(profile);
	await link(page, "New order");
	await dates(page, "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await finishPiece(page);
	await click(page, "Review handover");
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	const source = page.url();
	await click(page, "Start linked repair");
	await click(page, "Create repair draft");
	await expect(page.getByRole("link", { name: /Original delivery/ })).toBeVisible();
	await click(page, "Edit draft");
	await page.getByLabel("Delivery date").fill("2027-01-03");
	await click(page, "Review booking");
	await click(page, "Book order");
	const history = page.getByRole("region", { name: "Fittings and repeat work" });
	async function fit(charge: string) {
		await history.getByRole("button", { name: "Record fitting", exact: true }).press("Enter");
		await expect(page.getByRole("heading", { level: 1, name: "Record fitting" })).toBeFocused();
		await expect(page.getByRole("combobox", { name: "Cut being fitted", exact: true }).locator("option:checked")).toHaveText("Original cut unknown");
		await expect(page.getByText(/This visit is within that period/)).toBeVisible();
		for (const [label, value] of [
			["Area", "Hem"],
			["Measurement scope", "Matched edge"],
			["Issue", "Needs turning"],
			["Action", "Check the hem after sewing"],
		] as const) await page.getByLabel(label, { exact: true }).fill(value);
		await page.getByRole("combobox", { name: "Fitting charge", exact: true }).selectOption(charge);
		if (charge === "Agreed charge") await page.getByRole("combobox", { name: "Confirmed price", exact: true }).selectOption({ index: 1 });
		await page.getByRole("button", { name: "Save fitting", exact: true }).press("Enter");
	}
	await fit("Included fix");
	await expect(history).toContainText("Included fix");
	await expect(history).toContainText("Free-fix period recorded through");
	await expect(page.locator(".money-balance")).toHaveText("Total not agreed yet");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("125");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await expect(page.locator(".money-balance")).toHaveText("₹125 due");
	await fit("Agreed charge");
	await expect(history).toContainText("Agreed charge · recorded under Price");
	await expect(page.locator(".money-balance")).toHaveText("₹125 due");
	await page.reload();
	await expect(history.getByRole("article")).toHaveCount(2);
	await expect(page.locator(".money-balance")).toHaveText("₹125 due");
	await page.getByRole("link", { name: /Original delivery/ }).click();
	expect(new URL(page.url()).searchParams.get("id")).toBe(new URL(source).searchParams.get("id"));
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	await expect(page.locator(".money-balance")).toHaveText("Total not agreed yet");
});

test("T017 recovers a fitting after going offline and refuses a stale correction", async ({ page, context }) => {
	await family(page);
	await link(page, "New order");
	await dates(page, "Alteration");
	await click(page, "Review booking");
	await click(page, "Book order");
	const other = await context.newPage();
	const history = page.getByRole("region", { name: "Fittings and repeat work" });
	try {
		await click(page, "Record fitting");
		for (const [label, value] of [
			["Area", "Side seam"],
			["Measurement scope", "Right seam at the marked waist"],
			["Issue", "Tight when seated"],
			["Action", "Release the seam"],
		])
			await page.getByLabel(label!, { exact: true }).fill(value!);
		await page.getByRole("combobox", { name: "Direction", exact: true }).selectOption("Increase");
		await page.getByRole("combobox", { name: "Adjustment unit", exact: true }).selectOption("mm");
		await page.getByLabel("Adjustment amount", { exact: true }).fill("12.5");
		await context.setOffline(true);
		await click(page, "Save fitting");
		await expect(page.getByText(/Save not confirmed/)).toBeVisible();
		await context.setOffline(false);
		await click(page, "Check and retry");
		await expect(history.getByRole("article")).toHaveCount(1);
		await expect(history).toContainText("Increase · 12.5 mm");

		await other.goto(page.url());
		await click(page, "Correct record");
		await click(other, "Correct record");
		await other.getByLabel("Outcome", { exact: true }).fill("Checked after releasing the seam");
		await click(other, "Save fitting");
		await expect(other.getByRole("region", { name: "Fittings and repeat work" })).toContainText("Earlier revision");
		await page.getByLabel("Outcome", { exact: true }).fill("Conflicting old outcome");
		const save = page.getByRole("button", { name: "Save fitting" });
		if (await save.isEnabled()) await save.click();
		await expect(page.getByRole("alert").filter({ hasText: /order changed|changed in another tab/i })).toBeVisible();
		page.once("dialog", (dialog) => dialog.accept());
		await click(page, "Back");
		await expect(history.getByRole("article")).toHaveCount(2);
		await expect(history).toContainText("Checked after releasing the seam");
		await expect(history).not.toContainText("Conflicting old outcome");
		await click(page, "Cancel piece");
		await page.getByLabel("Cancellation reason").fill("Customer cancelled");
		await click(page, "Confirm cancellation");
		await expect(page.locator(".job-identity")).toContainText("Cancelled");
		await expect(history).toContainText("Checked after releasing the seam");
		await expect(history.getByRole("button", { name: "Correct record", exact: true })).toHaveCount(0);
	} finally {
		await context.setOffline(false);
		await other.close();
	}
});

test("T020 home-screen entry, festival balance and repeat stay in one family journey", async ({ page }) => {
	test.setTimeout(90000);
	page.setDefaultTimeout(6000);
	await page.setViewportSize({ width: 390, height: 720 });
	await family(page);
	const priya = page.url();
	await link(page, "Clients");
	await page.getByRole("combobox", { name: "Search name or phone" }).fill("555 4321");
	await page.getByRole("option", { name: /^Meena/ }).click();
	await expect(page.getByRole("heading", { name: "For Meena" })).toBeVisible();
	const meena = page.url();
	await click(page, "Body measurements");
	await click(page, "New sitting");
	const sitting = page.getByRole("dialog");
	await sitting.getByLabel("Intended garment").selectOption("Darted blouse");
	await sitting.getByLabel("Body reading").selectOption({ label: "round at blouse end" });
	await sitting.getByLabel(/Marked level/).fill("Hem mark");
	await sitting.getByLabel("Reading 1").fill("32");
	await click(page, "Independent repeat");
	await sitting.getByLabel("Reading 2").fill("32");
	await click(page, "Check reading");
	await click(page, "Save sitting");
	await expect(sitting).toContainText("Saved · Meena");
	await click(page, "Close");

	const manifest = await (await page.request.get("/manifest.webmanifest")).json();
	await page.goto(manifest.start_url);
	await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
	const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
	await page.goto(meena);
	await bookFestivalOrder(page, today, "Original neckline");
	const source = page.url();
	await expect(page.getByRole("list", { name: "Order items" }).getByRole("button")).toHaveCount(4);
	await pieceButton(page, 3).click();
	await expect(page.locator(".job-identity")).toContainText("Priya");
	await click(page, "Prepare measurements");
	await expect(page.getByRole("dialog").getByRole("heading", { name: "Incomplete" })).toBeVisible();
	await click(page, "Close");
	await pieceButton(page, 1).click();

	await reviewMoney(page, "Record payment", "500", "Private festival deposit");
	await click(page, "I received ₹500");
	await expect(page.locator(".order-money")).toContainText("₹2,200");
	await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
	await cutFestivalBlouse(page);
	const history = page.getByRole("region", { name: "Fittings and repeat work" });
	await click(page, "Record fitting");
	await page.getByLabel("Area", { exact: true }).fill("Blouse waist");
	await page.getByLabel("Measurement scope", { exact: true }).fill("Full round at Hem mark");
	await page.getByLabel("Issue", { exact: true }).fill("Wearer asked for more room");
	await page.getByRole("combobox", { name: "Direction", exact: true }).selectOption("Increase");
	await page.getByLabel("Adjustment amount", { exact: true }).fill("½");
	await page.getByRole("combobox", { name: "Cause", exact: true }).selectOption("Wearer preference");
	await page.getByLabel("Action", { exact: true }).fill("Allow room at the marked level");
	await page.getByLabel("Outcome", { exact: true }).fill("Private festival fitting");
	await page.getByRole("combobox", { name: "Confirm for repeat work", exact: true }).selectOption("blouse_hem_round/both/front");
	await click(page, "Save fitting");
	await expect(history).toContainText("Increase · ½″");
	await finishPiece(page);
	await click(page, "Review handover");
	await expect(page.getByText("Item 1 · Festival sample")).toBeVisible();
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await expect(page.locator(".family-heading")).toContainText("Partly delivered");
	await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");

	await pieceButton(page, 2).click();
	await click(page, "Cancel piece");
	await page.getByLabel("Cancellation reason").fill("Private festival change");
	await page.getByRole("combobox", { name: "Deposit disposition" }).selectOption("Keep on this order");
	await click(page, "Confirm cancellation");
	await expect(page.locator(".job-identity")).toContainText("Cancelled");
	await reviewMoney(page, "Record payment", "1100", "Second collection");
	await click(page, "I received ₹1,100");
	await reviewMoney(page, "Record refund", "100", "Returned separately");
	await click(page, "I returned ₹100");
	await reviewMoney(page, "Give credit", "100", "Courtesy credit");
	await page.evaluate(() => {
		const send = window.fetch.bind(window);
		window.fetch = async (input, init) => {
			const body = typeof init?.body === "string" ? init.body :
				input instanceof Request && input.method === "POST" ? await input.clone().text() : "";
			const response = await send(input, init);
			if (body.includes("Courtesy credit") && response.ok &&
				(await response.clone().text()).includes('"saved"'))
				throw new TypeError("Simulated lost credit acknowledgement");
			return response;
		};
	});
	await click(page, "Give credit of ₹100");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	await page.reload();
	await click(page, "Check previous save");
	await expect(page.getByText(/Save confirmed.*Credit given/)).toBeVisible();
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	await expect(page.getByText(/Payment history \(4\)/)).toBeVisible();
	await click(page, "Preview customer copy");
	const slip = page.locator(".slip-text");
	await expect(slip).toContainText("Agreed ₹1,600");
	await expect(slip).toContainText("Received after refunds ₹1,500");
	await expect(slip).toContainText("Price reductions ₹100");
	await expect(slip).not.toContainText(/Private festival|32″|555 4321/);
	await click(page, "Back to order");

	await link(page, "Dashboard");
	const figures = page.getByRole("region", { name: "Monthly figures" });
	await expect(figures).toContainText("Confirmed booked value₹1,600");
	await expect(figures).toContainText("Net cash receipts₹1,500");
	await expect(page.getByRole("region", { name: "Money due" })).toContainText("No balances to follow up");
	await expect(page.getByRole("region", { name: "Unreturned property" })).toContainText("Festival sample");

	await page.goto(meena);
	await expect(page.getByRole("heading", { name: "Order history" })).toBeVisible();
	await page.locator('a[href^="/orders?id="]').filter({ hasText: "₹0 due" }).click();
	await pieceButton(page, 1).click();
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	for (const choice of ["Keep", "Ignore"] as const) {
		await click(page, "Like last time");
		await expect(page.getByText("Agreed design · Original neckline", { exact: true })).toBeVisible();
		await click(page, "Create repeat draft");
		await expect(history).toContainText("Repeat source");
		expect(new URL(page.url()).searchParams.get("id")).not.toBe(new URL(source).searchParams.get("id"));
		await click(page, "Edit draft");
		await optional(page);
		await page.getByLabel("Design", { exact: true }).fill("Different neckline");
		await click(page, "Save draft");
		await click(page, "Prepare measurements");
		const book = page.getByRole("dialog");
		await book.getByText("Construction and changes", { exact: true }).click();
		await book.getByLabel("Hem mark", { exact: true }).fill("Hem mark");
		await book.getByLabel("Display unit").selectOption("mm");
		await book.getByRole("combobox", { name: "Use the fitting change", exact: true }).selectOption(choice);
		if (choice === "Keep") {
			await book.getByLabel("Base finished measurement before this change").fill("36");
			await book.getByRole("combobox", { name: "Base finished unit", exact: true }).selectOption("in");
		}
		await click(page, "Save preparation");
		const result = choice === "Keep" ? /927\.1 mm finished/ : /Ignore · No added change/;
		await expect(book).toContainText(result);
		await click(page, "Close");
		await page.reload();
		await click(page, "Prepare measurements");
		await book.getByLabel("Display unit").selectOption("mm");
		await expect(book).toContainText(result);
		await click(page, "Close");
		await link(page, "View original garment");
		await expect(page.locator(".job-identity")).toContainText("Delivered");
		await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	}
	await expect(history).toContainText("First cut");
	await page.goto(meena);
	await click(page, "Body measurements");
	await sitting.getByRole("button", { name: /revision 1/ }).click();
	await expect(sitting).toContainText("32″");
	await click(page, "Close");
	await page.goto(priya);
	await link(page, "New order");
	await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Priya" });
	await dates(page, "Saree blouse");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Prepare measurements");
	await expect(page.getByRole("dialog").getByRole("region", { name: "Fitting adjustments" })).toHaveCount(0);
});
