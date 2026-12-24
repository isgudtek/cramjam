/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional override for the Cloudflare Worker AI proxy URL. */
  readonly VITE_AI_PROXY_URL?: string;
  /** Optional Ably token endpoint (Cloudflare Worker). */
  readonly VITE_ABLY_AUTH_URL?: string;
  /** Local development only: direct Ably key. Never set in production builds. */
  readonly VITE_ABLY_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
