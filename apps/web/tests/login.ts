import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
export async function login(page: Page) {
	const owner = JSON.parse(readFileSync("../../.secrets/owner", "utf8"));
	await page.goto("/settings");
	await page.getByLabel("Email").fill(owner.email);
	await page.getByLabel("Password").fill(owner.password);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(
		page
			.getByText("Step 1 of 2")
			.or(page.getByText("Step 2 of 2"))
			.or(page.getByRole("navigation")),
	).toBeVisible();
	if (await page.getByText("Step 1 of 2").isVisible()) {
		await page.getByLabel("Your name").fill("Demo Owner");
		await page.getByLabel("Studio or shop name").fill("Demo Studio");
		await page.getByText("Continue", { exact: true }).click();
	}
	if (page.url().endsWith("/onboarding")) {
		const inches = page.getByRole("radio", { name: /Inches/ });
		if (!(await inches.isChecked())) await inches.click();
		await page.getByText("Open dashboard").click();
	}
	await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
	await page.getByRole("navigation").getByRole("link", { name: "Settings", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
}
