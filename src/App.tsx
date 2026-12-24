import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, LogOut, Volume2, VolumeX, Zap } from 'lucide-react';
import type { Deck, GameMode, PlayerProfile } from './types';
import { PRESET_DECKS } from './data/presetDecks';
import { useMultiplayer } from './hooks/useMultiplayer';
import { pick, randomAvatar, randomName } from './utils/names';
import { sound, useSoundMuted } from './utils/sound';
import { refreshRefraction } from './utils/refraction';
import { LandingHero } from './components/LandingHero';
import { DeckCreatorModal, type CreatorSource } from './components/DeckCreatorModal';
import { Lobby } from './components/Lobby';
import { BluffGame } from './components/BluffGame';
import { BossRaidGame } from './components/BossRaidGame';
import { SmartRecap } from './components/SmartRecap';

const PROFILE_KEY = 'cramjam_profile';
const CUSTOM_DECKS_KEY = 'cramjam_custom_decks';

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      if (typeof parsed.name === 'string' && parsed.name.trim() && typeof parsed.avatar === 'string' && parsed.avatar) {
        return { name: parsed.name.slice(0, 24), avatar: parsed.avatar.slice(0, 8) };
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { name: randomName(), avatar: randomAvatar() };
}

function loadCustomDecks(): Deck[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((d): d is Deck => {
      if (!d || typeof d !== 'object') return false;
      const deck = d as Partial<Deck>;
      return (
        typeof deck.id === 'string' &&
        typeof deck.title === 'string' &&
        Array.isArray(deck.questions) &&
        deck.questions.length > 0 &&
        deck.questions.every((q) => q && typeof q.prompt === 'string' && typeof q.answer === 'string')
      );
    });
  } catch {
    return [];
  }
}

export default function App() {
  const mp = useMultiplayer();
  const muted = useSoundMuted();
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [customDecks, setCustomDecks] = useState<Deck[]>(() => loadCustomDecks());
  const [selectedDeckId, setSelectedDeckId] = useState<string>(PRESET_DECKS[0].id);
  const [mode, setMode] = useState<GameMode>('BLUFF');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorSource, setCreatorSource] = useState<CreatorSource>('notes');

  const decks = useMemo(() => [...PRESET_DECKS, ...customDecks], [customDecks]);
  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];

  const initialRoom = useMemo(() => {
    try {
      return (new URLSearchParams(window.location.search).get('room') ?? '').trim().toUpperCase();
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      /* storage unavailable */
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_DECKS_KEY, JSON.stringify(customDecks));
    } catch {
      /* storage unavailable or quota exceeded */
    }
  }, [customDecks]);

  // Re-scan the page whenever new glass chrome mounts (phase change, sheet open).
  useEffect(() => {
    const id = window.requestAnimationFrame(() => refreshRefraction());
    return () => window.cancelAnimationFrame(id);
  }, [mp.snapshot?.phase, mp.snapshot?.mode, creatorOpen]);

  const gameProfile = (): PlayerProfile => ({
    name: profile.name.trim() || randomName(),
    avatar: profile.avatar || randomAvatar(),
  });

  const handleCreate = () => {
    mp.createRoom(gameProfile());
  };

  const handleJoin = (code: string) => {
    mp.joinRoom(code, gameProfile());
  };

  const handleDemo = (demoMode: GameMode) => {
    mp.startSolo(gameProfile(), pick(PRESET_DECKS), demoMode);
  };

  const handleDeckCreated = (deck: Deck) => {
    setCustomDecks((prev) => [...prev.filter((d) => d.id !== deck.id), deck]);
    setSelectedDeckId(deck.id);
    setCreatorOpen(false);
  };

  const snap = mp.snapshot;
  const isHost = mp.role === 'host';
  const busy = mp.status === 'connecting' && !snap;

  let content: JSX.Element;
  if (!snap) {
    content = (
      <LandingHero
        profile={profile}
        onProfileChange={setProfile}
        onCreate={handleCreate}
        onJoin={handleJoin}
        onDemo={handleDemo}
        initialRoom={initialRoom}
        busy={busy}
        error={mp.error}
      />
    );
  } else if (snap.phase === 'LOBBY') {
    content = (
      <Lobby
        snapshot={snap}
        selfId={mp.selfId}
        isHost={isHost}
        decks={decks}
        selectedDeckId={selectedDeckId}
        onSelectDeck={setSelectedDeckId}
        mode={mode}
        onSelectMode={setMode}
        onStart={() => mp.startGame(selectedDeck, mode)}
        onAddBot={mp.addBot}
        onOpenCreator={(source) => {
          setCreatorSource(source);
          setCreatorOpen(true);
        }}
      />
    );
  } else if (snap.phase === 'RECAP') {
    content = (
      <SmartRecap
        snapshot={snap}
        selfId={mp.selfId}
        isHost={isHost}
        onPlayAgain={mp.playAgain}
        onLeave={mp.leave}
      />
    );
  } else if (snap.mode === 'BLUFF') {
    content = (
      <BluffGame
        snapshot={snap}
        selfId={mp.selfId}
        isHost={isHost}
        getServerNow={mp.getServerNow}
        onSubmit={mp.submitBluff}
        onVote={mp.vote}
        onNext={mp.skipStage}
      />
    );
  } else {
    content = (
      <BossRaidGame
        snapshot={snap}
        selfId={mp.selfId}
        isHost={isHost}
        getServerNow={mp.getServerNow}
        onAnswer={mp.answer}
        onNext={mp.skipStage}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top nav */}
      <header className="toolbar glass" data-refract="0.9" data-refract-blur="12">
        <div className="mx-auto flex h-full w-full max-w-5xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-[8px] bg-accent text-white">
              <Zap size={15} fill="currentColor" strokeWidth={0} />
            </span>
            <span className="text-[17px] font-semibold tracking-tight text-ink">CramJam</span>
          </div>

          <div className="flex items-center gap-1.5">
            {snap && snap.roomCode && !snap.solo && (
              <span className="hidden items-center gap-1.5 rounded-full bg-black/[0.05] px-3 py-1.5 text-xs font-medium text-muted sm:inline-flex">
                Room <span className="font-semibold tracking-[0.08em] text-ink">{snap.roomCode}</span>
              </span>
            )}
            {snap && snap.solo && (
              <span className="hidden rounded-full bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent sm:inline-flex">
                Solo demo
              </span>
            )}
            <button
              type="button"
              onClick={() => sound.toggle()}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              className={`grid h-11 w-11 place-items-center rounded-full transition-all duration-200 active:scale-90 sm:h-9 sm:w-9 ${
                muted ? 'bg-black/[0.05] text-muted hover:bg-black/[0.08]' : 'bg-accent/10 text-accent hover:bg-accent/15'
              }`}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            {snap && (
              <button
                type="button"
                onClick={() => {
                  sound.pop();
                  mp.leave();
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-black/[0.05] px-3.5 py-1.5 text-[13px] font-medium text-ink transition-all duration-200 active:scale-[0.97] hover:bg-black/[0.08] sm:min-h-0"
              >
                <LogOut size={14} /> Leave
              </button>
            )}
          </div>
        </div>
      </header>
      <div className="scroll-edge" aria-hidden="true" />

      {snap && mp.error && (
        <div className="mx-auto mt-3 flex w-full max-w-5xl items-start gap-2.5 px-4">
          <div className="flex flex-1 items-start gap-2.5 rounded-2xl bg-[#ff3b30]/[0.08] px-4 py-3 text-sm text-negative ring-1 ring-[#ff3b30]/20">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>{mp.error}</span>
          </div>
        </div>
      )}

      <main className="flex-1">{content}</main>

      <footer className="px-4 py-8 text-center text-xs text-muted">
        <p>
          CramJam · Agora EdTech Sprint · peer-to-peer rooms, zero accounts, all sound synthesized in your browser.
        </p>
      </footer>

      <DeckCreatorModal
        open={creatorOpen}
        source={creatorSource}
        onClose={() => setCreatorOpen(false)}
        onCreated={handleDeckCreated}
      />
    </div>
  );
}
