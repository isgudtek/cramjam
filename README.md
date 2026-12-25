# CramJam

A multiplayer AI study game for the browser. Turn notes, PDFs, web pages or YouTube videos into a quiz. Play **Bluff & Deduce** or **Boss Raid** with friends (online rooms over Ably) or with AI bots. End every match with a 60-second cheat sheet.

Live app: **https://isgudtek.github.io/cramjam/**

## Pitch deck, business plan & submission

- **Slide deck (live):** https://isgudtek.github.io/cramjam/pitch/ (arrow keys to move, P to print)
- **Slide deck (PDF):** https://isgudtek.github.io/cramjam/pitch/CramJam-Pitch-Deck.pdf
- **Business plan document (PDF):** https://isgudtek.github.io/cramjam/pitch/CramJam-Business-Plan.pdf · [HTML](https://isgudtek.github.io/cramjam/pitch/CramJam-Business-Plan.html)
- **Business plan & monetization (Markdown):** [pitch/PITCH.md](pitch/PITCH.md)
- **Hackathon submission description:** [SUBMISSION.md](SUBMISSION.md)
- **Explainer video:** https://youtu.be/3_VzXSxP58Y

The pitch covers the problem, product, business model (free with banner ads, 3-day trial, then weekly $4.99 or monthly $9.99 Pro, plus school seat licenses on web, iOS and Android), unit economics, market, and the TikTok / YouTube / Facebook / teacher marketing plan.

## Features

- **3 preset decks** with questions, explanations and bot bluffs.
- **Deck builder** (in the lobby): three separate buttons: **Create from PDF / DOC**, **Create from website**, **Create from YouTube video**. Notes can also be pasted.
- **AI generation**:
  - **Free**: uses Nebius AI (fast model) through a CramJam Cloudflare Worker. No sign-up and no key in the browser.
  - **BYOK**: paste your own Google Gemini or OpenAI key for a different model.
  - **Offline**: builds a basic deck from "Term is the definition…" sentences. It is also the automatic fallback when AI is busy or slow, so you always get a playable deck.
- **Two game modes**:
  - **Bluff & Deduce**: write a fake answer, fool the room for +500, find the truth for +1,000.
  - **Boss Raid**: speed trivia vs the Exam Boss. Faster answers and streaks deal more damage.
- **Multiplayer**: host gets a 4-letter room code and invite link. No accounts. Messages go through Ably channels, so friends can join from any network, mobile data or strict firewall.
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

No keys are needed for local use. The **Free** AI option calls the CramJam Cloudflare Worker (`worker/`), and rooms use the Ably token Worker. The real keys live as Cloudflare Worker secrets and are never in this repo. To point the app at a local Worker during development, add `.env.local` (git-ignored):

```
VITE_AI_PROXY_URL=http://localhost:8787/ai
```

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
   - Choose a model: **Free** (Nebius AI through the CramJam Worker, works with no key), **Gemini** or **OpenAI** (BYOK).
       - Click **Generate**. Free AI normally takes 5–15 seconds. The button shows the current step, and CramJam falls back to an offline deck if AI fails.
    - CramJam asks the AI to act as an instructional designer: first understand the core ideas, then write multiple-choice and fill-in-the-blank questions with plausible distractors, teaching explanations and a source quote.
    - CramJam checks every AI question against your text. Questions with an answer or source quote that is not in your text are dropped, so the deck stays on topic.
    - The AI writes questions about the main ideas, gives a short teaching explanation, and gives wrong answers of the same kind as the right answer (for example: roles for a role answer, cities for a city answer).
4. Choose the mode and deck, then **Start Match**.

## AI providers and keys

| Option | Needs a key? | Notes |
| --- | --- | --- |
| Free (Nebius) | No | The browser calls the CramJam Cloudflare Worker (`POST /ai`). The Worker adds the Nebius key and calls Nebius AI (`Qwen3-30B-A3B` first, then `DeepSeek-V4.1-Flash-fast` as backup). The prompt asks for 15 questions; the app accepts 10 or more and switches model when a deck has fewer than 10. Questions with giveaways, negative stems, length bias, missing options, or answers not in your text are dropped. |
| Google Gemini | Yes | `gemini-2.0-flash`. |
| OpenAI | Yes | `gpt-4o-mini`. |

- BYOK keys are stored only in this browser (`localStorage`) and sent directly from your device to the provider.
- The Nebius key and the Ably key are **Cloudflare Worker secrets** (`worker/`). They are never put in the repo or in the browser bundle. The Worker only answers CramJam's own origins.
- Multiplayer uses Ably channels (`cramjam-v1:room:<CODE>`). The browser gets a short-lived signed Ably token from the Worker, so the Ably key stays hidden.
- Web page text is read by the CramJam Worker (`GET /read?url=...`). The Worker loads the page and uses Mozilla Readability to keep only the main article, so menus, navigation, footers, sidebars, ads and forms are removed before quiz building. It drops leftover boilerplate lines, appendix sections and CSS junk. If that fails, the app falls back to the public reader `r.jina.ai` with the same cleaning. YouTube scripts (captions) are read with the free, keyless `api.freetranscriptapi.com` API (20 requests per hour per IP). Only use links you can access. YouTube videos must be public and have captions.

## Tech stack

- Vite + React + TypeScript + Tailwind CSS
- Ably Pub/Sub (`@ably/pubsub-device`) for rooms
- Cloudflare Worker (`worker/`) as a key-holding proxy for Nebius AI and Ably tokens
- pdf.js for in-browser PDF text extraction, mammoth for Word (`.docx`) files
- Web Audio API for sound, canvas-confetti for wins
- Liquid Glass tokens and refraction from [xenitV1/liquid-glass-skill](https://github.com/xenitV1/liquid-glass-skill)

## Project layout

```
src/
  App.tsx                  root screens and glass top bar
  components/              LandingHero, Lobby, BluffGame, BossRaidGame, SharedStages, SmartRecap, DeckCreatorModal
  data/presetDecks.ts      built-in decks
  hooks/useMultiplayer.ts  host-authoritative game state over Ably channels
  utils/realtime.ts        Ably client and room channel helpers
  utils/aiGenerator.ts     PDF/link extraction, prompts, AI and offline deck builders
worker/
  src/index.js             Cloudflare Worker: POST /ai (Nebius), GET /read (page reader) and GET /ably/token
  cloudflare.config.ts     Worker config for the cf CLI (name: cramjam-api)
  wrangler.toml            Wrangler config for local dev (name: cramjam-api)
  package.json             cf CLI for deploy
  utils/refraction.ts      Liquid Glass refraction script
  utils/sound.ts           Web Audio sound engine
  index.css                Liquid Glass tokens and component classes
```

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds the app and deploys `dist/` on every push to `main`.

1. Push to `main` on the `isgudtek/cramjam` repo.
2. In GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The site is published at `https://isgudtek.github.io/cramjam/`.

### Cloudflare Worker (keys)

Deployed at `https://cramjam-api.tazzcderq.workers.dev`. The Worker in `worker/` holds the secrets:

```bash
cd worker
npm install
npx cf auth login                    # once, if not logged in
npx cf deploy                        # deploy the Worker
printf '%s' "$NEBIUS_KEY" | npx cf workers secrets update NEBIUS_KEY --worker cramjam-api --type secret_text
printf '%s' "$ABLY_KEY" | npx cf workers secrets update ABLY_KEY --worker cramjam-api --type secret_text
curl -s https://cramjam-api.tazzcderq.workers.dev/health -H "Origin: https://isgudtek.github.io"
```

Use the Cloudflare `cf` CLI, not `wrangler login`: Wrangler OAuth login currently fails with a CSRF cookie error. Routes: `POST /ai` (Nebius proxy), `GET /read` (main article text of a public page), `GET /ably/token` (signed Ably token), `GET /health`. Optional GitHub Actions variables `AI_PROXY_URL` and `ABLY_AUTH_URL` override the default Worker URLs.

## Known limits

- Rooms need a working Ably connection. If the room service is unreachable, the app shows an error on the home page.
- PDF text extraction needs selectable text. Scanned image PDFs do not work. Old `.doc` files are not supported; save them as `.docx` or PDF.
- The free YouTube transcript service and the free Nebius AI option have rate limits. If they are busy, wait a minute, import the text another way, or add your own key.
- Free AI models may be rate-limited or return poor questions. Use BYOK for steadier results.
- Refraction bending runs live in Chromium browsers only. Safari and Firefox show plain blur glass, as the skill's fallback intends.
