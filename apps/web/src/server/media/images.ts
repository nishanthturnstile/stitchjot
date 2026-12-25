import sharp from "sharp";
import { createHash } from "node:crypto";
export const digest = (data: Uint8Array) =>
	createHash("sha256").update(data).digest("hex");
export const maxInput = 10 * 1024 * 1024;
export async function sanitise(input: Uint8Array, mime: string) {
	if (!input.length || input.length > maxInput) return;
	try {
		const image = sharp(input, {
			limitInputPixels: 25_000_000,
			failOn: "warning",
		});
		const meta = await image.metadata();
		if (
			!["jpeg", "png", "webp"].includes(meta.format) ||
			mime !== "image/" + meta.format ||
			(meta.pages ?? 1) !== 1 ||
			meta.width * meta.height > 25_000_000
		)
			return;
		// Reject APNG even on libvips builds that expose just its first frame.
		if (meta.format === "png") {
			const b = Buffer.from(input);
			for (
				let offset = 8;
				offset + 8 <= b.length;
				offset += 12 + b.readUInt32BE(offset)
			) {
				if (b.toString("ascii", offset + 4, offset + 8) === "acTL") return;
			}
		}
		const { data, info } = await image
			.autoOrient()
			.resize({
				width: 2048,
				height: 2048,
				fit: "inside",
				withoutEnlargement: true,
			})
			.webp({ quality: 82 })
			.toBuffer({ resolveWithObject: true });
		if (data.length > 2 * 1024 * 1024) return;
		return {
			data,
			width: info.width,
			height: info.height,
			checksum: digest(data),
			bytes: data.length,
		};
	} catch {
		return;
	}
}
