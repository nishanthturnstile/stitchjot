import {
	PutObjectCommand,
	GetObjectCommand,
	DeleteObjectCommand,
	ListObjectsV2Command,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { createHash, randomBytes } from "node:crypto";
import { storage, Bucket, endpoint } from "./client";
import { z } from "zod";
const digest = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
async function denied(task: Promise<unknown>) {
	try {
		await task;
	} catch (e) {
		if (e instanceof S3ServiceException && e.$metadata.httpStatusCode === 403)
			return;
		throw e;
	}
	throw Error("Access unexpectedly allowed");
}
async function run() {
	const client = storage(),
		bad = storage(true);
	const previous = process.argv[2];
	const ref = previous
		? z
				.string()
				.regex(/^probe-[a-f0-9-]{36}:[a-f0-9]{64}$/)
				.parse(previous)
		: null;
	const Key = ref?.split(":")[0] ?? "probe-" + crypto.randomUUID();
	const object = { Bucket, Key };
	let stage = "connect";
	try {
		const bytes = randomBytes(4096);
		const expected = ref?.split(":")[1] ?? digest(bytes);
		if (!ref)
			await client.send(new PutObjectCommand({ ...object, Body: bytes }));
		stage = "verify";
		const verify = async () => {
			const result = await client.send(new GetObjectCommand(object));
			const data = await result.Body?.transformToByteArray();
			if (data?.length !== 4096 || digest(data) !== expected) throw Error();
		};
		await verify();
		stage = "anonymous";
		for (const [path, method] of [
			["?list-type=2", "GET"],
			["/" + Key, "GET"],
			["/" + Key, "PUT"],
		] as const) {
			const result = await fetch(endpoint + "/" + Bucket + path, {
				method,
				signal: AbortSignal.timeout(4000),
			});
			if (result.status !== 403) throw Error();
		}
		stage = "credentials";
		await denied(bad.send(new GetObjectCommand(object)));
		stage = "scope";
		await denied(
			client.send(new ListObjectsV2Command({ Bucket: "stitch-denied" })),
		);
		await verify();
		if (!ref) {
			console.log(Key + ":" + expected);
			return;
		}
		stage = "delete";
		await client.send(new DeleteObjectCommand(object));
		const after = await client.send(
			new ListObjectsV2Command({ Bucket, Prefix: Key }),
		);
		if (after.Contents?.length) throw Error();
		console.log("Verified and deleted");
	} catch (e) {
		console.error(
			"Storage check failed:",
			stage,
			e instanceof S3ServiceException
				? e.name
				: "check endpoint and permissions",
		);
		if (!ref)
			await client
				.send(new DeleteObjectCommand(object))
				.catch(() => console.error("Cleanup failed:", Key));
		process.exitCode = 1;
	} finally {
		client.destroy();
		bad.destroy();
	}
}
run().catch(() => {
	console.error("Invalid configuration or reference");
	process.exitCode = 1;
});
