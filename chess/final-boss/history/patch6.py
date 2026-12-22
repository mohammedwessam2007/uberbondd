import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

once('''    "BOSS_VIOLENCE": 20.0,           # cp per unit of violence() - the Bloodbath ranking weight''',
     '''    "BOSS_GAIN": 0.5,                # the Bloodbath score enters the Artist's currency (x Recklessness, x showman eval weight)
    "BOSS_VIOLENCE": 20.0,           # cp per unit of violence() - the Bloodbath ranking weight''')
once('''            art = artist_score(feats, weights)
            executioner = best_cp >= EXECUTIONER_CP''', '''            art = artist_score(feats, weights)
            if boss_short is not None:  # the final boss: Bloodbath's ranking, in the Artist's own currency
                boss_wp = boss_utility(board, mv, best_cp, boss_short)
                boss_of[mv] = round(boss_wp, 1)
                art += CONFIG["BOSS_GAIN"] * boss_wp / WP_PER_CP
            executioner = best_cp >= EXECUTIONER_CP''')
once('''            terms["style"] = saturate(WP_PER_CP * style_cp[mv], cap)
            if boss_short is not None:
                terms["boss"] = saturate(boss_utility(board, mv, best_cp, boss_short), cap)''',
     '''            terms["style"] = saturate(WP_PER_CP * style_cp[mv], cap)''')
once('''        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None''',
     '''        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None
        boss_of: dict = {}''')
# expose the boss value of the chosen move in the report (every return path that sets utility, plus the artist/engine ones)
once('''    @staticmethod
    def _utility(u: float, terms: dict) -> dict:''', '''    def _boss_report(self, report, mv, boss_of):
        if boss_of and mv in boss_of:
            report["boss"] = boss_of[mv]

    @staticmethod
    def _utility(u: float, terms: dict) -> dict:''')
for old in ('''                self.game_motifs.update(prop["motifs"].keys())
                return mv, report''', '''                self.game_motifs.update(feats.keys())
                return mv, report
            vlim = verify_limit''', '''                self.game_motifs.update(feats.keys())
                return mv, report
            self.refuted.add(''', ):
    pass
once('''        for u, cp, mv, feats, pv in order[:5]:
            prop = proposals.get(mv)''', '''        for u, cp, mv, feats, pv in order[:5]:
            self._boss_report(report, mv, boss_of)
            prop = proposals.get(mv)''')
# tests: boss now lives inside the Artist term and is reported as report["boss"]
once('''        assert mv == loud and "boss" in rep["utility"]["terms"], rep''', '''        assert mv == loud and "boss" in rep, rep''')
once('''        assert "boss" not in eng.choose(board, lim, lim)[1].get("utility", {}).get("terms", {})  # off: no boss term''',
     '''        assert "boss" not in eng.choose(board, lim, lim)[1]                                   # off: no boss term''')
path.write_text(src); print("patch6 ok")
