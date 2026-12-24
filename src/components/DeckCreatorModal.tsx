import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, FileText, Link2, Loader2, Sparkles, Upload, X } from 'lucide-react';
import type { Deck } from '../types';
import {
  STORAGE_KEYS,
  extractLinkText,
  extractPdfText,
  generateDeckOffline,
  generateDeckWithAI,
  type LlmProvider,
} from '../utils/aiGenerator';
import { sound } from '../utils/sound';

interface DeckCreatorModalProps {
  open: boolean;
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

export function DeckCreatorModal({ open, onClose, onCreated }: DeckCreatorModalProps) {
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<LlmProvider>(() => {
    const stored = readStored(STORAGE_KEYS.provider);
    return stored === 'gemini' || stored === 'openai' ? stored : 'openrouter';
  });
  const [apiKey, setApiKey] = useState(() => readStored(STORAGE_KEYS.key));
  const [showKey, setShowKey] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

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
  const usesKey = provider !== 'openrouter' || Boolean(apiKey.trim());

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const name = file.name.replace(/\.[^.]+$/, '');
    setFileName(file.name);
    if (!title.trim()) setTitle(name.slice(0, 44));

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    try {
      if (isPdf) {
        setExtracting(true);
        setProgress(0);
        const extracted = await extractPdfText(file, (r) => setProgress(r));
        setText((prev) => `${prev ? `${prev}\n\n` : ''}${extracted}`.slice(0, 12000));
      } else {
        const raw = await file.text();
        setText((prev) => `${prev ? `${prev}\n\n` : ''}${raw}`.slice(0, 12000));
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
      const result = await extractLinkText(url);
      setText((prev) => `${prev ? `${prev}\n\n` : ''}${result.text}`.slice(0, 12000));
      if (!title.trim()) setTitle(result.source.replace(/\s*[-|]\s*YouTube.*$/i, '').slice(0, 44));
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
      setError('Paste at least a few sentences of notes (or upload a PDF) so there is enough to quiz you on.');
      return;
    }
    const deckTitle = title.trim() || fileName.replace(/\.[^.]+$/, '') || 'My Notes Deck';
    setGenerating(true);
    try {
      const key = apiKey.trim();
      // OpenRouter works without a user key: it uses CramJam's free models.
      const useAI = provider === 'openrouter' || Boolean(key);
      const deck = useAI
        ? await generateDeckWithAI(clean, key, provider, deckTitle)
        : generateDeckOffline(clean, deckTitle);
      sound.streak(3);
      onCreated(deck);
      setText('');
      setTitle('');
      setFileName('');
      setError(null);
      onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Generation failed. Try again.';
      // If the AI call failed, still offer the offline path when possible.
      setError(message);
    } finally {
      setGenerating(false);
    }
  };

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
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Study your own notes</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
              Upload a PDF or paste lecture notes. Everything stays in your browser.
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

        {/* Upload */}
        <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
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
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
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
            className="btn-secondary px-4 py-3 text-sm"
          >
            {extracting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {extracting ? `Reading PDF ${Math.round(progress * 100)}%` : 'Upload PDF / TXT'}
          </button>
        </div>

        {/* Webpage / YouTube link */}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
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
            placeholder="…or paste a webpage or YouTube link"
            aria-label="Webpage or YouTube link"
            className="field flex-1 py-2.5 text-sm"
          />
          <button
            type="button"
            disabled={busy || !linkUrl.trim()}
            onClick={() => void handleLink()}
            className="btn-secondary shrink-0 px-4 py-2.5 text-sm"
          >
            {linkBusy ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />}
            {linkBusy ? 'Reading link…' : 'Import link'}
          </button>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          Reads the page text, or the YouTube captions when the video has them.
        </p>

        {/* Notes */}
        <div className="mt-4">
          <label htmlFor="deck-notes" className="label mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <FileText size={13} /> Lecture notes
            </span>
            <span className="font-normal text-faint">{text.length.toLocaleString()} / 12,000 chars</span>
          </label>
          <textarea
            id="deck-notes"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 12000))}
            rows={7}
            placeholder="Paste your notes here…&#10;&#10;Tip: sentences like “Mitochondria are the powerhouse of the cell…” become great questions."
            className="scroll-thin field resize-y leading-relaxed"
          />
        </div>

        {/* AI provider */}
        <div className="mt-4 rounded-2xl bg-black/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="label">AI model (optional)</p>
            <div className="segmented" role="tablist" aria-label="AI provider">
              {(['openrouter', 'gemini', 'openai'] as LlmProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={provider === p}
                  onClick={() => setProvider(p)}
                  className="capitalize"
                >
                  {p === 'openrouter' ? 'Free' : p}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  provider === 'gemini'
                    ? 'Gemini API key (AIza…)'
                    : provider === 'openai'
                      ? 'OpenAI API key (sk-…)'
                      : 'Your OpenRouter key (optional)'
                }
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
          <p className="mt-2.5 text-xs leading-relaxed text-muted">
            {provider === 'openrouter' ? (
              <>
                Free option: CramJam uses OpenRouter free models. Leave the key empty to use them, or paste your own
                OpenRouter key for a better model.
              </>
            ) : (
              <>
                Bring your own key (BYOK). It stays in this browser (localStorage) and goes straight to{' '}
                {provider === 'gemini' ? 'Google Gemini' : 'OpenAI'} from your device. Leave it empty and CramJam builds a
                basic deck offline instead.
              </>
            )}
          </p>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button type="button" onClick={() => void handleGenerate()} disabled={busy} className="btn-primary px-5 py-2.5 text-sm">
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {generating ? (usesKey ? 'Asking the AI…' : 'Building deck…') : usesKey ? 'Generate with AI' : 'Generate Deck'}
          </button>
        </div>
      </div>
    </div>
  );
}
