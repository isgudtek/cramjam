# CramJam — Pitch & business plan

**Turn study time into game night.**

CramJam turns any notes, PDF, webpage or YouTube video into a live multiplayer quiz. Bluff your friends, raid the Exam Boss, and walk away with a 60-second cheat sheet.

| | |
| --- | --- |
| Live app | https://isgudtek.github.io/cramjam/ |
| Repo | https://github.com/isgudtek/cramjam |
| Explainer video | https://youtu.be/3_VzXSxP58Y |
| Slide deck | [pitch/index.html](index.html) · [PDF](CramJam-Pitch-Deck.pdf) |
| Business plan document | [PDF](CramJam-Business-Plan.pdf) · [HTML](CramJam-Business-Plan.html) |

---

## 1. The problem

Studying alone is broken.

- **Re-reading feels like progress.** Highlighting and re-reading notes is easy, but it does not build strong recall. Students walk into exams knowing the pages, not the answers.
- **Nothing pulls you to start.** Revision is a chore, and the phone always wins. There is no quick, fun way to test yourself or your friends in a free ten minutes.
- **Group study is hard to run.** Friends share PDFs in chat, not quizzes. Teachers have no easy way to turn their own material into a game a class wants to play.

**The insight:** memory grows when you retrieve answers and talk about them. CramJam makes retrieval social, fast and a little competitive.

## 2. The solution

A multiplayer AI study game for the browser. No install, no account, no setup.

1. **Bring anything** — notes, PDF or Word files, a public webpage link, or a YouTube video with captions. The reader keeps only the main article, so menus and footers never reach the quiz.
2. **AI builds the deck** — up to 15 questions from one idea each, plausible wrong options, teaching explanations and a source quote. Grounded in your material, checked for giveaways, at about $0.001 per deck.
3. **Play together** — **Bluff & Deduce** (write a fake answer, fool the room for +500, spot the truth for +1,000) and **Boss Raid** (speed trivia vs the Exam Boss). Share a 4-letter room code. AI bots fill empty seats.
4. **Own the review** — Smart Recap shows weak spots and builds a 60-second cheat sheet with every answer, explanation and source quote.

## 3. Why now

- **Cheap intelligence:** a 15-question quiz with explanations now costs about $0.001 on a small open model. Three years ago the same request cost more than a dollar.
- **Social study culture:** study-with-me videos, revision TikToks and class group chats are where students already spend their time. We join an existing habit.
- **Serverless rooms:** Cloudflare Workers run the AI proxy and page reader; Ably runs the live rooms. Fixed unit cost, global reach, no operations team.

## 4. Who we serve

| Segment | Role | What they get |
| --- | --- | --- |
| **Students · 16–24** (core market) | Usage and volume | Study for exams, share decks and room codes with friends. No account needed to join. Free with ads, or Pro to remove ads and limits. |
| **Teachers & tutors** | Distribution | Turn their own slides, PDFs and videos into class revision games in 30 seconds. Free Pro for teachers; class packs. One teacher brings 30–300 students. |
| **Schools & districts** | Recurring revenue | An engaging revision tool with control. Annual seat licenses, teacher dashboard, class leaderboards, no ads, 30-day free pilot. |

Students bring usage. Teachers bring distribution. Schools bring recurring revenue.

## 5. Business model and monetization

Freemium on every screen. **Web today. iOS and Android next.** Same account, same decks, same rooms on every device.

| Tier | Price | What is included |
| --- | --- | --- |
| **Free** | $0 | 3 AI decks per day, banner ads (web + mobile), all game modes and rooms, unlimited preset decks. |
| **Free trial** | Free for 3 days | Full Pro features, no ads, no limits. Reminder 24 h before the first charge. Cancel anytime. |
| **Pro** | **$4.99 / week** or **$9.99 / month** | Unlimited AI decks from any source, 15-question decks, full cheat sheet, no ads. |
| **School** | **$4 per student / year** (min. 100 seats) | Teacher dashboard, class leaderboards, class packs, no ads, 30-day free pilot. |

**Platforms and payments:** Web (live now) with Stripe. iOS and Android apps with App Store and Google Play billing. Banner ads on the free tier (web + mobile) with AdSense / AdMob.

**Why weekly:** students buy in the week before an exam, when the need is urgent and $4.99 feels small. Monthly keeps the ones who study all term. The 3-day trial removes the risk on both plans. Launch around the calendar: back to school (Sep), midterms (Oct–Nov), finals (Dec, May–Jun).

### Unit economics

| Metric | Value | Notes |
| --- | --- | --- |
| AI cost per deck | **~$0.001** | 15 questions on a small Qwen model. A heavy Pro user building 30 decks a month costs about $0.03. |
| Gross margin on Pro | **~84%** | Blended Pro price $6.74/month (65% weekly, 35% monthly). After a 15% store fee and ~$0.08 AI/hosting, about $5.65 stays. |
| Ad revenue, free tier | **~$0.03** per free user / month | Banner ads at $1–3 eCPM cover free users' costs and add upside. |
| LTV : CAC target | **≥ 2.5×** | LTV target ≥ $25 (about 4–5 paid months); CAC target ≤ $10 from creator-led content. Payback in the first two months. |

Assumptions: USD prices; App Store / Google Play small-business rate 15%; banner eCPM $1–3. School seats are billed annually with almost no AI cost per student and no store fee: one 500-student school is $2,000 a year.

## 6. Market

All figures are estimates and targets for planning, not forecasts.

| Layer | Size | Notes |
| --- | --- | --- |
| **TAM** | ~1.4 billion students and ~90 million teachers worldwide | Secondary, tertiary and language learners. Every subject has exams. UNESCO estimates about 260 million tertiary students alone. |
| **SAM** | ~25 million mobile-first students in launch markets | US, UK, EU, India and South-East Asia. English-first study content, card and mobile payments, strong creator culture. At $36 a year average spend: ~$0.9 billion a year. |
| **SOM (Year 1)** | 100,000 monthly active students | 0.4% of SAM. At 4% paid and $6.74 blended price: a ~$420k revenue run-rate with ads and schools. |

Bottom-up: 25M target students × $36/year average Pro spend ≈ $0.9B SAM. We only need 0.4% of it to build a real business.

**Year-1 base case build:** 4,000 Pro payers × $6.74 × 12 ≈ $323k; 96,000 free MAU × $0.03 × 12 ≈ $35k ads; 40 schools × $1,500 ≈ $60k. Total ≈ **$418k run-rate**.

## 7. Marketing strategy

**Ideal customers:** students aged 16–24 first, then their teachers, then their schools.

- **TikTok — primary engine.** 4 short videos a week plus 10 student creators. Formats: "turning my biology notes into a game in 30 seconds", exam-week challenges, POV bluff reactions. Room codes in the caption turn views into rooms. Goal: under $2 per signup. Seed 20 micro creators at $100–300 each. Post in the language of the exam (English first).
- **YouTube — explain it, own the search.** Our 60-second explainer is already live: https://youtu.be/3_VzXSxP58Y. Cut it into Shorts, work with "study with me" and exam-prep creators, and rank for "how to study [topic]" with a ready-made deck. 1 long video + 8 Shorts a month; the same clips feed TikTok and Reels.
- **Facebook & Instagram — groups and Reels.** Cross-post Reels. Share room codes in student, exam and campus groups. Reach teachers and parents in their own communities, where school recommendations spread. Exam-season live rooms, local events.
- **Teachers & schools — the revenue channel.** Give teachers Pro free. They build decks from their own slides and run a class round. One teacher brings 30–300 students; the best classes become 30-day school pilots and then district seat licenses. Teacher ambassadors and EdTech events.

### The growth loop

1. Creator video shows a real quiz in 20 seconds.
2. A student opens a room and gets a 4-letter code.
3. They share the code in class chat; 3–5 friends join free.
4. They play, win and share brag cards → new rivals, new decks.
5. Free users hit daily limits → the 3-day trial converts them.

Every room needs at least two players. The product does the inviting for us.

### 90-day launch plan

| Phase | Focus | Target |
| --- | --- | --- |
| **Days 0–30 · Launch** | 30 TikTok/Shorts posts, 5 creators seeded, explainer video live | 5k signups |
| **Days 31–60 · Exam push** | Pro trial + ads go live, 20 creators, exam-week challenge, 10 teacher pilots | 10k signups |
| **Days 61–90 · Scale** | 3 school pilots, campus ambassadors, app store launch, referral: a week of Pro for both sides | 30k signups |

**90-day budget: $15k** — creators $6k, paid boosts $4k, video $2k, campus & teachers $3k.

## 8. Competition

| Player | Solo or social | Content source |
| --- | --- | --- |
| Kahoot · Quizizz | Multiplayer game | Teacher-made |
| Quizlet | Solo study | User-made sets |
| Anki | Solo study | Manual cards |
| Knowt · StudyFetch | Solo study | AI from material |
| **CramJam** | **Multiplayer game** | **AI from any material** |

**Why players pick CramJam:**

- **Game first:** two multiplayer modes, not a flashcard pile.
- **Any source:** notes, PDF, webpage or YouTube → up to 15 questions in about 30 seconds.
- **Zero friction:** friends join with a 4-letter code and no account.
- **Fair price:** free with ads, or $4.99 in exam week and cancel after.
- **Teacher-ready:** their own material becomes a class game, with a free teacher account.

**The wedge:** own the study group. The group invites the class. The class brings the school.

## 9. Traction and roadmap

**Live today at https://isgudtek.github.io/cramjam:**

- 4 input sources: PDF / DOCX, notes, webpages with a clean reader, YouTube captions.
- Free AI decks in about 30 seconds. Live test: 14 grounded questions from a Wikipedia page, no menu noise.
- Two game modes + no-login rooms: Bluff & Deduce, Boss Raid, AI bots, room codes over Ably.
- Smart Recap cheat sheet: weak spots, answers, explanations and source quotes.
- Explainer video live on YouTube: https://youtu.be/3_VzXSxP58Y.
- Cost under $0.002 per deck on a small Qwen model behind a Cloudflare Worker.

**Next 12 months:**

| When | Milestone |
| --- | --- |
| Q1 | Monetization launch: 3-day trial, weekly and monthly Pro, banner ads on web |
| Q1–Q2 | iOS and Android apps with store billing, push reminders, the same rooms and decks |
| Q2 | Teacher dashboard + class packs, free teacher Pro, class codes, leaderboards |
| Q3 | First school districts: 3 to 10 paid pilots, annual seat licenses |
| Q4 | Global exam push: more languages, localized decks, exam-season campaigns |

## 10. The ask

**Let's make studying the most fun room on campus.**

- **Pilot with us:** three classes or study groups this term. We set up the decks, run a live round and share the results.
- **Launch with us:** twenty student creators for the 90-day launch squad. We give the format, the room codes and a share of the growth.
- **Back us:** $250k pre-seed for 12 months: iOS and Android apps, the paywall and ads, and the first creator-led launch.

Live demo: https://isgudtek.github.io/cramjam/ · Code: https://github.com/isgudtek/cramjam · Video: https://youtu.be/3_VzXSxP58Y
