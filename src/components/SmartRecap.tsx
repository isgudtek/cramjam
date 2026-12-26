import { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { BookOpenCheck, Check, Copy, Home, PartyPopper, RotateCcw, Skull, Sparkles } from 'lucide-react';
import type { Question, Snapshot } from '../types';
import { sound } from '../utils/sound';

interface SmartRecapProps {
  snapshot: Snapshot;
  selfId: string;
  isHost: boolean;
  onPlayAgain: () => void;
  onLeave: () => void;
}

export function SmartRecap({ snapshot, selfId, isHost, onPlayAgain, onLeave }: SmartRecapProps) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'fail'>('idle');
  const firedRef = useRef(false);

  const sorted = useMemo(() => [...snapshot.players].sort((a, b) => b.score - a.score), [snapshot.players]);
  const me = snapshot.players.find((p) => p.id === selfId);
  const myRank = sorted.findIndex((p) => p.id === selfId);
  const iWon = myRank === 0;

  const missedQuestions: Question[] = useMemo(() => {
    const ids = snapshot.missed[selfId] ?? [];
    const unique = Array.from(new Set(ids));
    return unique.map((i) => snapshot.deck.questions[i]).filter((q): q is Question => Boolean(q));
  }, [snapshot.missed, snapshot.deck.questions, selfId]);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;

    sound.fanfare();
    const colors = ['#0071E3', '#5AC8FA', '#34C759', '#FFCC00', '#FF375F'];
    confetti({ particleCount: 140, spread: 80, origin: { y: 0.62 }, colors, disableForReducedMotion: true });

    const end = Date.now() + 2000;
    const id = window.setInterval(() => {
      if (Date.now() > end) {
        window.clearInterval(id);
        return;
      }
      confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0, y: 0.72 }, colors, disableForReducedMotion: true });
      confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1, y: 0.72 }, colors, disableForReducedMotion: true });
    }, 240);

    return () => window.clearInterval(id);
  }, []);

  const buildNotes = (): string => {
    const lines: string[] = [];
    lines.push('CramJam — 60-Second Cheat Sheet');
    lines.push(`Deck: ${snapshot.deck.title}`);
    lines.push(`Mode: ${snapshot.mode === 'BLUFF' ? 'Bluff & Deduce' : snapshot.mode === 'CLASSROOM_JAM' ? 'Classroom Jam' : 'Boss Raid'}`);
    if (me) lines.push(`Player: ${me.name} — ${me.score.toLocaleString()} pts (rank #${myRank + 1})`);
    lines.push('');
    if (missedQuestions.length === 0) {
      lines.push('Flawless run — no weak spots this match. Keep reviewing with spaced repetition!');
      return lines.join('\n');
    }
    lines.push(`Weak spots to review (${missedQuestions.length}):`);
    lines.push('');
    missedQuestions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.concept}`);
      lines.push(`   Q: ${q.prompt}`);
      lines.push(`   A: ${q.answer}`);
      lines.push(`   Why: ${q.explanation}`);
      lines.push('');
    });
    return lines.join('\n').trim();
  };

  const copyNotes = async () => {
    const text = buildNotes();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied('done');
      sound.correct();
    } catch {
      setCopied('fail');
    }
    window.setTimeout(() => setCopied('idle'), 2200);
  };

  const podiumSlots = [
    { p: sorted[1], rank: 2, blockH: 'h-24', block: 'bg-[#d2d2d7] text-ink', medal: '🥈', avatarSize: 'text-4xl' },
    { p: sorted[0], rank: 1, blockH: 'h-36', block: 'bg-accent text-white', medal: '🥇', avatarSize: 'text-5xl sm:text-6xl' },
    { p: sorted[2], rank: 3, blockH: 'h-16', block: 'bg-[#e8e8ed] text-ink', medal: '🥉', avatarSize: 'text-3xl' },
  ].filter((s) => Boolean(s.p));
  const rest = sorted.slice(3);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-10">
      {/* Title */}
      <div className="text-center">
        <span className="pill">
          <PartyPopper size={12} className="text-accent" /> Match complete
        </span>
        <h1 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-ink sm:text-5xl">
          {iWon ? 'You topped the board!' : 'Nice run. Now lock it in.'}
        </h1>
        <p className="mt-2 text-[15px] text-muted">
          {snapshot.deck.emoji} {snapshot.deck.title} ·{' '}
          {snapshot.mode === 'BLUFF' ? 'Bluff & Deduce' : snapshot.mode === 'CLASSROOM_JAM' ? 'Classroom Jam' : 'Boss Raid'}
        </p>

        {snapshot.mode !== 'BLUFF' && (
          <div
            className={`mx-auto mt-5 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ${
              snapshot.bossHp <= 0 ? 'bg-[#34c759]/15 text-positive' : 'bg-[#ff3b30]/10 text-negative'
            }`}
          >
            {snapshot.bossHp <= 0 ? (
              <>
                <Sparkles size={15} /> Exam Boss defeated!
              </>
            ) : (
              <>
                <Skull size={15} /> The Exam Boss survived with {snapshot.bossHp.toLocaleString()} HP
              </>
            )}
          </div>
        )}
      </div>

      {/* Podium */}
      <div className="card mt-8 p-6 sm:p-8">
        <div className="flex items-end justify-center gap-2 sm:gap-4">
          {podiumSlots.map(({ p, rank, blockH, block, medal, avatarSize }, idx) => {
            if (!p) return null;
            const isSelf = p.id === selfId;
            return (
              <div
                key={p.id}
                className="flex w-1/3 max-w-[170px] animate-bounce-up flex-col items-center"
                style={{ animationDelay: `${idx * 0.12}s` }}
              >
                <span className="mb-1 text-2xl">{medal}</span>
                <span className={`${avatarSize} leading-none`}>{p.avatar}</span>
                <p className={`mt-2 max-w-full truncate text-center text-sm font-semibold ${isSelf ? 'text-accent' : 'text-ink'}`}>
                  {p.name}
                </p>
                <p className="text-xs text-faint">
                  {p.score.toLocaleString()} pts{isSelf ? ' · you' : ''}
                </p>
                <div
                  className={`mt-3 flex w-full items-start justify-center rounded-t-2xl pt-2.5 text-xl font-semibold tabular-nums ${blockH} ${block}`}
                >
                  #{rank}
                </div>
              </div>
            );
          })}
        </div>

        {rest.length > 0 && (
          <div className="mt-4 grid gap-1 border-t border-black/[0.06] pt-4">
            {rest.map((p, i) => (
              <div
                key={p.id}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${p.id === selfId ? 'bg-accent/[0.06]' : ''}`}
              >
                <span className="w-6 text-[15px] font-semibold tabular-nums text-faint">#{i + 4}</span>
                <span className="text-xl">{p.avatar}</span>
                <span className="flex-1 truncate text-sm font-medium text-ink">
                  {p.name} {p.id === selfId && <span className="text-xs font-normal text-faint">(you)</span>}
                </span>
                <span className="text-sm font-semibold tabular-nums text-ink">{p.score.toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cheat sheet */}
      <div className="card mt-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="pill">
              <BookOpenCheck size={12} className="text-accent" /> 60-Second Cheat Sheet
            </span>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Your weak spots</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
              {missedQuestions.length > 0
                ? `${missedQuestions.length} concept${missedQuestions.length === 1 ? '' : 's'} to review from this match.`
                : 'You did not miss a single question. Show-off.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyNotes()}
            className={`${copied === 'done' ? 'btn-primary' : 'btn-secondary'} px-4 py-2.5 text-sm`}
          >
            {copied === 'done' ? <Check size={15} /> : <Copy size={15} />}
            {copied === 'done' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy Study Notes'}
          </button>
        </div>

        {missedQuestions.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-black/[0.03] p-7 text-center">
            <p className="text-3xl">🧠</p>
            <p className="mt-2 text-[17px] font-semibold text-ink">Flawless match.</p>
            <p className="mt-1 text-sm text-muted">
              No weak spots found. Try a harder deck, or challenge friends with a room code.
            </p>
          </div>
        ) : (
          <ol className="mt-6 space-y-3">
            {missedQuestions.map((q, i) => (
              <li key={q.id} className="rounded-2xl bg-black/[0.03] p-5">
                <div className="flex items-start gap-3.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-xs font-semibold text-accent shadow-sm">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-ink">{q.concept}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{q.prompt}</p>
                    <p className="mt-2.5 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-accent shadow-sm">
                      {q.answer}
                    </p>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted">{q.explanation}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Actions */}
      <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={() => {
            sound.streak(2);
            onPlayAgain();
          }}
          className="btn-primary flex-1 py-3.5 text-base"
        >
          <RotateCcw size={17} /> Play Again
        </button>
        <button
          type="button"
          onClick={() => {
            sound.pop();
            onLeave();
          }}
          className="btn-secondary px-5 py-3.5 text-base"
        >
          <Home size={17} /> Back to Home
        </button>
      </div>
      {!isHost && (
        <p className="mt-3 text-center text-xs text-faint">Play Again sends a request to the host and returns everyone to the lobby.</p>
      )}
    </div>
  );
}
