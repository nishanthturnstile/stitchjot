import { test, expect } from "@playwright/test";
import { login } from "./login";
import { execFileSync } from "node:child_process";
test("database interruption keeps the open edit", async ({ page, request }) => {
	test.skip(
		!process.env.SJ_DISPOSABLE ||
			!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation"),
		"Only stop an explicitly disposable project",
	);
	await login(page);
	const target = (await page.getByRole("radio", { name: /Inches/ }).isChecked())
		? "Centimetres"
		: "Inches";
	await page.locator("label").filter({ hasText: target }).click();
	try {
		execFileSync("docker", ["compose", "stop", "db"]);
		expect((await request.get("/health/live")).status()).toBe(200);
		expect((await request.get("/health/ready")).status()).toBe(503);
		await page.getByText("Save", { exact: true }).click();
		await expect(page.getByText("Save not confirmed")).toBeVisible({
			timeout: 10000,
		});
	} finally {
		execFileSync("docker", ["compose", "start", "db"]);
	}
	await expect
		.poll(async () => (await request.get("/health/ready")).status(), {
			timeout: 10000,
		})
		.toBe(200);
	await page.getByText("Retry save").click();
	await expect(page.locator("div[role=status]")).toHaveText("Saved");
	await page.reload();
	await expect(page.locator("div[role=status]")).toHaveText("Saved: " + target);
});
