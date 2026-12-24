import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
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

/* ------------------------------------------------------------------ */
/* Tunables                                                            */
/* ------------------------------------------------------------------ */

const PROTOCOL = 1;
const PEER_PREFIX = 'cramjam-v1-';
const MAX_ROUNDS = 8;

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
  | { type: 'JOIN'; player: { id: string; name: string; avatar: string } }
  | { type: 'ACTION'; action: ClientAction };

type ServerMessage =
  | { type: 'SNAPSHOT'; snapshot: Snapshot }
  | { type: 'REJECTED'; reason: string };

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
  createRoom: (profile: PlayerProfile) => void;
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

function makeLobby(code: string, selfId: string, profile: PlayerProfile, solo: boolean): HostState {
  return {
    solo,
    roomCode: code,
    hostId: selfId,
    deck: PRESET_DECKS[0],
    mode: 'BLUFF',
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
  const isBluffVote = h.mode === 'BLUFF' && (h.phase === 'VOTE' || h.phase === 'REVEAL');
  const isBossVisible = h.mode === 'BOSS_RAID' && (h.phase === 'ANSWER' || h.phase === 'REVEAL');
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
    correctIndex: h.mode === 'BOSS_RAID' && h.phase === 'REVEAL' ? h.correctIndex : -1,
    results: h.mode === 'BOSS_RAID' && h.phase === 'REVEAL' ? { ...h.answers } : {},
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
  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const connsRef = useRef<Map<string, DataConnection>>(new Map());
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
    connsRef.current.forEach((c) => {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    });
    connsRef.current.clear();
    if (connRef.current) {
      try {
        connRef.current.close();
      } catch {
        /* ignore */
      }
      connRef.current = null;
    }
    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        /* ignore */
      }
      peerRef.current = null;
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
    connsRef.current.forEach((conn) => {
      if (conn.open) {
        try {
          const msg: ServerMessage = { type: 'SNAPSHOT', snapshot: snap };
          conn.send(msg);
        } catch {
          /* connection dropped mid-send */
        }
      }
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
    const bossDead = h.mode === 'BOSS_RAID' && h.bossHp <= 0;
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

  const attachHostConnection = (conn: DataConnection) => {
    let boundPlayerId: string | null = null;

    conn.on('data', (data) => {
      const h = hostRef.current;
      if (!h) return;
      const msg = data as ClientMessage;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'JOIN') {
        // The join window is the lobby. Once the match starts, the room is locked.
        if (h.phase !== 'LOBBY') {
          try {
            const rejected: ServerMessage = {
              type: 'REJECTED',
              reason: `Room ${h.roomCode} already started a match, so it is locked. Ask the host to open a new room after the match.`,
            };
            conn.send(rejected);
          } catch {
            /* connection already gone */
          }
          return;
        }
        const rawId = typeof msg.player?.id === 'string' ? msg.player.id : makeId(10);
        // Avoid duplicate ids (e.g. a player reconnecting or replaying a tab).
        let id = rawId;
        if (h.players.some((p) => p.id === id)) id = makeId(10);
        h.players.push({
          id,
          name: sanitizeName(msg.player?.name ?? ''),
          avatar: typeof msg.player?.avatar === 'string' && msg.player.avatar ? msg.player.avatar.slice(0, 8) : '🎓',
          isHost: false,
          isBot: false,
          connected: true,
          score: 0,
          streak: 0,
        });
        if (!h.missed[id]) h.missed[id] = [];
        boundPlayerId = id;
        connsRef.current.set(id, conn);
        publish();
      } else if (msg.type === 'ACTION') {
        if (boundPlayerId) handleAction(h, boundPlayerId, msg.action);
      }
    });

    const onClose = () => {
      const h = hostRef.current;
      if (boundPlayerId) connsRef.current.delete(boundPlayerId);
      if (!h || !boundPlayerId) return;
      const p = h.players.find((x) => x.id === boundPlayerId);
      if (!p) return;
      if (h.phase === 'LOBBY') {
        h.players = h.players.filter((x) => x.id !== boundPlayerId);
      } else {
        p.connected = false;
      }
      publish();
    };

    conn.on('close', onClose);
    conn.on('error', onClose);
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

  const createRoom = (profile: PlayerProfile) => {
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

    const tryCreate = (attempt: number) => {
      if (runIdRef.current !== runId) return;
      const code = randomRoomCode();
      let peer: Peer;
      try {
        peer = new Peer(`${PEER_PREFIX}${code}`, { debug: 0 });
      } catch {
        setError('Could not start the room server connection.');
        setStatus('error');
        return;
      }
      peerRef.current = peer;
      let opened = false;
      let settled = false;

      const openLobby = (offline: boolean) => {
        if (settled) return;
        settled = true;
        const h = makeLobby(code, selfId, profile, false);
        hostRef.current = h;
        setRoomCode(code);
        setStatus(offline ? 'error' : 'connected');
        if (offline) {
          setError('Room server unreachable. You can still play locally with bots, but friends cannot join right now.');
          addBotToHost(h);
        }
        publish();
      };

      // If the public signaling server is slow or blocked, fall back to a local lobby.
      const fallback = window.setTimeout(() => {
        if (!opened && !settled && runIdRef.current === runId) openLobby(true);
      }, 6500);

      peer.on('open', () => {
        opened = true;
        window.clearTimeout(fallback);
        if (runIdRef.current !== runId) return;
        // Always accept joins, even if the offline fallback lobby already opened.
        peer.on('connection', attachHostConnection);
        openLobby(false);
      });

      peer.on('disconnected', () => {
        if (leavingRef.current || runIdRef.current !== runId || peerRef.current !== peer) return;
        window.setTimeout(() => {
          if (!leavingRef.current && peerRef.current === peer && !peer.destroyed) {
            try {
              peer.reconnect();
            } catch {
              /* destroyed */
            }
          }
        }, 1200);
      });

      peer.on('error', (err) => {
        window.clearTimeout(fallback);
        if (!opened && !settled) {
          if (err.type === 'unavailable-id' && attempt < 4) {
            try {
              peer.destroy();
            } catch {
              /* ignore */
            }
            tryCreate(attempt + 1);
            return;
          }
          if (runIdRef.current === runId) openLobby(true);
        }
      });
    };

    tryCreate(0);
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

    let peer: Peer;
    try {
      peer = new Peer({ debug: 0 });
    } catch {
      handleClientDisconnect('Could not start the connection. Check your network and try again.');
      return;
    }
    peerRef.current = peer;

    peer.on('open', () => {
      if (runIdRef.current !== runId || peerRef.current !== peer) return;
      let conn: DataConnection;
      try {
        conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
      } catch {
        handleClientDisconnect('Could not connect to the room.');
        return;
      }
      connRef.current = conn;

      conn.on('open', () => {
        if (runIdRef.current !== runId) return;
        setStatus('connected');
        clockOffsetRef.current = 0;
        const join: ClientMessage = {
          type: 'JOIN',
          player: { id: selfId, name: sanitizeName(profile.name), avatar: profile.avatar || '🎓' },
        };
        try {
          conn.send(join);
        } catch {
          handleClientDisconnect('Could not reach the host.');
        }
      });

      conn.on('data', (data) => {
        const msg = data as ServerMessage;
        if (msg && msg.type === 'REJECTED') {
          handleClientDisconnect(msg.reason || 'The host closed the room.');
          return;
        }
        if (msg && msg.type === 'SNAPSHOT' && msg.snapshot) {
          clockOffsetRef.current = Date.now() - msg.snapshot.serverNow;
          setSnapshot(msg.snapshot);
          if (msg.snapshot.roomCode) setRoomCode(msg.snapshot.roomCode);
        }
      });

      conn.on('close', () => handleClientDisconnect('The host closed the room.'));
      conn.on('error', () => handleClientDisconnect('Connection to the host failed.'));
    });

    peer.on('error', (err) => {
      if (leavingRef.current || runIdRef.current !== runId) return;
      if (err.type === 'peer-unavailable') {
        handleClientDisconnect(`No room found with code ${code}. Check the code and try again.`);
      } else {
        handleClientDisconnect('Could not connect to the room server. Check your network and try again.');
      }
    });

    peer.on('disconnected', () => {
      if (leavingRef.current || runIdRef.current !== runId || peerRef.current !== peer) return;
      if (!connRef.current || !connRef.current.open) {
        handleClientDisconnect('Lost connection to the room server. Please try again.');
      }
    });
  };

  /* --------------------------- public API ----------------------------- */

  const sendAction = (action: ClientAction) => {
    if (roleRef.current === 'host') {
      const h = hostRef.current;
      if (h) handleAction(h, selfIdRef.current, action);
      return;
    }
    const conn = connRef.current;
    if (conn && conn.open) {
      try {
        const msg: ClientMessage = { type: 'ACTION', action };
        conn.send(msg);
      } catch {
        /* ignore */
      }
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
    cleanup();
    setRoleSafe(null);
    setStatus('idle');
    setError(null);
    setRoomCode(null);
    setSnapshot(null);
  };

  const getServerNow = useCallback(() => {
    if (roleRef.current === 'host') return Date.now();
    return Date.now() - clockOffsetRef.current;
  }, []);

  useEffect(() => {
    return () => {
      leavingRef.current = true;
      clearTimers();
      connsRef.current.forEach((c) => {
        try {
          c.close();
        } catch {
          /* ignore */
        }
      });
      if (connRef.current) {
        try {
          connRef.current.close();
        } catch {
          /* ignore */
        }
      }
      if (peerRef.current) {
        try {
          peerRef.current.destroy();
        } catch {
          /* ignore */
        }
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
