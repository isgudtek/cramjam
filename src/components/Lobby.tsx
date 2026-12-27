import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bot,
  Check,
  Copy,
  Crown,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Play,
  Plus,
  Presentation,
  QrCode,
  Swords,
  Users,
  Youtube,
} from 'lucide-react';
import type { CreatorSource } from './DeckCreatorModal';
import type { Deck, GameMode, Snapshot } from '../types';
import { ACCENT_CLASSES } from '../data/presetDecks';
import { fetchDeckImage } from '../utils/showcase';
import { sound } from '../utils/sound';

/** QR image for a one-tap join link. */
function JoinQr({
  url,
  alt = 'QR code to join this room',
  className = 'h-36 w-36 rounded-2xl bg-white p-2 sm:h-44 sm:w-44',
}: {
  url: string;
  alt?: string;
  className?: string;
}) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { width: 440, margin: 1, color: { dark: '#1d1d1f', light: '#ffffff' } })
      .then((data) => {
        if (live) setSrc(data);
      })
      .catch(() => {
        /* the code below still works without the QR image */
      });
    return () => {
      live = false;
    };
  }, [url]);
  return src ? (
    <img src={src} alt={alt} className={className} />
  ) : (
    <div className={`animate-pulse rounded-2xl bg-black/[0.06] ${className.includes('w-') ? className.replace(/bg-\S+/g, '') : className}`} />
  );
}

interface LobbyProps {
  snapshot: Snapshot;
  selfId: string;
  isHost: boolean;
  decks: Deck[];
  selectedDeckId: string;
  onSelectDeck: (id: string) => void;
  mode: GameMode;
  onSelectMode: (m: GameMode) => void;
  onStart: () => void;
  onAddBot: () => void;
  onOpenCreator: (source: CreatorSource) => void;
  justCreatedId?: string | null;
  /** Ids of quizzes the user made, saved in this browser. */
  myDeckIds?: string[];
}

export function Lobby({
  snapshot,
  selfId,
  isHost,
  decks,
  selectedDeckId,
  onSelectDeck,
  mode,
  onSelectMode,
  onStart,
  onAddBot,
  onOpenCreator,
  justCreatedId,
  myDeckIds = [],
}: LobbyProps) {
  const [copied, setCopied] = useState<'code' | 'link' | 'jamlink' | null>(null);
  const { roomCode, solo, players } = snapshot;
  const classroom = snapshot.mode === 'CLASSROOM_JAM';
  const botCount = players.filter((p) => p.isBot).length;
  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];
  const baseLink = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
  const jamLink = `${baseLink}&jam=1`;
  const autoLink = `${baseLink}&auto=1`;
  const [deckPics, setDeckPics] = useState<Record<string, string>>({});

  const myIds = new Set(myDeckIds);
  const myDecks = decks.filter((d) => myIds.has(d.id));
  const presetDecks = decks.filter((d) => !myIds.has(d.id));

  const renderDeck = (deck: Deck) => {
    const accent = ACCENT_CLASSES[deck.accent];
    const active = deck.id === selectedDeckId;
    const pic = deck.image || deckPics[deck.id] || '';
    const mine = myIds.has(deck.id);
    return (
      <button
        key={deck.id}
        type="button"
        onClick={() => {
          sound.pop();
          onSelectDeck(deck.id);
        }}
        className={`group flex flex-col overflow-hidden rounded-[24px] text-left transition-all duration-300 ${
          active
            ? 'bg-white shadow-card ring-2 ring-accent'
            : 'bg-white shadow-card ring-1 ring-black/[0.04] hover:-translate-y-0.5 hover:shadow-lift'
        }`}
      >
        <div className="relative h-28 overflow-hidden bg-gradient-to-br from-accent/15 via-[#f7f8fb] to-[#eef3fb]">
          {pic ? (
            <img
              src={pic}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:-translate-y-[5.5%] group-hover:scale-[1.12] group-hover:duration-[3500ms] group-hover:ease-linear motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-4xl" aria-hidden="true">
              {deck.emoji}
            </div>
          )}
          {active && (
            <span className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-accent text-white shadow-card">
              <Check size={14} strokeWidth={3} />
            </span>
          )}
          {(deck.id === justCreatedId || deck.group || mine) && (
            <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
              {deck.id === justCreatedId && (
                <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-white shadow-card">
                  Just created
                </span>
              )}
              {deck.group && (
                <span className="inline-flex max-w-[calc(100%-3.5rem)] items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-card backdrop-blur">
                  <span className="truncate">{deck.group}</span>
                </span>
              )}
              {mine && (
                <span className="inline-flex items-center rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-card backdrop-blur">
                  Created by me
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col p-5">
          <p className="line-clamp-1 text-[16px] font-semibold leading-snug tracking-tight text-ink">
            {deck.title}
          </p>
          <p className="mt-1.5 line-clamp-2 min-h-[2.4rem] text-[13px] leading-relaxed text-muted">
            {deck.description}
          </p>
          <p className={`mt-3 text-[12px] font-medium ${accent.text}`}>{deck.questions.length} questions</p>
        </div>
      </button>
    );
  };

  // Deck cards use the showcase card picture. Fetch a free picture by title when the deck has none.
  useEffect(() => {
    let live = true;
    for (const deck of decks) {
      if (deck.image) continue;
      void fetchDeckImage(deck.title).then((pic) => {
        if (live && pic?.image) setDeckPics((p) => ({ ...p, [deck.id]: pic.image }));
      });
    }
    return () => {
      live = false;
    };
  }, [decks]);

  const copy = async (kind: 'code' | 'link' | 'jamlink') => {
    const value = kind === 'code' ? roomCode : kind === 'jamlink' ? jamLink : baseLink;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard may be blocked — the code is visible anyway */
    }
    setCopied(kind);
    sound.pop();
    window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-20 pt-8">
      {/* Room code */}
      {!solo && classroom ? (
        <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#0b1b33] via-[#102a4c] to-[#0a3a6b] p-7 text-white shadow-lift sm:p-9">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#4aa8ff]/25 blur-3xl" aria-hidden="true" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white/85">
                <Presentation size={12} /> Classroom Jam · live class raid
              </span>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Project this screen. Students scan to join.
              </h2>
              <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/75">
                The QR code opens CramJam and joins this room in one tap. No account, no typing. When you press Start,
                the whole class fights one Exam Boss together.
              </p>
              <div className="mt-6 flex gap-2.5">
                {roomCode.split('').map((letter, i) => (
                  <span
                    key={i}
                    className="grid h-16 w-14 place-items-center rounded-2xl bg-white/10 text-3xl font-semibold text-white ring-1 ring-white/15 sm:h-20 sm:w-16 sm:text-4xl"
                  >
                    {letter}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[13px] text-white/70">
                Join window: no timer. Students can join while you stay on this screen. Start locks the room.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copy('code')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-white/15"
                >
                  {copied === 'code' ? <Check size={13} className="text-[#6ee7a0]" /> : <Copy size={13} />}
                  {copied === 'code' ? 'Copied' : 'Copy code'}
                </button>
                <button
                  type="button"
                  onClick={() => void copy('jamlink')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-white/15"
                >
                  {copied === 'jamlink' ? <Check size={13} className="text-[#6ee7a0]" /> : <Link2 size={13} />}
                  {copied === 'jamlink' ? 'Copied' : 'Copy join link'}
                </button>
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 justify-self-center rounded-[24px] bg-white/10 p-4 ring-1 ring-white/15">
              <JoinQr url={jamLink} alt="QR code to join this Classroom Jam" />
              <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/80">
                <QrCode size={13} /> Scan to join in one tap
              </p>
            </div>
          </div>
        </section>
      ) : !solo ? (
        <section className="card p-6 sm:p-8">
          <div className="flex flex-col items-center gap-7 text-center lg:flex-row lg:items-center lg:text-left">
            <div className="flex-1">
              <span className="pill">
                <Users size={12} className="text-accent" /> Study arena open
              </span>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink">Invite your cram crew</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Share the code, the link, or the QR code. Friends scan it and drop straight into this room. No account
                needed.
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                <span className="font-semibold text-ink">Join window:</span> no timer. Friends can join for as long as you
                stay on this lobby screen. When you press <span className="font-semibold text-ink">Start Match</span>, the room locks and new players cannot join.
              </p>
            </div>
            <div className="flex w-full flex-col items-center gap-4 sm:w-auto sm:flex-row sm:items-center lg:shrink-0">
              <div className="flex flex-col items-center gap-3">
                <div className="flex gap-2">
                  {roomCode.split('').map((letter, i) => (
                    <span
                      key={i}
                      className="grid h-14 w-12 place-items-center rounded-2xl bg-black/[0.04] text-2xl font-semibold text-ink"
                    >
                      {letter}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => void copy('code')} className="btn-secondary px-3.5 py-1.5 text-[13px]">
                    {copied === 'code' ? <Check size={13} className="text-positive" /> : <Copy size={13} />}
                    {copied === 'code' ? 'Copied' : 'Copy code'}
                  </button>
                  {!solo && (
                    <button type="button" onClick={() => void copy('link')} className="btn-secondary px-3.5 py-1.5 text-[13px]">
                      {copied === 'link' ? <Check size={13} className="text-positive" /> : <Link2 size={13} />}
                      {copied === 'link' ? 'Copied' : 'Copy invite link'}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-center gap-2 rounded-[24px] bg-gradient-to-b from-[#f7f8fb] to-white p-3 ring-1 ring-black/[0.06]">
                <JoinQr
                  url={autoLink}
                  alt={`QR code to join room ${roomCode}`}
                  className="h-32 w-32 rounded-2xl bg-white p-2 shadow-card sm:h-36 sm:w-36"
                />
                <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted">
                  <QrCode size={13} className="text-accent" /> Scan to join
                </p>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="card flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:justify-between sm:p-8 sm:text-left">
          <div>
            <span className="pill">
              <Bot size={12} className="text-accent" /> Solo demo mode
            </span>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
              Ready when you are, {players.find((p) => p.id === selfId)?.name ?? 'player'}.
            </h2>
          </div>
          <p className="max-w-xs text-[13px] leading-relaxed text-muted">
            You are playing against AI study bots. Change deck or mode below, then start.
          </p>
        </section>
      )}

      {/* Players */}
      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-ink">
            {classroom ? 'Class in the room' : 'Players'} <span className="font-normal text-faint">({players.length})</span>
          </h3>
          {isHost && botCount < 5 && (
            <button
              type="button"
              onClick={() => {
                sound.pop();
                onAddBot();
              }}
              className="btn-secondary px-3.5 py-1.5 text-[13px]"
            >
              <Plus size={13} /> Add bot
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {players.map((p) => (
            <div
              key={p.id}
              className={`flex animate-pop-in items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-card ${
                p.id === selfId ? 'ring-2 ring-accent/60' : ''
              }`}
            >
              <span className="text-2xl">{p.avatar}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-ink">
                  {p.name} {p.id === selfId && <span className="text-xs font-normal text-faint">(you)</span>}
                </p>
                <p className="flex items-center gap-1 text-[11px] font-medium text-faint">
                  {p.isHost && (
                    <>
                      <Crown size={11} className="text-[#b25000]" /> Host
                    </>
                  )}
                  {p.isBot && (
                    <>
                      <Bot size={11} className="text-accent" /> Bot
                    </>
                  )}
                  {!p.isHost && !p.isBot && 'Player'}
                </p>
              </div>
            </div>
          ))}
          {players.length < 2 && (
            <div className="flex items-center gap-2.5 rounded-2xl border-[0.5px] border-dashed border-black/20 px-4 py-3 text-[13px] text-muted">
              <Loader2 size={15} className="animate-spin" /> Waiting for friends…
            </div>
          )}
        </div>
      </section>

      {/* Host setup controls */}
      {isHost ? (
        <>
          {/* Classroom rules or mode picker */}
          {classroom ? (
            <section className="mt-10 rounded-[20px] bg-white/70 p-5 ring-1 ring-black/[0.05]">
              <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                <Presentation size={15} className="text-accent" /> Classroom Jam rules
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Boss Raid for a whole class. Boss HP grows with every student who joins. Students answer on their
                phones: correct answers deal damage, streaks multiply it, and every round moves on by itself. You can
                add a bot to test the flow alone.
              </p>
            </section>
          ) : (
          <section className="mt-10">
            <h3 className="mb-3 text-[15px] font-semibold text-ink">Game mode</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  sound.pop();
                  onSelectMode('BLUFF');
                }}
                className={`p-5 text-left ${mode === 'BLUFF' ? 'rounded-[20px] bg-white shadow-card ring-2 ring-accent' : 'tile'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[17px] font-semibold text-ink">🎭 Bluff &amp; Deduce</span>
                  {mode === 'BLUFF' && <Check size={18} className="text-accent" />}
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  Write a fake answer. Fool the room for +500. Find the truth for +1000.
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.pop();
                  onSelectMode('BOSS_RAID');
                }}
                className={`p-5 text-left ${mode === 'BOSS_RAID' ? 'rounded-[20px] bg-white shadow-card ring-2 ring-accent' : 'tile'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[17px] font-semibold text-ink">
                    <Swords size={17} className="text-accent" /> Boss Raid
                  </span>
                  {mode === 'BOSS_RAID' && <Check size={18} className="text-accent" />}
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  Speed trivia vs the Exam Boss. Answer fast, stack streaks, deal critical damage.
                </p>
              </button>
            </div>
          </section>
          )}

          {/* Start button stays above the deck list so it is always in reach */}
          <div className="mt-8 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => {
                sound.streak(2);
                onStart();
              }}
              disabled={!selectedDeck || selectedDeck.questions.length === 0}
              className="btn-primary w-full max-w-sm py-4 text-[17px]"
            >
              <Play size={18} fill="currentColor" /> {classroom ? 'Start Classroom Raid' : 'Start Match'}
            </button>
            <p className="text-[13px] text-faint">
              {classroom ? 'Classroom Jam' : mode === 'BLUFF' ? 'Bluff & Deduce' : 'Boss Raid'} · {selectedDeck?.title ?? 'No deck'}
            </p>
          </div>

          {/* Decks: the 3 creation cards first, then the study decks in the same format as showcase cards */}
          <section className="mt-10">
            <h3 className="mb-3 text-[15px] font-semibold text-ink">
              {classroom ? "Pick today's quiz" : 'Pick a study deck'}
            </h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  { source: 'file', label: 'Create from PDF / DOC', hint: 'Upload a PDF or Word file', icon: FileUp },
                  { source: 'web', label: 'Create from website', hint: 'Paste a webpage link', icon: Globe },
                  { source: 'youtube', label: 'Create from YouTube video', hint: 'Use the video script', icon: Youtube },
                ] as { source: CreatorSource; label: string; hint: string; icon: typeof FileUp }[]
              ).map(({ source, label, hint, icon: Icon }) => (
                <button
                  key={source}
                  type="button"
                  onClick={() => {
                    sound.pop();
                    onOpenCreator(source);
                  }}
                  className="group flex flex-col overflow-hidden rounded-[24px] border border-dashed border-black/20 bg-white/70 text-left transition-all duration-200 hover:border-accent/50 hover:bg-accent/[0.04] active:scale-[0.98]"
                >
                  <div className="grid h-28 place-items-center bg-gradient-to-br from-accent/10 via-[#f7f8fb] to-[#eef3fb] text-accent">
                    <Icon size={28} />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <span className="text-[15px] font-semibold text-accent">{label}</span>
                    <span className="mt-1 text-[13px] leading-relaxed text-muted">{hint}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {myDecks.length > 0 && (
            <section className="mt-10" aria-labelledby="created-by-me-title">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 id="created-by-me-title" className="text-[15px] font-semibold text-ink">
                  Created by me
                </h3>
                <span className="text-[12px] text-faint">Saved in this browser</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{myDecks.map(renderDeck)}</div>
            </section>
          )}

          {presetDecks.length > 0 && (
            <section className="mt-10" aria-labelledby="starter-decks-title">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 id="starter-decks-title" className="text-[15px] font-semibold text-ink">
                  Starter decks
                </h3>
                <span className="text-[12px] text-faint">Ready to play</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{presetDecks.map(renderDeck)}</div>
            </section>
          )}
        </>
      ) : (
        <section className="card mt-10 flex flex-col items-center gap-2 p-8 text-center">
          <Loader2 size={22} className="animate-spin text-accent" />
          <p className="text-[17px] font-semibold text-ink">Waiting for the host to start…</p>
          <p className="text-[14px] text-muted">The host is choosing a deck and game mode. You are in the room.</p>
        </section>
      )}
    </div>
  );
}
