import { expect, type Page } from "@playwright/test";
import { fields } from "../src/features/measurements/dictionary.ts";

export const cutButton = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true }).click();

export async function preparePant(page: Page, length = "940") {
	const click = (name: string) => cutButton(page, name);
	const book = page.getByRole("dialog");
	await click("Prepare measurements");
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("combobox", { name: "Closure", exact: true })
		.selectOption("Waistband");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Display unit").selectOption("mm");
	for (const [label, number] of [
		["Finished side length", length],
		["Finished leg opening round", "400"],
		["Finished knee round", "400"],
		["Agreed vertical rise ease", "20"],
		["Agreed through-crotch ease", "30"],
	] as const) {
		await book.getByLabel(label, { exact: true }).fill(number);
	}
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await click("Record missing or stale readings");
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
	const paths = fields("Straight pant").filter((f) => values[f.id]);
	const chooser = book.getByLabel("Body reading");
	const available = await chooser
		.locator("option")
		.evaluateAll((items) =>
			items.map((option) => (option as HTMLOptionElement).value),
		);
	const toTake = paths.filter((f) => available.includes(f.key));
	for (const [index, f] of toTake.entries()) {
		await chooser.selectOption(f.key);
		if (f.level) {
			const mark = book.getByLabel(/Marked level/);
			if (await mark.isEditable())
				await mark.fill(f.id === "thigh_round" ? "Thigh mark" : "Waist tie");
		}
		await book.getByLabel("Reading 1").fill(values[f.id]!);
		await click("Independent repeat");
		await book.getByLabel("Reading 2").fill(values[f.id]!);
		await click(
			index + 1 === toTake.length ? "Save sitting" : "Keep and choose another",
		);
	}
	await expect(book).toContainText("Readings saved");
	for (const f of paths) {
		const clear = book.getByRole("button", {
			name: "Clear " + f.label,
			exact: true,
		});
		if (await clear.count()) continue;
		await book
			.getByRole("button", { name: "Use reading · " + f.label, exact: true })
			.or(
				book.getByRole("button", {
					name: "Reconfirm and use · " + f.label,
					exact: true,
				}),
			)
			.click();
	}
	await expect(book).toContainText("Measurements complete");
	await click("Save preparation");
	await expect(book).toContainText("Saved result · Measurements complete");
	await click("Close");
}

export async function receiveCutCloth(
	page: Page,
	tag: string,
	suitable = true,
	received?: string,
) {
	const click = (name: string) => cutButton(page, name);
	await click("Receive article");
	await page.getByLabel("Article type").selectOption("Cloth");
	const owner = page.getByRole("combobox", { name: "Article owner" });
	const meena = owner.getByRole("option", { name: /^Meena \(contact\)/ });
	await owner.selectOption((await meena.getAttribute("value"))!);
	await page.getByLabel("Article tag").fill(tag);
	await page.getByLabel("Condition at receipt").fill("Intact");
	if (received) await page.getByLabel("Received date").fill(received);
	await click("Save receipt");
	await page
		.getByRole("article", { name: tag, exact: true })
		.getByRole("button", { name: "Check material" })
		.click();
	await page
		.getByText("Usable dimensions and cloth checks", { exact: true })
		.click();
	await page.getByLabel("Unit for length and width").selectOption("cm");
	await page.getByLabel("Usable length").fill("190");
	await page.getByLabel("Usable width").fill(suitable ? "120" : "40");
	await page.getByLabel("Direction or nap").fill("One way");
	await page.getByLabel("Border").fill("None");
	await page.getByLabel("Shrinkage or pre-wash decision").fill("Washed");
	await page
		.getByLabel("Tailor’s assessment")
		.selectOption(suitable ? "Suitable" : "Too narrow");
	if (!suitable)
		await page.getByLabel("Reason for assessment").fill("Needs 90 cm");
	await click("Save assessment");
	await expect(
		page.getByRole("article", { name: tag, exact: true }),
	).toContainText(suitable ? "Suitable" : "Too narrow");
}

export async function fillActualCut(page: Page, tag: string, recut = false) {
	const book = page.getByRole("dialog");
	await selectCutMaterial(page, tag);
	await book
		.getByRole("combobox", { name: "Material choice" })
		.selectOption("Agreed cloth");
	if (recut) {
		await book.getByLabel("Reason for re-cut").fill("Replace the damaged leg");
		await book.getByLabel("Extra cloth length").fill("½″");
		await book.getByLabel("Extra cloth unit").selectOption("in");
	}
	await book
		.getByLabel("Marking checks")
		.fill(
			recut
				? "Checked the replacement leg and grain"
				: "Checked the waist, both legs and grain",
		);
	await book
		.getByRole("checkbox", { name: /I verified my own markings/ })
		.check();
	await book.getByRole("checkbox", { name: /All required supplies/ }).check();
}

export async function revisePantLength(page: Page, length: string) {
	const click = (name: string) => cutButton(page, name);
	const book = page.getByRole("dialog");
	await click("Prepare measurements");
	await book.getByText(/^Design dimensions ·/).click();
	await book.getByLabel("Finished side length").fill(length);
	await book.getByText("Construction and changes", { exact: true }).click();
	await book
		.getByRole("checkbox", { name: /I reviewed these construction/ })
		.check();
	await click("Save preparation");
	await expect(book).toContainText("Measurements complete");
	await click("Close");
}

export async function selectCutMaterial(page: Page, tag: string) {
	const book = page.getByRole("dialog");
	await expect(book).toContainText(tag);
	const select = book.getByRole("combobox", { name: "Actual cloth" });
	const option = select
		.locator("option")
		.filter({ hasText: new RegExp("^" + tag + " ·") });
	await select.selectOption((await option.getAttribute("value"))!);
}
