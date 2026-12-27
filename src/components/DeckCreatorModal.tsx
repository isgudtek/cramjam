import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Globe,
  Loader2,
  Sparkles,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import type { Deck } from '../types';
import {
  ContentBlockedError,
  STORAGE_KEYS,
  extractDocxText,
  extractLinkText,
  extractPdfText,
  extractYouTubeTranscript,
  generateDeckOffline,
  generateDeckWithAI,
  type LlmProvider,
} from '../utils/aiGenerator';
import { sound } from '../utils/sound';

export type CreatorSource = 'notes' | 'file' | 'web' | 'youtube';

interface DeckCreatorModalProps {
  open: boolean;
  source: CreatorSource;
  onClose: () => void;
  onCreated: (deck: Deck) => void;
}

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

const TABS: { id: CreatorSource; label: string; icon: typeof FileText }[] = [
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'file', label: 'PDF / DOC', icon: FileUp },
  { id: 'web', label: 'Website', icon: Globe },
  { id: 'youtube', label: 'YouTube', icon: Youtube },
];

export function DeckCreatorModal({ open, source, onClose, onCreated }: DeckCreatorModalProps) {
  const [tab, setTab] = useState<CreatorSource>(source);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [linkUrl, setLinkUrl] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState('Building deck…');
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<LlmProvider>(() => {
    const stored = readStored(STORAGE_KEYS.provider);
    return stored === 'gemini' || stored === 'openai' ? stored : 'nebius';
  });
  const [apiKey, setApiKey] = useState(() => readStored(STORAGE_KEYS.key));
  const [showKey, setShowKey] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) setTab(source);
  }, [open, source]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.provider, provider);
      localStorage.setItem(STORAGE_KEYS.key, apiKey.trim());
    } catch {
      /* storage unavailable */
    }
  }, [provider, apiKey]);

  if (!open) return null;

  const busy = extracting || generating || linkBusy;
  const usesAI = provider === 'nebius' || Boolean(apiKey.trim());

  const addText = (chunk: string) => {
    setText((prev) => `${prev ? `${prev}\n\n` : ''}${chunk}`.slice(0, 12000));
  };

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const name = file.name.replace(/\.[^.]+$/, '');
    setFileName(file.name);
    if (!title.trim()) setTitle(name.slice(0, 44));

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isDocx = /\.docx$/i.test(file.name);
    try {
      if (isPdf) {
        setExtracting(true);
        setProgress(0);
        const extracted = await extractPdfText(file, (r) => setProgress(r));
        addText(extracted);
      } else if (isDocx) {
        setExtracting(true);
        setProgress(0);
        const extracted = await extractDocxText(file);
        addText(extracted);
      } else if (/\.doc$/i.test(file.name)) {
        throw new Error('Old .doc files are not supported. Save the file as .docx or PDF, then try again.');
      } else {
        const raw = await file.text();
        addText(raw);
      }
      sound.pop();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.');
    } finally {
      setExtracting(false);
    }
  };

  const handleLink = async () => {
    const url = linkUrl.trim();
    if (!url || busy) return;
    setError(null);
    setLinkBusy(true);
    try {
      const result =
        tab === 'youtube' ? await extractYouTubeTranscript(url) : await extractLinkText(url);
      addText(result.text);
      if (!title.trim()) setTitle(result.source.replace(/\s*[-|]\s*YouTube.*$/i, '').slice(0, 44));
      // Remember a webpage link so the Worker can use that page's own picture.
      setSourceUrl(tab === 'web' ? url : '');
      setLinkUrl('');
      sound.pop();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that link.');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (busy) return;
    setError(null);
    const clean = text.trim();
    if (clean.length < 120) {
      setError(
        tab === 'file'
          ? 'Add a PDF or Word file with enough text, or paste at least a few sentences of notes.'
          : tab === 'web' || tab === 'youtube'
            ? 'Import the page or video first (or paste a few sentences of notes) so there is enough to quiz you on.'
            : 'Paste at least a few sentences of notes so there is enough to quiz you on.',
      );
      return;
    }
    const deckTitle = title.trim() || fileName.replace(/\.[^.]+$/, '') || 'My Notes Deck';
    setGenerating(true);
    setStatus(usesAI ? 'Understanding the material…' : 'Building deck…');
    try {
      const key = apiKey.trim();
      let deck: Deck;
      if (usesAI) {
        try {
          deck = await generateDeckWithAI(clean, key, provider, deckTitle, setStatus);
        } catch (aiError) {
          // Adult or NSFW notes stay blocked: never make a deck from them.
          if (aiError instanceof ContentBlockedError) throw aiError;
          // AI failed or timed out: still give the player a playable deck from the offline builder.
          try {
            deck = generateDeckOffline(clean, deckTitle);
          } catch {
            throw aiError;
          }
        }
      } else {
        deck = generateDeckOffline(clean, deckTitle);
      }
      if (sourceUrl) deck = { ...deck, sourceUrl };
      sound.streak(3);
      onCreated(deck);
      setText('');
      setTitle('');
      setFileName('');
      setSourceUrl('');
      setError(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed. Try again.');
    } finally {
      setGenerating(false);
    }
  };

  const busyLabel = generating
    ? status
    : linkBusy
      ? tab === 'youtube'
        ? 'Getting video script…'
        : 'Reading webpage…'
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Create a deck from your notes"
    >
      <div
        data-refract="0.8"
        data-refract-blur="14"
        className="glass glass-text scroll-thin max-h-[92vh] w-full max-w-2xl animate-pop-in overflow-y-auto rounded-[26px] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="pill">
              <Sparkles size={12} className="text-accent" /> AI deck builder
            </span>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Create a quiz deck</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
              Pick a source: notes, a PDF or Word file, a webpage, or a YouTube video. Everything stays in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="icon-btn -mr-2 -mt-2 h-11 w-11 shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[#ff3b30]/[0.08] px-4 py-3 text-sm font-medium text-negative ring-1 ring-[#ff3b30]/20">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Source tabs */}
        <div className="segmented mt-6 w-full" role="tablist" aria-label="Deck source">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              disabled={busy}
              onClick={() => {
                setTab(id);
                setError(null);
                sound.tick();
              }}
              className="flex items-center justify-center gap-1.5"
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>

        {/* Deck title */}
        <div className="mt-5">
          <label htmlFor="deck-title" className="label mb-1.5 block">
            Deck title (optional)
          </label>
          <input
            id="deck-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={44}
            placeholder="e.g. Bio 101 Midterm"
            className="field"
          />
        </div>

        {/* Source panel */}
        {tab === 'file' && (
          <div className="mt-4 rounded-2xl border-[0.5px] border-dashed border-black/20 p-5 text-center">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.doc,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="btn-primary mx-auto px-5 py-3 text-sm"
            >
              {extracting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              {extracting ? `Reading file ${Math.round(progress * 100)}%` : 'Choose a PDF or Word file'}
            </button>
            <p className="mt-2.5 text-xs leading-relaxed text-muted">
              Supported: PDF, DOCX, TXT and MD files (up to 30 PDF pages).
              {fileName && <> Current file: {fileName}</>}
            </p>
          </div>
        )}

        {tab === 'web' && (
          <div className="mt-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleLink();
                  }
                }}
                disabled={busy}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste a webpage link, e.g. https://en.wikipedia.org/wiki/Photosynthesis"
                aria-label="Webpage link"
                className="field flex-1 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={busy || !linkUrl.trim()}
                onClick={() => void handleLink()}
                className="btn-secondary shrink-0 px-4 py-2.5 text-sm"
              >
                {linkBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
                {linkBusy ? 'Reading webpage…' : 'Read webpage'}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Reads only the main content of a public page (menus, footers and ads are removed). Login-only pages will not work.
            </p>
          </div>
        )}

        {tab === 'youtube' && (
          <div className="mt-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleLink();
                  }
                }}
                disabled={busy}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste a YouTube video link, e.g. https://www.youtube.com/watch?v=…"
                aria-label="YouTube video link"
                className="field flex-1 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={busy || !linkUrl.trim()}
                onClick={() => void handleLink()}
                className="btn-secondary shrink-0 px-4 py-2.5 text-sm"
              >
                {linkBusy ? <Loader2 size={15} className="animate-spin" /> : <Youtube size={15} />}
                {linkBusy ? 'Getting video script…' : 'Get video script'}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Uses the video captions (spoken script), not the page text. The video must be public and have captions.
            </p>
          </div>
        )}

        {/* Notes / imported text */}
        <div className="mt-4">
          <label htmlFor="deck-notes" className="label mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <FileText size={13} /> {tab === 'notes' ? 'Lecture notes' : 'Imported text (you can edit it)'}
            </span>
            <span className="font-normal text-faint">{text.length.toLocaleString()} / 12,000 chars</span>
          </label>
          {(tab === 'notes' || text.length > 0) && (
            <textarea
              id="deck-notes"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 12000))}
              rows={tab === 'notes' ? 7 : 5}
              placeholder="Paste your notes here…&#10;&#10;Tip: sentences like “Mitochondria are the powerhouse of the cell…” become great questions."
              className="scroll-thin field resize-y leading-relaxed"
            />
          )}
        </div>

        {/* AI provider */}
        <div className="mt-4 rounded-2xl bg-black/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="label">AI model (optional)</p>
            <div className="segmented" role="tablist" aria-label="AI provider">
              {(['nebius', 'gemini', 'openai'] as LlmProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={provider === p}
                  onClick={() => setProvider(p)}
                  className="capitalize"
                >
                  {p === 'nebius' ? 'Free' : p}
                </button>
              ))}
            </div>
          </div>
          {provider !== 'nebius' && (
            <div className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={provider === 'gemini' ? 'Gemini API key (AIza…)' : 'OpenAI API key (sk-…)'}
                  autoComplete="off"
                  spellCheck={false}
                  className="field py-2.5 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="icon-btn absolute right-1 top-1/2 h-11 w-11 -translate-y-1/2"
                >
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}
          <p className="mt-2.5 text-xs leading-relaxed text-muted">
            {provider === 'nebius' ? (
              <>
                Free option: CramJam uses a fast AI model with no key needed. The request goes through a CramJam
                cloud service, so the key stays private.
              </>
            ) : (
              <>
                Bring your own key (BYOK). It stays in this browser (localStorage) and goes straight to{' '}
                {provider === 'gemini' ? 'Google Gemini' : 'OpenAI'} from your device. Leave it empty and CramJam builds a
                basic deck offline instead.
              </>
            )}{' '}
            If AI is busy or slow, CramJam builds a basic deck offline so you still get a quiz.
          </p>
        </div>

        {generating && (
          <p className="mt-4 flex items-center justify-center gap-2 text-[13px] font-medium text-muted" role="status">
            <Loader2 size={14} className="animate-spin text-accent" /> {busyLabel} This can take up to about a minute and a half.
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={busy}
            className="btn-primary px-5 py-2.5 text-sm"
          >
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {generating ? status : usesAI ? 'Generate with AI' : 'Generate Deck'}
          </button>
        </div>
      </div>
    </div>
  );
}
