import { useMemo, useState } from 'react';
import { ArrowRight, ImageIcon, Layers, Loader2, Play, RefreshCw, Sparkles, Swords } from 'lucide-react';
import type { Deck, GameMode } from '../types';
import { SHOWCASE_GROUPS, fetchShowcaseDeck, type ShowcaseItem } from '../utils/showcase';
import { sound } from '../utils/sound';

interface ShowcaseProps {
  items: ShowcaseItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onPlay: (deck: Deck, mode: GameMode) => void;
}

/** Static dot colours per group label, so Tailwind keeps the classes. */
const GROUP_DOT: Record<string, string> = {
  Science: 'bg-[#34c759]',
  Math: 'bg-[#0071e3]',
  History: 'bg-[#af52de]',
  Geography: 'bg-[#00a3a3]',
  'Language & Literature': 'bg-[#ff9500]',
  'Tech & Computers': 'bg-[#5856d6]',
  'Health & Medicine': 'bg-[#ff2d55]',
  'Business & Money': 'bg-[#a2845e]',
  'Arts & Culture': 'bg-[#ff6482]',
  'General Study': 'bg-[#8e8e93]',
};

function groupOf(item: ShowcaseItem): string {
  return SHOWCASE_GROUPS.includes(item.group) ? item.group : 'General Study';
}

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-[24px] bg-white shadow-card">
      <div className="h-36 animate-pulse bg-black/[0.05]" />
      <div className="space-y-2.5 p-5">
        <div className="h-4 w-2/3 animate-pulse rounded-full bg-black/[0.06]" />
        <div className="h-3 w-full animate-pulse rounded-full bg-black/[0.04]" />
        <div className="h-3 w-4/5 animate-pulse rounded-full bg-black/[0.04]" />
        <div className="mt-4 h-9 w-full animate-pulse rounded-full bg-black/[0.05]" />
      </div>
    </div>
  );
}

export function Showcase({ items, loading, error, onRefresh, onPlay }: ShowcaseProps) {
  const [filter, setFilter] = useState<string>('ALL');
  const [busy, setBusy] = useState<string>('');
  const [playError, setPlayError] = useState<string | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const byGroup = new Map<string, ShowcaseItem[]>();
    for (const item of items) {
      const g = groupOf(item);
      const list = byGroup.get(g);
      if (list) list.push(item);
      else byGroup.set(g, [item]);
    }
    return SHOWCASE_GROUPS.map((g) => ({ group: g, items: byGroup.get(g) ?? [] })).filter((s) => s.items.length > 0);
  }, [items]);

  const visibleGroups = filter === 'ALL' ? groups : groups.filter((g) => g.group === filter);
  const totalQuestions = useMemo(() => items.reduce((n, i) => n + i.questionCount, 0), [items]);

  const play = async (item: ShowcaseItem, mode: GameMode) => {
    if (busy) return;
    setPlayError(null);
    setBusy(`${item.id}:${mode}`);
    try {
      sound.pop();
      const deck = await fetchShowcaseDeck(item.id);
      onPlay(deck, mode);
    } catch (e) {
      setPlayError(e instanceof Error ? e.message : 'Could not load that quiz. Try again.');
      setBusy('');
    }
  };

  return (
    <section
      id="showcase"
      aria-labelledby="showcase-title"
      className="relative mt-16 scroll-mt-24 overflow-hidden rounded-[32px] bg-gradient-to-b from-[#f7f8fb] via-white to-[#f4f6fb] p-6 ring-1 ring-black/[0.05] sm:p-9"
    >
      {/* soft decorative glow */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-accent/[0.09] blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 -right-16 h-72 w-72 rounded-full bg-[#af52de]/[0.07] blur-3xl" aria-hidden="true" />

      <div className="relative">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="pill bg-white shadow-card">
              <Sparkles size={12} className="text-accent" /> Community Showcase
            </span>
            <h2 id="showcase-title" className="mt-4 text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
              Study from everyone&apos;s notes.
            </h2>
            <p className="mt-2.5 text-[15px] leading-relaxed text-muted sm:text-[16px]">
              Every quiz made in CramJam lands here. The AI files it into a group and finds a picture for it, so you
              can pick a card and play right away. No account, no link to hunt for.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.tick();
              onRefresh();
            }}
            disabled={loading}
            className="btn-secondary px-4 py-2 text-[13px]"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {/* Stat strip */}
        <div className="mt-5 flex flex-wrap items-center gap-2 text-[12px] font-medium text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-card">
            <Layers size={13} className="text-accent" /> {items.length} {items.length === 1 ? 'quiz' : 'quizzes'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-card">
            {groups.length} {groups.length === 1 ? 'group' : 'groups'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-card">
            {totalQuestions} questions ready to play
          </span>
        </div>

        {/* Group chips */}
        {groups.length > 0 && (
          <div className="scroll-thin mt-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter quizzes by group">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'ALL'}
              onClick={() => {
                sound.tick();
                setFilter('ALL');
              }}
              className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition-all duration-200 ${
                filter === 'ALL' ? 'bg-ink text-white shadow-card' : 'bg-white text-muted shadow-card hover:text-ink'
              }`}
            >
              All groups
            </button>
            {groups.map(({ group, items: list }) => (
              <button
                key={group}
                type="button"
                role="tab"
                aria-selected={filter === group}
                onClick={() => {
                  sound.tick();
                  setFilter(group);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition-all duration-200 ${
                  filter === group ? 'bg-ink text-white shadow-card' : 'bg-white text-muted shadow-card hover:text-ink'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${GROUP_DOT[group] ?? 'bg-black/30'}`} />
                {group}
                <span className={filter === group ? 'text-white/60' : 'text-faint'}>{list.length}</span>
              </button>
            ))}
          </div>
        )}

        {playError && (
          <p className="mt-4 rounded-2xl bg-[#ff3b30]/[0.08] px-4 py-3 text-sm font-medium text-negative ring-1 ring-[#ff3b30]/20">
            {playError}
          </p>
        )}

        {error && !loading && items.length === 0 && (
          <div className="mt-8 rounded-[24px] bg-white/80 p-8 text-center shadow-card">
            <p className="text-[15px] font-semibold text-ink">The showcase is taking a nap.</p>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <button type="button" onClick={onRefresh} className="btn-secondary mx-auto mt-4 px-4 py-2 text-sm">
              <RefreshCw size={14} /> Try again
            </button>
          </div>
        )}

        {loading && items.length === 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="mt-8 rounded-[24px] border border-dashed border-black/15 bg-white/70 p-10 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 text-accent">
              <ImageIcon size={22} />
            </div>
            <p className="mt-4 text-[16px] font-semibold text-ink">No quizzes in the showcase yet.</p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
              Create a quiz with the buttons above. It will show up here with its group and picture, so the next
              student can play it.
            </p>
          </div>
        )}

        {/* Grouped quiz sections */}
        {!loading && visibleGroups.length > 0 && (
          <div className="mt-8 space-y-10">
            {visibleGroups.map(({ group, items: list }) => (
              <div key={group}>
                <div className="mb-4 flex items-center gap-2.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${GROUP_DOT[group] ?? 'bg-black/30'}`} />
                  <h3 className="text-[15px] font-semibold tracking-tight text-ink">{group}</h3>
                  <span className="text-[12px] font-medium text-faint">
                    {list.length} {list.length === 1 ? 'quiz' : 'quizzes'}
                  </span>
                  <span className="ml-2 h-px flex-1 bg-black/[0.06]" aria-hidden="true" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((item) => {
                    const showImage = Boolean(item.image) && !broken[item.id];
                    const bluffBusy = busy === `${item.id}:BLUFF`;
                    const bossBusy = busy === `${item.id}:BOSS_RAID`;
                    return (
                      <article
                        key={item.id}
                        className="group flex flex-col overflow-hidden rounded-[24px] bg-white shadow-card ring-1 ring-black/[0.04] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
                      >
                        <div className="relative h-36 overflow-hidden bg-gradient-to-br from-accent/15 via-[#f7f8fb] to-[#eef3fb]">
                          {showImage ? (
                            <img
                              src={item.image}
                              alt=""
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => setBroken((b) => ({ ...b, [item.id]: true }))}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="grid h-full w-full place-items-center text-5xl" aria-hidden="true">
                              {item.emoji}
                            </div>
                          )}
                          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-card backdrop-blur">
                            <span className={`h-1.5 w-1.5 rounded-full ${GROUP_DOT[groupOf(item)] ?? 'bg-black/30'}`} />
                            {groupOf(item)}
                          </span>
                        </div>
                        <div className="flex flex-1 flex-col p-5">
                          <h4 className="line-clamp-1 text-[16px] font-semibold leading-snug tracking-tight text-ink">
                            {item.title}
                          </h4>
                          <p className="mt-1.5 line-clamp-2 min-h-[2.4rem] text-[13px] leading-relaxed text-muted">
                            {item.description || 'A study quiz shared with the CramJam community.'}
                          </p>
                          <p className="mt-3 text-[12px] font-medium text-faint">
                            {item.questionCount} questions
                            {item.creator ? ` · by ${item.creator}` : ''}
                          </p>
                          <div className="mt-4 flex gap-2">
                            <button
                              type="button"
                              onClick={() => void play(item, 'BLUFF')}
                              disabled={Boolean(busy)}
                              className="btn-primary flex-1 px-3 py-2 text-[13px]"
                            >
                              {bluffBusy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
                              {bluffBusy ? 'Loading…' : 'Play Bluff'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void play(item, 'BOSS_RAID')}
                              disabled={Boolean(busy)}
                              title="Play Boss Raid"
                              className="btn-secondary px-3 py-2 text-[13px]"
                            >
                              {bossBusy ? <Loader2 size={14} className="animate-spin" /> : <Swords size={14} />}
                              <span className="hidden sm:inline">Boss Raid</span>
                            </button>
                          </div>
                          {showImage && item.imageCredit && (
                            <p className="mt-2.5 truncate text-[10px] text-faint" title={item.imageCredit}>
                              {item.imageCredit}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {items.length > 0 && (
          <p className="mt-8 flex items-center justify-center gap-1.5 text-[13px] text-faint">
            Made a deck? Share it here. <ArrowRight size={13} /> Create one above.
          </p>
        )}
      </div>
    </section>
  );
}
