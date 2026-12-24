import * as pdfjsLib from 'pdfjs-dist';
import type { Deck, Question } from '../types';
import { makeId } from './names';

// Keep the worker on a CDN so Vite does not try to bundle the pdf.js worker.
// The version MUST match the installed pdfjs-dist package (checked in tests).
const PDFJS_VERSION = '4.10.38';
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

export type LlmProvider = 'openrouter' | 'gemini' | 'openai';

export const STORAGE_KEYS = {
  provider: 'cramjam_llm_provider',
  key: 'cramjam_llm_key',
};

/**
 * Built-in OpenRouter key for CramJam's free models, injected at build time
 * from the VITE_OPENROUTER_KEY env var (never committed to the repo).
 * Users can still paste their own OpenRouter, Gemini or OpenAI key (BYOK).
 */
export const OPENROUTER_DEFAULT_KEY: string = (
  (import.meta.env.VITE_OPENROUTER_KEY as string | undefined) ?? ''
).trim();

/** Free OpenRouter models, tried in order until one answers with usable JSON. */
const OPENROUTER_FREE_MODELS = [
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
];

const MAX_PDF_PAGES = 30;
const MAX_CHARS = 12000;

/** Extract plain text from a PDF entirely in the browser with pdf.js. */
export async function extractPdfText(file: File, onProgress?: (ratio: number) => void): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
  const chunks: string[] = [];

  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) chunks.push(text);
    onProgress?.(i / pages);
  }

  const full = chunks.join('\n\n').slice(0, MAX_CHARS);
  if (!full.trim()) {
    throw new Error('No selectable text found in this PDF. It may be a scanned image — paste the notes instead.');
  }
  return full;
}

/** Extract plain text from a .docx file in the browser (mammoth is loaded on demand). */
export async function extractDocxText(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  let text = '';
  try {
    const mammoth = (await import('mammoth')).default;
    const result = await mammoth.extractRawText({ arrayBuffer });
    text = (result.value ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_CHARS);
  } catch {
    throw new Error('Could not read that Word file. Save it as PDF or TXT, then try again.');
  }
  if (text.length < 40) {
    throw new Error('No readable text found in this document. Save it as PDF or TXT, then try again.');
  }
  return text;
}

/**
 * Turn a webpage or YouTube link into study text, in the browser.
 * r.jina.ai is a public reader that returns page text (and YouTube transcripts)
 * as plain markdown with CORS enabled, so no server is needed here.
 */
export type LinkKind = 'webpage' | 'youtube';

export function detectLinkKind(rawUrl: string): LinkKind | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(u.hostname)) return 'youtube';
    return 'webpage';
  } catch {
    return null;
  }
}

/** Pull the 11-char video ID from any YouTube URL shape (watch, youtu.be, shorts, embed, live). */
export function extractYouTubeId(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const fromShort = u.hostname.includes('youtu.be') ? u.pathname.replace(/^\//, '').split('/')[0] : '';
    return (
      fromShort ||
      u.searchParams.get('v') ||
      u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ||
      ''
    ).slice(0, 16);
  } catch {
    return '';
  }
}

/**
 * Fetch the spoken script (captions) of a YouTube video as plain text.
 * Uses a free, keyless transcript API with CORS enabled, so it runs in the browser.
 */
export async function extractYouTubeTranscript(
  rawUrl: string,
): Promise<{ text: string; source: string }> {
  const id = extractYouTubeId(rawUrl);
  if (!id) {
    throw new Error('That does not look like a YouTube link. Paste a full video link.');
  }
  let res: Response;
  try {
    res = await fetchWithTimeout(
      `https://api.freetranscriptapi.com/v1/transcript?video_url=${encodeURIComponent(id)}&lang=en`,
      { headers: { Accept: 'application/json' } },
      25000,
    );
  } catch {
    throw new Error('Could not reach the transcript service. Check your connection, or paste the notes instead.');
  }
  if (res.status === 429) {
    throw new Error('The free transcript service is busy right now. Wait a minute and try again, or paste the notes instead.');
  }
  if (!res.ok) {
    throw new Error(`Could not read that video (${res.status}). Make sure it is public and has captions.`);
  }
  const data = (await res.json().catch(() => null)) as
    | { title?: string; transcript?: { text?: string }[] }
    | null;
  const segments = Array.isArray(data?.transcript) ? data!.transcript : [];
  const text = segments
    .map((s) => (typeof s?.text === 'string' ? s.text : ''))
    .join(' ')
    .replace(/\[?[♪♫]\]?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHARS);
  if (text.length < 120) {
    throw new Error('No captions found for that video. Make sure captions are on, or paste the notes instead.');
  }
  return { text, source: (data?.title ?? '').trim() || `YouTube video ${id}` };
}

function cleanReaderText(markdown: string): string {
  let text = markdown;
  const marker = text.indexOf('Markdown Content:');
  if (marker !== -1) text = text.slice(marker + 'Markdown Content:'.length);
  // Drop images and turn [label](url) into label.
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/https?:\/\/\S+/g, ' ');
  // Drop the very long YouTube footer of recommended videos.
  const rec = text.indexOf('Transcript');
  if (rec !== -1) {
    // Keep the first transcript block; cut any "Show more" / recommended tail.
    const tail = text.slice(rec);
    const stop = tail.search(/\n\s*Show more\b/);
    if (stop > 200) text = text.slice(0, rec) + tail.slice(0, stop);
  }
  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractLinkText(rawUrl: string): Promise<{ text: string; kind: LinkKind; source: string }> {
  const kind = detectLinkKind(rawUrl);
  if (!kind) {
    throw new Error('Enter a full webpage or YouTube link that starts with http:// or https://.');
  }
  if (kind === 'youtube') {
    const yt = await extractYouTubeTranscript(rawUrl);
    return { text: yt.text, kind, source: yt.source };
  }
  const target = rawUrl.trim();
  let res: Response;
  try {
    res = await fetchWithTimeout(`https://r.jina.ai/${target}`, { headers: { Accept: 'text/plain' } }, 30000);
  } catch {
    throw new Error('Could not reach the page reader. Check your connection, or paste the notes instead.');
  }
  if (!res.ok) {
    throw new Error(`Could not read that link (${res.status}). Make sure the page is public, or paste the notes instead.`);
  }
  const raw = await res.text();
  const text = cleanReaderText(raw).slice(0, MAX_CHARS);
  if (text.length < 120) {
    throw new Error('That page had too little readable text. Try another link, or paste the notes instead.');
  }
  const title = raw.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? '';
  return { text, kind, source: title || target };
}

/** Fetch with a hard time limit so a slow or stuck service cannot hang the UI. */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function buildPrompt(text: string): string {
  return `Make 6 quiz questions from the study material below.
Rules:
- Use only facts from the material. Do not use outside knowledge.
- Test the main ideas, not small details or dates.
- Each question must make sense on its own, with one clearly correct answer.
- Each "answer" and "concept" must be copied from the material.
- Each question must have a different answer.
- "botBluffs" are 3 WRONG answers that are the SAME KIND OF THING as the answer. If the answer is a person's role (poet), bluffs must be other roles (writer, scientist, painter). If the answer is a place, bluffs must be other places of the same level. If the answer is a number or date, bluffs must be other numbers or dates. If the answer is a process, bluffs must be other processes. Match the grammar too: same word type, same singular or plural form, same style and length. Never use a different kind of thing.
- "explanation" must TEACH: 2 short sentences. First sentence says why the answer is right, using the material. Second sentence says why it matters or how to remember it.
- If the material has fewer than 6 clear facts, write as many good questions as it supports (at least 4).
Return only JSON: [{"concept":"2-4 words","prompt":"sentence with ______ blank","answer":"short answer","evidence":"sentence copied from the material","explanation":"teaches the answer","botBluffs":["x","y","z"]}]

STUDY MATERIAL:
"""
${text.slice(0, MAX_CHARS)}
"""`;
}

function stripJsonFences(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start !== -1 && end !== -1 && end > start) s = s.slice(start, end + 1);
  return s.trim();
}

/** Pull the first valid JSON array out of raw model text, ignoring extra text. */
function extractJsonArray(raw: string): unknown {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '');
  for (let start = s.indexOf('['); start !== -1; start = s.indexOf('[', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(s.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  // Last attempt: the old fence-stripping path.
  return JSON.parse(stripJsonFences(raw));
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9%\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when the answer-like phrase is grounded in the source text. */
function appearsIn(source: string, phrase: string): boolean {
  const n = normalizeForMatch(phrase);
  if (!n || n.length < 2) return false;
  if (source.includes(n)) return true;
  const stripped = n.replace(/^(the|a|an)\s+/, '');
  if (stripped !== n && stripped.length >= 3 && source.includes(stripped)) return true;
  // Lenient: every content word (4+ letters) appears somewhere in the source.
  const words = stripped.split(' ').filter((w) => w.length >= 4);
  return words.length > 0 && words.every((w) => source.includes(w));
}

/** True when a bluff has the same shape as the answer (number vs word, single vs phrase). */
function sameForm(answer: string, candidate: string): boolean {
  const aDigits = /\d/.test(answer);
  const cDigits = /\d/.test(candidate);
  if (aDigits !== cDigits) return false;
  const aOne = !/\s/.test(answer.trim());
  const cOne = !/\s/.test(candidate.trim());
  if (aOne && !cOne) return false;
  if (candidate.length > Math.max(60, answer.length * 3)) return false;
  return true;
}

function normalizeDeck(rawText: string, title: string, sourceText: string): Deck {
  const parsed: unknown = extractJsonArray(rawText);
  if (!Array.isArray(parsed)) throw new Error('The AI response was not a list of questions.');

  const source = normalizeForMatch(sourceText);
  const questions: Question[] = [];
  const seenConcepts = new Set<string>();
  let droppedOffTopic = 0;

  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const concept = typeof obj.concept === 'string' ? obj.concept.trim() : '';
    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
    const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
    const evidence = typeof obj.evidence === 'string' ? obj.evidence.trim() : '';
    const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
    const bluffsRaw = Array.isArray(obj.botBluffs) ? obj.botBluffs : [];
    const bluffs = bluffsRaw
      .filter((b): b is string => typeof b === 'string')
      .map((b) => b.trim())
      .filter((b) => b && b.toLowerCase() !== answer.toLowerCase() && sameForm(answer, b));

    if (!concept || !prompt || !answer) continue;
    if (seenConcepts.has(concept.toLowerCase())) continue;
    if (questions.some((q) => q.answer.toLowerCase() === answer.toLowerCase())) continue;

    // Drop questions that are not grounded in the study material.
    const grounded = appearsIn(source, answer) || (appearsIn(source, concept) && appearsIn(source, evidence));
    if (!grounded) {
      droppedOffTopic++;
      continue;
    }
    seenConcepts.add(concept.toLowerCase());

    questions.push({
      id: makeId(8),
      concept: concept.slice(0, 60),
      prompt: prompt.slice(0, 260),
      answer: answer.slice(0, 80),
      explanation: explanation.slice(0, 320) || `${concept} is ${answer}.`,
      botBluffs: bluffs.slice(0, 4),
    });
  }

  if (questions.length < 4) {
    throw new Error(
      droppedOffTopic > 0
        ? 'The AI wrote questions that were not in your notes. Try again, or use more detailed notes.'
        : 'The AI returned too few usable questions. Try more detailed notes or another model.',
    );
  }

  // Backfill missing bluffs from other answers so every question is playable.
  const allAnswers = questions.map((q) => q.answer);
  return {
    id: `custom-${makeId(8)}`,
    title: title.slice(0, 44) || 'My Custom Deck',
    emoji: '📄',
    description: `${questions.length} questions generated from your notes.`,
    accent: 'cyan',
    questions: questions.map((q, i) => {
      const bluffs = [...q.botBluffs];
      const others = allAnswers.filter(
        (a) => a.toLowerCase() !== q.answer.toLowerCase() && sameForm(q.answer, a),
      );
      while (bluffs.length < 3 && others.length) {
        const candidate = others[(i + bluffs.length * 3) % others.length];
        if (!bluffs.some((b) => b.toLowerCase() === candidate.toLowerCase()) && candidate.toLowerCase() !== q.answer.toLowerCase()) {
          bluffs.push(candidate);
        } else {
          break;
        }
      }
      return { ...q, botBluffs: bluffs.slice(0, 4) };
    }),
  };
}

const MODEL_TIMEOUT_MS = 50000;
const FREE_BUDGET_MS = 75000;
const BYOK_TIMEOUT_MS = 45000;

async function callGemini(text: string, apiKey: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(text) }] }],
        generationConfig: { temperature: 0.9, responseMimeType: 'application/json' },
      }),
    },
    BYOK_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Gemini request failed (${res.status}). ${detail.slice(0, 140)}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!out) throw new Error('Gemini returned an empty response.');
  return out;
}

async function callOpenRouterModel(
  text: string,
  apiKey: string,
  model: string,
  timeoutMs: number,
): Promise<string> {
  const res = await fetchWithTimeout(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://isgudtek.github.io/cramjam/',
        'X-Title': 'CramJam',
      },
      body: JSON.stringify({
        model,
        temperature: 0.8,
        // Free models are reasoning models: they need room for thinking plus the JSON answer.
        max_tokens: 6000,
        messages: [
          { role: 'system', content: 'You output only valid JSON arrays. No markdown.' },
          { role: 'user', content: buildPrompt(text) },
        ],
      }),
    },
    timeoutMs,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`OpenRouter request failed (${res.status}). ${detail.slice(0, 140)}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string | null; reasoning?: string | null } }[];
  };
  const msg = data.choices?.[0]?.message;
  // Some free reasoning models put the answer in `reasoning` when content is empty.
  const out = (msg?.content || msg?.reasoning || '').trim();
  if (!out) throw new Error('OpenRouter returned an empty response.');
  return out;
}

/**
 * Try each free OpenRouter model in order; return the first usable deck raw text.
 * Each model has a time limit, and the whole loop has a budget, so the UI never hangs.
 */
async function callOpenRouter(
  text: string,
  apiKey: string,
  onStatus?: (message: string) => void,
): Promise<string> {
  let lastError: unknown = null;
  const deadline = Date.now() + FREE_BUDGET_MS;
  for (let i = 0; i < OPENROUTER_FREE_MODELS.length; i++) {
    const left = deadline - Date.now();
    if (left < 4000) break;
    const model = OPENROUTER_FREE_MODELS[i];
    onStatus?.(`Trying free model ${i + 1} of ${OPENROUTER_FREE_MODELS.length}…`);
    try {
      const raw = await callOpenRouterModel(text, apiKey, model, Math.min(MODEL_TIMEOUT_MS, left));
      // Reject answers that are not a usable, grounded question list before trying the next model.
      normalizeDeck(raw, 'probe', text);
      return raw;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('All free OpenRouter models are busy. Try again, or add your own key.');
}

async function callOpenAI(text: string, apiKey: string): Promise<string> {
  const res = await fetchWithTimeout(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.9,
        messages: [
          { role: 'system', content: 'You output only valid JSON arrays. No markdown.' },
          { role: 'user', content: buildPrompt(text) },
        ],
      }),
    },
    BYOK_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`OpenAI request failed (${res.status}). ${detail.slice(0, 140)}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const out = data.choices?.[0]?.message?.content ?? '';
  if (!out) throw new Error('OpenAI returned an empty response.');
  return out;
}

/** Generate a deck from notes. OpenRouter falls back to the built-in free model key. */
export async function generateDeckWithAI(
  text: string,
  apiKey: string,
  provider: LlmProvider,
  title: string,
  onStatus?: (message: string) => void,
): Promise<Deck> {
  let raw: string;
  if (provider === 'openrouter') {
    const effectiveKey = apiKey.trim() || OPENROUTER_DEFAULT_KEY;
    if (!effectiveKey) {
      throw new Error('No OpenRouter key is configured. Paste your own key, or switch to offline mode.');
    }
    raw = await callOpenRouter(text, effectiveKey, onStatus);
  } else if (provider === 'gemini') {
    raw = await callGemini(text, apiKey);
  } else {
    raw = await callOpenAI(text, apiKey);
  }
  const deck = normalizeDeck(raw, title, text);
  deck.emoji = provider === 'openrouter' ? '⚡' : provider === 'gemini' ? '✨' : '🧠';
  deck.accent = provider === 'gemini' ? 'amber' : 'cyan';
  return deck;
}

/**
 * Last-resort offline builder: blank out the key word of ordinary sentences.
 * Used when the notes have no clear "Term is definition" sentences.
 */
function buildClozeDeck(sentences: string[], title: string, fullText: string): Deck {
  const STOP = new Set([
    'about', 'after', 'again', 'against', 'also', 'because', 'been', 'before', 'being', 'between', 'both',
    'could', 'does', 'doing', 'down', 'during', 'each', 'from', 'have', 'having', 'here', 'into', 'just',
    'more', 'most', 'other', 'over', 'same', 'should', 'some', 'such', 'than', 'that', 'their', 'them',
    'then', 'there', 'these', 'they', 'this', 'those', 'through', 'under', 'very', 'were', 'what', 'when',
    'where', 'which', 'while', 'will', 'with', 'would', 'your', 'which', 'there', 'really', 'thing',
    'things', 'right', 'well', 'much', 'many', 'make', 'makes', 'made', 'like', 'need', 'needs', 'want',
    'know', 'think', 'going', 'gonna', 'yeah', 'okay', 'actually', 'basically', 'something', 'someone',
    'today', 'every', 'always', 'never', 'still', 'first', 'second', 'third', 'since', 'until', 'while',
    'using', 'used', 'uses', 'says', 'said', 'talk', 'talking', 'important', 'different', 'example',
    'happens', 'happen', 'occurs', 'occur', 'contains', 'contain', 'produces', 'produce', 'absorbs',
    'absorb', 'reflects', 'reflect', 'turns', 'turn', 'called', 'named', 'known', 'gives', 'give',
    'takes', 'take', 'comes', 'come', 'goes', 'looks', 'look', 'shows', 'show', 'helps', 'help',
    'starts', 'start', 'works', 'work', 'parts', 'part', 'kinds', 'kind', 'types', 'type', 'forms',
    'form', 'main', 'often', 'usually', 'simply', 'process', 'processes', 'reverse',
  ]);

  const freq = new Map<string, number>();
  for (const w of fullText.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? []) {
    if (STOP.has(w) || w.length < 5) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const keyTerms = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([w]) => w);

  const score = (w: string) => (freq.get(w.toLowerCase()) ?? 0) * 100 + Math.min(w.length, 12);

  const drafts: { sentence: string; word: string }[] = [];
  const seenWords = new Set<string>();
  for (const sentence of sentences) {
    if (sentence.split(/\s+/).length < 6) continue;
    const words = sentence.match(/[A-Za-z][A-Za-z-]{4,}/g) ?? [];
    let best = '';
    for (const w of words) {
      const low = w.toLowerCase();
      if (STOP.has(low) || seenWords.has(low)) continue;
      if (!best || score(w) > score(best)) best = w;
    }
    if (!best || best.length < 5) continue;
    seenWords.add(best.toLowerCase());
    drafts.push({ sentence, word: best });
    if (drafts.length >= 8) break;
  }

  if (drafts.length < 4) {
    throw new Error(
      'Could not find enough usable sentences in that text. Paste longer notes, or add a Gemini or OpenAI key for better AI generation.',
    );
  }

  const answers = drafts.map((d) => d.word);
  const questions: Question[] = drafts.map((d) => {
    const bluffs: string[] = [];
    const pool = [...answers, ...keyTerms, ...keyTerms.map((w) => w[0].toUpperCase() + w.slice(1))];
    for (const cand of pool) {
      if (bluffs.length >= 3) break;
      const c = cand.trim();
      if (!c || c.toLowerCase() === d.word.toLowerCase()) continue;
      if (!sameForm(d.word, c)) continue;
      if (bluffs.some((b) => b.toLowerCase() === c.toLowerCase())) continue;
      bluffs.push(c);
    }
    while (bluffs.length < 3) bluffs.push(['energy', 'water', 'light'][bluffs.length]);
    const blanked = d.sentence.replace(
      new RegExp(`\\b${d.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
      '______',
    );
    return {
      id: makeId(8),
      concept: d.word.slice(0, 60),
      prompt: blanked.slice(0, 260),
      answer: d.word.slice(0, 80),
      explanation: d.sentence.slice(0, 320),
      botBluffs: bluffs.slice(0, 3),
    };
  });

  return {
    id: `custom-${makeId(8)}`,
    title: title.slice(0, 44) || 'Notes Deck',
    emoji: '📝',
    description: `${questions.length} questions built offline from your notes.`,
    accent: 'amber',
    questions,
  };
}

/**
 * Offline fallback: turn definition-style sentences into cloze questions.
 * Works with zero API keys so a judge can still upload notes and play.
 */
export function generateDeckOffline(text: string, title: string): Deck {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 24 && s.length < 300);

  interface Draft {
    concept: string;
    definition: string;
    sentence: string;
  }
  const drafts: Draft[] = [];

  for (const sentence of sentences) {
    // "Term is/are/means/refers to definition..."
    const m1 = sentence.match(
      /^(.{3,48}?)\s+(?:is|are)\s+(?:called\s+|known\s+as\s+|defined\s+as\s+)?(.{18,200})$/i,
    );
    if (m1) {
      const concept = m1[1].replace(/^(the|a|an)\s+/i, '').trim();
      if (concept.split(' ').length <= 6 && concept.length >= 3) {
        drafts.push({ concept, definition: m1[2].replace(/\.$/, '').trim(), sentence });
        continue;
      }
    }
    // "Term: definition" or "Term — definition"
    const m2 = sentence.match(/^([A-Z][\w\s-]{2,40}?)\s*[:—-]\s+(.{18,200})$/);
    if (m2) {
      drafts.push({ concept: m2[1].trim(), definition: m2[2].replace(/\.$/, '').trim(), sentence });
    }
  }

  // Keep the shortest, cleanest definition per concept.
  const byConcept = new Map<string, Draft>();
  for (const d of drafts) {
    const key = d.concept.toLowerCase();
    const prev = byConcept.get(key);
    if (!prev || d.definition.length < prev.definition.length) byConcept.set(key, d);
  }

  const picked = [...byConcept.values()].filter((d) => d.definition.length >= 12).slice(0, 8);
  if (picked.length < 4) {
    // No definition-style sentences (e.g. a transcript). Fall back to key-word cloze questions.
    return buildClozeDeck(sentences, title, clean);
  }

  const shortDefs = picked.map((d) => {
    const words = d.definition.split(' ');
    const short = words.slice(0, 10).join(' ').replace(/[,;:]$/, '');
    return short.length > 66 ? `${short.slice(0, 63).trim()}…` : short;
  });

  const questions: Question[] = picked.map((d, i) => {
    const bluffs: string[] = [];
    const pool = [...shortDefs, ...picked.map((d) => d.concept)];
    for (let step = 1; step < pool.length && bluffs.length < 3; step++) {
      const cand = pool[(i + step) % pool.length];
      if (cand.toLowerCase() === shortDefs[i].toLowerCase() || bluffs.includes(cand)) continue;
      if (!sameForm(shortDefs[i], cand)) continue;
      bluffs.push(cand);
    }
    while (bluffs.length < 3) bluffs.push(['A statistical confidence interval', 'An unrelated historical event', 'A random sampling bias'][bluffs.length]);

    return {
      id: makeId(8),
      concept: d.concept.slice(0, 60),
      prompt: `Finish the definition: “${d.concept} is ______.”`,
      answer: shortDefs[i],
      explanation: d.sentence,
      botBluffs: bluffs,
    };
  });

  return {
    id: `custom-${makeId(8)}`,
    title: title.slice(0, 44) || 'Notes Deck',
    emoji: '📝',
    description: `${questions.length} questions built offline from your notes.`,
    accent: 'amber',
    questions,
  };
}
