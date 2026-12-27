import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { localDay } from "../src/features/orders/model";
import { waitForMedia } from "./media";

const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click({ timeout: 10000 });
const link = (page: Page, name: string) =>
	page.getByRole("link", { name, exact: true }).click({ timeout: 10000 });
const contact = "Meena privacy fixture",
	wearer = "Priya privacy fixture";

async function failNextFetch(page: Page, path: string, operation?: string) {
	// Simulate a failure before transmission on either browser engine.
	await page.evaluate(
		({ path, operation }) => {
			const fetchFromPage = window.fetch.bind(window);
			window.fetch = async (input, init) => {
				const url = new URL(
					input instanceof Request ? input.url : String(input),
					location.href,
				);
				if (url.pathname.startsWith(path)) {
					const body = !operation
						? ""
						: typeof init?.body === "string"
							? init.body
							: input instanceof Request && input.method === "POST"
								? await input.clone().text()
								: "";
					if (!operation || body.includes(JSON.stringify(operation))) {
						window.fetch = fetchFromPage;
						throw new TypeError(
							"Synthetic connection loss before transmission",
						);
					}
				}
				return fetchFromPage(input, init);
			};
		},
		{ path, operation },
	);
}

async function studio(page: Page) {
	const email = crypto.randomUUID() + "@example.test";
	const password = crypto.randomUUID();
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(email);
	await page.getByLabel("Password").fill(password);
	await click(page, "Create account");
	await page.getByLabel("Your name").fill("Privacy review");
	await page.getByLabel("Studio or shop name").fill("Synthetic studio");
	await click(page, "Continue");
	await page.getByRole("radio", { name: /Inches/ }).click();
	await click(page, "Open dashboard");
	await expect(
		page.getByRole("heading", { name: "Welcome, Privacy review" }),
	).toBeVisible();
	return { email, password };
}

async function photo(page: Page, subject: string, background: string) {
	await click(page, "Add photo");
	await page.getByRole("checkbox").check();
	await page.locator('input[type="file"]').setInputFiles({
		name: "synthetic.png",
		mimeType: "image/png",
		buffer: await sharp({
			create: { width: 10, height: 10, channels: 3, background },
		})
			.png()
			.toBuffer(),
	});
	const saved = page.waitForResponse(
		(res) =>
			new URL(res.url()).pathname.startsWith("/api/attachments/") &&
			res.request().method() === "GET" &&
			res.ok(),
	);
	await click(page, "Save photo");
	await expect(
		page.getByAltText("Private reference for " + subject),
	).toBeVisible();
	return (await saved).url();
}

async function family(page: Page, namedWork = false) {
	const login = await studio(page);
	await link(page, "Clients");
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill(contact);
	await page.getByLabel("Phone (required)").fill("555 7623");
	await click(page, "Save contact");
	await expect(
		page.getByRole("heading", { name: "For " + contact }),
	).toBeVisible();
	const root = page.url();
	const contactPhoto = await photo(page, contact, "navy");
	await click(page, "Add wearer");
	await page.getByLabel("Name (required)").fill(wearer);
	await click(page, "Save wearer");
	await expect(
		page.getByRole("heading", { name: "For " + wearer }),
	).toBeVisible();
	const linked = page.url();
	const wearerPhoto = await photo(page, wearer, "maroon");
	await link(page, "New order");
	await page.getByLabel("Garment or service").selectOption("Alteration");
	await page.getByLabel("Delivery date").fill(localDay("Asia/Kolkata"));
	await click(page, "Group into a set");
	await page.getByLabel("Garment set").selectOption({ label: "Start Set 1" });
	await click(page, "Add to Set 1");
	await page
		.getByLabel("Wearer", { exact: true })
		.selectOption({ label: contact + " (contact)" });
	await page.getByLabel("Garment or service").selectOption(namedWork ? "Other service" : "Saree fall");
	if (namedWork) await page.getByLabel("Name of work").fill("Match sleeve from " + wearer);
	await page.getByLabel("Delivery date").fill(localDay("Asia/Kolkata"));
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote Set 1");
	await page.locator("#line-0-rate").fill("1000");
	await page.getByLabel(/Item 1.*₹/).fill("650");
	await page.getByLabel(/Item 2.*₹/).fill("350");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await click(page, "Record payment");
	await page.locator("#pay-amount").fill("300");
	await click(page, "Cash");
	await click(page, "Review entry");
	await click(page, "I received ₹300");
	await expect(page.locator(".money-balance")).toHaveText("₹700 due");
	await expect(page.getByText(/Money entry saved/)).toBeVisible();
	return { root, linked, contactPhoto, wearerPhoto, order: page.url(), login };
}

async function readExport(page: Page) {
	await click(page, "Privacy");
	await page
		.getByLabel("Include permitted reference photos for private use")
		.check();
	const download = page.waitForEvent("download");
	await click(page, "Download private export");
	const artifact = await download;
	expect(artifact.suggestedFilename()).toBe("stitchjot-person.json");
	return JSON.parse(await readFile((await artifact.path())!, "utf8"));
}

for (const eraseContact of [false, true]) {
	test(`T019 exports one person and erases the ${eraseContact ? "shared contact" : "linked wearer"} without changing the family balance`, async ({
		page,
		context,
		browser,
		baseURL,
	}) => {
		test.setTimeout(90000);
		const ref = await family(page, !eraseContact);
		const target = eraseContact ? contact : wearer;
		const targetUrl = eraseContact ? ref.root : ref.linked;
		const targetPhoto = eraseContact ? ref.contactPhoto : ref.wearerPhoto;
		const survivor = eraseContact ? wearer : contact;
		const survivorUrl = eraseContact ? ref.linked : ref.root;
		const survivingPhoto = eraseContact ? ref.wearerPhoto : ref.contactPhoto;
		await page.goto(targetUrl);
		if (eraseContact) {
			await page.setViewportSize({ width: 390, height: 844 });
			await click(page, "Archive contact");
			await click(page, "Archive contact");
			await expect(
				page.getByRole("button", { name: "Archived" }),
			).toHaveAttribute("aria-pressed", "true");
			await page.goto(targetUrl);
			await expect(
				page.getByRole("button", { name: "Restore contact" }),
			).toBeVisible();
			expect((await readExport(page)).subject.archived).toBe(true);
			await click(page, "Back to profile");
			await click(page, "Restore contact");
			await click(page, "Restore to Clients");
			await expect(
				page.getByRole("button", { name: "Active" }),
			).toHaveAttribute("aria-pressed", "true");
			await page.goto(targetUrl);
		}
		const result = await readExport(page);
		expect(result.subject.name).toBe(target);
		expect(result.items).toHaveLength(1);
		expect(result.items[0].garment).toBe(
			eraseContact ? "Saree fall" : "Alteration",
		);
		expect(result.quotes[0].amountPaise).toBe(eraseContact ? "35000" : "65000");
		expect(result.settlements).toHaveLength(eraseContact ? 1 : 0);
		expect(result.photos).toHaveLength(1);
		expect(result.photos[0].filename).toBe("photo-1.webp");
		expect(JSON.stringify(result)).not.toContain(survivor);
		expect(Buffer.from(result.photos[0].base64, "base64")).toEqual(
			await (await page.request.get(targetPhoto)).body(),
		);
		const next = await browser.newPage(baseURL ? { baseURL } : {});
		try {
			await studio(next);
			const denied = await next.evaluate(
				({ id }) =>
					fetch("/api/person-export", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ id, version: 1, photos: true }),
					}).then((response) => response.status),
				{ id: new URL(targetUrl).searchParams.get("wearer") },
			);
			expect(denied).toBe(404);
		} finally {
			await next.close();
		}
		await click(page, "Review erasure");
		await expect(
			page.getByRole("button", { name: "Confirm erasure" }),
		).toBeDisabled();
		const listeningTab = await context.newPage();
		await listeningTab.goto(targetUrl);
		await click(listeningTab, "Privacy");
		await click(listeningTab, "Review erasure");
		const confirmation = page.getByRole("textbox", {
			name: /Type.*to confirm/,
		});
		await confirmation.focus();
		await expect(confirmation).toBeFocused();
		await confirmation.fill(target);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		if (!eraseContact)
			await page.evaluate(() => {
				const fetchFromPage = window.fetch.bind(window);
				window.fetch = async (input, init) => {
					const body =
						typeof init?.body === "string"
							? init.body
							: input instanceof Request && input.method === "POST"
								? await input.clone().text()
								: "";
					const response = await fetchFromPage(input, init);
					if (
						body.includes('"erase"') &&
						(await response.clone().text()).includes('"done"')
					)
						throw new TypeError("Synthetic lost erasure acknowledgement");
					return response;
				};
			});
		await click(page, "Confirm erasure");
		if (!eraseContact) await click(page, "Check and retry erasure");
		await expect(
			page.getByText("Erasure complete.", { exact: false }),
		).toBeVisible({ timeout: 15000 });
		await expect(listeningTab.getByRole("button", { name: "Open refreshed workspace" })).toBeVisible();
		await expect(
			listeningTab.getByRole("button", { name: "Confirm erasure" }),
		).toHaveCount(0);
		await expect(listeningTab.locator("main")).not.toContainText(target);
		await click(listeningTab, "Open refreshed workspace");
		await expect(listeningTab.getByText("Couldn’t open this wearer.")).toBeVisible();
		await listeningTab.close();
		expect((await page.request.get(targetPhoto)).status()).toBe(404);
		expect((await page.request.get(survivingPhoto)).status()).toBe(200);
		await page.goto(targetUrl);
		await expect(page.getByText("Couldn’t open this wearer.")).toBeVisible();
		await page.goto(survivorUrl);
		await expect(
			page.getByRole("heading", { name: "For " + survivor }),
		).toBeVisible();
		await page.goto(ref.order);
		await expect(page.locator(".money-balance")).toHaveText("₹700 due");
		await expect(page.locator(".job-sheet")).not.toContainText(target);
		if (!eraseContact) await expect(page.locator(".job-sheet")).toContainText("Match sleeve from ");
		await page
			.locator(`.pieces [data-piece='${eraseContact ? 0 : 1}']`)
			.click({ timeout: 10000 });
		await click(page, "Edit details");
		await expect(
			page
				.getByLabel("Wearer", { exact: true })
				.locator("option", { hasText: survivor }),
		).toHaveCount(1);
		await click(page, "Design, fit and notes");
		await page
			.getByLabel("Design", { exact: true })
			.fill("Surviving piece update");
		await click(page, "Save changes");
		await expect(
			page.getByRole("button", { name: "Edit details", exact: true }),
		).toBeVisible();
		await page.reload();
		await page
			.locator(`.pieces [data-piece='${eraseContact ? 0 : 1}']`)
			.click({ timeout: 10000 });
		await expect(page.locator(".job-sheet")).toContainText(
			"Surviving piece update",
		);
		await link(page, "Dashboard");
		const due = page.getByRole("region", { name: "Overdue and due today" });
		await expect(due).toContainText(survivor);
		await expect(due).not.toContainText(target);
		await expect(due).not.toContainText(/Erased wearer|Erased contact/);
	});
}

test("T019 review has safe focus and fits a short, narrow viewport with a long name", async ({
	page,
}) => {
	const name =
		"Priya Example With A Long Wearer Name For The Responsive Privacy Review";
	await studio(page);
	await link(page, "Clients");
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill(name);
	await page.getByLabel("Phone (required)").fill("555 7629");
	await click(page, "Save contact");
	await click(page, "Privacy");
	await failNextFetch(page, "/api/person-export");
	await click(page, "Download private export");
	await expect(page.getByText(/Couldn’t download the export/)).toBeVisible();
	const exportResponse = page.waitForResponse(
		(response) => new URL(response.url()).pathname === "/api/person-export",
	);
	await click(page, "Download private export");
	const response = await exportResponse;
	expect(response.headers()["cache-control"]).toContain("no-store");
	const exported = await response.json();
	expect(exported.subject.name).toBe(name);
	expect(exported.items).toEqual([]);
	expect(exported.settlements).toEqual([]);
	expect(exported.photos).toEqual([]);
	await expect(page.getByText(/Private export downloaded/)).toBeVisible();
	const review = page.getByRole("button", { name: "Review erasure" });
	await review.focus();
	await page.keyboard.press("Enter");
	const heading = page.getByRole("heading", {
		name: "Confirm permanent erasure",
	});
	await expect(heading).toBeFocused();
	await expect(
		page.getByRole("button", { name: "Download private export" }),
	).toHaveCount(0);
	const confirmation = page.getByRole("textbox", { name: /Type.*to confirm/ });
	await confirmation.fill("Another person");
	await expect(
		page.getByRole("button", { name: "Confirm erasure" }),
	).toBeDisabled();
	for (const [width, height] of [
		[320, 500],
		[390, 460],
		[768, 800],
		[1440, 900],
	] as const) {
		await page.setViewportSize({ width, height });
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
		expect(
			await confirmation.evaluate(
				(field) => field.getBoundingClientRect().height,
			),
		).toBeGreaterThanOrEqual(48);
	}
	await page.setViewportSize({ width: 320, height: 500 });
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "200%";
	});
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
	await page.keyboard.press("Escape");
	await expect(review).toBeFocused();
	await click(page, "Back to profile");
	await expect(page.getByRole("button", { name: "Privacy" })).toBeFocused();
});

test("T019 checks an interrupted or stale confirmation before removing records", async ({
	page,
	context,
}) => {
	const { root, contactPhoto } = await family(page);
	await page.goto(root);
	await click(page, "Privacy");
	await click(page, "Review erasure");
	await page.getByRole("textbox", { name: /Type.*to confirm/ }).fill(contact);
	await failNextFetch(page, "/_serverFn/", "erase");
	await click(page, "Confirm erasure");
	await click(page, "Check and retry erasure");
	await expect(
		page.getByText(/The erasure has not been confirmed/),
	).toBeVisible();
	await click(page, "Stop unconfirmed request");
	await expect(
		page.getByText(/The unconfirmed request was stopped/),
	).toBeVisible();
	await click(page, "Back to profile");
	await click(page, "Privacy");
	await click(page, "Review erasure");
	await page.getByRole("textbox", { name: /Type.*to confirm/ }).fill(contact);
	const secondTab = await context.newPage();
	try {
		await secondTab.goto(root);
		await click(secondTab, "Archive contact");
		await click(secondTab, "Archive contact");
		await expect(
			secondTab.getByRole("button", { name: "Archived" }),
		).toHaveAttribute("aria-pressed", "true");
	} finally {
		await secondTab.close();
	}
	await expect(
		page.getByText(/This record changed in another tab/),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Confirm erasure" }),
	).toHaveCount(0);
	expect((await page.request.get(contactPhoto)).status()).toBe(200);
	await click(page, "Sign out");
	await expect(page).toHaveURL(/\/sign-in/);
	const denied = await page.request.post("/api/person-export", {
		headers: { Origin: new URL(root).origin },
		data: {
			id: new URL(root).searchParams.get("wearer"),
			version: 1,
			photos: true,
		},
	});
	expect(denied.status()).toBe(401);
	await page.goBack();
	await expect(
		page.getByRole("button", { name: "Download private export" }),
	).toHaveCount(0);
});

test("T019 retries confirmed erasure after private storage recovers", async ({
	page,
}) => {
	test.skip(
		!process.env.SJ_DISPOSABLE ||
			!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation"),
		"Only stop storage in the explicitly disposable project",
	);
	test.setTimeout(90000);
	const { linked, wearerPhoto, contactPhoto, order, login } = await family(page);
	await page.goto(linked);
	await click(page, "Privacy");
	await click(page, "Review erasure");
	await page.getByRole("textbox", { name: /Type.*to confirm/ }).fill(wearer);
	execFileSync("docker", ["compose", "stop", "media"]);
	try {
		await click(page, "Confirm erasure");
		await expect(page.getByText(/Erasure is pending/)).toBeVisible({
			timeout: 20000,
		});
		expect((await page.request.get(wearerPhoto)).status()).toBe(404);
		await click(page, "Sign out");
		await expect(page).toHaveURL(/\/sign-in/);
		await page.getByLabel("Email").fill(login.email);
		await page.getByLabel("Password").fill(login.password);
		await click(page, "Sign in");
		await link(page, "Clients");
		await expect(
			page.getByRole("button", { name: "Check and retry erasure" }),
		).toBeVisible();
	} finally {
		execFileSync("docker", ["compose", "start", "media"]);
	}
	await waitForMedia();
	await click(page, "Check and retry erasure");
	await expect(page.getByText(/Erasure complete/)).toBeVisible();
	expect((await page.request.get(wearerPhoto)).status()).toBe(404);
	expect((await page.request.get(contactPhoto)).status()).toBe(200);
	await page.goto(order);
	await expect(page.locator(".money-balance")).toHaveText("₹700 due");
});

test("T019 fences private pages when erasure rolls back after the journal write", async ({ page, context }) => {
	test.skip(
		!process.env.SJ_DISPOSABLE || !process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation"),
		"Only inject a scoped transaction failure into the disposable project",
	);
	test.setTimeout(90000);
	const { linked, order, wearerPhoto } = await family(page);
	const subject = new URL(linked).searchParams.get("wearer")!;
	expect(subject).toMatch(/^[a-f0-9-]{36}$/);
	const sql = (source: string) => execFileSync("docker", ["compose", "exec", "-T", "db", "psql", "-X", "-U", "postgres",
		"-d", "stitch", "-v", "ON_ERROR_STOP=1", "-v", "subject=" + subject], { input: source });
	await page.goto(linked);
	await click(page, "Privacy");
	await click(page, "Review erasure");
	await page.getByRole("textbox", { name: /Type.*to confirm/ }).fill(wearer);
	const otherTab = await context.newPage();
	sql(`
CREATE FUNCTION public.fixture_interrupt_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.operation='privacy:pending' AND NEW.resource::text=TG_ARGV[0] THEN
  RAISE EXCEPTION 'synthetic rollback after writing the journal' USING ERRCODE='40001';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fixture_interrupt_erasure BEFORE INSERT ON public.receipt
 FOR EACH ROW EXECUTE FUNCTION public.fixture_interrupt_erasure(:'subject');
`);
	try {
		await click(page, "Confirm erasure");
		await expect(page.getByText(/Private records are paused/)).toBeVisible();
		await otherTab.goto(linked);
		await expect(otherTab.getByText(/Private records are paused/)).toBeVisible();
		await expect(otherTab.getByRole("main")).not.toContainText(wearer);
		await otherTab.goto(order);
		await expect(otherTab.getByText(/Private records are paused/)).toBeVisible();
		await expect(otherTab.locator(".job-sheet")).toHaveCount(0);
		expect((await otherTab.request.get(wearerPhoto)).ok()).toBe(false);
	} finally {
		sql("DROP TRIGGER fixture_interrupt_erasure ON public.receipt; DROP FUNCTION public.fixture_interrupt_erasure();");
	}
	await click(otherTab, "Check and retry erasure");
	await expect(otherTab.getByText(/Private records are available again/)).toBeVisible();
	await expect(otherTab.locator(".money-balance")).toHaveText("₹700 due");
	await expect(otherTab.locator(".job-sheet")).not.toContainText(wearer);
	await otherTab.close();
});

async function setBackground(page: Page, hidden: boolean) {
	await page.evaluate((value) => {
		Object.defineProperty(document, "hidden", { configurable: true, value });
		document.dispatchEvent(new Event("visibilitychange"));
	}, hidden);
}

async function privacyStatusPath(page: Page) {
	const response = await page.waitForResponse(async (res) =>
		res.ok() && res.url().includes("/_serverFn/") && (await res.text()).includes('"redactions"'),
	);
	return new URL(response.url()).pathname;
}

async function eraseFromProfile(page: Page, name: string) {
	await click(page, "Privacy");
	await click(page, "Review erasure");
	await page.getByRole("textbox", { name: /Type.*to confirm/ }).fill(name);
	await click(page, "Confirm erasure");
	await expect(page.getByText(/Erasure complete/)).toBeVisible();
}

async function eraseInSeparateSession(
	page: Page,
	login: { email: string; password: string },
	profile: string,
	name: string,
) {
	await page.goto("/sign-in");
	await page.getByLabel("Email").fill(login.email);
	await page.getByLabel("Password").fill(login.password);
	await click(page, "Sign in");
	await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
	await page.goto(profile);
	await eraseFromProfile(page, name);
}

for (const mode of ["foreground", "returning"] as const) {
	test(`T020 a ${mode} tab conceals erased data and opens refreshed records`, async ({
		page, browser, baseURL,
	}) => {
		test.setTimeout(45000);
		const { linked, wearerPhoto, login } = await family(page);
		const queue = privacyStatusPath(page);
		await page.goto(linked);
		const statusPath = await queue;
		const name = page.getByRole("heading", { name: "For " + wearer });
		const picture = page.getByAltText("Private reference for " + wearer);
		await expect(picture).toBeVisible();
		let documentNavigations = 0;
		page.on("framenavigated", (frame) => {
			if (frame === page.mainFrame()) documentNavigations++;
		});
		if (mode === "returning") {
			await setBackground(page, true);
			await expect(name).toBeHidden();
			await page.evaluate((subject) => {
				const oldHeading = [...document.querySelectorAll("h1")].find(
					(heading) => heading.textContent === "For " + subject,
				)!;
				const layout = oldHeading.closest(".studio-layout")!;
				new MutationObserver(() => {
					if (oldHeading.isConnected && !layout.hasAttribute("hidden"))
						document.documentElement.dataset.exposedOldProfile = "true";
				}).observe(layout, { attributes: true, attributeFilter: ["hidden"] });
			}, wearer);
		}
		const remote = await browser.newPage({ baseURL: baseURL!, ignoreHTTPSErrors: baseURL?.startsWith("https://") === true });
		try {
			await eraseInSeparateSession(remote, login, linked, wearer);
			expect((await remote.request.get(wearerPhoto)).status()).toBe(404);
			if (mode === "returning") await setBackground(page, false);
			await expect(page.getByRole("button", { name: "Open refreshed workspace" })).toBeVisible({ timeout: 14000 });
			await expect(name).toHaveCount(0);
			await expect(picture).toHaveCount(0);
			expect(await page.locator("html").getAttribute("data-exposed-old-profile")).toBeNull();
			if (mode === "foreground") {
				await failNextFetch(page, statusPath);
				await click(page, "Open refreshed workspace");
				await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeFocused();
				await expect(name).toHaveCount(0);
				await click(page, "Retry");
			} else {
				await click(page, "Open refreshed workspace");
			}
			await expect(page.getByRole("heading", { name: "Couldn’t open this wearer." })).toBeVisible();
			expect(documentNavigations).toBe(0);
		} finally {
			await remote.close();
		}
	});
}

test("T020 Retry frees a suspended measurement dialog and restores the same reading", async ({ page }) => {
	const { root } = await family(page);
	const queue = privacyStatusPath(page);
	await page.goto(root);
	const statusPath = await queue;
	await page.setViewportSize({ width: 390, height: 690 });
	await click(page, "Body measurements");
	const book = page.getByRole("dialog");
	await click(page, "New sitting");
	await book.getByLabel("Intended garment").selectOption("Darted blouse");
	await book.getByLabel("Body reading").selectOption("bust_full/both/front");
	const reading = book.getByLabel("Reading 1");
	await reading.fill("34");
	await reading.focus();
	await failNextFetch(page, statusPath);
	await setBackground(page, true);
	await setBackground(page, false);
	const retry = page.getByRole("button", { name: "Retry", exact: true });
	await expect(retry).toBeFocused();
	await expect(page.locator("dialog:modal")).toHaveCount(0);
	await retry.press("Enter");
	await expect(book).toBeVisible();
	await expect(reading).toHaveValue("34");
	await expect(reading).toBeFocused();
});

test("T020 a settings draft survives resume after this tab's erasure has been applied", async ({ page }) => {
	const { linked } = await family(page);
	await page.goto(linked);
	await eraseFromProfile(page, wearer);
	await link(page, "Settings");
	const capacity = page.getByLabel(/Weekly capacity/i);
	await capacity.fill("17");
	let documentNavigations = 0;
	page.on("framenavigated", (frame) => {
		if (frame === page.mainFrame()) documentNavigations++;
	});
	await setBackground(page, true);
	await expect(capacity).toBeHidden();
	await setBackground(page, false);
	await expect(capacity).toBeVisible();
	await expect(capacity).toHaveValue("17");
	expect(documentNavigations).toBe(0);
});

test("T020 a remote erasure replaces a dirty measurement view with a reachable recovery screen", async ({
	page, browser, baseURL,
}) => {
	test.setTimeout(45000);
	const { root, linked, login } = await family(page);
	await page.goto(root);
	await click(page, "Body measurements");
	await click(page, "New sitting");
	const book = page.getByRole("dialog");
	await book.getByLabel("Intended garment").selectOption("Darted blouse");
	await book.getByLabel("Body reading").selectOption("bust_full/both/front");
	await book.getByLabel("Reading 1").fill("34");
	await setBackground(page, true);
	let navigationPrompt = false;
	page.on("dialog", async (dialog) => {
		navigationPrompt = true;
		await dialog.dismiss();
	});
	const remote = await browser.newPage({ baseURL: baseURL!, ignoreHTTPSErrors: baseURL?.startsWith("https://") === true });
	try {
		await eraseInSeparateSession(remote, login, linked, wearer);
		await setBackground(page, false);
		const reopen = page.getByRole("button", { name: "Open refreshed workspace" });
		await expect(reopen).toBeFocused();
		await expect(page.locator("dialog:modal")).toHaveCount(0);
		await reopen.press("Enter");
		await expect(page.getByRole("heading", { name: "For " + contact })).toBeVisible();
		expect(navigationPrompt).toBe(false);
	} finally {
		await remote.close();
	}
});
