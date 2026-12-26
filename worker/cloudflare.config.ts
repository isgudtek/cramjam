import { bindings, defineConfig } from "cf/config";

/**
 * Cloudflare Worker for CramJam: POST /ai (Nebius proxy), GET /ably/token,
 * GET /read and the public quiz showcase (/showcase, KV binding SHOWCASE).
 * Secrets NEBIUS_KEY and ABLY_KEY live in Cloudflare, not in this file.
 */
export default defineConfig({
	worker: {
		name: "cramjam-api",
		compatibilityDate: "2026-01-01",
		entrypoint: "src/index.js",
		workersDev: true,
		env: {
			SHOWCASE: bindings.kv({ id: "6c4984ae02124f26a49f1a806afa638d" }),
		},
	},
});
