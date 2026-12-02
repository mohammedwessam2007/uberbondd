# Briefs you can hand to any AI (second Claude account, Codex, DeepSeek)

These were written for subagents. They work in any model that can read this repo.

1. `alchemist.md` — reads the 890 ideas (10 JSON shards in `artifacts/research/founder-moonshot-literal-corpus/`) and finds ideas that can become automated money-makers in Dec 2026. Run it 5 times, 2 shards each:
   001-089+090-178, 179-267+268-356, 357-445+446-534, 535-623+624-712, 713-801+802-890.
   Save each result to `money-sweep/alchemist-<n>.md`. Needs web search for the optional sanity check.
2. `research_role.md` — web market-scout rules. Tasks still to run (limit cut them off):
   - "What solo founders actually earn with AI agents in Q4 2026" (revenue evidence, hype vs corroborated).
   - "Selling inside Egypt/Gulf in Arabic, paid locally": Paymob, Fawry, Kashier, InstaPay, Tap, Moyasar, HyperPay; Egyptian e-invoice/e-receipt and ZATCA demand; prices; competitors.
3. `role.md` — the code-archaeologist brief (already completed for all 41 day reports; results in `../LEDGER.md`).

Rule for every run: read-only, cite a URL for every market fact, mark UNVERIFIED, no invented numbers.
