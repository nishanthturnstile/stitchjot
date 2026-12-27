import { test, expect, type Page } from "@playwright/test";
import { formatDay, localDay } from "../src/features/orders/model";
import { shiftDay, weekOf } from "../src/features/overview/model";

const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();
const link = (page: Page, name: string) =>
	page.getByRole("link", { name, exact: true }).click();
const item = (page: Page, number: number) =>
	page.getByRole("button", { name: new RegExp("^Item " + number + "\\b") });

async function owner(page: Page) {
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.test");
	await page.getByLabel("Password").fill(crypto.randomUUID());
	await click(page, "Create account");
	await page.getByLabel("Your name").fill("Meena’s tailor");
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
	await expect(page.getByRole("heading", { level: 1, name: "For Priya" })).toBeVisible();
	return page.url();
}

async function service(page: Page, delivery: string, job: string) {
	await page.getByLabel("Garment or service").selectOption(job);
	await page.getByLabel("Delivery date").fill(delivery);
}

test("T018 forecasts real piece quantities, including holds, and moves a promise between weeks", async ({ page }) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 390, height: 680 });
	const profile = await owner(page);
	const today = localDay("Asia/Kolkata");
	const week = shiftDay(weekOf(today), 7);
	const delivery = shiftDay(week, 2);
	const laterWeek = shiftDay(week, 7);
	await link(page, "Settings");
	const capacity = page.getByLabel("Weekly capacity in pieces");
	await capacity.fill("4");
	await page.getByLabel("Delivery buffer in days").fill("2");
	await page.evaluate(() => {
		const original = window.fetch.bind(window);
		let dropped = false;
		window.fetch = async (input, init) => {
			const response = await original(input, init);
			const body = typeof init?.body === "string" ? init.body :
				input instanceof Request && input.method === "POST" ? await input.clone().text() : "";
			if (!dropped && body.includes('"weeklyCapacity"') && response.ok &&
				(await response.clone().text()).includes('"saved"')) {
				dropped = true;
				throw new TypeError("Simulated lost planning settings acknowledgement");
			}
			return response;
		};
	});
	await click(page, "Save");
	await expect(page.getByRole("status")).toHaveText("Save not confirmed");
	await click(page, "Retry save");
	await expect(page.getByRole("status")).toHaveText("Saved");
	await page.reload();
	await expect(capacity).toHaveValue("4");
	await expect(page.getByLabel("Delivery buffer in days")).toHaveValue("2");

	const other = await page.context().newPage();
	await other.goto("/settings");
	await expect(other.getByLabel("Weekly capacity in pieces")).toHaveValue("4");
	await capacity.fill("5");
	await other.getByLabel("Weekly capacity in pieces").fill("6");
	await click(other, "Save");
	await expect(other.getByRole("status")).toHaveText("Saved");
	await click(page, "Save");
	await expect(page.getByRole("status")).toContainText("capacity 6");
	await expect(capacity).toHaveValue("5");
	await capacity.fill("4");
	await click(page, "Save");
	await expect(page.getByRole("status")).toHaveText("Saved");

	await page.goto(profile);
	await link(page, "New order");
	await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Meena (contact)" });
	await service(page, delivery, "Saree fall");
	await page.getByLabel("Quantity", { exact: true }).fill("2");
	await click(page, "Add item");
	await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Priya" });
	await service(page, delivery, "Alteration");
	await page.getByLabel("Trial date").fill(week);
	await click(page, "Add item");
	await service(page, delivery, "Dupatta finishing");
	await click(page, "Review booking");
	const preview = page.getByRole("region", { name: "Delivery forecast" });
	await expect(preview).toContainText("0 booked · 4 projected · Capacity 4");
	await expect(preview).toContainText("At capacity");
	await click(page, "Book order");
	await item(page, 2).click();
	await click(page, "Put on hold");
	await page.getByLabel("Reason for hold").fill("Waiting for lining");
	await click(page, "Confirm hold");
	await expect(item(page, 2)).toContainText("On hold");

	await link(page, "Dashboard");
	await expect(page.getByRole("region", { name: "Trial appointments" })).toContainText("Alteration for Priya");
	const held = page.getByRole("region", { name: "Work in progress and blocked work" }).getByRole("link", { name: /Alteration for Priya/ });
	await expect(held).toContainText("Waiting for lining");
	await held.click();
	await expect(page.locator(".job-identity")).toContainText("Alteration for Priya");
	await page.goBack();
	await expect(page.getByRole("region", { name: "Trial appointments" })).toContainText("Alteration for Priya");
	await expect(held).toBeFocused();
	await expect(held).toBeInViewport();

	await page.goto(profile);
	await link(page, "New order");
	await service(page, delivery, "Saree fall");
	await page.route("**/_serverFn/**", (route) =>
		route.request().postData()?.includes('"forecast"') ? route.abort() : route.continue(),
	);
	await click(page, "Review booking");
	await expect(preview).toContainText("Your proposed dates are still here.");
	await page.unrouteAll();
	await click(page, "Retry forecast");
	await expect(preview).toContainText("4 booked · 5 projected · Capacity 4");
	await expect(preview).toContainText("1 over capacity");
	await expect(preview).toContainText("Finish by " + formatDay(week));

	await other.goto("/settings");
	const book = page.getByRole("button", { name: "Book order", exact: true });
	let releaseForecast!: () => void;
	const delayedForecast = new Promise<void>((resolve) => { releaseForecast = resolve; });
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes('"forecast"')) await delayedForecast;
		await route.continue();
	});
	try {
		await other.getByLabel("Weekly capacity in pieces").fill("2");
		await other.getByLabel("Delivery buffer in days").fill("3");
		await click(other, "Save");
		await expect(other.getByRole("status")).toHaveText("Saved");
		await expect(preview).toContainText("Checking planned work…");
		await expect(preview).not.toContainText("Capacity 4");
		await expect(book).toBeDisabled();
	} finally {
		releaseForecast();
	}
	await expect(preview).toContainText("4 booked · 5 projected · Capacity 2");
	await expect(preview).toContainText("3 over capacity");
	await expect(preview).toContainText("Finish by " + formatDay(shiftDay(week, -1)));
	await page.unrouteAll();
	await other.getByLabel("Weekly capacity in pieces").fill("4");
	await other.getByLabel("Delivery buffer in days").fill("2");
	await click(other, "Save");
	await expect(preview).toContainText("4 booked · 5 projected · Capacity 4");

	await other.goto(profile);
	await link(other, "New order");
	await service(other, delivery, "Saree fall");
	await click(other, "Review booking");
	await click(other, "Book order");
	await expect(preview).toContainText("5 booked · 6 projected · Capacity 4");
	await click(other, "Cancel piece");
	await other.getByLabel("Cancellation reason").fill("No longer needed");
	await click(other, "Confirm cancellation");
	await expect(preview).toContainText("4 booked · 5 projected · Capacity 4");
	await click(page, "Book order");
	await expect(page.locator(".job-sheet")).toContainText(formatDay(delivery));
	await other.goto(page.url());
	await click(page, "Edit details");
	await expect(preview).toContainText("5 booked · 5 projected · Capacity 4");
	await click(other, "Put on hold");
	await other.getByLabel("Reason for hold").fill("Checking the lining");
	await click(other, "Confirm hold");
	await expect(other.locator(".job-sheet")).toContainText("Checking the lining");
	const sameWeek = shiftDay(week, 4);
	await page.getByLabel("Delivery date").fill(sameWeek);
	await expect(preview).toContainText("The order changed.");
	await click(page, "Review saved changes");
	await expect(page.getByText("Changed elsewhere. Compare before saving.")).toBeVisible();
	await expect(page.getByLabel("Delivery date")).toHaveValue(sameWeek);
	await expect(preview).toContainText("5 booked · 5 projected · Capacity 4");
	await page.getByLabel("Delivery date").fill(laterWeek);
	await expect(preview.getByRole("listitem").filter({ hasText: "Week of " + formatDay(week) }))
		.toContainText("5 booked · 4 projected");
	await expect(preview.getByRole("listitem").filter({ hasText: "Week of " + formatDay(laterWeek) }))
		.toContainText("0 booked · 1 projected");
	await other.reload();
	await expect(other.locator(".job-sheet")).toContainText(formatDay(delivery));
	await other.close();
	await click(page, "Confirm new changes");
	await expect(page.locator(".job-sheet")).toContainText(formatDay(laterWeek));
	await page.reload();
	await expect(page.locator(".job-sheet")).toContainText(formatDay(laterWeek));
});

test("T018 routes workshop queues and keeps cash in its own reporting month", async ({ page }) => {
	test.setTimeout(90000);
	await page.setViewportSize({ width: 1440, height: 900 });
	const profile = await owner(page);
	await link(page, "Settings");
	await page.getByLabel("Delivery buffer in days").fill("2");
	await click(page, "Save");
	await expect(page.getByRole("status")).toHaveText("Saved");
	const today = localDay("Asia/Kolkata");
	const priorBooking = shiftDay(today.slice(0, 7) + "-01", -3);
	await page.goto(profile);
	await link(page, "New order");
	await page.getByLabel("Booking date").fill(priorBooking);
	await service(page, today, "Alteration");
	await click(page, "Add item");
	await page.getByLabel("Wearer", { exact: true }).selectOption({ label: "Meena (contact)" });
	await service(page, shiftDay(today, 1), "Saree blouse");
	await click(page, "Add item");
	await service(page, shiftDay(today, -1), "Dupatta finishing");
	await click(page, "Review booking");
	const forecast = page.getByRole("region", { name: "Delivery forecast" });
	await expect(forecast).toContainText("Weekly capacity is unset.");
	await expect(forecast.getByRole("listitem").filter({ hasText: "Finish by " + formatDay(shiftDay(today, -3)) }))
		.toContainText("Promise is overdue.");
	await expect(forecast.getByRole("listitem").filter({ hasText: "Finish by " + formatDay(shiftDay(today, -1)) }))
		.toContainText("The target finish date has passed.");
	await click(page, "Book order");
	await item(page, 1).click();
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("600");
	await click(page, "Review price");
	await click(page, "Confirm price");
	async function receiveCash(amount: string) {
		await click(page, "Record payment");
		await page.locator("#pay-amount").fill(amount);
		await click(page, "Cash");
		await click(page, "Review entry");
		await click(page, "I received ₹" + amount);
	}
	await receiveCash("100");
	await click(page, "Receive article");
	await page.getByLabel("Article type").selectOption("Sample garment");
	await page.getByLabel("Article owner").selectOption({ label: "Priya (wearer)" });
	await page.getByLabel("Article tag").fill("Waist sample");
	await page.getByLabel("Condition at receipt").fill("Clean");
	await click(page, "Save receipt");
	await expect(page.getByRole("article", { name: "Waist sample" })).toBeVisible();
	await click(page, "Start stitching");
	await click(page, "Save stitching");
	await click(page, "Check finishing");
	for (const label of ["Seams", "Lining", "Closures", "Hems", "Final measurements", "Pressing"])
		await page.getByRole("combobox", { name: label, exact: true }).selectOption("Checked");
	await click(page, "Mark ready");
	await expect(page.locator(".job-identity")).toContainText("Ready");
	await link(page, "Dashboard");
	const pickup = page.getByRole("region", { name: "Ready for collection" });
	await expect(pickup).toContainText("Alteration for Priya");
	for (const [width, height] of [[320, 568], [390, 350], [768, 820], [1440, 900]] as const) {
		await page.setViewportSize({ width, height });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await expect(page.getByRole("link", { name: "New order", exact: true })).toBeVisible();
	}
	await page.setViewportSize({ width: 390, height: 680 });
	const textSize = await page.addStyleTag({ content: "html { font-size: 200%; }" });
	const menu = page.getByText("Workspace menu", { exact: true });
	await expect(menu).toBeVisible();
	await menu.focus();
	await page.keyboard.press("Enter");
	const workspaceNavigation = page.getByRole("navigation", { name: "Workspace" });
	await expect(workspaceNavigation.getByRole("link", { name: "Settings" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(menu).toBeFocused();
	await expect(workspaceNavigation.getByRole("link", { name: "Settings" })).not.toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
	await textSize.evaluate((tag) => tag.parentNode?.removeChild(tag));
	await page.setViewportSize({ width: 1440, height: 900 });
	const due = page.getByRole("region", { name: "Overdue and due today" });
	await expect(due.getByRole("link", { name: /Dupatta finishing/ })).toContainText("Overdue · " + formatDay(shiftDay(today, -1)));
	await expect(due.getByRole("link", { name: /Alteration for Priya/ })).toContainText("Due today · " + formatDay(today));
	await expect(due.getByRole("link", { name: /Alteration for Priya/ })).not.toContainText("Inside delivery buffer");
	const upcoming = page.getByRole("region", { name: "Upcoming promises" });
	await expect(upcoming.getByRole("link", { name: /Saree blouse for Meena/ })).toContainText("Promised · " + formatDay(shiftDay(today, 1)));
	await expect(page.getByRole("region", { name: "Work in progress and blocked work" })).toContainText("Prepare measurements");
	await pickup.getByRole("link").click();
	await click(page, "Review handover");
	await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
	await click(page, "Confirm handover");
	await expect(page.locator(".job-identity")).toContainText("Delivered");
	await link(page, "Dashboard");
	await expect(pickup).not.toContainText("Alteration for Priya");
	const collections = page.getByRole("region", { name: "Money due", exact: true });
	const property = page.getByRole("region", { name: "Unreturned property", exact: true });
	const monthly = page.getByRole("region", { name: "Monthly figures" });
	await expect(collections).toContainText("₹500 due");
	await expect(property).toContainText("Waist sample");
	await expect(monthly.getByText("₹100", { exact: true })).toBeVisible();
	await link(page, "Monthly figures");
	await expect(monthly.getByRole("heading")).toBeFocused();
	await expect(monthly.getByRole("heading")).toBeInViewport();
	await page.route("**/_serverFn/**", (route) =>
		route.request().postData()?.includes('"overview"') ? route.abort() : route.continue(),
	);
	await click(page, "Previous month");
	await expect(monthly).toContainText("Showing the last loaded month");
	await expect(monthly.getByText("₹100", { exact: true })).toBeVisible();
	await expect(property).toContainText("Waist sample");
	await page.unrouteAll();
	await click(page, "Retry monthly figures");
	await expect(monthly.getByText("₹600", { exact: true })).toBeVisible();
	await expect(monthly.getByText("₹0", { exact: true })).toBeVisible();

	const next = monthly.getByRole("button", { name: "Next month" });
	const period = monthly.locator(".overview-month-header p");
	const monthLabel = (day: string) => new Intl.DateTimeFormat("en-IN", {
		month: "long", year: "numeric", timeZone: "UTC",
	}).format(new Date(day + "T00:00:00Z"));
	let releaseMonth!: () => void;
	const delayedMonth = new Promise<void>((resolve) => { releaseMonth = resolve; });
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().postData()?.includes('"overview"')) await delayedMonth;
		await route.continue();
	});
	try {
		await next.focus();
		await page.keyboard.press("Enter");
		await expect(monthly.getByRole("status")).toHaveText("Loading the selected month…");
		await expect(next).toBeDisabled();
		await expect(next).toBeFocused();
	} finally {
		releaseMonth();
	}
	await expect(period).toHaveText(monthLabel(today));
	await expect(next).toBeFocused();
	await page.unrouteAll();
	await page.keyboard.press("Enter");
	const dayInNextMonth = shiftDay(today.slice(0, 7) + "-01", 32);
	await expect(period).toHaveText(monthLabel(dayInNextMonth));
	await expect(next).toBeFocused();
	await click(page, "Previous month");
	await expect(period).toHaveText(monthLabel(today));
	await click(page, "Previous month");
	await expect(period).toHaveText(monthLabel(priorBooking));

	await collections.getByRole("link").click();
	await expect(page.locator("#order-obligations")).toBeFocused();
	await expect(page.getByRole("button", { name: "Record payment", exact: true })).toBeInViewport();
	await page.goBack();
	await expect(collections.getByRole("link")).toBeFocused();
	await expect(monthly.getByText("₹600", { exact: true })).toBeVisible();
	await collections.getByRole("link").click();
	await receiveCash("500");
	await expect(page.locator(".money-balance")).toContainText("Agreed work covered");
	await link(page, "Dashboard");
	await expect(collections).toContainText("No balances to follow up.");
	await property.getByRole("link", { name: /Waist sample/ }).click();
	await expect(page.locator(".job-identity")).toContainText("Alteration for Priya");
	await expect(page.getByRole("article", { name: "Waist sample" })).toBeFocused();
	await page.getByRole("article", { name: "Waist sample" }).getByRole("button", { name: "Record return" }).click();
	await page.getByLabel("Condition at return").fill("Returned clean");
	await click(page, "Review return");
	await click(page, "Confirm return");
	await expect(page.getByRole("article", { name: "Waist sample" })).toContainText("Returned");
	await link(page, "Dashboard");
	await expect(property).toContainText("No customer property awaiting return.");
	await expect(monthly.getByText("₹600", { exact: true })).toBeVisible();
	await page.route("**/_serverFn/**", (route) =>
		route.request().postData()?.includes('"overview"') ? route.abort() : route.continue(),
	);
	await page.reload();
	await expect(page.getByText("Couldn’t load today’s work.")).toBeVisible();
	await page.unrouteAll();
	await click(page, "Retry Overview");
	await expect(monthly.getByText("₹600", { exact: true })).toBeVisible();
});

test("T018 stops an uncommitted planning save and recovers one that already committed", async ({ page }) => {
	await owner(page);
	await link(page, "Settings");
	const capacity = page.getByLabel("Weekly capacity in pieces");
	const status = page.getByRole("status");
	await capacity.fill("17");
	let releaseSave!: () => void;
	const delayedSave = new Promise<void>((resolve) => { releaseSave = resolve; });
	let sent = false;
	const isPlanningSave = (body: string | null) => body?.includes('"weeklyCapacity"');
	await page.route("**/_serverFn/**", async (route) => {
		if (isPlanningSave(route.request().postData())) {
			sent = true;
			await delayedSave;
		}
		await route.continue();
	});
	try {
		await click(page, "Save");
		await expect.poll(() => sent).toBe(true);
		await link(page, "Dashboard");
		await link(page, "Settings");
		await expect(capacity).toBeDisabled();
		await click(page, "Check save");
		await expect(status).toHaveText("Save not confirmed");
		await expect(capacity).toBeDisabled();
		await click(page, "Stop pending save");
		await expect(status).toHaveText("Pending save stopped. Showing the saved settings.");
		await expect(capacity).toBeEnabled();
		const reply = page.waitForResponse((response) => !!isPlanningSave(response.request().postData()));
		releaseSave();
		expect(await (await reply).text()).toContain('"abandoned"');
		await page.reload();
		await expect(capacity).toHaveValue("");
	} finally {
		releaseSave();
		await page.unrouteAll();
	}

	await page.evaluate(() => {
		const original = window.fetch.bind(window);
		window.fetch = async (input, init) => {
			const body = typeof init?.body === "string" ? init.body :
				input instanceof Request && input.method === "POST" ? await input.clone().text() : "";
			const response = await original(input, init);
			if (body.includes('"weeklyCapacity"') && (await response.clone().text()).includes('"saved"'))
				throw new TypeError("Simulated loss of a committed settings acknowledgement");
			return response;
		};
	});
	await capacity.fill("9");
	await click(page, "Save");
	await expect(status).toHaveText("Save not confirmed");
	await click(page, "Stop pending save");
	await expect(status).toHaveText("Save was already recorded. Showing the saved settings.");
	await expect(capacity).toHaveValue("9");
	await link(page, "Dashboard");
	await expect(page.locator(".overview-week")).toContainText("Capacity 9");
});

test("T018 keeps a cancelled order's retained fee and actual cash in the report", async ({ page }) => {
	const profile = await owner(page);
	await page.goto(profile);
	await link(page, "New order");
	await service(page, localDay("Asia/Kolkata"), "Saree fall");
	await click(page, "Review booking");
	await click(page, "Book order");
	await click(page, "Quote item");
	await page.locator("#line-0-rate").fill("600");
	await click(page, "Review price");
	await click(page, "Confirm price");
	await click(page, "Record payment");
	await page.locator("#pay-amount").fill("100");
	await click(page, "Cash");
	await click(page, "Review entry");
	await click(page, "I received ₹100");

	await click(page, "Cancel piece");
	await page.getByLabel("Cancellation reason").fill("Synthetic workshop change");
	await page.getByLabel("Agreed retained fee (₹)").fill("25.37");
	await page.getByLabel("Deposit disposition").selectOption("Refund separately");
	await click(page, "Confirm cancellation");
	await expect(page.locator(".job-identity")).toContainText("Cancelled");
	await link(page, "Dashboard");
	await expect(page.getByRole("region", { name: "Overdue and due today" })).toContainText("No overdue or due-today work.");
	const monthly = page.getByRole("region", { name: "Monthly figures" });
	const figure = (name: string) => monthly.locator("dl > div").filter({ hasText: name }).locator("dd");
	await expect(figure("Booked orders")).toHaveText("0");
	await expect(figure("Confirmed booked value")).toHaveText("₹25.37");
	await expect(figure("Net cash receipts")).toHaveText("₹100");
	const balance = page.getByRole("region", { name: "Money due", exact: true });
	await expect(balance).toContainText("₹74.63");
	await balance.getByRole("link").click();
	await click(page, "Record refund");
	await page.locator("#pay-amount").fill("74.63");
	await click(page, "Cash");
	await page.locator("#pay-note").fill("Returned cancelled work deposit");
	await click(page, "Review entry");
	await click(page, "I returned ₹74.63");
	await expect(page.locator(".money-balance")).toHaveText("₹0 due");
	await link(page, "Dashboard");
	await expect(balance).toContainText("No balances to follow up.");
	await expect(figure("Confirmed booked value")).toHaveText("₹25.37");
	await expect(figure("Net cash receipts")).toHaveText("₹25.37");
});
