import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, Lock, PenLine, Skull, Sparkles, Vote } from 'lucide-react';
import type { Snapshot } from '../types';
import { useNow } from '../hooks/useNow';
import { sound } from '../utils/sound';
import { Leaderboard, PlayerProgress, PromptText, RoundIntro, ScoreStrip, TimerBar } from './SharedStages';

interface BluffGameProps {
  snapshot: Snapshot;
  selfId: string;
  isHost: boolean;
  getServerNow: () => number;
  onSubmit: (text: string) => void;
  onVote: (targetId: string) => void;
  onNext: () => void;
}

export function BluffGame({ snapshot, selfId, isHost, getServerNow, onSubmit, onVote, onNext }: BluffGameProps) {
  const [text, setText] = useState('');
  const [shake, setShake] = useState(false);
  const stageKey = `${snapshot.phase}:${snapshot.questionNumber}`;
  const lastSoundKey = useRef('');
  const now = useNow(100);

  // Reset the bluff draft at the start of each submit phase.
  useEffect(() => {
    if (snapshot.phase === 'SUBMIT') setText('');
  }, [snapshot.phase, snapshot.questionNumber]);

  const remainingMs = Math.max(0, snapshot.phaseEndsAt - getServerNow());
  const serverNow = now; // re-render trigger for the countdown

  // One-shot sounds + confetti-like feedback per stage.
  useEffect(() => {
    if (lastSoundKey.current === stageKey) return;
    lastSoundKey.current = stageKey;
    if (snapshot.phase === 'SUBMIT') sound.tick();
    if (snapshot.phase === 'VOTE') sound.pop();
    if (snapshot.phase === 'REVEAL') {
      const myOption = snapshot.options.find((o) => o.id === snapshot.votes[selfId]);
      const gain = snapshot.roundGains[selfId] ?? 0;
      if (myOption?.authorId === 'TRUTH') {
        if (gain >= 1500) sound.streak(3);
        else sound.correct();
      } else if (gain > 0) {
        sound.correct();
      } else {
        sound.wrong();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageKey, serverNow]);

  const byId = useMemo(() => new Map(snapshot.players.map((p) => [p.id, p])), [snapshot.players]);

  if (snapshot.phase === 'ROUND_INTRO') return <RoundIntro snapshot={snapshot} />;
  if (snapshot.phase === 'LEADERBOARD') return <Leaderboard snapshot={snapshot} selfId={selfId} />;

  const question = snapshot.question;
  if (!question) return null;
  const me = byId.get(selfId);
  const hasSubmitted = snapshot.submitted.includes(selfId);
  const myVote = snapshot.votes[selfId];
  const hasVoted = Boolean(myVote);

  const submit = () => {
    if (hasSubmitted) return;
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setShake(true);
      sound.wrong();
      window.setTimeout(() => setShake(false), 500);
      return;
    }
    sound.pop();
    onSubmit(clean);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-8">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="pill">Q {snapshot.questionNumber}/{snapshot.totalQuestions}</span>
          <span className="pill">🎭 Bluff &amp; Deduce</span>
        </div>
        {me && (
          <span className="pill">
            <Sparkles size={12} className="text-accent" />
            <span className="font-semibold tabular-nums text-ink">{me.score.toLocaleString()}</span> pts
          </span>
        )}
      </div>

      {snapshot.phase !== 'REVEAL' && (
        <div className="mb-5">
          <TimerBar remainingMs={remainingMs} durationMs={snapshot.phaseDurationMs} />
        </div>
      )}

      {/* Question card */}
      <div className="card p-6 sm:p-7">
        <span className="pill mb-3">{snapshot.phase === 'REVEAL' ? question.concept : 'Question'}</span>
        <p className="text-xl font-semibold leading-snug tracking-tight text-ink sm:text-2xl">
          <PromptText prompt={question.prompt} answer={question.answer} filled={snapshot.phase === 'REVEAL'} />
        </p>
      </div>

      {/* ---------------- SUBMIT ---------------- */}
      {snapshot.phase === 'SUBMIT' && (
        <div className="mt-5 animate-slide-up">
          {!hasSubmitted ? (
            <div className={`card p-6 sm:p-7 ${shake ? 'animate-shake-x' : ''}`}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-[17px] font-semibold text-ink">
                  <PenLine size={17} className="text-accent" /> Write a believable lie
                </p>
                <span className="text-xs tabular-nums text-faint">{text.length}/100</span>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, 100))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submit();
                  }}
                  maxLength={100}
                  autoFocus
                  placeholder="Type something plausible but totally wrong…"
                  aria-label="Your bluff answer"
                  className="field flex-1"
                />
                <button type="button" onClick={submit} disabled={!text.trim()} className="btn-primary shrink-0 py-3">
                  <Lock size={15} /> Lock In
                </button>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                Every player who falls for your lie earns you <span className="font-semibold text-accent">+500</span>. Don&apos;t make it too obvious.
              </p>
            </div>
          ) : (
            <div className="card animate-pop-in p-6 sm:p-7">
              <p className="flex items-center gap-2 text-[17px] font-semibold text-positive">
                <Check size={19} strokeWidth={3} /> Bluff locked in
              </p>
              <p className="mt-3 rounded-2xl bg-black/[0.04] px-4 py-3 text-[15px] text-ink">“{text || 'your lie'}”</p>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                Waiting for everyone else to finish writing their lies… Voting opens automatically.
              </p>
            </div>
          )}

          <div className="mt-5">
            <PlayerProgress players={snapshot.players} doneIds={snapshot.submitted} selfId={selfId} label="is locked in" />
          </div>
        </div>
      )}

      {/* ---------------- VOTE ---------------- */}
      {snapshot.phase === 'VOTE' && (
        <div className="mt-5 animate-slide-up">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <Vote size={17} className="text-accent" /> Which one is the real answer?
            </p>
            {hasVoted && (
              <span className="pill bg-accent/10 text-accent">
                <Check size={12} /> Vote locked
              </span>
            )}
          </div>

          <div className="grid gap-2.5">
            {snapshot.options
              .filter((o) => o.authorId !== selfId)
              .map((o) => {
                const letter = String.fromCharCode(65 + snapshot.options.findIndex((x) => x.id === o.id));
                const selected = myVote === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    disabled={hasVoted}
                    onClick={() => {
                      if (hasVoted) return;
                      sound.pop();
                      onVote(o.id);
                    }}
                    className={`group flex w-full items-center gap-3 rounded-2xl px-4 py-4 text-left transition-all duration-200 ${
                      selected
                        ? 'bg-accent/[0.07] shadow-card ring-2 ring-accent'
                        : hasVoted
                          ? 'bg-white opacity-50 shadow-card'
                          : 'bg-white shadow-card hover:-translate-y-0.5 hover:ring-2 hover:ring-accent/30 active:scale-[0.99]'
                    }`}
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${
                        selected ? 'bg-accent text-white' : 'bg-black/[0.05] text-muted'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="flex-1 text-[16px] font-medium leading-snug text-ink">{o.text}</span>
                    {selected && <Check size={18} className="shrink-0 text-accent" />}
                  </button>
                );
              })}
          </div>

          <div className="mt-5">
            <PlayerProgress players={snapshot.players} doneIds={snapshot.voted} selfId={selfId} label="voted" />
          </div>
        </div>
      )}

      {/* ---------------- REVEAL ---------------- */}
      {snapshot.phase === 'REVEAL' && (
        <RevealView snapshot={snapshot} selfId={selfId} isHost={isHost} onNext={onNext} remainingMs={remainingMs} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reveal                                                              */
/* ------------------------------------------------------------------ */

function RevealView({
  snapshot,
  selfId,
  isHost,
  onNext,
  remainingMs,
}: {
  snapshot: Snapshot;
  selfId: string;
  isHost: boolean;
  onNext: () => void;
  remainingMs: number;
}) {
  const byId = useMemo(() => new Map(snapshot.players.map((p) => [p.id, p])), [snapshot.players]);
  const votersByOption = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [voterId, optionId] of Object.entries(snapshot.votes)) {
      const list = map.get(optionId) ?? [];
      list.push(voterId);
      map.set(optionId, list);
    }
    return map;
  }, [snapshot.votes]);

  const sortedOptions = useMemo(() => {
    return [...snapshot.options].sort((a, b) => {
      if (a.authorId === 'TRUTH') return -1;
      if (b.authorId === 'TRUTH') return 1;
      return (votersByOption.get(b.id)?.length ?? 0) - (votersByOption.get(a.id)?.length ?? 0);
    });
  }, [snapshot.options, votersByOption]);

  const myVote = snapshot.votes[selfId];
  const myGain = snapshot.roundGains[selfId] ?? 0;
  const myOption = snapshot.options.find((o) => o.id === myVote);
  const foundTruth = myOption?.authorId === 'TRUTH';
  const question = snapshot.question;

  return (
    <div className="mt-5 animate-slide-up">
      {/* Personal verdict */}
      <div
        className={`mb-5 rounded-[20px] p-5 text-center ${
          foundTruth ? 'animate-pop-in bg-[#34c759]/[0.12]' : 'bg-[#ff3b30]/[0.08]'
        }`}
      >
        {foundTruth ? (
          <p className="flex items-center justify-center gap-2 text-xl font-semibold tracking-tight text-positive">
            <Sparkles size={19} /> You spotted the truth! +1,000
          </p>
        ) : (
          <p className="flex items-center justify-center gap-2 text-xl font-semibold tracking-tight text-negative">
            <Skull size={19} /> {myOption ? 'Fooled! That was a bluff.' : 'You ran out of time.'}
          </p>
        )}
        {myGain > 0 && foundTruth && (
          <p className="mt-1.5 text-sm font-medium text-positive">Total this round: +{myGain.toLocaleString()} pts</p>
        )}
        {!foundTruth && myGain > 0 && (
          <p className="mt-1.5 text-sm font-medium text-positive">But your bluff fooled the room: +{myGain.toLocaleString()} pts</p>
        )}
      </div>

      {/* Options with authors + voters */}
      <div className="grid gap-3">
        {sortedOptions.map((o, idx) => {
          const author = byId.get(o.authorId);
          const isTruth = o.authorId === 'TRUTH';
          const isGhost = o.authorId.startsWith('ghost');
          const voters = votersByOption.get(o.id) ?? [];
          const iVotedThis = myVote === o.id;
          const fooledCount = isTruth ? 0 : voters.length;

          return (
            <div
              key={o.id}
              className={`animate-bounce-up card p-5 ${
                isTruth ? 'ring-2 ring-[#34c759]/60' : iVotedThis ? 'ring-2 ring-[#ff3b30]/40' : ''
              }`}
              style={{ animationDelay: `${idx * 0.09}s` }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="flex-1 text-[16px] font-semibold leading-snug text-ink">
                  <span className="mr-2 font-normal text-faint">{String.fromCharCode(65 + snapshot.options.findIndex((x) => x.id === o.id))}</span>
                  {o.text}
                </p>
                <span className={`pill ${isTruth ? 'bg-[#34c759]/15 text-positive' : ''}`}>
                  {isTruth ? (
                    <>
                      <Eye size={12} /> The truth
                    </>
                  ) : isGhost ? (
                    '🤖 Emergency bluff'
                  ) : (
                    <>
                      🎭 Bluff by {author?.avatar} {author?.name}
                    </>
                  )}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t-[0.5px] border-black/[0.08] pt-3.5 text-[13px]">
                <div className="flex flex-1 flex-wrap items-center gap-1.5">
                  {voters.length === 0 ? (
                    <span className="text-faint">Nobody picked this.</span>
                  ) : (
                    voters.map((vid) => {
                      const voter = byId.get(vid);
                      if (!voter) return null;
                      const wrongForVoter = !isTruth;
                      return (
                        <span
                          key={vid}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                            wrongForVoter ? 'bg-[#ff3b30]/10 text-negative' : 'bg-[#34c759]/15 text-positive'
                          }`}
                        >
                          <span>{voter.avatar}</span>
                          <span className="max-w-[100px] truncate">{voter.name}</span>
                          {vid === selfId && <span className="opacity-60">(you)</span>}
                          {wrongForVoter && <span>😵</span>}
                        </span>
                      );
                    })
                  )}
                </div>
                {!isTruth && fooledCount > 0 && (
                  <span className="font-semibold text-positive">
                    +{(fooledCount * 500).toLocaleString()} to {isGhost ? 'nobody' : (author?.name ?? 'author')}
                  </span>
                )}
                {isTruth && voters.length > 0 && <span className="font-semibold text-positive">+1,000 each</span>}
              </div>
            </div>
          );
        })}
      </div>

      {question && (
        <div className="mt-4 rounded-[20px] bg-black/[0.035] p-5">
          <p className="text-[12px] font-semibold text-faint">Why it&apos;s right</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
            <span className="font-semibold text-ink">{question.answer}:</span> {question.explanation}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <p className="text-[13px] text-faint">Next in {Math.max(0, Math.ceil(remainingMs / 1000))}s</p>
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
  );
}
