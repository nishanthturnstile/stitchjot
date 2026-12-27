import {
	createStart,
	createMiddleware,
	createCsrfMiddleware,
} from "@tanstack/react-start";
const protect = createMiddleware().server(async ({ request, next }) => {
	if (
		!["GET", "HEAD"].includes(request.method) &&
		request.headers.get("origin") !== process.env.APP_ORIGIN
	)
		return new Response(null, { status: 403 });
	const path = new URL(request.url).pathname;
	const photo =
		(request.method === "POST" && path === "/api/attachments") ||
		(request.method === "GET" &&
			/^\/api\/attachments\/[a-f0-9-]{36}$/i.test(path));
	const personExport = request.method === "POST" && path === "/api/person-export";
	if (
		/^\/(api|health)(\/|$)/.test(path) &&
		!photo &&
		!personExport &&
		![
			"/health/live",
			"/health/ready",
			"/api/auth/sign-in/email",
			"/api/auth/sign-up/email",
			"/api/auth/sign-out",
			"/api/auth/get-session",
		].includes(path)
	)
		return Response.json(
			{ message: "Not found" },
			{ status: 404, headers: { "Cache-Control": "no-store" } },
		);
	const result = await next();
	result.response.headers.set("Cache-Control", "private, no-store");
	result.response.headers.set(
		"Content-Security-Policy",
		"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
	);
	return result;
});
export const startInstance = createStart(() => ({
	defaultSsr: false,
	requestMiddleware: [
		protect,
		createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" }),
	],
}));
