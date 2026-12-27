import type { Deck, Question } from '../types';

/** Base URL of the CramJam Worker (same host as the AI proxy and page reader). */
export const API_BASE = (
  (import.meta.env.VITE_AI_PROXY_URL as string | undefined)?.trim() ||
  'https://cramjam-api.tazzcderq.workers.dev/ai'
).replace(/\/ai\/?$/, '');

/** Group labels in display order. The Worker picks one of these for each quiz. */
export const SHOWCASE_GROUPS = [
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

export interface ShowcaseItem {
  id: string;
  title: string;
  emoji: string;
  description: string;
  accent: Deck['accent'];
  group: string;
  image: string;
  imageCredit: string;
  creator: string;
  questionCount: number;
  createdAt: number;
}

const ACCENTS: Deck['accent'][] = ['lime', 'violet', 'rose', 'cyan', 'amber'];

function asItem(raw: unknown): ShowcaseItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.title !== 'string' || !r.id) return null;
  return {
    id: r.id,
    title: r.title,
    emoji: typeof r.emoji === 'string' && r.emoji ? r.emoji : '📚',
    description: typeof r.description === 'string' ? r.description : '',
    accent: ACCENTS.includes(r.accent as Deck['accent']) ? (r.accent as Deck['accent']) : 'lime',
    group: typeof r.group === 'string' && r.group ? r.group : 'General Study',
    image: typeof r.image === 'string' ? r.image : '',
    imageCredit: typeof r.imageCredit === 'string' ? r.imageCredit : '',
    creator: typeof r.creator === 'string' ? r.creator : '',
    questionCount: Number(r.questionCount) || 0,
    createdAt: Number(r.createdAt) || 0,
  };
}

function asDeck(raw: unknown, item: Partial<ShowcaseItem> = {}): Deck | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<Deck>;
  if (typeof d.title !== 'string' || !Array.isArray(d.questions)) return null;
  const questions = d.questions.filter(
    (q): q is Question =>
      Boolean(q) && typeof q.prompt === 'string' && typeof q.answer === 'string' && q.prompt.length > 0,
  );
  if (!questions.length) return null;
  return {
    id: typeof d.id === 'string' && d.id ? d.id : `showcase-${Date.now()}`,
    title: d.title,
    emoji: typeof d.emoji === 'string' && d.emoji ? d.emoji : item.emoji || '📚',
    description: typeof d.description === 'string' ? d.description : item.description || '',
    accent: ACCENTS.includes(d.accent as Deck['accent']) ? (d.accent as Deck['accent']) : item.accent || 'lime',
    questions: questions.map((q) => ({ ...q, botBluffs: Array.isArray(q.botBluffs) ? q.botBluffs : [] })),
    image: item.image || undefined,
    imageCredit: item.imageCredit || undefined,
    group: item.group || undefined,
    creator: item.creator || undefined,
  };
}

/** List the public quizzes, newest first. */
export async function fetchShowcase(): Promise<ShowcaseItem[]> {
  const res = await fetch(`${API_BASE}/showcase`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error('Could not load the showcase right now.');
  const data = (await res.json()) as { decks?: unknown };
  return (Array.isArray(data.decks) ? data.decks : [])
    .map(asItem)
    .filter((x): x is ShowcaseItem => Boolean(x))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Load one full quiz (with questions) from the showcase. */
export async function fetchShowcaseDeck(id: string): Promise<Deck> {
  const res = await fetch(`${API_BASE}/showcase?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error('That quiz is no longer in the showcase.');
  const data = (await res.json()) as { item?: unknown; deck?: unknown };
  const item = asItem(data.item) ?? undefined;
  const deck = asDeck(data.deck, item ?? {});
  if (!deck) throw new Error('That quiz could not be loaded.');
  return deck;
}

/** A free card picture for a deck title. Cached in memory and on the Worker. */
const imageCache = new Map<string, { image: string; imageCredit: string }>();

export async function fetchDeckImage(title: string): Promise<{ image: string; imageCredit: string } | null> {
  const key = title.trim().toLowerCase();
  if (!key) return null;
  const cached = imageCache.get(key);
  if (cached) return cached;
  try {
    const res = await fetch(`${API_BASE}/image?title=${encodeURIComponent(title)}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { image?: unknown; imageCredit?: unknown };
    const out = {
      image: typeof data.image === 'string' ? data.image : '',
      imageCredit: typeof data.imageCredit === 'string' ? data.imageCredit : '',
    };
    imageCache.set(key, out);
    return out;
  } catch {
    return null;
  }
}

/** Share a created quiz with the public showcase. Returns null when it fails. */
export async function publishDeck(deck: Deck, creator: string): Promise<ShowcaseItem | null> {
  try {
    const res = await fetch(`${API_BASE}/showcase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deck, creator, sourceUrl: deck.sourceUrl || undefined }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { item?: unknown };
    return asItem(data.item);
  } catch {
    return null;
  }
}
