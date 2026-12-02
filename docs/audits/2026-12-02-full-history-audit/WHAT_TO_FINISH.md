# What to finish, what to freeze — built from the 41 day reports

Date: 2026-12-02. Source: the "Idea quality" section of every report in `day-reports/`, plus the NEU205 and CHIMERA branches, which the audit did not cover (it audited `main` only, up to 15 Nov).
Status: ANALYSIS. Nothing here has been built or tested yet.

## The test I used

An idea makes this list only if all four are true:
1. **It touches Mohamed's real life every week.** That means study, health, money, play or freedom, not the repo's view of itself.
2. **Working code already exists**, so it can be finished in days or weeks, not rebuilt.
3. **Reality grades it**, not the system: exam scores, real games against real people, a real buyer, his own measured predictions.
4. **It is creative.** Nobody else has this exact thing.

The audit's main finding is the reason for this test. Code averaged 6.3, ideas 4.2 and product 2.9, because most "next-level" systems had no user. The ideas below are the ones that do have one.

---

## FINISH — five projects

### 1. NEU205 One: an offline AI tutor that runs on your phone
- **What exists:** an Android app (`neu205-one/`), a local Qwen model through llama.cpp, source-scored retrieval, WARP evidence packets, 30 regression checks and a 30-turn soak test. It lives on the `codex/neu205-*` branches, not on main.
- **Why it changes your life:** it answers from your own course material, offline, with the page it came from. That saves study hours every week.
- **The creative move:** turn it from one course into a **course compiler**: any course PDF in, an offline tutor with citations out. You become the first user, and every course you take improves it.
- **To finish:**
  1. Score it on 50 real past exam questions (accuracy plus whether the citation is correct).
  2. Fix what fails.
  3. Merge the branches.
  4. Install it on your phone and use it for the next exam.
- **Graded by:** your exam results, and how often its citations turn out wrong.

### 2. CHIMERA: a chess engine with a personality
- **What exists:** `chimera.py` on Stockfish, with the Trojan preset. Over 60 games against Maia-2 2200 it scored **52-7-1 (92%)**, and the last block went 20-0-0. It is on the `claude/chimera-refactor-architecture-sxjxqa` branch.
- **Not done yet:** opponent accuracy is still around 73–77%. Your target is the 60s.
- **The creative move:** release it as a public **Lichess BOT account** (Lichess allows bots officially, and it is free). Real humans play it. Its "signature force" becomes something people talk about, and every game is free test data.
- **To finish:**
  1. Push opponent accuracy into the 60s against Maia-2.
  2. Connect it to Lichess with `lichess-bot`.
  3. Let it run for a week.
  4. Read the real games.
- **Graded by:** human opponents' accuracy, win rate, and whether people come back to play it.

### 3. Decision Calibration Ledger: the North Star, finally made real
- **What exists:** the canon describes it fully (Sovereign Option & Outcome Forecast Engine, Calibration Ledger, N-of-1 Personal Science). The encrypted Personal Civilization vault (8 Sep) and the forecast organs exist as code. The audit found **no real personal data ever went in.**
- **Why it changes your life:** before any real decision (study plan, trip, sleep, gym, a big purchase), write down your prediction: probability, range and expected regret. When it resolves, score it. After 3 months you will know where your judgment is strong and where it is weak. Almost nobody has that about themselves.
- **The creative move:** the system's job is to measure **your** accuracy, not to predict for you. That is "Mohamed provides will, reality provides feedback" running for real.
- **To finish:**
  1. Build one small page: decision → prediction → due date → outcome → Brier score.
  2. Use it only with the existing encrypted vault.
  3. Log 30 decisions.
- **Graded by:** your own calibration curve.

### 4. PHOENIX, reduced to one file
- **What exists:** the PHOENIX vault and capsule (5 Oct) and the Ω/V5–V10 startup stacks. The audit says these are rewritten faster than they can be relied on, and they cost tokens on every reply.
- **Why it changes your life:** you lose hours re-explaining yourself every time a chat fills up. That pain is real and happens daily.
- **The creative move:** one versioned "who I am, what I'm doing now, what is decided" capsule of at most 2 pages, which any ChatGPT or Claude chat loads in 10 seconds. The large canon stays as a library to look things up in, not something every chat loads at startup.
- **To finish:**
  1. Write the capsule from the current handoff plus this file.
  2. Cut the default startup imports down to it.
  3. Measure `/context` before and after.
- **Graded by:** minutes you spend re-explaining yourself per new chat.

### 5. One money engine: Inquiry Path Coherence Engine plus the Winnr sending path
- This is **not freelancing.** It is the only income machine the auditors found already built end to end, and income is what pays for freedom (time, travel, compute).
- **What exists:**
  - Inquiry Path Coherence Engine (19 Oct). It proves, with evidence, when a business's tap-to-call number or booking path is broken. The auditors called it "the best product thinking in the window."
  - The Agency Revenue Leak pipeline (`ccr-0338b026` branch, 15 Nov).
  - Winnr sending with suppression and opt-out (1–22 Oct).
- **The creative move:** sell the proof as an automatic report, not as your time. The machine finds a real broken path. One email offers the evidence. The client pays a link. The report is delivered automatically.
- **To finish:**
  1. Fix the 4 Oct lesson: the database migration must run before any send.
  2. Your explicit approval for every outbound batch.
  3. Reach the first 20 agencies.
  4. Get one paid report.
- **Graded by:** a cleared payment. Nothing else counts.

---

## FREEZE — keep in the archive, build nothing more on them until 1–5 are running
- Crown, Infinite Opus, the 33,333x and $1M reference arithmetic (the audit found it circular)
- ASI tribunals and C21, the "ASI 100%" label, the GENESIS 275 "implemented" table
- UberOS, Wormhole/Temporal Foundry, the million- and billion-capability atlases, neural exocortex harvesters
- The Ω46–Ω52 doctrine stacks and the V5→V10 constitutions (keep one, as a library)
- The 100K outreach launch, the mailbox fleet scale-up, UberInbox/UberEgress fleets
- The self-maintainer that merges its own PRs, and the Sandwich self-folding protocol
- UberWatt, and UberAgent/UberWorm control of your laptop

## DROP or fix the risk first
- **UberSocket ChatGPT tab automation:** the terms-of-service position was never checked.
- **Machiavelli crypto funding-carry lab:** committed as `wip` on main, with no live trading authority. Research only.
- **Render build bypass (`process.exit(0)`):** a deploy shortcut with no test. Remove it.
- **The Oct 8 paid Jev canary:** confirm whether you approved it.

## Not covered by this list
The **890 ChatGPT moonshot ideas** themselves. The audit judged code, not the 890. The Wealth Mechanism Atlas (19 Oct) machine-labelled 349 of them "NOW_SOFTWARE_ONLY", and that labelling was never checked. A second pass through the 890 with this same test is the right next step if you want it.
