const cache = "stitch-offline-v3";
// Activate only when older clients have closed; never reload over an edit.
self.addEventListener("activate", (event) =>
	event.waitUntil(
		Promise.all(
			["stitch-offline-v1", "stitch-offline-v2"].map((key) =>
				caches.delete(key),
			),
		),
	),
);
self.addEventListener("install", (event) =>
	event.waitUntil(caches.open(cache).then((c) => c.add("/offline.html"))),
);
self.addEventListener("fetch", (event) => {
	const { method, mode, url } = event.request;
	if (
		method !== "GET" ||
		mode !== "navigate" ||
		new URL(url).origin !== self.location.origin ||
		![
			"/",
			"/settings",
			"/sign-in",
			"/sign-up",
			"/onboarding",
			"/studio",
			"/dashboard",
			"/clients",
			"/orders",
		].includes(new URL(url).pathname.replace(/\/$/, "") || "/")
	)
		return;
	event.respondWith(
		fetch(event.request).catch(async () =>
			(await caches.open(cache)).match("/offline.html"),
		),
	);
});
