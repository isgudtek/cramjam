import { useCallback, useEffect, useRef, useState } from 'react';
import type { PubSubClient } from '@ably/pubsub-device';
import type {
  AnswerResult,
  ClientAction,
  Deck,
  GameMode,
  Phase,
  Player,
  PlayerProfile,
  PublicOption,
  Question,
  Snapshot,
} from '../types';
import { PRESET_DECKS } from '../data/presetDecks';
import { BOT_PROFILES, makeId, randomRoomCode, sanitizeName, shuffle } from '../utils/names';
import { openAblyClient, roomChannel } from '../utils/realtime';

/* ------------------------------------------------------------------ */
/* Tunables                                                            */
/* ------------------------------------------------------------------ */

const PROTOCOL = 1;
const MAX_ROUNDS = 10;

const INTRO_MS = 3200;
const BLUFF_SUBMIT_MS = 20000;
const BLUFF_VOTE_MS = 15000;
const BLUFF_REVEAL_MS = 9000;
const BOSS_ANSWER_MS = 12000;
const BOSS_REVEAL_MS = 5000;
const LEADERBOARD_MS = 5500;

const BLUFF_TRUTH_PTS = 1000;
const BLUFF_FOOL_PTS = 500;
const BOSS_HP_PER_PLAYER = 900;
const MAX_BOTS = 5;

/* ------------------------------------------------------------------ */
/* Internal host state                                                 */
/* ------------------------------------------------------------------ */

interface Option {
  id: string;
  text: string;
  authorId: string;
}

interface HostState {
  solo: boolean;
  roomCode: string;
  hostId: string;
  deck: Deck;
  mode: GameMode;
  players: Player[];
  phase: Phase;
  questionOrder: number[];
  questionIndex: number;
  totalQuestions: number;
  phaseEndsAt: number;
  phaseDurationMs: number;
  phaseStartedAt: number;
  /** Bumped on every phase change; stale timers check this token. */
  token: number;
  submissions: Record<string, string>;
  options: Option[];
  votes: Record<string, string>;
  answers: Record<string, AnswerResult>;
  picks: Record<string, number>;
  mcqOptions: string[];
  correctIndex: number;
  bossHp: number;
  bossMaxHp: number;
  roundGains: Record<string, number>;
  missed: Record<string, number[]>;
}

type ClientMessage =
  | { type: 'JOIN'; from: string; player: { id: string; name: string; avatar: string } }
  | { type: 'ACTION'; from: string; action: ClientAction }
  | { type: 'LEAVE'; from: string };

type ServerMessage =
  | { type: 'SNAPSHOT'; snapshot: Snapshot }
  | { type: 'REJECTED'; reason: string; to?: string }
  | { type: 'CLOSED'; reason?: string };

export type MultiplayerRole = 'host' | 'client' | null;
export type MultiplayerStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface MultiplayerApi {
  role: MultiplayerRole;
  status: MultiplayerStatus;
  error: string | null;
  roomCode: string | null;
  selfId: string;
  snapshot: Snapshot | null;
  getServerNow: () => number;
  createRoom: (profile: PlayerProfile, initialMode?: GameMode) => void;
  joinRoom: (code: string, profile: PlayerProfile) => void;
  startSolo: (profile: PlayerProfile, deck: Deck, mode: GameMode) => void;
  startGame: (deck: Deck, mode: GameMode) => void;
  addBot: () => void;
  skipStage: () => void;
  submitBluff: (text: string) => void;
  vote: (targetId: string) => void;
  answer: (optionIndex: number) => void;
  playAgain: () => void;
  leave: () => void;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

function makeLobby(code: string, selfId: string, profile: PlayerProfile, solo: boolean, mode: GameMode = 'BLUFF'): HostState {
  return {
    solo,
    roomCode: code,
    hostId: selfId,
    deck: PRESET_DECKS[0],
    mode,
    players: [
      {
        id: selfId,
        name: sanitizeName(profile.name),
        avatar: profile.avatar || '🎓',
        isHost: true,
        isBot: false,
        connected: true,
        score: 0,
        streak: 0,
      },
    ],
    phase: 'LOBBY',
    questionOrder: [],
    questionIndex: 0,
    totalQuestions: 0,
    phaseEndsAt: 0,
    phaseDurationMs: 0,
    phaseStartedAt: 0,
    token: 0,
    submissions: {},
    options: [],
    votes: {},
    answers: {},
    picks: {},
    mcqOptions: [],
    correctIndex: 0,
    bossHp: 0,
    bossMaxHp: 0,
    roundGains: {},
    missed: {},
  };
}

function currentQuestion(h: HostState): Question | null {
  if (h.questionIndex < 0 || h.questionIndex >= h.questionOrder.length) return null;
  return h.deck.questions[h.questionOrder[h.questionIndex]] ?? null;
}

function buildSnapshot(h: HostState): Snapshot {
  // Classroom Jam runs on the same boss-raid rules, so any non-bluff mode is a boss mode.
  const isBoss = h.mode !== 'BLUFF';
  const isBluffVote = h.mode === 'BLUFF' && (h.phase === 'VOTE' || h.phase === 'REVEAL');
  const isBossVisible = isBoss && (h.phase === 'ANSWER' || h.phase === 'REVEAL');
  const hideQuestion = h.phase === 'LOBBY' || h.phase === 'RECAP' || h.phase === 'LEADERBOARD';
  const options: PublicOption[] = isBluffVote ? h.options.map((o) => ({ id: o.id, text: o.text, authorId: o.authorId })) : [];

  return {
    protocol: PROTOCOL,
    solo: h.solo,
    roomCode: h.roomCode,
    hostId: h.hostId,
    deck: h.deck,
    mode: h.mode,
    phase: h.phase,
    players: h.players.map((p) => ({ ...p })),
    questionNumber: h.questionIndex + 1,
    totalQuestions: h.totalQuestions,
    question: hideQuestion ? null : currentQuestion(h),
    phaseEndsAt: h.phaseEndsAt,
    phaseDurationMs: h.phaseDurationMs,
    serverNow: Date.now(),
    submitted: Object.keys(h.submissions),
    voted: Object.keys(h.votes),
    answered: Object.keys(h.answers),
    options,
    votes: isBluffVote ? { ...h.votes } : {},
    picks: isBossVisible ? { ...h.picks } : {},
    roundGains: { ...h.roundGains },
    bossHp: h.bossHp,
    bossMaxHp: h.bossMaxHp,
    mcqOptions: isBossVisible ? [...h.mcqOptions] : [],
    correctIndex: isBoss && h.phase === 'REVEAL' ? h.correctIndex : -1,
    results: isBoss && h.phase === 'REVEAL' ? { ...h.answers } : {},
    missed: Object.fromEntries(Object.entries(h.missed).map(([k, v]) => [k, [...v]])),
  };
}

/* ------------------------------------------------------------------ */
/* Hook                                                                */
/* ------------------------------------------------------------------ */

export function useMultiplayer(): MultiplayerApi {
  const [role, setRole] = useState<MultiplayerRole>(null);
  const [status, setStatus] = useState<MultiplayerStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  const roleRef = useRef<MultiplayerRole>(null);
  const selfIdRef = useRef<string>(makeId(10));
  const hostRef = useRef<HostState | null>(null);
  const ablyRef = useRef<PubSubClient | null>(null);
  const channelRef = useRef<ReturnType<typeof roomChannel> | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const botAccuracyRef = useRef<Map<string, number>>(new Map());
  const timerRef = useRef<number | null>(null);
  const botTimersRef = useRef<number[]>([]);
  const leavingRef = useRef<boolean>(false);
  const runIdRef = useRef(0);

  const setRoleSafe = (r: MultiplayerRole) => {
    roleRef.current = r;
    setRole(r);
  };

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    botTimersRef.current.forEach((id) => window.clearTimeout(id));
    botTimersRef.current = [];
  };

  const destroyNetwork = () => {
    clearTimers();
    if (channelRef.current) {
      try {
        channelRef.current.unsubscribe();
      } catch {
        /* ignore */
      }
      channelRef.current = null;
    }
    if (ablyRef.current) {
      try {
        ablyRef.current.close();
      } catch {
        /* ignore */
      }
      ablyRef.current = null;
    }
  };

  const cleanup = () => {
    leavingRef.current = true;
    runIdRef.current += 1;
    destroyNetwork();
    hostRef.current = null;
  };

  /* ----------------------- snapshot broadcasting ---------------------- */

  const broadcastSnapshot = (snap: Snapshot) => {
    const ch = channelRef.current;
    if (!ch) return;
    const msg: ServerMessage = { type: 'SNAPSHOT', snapshot: snap };
    void ch.publish('host', msg).catch(() => {
      /* channel dropped mid-send */
    });
  };

  const publish = () => {
    const h = hostRef.current;
    if (!h) return;
    const snap = buildSnapshot(h);
    setSnapshot(snap);
    broadcastSnapshot(snap);
  };

  /* --------------------------- host engine ---------------------------- */

  const setPhase = (h: HostState, phase: Phase, durationMs: number, autoAdvance?: () => void) => {
    clearTimers();
    h.token += 1;
    h.phase = phase;
    h.phaseDurationMs = durationMs;
    h.phaseStartedAt = Date.now();
    h.phaseEndsAt = durationMs > 0 ? Date.now() + durationMs : 0;
    publish();

    if (durationMs > 0 && autoAdvance) {
      const token = h.token;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const hh = hostRef.current;
        if (hh && hh.token === token) autoAdvance();
      }, durationMs);
    }
  };

  const scheduleBot = (delayMs: number, fn: () => void) => {
    const h = hostRef.current;
    const token = h ? h.token : -1;
    const id = window.setTimeout(() => {
      const hh = hostRef.current;
      if (!hh || hh.token !== token) return;
      fn();
    }, delayMs);
    botTimersRef.current.push(id);
  };

  const addBotToHost = (h: HostState) => {
    const usedNames = new Set(h.players.map((p) => p.name.toLowerCase()));
    const candidate = BOT_PROFILES.find((b) => !usedNames.has(b.name.toLowerCase())) ?? BOT_PROFILES[Math.floor(Math.random() * BOT_PROFILES.length)];
    const id = `bot_${makeId(8)}`;
    h.players.push({
      id,
      name: candidate.name,
      avatar: candidate.avatar,
      isHost: false,
      isBot: true,
      connected: true,
      score: 0,
      streak: 0,
    });
    h.missed[id] = [];
    botAccuracyRef.current.set(id, candidate.accuracy);
  };

  const finishGame = (h: HostState) => {
    h.players = [...h.players].sort((a, b) => b.score - a.score);
    setPhase(h, 'RECAP', 0);
  };

  const advanceFromReveal = (h: HostState) => {
    const last = h.questionIndex + 1 >= h.totalQuestions;
    const bossDead = h.mode !== 'BLUFF' && h.bossHp <= 0;
    if (last || bossDead) {
      setPhase(h, 'LEADERBOARD', LEADERBOARD_MS, () => {
        const hh = hostRef.current;
        if (hh && hh.phase === 'LEADERBOARD') finishGame(hh);
      });
    } else {
      nextQuestion(h);
    }
  };

  const nextQuestion = (h: HostState) => {
    h.questionIndex += 1;
    if (h.questionIndex >= h.totalQuestions) {
      finishGame(h);
      return;
    }
    h.submissions = {};
    h.options = [];
    h.votes = {};
    h.answers = {};
    h.picks = {};
    h.mcqOptions = [];
    h.correctIndex = 0;
    h.roundGains = {};
    setPhase(h, 'ROUND_INTRO', INTRO_MS, () => {
      const hh = hostRef.current;
      if (!hh) return;
      if (hh.mode === 'BLUFF') startSubmit(hh);
      else startAnswer(hh);
    });
  };

  /* ----------------------------- BLUFF -------------------------------- */

  const submitBluffInternal = (h: HostState, playerId: string, raw: string) => {
    if (h.phase !== 'SUBMIT') return;
    if (h.submissions[playerId] !== undefined) return;
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!text) return;
    if (!h.players.some((p) => p.id === playerId)) return;
    h.submissions[playerId] = text;
    publish();
    if (h.players.every((p) => h.submissions[p.id] !== undefined)) {
      startVote(h);
    }
  };

  const castVoteInternal = (h: HostState, voterId: string, optionId: string) => {
    if (h.phase !== 'VOTE') return;
    if (h.votes[voterId]) return;
    const opt = h.options.find((o) => o.id === optionId);
    if (!opt) return;
    if (opt.authorId === voterId) return; // cannot vote for your own bluff
    if (!h.players.some((p) => p.id === voterId)) return;
    h.votes[voterId] = optionId;
    publish();
    if (h.players.every((p) => h.votes[p.id])) {
      startBluffReveal(h);
    }
  };

  const startSubmit = (h: HostState) => {
    const q = currentQuestion(h);
    if (!q) return;
    h.submissions = {};
    h.options = [];
    h.votes = {};
    setPhase(h, 'SUBMIT', BLUFF_SUBMIT_MS, () => {
      const hh = hostRef.current;
      if (hh) startVote(hh);
    });

    const used = new Set<string>([q.answer.trim().toLowerCase()]);
    h.players
      .filter((p) => p.isBot)
      .forEach((bot) => {
        scheduleBot(1200 + Math.random() * 4800, () => {
          const hh = hostRef.current;
          if (!hh || hh.phase !== 'SUBMIT') return;
          const pool = q.botBluffs.filter((b) => b.trim() && !used.has(b.trim().toLowerCase()));
          const pick = pool.length
            ? pool[Math.floor(Math.random() * pool.length)]
            : `A confident guess #${Math.floor(Math.random() * 90) + 10}`;
          used.add(pick.trim().toLowerCase());
          submitBluffInternal(hh, bot.id, pick);
        });
      });
  };

  const startVote = (h: HostState) => {
    const q = currentQuestion(h);
    if (!q) return;
    const truth = q.answer.trim();
    const seen = new Set<string>([truth.toLowerCase()]);
    const opts: Option[] = [];

    for (const p of h.players) {
      const text = h.submissions[p.id];
      if (!text) continue;
      const key = text.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      opts.push({ id: `opt_${makeId(6)}`, text, authorId: p.id });
    }

    // Guarantee at least three options (two fakes + truth) so voting always works.
    const pool = shuffle(q.botBluffs.filter((b) => b.trim() && !seen.has(b.trim().toLowerCase())));
    let ghostIndex = 0;
    while (opts.length < 2 && pool.length) {
      const text = pool.pop()!;
      seen.add(text.trim().toLowerCase());
      opts.push({ id: `opt_${makeId(6)}`, text, authorId: `ghost_${ghostIndex++}` });
    }
    opts.push({ id: `opt_${makeId(6)}`, text: truth, authorId: 'TRUTH' });

    h.options = shuffle(opts);
    h.votes = {};
    setPhase(h, 'VOTE', BLUFF_VOTE_MS, () => {
      const hh = hostRef.current;
      if (hh) startBluffReveal(hh);
    });

    h.players
      .filter((p) => p.isBot)
      .forEach((bot) => {
        scheduleBot(1800 + Math.random() * 6500, () => {
          const hh = hostRef.current;
          if (!hh || hh.phase !== 'VOTE' || hh.votes[bot.id]) return;
          const truthOpt = hh.options.find((o) => o.authorId === 'TRUTH');
          if (!truthOpt) return;
          const fakes = hh.options.filter((o) => o.authorId !== 'TRUTH' && o.authorId !== bot.id && !o.authorId.startsWith('ghost'));
          let pick = truthOpt;
          if (Math.random() > 0.6 && fakes.length) {
            pick = fakes[Math.floor(Math.random() * fakes.length)];
          }
          castVoteInternal(hh, bot.id, pick.id);
        });
      });
  };

  const startBluffReveal = (h: HostState) => {
    if (h.phase === 'REVEAL') return;
    const gains: Record<string, number> = {};
    const missedNow = new Set<string>();

    for (const p of h.players) {
      const opt = h.options.find((o) => o.id === h.votes[p.id]);
      if (opt && opt.authorId === 'TRUTH') {
        gains[p.id] = (gains[p.id] ?? 0) + BLUFF_TRUTH_PTS;
      } else {
        missedNow.add(p.id);
      }
    }

    // Every voter fooled by a fake rewards its author.
    for (const optId of Object.values(h.votes)) {
      const opt = h.options.find((o) => o.id === optId);
      if (!opt || opt.authorId === 'TRUTH' || opt.authorId.startsWith('ghost')) continue;
      gains[opt.authorId] = (gains[opt.authorId] ?? 0) + BLUFF_FOOL_PTS;
    }

    const deckIdx = h.questionOrder[h.questionIndex];
    for (const p of h.players) {
      p.score += gains[p.id] ?? 0;
      if (missedNow.has(p.id)) {
        h.missed[p.id] = [...(h.missed[p.id] ?? []), deckIdx];
      }
    }

    h.roundGains = gains;
    setPhase(h, 'REVEAL', BLUFF_REVEAL_MS, () => {
      const hh = hostRef.current;
      if (hh) advanceFromReveal(hh);
    });
  };

  /* --------------------------- BOSS RAID ------------------------------ */

  const answerInternal = (h: HostState, playerId: string, optionIndex: number) => {
    if (h.phase !== 'ANSWER') return;
    if (h.answers[playerId]) return;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= h.mcqOptions.length) return;
    const p = h.players.find((x) => x.id === playerId);
    if (!p) return;

    const timeMs = Math.max(0, Date.now() - h.phaseStartedAt);
    const correct = optionIndex === h.correctIndex;
    let damage = 0;

    if (correct) {
      p.streak += 1;
      const mult = p.streak >= 3 ? 3 : p.streak === 2 ? 2 : 1;
      const speed = Math.max(0, 1 - timeMs / h.phaseDurationMs);
      damage = Math.round((100 + 50 * speed) * mult);
    } else {
      p.streak = 0;
    }

    h.answers[playerId] = { optionIndex, correct, timeMs, damage };
    h.picks[playerId] = optionIndex;
    publish();

    if (h.players.every((x) => h.answers[x.id])) {
      startBossReveal(h);
    }
  };

  const startAnswer = (h: HostState) => {
    const q = currentQuestion(h);
    if (!q) return;
    const truth = q.answer.trim();
    const distractors = shuffle(
      Array.from(new Set(q.botBluffs.map((b) => b.trim()).filter((b) => b && b.toLowerCase() !== truth.toLowerCase()))),
    ).slice(0, 3);
    while (distractors.length < 3) {
      const filler = ['None of the above', 'All of the above', 'It depends entirely on the exam'][distractors.length];
      if (!distractors.includes(filler) && filler.toLowerCase() !== truth.toLowerCase()) distractors.push(filler);
      else distractors.push(`Other option ${distractors.length + 1}`);
    }

    const opts = shuffle([truth, ...distractors]);
    h.mcqOptions = opts;
    h.correctIndex = opts.indexOf(truth);
    h.answers = {};
    h.picks = {};
    h.roundGains = {};

    setPhase(h, 'ANSWER', BOSS_ANSWER_MS, () => {
      const hh = hostRef.current;
      if (hh) startBossReveal(hh);
    });

    h.players
      .filter((p) => p.isBot)
      .forEach((bot) => {
        scheduleBot(1400 + Math.random() * 5200, () => {
          const hh = hostRef.current;
          if (!hh || hh.phase !== 'ANSWER' || hh.answers[bot.id]) return;
          const accuracy = botAccuracyRef.current.get(bot.id) ?? 0.62;
          const isCorrect = Math.random() < accuracy;
          let idx = hh.correctIndex;
          if (!isCorrect) {
            const wrongChoices = hh.mcqOptions.map((_, i) => i).filter((i) => i !== hh.correctIndex);
            idx = shuffle(wrongChoices)[0] ?? 0;
          }
          answerInternal(hh, bot.id, idx);
        });
      });
  };

  const startBossReveal = (h: HostState) => {
    if (h.phase === 'REVEAL') return;
    const deckIdx = h.questionOrder[h.questionIndex];
    const gains: Record<string, number> = {};
    let totalDamage = 0;

    for (const p of h.players) {
      const a = h.answers[p.id];
      if (a && a.correct) {
        gains[p.id] = a.damage;
        p.score += a.damage;
        totalDamage += a.damage;
      } else {
        h.missed[p.id] = [...(h.missed[p.id] ?? []), deckIdx];
        if (!a) p.streak = 0; // timeout also breaks the streak
      }
    }

    h.roundGains = gains;
    h.bossHp = Math.max(0, h.bossHp - totalDamage);

    setPhase(h, 'REVEAL', BOSS_REVEAL_MS, () => {
      const hh = hostRef.current;
      if (hh) advanceFromReveal(hh);
    });
  };

  /* ------------------------- game lifecycle --------------------------- */

  const beginGame = (h: HostState, deck: Deck, mode: GameMode) => {
    if (!deck.questions.length) return;
    h.deck = normalizeDeck(deck);
    h.mode = mode;
    const order = shuffle(h.deck.questions.map((_, i) => i));
    h.questionOrder = order.slice(0, Math.min(MAX_ROUNDS, order.length));
    h.totalQuestions = h.questionOrder.length;
    h.questionIndex = -1;
    h.players = h.players.map((p) => ({ ...p, score: 0, streak: 0 }));
    h.missed = {};
    h.players.forEach((p) => {
      h.missed[p.id] = [];
    });
    h.bossMaxHp = BOSS_HP_PER_PLAYER * Math.max(1, h.players.length);
    h.bossHp = h.bossMaxHp;
    h.submissions = {};
    h.options = [];
    h.votes = {};
    h.answers = {};
    h.picks = {};
    h.mcqOptions = [];
    h.roundGains = {};
    nextQuestion(h);
  };

  const backToLobby = (h: HostState) => {
    clearTimers();
    h.token += 1;
    h.phase = 'LOBBY';
    h.phaseEndsAt = 0;
    h.phaseDurationMs = 0;
    h.questionIndex = 0;
    h.questionOrder = [];
    h.totalQuestions = 0;
    h.submissions = {};
    h.options = [];
    h.votes = {};
    h.answers = {};
    h.picks = {};
    h.mcqOptions = [];
    h.roundGains = {};
    h.missed = {};
    h.players = h.players.map((p) => ({ ...p, score: 0, streak: 0 }));
    // Drop humans that already disconnected, keep bots.
    h.players = h.players.filter((p) => p.isBot || p.connected);
    publish();
  };

  const handleAction = (h: HostState, playerId: string, action: ClientAction) => {
    if (!h.players.some((p) => p.id === playerId)) return;
    switch (action.type) {
      case 'SUBMIT_BLUFF':
        submitBluffInternal(h, playerId, action.text);
        break;
      case 'VOTE':
        castVoteInternal(h, playerId, action.targetId);
        break;
      case 'ANSWER':
        answerInternal(h, playerId, action.optionIndex);
        break;
      case 'PLAY_AGAIN':
        if (h.phase === 'RECAP') backToLobby(h);
        break;
    }
  };

  /* --------------------------- networking ----------------------------- */

  const handleClientDisconnect = (message: string) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    destroyNetwork();
    hostRef.current = null;
    setRoleSafe(null);
    setStatus('error');
    setError(message);
    setSnapshot(null);
    setRoomCode(null);
  };

  const handleHostMessage = (h: HostState, raw: unknown) => {
    const msg = raw as ClientMessage;
    if (!msg || typeof msg !== 'object') return;
    const from = typeof msg.from === 'string' ? msg.from : '';
    const ch = channelRef.current;

    if (msg.type === 'JOIN') {
      const rawId = typeof msg.player?.id === 'string' && msg.player.id ? msg.player.id : from;
      if (!rawId) return;
      // The join window is the lobby. Once the match starts, the room is locked.
      if (h.phase !== 'LOBBY') {
        const rejected: ServerMessage = {
          type: 'REJECTED',
          to: rawId,
          reason: `Room ${h.roomCode} already started a match, so it is locked. Ask the host to open a new room after the match.`,
        };
        void ch?.publish('host', rejected).catch(() => {});
        return;
      }
      if (!h.players.some((p) => p.id === rawId)) {
        h.players.push({
          id: rawId,
          name: sanitizeName(msg.player?.name ?? ''),
          avatar: typeof msg.player?.avatar === 'string' && msg.player.avatar ? msg.player.avatar.slice(0, 8) : '🎓',
          isHost: false,
          isBot: false,
          connected: true,
          score: 0,
          streak: 0,
        });
        if (!h.missed[rawId]) h.missed[rawId] = [];
      }
      publish();
      return;
    }

    if (!from || !h.players.some((p) => p.id === from)) return;

    if (msg.type === 'ACTION') {
      handleAction(h, from, msg.action);
      return;
    }

    if (msg.type === 'LEAVE') {
      const p = h.players.find((x) => x.id === from);
      if (!p) return;
      if (h.phase === 'LOBBY') h.players = h.players.filter((x) => x.id !== from);
      else p.connected = false;
      publish();
    }
  };

  const startSolo = (profile: PlayerProfile, deck: Deck, mode: GameMode) => {
    cleanup();
    leavingRef.current = false;
    const selfId = makeId(10);
    selfIdRef.current = selfId;
    const h = makeLobby('SOLO', selfId, profile, true);
    hostRef.current = h;
    botAccuracyRef.current.clear();
    for (let i = 0; i < 3; i++) addBotToHost(h);
    setRoleSafe('host');
    setStatus('connected');
    setError(null);
    setRoomCode('SOLO');
    beginGame(h, deck, mode);
  };

  const createRoom = (profile: PlayerProfile, initialMode: GameMode = 'BLUFF') => {
    cleanup();
    leavingRef.current = false;
    const selfId = makeId(10);
    selfIdRef.current = selfId;
    botAccuracyRef.current.clear();
    setRoleSafe('host');
    setStatus('connecting');
    setError(null);
    setRoomCode(null);
    setSnapshot(null);

    const runId = runIdRef.current;
    const code = randomRoomCode();

    openAblyClient(selfId)
      .then((client) => {
        if (runIdRef.current !== runId) {
          try {
            client.close();
          } catch {
            /* ignore */
          }
          return;
        }
        ablyRef.current = client;
        const ch = roomChannel(client, code);
        channelRef.current = ch;
        const h = makeLobby(code, selfId, profile, false, initialMode);
        hostRef.current = h;

        ch.subscribe('client', (msg) => {
          const hh = hostRef.current;
          if (!hh || runIdRef.current !== runId) return;
          handleHostMessage(hh, (msg as { data?: unknown }).data);
        });

        setRoomCode(code);
        setStatus('connected');
        publish();
      })
      .catch((err) => {
        if (runIdRef.current !== runId) return;
        setRoleSafe(null);
        setStatus('error');
        setError(
          err instanceof Error
            ? err.message
            : 'Could not connect to the room service. Check your connection and try again.',
        );
      });
  };

  const joinRoom = (rawCode: string, profile: PlayerProfile) => {
    const code = rawCode.trim().toUpperCase();
    if (code.length !== 4) {
      setError('Enter the 4-letter room code.');
      setStatus('error');
      return;
    }
    cleanup();
    leavingRef.current = false;
    const runId = runIdRef.current;
    const selfId = makeId(10);
    selfIdRef.current = selfId;
    setRoleSafe('client');
    setStatus('connecting');
    setError(null);
    setRoomCode(code);
    setSnapshot(null);

    openAblyClient(selfId)
      .then((client) => {
        if (runIdRef.current !== runId) {
          try {
            client.close();
          } catch {
            /* ignore */
          }
          return;
        }
        ablyRef.current = client;
        const ch = roomChannel(client, code);
        channelRef.current = ch;

        let joinTimer: number | null = window.setTimeout(() => {
          joinTimer = null;
          if (runIdRef.current !== runId) return;
          handleClientDisconnect(`No room found with code ${code}. Check the code and try again.`);
        }, 8000);
        const clearJoinTimer = () => {
          if (joinTimer !== null) {
            window.clearTimeout(joinTimer);
            joinTimer = null;
          }
        };

        ch.subscribe('host', (msg) => {
          if (runIdRef.current !== runId) return;
          const data = (msg as { data?: unknown }).data as ServerMessage | undefined;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'REJECTED') {
            if (data.to && data.to !== selfId) return;
            clearJoinTimer();
            handleClientDisconnect(data.reason || 'The host closed the room.');
            return;
          }
          if (data.type === 'CLOSED') {
            clearJoinTimer();
            handleClientDisconnect(data.reason || 'The host closed the room.');
            return;
          }
          if (data.type === 'SNAPSHOT' && data.snapshot) {
            clearJoinTimer();
            clockOffsetRef.current = Date.now() - data.snapshot.serverNow;
            setSnapshot(data.snapshot);
            if (data.snapshot.roomCode) setRoomCode(data.snapshot.roomCode);
            setStatus('connected');
          }
        });

        const join: ClientMessage = {
          type: 'JOIN',
          from: selfId,
          player: { id: selfId, name: sanitizeName(profile.name), avatar: profile.avatar || '🎓' },
        };
        void ch.publish('client', join).catch(() => {
          /* the join timer shows the error if this never reaches the host */
        });
      })
      .catch((err) => {
        if (runIdRef.current !== runId) return;
        handleClientDisconnect(
          err instanceof Error
            ? err.message
            : 'Could not connect to the room service. Check your connection and try again.',
        );
      });
  };

  /* --------------------------- public API ----------------------------- */

  const sendAction = (action: ClientAction) => {
    if (roleRef.current === 'host') {
      const h = hostRef.current;
      if (h) handleAction(h, selfIdRef.current, action);
      return;
    }
    const ch = channelRef.current;
    if (ch) {
      const msg: ClientMessage = { type: 'ACTION', from: selfIdRef.current, action };
      void ch.publish('client', msg).catch(() => {
        /* ignore */
      });
    }
  };

  const startGame = (deck: Deck, mode: GameMode) => {
    const h = hostRef.current;
    if (!h || h.phase !== 'LOBBY' || !deck.questions.length) return;
    beginGame(h, deck, mode);
  };

  const addBot = () => {
    const h = hostRef.current;
    if (!h || h.phase !== 'LOBBY') return;
    if (h.players.filter((p) => p.isBot).length >= MAX_BOTS) return;
    addBotToHost(h);
    publish();
  };

  const skipStage = () => {
    const h = hostRef.current;
    if (!h) return;
    if (h.phase === 'REVEAL') {
      advanceFromReveal(h);
    } else if (h.phase === 'LEADERBOARD') {
      finishGame(h);
    } else if (h.phase === 'ROUND_INTRO') {
      clearTimers();
      h.token += 1;
      if (h.mode === 'BLUFF') startSubmit(h);
      else startAnswer(h);
    }
  };

  const submitBluff = (text: string) => sendAction({ type: 'SUBMIT_BLUFF', text });
  const vote = (targetId: string) => sendAction({ type: 'VOTE', targetId });
  const answer = (optionIndex: number) => sendAction({ type: 'ANSWER', optionIndex });
  const playAgain = () => sendAction({ type: 'PLAY_AGAIN' });

  const leave = () => {
    const ch = channelRef.current;
    const roleNow = roleRef.current;
    const sent = ch
      ? roleNow === 'host'
        ? ch.publish('host', { type: 'CLOSED', reason: 'The host closed the room.' } as ServerMessage)
        : roleNow === 'client'
          ? ch.publish('client', { type: 'LEAVE', from: selfIdRef.current } as ClientMessage)
          : null
      : null;
    leavingRef.current = true;
    const finish = () => {
      cleanup();
      setRoleSafe(null);
      setStatus('idle');
      setError(null);
      setRoomCode(null);
      setSnapshot(null);
    };
    if (sent) {
      // Give the goodbye message a moment to leave before closing the channel.
      window.setTimeout(finish, 350);
    } else {
      finish();
    }
  };

  const getServerNow = useCallback(() => {
    if (roleRef.current === 'host') return Date.now();
    return Date.now() - clockOffsetRef.current;
  }, []);

  useEffect(() => {
    return () => {
      leavingRef.current = true;
      clearTimers();
      try {
        channelRef.current?.unsubscribe();
      } catch {
        /* ignore */
      }
      try {
        ablyRef.current?.close();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    role,
    status,
    error,
    roomCode,
    selfId: selfIdRef.current,
    snapshot,
    getServerNow,
    createRoom,
    joinRoom,
    startSolo,
    startGame,
    addBot,
    skipStage,
    submitBluff,
    vote,
    answer,
    playAgain,
    leave,
  };
}

/** Make sure every question has an id before a game starts. */
function normalizeDeck(deck: Deck): Deck {
  return {
    ...deck,
    questions: deck.questions.map((q, i) => ({ ...q, id: q.id || `q-${i}` })),
  };
}
