// Invoked only inside the two-project rehearsal. Never write browser state
// or print the synthetic cookie, password, reset sheet or attachment.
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
	const page = await browser.newPage({ baseURL });
	const button = (name) =>
		page.getByRole("button", { name, exact: true }).click();
	async function compareCopy() {
		await button("Preview customer copy");
		const message = page.getByRole("region", { name: "Message to share" });
		await expect(message).toContainText("₹1,700 due");
		await expect(message).toContainText("Received after refunds ₹450");
		await expect(message).toContainText("Price reductions ₹50");
		await expect(message).not.toContainText(
			/Credit typo|Waiting for lining|https?:/,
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
	const owner = JSON.parse(
		readFileSync(process.argv[3] + "/.secrets/owner", "utf8"),
	);
	const login = async (password) => {
		await page.goto("/sign-in");
		await page.getByLabel("Email").fill(owner.email);
		await page.getByLabel("Password", { exact: true }).fill(password);
		await button("Sign in");
	};
	if (process.argv[2] === "source") {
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
		await compareCopy();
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
		await compareCopy();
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
			page.getByText("Placed on hold: Waiting for lining"),
		).toBeVisible();
		await expect(page.locator(".client-photos img")).toHaveCount(0);
		await page.locator(".quote-history summary").click();
		await expect(page.locator(".quote-history")).toContainText("₹350");
		await button("Orders");
		await button("Usual rates");
		await expect(page.locator(".rate-list")).toContainText("Cotton blouse");
		await expect(page.locator(".rate-list")).toContainText("₹600");
		await button("Orders");
		await button("Drafts");
		await page.getByRole("link", { name: /Open draft/ }).click();
		await expect(page.getByText("Unassigned draft")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Edit draft" }),
		).toBeVisible();
		console.log(
			"Restored app: old cookie and password denied, owner recovered, private photo belongs only to Priya",
		);
	}
} catch (error) {
	const line = error.stack?.match(/reopen-restore.mjs:(\d+)/)?.[1];
	throw Error("Isolated owner access check failed at step " + line);
} finally {
	await browser.close();
}
