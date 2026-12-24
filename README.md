# CramJam

A multiplayer AI study game for the browser. Turn notes, PDFs, web pages or YouTube videos into a quiz. Play **Bluff & Deduce** or **Boss Raid** with friends (peer-to-peer rooms) or with AI bots. End every match with a 60-second cheat sheet.

Live app: **https://isgudtek.github.io/cramjam/**

## Features

- **3 preset decks** with questions, explanations and bot bluffs.
- **Deck builder** (in the lobby): three separate buttons: **Create from PDF / DOC**, **Create from website**, **Create from YouTube video**. Notes can also be pasted.
- **AI generation**:
  - **Free**: uses OpenRouter free models with the built-in key. No sign-up needed.
  - **BYOK**: paste your own OpenRouter, Google Gemini or OpenAI key for a better model.
  - **Offline**: with no key, builds a basic deck from "Term is the definition…" sentences. It is also the automatic fallback when AI is busy or slow, so you always get a playable deck.
- **Two game modes**:
  - **Bluff & Deduce**: write a fake answer, fool the room for +500, find the truth for +1,000.
  - **Boss Raid**: speed trivia vs the Exam Boss. Faster answers and streaks deal more damage.
- **Multiplayer**: host gets a 4-letter room code and invite link. No accounts. WebRTC via PeerJS.
- **Join window**: friends can join any time while the host is in the lobby (no time limit). When the host presses **Start Match**, the room locks and new players cannot join. To play with more friends, the host opens a new room after the match.
- **Solo demo**: play instantly against AI bots.
- **Smart Recap**: final leaderboard, weak spots, and a copyable cheat sheet.
- **Sound**: all effects synthesized with the Web Audio API. Mute toggle in the top bar.
- **Liquid Glass** UI: glass on the top bar and the notes sheet, opaque content cards, light and dark system colours.

## Run locally

```bash
npm install
npm run dev
```

Open the printed URL (default `http://localhost:5173/`).

The free OpenRouter key is not committed. For local use, create `.env.local` (git-ignored):

```
VITE_OPENROUTER_KEY=sk-or-v1-...
```

Without it, the **Free** option asks for a key, and offline generation still works.

## Build

```bash
npm run build     # typecheck + production bundle in dist/
npm run preview   # serve the built app locally
```

The Vite config sets `base: './'`, so `dist/` works on GitHub Pages, Vercel, Netlify or any sub-folder.

## How to play

1. **With friends**: click **Create Study Arena**, share the 4-letter code or link. Friends click **Join With Code** and enter the code.
2. **Alone**: click **Instant Demo Match** (Pause-free, preset deck) or create a room and add bots in the lobby.
3. **With your own notes**: in the lobby, pick one of the three buttons:
   - **Create from PDF / DOC**: upload a `.pdf`, `.docx`, `.txt` or `.md` file (up to 12,000 characters).
   - **Create from website**: paste a public webpage link and click **Read webpage**.
   - **Create from YouTube video**: paste a video link and click **Get video script**. The app reads the captions (spoken script), not the page text.
   - You can edit the imported text in the text box before you generate.
   - Choose a model: **Free** (OpenRouter free models, works with no key), **Gemini** or **OpenAI** (BYOK).
       - Click **Generate**. Free AI can take up to about a minute and a half. The button shows the current step, and CramJam falls back to an offline deck if AI fails.
    - CramJam checks every AI question against your text. Questions with an answer that is not in your text are dropped, so the deck stays on topic.
    - The AI writes questions about the main ideas, gives a short teaching explanation, and gives wrong answers of the same kind as the right answer (for example: roles for a role answer, cities for a city answer).
4. Choose the mode and deck, then **Start Match**.

## AI providers and keys

| Option | Needs a key? | Notes |
| --- | --- | --- |
| Free (OpenRouter) | No | Uses CramJam's built-in OpenRouter key and free models. Tries several models until one answers. Free models can be busy; try again or add your own key. Answers that are not in your text are dropped. |
| OpenRouter (own key) | Yes | Same provider, your own limits. |
| Google Gemini | Yes | `gemini-2.0-flash`. |
| OpenAI | Yes | `gpt-4o-mini`. |

- Keys are stored only in this browser (`localStorage`) and sent directly from your device to the provider.
- The built-in OpenRouter key comes from the `VITE_OPENROUTER_KEY` build variable (GitHub Actions secret `OPENROUTER_KEY`; `.env.local` locally). It ends up in the client bundle for this demo. For a public production app, put it behind a small proxy/server instead and rotate it.
- Free OpenRouter models are reasoning models, so they need a large token limit and can take 10–45 seconds. Each model has a time limit, and the whole free attempt has a 50-second budget.
- Web page text is read with the public reader `r.jina.ai`. YouTube scripts (captions) are read with the free, keyless `api.freetranscriptapi.com` API (20 requests per hour per IP). Only use links you can access. YouTube videos must be public and have captions.

## Tech stack

- Vite + React + TypeScript + Tailwind CSS
- PeerJS (WebRTC data channels) for rooms
- pdf.js for in-browser PDF text extraction, mammoth for Word (`.docx`) files
- Web Audio API for sound, canvas-confetti for wins
- Liquid Glass tokens and refraction from [xenitV1/liquid-glass-skill](https://github.com/xenitV1/liquid-glass-skill)

## Project layout

```
src/
  App.tsx                  root screens and glass top bar
  components/              LandingHero, Lobby, BluffGame, BossRaidGame, SharedStages, SmartRecap, DeckCreatorModal
  data/presetDecks.ts      built-in decks
  hooks/useMultiplayer.ts  host-authoritative game state over PeerJS
  utils/aiGenerator.ts     PDF/link extraction, prompts, AI and offline deck builders
  utils/refraction.ts      Liquid Glass refraction script
  utils/sound.ts           Web Audio sound engine
  index.css                Liquid Glass tokens and component classes
```

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds the app and deploys `dist/` on every push to `main`.

1. Push to `main` on the `isgudtek/cramjam` repo.
2. In GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The site is published at `https://isgudtek.github.io/cramjam/`.

## Known limits

- Rooms use the public PeerJS signaling server. A strict firewall or NAT can block a direct connection.
- PDF text extraction needs selectable text. Scanned image PDFs do not work. Old `.doc` files are not supported; save them as `.docx` or PDF.
- The free YouTube transcript service and free OpenRouter models have rate limits. If they are busy, wait a minute, import the text another way, or add your own key.
- Free AI models may be rate-limited or return poor questions. Use BYOK for steadier results.
- Refraction bending runs live in Chromium browsers only. Safari and Firefox show plain blur glass, as the skill's fallback intends.
