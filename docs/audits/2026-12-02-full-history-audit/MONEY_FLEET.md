# Money Fleet: turning what already exists into automated income

Date: 2026-12-02. Status: PLAN. Nothing has been sent, charged or deployed.

**Sources:**
- The "Idea quality" sections of all 41 day reports.
- A live read-only check of the Winnr account.
- The offer canon in `docs/UBERBOND_MASTER_MEMORY.md` (Oct 2026 quartet).

All prices below are hypotheses from that canon. None has been tested with a buyer.

## Live fact (checked today through Winnr)

| Item | Value |
|---|---|
| Plan | startup, subscription **active** (prewarmed subscription also active) |
| Domains | 10 used of 20 |
| Mailboxes | **50 used of 50** |
| Mailboxes warming | **1** (health 100, inbox rate 100) |
| Sent today / replies today | 0 / 0 |

**What this means:** you pay for 50 mailboxes and use 1. Your biggest money asset is sitting idle.

## The rule that makes "automated money" real

Swarms can find prospects, build proof, write emails, deliver reports and chase payments around the clock. They cannot create a buyer who says yes. So the fleet runs several offers on **one shared pipe**:

**Machine finds proof → machine emails → buyer replies → machine sends a payment link → machine delivers → machine upsells to a monthly plan.**

Humans step in at exactly two points:
- You approve the send policy once, with caps.
- You answer replies that need a real decision.

## The streams

| # | Stream | Existing assets (from the reports) | Buyer | Price hypothesis | Automation |
|---|---|---|---|---|---|
| S1 | **Lead-path leak proof reports**: proof that a business's call or booking path is broken | Inquiry Path Coherence Engine (19 Oct), verified-defect scanner + Agency Revenue Leak pipeline (`ccr-0338b026`), send-safety, suppression | US agencies serving HVAC, plumbing and roofing businesses | $1,500 for 3 sites → $2,500/month monitoring | Full, except reply decisions |
| S2 | **AI Agent Release Gate**: test an agency's AI agent before it ships | Sealed holdout tournaments, mutation war, hostile-test discipline, Crown verifier rules | AI agencies, MSPs, SaaS teams | $3,000–4,000 → $3,500/month | Testing is automated; scope needs one reply |
| S3 | **GCC Arabic–English booking parity**: find where the Arabic version of a booking path loses clients | Same scanner, bilingual. **Your Arabic is the edge here.** | Saudi/UAE clinics and the agencies serving them | $1,750 per location → $3,500/month | Full |
| S4 | **Self-serve scanners on the Apify Store** | Lead-path / site-defect checker packaged as an Apify actor | Anyone on Apify (they pay per use) | Usage-based | Fully passive, no outreach |
| S5 | **Course Compiler**: any course PDF becomes an offline tutor that cites its source | NEU205 One app, llama.cpp/Qwen, WARP evidence packets | Students (start with Arab universities) | Monthly subscription | Self-serve after build |
| S6 | **Content engine** | CHIMERA brilliancy games + Postiz scheduler → short clips → audience | Chess audience | Ads, sponsors, paid bot access | Full; slow to start |

S1–S3 share **one** pipe and one set of mailboxes, so adding an offer costs almost nothing. S4–S6 need no outreach at all.

## Swarm roles with the tools you have

| Tool | Role | Why |
|---|---|---|
| **DeepSeek API** (your credits) | Workers that run 24/7: scanning, evidence, personalisation, report drafting | Cheap per token, and API use is meant to run unattended |
| **Claude (2 subscriptions)** | Builder and judge: build the pipe, review quality, handle hard replies | Strongest judgment |
| **Codex (ChatGPT Plus)** | Parallel coding lanes: Apify actor, course compiler, clip generator | A second engineering lane |
| **Haiku subagents** | Bulk extraction and checks only | Saves usage limits |

**Hard boundary:** consumer plans (Claude Pro, ChatGPT Plus) should not run as unattended production bots. That risks their usage limits and their terms. The 24/7 loop runs on API credits.

## The 3 owner-only blockers

1. **A payment rail that works for you in Egypt.** The 4 Oct receipts said `NO_LIVE_RAIL_READY`. Choose PayPal, Contra or Lemon Squeezy; I then verify it with one real test payment.
2. **Warm the 49 idle mailboxes.** Winnr charges $0.60 per mailbox per month, about $30/month in total. Warming takes 2–3 weeks before any cold send. **This is new spend and needs your yes.**
3. **A standing send policy.** One approval that covers sending, with caps:
   - 10–15 emails per mailbox per day at first, never more than 50.
   - Suppression and unsubscribe always on.
   - Only public business contacts.

## Launch order

- **Week 1:**
  - Fix the 4 Oct bug (database migration before any send).
  - Run the S1 pipe end to end as a dry run.
  - Start warming all mailboxes.
  - Build and publish the S4 Apify actor.
- **Weeks 2–3:**
  - Build the S2 and S3 proof generators on the same pipe.
  - Start S5 and S6 in a parallel lane.
- **Week 3+:**
  - Canary sends from warmed mailboxes.
  - Every reply goes into the Money Queue.
  - The first cleared payment sets the stream ranking.
  - Scale the winners and kill the losers.
