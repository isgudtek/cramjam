export const AVATARS = [
  '🦉', '🐙', '🦊', '🐸', '🧙', '🤖', '🦄', '🐼',
  '🦁', '👽', '🐧', '🐝', '🧛', '🐢', '🦖', '🍕',
];

const NAME_ADJ = [
  'Caffeinated', 'Last-Minute', 'Nocturnal', 'Quiz', 'Overachieving', 'Sleep-Deprived',
  'Chaotic', 'Avid', 'Sharp', 'Cramming', 'Zen', 'Turbo', 'Rogue', 'Scholarly',
  'Midnight', 'Elite', 'Hyper', 'Focused', 'Caffeinated', 'Last-Minute',
];

const NAME_NOUN = [
  'Owl', 'Legend', 'Goblin', 'Wizard', 'Ninja', 'Hamster', 'Prodigy', 'Scholar',
  'Raccoon', 'Panda', 'Comet', 'Cactus', 'Falcon', 'Yak', 'Squid', 'Pirate',
  'Owl', 'Legend',
];

export interface BotProfile {
  name: string;
  avatar: string;
  /** Chance a bot answers a Boss Raid question correctly. */
  accuracy: number;
}

export const BOT_PROFILES: BotProfile[] = [
  { name: 'Caffeinated Owl', avatar: '🦉', accuracy: 0.66 },
  { name: 'Last-Minute Legend', avatar: '🏃', accuracy: 0.58 },
  { name: 'Quiz Goblin', avatar: '👺', accuracy: 0.72 },
  { name: 'Midnight Scholar', avatar: '🧙', accuracy: 0.63 },
  { name: 'Note-Taker Ninja', avatar: '🥷', accuracy: 0.69 },
  { name: 'Procrastination Pro', avatar: '🦥', accuracy: 0.52 },
];

function rand(n: number): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export function pick<T>(arr: readonly T[]): T {
  return arr[rand(arr.length)];
}

export function randomName(): string {
  return `${pick(NAME_ADJ)} ${pick(NAME_NOUN)}`;
}

export function randomAvatar(): string {
  return pick(AVATARS);
}

export function randomRoomCode(): string {
  // No I/O to avoid confusion with 1/0.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[rand(chars.length)];
  return code;
}

export function makeId(len = 10): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[rand(chars.length)];
  return out;
}

export function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sanitizeName(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return clean || randomName();
}
