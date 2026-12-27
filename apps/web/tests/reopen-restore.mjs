// Invoked only inside the two-project rehearsal. Never write browser state
// or print the synthetic cookie, password, reset sheet or attachment.
import {
	fillActualCut,
	preparePant,
	receiveCutCloth,
	revisePantLength,
} from "./manual-cut.ts";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
const baseURL = process.env.APP_ORIGIN;
if (
	!/^http:\/\/localhost:\d+$/.test(baseURL) ||
	!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjrehearse-")
)
	throw Error("Disposable targets only");
const browser = await chromium.launch();
try {
	const context = await browser.newContext({ baseURL });
	const page = await context.newPage();
	const button = (name) =>
		page.getByRole("button", { name, exact: true }).click();
	async function cutHistory(source) {
		await page.getByRole("button", { name: /Straight pant.*Set 1/ }).click();
		const book = page.getByRole("dialog");
		if (source) {
			await button("Resume work");
			await button("Update Lining");
			await page.getByLabel("Supply status").selectOption("Received");
			await button("Save supply");
			await receiveCutCloth(page, "Workshop cotton");
			await preparePant(page);
			await button("Review hand-drafted cut");
			await fillActualCut(page, "Workshop cotton");
			await button("Record actual cut");
			const other = await page.context().newPage();
			try {
				await other.goto(page.url());
				await other
					.getByRole("button", { name: /Straight pant.*Set 1/ })
					.click();
				await other
					.getByRole("button", { name: "Update Lining", exact: true })
					.click();
				await other.getByLabel("Supply status").selectOption("Still needed");
				await other
					.getByRole("button", { name: "Save supply", exact: true })
					.click();
				await expect(other.locator(".property")).toContainText(
					"Customer · Still needed",
				);
				await button("I cut this piece");
				await expect(book.getByRole("alert")).toContainText(
					"needs reconciliation",
				);
				page.once("dialog", (prompt) => prompt.accept());
				await button("I checked and no cut took place");
				await expect(book).toContainText("Reconciled · No cut took place");
			} finally {
				await other.close();
			}
			await button("Close");
			await page.reload();
			await page.getByRole("button", { name: /Straight pant.*Set 1/ }).click();
			await button("Update Lining");
			await page.getByLabel("Supply status").selectOption("Received");
			await button("Save supply");
			await button("Review hand-drafted cut");
			await fillActualCut(page, "Workshop cotton");
			await button("Record actual cut");
			await button("I cut this piece");
			await expect(
				book.getByRole("heading", { name: "Cut 1 recorded" }),
			).toBeFocused();
			await button("Close");
			await revisePantLength(page, "950");
			await button("Cut history and re-cut");
			await fillActualCut(page, "Workshop cotton", true);
			await button("Record actual re-cut");
			await button("I cut this piece");
			await expect(
				book.getByRole("heading", { name: "Cut 2 recorded" }),
			).toBeFocused();
		} else {
			await button("Cut history and re-cut");
			await expect(book).toContainText("Reconciled · No cut took place");
			await button("Cut history");
			const current = book
				.locator("details")
				.filter({ has: page.getByText(/^Cut 2 ·/) });
			await current.locator("summary").first().click();
			await expect(current).toContainText("Re-cut of cut 1");
			await expect(current).toContainText("Extra cloth ½″ in");
			await current
				.getByText("Readings and design used", { exact: true })
				.click();
			await expect(current).toContainText("Finished side length · 95 cm");
		}
		await book.getByText(/^Cut 1 ·/).click();
		const original = book
			.locator("details")
			.filter({ has: page.getByText(/^Cut 1 ·/) });
		await expect(original).toContainText(
			"Checked the waist, both legs and grain",
		);
		await original
			.getByText("Readings and design used", { exact: true })
			.click();
		await expect(original).toContainText("Finished side length · 94 cm");
		await expect(original).toContainText("Waist tie");
		await button("Close");
		if (source) {
			await button("Update Lining");
			await page.getByLabel("Supply status").selectOption("Still needed");
			await button("Save supply");
			await button("Put on hold");
			await page.getByLabel("Reason for hold").fill("Waiting for lining");
			await button("Confirm hold");
		}
	}

	async function sampleHistory(source) {
		await button("Sample measurements");
		const book = page.getByRole("dialog");
		if (source) {
			await button("Assess sample");
			await book.getByLabel("Does it fit now?").selectOption("Yes");
			await book.getByLabel("Style", { exact: true }).fill("Straight");
			await book.getByLabel("Closure and position").fill("Side zip");
			await book.getByLabel("What to copy").fill("Private hip target");
			await book.getByRole("checkbox").check();
			await button("Save assessment");
			await button("Record readings");
			await book
				.getByLabel("Sample reading")
				.selectOption("sample_hip_finished/both/front");
			await book.getByLabel(/Marked level/).fill("Hip mark");
			await book
				.getByRole("combobox", { name: "Unit", exact: true })
				.selectOption("in");
			await book.getByLabel("Reading 1").fill("35⅛″");
			await button("Save readings");
			await button("Correct reading");
			await book.getByLabel("Reading 1").fill("36");
			await button("Independent repeat");
			await book.getByLabel("Reading 2").fill("36");
			await button("Save correction");
			await button("Update assessment");
			await book
				.getByRole("checkbox", { name: /I checked the condition/ })
				.check();
			await book
				.getByRole("checkbox", {
					name: /Keep their original entries and dates/,
				})
				.check();
			await button("Save assessment");
			await button("Retake at a different mark");
			await book.getByLabel(/Marked level/).fill("Rechecked hip mark");
			await book.getByLabel("New Reading 1").fill("36");
			await button("Independent repeat");
			await book.getByLabel("New Reading 2").fill("36");
			await book
				.getByLabel("Why did the mark move?")
				.fill("Realigned to the marked seam line");
			await button("Save retake");
			await button("Propose target");
			await book.getByLabel("Copy this dimension").selectOption("Increase");
			await book.getByLabel("Change unit").selectOption("in");
			await book.getByLabel("Agreed increase").fill("½″");
			await button("Save proposed target");
		} else {
			await expect(book).toContainText("No assessment for this receipt");
			await book.getByLabel("Article receipt").selectOption({ index: 1 });
			await expect(book).toContainText("Returned · History only");
			await expect(
				book.getByRole("button", { name: "Revise request" }),
			).toHaveCount(0);
		}
		await expect(book).toContainText("Private hip target");
		await expect(book.locator(".body-review")).toContainText("92.71 cm");
		await book.getByLabel("Display unit").selectOption("in");
		await expect(book.locator(".body-review")).toContainText("36½″");
		await book.getByLabel("Revision history").selectOption("5");
		await expect(book).toContainText("Retaken at a new mark");
		await expect(book).toContainText("Rechecked hip mark");
		await book.getByText(/Compare original · revision 4/).click();
		await expect(book.locator("details.body-original")).toContainText(
			"Hip mark",
		);
		await book.getByLabel("Revision history").selectOption("3");
		await expect(book).toContainText("Corrected · SAMPLE");
		await expect(book).toContainText("Mean 36″");
		await book.getByLabel("Revision history").selectOption("2");
		await expect(book).toContainText("35⅛″");
		await button("Close");
	}

	async function property(source) {
		await page.locator(".pieces [data-piece='2']").click();
		await button("Body measurements");
		const book = page.getByRole("dialog");
		await expect(book).toContainText("Straight pant · for Priya");
		if (source) {
			await button("New sitting");
			await book.getByLabel("Body reading").selectOption("hip_full/both/front");
			await book
				.getByRole("combobox", { name: "Unit", exact: true })
				.selectOption("in");
			await book.getByLabel("Reading 1").fill("34½″");
			await button("Keep and choose another");
			for (const [mark, raw] of [
				["Tie mark A", "31"],
				["Tie mark B", "32"],
			]) {
				await book
					.getByLabel("Body reading")
					.selectOption("bottom_tie_round/both/front");
				await book.getByLabel(/Marked level or position/).fill(mark);
				await book.getByLabel("Reading 1").fill(raw);
				await button("Keep and choose another");
			}
			await button("Save sitting");
			await book
				.locator(".body-history-entry")
				.filter({ hasText: "34½″" })
				.getByRole("button", { name: "Correct reading" })
				.click();
			await book
				.getByRole("combobox", { name: "Unit", exact: true })
				.selectOption("in");
			await book.getByLabel("Reading 1").fill("35 1/8");
			await button("Independent repeat");
			await book.getByLabel("Reading 2").fill("35 1/8");
			await button("Save correction");
		} else {
			await book
				.getByRole("button", { name: /Correction · revision 2/ })
				.click();
		}
		await expect(book).toContainText("35 1/8");
		await expect(
			book.locator(".body-history-entry").filter({ hasText: "Tie mark A" }),
		).toContainText("31 in");
		await expect(
			book.locator(".body-history-entry").filter({ hasText: "Tie mark B" }),
		).toContainText("32 in");
		await button("View previous revision");
		await expect(book).toContainText("34½″");
		await book.getByLabel("Display unit").selectOption("cm");
		await expect(book).toContainText("87.63 cm");
		await button("Close");
		await button("Sample measurements");
		if (!source) {
			const legacy = await book
				.getByRole("option", { name: /Legacy sample/ })
				.getAttribute("value");
			await book.getByLabel("Article receipt").selectOption(legacy);
		}
		await expect(book).toContainText(
			"This assessment predates design tracking.",
		);
		await expect(book).toContainText("Earlier assessment");
		await expect(
			book.getByRole("button", { name: "Propose target" }),
		).toHaveCount(0);
		await button("Close");
		const panel = page.locator(".property");
		const tag = (name) =>
			panel.getByRole("article", { name, exact: true, includeHidden: true });
		const receive = async (kind, name) => {
			await button("Receive article");
			await page.getByLabel("Article type").selectOption(kind);
			await page
				.getByLabel("Article owner")
				.selectOption({ label: "Meena (contact)" });
			await page.getByLabel("Article tag").fill(name);
			await page.getByLabel("Condition at receipt").fill("Blue edge");
			await button("Save receipt");
			await expect(tag(name).first()).toContainText("Return pending");
		};
		if (source) {
			await receive("Cloth", "Bolt");
			await button("Check material");
			await page
				.getByText("Usable dimensions and cloth checks", { exact: true })
				.click();
			await page.getByLabel("Usable length").fill("190");
			await page.getByLabel("Usable width").fill("60");
			await page.getByLabel("Direction or nap").fill("One way");
			await page.getByLabel("Border").fill("Gold");
			await page.getByLabel("Shrinkage").fill("Washed");
			await page.getByLabel("Tailor’s assessment").selectOption("Too narrow");
			await page.getByLabel("Reason for assessment").fill("Needs 90 cm");
			await page.getByLabel("Substitute material").selectOption("Refused");
			await button("Save assessment");
			await receive("Saree", "Silk");
			await tag("Silk").getByText("Check material").click();
			await page.getByLabel("Detach saree piece").selectOption("Granted");
			await button("Save assessment");
			await receive("Sample garment", "Blouse");
			await sampleHistory(true);
			await button("Prepare measurements");
			const hip = book.getByLabel("Finished sample for hip/seat");
			await hip.selectOption({ label: "Blouse · 92.71 cm" });
			await button("Save preparation");
			await expect(
				book.getByRole("heading", { name: "Saved preparation · revision 1" }),
			).toBeFocused();
			await expect(book).toContainText("92.71 cm");
			await button("Close");
			await tag("Blouse").getByText("Record return").click();
			await page.getByLabel("Condition at return").fill("Clean");
			await button("Review return");
			await button("Confirm return");
			await expect(tag("Blouse")).toContainText("Returned");
			await expect(tag("Silk")).toContainText("Return pending");
			await receive("Sample garment", "Blouse");
			await button("Add supply");
			await page.getByLabel("Provided by").selectOption("Customer");
			await button("Save supply");
			await button("Add supply");
			await page.getByLabel("Supply name").fill("Zip");
			await page.getByLabel("Supply status").selectOption("Not needed");
			await button("Save supply");
			await tag("Silk").getByText("Add property photo").click();
			await page.getByRole("checkbox").click();
			await page.locator("input[type=file]").setInputFiles({
				name: "sample.png",
				mimeType: "image/png",
				buffer: Buffer.from(
					"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC",
					"base64",
				),
			});
			await button("Save photo");
		}
		if (!source) await sampleHistory(false);
		await button("Prepare measurements");
		if (source) {
			await button("Use reading · hip/seat");
			await button("Save preparation");
		} else {
			await button("Saved preparations");
			await book.getByLabel("Preparation revision").selectOption("2");
		}
		await expect(book).toContainText("Saved preparation · revision 2");
		await expect(book).toContainText("35 1/8");
		await book.getByLabel("Preparation revision").selectOption("1");
		await expect(book).toContainText("92.71 cm");
		await expect(book).toContainText("Blouse");
		await button("Close");
		await expect(tag("Bolt")).toContainText("Too narrow");
		await expect(tag("Bolt")).toContainText("Needs 90 cm");
		await expect(tag("Bolt")).toContainText(/Substitute material\s*Refused/);
		await expect(tag("Silk")).toContainText(/Detach saree piece\s*Granted/);
		const history = panel.locator("[data-property-history]");
		if ((await history.getAttribute("open")) === null)
			await history.locator("summary").click();
		await expect(tag("Blouse")).toHaveCount(2);
		await expect(tag("Blouse").last()).toContainText("Clean");
		await expect(tag("Blouse").first()).toContainText("Return pending");
		await expect(panel).toContainText("Customer · Still needed");
		await expect(panel).toContainText(/Zip\s*Not needed/);
		const img = tag("Silk").locator("img");
		await tag("Silk")
			.locator(".client-photos")
			.scrollIntoViewIfNeeded({ timeout: 5000 });
		await expect(img).toHaveCount(1);
		await expect.poll(() => img.evaluate((el) => el.naturalWidth)).toBe(1);
		await expect(panel.locator("img")).toHaveCount(1);
		await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
	}

	async function compareCopy() {
		await button("Preview customer copy");
		const message = page.getByRole("region", { name: "Message to share" });
		await expect(message).toContainText("₹1,700 due");
		await expect(message).toContainText("Received after refunds ₹450");
		await expect(message).toContainText("Price reductions ₹50");
		await expect(message).not.toContainText(
			/Private hip target|92.71 cm|Credit typo|Blue edge|Bolt|Needs 90|Gold|Silk|Waiting for lining|https?:/,
		);
		const digest = createHash("sha256")
			.update(await message.textContent())
			.digest("hex");
		const path = process.argv[3] + "/.secrets/test-copy-digest";
		if (process.argv[2] === "source")
			writeFileSync(path, digest, { mode: 0o600, flag: "wx" });
		else expect(digest).toBe(readFileSync(path, "utf8"));
		await button("Back to order");
		await expect(page.locator("[data-return=slip]")).toBeFocused();
	}
	async function lifecycle(source) {
		const references = process.argv[3] + "/.secrets/test-progress";
		const reviewFinish = async () => {
			await button("Start stitching");
			await button("Save stitching");
			for (const _ of [1, 2]) {
				await button("Record trial");
				await button("Save trial");
			}
			await button("Return to stitching");
			await button("Save stitching");
			await button("Check finishing");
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
			await button("Mark ready");
			await button("Review handover");
			await page.getByRole("checkbox", { name: /^Item 1 ·/ }).check();
			await button("Confirm handover");
			await expect(page.locator(".job-identity")).toContainText("Delivered");
		};
		const dates = async () => {
			await page.getByLabel("Booking date").fill("2026-12-25");
			await page.getByLabel("Delivery date").fill("2027-01-03");
		};
		if (source) {
			await page
				.getByRole("link", { name: "Wearer profile", exact: true })
				.click();
			await page.getByRole("link", { name: "New order", exact: true }).click();
			await page.getByLabel("Garment or service").selectOption("Saree fall");
			await dates();
			await button("Add item");
			await page.getByLabel("Garment or service").selectOption("Alteration");
			await dates();
			await button("Review booking");
			await button("Book order");
			await page.locator(".pieces [data-piece='0']").click();
			const order = page.url();
			await reviewFinish();
			await page.locator(".pieces [data-piece='1']").click();
			await button("Cancel piece");
			await page
				.getByLabel("Cancellation reason")
				.fill("Fixture work cancelled");
			await page.getByLabel("Agreed retained fee (₹)").fill("25");
			await button("Confirm cancellation");
			await expect(page.locator(".job-identity")).toContainText("Cancelled");
			await page.locator(".pieces [data-piece='0']").click();
			await button("Start linked repair");
			await button("Create repair draft");
			await expect(
				page.getByRole("link", { name: /Original delivery/ }),
			).toBeVisible();
			await button("Edit draft");
			await dates();
			await button("Review booking");
			await button("Book order");
			await reviewFinish();
			writeFileSync(references, JSON.stringify({ order, repair: page.url() }), {
				mode: 0o600,
				flag: "wx",
			});
		} else {
			const { order, repair } = JSON.parse(readFileSync(references, "utf8"));
			await page.goto(repair);
			await expect(page.locator(".job-identity")).toContainText("Delivered");
			await page.getByRole("link", { name: /Original delivery/ }).click();
			expect(new URL(page.url()).searchParams.get("id")).toBe(
				new URL(order).searchParams.get("id"),
			);
			await expect(page.locator(".job-identity")).toContainText("Delivered");
			await expect(page.locator(".money-balance")).toContainText("₹25");
			await expect(page.locator(".order-events").getByText("Trial recorded", { exact: true })).toHaveCount(2);
			await page.locator(".pieces [data-piece='1']").click();
			await expect(page.locator(".job-identity")).toContainText("Cancelled");
			await expect(page.locator(".order-events")).toContainText(
				"Fixture work cancelled",
			);
		}
	}
	async function fitting(source) {
		const reference = process.argv[3] + "/.secrets/test-fitting";
		const history = page.getByRole("region", { name: "Fittings and repeat work" });
		if (source) {
			await button("Record fitting");
			await expect(page.getByRole("combobox", { name: "Cut being fitted", exact: true }).locator("option:checked")).toContainText("Re-cut");
			await page.getByLabel("Area", { exact: true }).fill("Side length");
			await page.getByLabel("Measurement scope").fill("Finished side seam");
			await page.getByLabel("Issue", { exact: true }).fill("Wearer asked for more length");
			await page.getByRole("combobox", { name: "Direction", exact: true }).selectOption("Increase");
			await page.getByLabel("Adjustment amount").fill("½");
			await page.getByRole("combobox", { name: "Adjustment unit", exact: true }).selectOption("in");
			await page.getByRole("combobox", { name: "Cause", exact: true }).selectOption("Wearer preference");
			await page.getByLabel("Action", { exact: true }).fill("Check the longer finished side");
			await page.getByLabel("Outcome", { exact: true }).fill("Preferred longer side");
			await page.getByRole("combobox", { name: "Confirm for repeat work", exact: true }).selectOption("bottom_length");
			await button("Save fitting");
			await expect(history).toContainText("Confirmed for repeat work");
			await button("Add fitting photo");
			await page.getByRole("checkbox").click();
			await page.locator("input[type=file]").setInputFiles({
				name: "fitting.png",
				mimeType: "image/png",
				buffer: Buffer.from(
					"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC",
					"base64",
				),
			});
			await button("Save photo");
			await history.getByRole("article").first().scrollIntoViewIfNeeded();
			await expect(history.getByRole("img", { name: /Fitting photo/ })).toBeVisible();
			await button("Like last time");
			await button("Create repeat draft");
			await expect(page.getByRole("link", { name: "View original garment" })).toBeVisible();
			await button("Prepare measurements");
			const dialog = page.getByRole("dialog");
			await dialog.getByLabel("Display unit").selectOption("mm");
			await dialog.getByRole("combobox", { name: "Use the fitting change", exact: true }).selectOption("Keep");
			await dialog.getByLabel("Base finished measurement before this change").fill("940");
			await button("Save preparation");
			await expect(dialog.getByText("952.7 mm finished", { exact: true })).toBeVisible();
			await button("Close");
			writeFileSync(reference, page.url(), { mode: 0o600, flag: "wx" });
		} else {
			await expect(history).toContainText("Preferred longer side");
			await expect(history).toContainText("Re-cut");
			await history.getByRole("article").first().scrollIntoViewIfNeeded();
			await expect(history.getByRole("img", { name: /Fitting photo/ })).toBeVisible();
			await page.goto(readFileSync(reference, "utf8"));
			await expect(page.getByRole("link", { name: "View original garment" })).toBeVisible();
			await button("Prepare measurements");
			await page.getByRole("dialog").getByLabel("Display unit").selectOption("mm");
			await expect(page.getByRole("dialog").getByText("952.7 mm finished", { exact: true })).toBeVisible();
			await button("Close");
			await page.getByRole("link", { name: "View original garment" }).click();
			await expect(history).toContainText("Preferred longer side");
		}
	}
	const owner = JSON.parse(
		readFileSync(process.argv[3] + "/.secrets/owner", "utf8"),
	);
	const login = async (password) => {
		await page.goto("/sign-in");
		await page.getByLabel("Email").fill(owner.email);
		await page.getByLabel("Password", { exact: true }).fill(password);
		await button("Sign in");
	};
	const planning = async (source) => {
		const nav = page.getByRole("navigation");
		const file = process.argv[3] + "/.secrets/test-overview";
		await nav.getByText("Settings", { exact: true }).click();
		const capacity = page.getByLabel("Weekly capacity in pieces");
		const buffer = page.getByLabel("Delivery buffer in days");
		if (source) {
			await capacity.fill("12");
			await buffer.fill("3");
			await button("Save");
			await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
		}
		await expect(capacity).toHaveValue("12");
		await expect(buffer).toHaveValue("3");
		await nav.getByText("Dashboard", { exact: true }).click();
		await expect(page.getByText(/Capacity 12/)).toBeVisible();
		const monthly = page.getByRole("region", { name: "Monthly figures" });
		await expect(monthly).toBeVisible();
		const figures = await monthly.innerText();
		if (source) writeFileSync(file, figures, { mode: 0o600, flag: "wx" });
		else expect(figures).toBe(readFileSync(file, "utf8"));
	};
	if (process.argv[2] === "closed") {
		const cookies = JSON.parse(readFileSync(process.argv[3] + "/.secrets/test-session", "utf8"));
		await context.addCookies(cookies);
		await page.goto("/clients?wearer=" + process.env.ERASED_WEARER);
		expect((await page.request.get("/health/ready")).status()).toBe(503);
		expect((await page.request.get("/api/attachments/" + process.env.ERASED_WEARER_PHOTO)).ok()).toBe(false);
		await expect(page.getByRole("heading", { name: "For Erase wearer test" })).toHaveCount(0);
		console.log("Browser could not reopen a profile or attachment while replay was pending");
	} else if (process.argv[2] === "source") {
		await login(owner.password);
		await page.getByRole("navigation").waitFor();
		await page.getByRole("navigation").getByText("Orders").click();
		await button("Usual rates");
		await page.getByLabel("Work or material").fill("Cotton blouse");
		await page.getByLabel("Usual rate (₹)").fill("600");
		await button("Save usual rate");
		await expect(page.getByText(/Usual rate saved/)).toBeVisible();
		await button("Orders");
		await page.getByRole("link", { name: /4 pieces/ }).click();
		await page.getByRole("button", { name: /Item 1.*Saree blouse/ }).click();
		await button("Quote item");
		await page.getByRole("button", { name: /Use Cotton blouse/ }).click();
		await button("Save estimate");
		await button("Edit estimate");
		await button("Review price");
		await button("Confirm price");
		await expect(page.locator(".quote-panel")).toContainText("Agreed ₹1,200");
		await page.getByRole("button", { name: /Kurti.*Set 1/ }).click();
		await button("Quote Set 1");
		await page.locator("#line-0-rate").fill("1000");
		await page.locator("#share-0").fill("650");
		await page.locator("#share-1").fill("350");
		await button("Review price");
		await button("Confirm price");
		await expect(page.getByText("Order · Agreed ₹2,200")).toBeVisible();
		await page.locator(".pieces [data-piece='0']").click();
		await button("Split off one");
		await button("Confirm split");
		await expect(page.locator(".pieces li")).toHaveCount(4);
		await expect(page.getByText("Order · Agreed ₹2,200")).toBeVisible();
		async function record(buttonText, amount, confirm) {
			await button(buttonText);
			await page.locator("#pay-amount").fill(amount);
			if (buttonText !== "Give credit") await button("UPI");
			await page.locator("#pay-note").fill("Rehearsal");
			await button("Review entry");
			await button(confirm);
			await expect(page.locator(".client-feedback")).toContainText(
				"Money entry saved",
			);
		}
		await record("Record payment", "500", "I received ₹500");
		await record("Record refund", "50", "I returned ₹50");
		await record("Give credit", "100", "Give credit of ₹100");
		await page.locator(".money-history summary").click();
		await page.locator(".money-history li").first().getByRole("button").click();
		await page.locator("#pay-amount").fill("50");
		await page.locator("#pay-note").fill("Credit typo");
		await button("Review entry");
		await button("Correct by ₹50");
		await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
		await property(process.argv[2] === "source");
		await compareCopy();
		await cutHistory(true);
		await fitting(true);
		await lifecycle(true);
		await planning(true);
		const cookies = await page.context().cookies();
		if (!cookies.length) throw Error();
		writeFileSync(
			process.argv[3] + "/.secrets/test-session",
			JSON.stringify(cookies),
			{ mode: 0o600, flag: "wx" },
		);
	} else {
		const cookies = JSON.parse(
			readFileSync(process.argv[3] + "/.secrets/test-session", "utf8"),
		);
		await page.context().addCookies(cookies);
		await page.goto("/clients");
		await expect(page.getByLabel("Email")).toBeVisible();
		await login(owner.password);
		await page.getByText(/Couldn’t sign in/).waitFor();
		const password = crypto.randomUUID();
		await button("Forgot password?");
		await page.getByLabel("Email").fill(owner.email);
		await page
			.getByLabel("Recovery code", { exact: true })
			.fill(readFileSync(".secrets/reopen", "utf8").trim());
		await page.getByLabel("New password", { exact: true }).fill(password);
		await page.getByLabel("Confirm new password").fill(password);
		await button("Reset password");
		await button("Return to sign in");
		await login(password);
		await page.getByRole("navigation", { name: "Workspace" }).waitFor();
		if (process.env.ERASED_WEARER) {
			for (const id of [process.env.ERASED_WEARER, process.env.ERASED_CONTACT]) {
				await page.goto("/clients?wearer=" + id);
				await expect(page.getByRole("heading", { name: "Couldn’t open this wearer." })).toBeVisible();
			}
			expect((await page.request.get("/api/attachments/" + process.env.ERASED_WEARER_PHOTO)).status()).toBe(404);
			await page.goto("/clients");
			await expect(page.getByRole("option", { name: /Retained wearer test/ })).toBeVisible();
			await expect(page.getByRole("option", { name: /Erase wearer test|Erase contact test/ })).toHaveCount(0);
		}
		await planning(false);
		await page.getByRole("navigation").getByText("Clients").click();
		await page.getByRole("option", { name: /Priya/ }).click();
		const img = page.getByAltText("Private reference for Priya");
		// Both the pre-upgrade portrait and the item-linked reference survived.
		await expect(img).toHaveCount(2);
		for (const photo of await img.all()) {
			await photo.scrollIntoViewIfNeeded();
			await expect
				.poll(() => photo.evaluate((el) => el.naturalWidth))
				.toBe(1024);
		}
		await page.getByRole("link", { name: /Churidar for Priya/ }).click();
		await expect(
			page.getByText("Placed on hold: Waiting for cloth"),
		).toBeVisible();
		// The extra price history can push a lazily loaded photo off screen.
		await page.locator(".job-sheet .client-photos").scrollIntoViewIfNeeded();
		await expect(img).toHaveCount(1);
		await expect.poll(() => img.evaluate((el) => el.naturalWidth)).toBe(1024);
		const agreement = page
			.locator(".quote-history")
			.filter({ hasText: "Festival price" });
		await agreement.locator("summary").click();
		for (const amount of ["₹750", "₹50", "₹700", "₹675"])
			await expect(agreement).toContainText(amount);
		const addition = page
			.locator(".quote-history")
			.filter({ hasText: "Piping" });
		await addition.locator("summary").click();
		await expect(addition).toContainText("1.125 metre × ₹100.25");
		await expect(addition).toContainText("₹112.78");
		await expect(
			page.getByRole("button", { name: "Edit estimate" }),
		).toBeVisible();
		await page.getByRole("link", { name: "Wearer profile" }).click();
		await button("Clients");
		await page
			.getByRole("option", { name: /Contact and wearer/i })
			.first()
			.click();
		await expect(
			page.getByRole("heading", { name: "For Meena" }),
		).toBeVisible();
		await expect(page.locator(".client-photos img")).toHaveCount(0);
		const familyOrder = page.getByRole("link", { name: /Saree blouse/ });
		await expect(familyOrder).not.toContainText("Kurti");
		await expect(familyOrder).toContainText("Agreed ₹1,200");
		await familyOrder.click();
		await page.locator(".pieces [data-piece='0']").click();
		await page.locator(".quote-history summary").click();
		await expect(page.locator(".quote-history")).toContainText("Replaced");
		await expect(page.locator(".quote-history")).toContainText("₹600");
		await expect(page.getByText("Order · Agreed ₹2,200")).toBeVisible();
		await expect(page.locator(".money-balance")).toHaveText("₹1,700 due");
		await property(process.argv[2] === "source");
		await compareCopy();
		await page.locator(".pieces [data-piece='0']").click();
		await page.locator(".money-history summary").click();
		await expect(page.locator(".money-history li")).toHaveCount(4);
		await expect(page.locator(".money-history li").first()).toContainText(
			"Credit typo",
		);
		await expect(page.locator(".money-history li").first()).toContainText(
			"Correction to",
		);
		await expect(page.getByRole("heading", { name: /4 pieces/ })).toBeVisible();
		await page.getByRole("button", { name: /Straight pant.*Set 1/ }).click();
		await expect(
			page.getByRole("button", { name: "Resume work", exact: true }),
		).toBeVisible();
		await expect(
			page
				.locator(".order-events")
				.getByText("Placed on hold: Waiting for lining", { exact: true }),
		).toHaveCount(2);
		await expect(page.locator(".property .client-photos")).toHaveCount(1);
		await expect(
			page.locator(".job-sheet > section:not(.property) .client-photos"),
		).toHaveCount(0);
		await page.locator(".quote-history summary").click();
		await expect(page.locator(".quote-history")).toContainText("₹350");
		await cutHistory(false);
		await fitting(false);
		await lifecycle(false);
		await button("Orders");
		await button("Usual rates");
		await expect(page.locator(".rate-list")).toContainText("Cotton blouse");
		await expect(page.locator(".rate-list")).toContainText("₹600");
		await button("Orders");
		await button("Drafts");
		await page.getByRole("link", { name: /Work not chosen.*Open draft/ }).click();
		await expect(page.getByText("Unassigned draft")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Edit draft" }),
		).toBeVisible();
		console.log(
			"Restored app: old cookie and password denied, owner recovered, private photo belongs only to Priya",
		);
	}
} catch (error) {
	const line = error.stack?.match(
		/(?:manual-cut.ts|reopen-restore.mjs):(\d+)/,
	)?.[0];
	throw Error("Isolated owner access check failed at step " + line);
} finally {
	await browser.close();
}
