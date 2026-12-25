import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "tests",
	testMatch: "*.spec.ts",
	workers: 1,
	use: {
		baseURL: process.env.APP_ORIGIN ?? "http://localhost:3000",
		trace: "off",
		screenshot: "off",
	},
});
