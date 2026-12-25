import { expect, test, vi } from "vitest";
import { photoReply } from "./response";
import { failureReference } from "../model";
import { unavailable } from "../diagnostics.server";
test("Only application-defined photo acknowledgements settle a command", async () => {
	const saved = {
		status: "saved",
		op: "photo",
		id: crypto.randomUUID(),
		version: 1,
	};
	const parse = (data: unknown, status = 200) =>
		photoReply(Response.json(data, { status }));
	expect(await parse(saved)).toEqual(saved);
	expect(await parse({ status: "invalid" }, 413)).toEqual({
		status: "invalid",
	});
	expect(await parse({ status: "denied" }, 401)).toEqual({ status: "denied" });
	for (const reply of [
		Response.json({ message: "gateway timeout" }, { status: 502 }),
		Response.json(saved, { status: 502 }),
		Response.json({ status: "saved" }),
		Response.json({ ...saved, op: "archive" }),
		Response.json({ status: "unavailable", requestId: "private" }),
		new Response("<html/>"),
		Response.json({ status: "blocked" }, { status: 503 }),
	]) {
		await expect(photoReply(reply)).rejects.toThrow();
	}
});
test("Technical faults return the same safe ID logged without the request or exception", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		for (const op of ["save", "find", "upload", "download"] as const) {
			const result = unavailable(op, performance.now(), "database");
			expect(failureReference(result.requestId)).toBe(
				" Reference: " + result.requestId,
			);
			expect(JSON.parse(log.mock.calls.at(-1)![0])).toEqual({
				operation: "clients." + op,
				category: "database",
				requestId: result.requestId,
				result: "unavailable",
				durationMs: expect.any(Number),
			});
			expect(await photoReply(Response.json(result, { status: 503 }))).toEqual(
				result,
			);
		}
		expect(failureReference(Error("private database message"))).toBe("");
	} finally {
		log.mockRestore();
	}
});
