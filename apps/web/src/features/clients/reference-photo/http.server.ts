import { unavailable } from "../diagnostics.server";
import { z } from "zod";
import { pool } from "@/server/db";
import { download } from "@/server/media/objects";
import { journalDeniesObject } from "@/server/privacy/journal";
import { maxInput } from "@/server/media/images";
import { identify } from "../access.server";
import { run } from "../store.server";
import { photoSchema, type Result } from "../model";
import { attach, cleanup, eligible, readable } from "./photo.server";
const reply = (status: Result["status"], code = 200) =>
	Response.json(
		{ status },
		{ status: code, headers: { "Cache-Control": "private, no-store" } },
	);
function failure(
	operation: "upload" | "download",
	start: number,
	category: "media" | "capacity" | "transfer" | "database",
) {
	const result = unavailable(operation, start, category);
	return Response.json(result, {
		status: 503,
		headers: {
			"Cache-Control": "private, no-store",
			"X-Request-ID": result.requestId,
		},
	});
}
let active = 0;
export async function post(request: Request) {
	const started = performance.now();
	try {
		const user = await identify(request.headers);
		if (!user) return reply("denied", 401);
		let header: unknown;
		try {
			header = JSON.parse(request.headers.get("x-photo") ?? "null");
		} catch {
			return reply("invalid", 400);
		}
		const parsed = photoSchema.safeParse(header);
		const mime = request.headers.get("content-type") ?? "";
		if (
			!parsed.success ||
			!request.body ||
			!/^image\/(jpeg|png|webp)$/.test(mime) ||
			Number(request.headers.get("content-length")) > maxInput
		)
			return reply("invalid", 400);
		const q = parsed.data;
		const stop = await run(pool, user, false, (c) => eligible(c, q));
		if (stop && stop.status !== "saved") return Response.json(stop);
		if (active >= 2) return failure("upload", started, "capacity");
		active++;
		try {
			const reader = request.body.getReader();
			const chunks: Uint8Array[] = [];
			let size = 0;
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				size += value.length;
				if (size > maxInput) {
					await reader.cancel();
					return reply("invalid", 413);
				}
				chunks.push(value);
			}
			const result = await attach(pool, user, q, Buffer.concat(chunks), mime);
			return result.status === "unavailable"
				? Response.json(result, {
						status: 503,
						headers: { "X-Request-ID": result.requestId },
					})
				: Response.json(result);
		} finally {
			active--;
			void cleanup(pool, user).catch(() =>
				unavailable("cleanup", started, "database"),
			);
		}
	} catch {
		return failure("upload", started, "transfer");
	}
}
export async function get(request: Request, id: string) {
	const started = performance.now();
	let fetching = false;
	try {
		const user = await identify(request.headers);
		if (!user) return reply("denied", 401);
		if (!z.uuid().safeParse(id).success) return reply("missing", 404);
		const file = await run(pool, user, false, (c) => readable(c, id));
		if (!file || "status" in file) return reply("missing", 404);
		fetching = true;
		if (await journalDeniesObject(file.object)) return reply("missing", 404);
		const bytes = await download(file);
		if (await journalDeniesObject(file.object)) return reply("missing", 404);
		return new Response(new Uint8Array(bytes), {
			headers: {
				"Content-Type": "image/webp",
				"X-Content-Type-Options": "nosniff",
				"Cache-Control": "private, no-store",
			},
		});
	} catch {
		return failure("download", started, fetching ? "media" : "database");
	}
}
