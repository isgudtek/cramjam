import { useEffect, useMemo, useRef } from 'react';
import { ArrowRight, Check, Clock, Flame, Presentation, ShieldAlert, Swords, X } from 'lucide-react';
import type { Snapshot } from '../types';
import { useNow } from '../hooks/useNow';
import { sound } from '../utils/sound';
import { Leaderboard, PlayerProgress, PromptText, RoundIntro, ScoreStrip, TimerBar } from './SharedStages';

interface BossRaidGameProps {
  snapshot: Snapshot;
  selfId: string;
  isHost: boolean;
  getServerNow: () => number;
  onAnswer: (optionIndex: number) => void;
  onNext: () => void;
}

function bossMood(hpPct: number): string {
  if (hpPct <= 0) return '💀';
  if (hpPct > 0.66) return '😈';
  if (hpPct > 0.33) return '😡';
  if (hpPct > 0.12) return '😨';
  return '🥴';
}

function bossTaunt(hpPct: number): string {
  if (hpPct <= 0) return 'Defeated. Sweet, sweet revision.';
  if (hpPct > 0.66) return '“You studied? Adorable.”';
  if (hpPct > 0.33) return '“Wait… that one actually stung.”';
  if (hpPct > 0.12) return '“Okay, okay — you know your stuff!”';
  return '“No! My tricky wording!”';
}

function multiplierLabel(streak: number): string {
  if (streak >= 3) return '3x';
  if (streak === 2) return '2x';
  return '1x';
}

export function BossRaidGame({ snapshot, selfId, isHost, getServerNow, onAnswer, onNext }: BossRaidGameProps) {
  const stageKey = `${snapshot.phase}:${snapshot.questionNumber}`;
  const lastSoundKey = useRef('');
  const now = useNow(100);
  const remainingMs = Math.max(0, snapshot.phaseEndsAt - getServerNow());
  const byId = useMemo(() => new Map(snapshot.players.map((p) => [p.id, p])), [snapshot.players]);

  const classroom = snapshot.mode === 'CLASSROOM_JAM';
  const result = snapshot.results[selfId];
  const totalDealt = Object.values(snapshot.roundGains).reduce((a, b) => a + b, 0);
  const classCorrect = Object.values(snapshot.results).filter((r) => r.correct).length;

  useEffect(() => {
    if (lastSoundKey.current === stageKey) return;
    lastSoundKey.current = stageKey;
    if (snapshot.phase === 'ANSWER') sound.tick();
    if (snapshot.phase === 'REVEAL') {
      const mine = snapshot.results[selfId];
      if (mine?.correct) {
        if (mine.damage >= 300) sound.streak(3);
        else if (mine.damage >= 200) sound.streak(2);
        else sound.correct();
      } else {
        sound.wrong();
      }
      if (Object.values(snapshot.roundGains).some((v) => v > 0)) {
        window.setTimeout(() => sound.hit(), 180);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageKey, now]);

  if (snapshot.phase === 'ROUND_INTRO') return <RoundIntro snapshot={snapshot} />;
  if (snapshot.phase === 'LEADERBOARD') return <Leaderboard snapshot={snapshot} selfId={selfId} />;

  const question = snapshot.question;
  if (!question) return null;
  const me = byId.get(selfId);
  const hpPct = snapshot.bossMaxHp > 0 ? snapshot.bossHp / snapshot.bossMaxHp : 0;
  const myPick = snapshot.picks[selfId];
  const hasAnswered = snapshot.answered.includes(selfId);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-8">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="pill">Q {snapshot.questionNumber}/{snapshot.totalQuestions}</span>
          <span className="pill">
            {classroom ? (
              <>
                <Presentation size={12} className="text-accent" /> Classroom Jam
              </>
            ) : (
              <>
                <Swords size={12} className="text-accent" /> Boss Raid
              </>
            )}
          </span>
        </div>
        {me && (
          <div className="flex items-center gap-2">
            <span className="pill bg-[#ff9500]/15 text-[#b25000]">
              <Flame size={12} /> {multiplierLabel(me.streak)} streak
            </span>
            <span className="pill">
              <span className="font-semibold tabular-nums text-ink">{me.score.toLocaleString()}</span> dmg
            </span>
          </div>
        )}
      </div>

      {snapshot.phase === 'ANSWER' && (
        <div className="mb-5">
          <TimerBar remainingMs={remainingMs} durationMs={snapshot.phaseDurationMs} />
        </div>
      )}

      {/* Boss */}
      <div
        key={snapshot.phase === 'REVEAL' ? `hit-${snapshot.questionNumber}` : 'boss'}
        className={`card relative overflow-hidden p-6 sm:p-7 ${snapshot.phase === 'REVEAL' && totalDealt > 0 ? 'animate-boss-hit' : ''}`}
      >
        <div className="flex items-center gap-4 sm:gap-5">
          <div
            className={`grid h-20 w-20 shrink-0 place-items-center rounded-2xl text-5xl transition-all sm:h-24 sm:w-24 sm:text-6xl ${
              hpPct <= 0
                ? 'bg-black/[0.04] grayscale'
                : hpPct <= 0.33
                  ? 'animate-wiggle bg-[#ff3b30]/10'
                  : 'bg-black/[0.04]'
            }`}
          >
            {bossMood(hpPct)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="label">Exam Boss</p>
                <h2 className="mt-0.5 text-xl font-semibold leading-tight tracking-tight text-ink sm:text-2xl">
                  {snapshot.deck.title} Final
                </h2>
              </div>
              <div className="flex items-center gap-2.5">
                {snapshot.phase === 'REVEAL' && totalDealt > 0 && (
                  <span className="animate-bounce-up whitespace-nowrap rounded-full bg-positive/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-positive">
                    -{totalDealt.toLocaleString()} HP
                  </span>
                )}
                <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
                  {snapshot.bossHp.toLocaleString()} <span className="font-normal text-faint">/ {snapshot.bossMaxHp.toLocaleString()}</span>
                </span>
              </div>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${
                  hpPct > 0.5 ? 'bg-gradient-to-r from-[#34c759] to-[#ff9500]' : hpPct > 0.2 ? 'bg-[#ff9500]' : 'bg-[#ff3b30]'
                }`}
                style={{ width: `${Math.max(0, hpPct * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[13px] italic text-muted">{bossTaunt(hpPct)}</p>
          </div>
        </div>

        {snapshot.phase === 'REVEAL' && snapshot.bossHp <= 0 && (
          <div className="absolute inset-0 grid place-items-center bg-white/95">
            <p className="animate-pop-in text-3xl font-semibold tracking-tight text-ink">BOSS DEFEATED! 🎉</p>
          </div>
        )}
      </div>

      {/* Question */}
      <div className="card mt-4 p-6 sm:p-7">
        <span className="pill mb-3">{snapshot.phase === 'REVEAL' ? question.concept : 'Question'}</span>
        <p className={`${classroom ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'} font-semibold leading-snug tracking-tight text-ink`}>
          <PromptText prompt={question.prompt} answer={question.answer} filled={snapshot.phase === 'REVEAL'} />
        </p>
      </div>

      {/* ---------------- ANSWER ---------------- */}
      {snapshot.phase === 'ANSWER' && (
        <div className="mt-4 grid animate-slide-up gap-2.5 sm:grid-cols-2">
          {snapshot.mcqOptions.map((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const picked = myPick === i;
            return (
              <button
                key={`${i}-${opt}`}
                type="button"
                disabled={hasAnswered}
                onClick={() => {
                  if (hasAnswered) return;
                  sound.pop();
                  onAnswer(i);
                }}
                className={`flex items-center gap-3 rounded-2xl px-4 py-4 text-left transition-all duration-200 ${
                  picked
                    ? 'bg-accent/[0.07] shadow-card ring-2 ring-accent'
                    : hasAnswered
                      ? 'bg-white opacity-50 shadow-card'
                      : 'bg-white shadow-card hover:-translate-y-0.5 hover:ring-2 hover:ring-accent/30 active:scale-[0.99]'
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${
                    picked ? 'bg-accent text-white' : 'bg-black/[0.05] text-muted'
                  }`}
                >
                  {letter}
                </span>
                <span className="flex-1 text-[16px] font-medium leading-snug text-ink">{opt}</span>
              </button>
            );
          })}

          <div className="sm:col-span-2">
            <PlayerProgress players={snapshot.players} doneIds={snapshot.answered} selfId={selfId} label="answered" />
          </div>
        </div>
      )}

      {/* ---------------- REVEAL ---------------- */}
      {snapshot.phase === 'REVEAL' && (
        <div className="mt-4 animate-slide-up">
          <div
            className={`mb-4 rounded-[20px] p-5 text-center ${
              result?.correct ? 'animate-pop-in bg-[#34c759]/[0.12]' : 'bg-[#ff3b30]/[0.08]'
            }`}
          >
            {result?.correct ? (
              <p className="flex items-center justify-center gap-2 text-xl font-semibold tracking-tight text-positive">
                <Check size={19} strokeWidth={3} /> Critical hit! +{result.damage.toLocaleString()} damage
              </p>
            ) : (
              <p className="flex items-center justify-center gap-2 text-xl font-semibold tracking-tight text-negative">
                <X size={19} strokeWidth={3} /> {result ? 'Missed it. Streak reset.' : 'Out of time. Streak reset.'}
              </p>
            )}
            {result?.correct && result.damage >= 200 && (
              <p className="mt-1.5 text-sm font-medium text-[#b25000]">
                Speed bonus + {multiplierLabel(result.damage >= 300 ? 3 : 2)} streak multiplier applied ⚡
              </p>
            )}
            {classroom && (
              <p className="mt-2 text-sm font-semibold text-ink">
                Class hit: {classCorrect} of {snapshot.players.length} students
              </p>
            )}
          </div>

          {/* Options with result */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {snapshot.mcqOptions.map((opt, i) => {
              const isCorrect = i === snapshot.correctIndex;
              const wasPicked = myPick === i;
              return (
                <div
                  key={`${i}-${opt}`}
                  className={`flex items-center gap-3 rounded-2xl bg-white px-4 py-4 ${
                    isCorrect
                      ? 'shadow-card ring-2 ring-[#34c759]/60'
                      : wasPicked
                        ? 'shadow-card ring-2 ring-[#ff3b30]/40'
                        : 'opacity-50 shadow-card'
                  }`}
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${
                      isCorrect ? 'bg-[#34c759] text-white' : wasPicked ? 'bg-[#ff3b30] text-white' : 'bg-black/[0.05] text-muted'
                    }`}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="flex-1 text-[15px] font-medium leading-snug text-ink">{opt}</span>
                  {isCorrect && <Check size={18} className="shrink-0 text-positive" />}
                  {!isCorrect && wasPicked && <X size={18} className="shrink-0 text-negative" />}
                </div>
              );
            })}
          </div>

          {/* Per-player damage report */}
          <div className="card mt-4 divide-y-[0.5px] divide-black/[0.08] p-2">
            {[...snapshot.players]
              .sort((a, b) => (snapshot.roundGains[b.id] ?? 0) - (snapshot.roundGains[a.id] ?? 0))
              .map((p) => {
                const r = snapshot.results[p.id];
                const gain = snapshot.roundGains[p.id] ?? 0;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 px-3 py-3 ${p.id === selfId ? 'rounded-xl bg-accent/[0.05]' : ''}`}
                  >
                    <span className="text-xl">{p.avatar}</span>
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">
                      {p.name} {p.id === selfId && <span className="text-xs font-normal text-faint">(you)</span>}
                    </span>
                    {r ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-xs tabular-nums text-faint">
                          <Clock size={12} /> {(r.timeMs / 1000).toFixed(1)}s
                        </span>
                        {r.correct ? (
                          <span className="w-20 text-right text-sm font-semibold tabular-nums text-positive">+{gain.toLocaleString()}</span>
                        ) : (
                          <span className="w-20 text-right text-xs font-medium text-negative">Missed</span>
                        )}
                      </>
                    ) : (
                      <span className="w-20 text-right text-xs font-medium text-faint">No answer</span>
                    )}
                  </div>
                );
              })}
          </div>

          {/* Explanation */}
          <div className="mt-4 rounded-[20px] bg-black/[0.035] p-5">
            <p className="text-[12px] font-semibold text-faint">Why it&apos;s right</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
              <span className="font-semibold text-ink">{question.answer}:</span> {question.explanation}
            </p>
          </div>

          <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="inline-flex items-center gap-1.5 text-[13px] text-faint">
              <ShieldAlert size={13} /> Next in {Math.max(0, Math.ceil(remainingMs / 1000))}s
            </p>
            {isHost && (
              <button type="button" onClick={onNext} className="btn-secondary px-4 py-2 text-sm">
                Next <ArrowRight size={15} />
              </button>
            )}
          </div>

          <div className="mt-6">
            <ScoreStrip players={snapshot.players} selfId={selfId} />
          </div>
        </div>
      )}
    </div>
  );
}
