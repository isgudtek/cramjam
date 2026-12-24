import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Bot,
  FileUp,
  LogIn,
  Shuffle,
  Sparkles,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import type { GameMode, PlayerProfile } from '../types';
import logo from '../assets/logo.webp';
import { randomAvatar, randomName } from '../utils/names';
import { sound } from '../utils/sound';

interface LandingHeroProps {
  profile: PlayerProfile;
  onProfileChange: (p: PlayerProfile) => void;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onDemo: (mode: GameMode) => void;
  initialRoom: string;
  busy: boolean;
  error: string | null;
}

export function LandingHero({
  profile,
  onProfileChange,
  onCreate,
  onJoin,
  onDemo,
  initialRoom,
  busy,
  error,
}: LandingHeroProps) {
  const [code, setCode] = useState<string[]>(() => {
    const clean = initialRoom.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    return [clean[0] ?? '', clean[1] ?? '', clean[2] ?? '', clean[3] ?? ''];
  });
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const joinReady = code.every((c) => c.length === 1);

  useEffect(() => {
    if (initialRoom && /^[A-Z]{4}$/i.test(initialRoom)) {
      inputsRef.current[3]?.focus();
    }
  }, [initialRoom]);

  const setChar = (index: number, raw: string) => {
    const letters = raw.toUpperCase().replace(/[^A-Z]/g, '');
    if (!letters) {
      setCode((prev) => prev.map((c, i) => (i === index ? '' : c)));
      return;
    }
    setCode((prev) => {
      const next = [...prev];
      for (let i = 0; i < letters.length && index + i < 4; i++) {
        next[index + i] = letters[i];
      }
      return next;
    });
    sound.tick();
    const nextIndex = Math.min(3, index + letters.length);
    inputsRef.current[nextIndex]?.focus();
    inputsRef.current[nextIndex]?.select();
  };

  const handleBack = (index: number) => {
    if (code[index]) {
      setCode((prev) => prev.map((c, i) => (i === index ? '' : c)));
      return;
    }
    if (index > 0) {
      inputsRef.current[index - 1]?.focus();
      setCode((prev) => prev.map((c, i) => (i === index - 1 ? '' : c)));
    }
  };

  const submitJoin = () => {
    if (!joinReady || busy) return;
    sound.pop();
    onJoin(code.join(''));
  };

  const reroll = () => {
    sound.pop();
    onProfileChange({ name: randomName(), avatar: randomAvatar() });
  };

  const cycleAvatar = () => {
    sound.tick();
    let next = randomAvatar();
    for (let i = 0; i < 6 && next === profile.avatar; i++) next = randomAvatar();
    onProfileChange({ ...profile, avatar: next });
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-20 pt-14 sm:pt-20">
      {/* Hero */}
      <div className="mx-auto max-w-3xl text-center">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="pill">
            <Sparkles size={12} className="text-accent" /> Agora EdTech Sprint
          </span>
          <span className="pill">
            <Users size={12} /> Live multiplayer study arena
          </span>
        </div>

        <h1 className="mx-auto mt-6 flex justify-center">
          <img
            src={logo}
            alt="CramJam"
            width={720}
            height={464}
            className="h-auto w-full max-w-[240px] select-none sm:max-w-[320px]"
            draggable={false}
          />
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted sm:text-xl">
          Bluff your friends. Raid the exam boss. Walk away with a 60-second cheat sheet.{' '}
          <span className="font-medium text-ink">No login. No downloads. Just play.</span>
        </p>

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => {
              sound.pop();
              arenaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            aria-label="Start: scroll to Create Study Arena and Join With Code"
            className="group inline-flex flex-col items-center gap-0.5 rounded-2xl px-5 py-2 text-[13px] font-semibold tracking-tight text-ink transition-opacity hover:opacity-80"
          >
            Start
            <ChevronDown
              size={18}
              className="animate-bounce text-accent [animation-duration:2s] motion-reduce:animate-none"
            />
          </button>
        </div>

        {/* Profile picker */}
        <div className="mt-8 inline-flex flex-wrap items-center justify-center gap-3 rounded-full bg-white py-1.5 pl-1.5 pr-2 shadow-card">
          <button
            type="button"
            onClick={cycleAvatar}
            title="Tap to change avatar"
            className="grid h-10 w-10 place-items-center rounded-full bg-black/[0.05] text-xl transition-transform duration-200 hover:scale-105 active:scale-95"
          >
            {profile.avatar}
          </button>
          <div className="min-w-0 text-left">
            <p className="label leading-none">Playing as</p>
            <input
              value={profile.name}
              maxLength={24}
              onChange={(e) => onProfileChange({ ...profile, name: e.target.value })}
              onBlur={() => {
                if (!profile.name.trim()) onProfileChange({ ...profile, name: randomName() });
              }}
              aria-label="Your study nickname"
              className="mt-0.5 w-44 border-b border-transparent bg-transparent text-[15px] font-semibold text-ink transition-colors focus:border-accent"
            />
          </div>
          <button type="button" onClick={reroll} className="btn-quiet">
            <Shuffle size={13} /> Reroll
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-auto mt-6 flex max-w-2xl items-start gap-2.5 rounded-2xl bg-[#ff3b30]/[0.08] px-4 py-3 text-sm font-medium text-negative ring-1 ring-[#ff3b30]/20">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Two action cards */}
      <div ref={arenaRef} className="mt-10 grid scroll-mt-24 gap-4 md:mt-12 md:grid-cols-2">
        {/* Create */}
        <section className="card flex flex-col p-7 sm:p-8">
          <div className="flex items-start justify-between">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-accent/10 text-accent">
              <Users size={21} />
            </div>
            <span className="pill">Host</span>
          </div>
          <h2 className="mt-5 text-2xl font-semibold tracking-tight text-ink">Create Study Arena</h2>
          <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted">
            Spin up a room, get a 4-letter code, and invite friends from any device. Pick a deck or build a
            self-assessment quiz from your own study material: lecture notes, a PDF or Word file, a webpage link, or a
            YouTube video with captions.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              sound.pop();
              onCreate();
            }}
            className="btn-primary mt-7 w-full py-3.5 text-base"
          >
            {busy ? 'Opening room…' : 'Create Study Arena'}
            <ArrowRight size={17} />
          </button>
        </section>

        {/* Join */}
        <section className="card flex flex-col p-7 sm:p-8">
          <div className="flex items-start justify-between">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-black/[0.05] text-ink">
              <LogIn size={21} />
            </div>
            <span className="pill">Player</span>
          </div>
          <h2 className="mt-5 text-2xl font-semibold tracking-tight text-ink">Join With Code</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            Ask the host for the 4-letter room code. Type it above and press <span className="font-semibold text-ink">Join Room</span>. That is all.
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            There is no timer. You can join for as long as the host stays in the lobby. When the host presses{' '}
            <span className="font-semibold text-ink">Start Match</span>, the room locks and new players cannot join.
          </p>
          <form
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              submitJoin();
            }}
          >
            <div className="flex items-center justify-between gap-2.5">
              {[0, 1, 2, 3].map((i) => (
                <input
                  key={i}
                  ref={(el) => {
                    inputsRef.current[i] = el;
                  }}
                  value={code[i]}
                  onChange={(e) => setChar(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace') {
                      e.preventDefault();
                      handleBack(i);
                    }
                  }}
                  onFocus={(e) => e.target.select()}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={4}
                  aria-label={`Room code letter ${i + 1}`}
                  className="h-14 w-full rounded-2xl bg-black/[0.04] text-center text-2xl font-semibold uppercase tracking-wide text-ink transition-shadow duration-200 focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,113,227,0.25)] focus:ring-1 focus:ring-accent"
                />
              ))}
            </div>
            <button type="submit" disabled={!joinReady || busy} className="btn-secondary mt-6 w-full py-3.5 text-base">
              {busy ? 'Joining…' : 'Join Room'}
              <ArrowRight size={17} />
            </button>
          </form>
        </section>
      </div>

      {/* Instant demo */}
      <section className="card mt-4 flex flex-col gap-5 p-7 sm:flex-row sm:items-center sm:p-8">
        <div className="flex-1">
          <p className="text-[19px] font-semibold tracking-tight text-ink">Testing alone or short on time?</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
            Jump straight into a full match against 3 AI study bots. No room code needed.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:items-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              sound.streak(3);
              onDemo('BLUFF');
            }}
            className="btn-primary px-6 py-3"
          >
            <Zap size={17} fill="currentColor" /> Instant Demo Match
            <span className="hidden text-xs font-medium opacity-70 sm:inline">(vs bots)</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              sound.hit();
              onDemo('BOSS_RAID');
            }}
            className="text-[13px] font-medium text-accent transition-colors hover:text-accent-hover disabled:opacity-40"
          >
            <Swords size={12} className="mr-1 inline" /> or try the Boss Raid demo
          </button>
        </div>
      </section>

      {/* Feature strip */}
      <div className="mt-12 grid gap-6 text-[14px] text-muted sm:grid-cols-3">
        <div className="flex items-start gap-3">
          <Bot size={19} className="mt-0.5 shrink-0 text-accent" />
          <span>3 instant decks + bots for offline play</span>
        </div>
        <div className="flex items-start gap-3">
          <FileUp size={19} className="mt-0.5 shrink-0 text-accent" />
          <span>Turn lecture PDFs or notes into a game deck</span>
        </div>
        <div className="flex items-start gap-3">
          <Sparkles size={19} className="mt-0.5 shrink-0 text-accent" />
          <span>End every match with a 60-second cheat sheet</span>
        </div>
      </div>
    </div>
  );
}
