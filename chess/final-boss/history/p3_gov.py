    def governor(self, board, cands, best_cp, weights, verify_limit, report, motif_live):
        """Accuracy governor (compatibility entry point): run governor_proposal() and, if it found a spend, commit it
        to the report and diary. Returns (move, report) or None."""
        prop = self.governor_proposal(board, cands, best_cp, weights, verify_limit, report, motif_live)
        if prop is None:
            return None
        mv, feats, v, pv, skeptic, diary = prop
        report.update(source="governor", motifs=feats, eval=v, pv=pv, skeptic=skeptic)
        self.diary.append(f"ply {board.ply()}: {diary}")
        self.game_motifs.update(feats.keys())
        return mv, report

    def governor_proposal(self, board, cands, best_cp, weights, verify_limit, report, motif_live):
        """Accuracy governor: while CHIMERA's running accuracy sits above its game target and the position is safe,
        its Win% spend budget admits one deliberately measured slip - among moves of that size, the one with the most
        style and pressure. The pool is the ply's primary ROOT_MULTIPV search (no extra wide search); brain-fry reads
        the shared shallow tail pass. Stage 1 rules 6 and 27 and the stage-2 sacrifice caps still bind; rule 10 and
        the continuation rule yield to the founder's accuracy target. Returns
        (move, feats, verified cp, pv, skeptic text, diary text) or None."""
        if not self.rule_on("gov") or self.proc is None:
            return None
        run = running_accuracy(self.accuracy)
        target = getattr(self, "acc_target", 75.0)
        if run is None or run <= target + CONFIG["ACC_MARGIN"]:
            return None
        if is_endgame(board) and best_cp >= CONFIG["FINISH_CP"]:
            report["gov"] = "converting"
            return None  # converting a won endgame: no deliberate slips
        floor_wp = spend_floor(win_percent(best_cp), is_endgame(board))
        if floor_wp is None:
            report["gov"] = "no-spend zone"
            return None
        want = spend_draw(self.rng, win_percent(best_cp), run - target)
        headroom = win_percent(best_cp) - floor_wp - 0.5
        if headroom < 3.0:
            report["gov"] = "no headroom"
            return None
        want = min(want, headroom)  # spend what the position can afford instead of nothing
        ratio = getattr(self, "spend_ratio", CONFIG["SPEND_RATIO_INIT"])
        want_verified, want = want, want / ratio  # aim the shallow pick so the verified loss lands on target
        sel_floor = floor_wp - CONFIG["SPEND_SELECT_SLACK"]
        gov_cap = CONFIG["GOV_CEILING_MULT"]
        full = list(getattr(self, "_root_pvs", None) or [])  # every candidate measured on the same yardstick
        if len(full) > 1:
            best_cp = full[0][1]  # the root search's best is the spend's reference
            cands = [c for c in full if not {"6", "27"} & set(stage1_filter(board, [c], best_cp)[1])] or full
            floor_wp = spend_floor(win_percent(best_cp), is_endgame(board))
            if floor_wp is None:
                report["gov"] = "no-spend zone (root search)"
                return None
            sel_floor = floor_wp - CONFIG["SPEND_SELECT_SLACK"]
        stake_high = self.memory.get("stake_high", CONFIG["STAKE_HIGH"])
        hm = self.human_model()
        pr = {}
        if hm is not None:
            try:
                pr, _ = hm[2].inference_each(hm[0], hm[1], board.fen(), CONFIG["UNSEEN_ELO"], CONFIG["UNSEEN_ELO"])
            except Exception:
                pr = {}
        pool = []
        for mv, cp, pv in cands:
            if (board.fen(), mv.uci()) in self.refuted:
                continue
            loss = best_cp - cp
            st = stakes(board, mv, best_cp, motif_live)
            if loss > gov_cap * stage2_ceiling(st, self.cum_loss, stake_high):
                continue  # the spend budget: GOV_CEILING_MULT x the stage-2 ceiling
            if draws_now(board, mv):
                continue  # anti-draw: a spend never steps into a draw
            if CONFIG["PROGRESS"] and best_cp >= CONFIG["PROGRESS_AHEAD"] and progress_gate(board) \
                    and own_revisit(board, mv):
                continue  # a deliberate slip never doubles as a shuffle
            if material_given(board, mv) >= 2 and not sac_allowed(self.sacs_played, loss, best_cp):
                continue
            feats = motifs(board, mv, cp, best_cp, self.plan)
            feats.update(rule_features(board, mv, best_cp, False))
            if pr:
                feats["unseen"] = round(unseen_units(pr.get(mv.uci(), 1e-6)), 2)
            pool.append((artist_score(feats, weights) + fixed_score(feats), cp, mv, feats, pv))
        ranked = governor_candidates(pool, best_cp, want, sel_floor)
        wpb = win_percent(best_cp)
        near = [x for x in ranked if abs((wpb - win_percent(x[1])) - want) <= CONFIG["SPEND_TOLERANCE"]][:4] or ranked[:2]
        tl = self.tail_limit()
        vf = _scaled(verify_limit, float(self.options["VerifyFactor"]))
        fried = []
        for x in near:  # brain-fry: of the moves the right size, prefer the one a human is likeliest to blunder against
            extra = self.pressure(board, x[2], tl)
            if CONFIG.get("BLINDSPOT"):
                extra.update(self.blind_spot(board, x[2], vf))
            g = CONFIG["GOV_SPECTACLE"]
            show = (extra.get("trap_ev", 0.0) + g["blind"] * extra.get("blindspot", 0) + g["sac"] * (material_given(board, x[2]) >= 2)
                    + g["king_ring"] * max(0.0, x[3].get("king_ring", 0)) + g["unseen"] * x[3].get("unseen", 0.0))
            fried.append((show, x[0], x[1], x[2], {**x[3], **extra}, x[4]))
        fried.sort(key=lambda y: (-y[0], -y[1]))
        if CONFIG.get("GOV_SPECTACLE_ONLY"):  # the accuracy margin buys traps and king attacks, nothing else
            fried = [y for y in fried if y[0] >= CONFIG["GOV_SPECTACLE_MIN"]]
            if not fried:
                report["gov"] = "no spectacle available: no spend"
                return None
            ranked = [(t, cp, mv, f, pv) for _, t, cp, mv, f, pv in fried]
        else:
            ranked = [(t, cp, mv, f, pv) for _, t, cp, mv, f, pv in fried] + [x for x in ranked if x not in near]
        report["gov"] = f"pool {len(pool)} ranked {len(ranked)}"
        for total, cp, mv, feats, pv in ranked[:CONFIG["SPEND_TRIES"]]:
            v = self.verify(board, mv, verify_limit)
            if v is None or win_percent(v) < floor_wp:
                self.refuted.add((board.fen(), mv.uci()))
                report["gov"] += f" | {mv.uci()} verified {v} < floor"
                continue
            if material_given(board, mv) >= 2 and not sac_allowed(self.sacs_played, best_cp - v, best_cp, v):
                continue
            self.fire("gov")
            spent = win_percent(best_cp) - win_percent(v)
            self.spend_ratio = update_spend_ratio(ratio, win_percent(best_cp) - win_percent(cp), spent)
            skeptic = f"spent {spent:.1f} win% (wanted {want_verified:.1f}); running {run:.1f}% > {target:.1f}%"
            diary = (f"GOVERNOR {mv.uci()} spends {spent:.1f} win% (accuracy {run:.1f}% vs target {target:.1f}%) "
                     f"want {want_verified:.1f} from {win_percent(best_cp):.0f}% ratio {ratio:.2f}")
            return mv, feats, v, pv, skeptic, diary
        return None
