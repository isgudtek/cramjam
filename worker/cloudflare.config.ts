import { defineConfig } from "cf/config";

/**
 * Cloudflare Worker for CramJam: POST /ai (Nebius proxy) and GET /ably/token.
 * Secrets NEBIUS_KEY and ABLY_KEY live in Cloudflare, not in this file.
 */
export default defineConfig({
	worker: {
		name: "cramjam-api",
		compatibilityDate: "2026-01-01",
		entrypoint: "src/index.js",
		workersDev: true,
	},
});
