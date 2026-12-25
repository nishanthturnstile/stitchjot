import { z } from "zod";

const confirmation = z.strictObject({
	status: z.literal("saved"),
	op: z.literal("photo"),
	id: z.uuid(),
	version: z.int().positive(),
});
const refusal = z.strictObject({
	status: z.enum([
		"invalid",
		"denied",
		"blocked",
		"conflict",
		"abandoned",
		"processing",
	]),
});
const failure = z.strictObject({
	status: z.literal("unavailable"),
	requestId: z.uuid(),
});

// A gateway error is not proof the transaction failed. Throw to leave the
// original command pending unless this is an application-defined reply.
export async function photoReply(response: Response) {
	if (
		response.redirected ||
		response.headers.get("content-type")?.split(";")[0] !== "application/json"
	)
		throw Error("Unconfirmed upload");
	const data: unknown = await response.json();
	if (response.status === 503) return failure.parse(data);
	if (response.status === 200)
		return z.union([confirmation, refusal]).parse(data);
	if (response.status === 400 || response.status === 413)
		return z.strictObject({ status: z.literal("invalid") }).parse(data);
	if (response.status === 401)
		return z.strictObject({ status: z.literal("denied") }).parse(data);
	throw Error("Unconfirmed upload");
}
