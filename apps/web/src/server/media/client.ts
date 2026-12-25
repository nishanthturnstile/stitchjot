import { S3Client } from "@aws-sdk/client-s3";
import { secret } from "../config";
import { z } from "zod";
export const endpoint = "http://media:8333";
export const Bucket = "stitch-private";
export function storage(invalid = false, maxAttempts = 2) {
	const { accessKey, secretKey } = z
		.object({ accessKey: z.string().min(16), secretKey: z.string().min(32) })
		.parse(JSON.parse(secret("media")).identities[0].credentials[0]);
	return new S3Client({
		endpoint,
		region: "us-east-1",
		forcePathStyle: true,
		credentials: {
			accessKeyId: invalid ? "invalid" : accessKey,
			secretAccessKey: secretKey,
		},
		maxAttempts,
		requestHandler: {
			connectionTimeout: 2000,
			requestTimeout: 4000,
			throwOnRequestTimeout: true,
		},
	});
}
