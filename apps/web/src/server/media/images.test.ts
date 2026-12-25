import { test, expect } from "vitest";
import sharp from "sharp";
import { sanitise, maxInput } from "./images";
const image = (width = 60, height = 40) =>
	sharp({ create: { width, height, channels: 3, background: "navy" } });
test("C11 refuse malformed, disguised, multi-frame and excessive inputs", async () => {
	const png = await image().png().toBuffer();
	expect(await sanitise(png, "image/jpeg")).toBeUndefined();
	expect(
		await sanitise(Buffer.from("not a JPEG"), "image/jpeg"),
	).toBeUndefined();
	expect(
		await sanitise(await image().gif().toBuffer(), "image/gif"),
	).toBeUndefined();
	const animated = await sharp(Buffer.alloc(4 * 8 * 3).fill(255, 48), {
		raw: { width: 4, height: 8, channels: 3, pageHeight: 4 },
	})
		.webp({ delay: [100, 100] })
		.toBuffer();
	expect((await sharp(animated).metadata()).pages).toBe(2);
	expect(await sanitise(animated, "image/webp")).toBeUndefined();
	expect(
		await sanitise(Buffer.alloc(maxInput + 1), "image/png"),
	).toBeUndefined();
	expect(
		await sanitise(await image(5001, 5000).jpeg().toBuffer(), "image/jpeg"),
	).toBeUndefined();
	expect(
		await sanitise(await image(5000, 5000).jpeg().toBuffer(), "image/jpeg"),
	).toMatchObject({ width: 2048, height: 2048 });
});
test("C12 orient, limit, strip and re-encode allowed formats", async () => {
	for (const format of ["jpeg", "png", "webp"] as const) {
		const raw = await image(2400, 1200)
			.withMetadata({ orientation: 6 })
			.toFormat(format)
			.toBuffer();
		const out = await sanitise(raw, "image/" + format);
		expect(out).toMatchObject({ width: 1024, height: 2048 });
		expect(out!.bytes).toBeLessThanOrEqual(2097152);
		const meta = await sharp(out!.data).metadata();
		expect(meta.format).toBe("webp");
		expect(meta.exif ?? meta.xmp ?? meta.iptc).toBeUndefined();
	}
});
test("C11 enforce the stored limit independently from the input limit", async () => {
	// Deterministic high entropy pixels remain large after WebP compression.
	const data = Buffer.alloc(2048 * 2048 * 3);
	let seed = 11;
	for (let i = 0; i < data.length; i++) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		data[i] = seed >>> 24;
	}
	const source = await sharp(data, {
		raw: { width: 2048, height: 2048, channels: 3 },
	})
		.jpeg({ quality: 95 })
		.toBuffer();
	expect(source.length).toBeLessThan(maxInput);
	expect(
		(await sharp(source).webp({ quality: 82 }).toBuffer()).length,
	).toBeGreaterThan(2097152);
	expect(await sanitise(source, "image/jpeg")).toBeUndefined();
});
