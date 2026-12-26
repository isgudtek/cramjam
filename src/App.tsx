import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, LogOut, Volume2, VolumeX } from 'lucide-react';
import logoSm from './assets/logo-sm.webp';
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
import { fetchShowcase, publishDeck, type ShowcaseItem } from './utils/showcase';
import { trackVisit } from './utils/visits';

const PROFILE_KEY = 'cramjam_profile';
const CUSTOM_DECKS_KEY = 'cramjam_custom_decks';
const PUBLISHED_KEY = 'cramjam_showcase_published';

function loadPublishedIds(): string[] {
  try {
    const raw = localStorage.getItem(PUBLISHED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function savePublishedIds(ids: string[]) {
  try {
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    /* storage unavailable */
  }
}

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
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [selectedDeckId, setSelectedDeckId] = useState<string>(PRESET_DECKS[0].id);
  const [mode, setMode] = useState<GameMode>('BLUFF');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorSource, setCreatorSource] = useState<CreatorSource>('notes');
  const [showcaseItems, setShowcaseItems] = useState<ShowcaseItem[]>([]);
  const [showcaseLoading, setShowcaseLoading] = useState(true);
  const [showcaseError, setShowcaseError] = useState<string | null>(null);
  const [visitors, setVisitors] = useState<number | null>(null);
  const autoJoinRef = useRef(false);

  const loadShowcase = () => {
    setShowcaseLoading(true);
    setShowcaseError(null);
    fetchShowcase()
      .then((items) => setShowcaseItems(items))
      .catch((e) => setShowcaseError(e instanceof Error ? e.message : 'Could not load the showcase right now.'))
      .finally(() => setShowcaseLoading(false));
  };

  const decks = useMemo(() => {
    const fresh = justCreatedId ? customDecks.filter((d) => d.id === justCreatedId) : [];
    const rest = customDecks.filter((d) => d.id !== justCreatedId);
    return [...fresh, ...PRESET_DECKS, ...rest];
  }, [customDecks, justCreatedId]);
  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];

  const initialRoom = useMemo(() => {
    try {
      return (new URLSearchParams(window.location.search).get('room') ?? '').trim().toUpperCase();
    } catch {
      return '';
    }
  }, []);

  // Count this visit once on load and show the total (no cookies, no stored IDs).
  useEffect(() => {
    let cancelled = false;
    trackVisit().then((stats) => {
      if (!cancelled && stats) setVisitors(stats.visitors);
    });
    return () => {
      cancelled = true;
    };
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

  // On first load: share any local quizzes that are not in the showcase yet, then load the showcase.
  useEffect(() => {
    let cancelled = false;
    const published = new Set(loadPublishedIds());
    const pending = loadCustomDecks().filter((d) => !published.has(d.id));
    const creator = profile.name.trim() || 'A student';
    void (async () => {
      let changed = false;
      for (const deck of pending) {
        const item = await publishDeck(deck, creator);
        if (item) {
          published.add(deck.id);
          changed = true;
          setCustomDecks((prev) =>
            prev.map((d) =>
              d.id === deck.id
                ? { ...d, image: item.image || d.image, imageCredit: item.imageCredit || d.imageCredit, group: item.group || d.group }
                : d,
            ),
          );
        }
      }
      if (changed) savePublishedIds([...published]);
      if (!cancelled) loadShowcase();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One-tap join from a QR link: ?room=CODE&jam=1 (classroom) or ?room=CODE&auto=1 (any room)
  useEffect(() => {
    if (autoJoinRef.current) return;
    let cancelled = false;
    const id = window.setTimeout(() => {
      if (cancelled || autoJoinRef.current) return;
      try {
        const params = new URLSearchParams(window.location.search);
        const code = (params.get('room') ?? '').trim().toUpperCase();
        const oneTap = params.get('jam') === '1' || params.get('auto') === '1';
        if (oneTap && /^[A-Z]{4}$/.test(code)) {
          autoJoinRef.current = true;
          mp.joinRoom(code, gameProfile());
        }
      } catch {
        /* ignore */
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-scan the page whenever new glass chrome mounts (phase change, sheet open).
  useEffect(() => {
    const id = window.requestAnimationFrame(() => refreshRefraction());
    return () => window.cancelAnimationFrame(id);
  }, [mp.snapshot?.phase, mp.snapshot?.mode, creatorOpen]);

  // Entering or leaving a room starts at the top of the page, even when the landing page was scrolled.
  const hadSnapRef = useRef(false);
  const hasSnap = Boolean(mp.snapshot);
  useEffect(() => {
    if (hasSnap !== hadSnapRef.current) {
      hadSnapRef.current = hasSnap;
      window.scrollTo({ top: 0, behavior: 'auto' });
      // Back on the landing page: pick up any quizzes shared since the last look.
      if (!hasSnap) loadShowcase();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSnap]);

  const gameProfile = (): PlayerProfile => ({
    name: profile.name.trim() || randomName(),
    avatar: profile.avatar || randomAvatar(),
  });

  const handleCreate = () => {
    setMode('BLUFF');
    mp.createRoom(gameProfile());
  };

  const handleJoin = (code: string) => {
    mp.joinRoom(code, gameProfile());
  };

  const handleDemo = (demoMode: GameMode) => {
    mp.startSolo(gameProfile(), pick(PRESET_DECKS), demoMode);
  };

  const handleClassroom = () => {
    setMode('CLASSROOM_JAM');
    mp.createRoom(gameProfile(), 'CLASSROOM_JAM');
  };

  const handlePlayShowcase = (deck: Deck, playMode: GameMode) => {
    mp.startSolo(gameProfile(), deck, playMode);
  };

  const handleDeckCreated = (deck: Deck) => {
    setCustomDecks((prev) => [deck, ...prev.filter((d) => d.id !== deck.id)]);
    setJustCreatedId(deck.id);
    setSelectedDeckId(deck.id);
    setCreatorOpen(false);
    // Share the new quiz in the public showcase. A failed share never blocks play.
    void publishDeck(deck, profile.name.trim() || 'A student').then((item) => {
      if (item) {
        const published = new Set(loadPublishedIds());
        published.add(deck.id);
        savePublishedIds([...published]);
        setCustomDecks((prev) =>
          prev.map((d) =>
            d.id === deck.id
              ? { ...d, image: item.image || d.image, imageCredit: item.imageCredit || d.imageCredit, group: item.group || d.group }
              : d,
          ),
        );
      }
      loadShowcase();
      // If the save was slow or failed, check again shortly so the quiz shows up when it lands.
      if (!item) window.setTimeout(loadShowcase, 6000);
    });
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
        onClassroom={handleClassroom}
        initialRoom={initialRoom}
        busy={busy}
        error={mp.error}
        showcaseItems={showcaseItems}
        showcaseLoading={showcaseLoading}
        showcaseError={showcaseError}
        onRefreshShowcase={loadShowcase}
        onPlayShowcase={handlePlayShowcase}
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
        onStart={() =>
          mp.startGame(
            selectedDeck,
            snap.mode === 'CLASSROOM_JAM' ? 'CLASSROOM_JAM' : mode === 'CLASSROOM_JAM' ? 'BLUFF' : mode,
          )
        }
        onAddBot={mp.addBot}
        justCreatedId={justCreatedId}
        myDeckIds={customDecks.map((d) => d.id)}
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
            <img
              src={logoSm}
              alt="CramJam"
              width={96}
              height={62}
              className="h-10 w-auto select-none"
              draggable={false}
            />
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
        {visitors !== null && (
          <p className="mt-1.5">
            {visitors.toLocaleString()} {visitors === 1 ? 'visitor' : 'visitors'} so far · no cookies, no tracking
          </p>
        )}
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
