import {
	DeleteObjectCommand,
	S3ServiceException,
	GetObjectCommand,
	HeadObjectCommand,
	ListObjectVersionsCommand,
	PutObjectCommand,
} from "@aws-sdk/client-s3";
import { storage, Bucket } from "./client";
import { digest } from "./images";
export type Stored = { object: string; bytes: number; checksum: string };
export async function download(file: Stored) {
	const s3 = storage();
	try {
		const res = await s3.send(
			new GetObjectCommand({ Bucket, Key: file.object }),
		);
		if (res.ContentLength !== file.bytes) {
			if (res.Body && "destroy" in res.Body) res.Body.destroy();
			throw Error("Size mismatch");
		}
		const data = await res.Body?.transformToByteArray();
		if (!data || data.length !== file.bytes || digest(data) !== file.checksum)
			throw Error("Corrupt object");
		return data;
	} finally {
		s3.destroy();
	}
}
export async function upload(file: Stored, data: Uint8Array) {
	// A key is written at most once. An ambiguous PUT must never be retried
	// by the SDK after a successful delete. Application retries get a fresh key.
	const s3 = storage(false, 1);
	try {
		await s3.send(
			new PutObjectCommand({
				Bucket,
				Key: file.object,
				ContentType: "image/webp",
				Body: data,
			}),
		);
	} finally {
		s3.destroy();
	}
	await download(file);
}
// A missing key may still be on its way. Only settle the tombstone after
// observing a completed PUT followed by a successful DELETE.
export async function removeIfPresent(Key: string) {
	const s3 = storage();
	try {
		try {
			await s3.send(new HeadObjectCommand({ Bucket, Key }));
		} catch (error) {
			if (
				error instanceof S3ServiceException &&
				error.$metadata.httpStatusCode === 404
			)
				return false;
			throw error;
		}
		await s3.send(new DeleteObjectCommand({ Bucket, Key }));
		return true;
	} finally {
		s3.destroy();
	}
}

export async function eraseObject(Key: string) {
	const s3 = storage();
	try {
		async function present() {
			try {
				await s3.send(new HeadObjectCommand({ Bucket, Key }));
				return true;
			} catch (error) {
				if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return false;
				throw error;
			}
		}
		async function versions() {
			const ids: string[] = [];
			let keyMarker: string | undefined;
			let versionMarker: string | undefined;
			for (;;) {
				const page = await s3.send(new ListObjectVersionsCommand({
					Bucket, Prefix: Key, KeyMarker: keyMarker, VersionIdMarker: versionMarker,
				}));
				for (const version of [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])]) {
					if (version.Key !== Key) continue;
					if (!version.VersionId) throw Error("Missing storage version identity");
					ids.push(version.VersionId);
				}
				if (!page.IsTruncated) return ids;
				if (!page.NextKeyMarker ||
					(page.NextKeyMarker === keyMarker && page.NextVersionIdMarker === versionMarker))
					throw Error("Missing storage continuation");
				keyMarker = page.NextKeyMarker;
				versionMarker = page.NextVersionIdMarker;
			}
		}
		const retained = await versions();
		for (const VersionId of retained)
			await s3.send(new DeleteObjectCommand({ Bucket, Key, VersionId }));
		if (!retained.length && await present())
			await s3.send(new DeleteObjectCommand({ Bucket, Key }));
		if ((await versions()).length || await present()) throw Error("Object or its versions remain");
	} finally {
		s3.destroy();
	}
}
