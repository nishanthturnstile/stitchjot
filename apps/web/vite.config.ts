import { readFileSync } from "node:fs";
// Only the loopback-published development container sees the Docker bridge.
function devGateway() {
	if (process.env.STITCH_DEV_BRIDGE !== "yes") return [];
	const hex = readFileSync("/proc/net/route", "utf8").match(
		/^\S+\s+00000000\s+([A-F0-9]{8})/m,
	)?.[1];
	return hex ? [Array.from(Buffer.from(hex, "hex").reverse()).join(".")] : [];
}
import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import react from "@vitejs/plugin-react";
if (process.env.TSS_PRERENDERING) process.env.NITRO_HOST = "127.0.0.1";
export default defineConfig({
	preview: { host: "127.0.0.1" },
	resolve: { alias: { "@": import.meta.dirname + "/src" } },
	plugins: [
		tailwind(),
		tanstackStart({ spa: { enabled: true } }),
		nitro({
			preset: "bun",
			devServer: {
				accessControl: {
					trustedHosts: ["localhost"],
					trustedIPs: devGateway(),
				},
			},
		}),
		react(),
	],
});
