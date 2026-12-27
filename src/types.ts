export type GameMode = 'BLUFF' | 'BOSS_RAID' | 'CLASSROOM_JAM';

export type Phase =
  | 'LOBBY'
  | 'ROUND_INTRO'
  | 'SUBMIT'
  | 'VOTE'
  | 'REVEAL'
  | 'ANSWER'
  | 'LEADERBOARD'
  | 'RECAP';

export type QuestionType = 'multiple_choice' | 'missing_word';

export interface Question {
  id: string;
  /** Short concept label, used in the cheat sheet. */
  concept: string;
  /** Prompt with a ______ blank (or a direct question). */
  prompt: string;
  /** The real answer. */
  answer: string;
  explanation: string;
  /** Plausible wrong answers used by bots and boss-raid distractors. */
  botBluffs: string[];
  /** Question format chosen by the quiz generator. */
  type?: QuestionType;
  /** Learning level from the generator (understand | apply | analyze). */
  bloomLevel?: string;
  difficulty?: string;
  /** Exact quote from the source that proves the answer. */
  sourceQuote?: string;
}

export interface Deck {
  id: string;
  title: string;
  emoji: string;
  description: string;
  accent: 'lime' | 'violet' | 'rose' | 'cyan' | 'amber';
  questions: Question[];
  /** Webpage the quiz was built from, when it came from a link (used for the card picture). */
  sourceUrl?: string;
  /** Public showcase fields, filled in by the Worker when a quiz is shared. */
  image?: string;
  imageCredit?: string;
  group?: string;
  creator?: string;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  score: number;
  streak: number;
}

export interface PublicOption {
  id: string;
  text: string;
  /** 'TRUTH', a player id, or 'ghost_*' for filler options. */
  authorId: string;
}

export interface AnswerResult {
  optionIndex: number;
  correct: boolean;
  timeMs: number;
  damage: number;
}

/** Full authoritative state, broadcast by the host to every client. */
export interface Snapshot {
  protocol: number;
  solo: boolean;
  roomCode: string;
  hostId: string;
  deck: Deck;
  mode: GameMode;
  phase: Phase;
  players: Player[];
  /** 1-based round number. */
  questionNumber: number;
  totalQuestions: number;
  question: Question | null;
  /** Host-clock epoch ms when the current timed phase ends (0 = untimed). */
  phaseEndsAt: number;
  phaseDurationMs: number;
  /** Host-clock epoch ms when this snapshot was built (for clock offset). */
  serverNow: number;
  submitted: string[];
  voted: string[];
  answered: string[];
  options: PublicOption[];
  votes: Record<string, string>;
  picks: Record<string, number>;
  roundGains: Record<string, number>;
  bossHp: number;
  bossMaxHp: number;
  mcqOptions: string[];
  /** Correct option index, only exposed during BOSS_RAID reveal. */
  correctIndex: number;
  results: Record<string, AnswerResult>;
  /** playerId -> deck question indices they missed this match. */
  missed: Record<string, number[]>;
}

export interface PlayerProfile {
  name: string;
  avatar: string;
}

export type ClientAction =
  | { type: 'SUBMIT_BLUFF'; text: string }
  | { type: 'VOTE'; targetId: string }
  | { type: 'ANSWER'; optionIndex: number }
  | { type: 'PLAY_AGAIN' };
