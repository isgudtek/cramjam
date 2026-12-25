/**
 * CramJam API Worker (Cloudflare).
 *
 * Holds two secrets, never sent to a browser:
 *   NEBIUS_KEY  - Nebius AI Studio key, used by POST /ai to build quiz decks.
 *   ABLY_KEY    - Ably key ("appId.keyId:secret"), used by GET /ably/token to sign
 *                 short-lived Ably tokens for multiplayer rooms.
 *
 * GET /read?url=... returns the main article text of a public webpage (menus,
 * footers, ads and sidebars removed with Mozilla Readability).
 *
 * Only CramJam's own origins may call this Worker.
 */
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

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
const READ_TIMEOUT_MS = 15000;
const MAX_HTML_CHARS = 2500000;
const MAX_READ_CHARS = 20000;

/** Lines that are site chrome, never study content. */
const BOILERPLATE_LINE =
  /^(skip to (main )?content|jump to (main )?content|site search|search|(main )?menu|toggle (navigation|menu)|watch live|(sign|log) ?in|register|subscribe|sign up|newsletter|share( this)?|follow us|back to top|cookies?( settings| policy)?|accept (all )?cookies?|manage (cookies|consent|preferences)|privacy policy|terms of (use|service)|advertisement|sponsored|we use cookies|this (website|site) uses cookies|by continuing to use|was this (page|article) helpful.*|learn how to contribute|edit this page|report (a problem|an issue|a bug).*|this page was last (modified|updated|edited).*|last (updated|modified)( on)?[: ].*|view (source|history)|discussion|create account|personal tools|pages for logged out editors.*)$/i;

/** Section headings that start the appendix, not the main article. */
const TAIL_SECTION =
  /^(references|external links|see also|further reading|footnotes|bibliography|citations|sources|notes and references|specifications|browser compatibility|related articles|more from .{1,50}|you may also like)$/i;

function isPrivateHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.includes(':') || h.includes('[') || h.includes(']')) return true; // IPv6 literals
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return true;
  }
  return false;
}

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(x?)([0-9a-f]+);/gi, (_m, hex, num) => {
      const cp = parseInt(num, hex ? 16 : 10);
      try {
        return String.fromCodePoint(cp);
      } catch {
        return ' ';
      }
    });
}

/** Turn article HTML into plain text with one block per line. */
function htmlToText(html) {
  let s = html;
  try {
    // Parse the article HTML so noisy nodes can be dropped cleanly.
    const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
    document
      .querySelectorAll(
        'script,style,noscript,svg,template,iframe,form,figure,figcaption,sup.reference,sup.mw-ref,sup.noprint,.mw-editsection,.mw-reflink-text,.cite-bracket,.reference',
      )
      .forEach((n) => n.remove());
    if (document.body) s = document.body.innerHTML;
  } catch {
    /* keep the raw HTML */
  }
  s = s
    .replace(/<(script|style|noscript|svg|template|iframe|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(figure|figcaption)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-6][^>]*>/gi, '\n\n')
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|pre|table|ul|ol|dl|dt|dd)>/gi, '\n')
    .replace(/<br[^>]*>/gi, '\n')
    .replace(/<\/?(sub|sup)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(s)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Remove leftover chrome lines, CSS junk, appendix sections and duplicate lines. */
function cleanArticleText(text) {
  const kept = [];
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[ \t]+/g, ' ').trim();
    if (!line) {
      if (kept.length && kept[kept.length - 1] !== '') kept.push('');
      continue;
    }
    const plain = line.replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, '').trim();
    if (!plain || plain.length < 3) continue;
    if (TAIL_SECTION.test(plain)) break;
    if (BOILERPLATE_LINE.test(plain)) continue;
    // CSS or JS leftovers from inline style blocks.
    if (/[{}]/.test(plain) && /;/.test(plain) && !/[.!?](\s|$)/.test(plain)) continue;
    if (!/[a-z]{2}/i.test(plain)) continue;
    const key = plain.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(line);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** GET /read?url=... - fetch a public page and return its main article text. */
async function readPage(request, _env, origin) {
  const reqUrl = new URL(request.url);
  const target = (reqUrl.searchParams.get('url') || '').trim();
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return json({ error: 'Enter a full link that starts with http:// or https://.' }, 400, origin);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return json({ error: 'Only http and https links are supported.' }, 400, origin);
  }
  if (isPrivateHost(parsed.hostname)) {
    return json({ error: 'That link is not a public page.' }, 400, origin);
  }

  let res;
  try {
    res = await fetch(parsed.href, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      cf: { cacheTtl: 300, cacheEverything: true },
    });
  } catch {
    return json({ error: 'Could not load that page.' }, 502, origin);
  }
  if (!res.ok) return json({ error: `The page returned status ${res.status}.` }, 422, origin);

  const type = res.headers.get('content-type') || '';
  if (!/html|xml|text\/plain/i.test(type)) {
    return json({ error: 'That link is not a webpage.' }, 415, origin);
  }

  let html = await res.text();
  if (html.length > MAX_HTML_CHARS) html = html.slice(0, MAX_HTML_CHARS);
  // Drop heavy page chrome before parsing to keep CPU low.
  html = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\sdata-mw=(?:"[^"]*"|'[^']*')/g, '')
    .replace(/<(script|style|noscript|svg|template|iframe|form|nav|footer|aside)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  let article = null;
  try {
    const { document } = parseHTML(html);
    if (!document.querySelector('base')) {
      const base = document.createElement('base');
      base.setAttribute('href', res.url || parsed.href);
      (document.head || document.documentElement).prepend(base);
    }
    article = new Readability(document, { charThreshold: 200 }).parse();
  } catch {
    article = null;
  }

  const fallbackTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || parsed.hostname;
  const title = (article?.title || decodeEntities(fallbackTitle)).replace(/\s+/g, ' ').trim();
  const body = article?.content ? htmlToText(article.content) : htmlToText(html);
  const text = cleanArticleText(body);
  if (text.length < 200) {
    return json({ error: 'That page had too little readable text.' }, 422, origin);
  }
  return json({ title, text: text.slice(0, MAX_READ_CHARS), url: res.url || parsed.href }, 200, origin);
}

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
    if (url.pathname === '/read') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
      return readPage(request, env, origin);
    }
    return json({ error: 'not found' }, 404, origin);
  },
};
