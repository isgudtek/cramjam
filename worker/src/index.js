/**
 * CramJam API Worker (Cloudflare).
 *
 * Holds two secrets, never sent to a browser:
 *   NEBIUS_KEY  - Nebius AI Studio key, used by POST /ai to build quiz decks.
 *   ABLY_KEY    - Ably key ("appId.keyId:secret"), used by GET /ably/token to sign
 *                 short-lived Ably tokens for multiplayer rooms.
 *
 * Only CramJam's own origins may call this Worker.
 */
const ALLOWED = [
  'https://isgudtek.github.io',
  'http://localhost:5173',
  'http://localhost:4174',
];
const NEBIUS_URL = 'https://api.studio.nebius.ai/v1/chat/completions';
/** Models this Worker may call. First one is the default. */
const MODELS = [
  'Qwen/Qwen3-30B-A3B-Instruct-2507',
  'deepseek-ai/DeepSeek-V4.1-Flash-1017-fast',
];
const MAX_BODY_CHARS = 120000;
const TOKEN_TTL_MS = 60 * 60 * 1000;

function cors(origin, extra = {}) {
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
    ...extra,
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) },
  });
}

function b64(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}

async function ablyToken(request, env, origin) {
  const url = new URL(request.url);
  const [keyName, secret] = String(env.ABLY_KEY || '').split(':');
  if (!keyName || !secret) return json({ error: 'ABLY_KEY is not set on the Worker.' }, 500, origin);

  const clientId = (url.searchParams.get('clientId') || '').slice(0, 40);
  const capability = JSON.stringify({ '*': ['publish', 'subscribe', 'presence'] });
  const ttl = String(TOKEN_TTL_MS);
  const timestamp = String(Date.now());
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const text = `${keyName}\n${ttl}\n${capability}\n${clientId}\n${timestamp}\n${nonce}\n`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = b64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  const body = { keyName, ttl: TOKEN_TTL_MS, capability, timestamp: Number(timestamp), nonce, mac };
  if (clientId) body.clientId = clientId;
  return json(body, 200, origin);
}

async function ai(request, env, origin) {
  if (!env.NEBIUS_KEY) return json({ error: 'NEBIUS_KEY is not set on the Worker.' }, 500, origin);
  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) return json({ error: 'Request is too large.' }, 413, origin);

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: 'Body must be JSON.' }, 400, origin);
  }

  const model = MODELS.includes(input?.model) ? input.model : MODELS[0];
  const messages = Array.isArray(input?.messages) ? input.messages : null;
  if (!messages || messages.length === 0) return json({ error: 'messages is required.' }, 400, origin);

  const body = {
    model,
    messages,
    temperature: Math.min(1, Math.max(0, Number(input?.temperature) || 0.7)),
    max_tokens: Math.min(12000, Math.max(200, Number(input?.max_tokens) || 3000)),
  };
  // DeepSeek V4.1 reasons by default and the reasoning tokens count against
  // max_tokens. Let callers set the effort so the answer is not cut off.
  const effort = typeof input?.reasoning_effort === 'string' ? input.reasoning_effort : '';
  if (model.startsWith('deepseek-') && ['none', 'low', 'medium', 'high', 'max'].includes(effort)) {
    body.reasoning_effort = effort;
  }

  let upstream;
  try {
    upstream = await fetch(NEBIUS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.NEBIUS_KEY}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    return json({ error: 'Could not reach Nebius AI.' }, 502, origin);
  }

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) },
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (!ALLOWED.includes(origin)) return json({ error: 'forbidden' }, 403, origin);

    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true, models: MODELS }, 200, origin);
    if (url.pathname === '/ably/token') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
      return ablyToken(request, env, origin);
    }
    if (url.pathname === '/ai') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, origin);
      return ai(request, env, origin);
    }
    return json({ error: 'not found' }, 404, origin);
  },
};
