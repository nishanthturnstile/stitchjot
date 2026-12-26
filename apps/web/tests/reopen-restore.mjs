// Invoked only inside the two-project rehearsal. Never write browser state
// or print the synthetic cookie, password, reset sheet or attachment.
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
		await expect(img).toHaveCount(1);
		await expect(
			page.getByText("Placed on hold: Waiting for cloth"),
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
		const familyOrder = page.getByRole("link", { name: /Saree blouse × 2/ });
		await expect(familyOrder).not.toContainText("Kurti");
		await familyOrder.click();
		await expect(page.getByRole("heading", { name: /4 pieces/ })).toBeVisible();
		await page.getByRole("button", { name: /Straight pant.*Set 1/ }).click();
		await expect(
			page.getByText("Placed on hold: Waiting for lining"),
		).toBeVisible();
		await expect(page.locator(".client-photos img")).toHaveCount(0);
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
} catch {
	throw Error("Isolated owner access check failed");
} finally {
	await browser.close();
}
