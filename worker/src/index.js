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
 * GET /showcase lists public quizzes (KV binding SHOWCASE). POST /showcase
 * saves a quiz, asks the model for a group label and an image query, and finds
 * a free image for it. GET /showcase?id=... returns one full quiz.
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

/** Fixed group labels for the public showcase, in display order. */
const GROUPS = [
  'Science',
  'Math',
  'History',
  'Geography',
  'Language & Literature',
  'Tech & Computers',
  'Health & Medicine',
  'Business & Money',
  'Arts & Culture',
  'General Study',
];
const SHOWCASE_PREFIX = 'deck:';
const MAX_SHOWCASE_BODY = 100000;
const IMAGE_UA = 'CramJam/1.0 (study quiz showcase; https://isgudtek.github.io/cramjam/)';

/** Adult or NSFW text is never quizzed, proxied or shared. */
const NSFW_HARD =
  /\b(porn(?:ography|ographic)?|hentai|erotica|erotic|nsfw|onlyfans|camgirl|sexting|masturbat\w*|blowjob|handjob|dildo|bdsm|fetish\w*|incest|rap(?:e|ed|ist)|pedophil\w*|molest\w*|xxx|strip club|brothel|prostitut\w*|sex tape|webcam sex)\b/i;
const NSFW_SOFT =
  /\b(nude|nudity|naked|boobs?|breasts?|tits?|horny|kink(?:y|s)?|whore|slut|bitch|fuck\w*|dick|cock|pussy|ass|orgasm\w*|ejaculat\w*|sexual intercourse)\b/gi;

function isNsfwText(text) {
  if (typeof text !== 'string' || !text) return false;
  if (NSFW_HARD.test(text)) return true;
  const soft = new Set();
  for (const m of text.toLowerCase().match(NSFW_SOFT) ?? []) soft.add(m.replace(/s$/, ''));
  return soft.size >= 2;
}

function deckText(deck) {
  return [
    deck.title,
    deck.description,
    ...deck.questions.flatMap((q) => [
      q.concept,
      q.prompt,
      q.answer,
      q.explanation,
      q.sourceQuote || '',
      ...(q.botBluffs || []),
    ]),
  ].join(' ');
}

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

  // Cached page text: the same link is never fetched and cleaned again for a week.
  const cacheKey = 'read:' + (await hashString(parsed.href));
  const cached = await kvJsonGet(_env, cacheKey);
  if (cached && typeof cached.text === 'string' && cached.text.length >= 200) {
    return json(cached, 200, origin);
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
  const out = { title, text: text.slice(0, MAX_READ_CHARS), url: res.url || parsed.href };
  await kvJsonPut(_env, cacheKey, out, READ_CACHE_TTL);
  return json(out, 200, origin);
}

function cors(origin, extra = {}) {
  return {
    'Access-Control-Allow-Origin': origin === '*' ? '*' : ALLOWED.includes(origin) ? origin : ALLOWED[0],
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

/** Short SHA-256 hex key for a string. */
async function hashString(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

const READ_CACHE_TTL = 60 * 60 * 24 * 7;
const AI_CACHE_TTL = 60 * 60 * 24 * 30;

/* ---------------------------- Visit counter ---------------------------- */
// One number for the site: how many people visited. No cookies, no IDs on
// the device. A visitor is counted once per day by a hash of IP + browser +
// the date. The raw IP and browser string are never stored.
const VISIT_KEY = 'stats:total';
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|uptime/i;

async function readVisitStats(env) {
  const saved = (await kvJsonGet(env, VISIT_KEY)) || {};
  return {
    visits: Number(saved.visits) || 0,
    visitors: Number(saved.visitors) || 0,
  };
}

async function hit(request, env, origin) {
  if (!env.SHOWCASE) return json({ error: 'Stats storage is not set on the Worker.' }, 500, origin);
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_UA.test(ua)) return json(await readVisitStats(env), 200, origin);
  if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') {
    return json(await readVisitStats(env), 200, origin);
  }

  const day = new Date().toISOString().slice(0, 10);
  const dayKey = 'stats:day:' + day;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const visitorHash = await hashString(ip + '\n' + ua + '\n' + day);

  const stats = await readVisitStats(env);
  const today = (await kvJsonGet(env, dayKey)) || { views: 0, seen: [] };
  const seen = Array.isArray(today.seen) ? today.seen : [];

  stats.visits += 1;
  if (!seen.includes(visitorHash)) {
    stats.visitors += 1;
    seen.push(visitorHash);
  }
  today.views = (Number(today.views) || 0) + 1;
  today.seen = seen.slice(-2000);

  await kvJsonPut(env, VISIT_KEY, stats, 0);
  await kvJsonPut(env, dayKey, today, 60 * 60 * 48);
  return json(stats, 200, origin);
}

async function kvJsonGet(env, key) {
  if (!env.SHOWCASE) return null;
  try {
    return await env.SHOWCASE.get(key, 'json');
  } catch {
    return null;
  }
}

async function kvJsonPut(env, key, value, ttl) {
  if (!env.SHOWCASE) return;
  try {
    const opts = ttl > 0 ? { expirationTtl: ttl } : {};
    await env.SHOWCASE.put(key, JSON.stringify(value), opts);
  } catch {
    /* cache is best effort */
  }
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

  // School-safe guard: scan only the study material part of user prompts.
  for (const m of messages) {
    if (m?.role !== 'user' || typeof m.content !== 'string') continue;
    const cut = m.content.lastIndexOf('STUDY MATERIAL:');
    const material = cut >= 0 ? m.content.slice(cut) : '';
    if (material && isNsfwText(material)) {
      return json(
        { error: 'These notes look like adult or NSFW material. CramJam makes school-safe quizzes only.' },
        400,
        origin,
      );
    }
  }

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

  // Same request (same model, prompts and limits): return the saved answer, no new AI call.
  const cacheKey = 'ai:' + (await hashString(JSON.stringify(body)));
  const saved = await kvJsonGet(env, cacheKey);
  if (saved && typeof saved.text === 'string' && saved.text.length > 0) {
    return new Response(saved.text, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) },
    });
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
  if (upstream.ok && text.length > 0 && text.length < 500000) {
    await kvJsonPut(env, cacheKey, { text }, AI_CACHE_TTL);
  }
  return new Response(text, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) },
  });
}

/* ------------------------------ Showcase ------------------------------ */

const ACCENTS = ['lime', 'violet', 'rose', 'cyan', 'amber'];

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function stripTags(value) {
  return decodeEntities(String(value ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Keep only the question fields the game uses, with safe lengths. */
function sanitizeQuestion(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const prompt = cleanText(raw.prompt, 420);
  const answer = cleanText(raw.answer, 180);
  if (prompt.length < 4 || answer.length < 1) return null;
  const q = {
    id: cleanText(raw.id, 40) || `q-${Math.random().toString(36).slice(2, 10)}`,
    concept: cleanText(raw.concept, 80),
    prompt,
    answer,
    explanation: cleanText(raw.explanation, 800),
    botBluffs: Array.isArray(raw.botBluffs)
      ? raw.botBluffs.map((b) => cleanText(b, 120)).filter(Boolean).slice(0, 6)
      : [],
  };
  if (raw.type === 'multiple_choice' || raw.type === 'missing_word') q.type = raw.type;
  const bloom = cleanText(raw.bloomLevel, 20);
  if (bloom) q.bloomLevel = bloom;
  const difficulty = cleanText(raw.difficulty, 20);
  if (difficulty) q.difficulty = difficulty;
  const quote = cleanText(raw.sourceQuote, 400);
  if (quote) q.sourceQuote = quote;
  return q;
}

function sanitizeDeck(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const questions = Array.isArray(raw.questions)
    ? raw.questions.map(sanitizeQuestion).filter(Boolean).slice(0, 15)
    : [];
  if (!questions.length) return null;
  return {
    id: cleanText(raw.id, 60) || 'deck',
    title: cleanText(raw.title, 60) || 'Untitled quiz',
    emoji: cleanText(raw.emoji, 8) || '📚',
    description: cleanText(raw.description, 140),
    accent: ACCENTS.includes(raw.accent) ? raw.accent : 'lime',
    questions,
  };
}

/** Same quiz content gives the same id, so saves are idempotent. */
async function deckHash(deck) {
  const canonical = JSON.stringify([deck.title, deck.questions.map((q) => [q.prompt, q.answer])]);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 12);
}

/** Keyword hints, used to check the model and as a fallback. */
const GROUP_HINTS = [
  ['Math', /\b(math|algebra|calculus|geometry|equation|fraction|probabilit|statistic|trigonometr|theorem|matrix|integral|derivative|polygon|percentage)\b/i],
  ['History', /\b(history|historic|war|century|revolution|empire|ancient|medieval|treaty|president|dynasty|colonial|independence|civilization)\b/i],
  ['Geography', /\b(geography|country|countries|capital|river|mountain|continent|climate|map|ocean|population|volcano|desert|island)\b/i],
  ['Science', /\b(biology|chemistry|physics|cell|atom|molecule|photosynthes|energy|dna|enzyme|evolution|ecosystem|gravity|chemical|organ|planet|species|genetic|electric|magnet|force|reaction)\b/i],
  ['Health & Medicine', /\b(anatomy|medicine|medical|disease|health|nurse|drug|symptom|muscle|surgery|nutrition|first aid|immune|hormone|blood|vaccine|therapy|diagnos)\b/i],
  ['Tech & Computers', /\b(computer|programming|algorithm|python|javascript|network|database|software|cpu|internet|html|cyber|machine learning|artificial intelligence|data structure|binary|server|cloud)\b/i],
  ['Business & Money', /\b(business|marketing|finance|accounting|economic|money|management|market|startup|budget|tax|invest|profit|supply and demand|entrepreneur|stock)\b/i],
  ['Language & Literature', /\b(grammar|verb|noun|literature|poem|poetry|author|novel|shakespeare|vocabulary|tense|adjective|essay|metaphor|sentence|narrative|chapter)\b/i],
  ['Arts & Culture', /\b(art|painting|music|film|theater|theatre|dance|sculpture|architecture|culture|religion|myth|instrument|rhythm|renaissance|photograph)\b/i],
];

function guessGroup(deck) {
  const text = [deck.title, deck.description, ...deck.questions.flatMap((q) => [q.concept, q.prompt, q.answer])].join(' ');
  let best = 'General Study';
  let bestScore = 0;
  for (const [group, re] of GROUP_HINTS) {
    const matches = text.match(new RegExp(re.source, 'gi'));
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      best = group;
    }
  }
  return best;
}

function normalizeGroup(raw, deck) {
  const value = cleanText(raw, 40).toLowerCase();
  if (value) {
    for (const g of GROUPS) if (g.toLowerCase() === value) return g;
    // Models often answer with a narrower label such as "Biology" or "Computer Science".
    const alias = GROUP_HINTS.find(([, re]) => re.test(value));
    if (alias) return alias[0];
  }
  return guessGroup(deck);
}

function parseJsonObject(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/```(?:json)?/gi, ' ').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Ask the model for a group label and an image search query. Falls back to keywords. */
async function classifyDeck(deck, env) {
  let group = guessGroup(deck);
  let imageQuery = deck.title;
  if (!env.NEBIUS_KEY) return { group, imageQuery };
  const sample = deck.questions
    .slice(0, 3)
    .map((q) => `- ${q.prompt} => ${q.answer}`)
    .join('\n');
  const messages = [
    {
      role: 'system',
      content:
        'You sort student quizzes for a public study library. Reply with one JSON object only, no extra text. ' +
        'Pick the best group for the quiz from this exact list: ' +
        GROUPS.join(' | ') +
        '. Also write a short English image search query (2 to 5 words) for a real photo or diagram that shows the topic.',
    },
    {
      role: 'user',
      content:
        `Title: ${deck.title}\nDescription: ${deck.description || '(none)'}\nSample questions:\n${sample}\n\n` +
        'Reply as JSON: {"group": "...", "imageQuery": "..."}',
    },
  ];
  try {
    const res = await fetch(NEBIUS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.NEBIUS_KEY}` },
      body: JSON.stringify({ model: MODELS[0], messages, temperature: 0.1, max_tokens: 150 }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      const parsed = parseJsonObject(data?.choices?.[0]?.message?.content ?? '');
      if (parsed) {
        if (typeof parsed.group === 'string') group = normalizeGroup(parsed.group, deck);
        const q = cleanText(parsed.imageQuery, 60);
        if (q.length >= 2) imageQuery = q;
      }
    }
  } catch {
    /* keep the heuristic group and the title as the image query */
  }
  return { group, imageQuery };
}

function cleanQuery(q) {
  return cleanText(q, 60).replace(/["'\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

/** Free CC-licensed photos from Openverse (no key needed). */
async function openverseImage(query) {
  const url =
    'https://api.openverse.org/v1/images/?q=' +
    encodeURIComponent(query) +
    '&page_size=8&license_type=commercial,modification&mature=false';
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': IMAGE_UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
      cf: { cacheTtl: 86400, cacheEverything: true },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const words = query.toLowerCase().split(' ').filter((w) => w.length > 3);
    for (const r of Array.isArray(data?.results) ? data.results : []) {
      const img = typeof r?.thumbnail === 'string' ? r.thumbnail : typeof r?.url === 'string' ? r.url : '';
      if (!/^https:\/\//.test(img) || img.length > IMAGE_URL_MAX) continue;
      if (Number(r.width) && Number(r.width) < 500) continue;
      // Keep only results that mention one of the query words, so the card picture fits the quiz.
      if (words.length) {
        const tags = Array.isArray(r.tags) ? r.tags.map((t) => t?.name || '') : [];
        const hay = [r.title, r.description, ...tags].join(' ').toLowerCase();
        if (!words.some((w) => hay.includes(w))) continue;
      }
      const creator = cleanText(r.creator, 36) || 'Unknown';
      const license = r.license ? `${String(r.license).toUpperCase()}${r.license_version ? ` ${r.license_version}` : ''}` : 'CC';
      return { image: img, imageCredit: `Photo: ${creator} · ${license}` };
    }
  } catch {
    /* try the next source */
  }
  return null;
}

/** Images from Wikimedia Commons (no key needed). Bitmaps only, from the best match down. */
async function wikimediaImage(query) {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&gsrsearch=' +
    encodeURIComponent(query + ' filetype:bitmap');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': IMAGE_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
        cf: { cacheTtl: 86400, cacheEverything: true },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.error) {
          // Commons search is sometimes busy; wait a moment and try once more.
          if (attempt === 0) {
            await sleep(700);
            continue;
          }
          return null;
        }
        const pages = Object.values(data?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        for (const p of pages) {
          if (/\.(pdf|djvu|tiff?|gif)$/i.test(String(p?.title || ''))) continue;
          const info = p?.imageinfo?.[0];
          const img = typeof info?.thumburl === 'string' ? info.thumburl.replace(/\?.*$/, '') : '';
          if (!/^https:\/\//.test(img) || img.length > IMAGE_URL_MAX || !IMAGE_EXT.test(img)) continue;
          const artist = cleanText(stripTags(info?.extmetadata?.Artist?.value), 36) || 'Wikimedia Commons';
          const license = cleanText(stripTags(info?.extmetadata?.LicenseShortName?.value), 20) || 'CC';
          return { image: img, imageCredit: `Image: ${artist} · ${license}` };
        }
        return null;
      }
    } catch {
      /* try the next source */
    }
    if (attempt === 0) await sleep(400);
  }
  return null;
}

/** Short query from the quiz title, used when the model's query finds nothing. */
function titleQuery(title) {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'basics', 'intro', 'introduction', 'exam', 'final', 'study', 'notes', 'guide',
  ]);
  const words = cleanQuery(title)
    .split(' ')
    .filter((w) => w.length > 2 && !stop.has(w.toLowerCase()) && !/^\d+$/.test(w));
  return words.slice(0, 3).join(' ');
}

/** Long image links are fine (some Wikimedia links pass 330 chars); keep a safe cap. */
const IMAGE_URL_MAX = 600;

/** Read a Wikipedia article link, e.g. https://en.wikipedia.org/wiki/Cubism -> { host, title }. */
function wikipediaSource(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let u;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]+)?\.wikipedia\.org$/.test(host)) return null;
  let title = '';
  const m = u.pathname.match(/^\/wiki\/(.+)$/);
  try {
    title = m ? decodeURIComponent(m[1]) : u.searchParams.get('title') || '';
  } catch {
    return null;
  }
  title = title.replace(/_/g, ' ').replace(/#.*$/, '').trim();
  if (!title || title.length > 200) return null;
  return { host, title };
}

/** Main (lead) image of one Wikipedia article, with a credit line. */
async function wikiLeadImage(host, title) {
  const api = (params) => `https://${host}/w/api.php?format=json&` + params;
  const opts = {
    headers: { 'User-Agent': IMAGE_UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
    cf: { cacheTtl: 86400, cacheEverything: true },
  };
  try {
    const pi = await fetch(
      api(
        'action=query&redirects=1&prop=pageimages&piprop=thumbnail|name&pithumbsize=800&titles=' +
          encodeURIComponent(title),
      ),
      opts,
    );
    if (!pi.ok) return null;
    const pj = await pi.json();
    const page = Object.values(pj?.query?.pages ?? {})[0];
    const img = typeof page?.thumbnail?.source === 'string' ? page.thumbnail.source.replace(/\?.*$/, '') : '';
    if (!/^https:\/\//.test(img) || img.length > IMAGE_URL_MAX || !IMAGE_EXT.test(img)) return null;
    let credit = 'Image: Wikipedia · CC BY-SA';
    const file = typeof page?.pageimage === 'string' ? page.pageimage : '';
    if (file) {
      // The file may live on Commons or on this wiki (fair-use pictures). Try both.
      for (const wiki of [host, 'commons.wikimedia.org']) {
        try {
          const ii = await fetch(
            `https://${wiki}/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata&titles=` +
              encodeURIComponent('File:' + file),
            opts,
          );
          if (!ii.ok) continue;
          const ij = await ii.json();
          const info = Object.values(ij?.query?.pages ?? {})[0]?.imageinfo?.[0];
          const artist = cleanText(stripTags(info?.extmetadata?.Artist?.value), 36);
          const license = cleanText(stripTags(info?.extmetadata?.LicenseShortName?.value), 20);
          if (artist || license) {
            credit = `Image: ${artist || 'Wikipedia'} · ${license || 'CC'}`;
            break;
          }
        } catch {
          /* try the next wiki, or keep the generic credit */
        }
      }
    }
    return { image: img, imageCredit: credit };
  } catch {
    return null;
  }
}

/** Third source: the lead image of the top Wikipedia article for the query.  */
async function wikipediaImage(query) {
  try {
    const os = await fetch(
      'https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&format=json&search=' + encodeURIComponent(query),
      {
        headers: { 'User-Agent': IMAGE_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
        cf: { cacheTtl: 86400, cacheEverything: true },
      },
    );
    if (!os.ok) return null;
    const oj = await os.json();
    const title = Array.isArray(oj?.[1]) ? oj[1][0] : '';
    if (!title) return null;
    return await wikiLeadImage('en.wikipedia.org', title);
  } catch {
    return null;
  }
}

async function findImage(query, deckTitle) {
  const short = titleQuery(deckTitle);
  const firstWord = short.split(' ')[0] || '';
  const candidates = [...new Set([cleanQuery(query), short, firstWord].filter((q) => q.length >= 2))];
  const work = (async () => {
    for (const q of candidates) {
      const found = (await wikimediaImage(q)) || (await wikipediaImage(q)) || (await openverseImage(q));
      if (found) return found;
    }
    return { image: '', imageCredit: '' };
  })();
  // Save the quiz even when image sources are slow: a missing picture is fine.
  return Promise.race([work, sleep(8000).then(() => ({ image: '', imageCredit: '' }))]);
}

/** KV metadata has a 1 KB limit, so trim the longest fields if needed. */
function showcaseMeta(record) {
  const meta = {
    id: record.id,
    title: record.title,
    emoji: record.emoji,
    description: record.description,
    accent: record.accent,
    group: record.group,
    image: record.image || '',
    imageCredit: record.imageCredit || '',
    creator: record.creator || '',
    questionCount: record.questionCount,
    createdAt: record.createdAt,
  };
  if (JSON.stringify(meta).length > 980) meta.description = '';
  if (JSON.stringify(meta).length > 980) meta.imageCredit = '';
  if (JSON.stringify(meta).length > 980) meta.image = '';
  return meta;
}

async function showcaseGet(request, env, origin) {
  if (!env.SHOWCASE) return json({ error: 'Showcase storage is not set on the Worker.' }, 500, origin);
  const url = new URL(request.url);
  const id = cleanText(url.searchParams.get('id'), 40);
  if (id) {
    const record = await env.SHOWCASE.get(SHOWCASE_PREFIX + id, 'json');
    if (!record) return json({ error: 'That quiz is not in the showcase.' }, 404, origin);
    return json(record, 200, origin);
  }
  const listed = await env.SHOWCASE.list({ prefix: SHOWCASE_PREFIX, limit: 200 });
  const decks = listed.keys
    .map((k) => k.metadata)
    .filter((m) => m && typeof m === 'object' && typeof m.id === 'string')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 80);
  return json({ groups: GROUPS, decks }, 200, origin);
}

async function showcasePost(request, env, origin) {
  if (!env.SHOWCASE) return json({ error: 'Showcase storage is not set on the Worker.' }, 500, origin);
  const raw = await request.text();
  if (raw.length > MAX_SHOWCASE_BODY) return json({ error: 'That quiz is too large to share.' }, 413, origin);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Body must be JSON.' }, 400, origin);
  }
  const deck = sanitizeDeck(body?.deck);
  if (!deck) return json({ error: 'A quiz needs a title and at least one question.' }, 400, origin);
  if (isNsfwText(deckText(deck))) {
    return json({ error: 'That quiz has adult or NSFW content. CramJam shares school-safe quizzes only.' }, 400, origin);
  }
  const creator = cleanText(body?.creator, 20) || 'A student';
  const id = await deckHash(deck);
  const key = SHOWCASE_PREFIX + id;
  const existing = await env.SHOWCASE.get(key, 'json');
  if (existing) return json({ created: false, item: existing.item }, 200, origin);


  // A quiz built from a Wikipedia page uses that page's main picture.
  const sourceUrl = cleanText(body?.sourceUrl, 500);
  const wiki = wikipediaSource(sourceUrl);
  const [{ group, imageQuery }, wikiPic] = await Promise.all([
    classifyDeck(deck, env),
    wiki ? wikiLeadImage(wiki.host, wiki.title) : Promise.resolve(null),
  ]);
  const { image, imageCredit } = wikiPic || (await findImage(imageQuery, deck.title));
  const item = showcaseMeta({
    id,
    title: deck.title,
    emoji: deck.emoji,
    description: deck.description,
    accent: deck.accent,
    group,
    image,
    imageCredit,
    creator,
    questionCount: deck.questions.length,
    createdAt: Date.now(),
  });
  await env.SHOWCASE.put(key, JSON.stringify({ item, deck }), { metadata: item });
  return json({ created: true, item }, 200, origin);
}

/** A free card picture for a deck title, cached in KV so repeat calls are fast. */
async function imageGet(request, env, origin) {
  const url = new URL(request.url);
  const title = cleanText(url.searchParams.get('title'), 60);
  if (!title) return json({ error: 'title is required.' }, 400, origin);
  const cacheKey = 'img:' + (await deckHash({ title, questions: [] }));
  const hit = await kvJsonGet(env, cacheKey);
  if (hit && typeof hit.image === 'string') return json(hit, 200, origin);
  const wiki = wikipediaSource(title);
  const found = (wiki ? await wikiLeadImage(wiki.host, wiki.title) : null) || (await findImage('', title));
  const out = { image: found?.image || '', imageCredit: found?.imageCredit || '' };
  await kvJsonPut(env, cacheKey, out, out.image ? 2592000 : 3600);
  return json(out, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    const url = new URL(request.url);
    // Agent PoC: the public quiz list and one public quiz can be read by any client (no browser Origin).
    const publicRead = request.method === 'GET' && url.pathname === '/showcase';
    if (!ALLOWED.includes(origin) && !publicRead) return json({ error: 'forbidden' }, 403, origin);
    const readOrigin = ALLOWED.includes(origin) ? origin : '*';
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
    if (url.pathname === '/showcase') {
      if (request.method === 'GET') return showcaseGet(request, env, readOrigin);
      if (request.method === 'POST') return showcasePost(request, env, origin);
      return json({ error: 'method not allowed' }, 405, origin);
    }
    if (url.pathname === '/image') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
      return imageGet(request, env, origin);
    }
    if (url.pathname === '/hit') {
      if (request.method === 'GET') return json(await readVisitStats(env), 200, origin);
      if (request.method === 'POST') return hit(request, env, origin);
      return json({ error: 'method not allowed' }, 405, origin);
    }
    if (url.pathname === '/stats') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
      return json(await readVisitStats(env), 200, origin);
    }
    return json({ error: 'not found' }, 404, origin);
  },
};
