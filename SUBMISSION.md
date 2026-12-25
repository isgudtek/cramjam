# CramJam — Submission description

**Live app:** https://isgudtek.github.io/cramjam/
**Code:** https://github.com/isgudtek/cramjam
**Pitch deck:** [pitch/index.html](pitch/index.html) · [PDF](pitch/CramJam-Pitch-Deck.pdf) · [business plan](pitch/PITCH.md)
**Explainer video:** https://youtu.be/3_VzXSxP58Y

---

## Inspiration

I have watched friends and classmates "study" for hours by re-reading the same notes and highlighting the same lines. It feels productive, but it does not stick. What actually sticks is being asked a question, getting it wrong, and having to explain the right answer to someone else.

Quiz games already prove that learning through play works. Kahoot and Quizizz made classrooms louder and more fun. But they depend on a teacher writing or finding the questions first, and they stop at the classroom door. Meanwhile, students already have the material — the PDF, the webpage, the YouTube lecture — and they already live in group chats. Nobody was turning that material into a game they can play with their friends in a free ten-minute break.

I wanted an experience that is universal (any subject, any language of study, any source), multiplayer (because friends make you show up), engaging and rewarding (because a fake answer and a leaderboard beat a flashcard). That idea became CramJam.

## What it does

CramJam turns any study material into a live multiplayer quiz in about 30 seconds. You can give it:

- pasted notes,
- a PDF or Word document,
- a public webpage link, or
- a YouTube video with captions.

The app extracts the text, keeps only the main content (the article, not the menus or footers), and asks an AI model to build a quiz deck. Every deck aims for 15 questions. Each question tests one different idea, has four options with plausible wrong answers, a short teaching explanation, and a source quote copied from the material. The app then checks the questions and drops weak ones: negative questions ("which is NOT…"), "all of the above", the answer hidden in the question, or a correct option that is obviously longer than the others.

There are two ways to play:

- **Bluff & Deduce** — every player writes a believable lie for a question. Everyone sees all the lies and the real answer, and votes. You earn +500 for every player who falls for your bluff, and +1,000 for finding the real answer.
- **Boss Raid** — speed trivia against the Exam Boss. Faster answers and streaks deal more damage, and the whole room works together to bring the boss down.

Both modes work in online rooms with a 4-letter code or invite link. Players are ranked on a live leaderboard and a winner is crowned at the end. If you do not have friends around, AI bots fill the room, so you can play alone.

No login is needed to create a deck, join a room, or play. Everything is open to everybody. After a match, Smart Recap shows the podium, your weak spots, and a 60-second cheat sheet you can copy and share.

Future monetization is planned as freemium: free with banner ads and daily limits, a 3-day free trial, then weekly or monthly Pro subscriptions, plus school seat licenses. The web app is live today, with iOS and Android apps planned. The pitch deck and business plan cover this in detail.

## How we built it

CramJam is a React + TypeScript + Vite app with Tailwind CSS, deployed to GitHub Pages. I built it on top of an Apple-style "Liquid Glass" interface: glass on the top bar and sheets, opaque white cards on a soft grey background, one blue accent, and a custom refraction effect in Canvas.

- **AI decks:** the prompt treats the model as an instructional designer. It first maps the material's ideas, then writes questions with distractors, explanations and source quotes in strict JSON. A Cloudflare Worker holds the AI key and proxies requests to a fast open model (Qwen3-30B-A3B), with DeepSeek as a backup when the first model gives fewer than 10 usable questions. BYOK for Gemini and OpenAI is also supported, and an offline fallback builds a basic deck from the text so the player always gets something.
- **Page reader:** a Worker endpoint (`/read`) fetches the webpage and uses Mozilla Readability to keep only the article text. It strips menus, footers, sidebars, cookie banners and ads, then removes boilerplate lines, appendix sections and CSS junk. If the reader fails, the app falls back to a public reader with the same cleaning.
- **Other sources:** PDFs are read in the browser with pdf.js (up to 30 pages), Word files with mammoth, and YouTube videos with a free captions API.
- **Multiplayer:** rooms use Ably channels. The host is the source of truth for game state and timers; the Worker signs short-lived Ably tokens so the Ably key never reaches the browser. A 4-letter room code doubles as the invite.
- **Video:** the explainer was built in Remotion with a voiceover, and it is live on YouTube.
- **Pitch:** the business model, pricing and marketing plan are in a self-contained HTML deck that also prints to PDF.

## Challenges we ran into

- **Small models cut corners.** Qwen is fast and cheap, but it sometimes wrote "Which method is NOT…" questions, gave the answer away in the concept label, or made the correct option the longest one. Fixing the prompt was not enough. I had to add a validation layer that checks every generated question and throws away the weak ones. Then I added a backup-model loop so a bad run does not leave the player with too few questions.
- **Page reading was messy.** Even with selector removal, some pages still leaked menus and footers into the study text, and the AI happily wrote questions about a sidebar or a cookie banner. A long Wikipedia import once timed out completely. Building my own reader with Readability and testing it on real pages fixed this. A Wikipedia page now imports in about a second with no menu noise. I also learned to cut long text at a sentence boundary, not mid-word.
- **Cost versus quality versus speed.** The first models were strong but expensive and slow. Moving to Qwen made a quiz deck cost about $0.001, but I had to raise timeouts, cap output tokens and tune the prompt to keep 10–15 good questions per deck. Even then a full Wikipedia page took around 35 seconds to generate, which shaped the UI copy ("this can take up to about a minute and a half").
- **Deploying the Worker.** Wrangler OAuth login failed with a CSRF cookie error. I switched to the Cloudflare `cf` CLI and deployed the Worker that way. I also had to package Readability and linkedom into the Worker bundle and clean Wikipedia's HTML quirks (its `data-mw` attributes were leaking templates into the text).
- **Making it feel like a game, not a quiz app.** Syncing phases, timers, submissions, votes and reveals over Ably without a server meant designing a host-authoritative state machine and making sure a reconnecting player still sees the same screen as everyone else.

## Accomplishments that we're proud of

- A working product is live, not a mock-up: the app is deployed at isgudtek.github.io/cramjam.
- Zero-friction rooms: friends join with a 4-letter code, no account needed, and bots fill empty seats.
- Four input sources with a genuinely clean page reader. In a live test, a Wikipedia page imported with no menu or footer lines and produced 14 grounded questions in one run.
- Real quiz quality controls: no negative stems, no giveaways, no length bias, no missing options, and every answer checked against the source.
- AI cost under $0.002 per deck, with a free model behind a Worker so users never need a key and spend nothing to play.
- A 60-second cheat sheet after every match that turns a game into actual revision.
- A polished explainer video and a complete pitch deck with business model and marketing plan.

## What we learned

- **Clean input beats clever prompts.** The biggest jump in quiz quality came from removing menus and footers from the source, not from rewriting instructions.
- **You need both prompt and validation.** Prompt rules steer the model, but only a hard check in code guarantees the question is actually usable.
- **Cheap AI changes what you can build.** At $0.001 a deck I can let a student regenerate a quiz as often as they want, and the free tier can afford to advertise rather than gate the core experience.
- **The hard part is distribution, not code.** People will not come because the AI is clever. They come because a friend sent a room code. That is why the product invites friends by design, and why the go-to-market plan is built on TikTok, YouTube, Facebook groups and teachers rather than paid installs.
- **Trial and pricing must fit the exam calendar.** A weekly plan makes sense in exam week. A monthly plan fits a full term. A 3-day trial removes the risk in both.
- **Build for the phone first.** Students study with the phone in their hand. Every screen had to be thumb-friendly, fast and readable in one glance.

## What's next for CramJam

- **Smarter engine through paid plans and frontier models.** Free users keep the fast model. Pro and school plans unlock stronger models for harder, deeper questions and longer passages.
- **Whole books.** The goal is to ingest an entire textbook or course reader and create multi-chapter quizzes with progress tracking across chapters.
- **Bigger rooms.** Class-sized rooms, team modes, and a teacher dashboard for running live revision sessions.
- **Prized contests.** Exam-season tournaments with real prizes, between classes, schools and campuses, where the best players and classes win.
- **iOS and Android apps** with the same room codes, store billing, and push reminders for study streaks.
- **Freemium launch:** banner ads on the free tier, then a 3-day free trial and weekly ($4.99) or monthly ($9.99) Pro plans, plus school seat licenses.
