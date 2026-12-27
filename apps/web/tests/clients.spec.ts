import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { waitForMedia } from "./media";
test.use({ trace: "off", screenshot: "off", video: "off" });
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
async function register(page: Page) {
	await page.goto("/sign-up");
	await page.getByLabel("Email").fill(crypto.randomUUID() + "@example.test");
	await page.getByLabel("Password").fill(crypto.randomUUID());
	await page.getByRole("button", { name: "Create account" }).click();
	await page.getByLabel("Your name").fill("Test tailor");
	await page.getByLabel("Studio or shop name").fill("Test studio");
	await page.getByText("Continue", { exact: true }).click();
	await page.getByRole("radio", { name: /Inches/ }).click();
	await page.getByText("Open dashboard").click();
	await page.getByRole("navigation").getByRole("link", { name: "Clients", exact: true }).click();
	await expect(page.getByText("New client")).toBeVisible();
}
const click = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();
async function family(page: Page) {
	await click(page, "New client");
	await click(page, "Save contact");
	await expect(
		page.getByText("Check these details:", { exact: false }),
	).toBeFocused();
	const firstError = page.getByRole("link", { name: "Name: Enter a name." });
	await expect(firstError).toBeVisible();
	expect(
		await firstError.evaluate((link) => link.clientHeight),
	).toBeGreaterThanOrEqual(48);
	await firstError.click();
	await expect(page.getByLabel("Name (required)")).toBeFocused();
	await page.getByLabel("Name (required)").fill("Meena");
	await page.getByLabel("Phone (required)").fill("555 4321");
	await page.getByLabel("Preferences").fill("Meena only");
	await click(page, "Save contact");
	await expect(page.getByRole("heading", { name: "For Meena" })).toBeVisible();
	await click(page, "Add wearer");
	await page.getByLabel("Name (required)").fill("Priya");
	await click(page, "Save wearer");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeVisible();
	await expect(page.getByText(/Meena only/)).toHaveCount(0);
}
test("C02–08: family search, keyboard, stale edit, archive and restore", async ({
	page,
	context,
}) => {
	await page.setViewportSize({ width: 320, height: 710 });
	await register(page);
	await family(page);
	await page.reload();
	await click(page, "Clients");
	const search = page.getByRole("combobox");
	await search.fill("43 21");
	await expect(page.getByRole("option")).toHaveCount(2);
	await search.press("ArrowDown");
	await search.press("ArrowDown");
	await search.press("Enter");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeVisible();
	expect(page.url()).not.toContain("4321");
	const other = await context.newPage();
	await other.goto(page.url());
	await click(page, "Edit contact");
	await click(other, "Edit contact");
	await other.getByLabel("Address").fill("Latest");
	await click(other, "Save contact");
	await expect(other.getByText("Latest", { exact: true })).toBeVisible();
	await page.getByLabel("Address").fill("Local draft");
	await click(page, "Save contact");
	await expect(page.getByText("Saved: Latest")).toBeVisible();
	await expect(page.getByLabel("Address")).toHaveValue("Local draft");
	await click(page, "Confirm new changes");
	await expect(page.getByText("Local draft", { exact: true })).toBeVisible();
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeVisible();
	await click(page, "Archive contact");
	await click(page, "Archive contact");
	await expect(page.getByRole("option")).toHaveCount(2);
	await click(page, "Active");
	await expect(page.getByRole("option")).toHaveCount(0);
	await click(page, "Archived");
	await search.fill("priy");
	await page.getByRole("option", { name: /Priya/ }).click();
	await click(page, "Restore contact");
	await click(page, "Restore to Clients");
	await expect(page.getByRole("option")).toHaveCount(2);
	for (const width of [320, 390, 744, 820, 1440]) {
		await page.setViewportSize({ width, height: 850 });
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(width);
	}
	await page.setViewportSize({ width: 320, height: 710 });
	await page.addStyleTag({ content: "html{font-size:200%}" });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
		320,
	);
	await page.emulateMedia({ forcedColors: "active" });
	await search.focus();
	await expect(search).toBeFocused();
	expect(
		await search.evaluate((el) => getComputedStyle(el).outlineStyle),
	).not.toBe("none");
});
test("C09–15: private photo, denied reads and lost acknowledgement", async ({
	page,
	browser,
	request,
}) => {
	await register(page);
	await family(page);
	const buffer = await sharp({
		create: { width: 80, height: 60, channels: 3, background: "navy" },
	})
		.jpeg()
		.toBuffer();
	const id = new URL(page.url()).searchParams.get("wearer");
	const cmd = {
		op: "photo",
		id,
		command: crypto.randomUUID(),
		version: 1,
		capture: true,
		digest: createHash("sha256").update(buffer).digest("hex"),
	};
	const post = (payload: unknown) =>
		page.request.post("/api/attachments", {
			data: buffer,
			headers: {
				"Content-Type": "image/jpeg",
				"x-photo": JSON.stringify(payload),
				Origin: new URL(page.url()).origin,
			},
		});
	expect((await post({ ...cmd, capture: false })).status()).toBe(400);
	expect(
		(
			await page.request.post("/api/attachments", {
				headers: { Origin: "https://invalid.example" },
			})
		).status(),
	).toBe(403);
	expect(
		(
			await request.post("/api/attachments", {
				headers: { Origin: new URL(page.url()).origin },
			})
		).status(),
	).toBe(401);
	expect(
		(await (await post({ ...cmd, id: crypto.randomUUID() })).json()).status,
	).toBe("blocked");
	await click(page, "Add photo");
	await expect(page.getByText("Contact: Meena", { exact: true })).toBeVisible();
	await expect(page.locator('input[type="file"]')).toHaveCount(0);
	await page.getByRole("checkbox").click();
	await page
		.locator('input[type="file"]')
		.setInputFiles({ name: "synthetic.jpg", mimeType: "image/jpeg", buffer });
	await page.route(
		"**/api/attachments",
		async (route) => {
			const upstream = await route.fetch({ postData: buffer });
			expect((await upstream.json()).status).toBe("saved");
			await route.abort();
		},
		{ times: 1 },
	);
	const download = page.waitForResponse(
		(r) =>
			r.request().method() === "GET" && r.url().includes("/api/attachments/"),
	);
	await click(page, "Save photo");
	await click(page, "Check and retry");
	const img = page.getByAltText("Private reference for Priya");
	await expect(img).toHaveCount(1);
	await expect
		.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth))
		.toBe(80);
	const url = (await download).url();
	expect(await img.getAttribute("src")).toMatch(/^blob:/);
	expect((await request.get(url)).status()).toBe(401);
	const other = await browser.newPage();
	await register(other);
	expect((await other.request.get(url)).status()).toBe(404);
	await other.goto(page.url());
	await expect(other.getByText(/Couldn’t open this wearer/)).toBeVisible();
	await expect(other.getByText(/For Priya/)).toHaveCount(0);
	await other.close();
	const file = await page.request.get(url);
	expect(file.headers()["cache-control"]).toContain("no-store");
	expect((await sharp(await file.body()).metadata()).exif).toBeUndefined();
	await page.reload();
	await expect(img).toHaveCount(1);
	await click(page, "Archive contact");
	await click(page, "Archive contact");
	await page.getByRole("option", { name: /Priya/ }).click();
	await expect(img).toHaveCount(1);
	await click(page, "Restore contact");
	await click(page, "Restore to Clients");
	const reopened = page.waitForResponse((r) => r.url() === url);
	await page.getByRole("option", { name: /Priya/ }).click();
	expect((await reopened).status()).toBe(200);
	await expect(img).toHaveCount(1);
	await click(page, "Edit wearer");
	await page.getByRole("checkbox").click();
	await click(page, "Save wearer");
	await expect(page.getByText("Photos are blocked for minors.")).toBeVisible();
	expect((await page.request.get(url)).status()).toBe(404);
	expect((await (await post({ ...cmd, version: 2 })).json()).status).toBe(
		"blocked",
	);
});
test("C17: media failure does not prevent a wearer save", async ({
	page,
	request,
}) => {
	test.setTimeout(60000);
	test.skip(
		!process.env.SJ_DISPOSABLE ||
			!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation-"),
		"Disposable stacks only",
	);
	await register(page);
	try {
		execFileSync("docker", ["compose", "stop", "media"]);
		expect((await request.get("/health/ready")).status()).toBe(200);
		await family(page);
		await page.reload();
		await expect(
			page.getByRole("heading", { name: "For Priya" }),
		).toBeVisible();
		await click(page, "Add photo");
		await page.getByRole("checkbox").click();
		await page.locator('input[type="file"]').setInputFiles({
			name: "synthetic.png",
			mimeType: "image/png",
			buffer: await sharp({
				create: { width: 8, height: 8, channels: 3, background: "navy" },
			})
				.png()
				.toBuffer(),
		});
		await click(page, "Save photo");
		await expect(
			page.getByText(/Wearer saved. Photo save not confirmed/),
		).toBeVisible({ timeout: 20000 });
		await expect(page.locator(".client-feedback")).toHaveText(
			/Reference: [a-f0-9-]{36}/,
		);
		await click(page, "Stop attempt");
		await expect(page.getByText("No reference photos.")).toBeVisible();
		await page.getByRole("navigation").getByText("Settings").click();
		await page.getByRole("radio", { name: /Centimetres/ }).click();
		await click(page, "Save");
		await expect(page.locator("div[role=status]")).toHaveText("Saved");
		await page.reload();
		await expect(page.getByText("Saved: Centimetres")).toBeVisible();
	} finally {
		execFileSync("docker", ["compose", "start", "media"]);
		await waitForMedia();
	}
});

test("C08, C23: an interrupted contact create reconciles after reload without persisting details", async ({
	page,
}) => {
	await register(page);
	await click(page, "New client");
	await page.getByLabel("Name (required)").fill("Meena");
	await page.getByLabel("Phone (required)").fill("555 4321");
	let sent = 0;
	await page.route("**/_serverFn/**", async (r) => {
		if (r.request().postData()?.includes("Meena")) {
			sent++;
			await r.fetch();
			await r.abort();
		} else await r.continue();
	});
	await click(page, "Save contact");
	await expect(page.getByText(/Save not confirmed/)).toBeVisible();
	expect(
		await page.evaluate(() =>
			JSON.stringify([
				sessionStorage,
				localStorage,
				location.href,
				document.title,
			]).includes("Meena"),
		),
	).toBe(false);
	page.on("dialog", (d) => d.accept());
	await page.reload();
	await click(page, "Check previous save");
	await expect(page.getByRole("heading", { name: "For Meena" })).toBeVisible();
	expect(sent).toBe(1);
	await click(page, "Sign out");
	await expect(page.getByLabel("Password")).toBeVisible();
	await page.goBack();
	await expect(page.getByLabel("Password")).toBeVisible();
	await expect(page.getByText(/For Meena/)).toHaveCount(0);
	expect(
		await page.evaluate(() => sessionStorage.getItem("pending-client")),
	).toBeNull();
});

test("C14: real put followed by receipt rollback, cleanup and exactly one retry", async ({
	page,
}) => {
	test.setTimeout(60000);
	test.skip(
		!process.env.SJ_DISPOSABLE ||
			!process.env.COMPOSE_PROJECT_NAME?.startsWith("sjfoundation-t005-"),
		"Dedicated T005 disposable project only",
	);
	const sql = (query: string) =>
		execFileSync(
			"docker",
			[
				"compose",
				"exec",
				"-T",
				"db",
				"psql",
				"-X",
				"-U",
				"postgres",
				"-d",
				"stitch",
				"-Atq",
				"-v",
				"ON_ERROR_STOP=1",
			],
			{ input: query, encoding: "utf8" },
		).trim();
	const objects = () =>
		Number(
			execFileSync(
				"docker",
				[
					"compose",
					"run",
					"--rm",
					"--no-deps",
					"-T",
					"storage",
					"bun",
					"--eval",
					`import {storage,Bucket} from "./src/server/media/client.ts";import {ListObjectsV2Command} from "@aws-sdk/client-s3"; const s=storage();console.log((await s.send(new ListObjectsV2Command({Bucket}))).Contents?.length??0);s.destroy()`,
				],
				{ encoding: "utf8" },
			).trim(),
		);
	await register(page);
	await family(page);
	// The S3 listener may accept LIST before the writable volume is ready.
	const probe = (...args: string[]) =>
		execFileSync(
			"docker",
			["compose", "run", "--rm", "--no-deps", "-T", "storage", ...args],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		).trim();
	await expect
		.poll(
			() => {
				try {
					const ref = probe();
					return probe("bun", "src/server/media/check.ts", ref);
				} catch {
					return "Storage starting";
				}
			},
			{ timeout: 30000 },
		)
		.toBe("Verified and deleted");
	const before = objects();
	const receipts = () =>
		Number(sql("select count(*) from receipt where operation='client:photo'"));
	const old = receipts();
	await click(page, "Add photo");
	await page.getByRole("checkbox").click();
	await page.locator('input[type="file"]').setInputFiles({
		name: "fixture.png",
		mimeType: "image/png",
		buffer: await sharp({
			create: { width: 32, height: 32, channels: 3, background: "navy" },
		})
			.png()
			.toBuffer(),
	});
	// Sequence increments survive a rollback, proving we reached the receipt.
	sql(`create sequence photo_fault_calls;
 grant usage on sequence photo_fault_calls to stitch_app;
 create function fail_photo() returns trigger language plpgsql as $$ begin perform nextval('photo_fault_calls'); raise exception 'synthetic receipt fault'; end $$;
 create trigger fail_photo before insert on receipt for each row when (new.operation='client:photo') execute function fail_photo();`);
	try {
		await click(page, "Save photo");
		await expect(page.getByText(/Photo save not confirmed/)).toBeVisible({
			timeout: 15000,
		});
		expect(sql("select is_called from photo_fault_calls")).toBe("t");
		const reference = (
			await page.locator(".client-feedback").innerText()
		).match(/Reference: ([a-f0-9-]{36})/)?.[1];
		expect(reference).toBeTruthy();
		const logs = execFileSync(
			"docker",
			["compose", "logs", "--no-log-prefix", "app"],
			{ encoding: "utf8" },
		);
		expect(logs.includes('"requestId":"' + reference + '"')).toBe(true);
		expect(receipts()).toBe(old);
		await expect.poll(objects, { timeout: 12000 }).toBe(before);
	} finally {
		sql(
			"drop trigger fail_photo on receipt; drop function fail_photo(); drop sequence photo_fault_calls",
		);
	}
	await click(page, "Check and retry");
	await expect(page.getByAltText("Private reference for Priya")).toHaveCount(1);
	expect(receipts()).toBe(old + 1);
	expect(objects()).toBe(before + 1);
});

async function selectPhoto(page: Page) {
	await click(page, "Add photo");
	await page.getByRole("checkbox").click();
	const picker = page.locator('input[type="file"]');
	await expect(picker).toBeEnabled();
	const buffer = await sharp({
		create: { width: 16, height: 12, channels: 3, background: "navy" },
	})
		.png()
		.toBuffer();
	await picker.setInputFiles({
		name: "synthetic.png",
		mimeType: "image/png",
		buffer,
	});
	await expect(page.getByAltText("Unsaved reference preview")).toBeVisible();
	return buffer;
}
test("C24 close an open camera and clear its preview when another tab flags a minor", async ({
	page,
	context,
}) => {
	await register(page);
	await family(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await click(other, "Edit wearer");
	await selectPhoto(page);
	const preview = await page
		.getByAltText("Unsaved reference preview")
		.getAttribute("src");
	await other.getByRole("checkbox").click();
	await click(other, "Save wearer");
	await expect(page.getByText("Photos are blocked for minors.")).toBeVisible();
	await expect(page.locator("input[type=file]")).toHaveCount(0);
	await expect(page.getByAltText("Unsaved reference preview")).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Add photo" })).toHaveCount(0);
	expect(
		await page.evaluate(
			async (url) =>
				fetch(url).then(
					() => true,
					() => false,
				),
			preview!,
		),
	).toBe(false);
});
test("C25 eligible conflict retains the photo, requires fresh permission and uses a new command", async ({
	page,
	context,
}) => {
	await register(page);
	await family(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await click(other, "Edit wearer");
	await other.getByLabel("Preferences").fill("Changed elsewhere");
	await selectPhoto(page);
	const preview = page.getByAltText("Unsaved reference preview");
	const src = await preview.getAttribute("src");
	const commands: string[] = [];
	await page.route("**/api/attachments", async (route) => {
		const q = JSON.parse(route.request().headers()["x-photo"]!);
		commands.push(q.command);
		if (commands.length === 1) {
			await click(other, "Save wearer");
			await expect(
				other.getByText(/Preferences: Changed elsewhere/),
			).toBeVisible();
		}
		await route.continue();
	});
	await click(page, "Save photo");
	await expect(page.getByText(/Wearer details changed/)).toBeVisible();
	await expect(preview).toHaveAttribute("src", src!);
	await expect(page.getByRole("checkbox")).not.toBeChecked();
	await expect(page.getByRole("button", { name: "Save photo" })).toBeDisabled();
	await page.getByRole("checkbox").click();
	await click(page, "Save photo");
	await expect(page.getByAltText("Private reference for Priya")).toHaveCount(1);
	expect(new Set(commands).size).toBe(2);
});
test("C26 an unrecognised JSON gateway error after commit preserves the upload receipt", async ({
	page,
}) => {
	await register(page);
	await family(page);
	const buffer = await selectPhoto(page);
	let command = "",
		count = 0;
	await page.route("**/api/attachments", async (route) => {
		count++;
		command = JSON.parse(route.request().headers()["x-photo"]!).command;
		// WebKit need not expose a file-backed request body to route.fetch.
		// Forward the actual selected bytes with the original digest and command.
		const upstream = await route.fetch({ postData: buffer });
		expect((await upstream.json()).status).toBe("saved");
		await route.fulfill({ status: 502, json: { message: "gateway timeout" } });
	});
	await click(page, "Save photo");
	await expect(page.getByText(/Photo save not confirmed/)).toBeVisible();
	expect(
		await page.evaluate(() => sessionStorage.getItem("pending-client")),
	).toBe(command);
	await click(page, "Check and retry");
	await expect(page.getByAltText("Private reference for Priya")).toHaveCount(1);
	expect(count).toBe(1);
	expect(
		await page.evaluate(() => sessionStorage.getItem("pending-client")),
	).toBeNull();
});
test("C27 a blocked response clears the file even before another tab refreshes", async ({
	page,
}) => {
	await register(page);
	await family(page);
	await selectPhoto(page);
	await page.route("**/api/attachments", (r) =>
		r.fulfill({ json: { status: "blocked" } }),
	);
	await click(page, "Save photo");
	await expect(page.getByText(/Photo capture stopped/)).toBeVisible();
	await expect(page.locator('input[type="file"]')).toHaveCount(0);
	await expect(page.getByAltText("Unsaved reference preview")).toHaveCount(0);
});
test("C28 browse whole families a page at a time, reset search and filter", async ({
	page,
}) => {
	test.setTimeout(60000);
	await register(page);
	await family(page);
	await click(page, "Clients");
	for (let i = 0; i < 20; i++) {
		await click(page, "New client");
		await page.getByLabel("Name (required)").fill("A test " + i);
		await page.getByLabel("Phone (required)").fill("555 4321");
		await click(page, "Save contact");
		await expect(
			page.getByRole("heading", { name: "For A test " + i, exact: true }),
		).toBeVisible();
		await click(page, "Clients");
	}
	await expect(page.getByRole("option")).toHaveCount(20);
	await click(page, "Next");
	await expect(page.getByRole("option")).toHaveCount(2);
	await expect(page.getByRole("option", { name: /Priya/ })).toBeVisible();
	await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
	await click(page, "Previous");
	await expect(page.getByRole("option")).toHaveCount(20);
	await click(page, "Next");
	await page.getByRole("combobox").fill("Priya");
	await expect(page.getByRole("option")).toHaveCount(2);
	await expect(page.getByRole("button", { name: "Previous" })).toHaveCount(0);
	await click(page, "Archived");
	await expect(page.getByRole("option")).toHaveCount(0);
});

test("C29: the directory, wearer and task each own the screen; return keeps the search", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1513, height: 900 });
	await register(page);
	await expect(page.getByText("No clients yet.")).toBeVisible();
	await family(page);
	await click(page, "Clients");
	const search = page.getByRole("combobox");
	await search.fill("not a match");
	await expect(page.getByText("No matching clients.")).toBeVisible();
	await click(page, "Clear search");
	await expect(search).toHaveValue("");
	await search.fill("4321");
	const priya = page.getByRole("option", { name: /Priya/ });
	await expect(priya).toBeVisible();
	await expect(page.getByText("Select a wearer")).toHaveCount(0);
	expect(
		await priya.evaluate(
			(row) => row.clientWidth / row.closest("main")!.clientWidth,
		),
	).toBeGreaterThan(0.95);
	await priya.click();
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeFocused();
	await expect(search).not.toBeVisible();
	await click(page, "Meena");
	await expect(page.getByText(/Meena only/)).toBeVisible();
	await click(page, "Priya");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeFocused();
	await expect(page.getByText(/Meena only/)).toHaveCount(0);
	await click(page, "Edit wearer");
	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
	await expect(search).not.toBeVisible();
	await page.getByLabel("Name (required)").fill("Draft");
	page.once("dialog", (d) => d.dismiss());
	await click(page, "Back to profile");
	await expect(page.getByLabel("Name (required)")).toHaveValue("Draft");
	page.once("dialog", (d) => d.accept());
	await page.keyboard.press("Escape");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeFocused();
	await click(page, "Clients");
	await expect(search).toHaveValue("4321");
	await expect(priya).toBeFocused();
	await priya.press("Enter");
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeFocused();
	await page.goBack();
	await expect(priya).toBeFocused();
	await expect(search).toHaveValue("4321");
});

test("C30: long names and large text fit the directory, profile and actions", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 710 });
	await register(page);
	await click(page, "New client");
	await expect(page.getByRole("navigation")).not.toBeVisible();
	const name = "A".repeat(100);
	await page.getByLabel("Name (required)").fill(name);
	await page.getByLabel("Phone (required)").fill("+123456789012345");
	await page.addStyleTag({ content: "html{font-size:200%}" });
	const fits = async () => {
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(320);
	};
	await fits();
	await click(page, "Save contact");
	await expect(
		page.getByRole("heading", { name: "For " + name }),
	).toBeVisible();
	await fits();
	for (const action of [
		"Edit contact",
		"Add wearer",
		"Add photo",
		"Archive contact",
	]) {
		await click(page, action);
		await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
		await fits();
		await click(page, "Cancel");
	}
	await click(page, "Clients");
	await expect(page.getByRole("option")).toBeVisible();
	await fits();
});

test("Back closes a client task before leaving the directory or profile", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await register(page);
	await click(page, "New client");
	await page.goBack();
	await expect(page.getByRole("button", { name: "New client" })).toBeFocused();
	await family(page);
	await click(page, "Edit wearer");
	const name = page.getByLabel("Name (required)");
	await name.fill("Unfinished");
	page.once("dialog", (dialog) => dialog.dismiss());
	await page.goBack();
	await expect(name).toBeVisible();
	await expect(name).toHaveValue("Unfinished");
	page.once("dialog", (dialog) => dialog.accept());
	await page.goBack();
	await expect(page.getByRole("heading", { name: "For Priya" })).toBeFocused();
	await page.goBack();
	await expect(page.getByRole("heading", { name: "For Meena" })).toBeVisible();
});
