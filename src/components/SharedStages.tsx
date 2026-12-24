import { Crown, Flame, Timer } from 'lucide-react';
import type { Player, Snapshot } from '../types';

/* ------------------------------------------------------------------ */
/* Question prompt (blank filled with the answer when revealed)        */
/* ------------------------------------------------------------------ */

export function PromptText({ prompt, answer, filled = false }: { prompt: string; answer: string; filled?: boolean }) {
  if (!filled) return <>{prompt}</>;
  const blank = /_{2,}/;
  const filledAnswer = (
    <span className="mx-0.5 inline-block rounded-lg bg-positive/10 px-1.5 font-bold text-positive">{answer}</span>
  );
  if (blank.test(prompt)) {
    const parts = prompt.split(blank);
    return (
      <>
        {parts.map((part, i) => (
          <span key={i}>
            {part}
            {i < parts.length - 1 && filledAnswer}
          </span>
        ))}
      </>
    );
  }
  return (
    <>
      {prompt} {filledAnswer}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Timer bar                                                           */
/* ------------------------------------------------------------------ */

export function TimerBar({
  remainingMs,
  durationMs,
  paused = false,
}: {
  remainingMs: number;
  durationMs: number;
  paused?: boolean;
}) {
  const pct = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  const danger = pct <= 0.25;
  const warn = pct <= 0.5;

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-faint">
        <span className="inline-flex items-center gap-1.5">
          <Timer size={13} />
          {paused ? 'Get ready' : danger ? 'Hurry' : 'Time left'}
        </span>
        <span
          className={`text-[15px] font-semibold leading-none tabular-nums ${
            danger ? 'animate-pulse text-negative' : warn ? 'text-[#b25000]' : 'text-ink'
          }`}
        >
          {Math.max(0, seconds)}s
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
            danger ? 'bg-negative' : warn ? 'bg-[#ff9500]' : 'bg-accent'
          }`}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Player chips (submitted / voted / answered progress)                */
/* ------------------------------------------------------------------ */

export function PlayerProgress({
  players,
  doneIds,
  selfId,
  label,
}: {
  players: Player[];
  doneIds: string[];
  selfId: string;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {players.map((p) => {
        const done = doneIds.includes(p.id);
        return (
          <div
            key={p.id}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors duration-200 ${
              done ? 'bg-accent/10 text-accent' : 'bg-black/[0.05] text-muted'
            }`}
            title={done ? `${p.name} ${label}` : `${p.name} is thinking…`}
          >
            <span className="text-base leading-none">{p.avatar}</span>
            <span className="max-w-[110px] truncate">{p.name}</span>
            {p.id === selfId && <span className="opacity-60">(you)</span>}
            <span className="ml-0.5">{done ? '✓' : <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-black/25" />}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Player score strip                                                  */
/* ------------------------------------------------------------------ */

export function ScoreStrip({ players, selfId }: { players: Player[]; selfId: string }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {sorted.map((p, i) => (
        <div
          key={p.id}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ${
            p.id === selfId ? 'bg-accent/10 text-accent' : 'bg-black/[0.05] text-muted'
          }`}
        >
          <span className="opacity-60">#{i + 1}</span>
          <span className="text-sm leading-none">{p.avatar}</span>
          <span className="max-w-[96px] truncate">{p.name}</span>
          <span className="tabular-nums font-semibold">{p.score.toLocaleString()}</span>
          {p.streak >= 2 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ff9500]/15 px-1.5 text-[11px] font-semibold text-[#b25000]">
              <Flame size={10} /> {p.streak >= 3 ? '3x' : '2x'}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Round intro                                                         */
/* ------------------------------------------------------------------ */

export function RoundIntro({ snapshot }: { snapshot: Snapshot }) {
  const q = snapshot.question;
  const isBluff = snapshot.mode === 'BLUFF';
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-14 text-center sm:py-20">
      <div className="animate-bounce-up pill">
        {isBluff ? '🎭 Bluff & Deduce' : '⚔️ Boss Raid'} · {snapshot.deck.title}
      </div>

      <div className="mt-7 animate-pop-in">
        <p className="label">Round</p>
        <p className="mt-1 text-7xl font-semibold leading-none tracking-[-0.05em] text-ink sm:text-8xl">
          {snapshot.questionNumber}
          <span className="text-3xl font-normal text-faint"> / {snapshot.totalQuestions}</span>
        </p>
      </div>

      {q && (
        <div
          className="card mt-10 w-full animate-slide-up p-6 text-left sm:p-8"
          style={{ animationDelay: '0.12s' }}
        >
          <span className="pill mb-3">{q.concept}</span>
          <p className="text-xl font-semibold leading-snug tracking-tight text-ink sm:text-2xl">{q.prompt}</p>
        </div>
      )}

      <p className="mt-7 max-w-md text-[15px] leading-relaxed text-muted">
        {isBluff ? 'Write a lie that fools the room. Then spot the real answer.' : 'Answer fast. Every correct hit damages the Exam Boss.'}
      </p>
      <p className="mt-3 flex items-center gap-2 text-[13px] font-medium text-faint">
        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
        Starting soon
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Final leaderboard                                                   */
/* ------------------------------------------------------------------ */

export function Leaderboard({ snapshot, selfId }: { snapshot: Snapshot; selfId: string }) {
  const sorted = [...snapshot.players].sort((a, b) => b.score - a.score);
  const maxScore = Math.max(1, ...sorted.map((p) => p.score));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:py-16">
      <div className="text-center">
        <span className="pill">Round complete</span>
        <h2 className="mt-4 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">Leaderboard</h2>
        {snapshot.mode === 'BOSS_RAID' && (
          <p className="mt-2 text-[15px] text-muted">
            {snapshot.bossHp <= 0 ? '💀 The Exam Boss is down! Final standings:' : `Exam Boss still has ${snapshot.bossHp.toLocaleString()} HP…`}
          </p>
        )}
      </div>

      <div className="mt-10 space-y-3">
        {sorted.map((p, i) => {
          const width = Math.max(6, Math.round((p.score / maxScore) * 100));
          const isSelf = p.id === selfId;
          return (
            <div
              key={p.id}
              className={`animate-slide-up p-5 ${
                isSelf ? 'rounded-[20px] bg-white shadow-card ring-2 ring-accent/60' : 'tile'
              }`}
              style={{ animationDelay: `${i * 0.08}s` }}
            >
              <div className="flex items-center gap-3">
                <span className="w-6 text-xl font-semibold tabular-nums text-faint">{i + 1}</span>
                <span className="text-3xl">{p.avatar}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[15px] font-semibold text-ink">
                    {p.name}
                    {isSelf && <span className="text-xs font-normal text-faint">(you)</span>}
                    {i === 0 && <Crown size={14} className="text-[#b25000]" />}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${isSelf ? 'bg-accent' : 'bg-black/25'}`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
                <span className="text-2xl font-semibold tabular-nums text-ink">{p.score.toLocaleString()}</span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-10 text-center text-[13px] text-faint">Smart weak-spot recap is loading…</p>
    </div>
  );
}
