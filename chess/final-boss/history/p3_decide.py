    def _decide(self, board: chess.Board, limit: chess.engine.Limit, verify_limit: chess.engine.Limit):
        """One root move selection: one cached MultiPV root search -> two hard vetoes (must_finish, draws_now) ->
        a Win% admissibility budget -> one bounded utility U(m) over every admissible move -> the Skeptic walks the
        ranking and plays the first move whose deeper verification still fits the budget."""
        self.begin_ply()
        calls0, hits0 = getattr(self, "search_calls", 0), getattr(self, "cache_hits", 0)
        mv, report = self._decide_inner(board, limit, verify_limit)
        report["searches"] = getattr(self, "search_calls", 0) - calls0
        report["cache_hits"] = getattr(self, "cache_hits", 0) - hits0
        return mv, report

    def _decide_inner(self, board: chess.Board, limit: chess.engine.Limit, verify_limit: chess.engine.Limit):
        report = {"source": "", "motifs": {}, "skeptic": "", "eval": None, "phase": ""}
        if self.eval_history and self.eval_history[-1] >= EXECUTIONER_CP:
            report["phase"] = "executioner"
        tb = self.tablebase_move(board)
        if tb is not None:
            report["source"] = "tablebase"
            return tb, report
        if str(self.options.get("Profile", "showman")).lower() == "bloodbath" and self.proc is not None:
            return self.decide_bloodbath(board, report)
        bm = self.book_move(board)
        if bm is not None and self.proc is not None:
            # the Skeptic checks book moves too: an opponent's sideline can turn a gambit sour
            v = self.verify(board, bm, verify_limit)
            book_floor = float(self.options["BookFloor"]) * (knob("BLACK_BOOK_FLOOR_SCALE") if board.turn == chess.BLACK else 1.0)
            if v is not None and v < book_floor:
                self.diary.append(f"ply {board.ply()}: book line {self.book_name} abandoned ({v:+d})")
                self.dead_lines.add(self.book_name)
                bm = None
            else:
                report["eval"] = v
        if bm is not None and self.rule_on("17") and first_plies_repeat(board, bm, self.memory.get("open8", [])):
            self.dead_lines.add(self.book_name)
            self.fire("17")
            bm = None
        if bm is not None:
            report["source"] = f"book:{self.book_name}"
            if self.book_name in TRAP_BITE and len(board.move_stack) > TRAP_BITE[self.book_name]:
                report["trap_sprung"] = self.book_name
            return bm, report
        self.update_plan(board)
        root = board.turn
        # ── the one primary search: ROOT_MULTIPV lines from the root (cached); the Artist reads its MultiPV slice ──
        infos = self.maia_candidates(board) if CONFIG["CANDIDATES"] == "maia" else None
        if infos:
            root_pvs = self.root_rows(board, infos, root)
            cands = list(root_pvs)
        else:
            root_pvs = self.root_search(board, limit)
            cands = list(root_pvs[:max(1, int(self.options["MultiPV"]))])
        self._root_pvs = root_pvs
        if not cands:
            mv = next(iter(board.legal_moves))
            report["source"] = "fallback"
            return mv, report
        if self.options.get("Imagination") and self.proc is not None:
            cands += self.imagine(board, {c[0] for c in cands}, _scaled(verify_limit, 0.25))
            cands.sort(key=lambda c: -c[1])
        best_mv, best_cp, best_pv = cands[0]
        best_wp = root_wp(best_cp)
        engine_cands = cands
        probs = getattr(self, "_maia_probs", None) if CONFIG["CANDIDATES"] == "maia" else None
        if probs and board.ply() < CONFIG["OPEN_SAMPLE_PLIES"]:
            pick = opening_sample(self.rng, cands, probs)  # the opening is sampled, never a fixed line
            if pick is not None:
                self.eval_history.append(best_cp)
                report.update(source="maia-opening", best=best_cp, best_move=best_mv, eval=pick[1], pv=pick[2])
                return pick[0], report
        # stage 1 rules 6, 10, 27: reported and fired as before; in U(m) they are ban-strength (hard) or nudge
        # (STAGE1_SOFT) terms instead of list filters
        _, fired1 = stage1_filter_hard(board, cands, best_cp)
        for r, n in fired1.items():
            self.fire(r, n)
        hard1 = not CONFIG["STAGE1_SOFT"]
        s1 = {c[0]: stage1_flags(board, c[0], c[1], best_cp) for c in cands} if hard1 else {}

        def banned(mv):
            return bool(s1.get(mv))

        stale17: set = set()
        if self.rule_on("17") and board.ply() < CONFIG["FIRST_PLIES"]:
            fresh17 = [c for c in cands if not first_plies_repeat(board, c[0], self.memory.get("open8", []))]
            if fresh17 and len(fresh17) < len(cands):
                self.fire("17")
                stale17 = {c[0] for c in cands} - {c[0] for c in fresh17}
        report["stage1"] = fired1
        report["best"] = best_cp
        report["best_move"] = best_mv
        if str(self.options.get("Profile", "showman")).lower() == "master2500" or CONFIG.get("MASTER2500"):
            return self.decide_master(board, stage1_filter(board, cands, best_cp)[0], best_cp, best_mv, best_pv, report)
        # ── hard veto 1: must_finish - a forced mate (or a won conversion) is finished, never decorated ──
        if must_finish(board, best_cp):
            return self.finish(board, engine_cands, best_mv, best_cp, best_pv, report)
        # ── hard veto 2: draws_now - no move that repeats, stalemates or kills the game while root Win% >= 45 ──
        pool = cands
        drawing = {c[0] for c in cands if draws_now(board, c[0])}
        if drawing and best_wp >= CONFIG["DRAW_VETO_WP"]:
            alive = [c for c in cands if c[0] not in drawing]
            if any(not banned(c[0]) for c in alive):  # a fighting alternative exists that stage 1 does not ban
                self.fire("antidraw")
                pool = alive
        self.eval_history.append(best_cp)
        report["eval"], report["pv"] = best_cp, best_pv
        # progress (gated to pawnless/locked endgames): shuffling back to an old placement costs U, never a ban
        prog_on = (CONFIG["PROGRESS"] and best_cp >= CONFIG["PROGRESS_AHEAD"]
                   and board.halfmove_clock >= CONFIG["PROGRESS_CLOCK"] and progress_gate(board))
        seen = own_placements(board) if prog_on else set()
        moving = prog_on and any(not own_revisit(board, c[0], seen) and best_cp - c[1] <= CONFIG["PROGRESS_TOL"]
                                 for c in pool)

        def shuffles(mv):
            return bool(moving) and own_revisit(board, mv, seen)

        pool_moves = {c[0] for c in pool}
        if CONFIG["ONLY_MOVE_RESCUE"] and len(engine_cands) > 1 and best_cp - engine_cands[1][1] >= 150 \
                and best_cp < MATE_CP // 2 and win_percent(best_cp) - win_percent(engine_cands[1][1]) >= 10.0 \
                and best_mv in pool_moves and not banned(best_mv) and not shuffles(best_mv):
            report["source"] = "only-move"  # codex 109: unique defence / only move, no art
            return best_mv, report

        phase = "executioner" if best_cp >= EXECUTIONER_CP else self.phase(board)
        report["phase"] = phase
        weights = self.phase_weights(phase, board)
        mood = self.mood()
        report["mood"] = mood
        if mood == "last_stand":
            for k in WARRIOR:
                weights[k] = weights.get(k, 0) * 2.0
        if mood == "swindle":
            for k in ("trap_density", "only_move", "perpetual_hunt", "complexity", "gambit_offer", "sacrifice"):
                weights[k] = weights.get(k, 0) * 1.6
        elif mood == "momentum":
            for k in SPECTACLE:
                if weights.get(k, 0) > 0:
                    weights[k] *= 1.25
        weights, low_clock, draw_hunter = self.rule_weights(board, weights, best_cp)
        weights = apply_cooldown(weights, self.cooldown, board.ply())  # item 5
        if board.ply() >= CONFIG["LATE_DRAW_PLY"]:
            for k in ("draw_contempt", "dead_draw_risk", "pawn_retention"):
                if k in weights:
                    weights[k] *= CONFIG["LATE_DRAW_MULT"]  # draw aversion doubles from move 35
        if self.rule_on("5"):
            spent = spent_motifs(weights, self.fired)
            if spent != weights:
                self.fire("5")
            weights = spent  # (5) a motif that fired twice this game is spent
        aggro = best_cp < CONFIG["AGGRO_BELOW"] and self.rule_on("24")
        if aggro:
            self.fire("24")
            for k in WARRIOR:
                weights[k] = weights.get(k, 0) * 2.0  # (24) below -200: maximum aggression
        if self.commit_wing is None and THRESHOLD_PLIES[0] <= board.ply() <= THRESHOLD_PLIES[1] and self.specialty_fired:
            self.commit_wing = threshold_wing(board, board.turn, self.memory.get("last_threshold_wing"))  # item 7 / st.3
            self.commit_ply = board.ply()
            self.memory["last_threshold_wing"] = list(self.commit_wing)
            report["threshold"] = True
            self.satisfied.add("15")
            self.fire("15")
            self.diary.append(f"ply {board.ply()}: POINT OF NO RETURN - committed to the "
                              f"{'queenside' if self.commit_wing == QUEENSIDE else 'kingside'}")
        worsen_draw = getattr(self, "fixed_worsen_draw", None) or self.rng.uniform(*WORSEN_DRAW)  # item 4 draw
        motif_live = bool(self.live_sq is not None and board.piece_type_at(self.live_sq) == self.live_pt
                          and board.color_at(self.live_sq) == board.turn)
        hunger = float(self.options.get("Hunger", 0)) / 10.0
        if hunger:
            starve = 1.0 + hunger * 0.12 * min(self.since_sac, 12)  # the longer without a sacrifice, the hungrier
            for k in _SAC_TERMS:
                if weights.get(k, 0) > 0:
                    weights[k] *= starve
        showman = str(self.options["Mode"]).lower() == "showman"
        floor = float(self.options["Floor"]) * self.knobs()["floor"]
        # Entropy of the candidate distribution (math #11): many good options = more artistic freedom.
        freedom = (0.7 + 0.6 * candidate_entropy([c[1] for c in cands])) * self.tempo()
        prisk = self.persona["risk"] if getattr(self, "persona", None) else 1.0
        kn = self.knobs()
        risk = float(self.options["Risk"]) * freedom * prisk * kn["risk"]
        last_stand = mood == "last_stand"
        stake_high = self.memory.get("stake_high", CONFIG["STAKE_HIGH"])

        def delta_wp(mv: chess.Move) -> float:
            """The move's admissibility budget in Win%: the stage-2 stakes ceiling (x the item-4 magnitude draw,
            the last-stand / aggro / behind caps) expressed as the Win% it may give up from the best move."""
            lim = stage2_ceiling(stakes(board, mv, best_cp, motif_live), self.cum_loss, stake_high) * worsen_draw
            if last_stand:
                lim = max(lim, LAST_STAND_RISK)  # already lost: swing the sword
            elif aggro:
                lim = loss_limit(lim, best_cp, True)  # (24) below -200: no floor, no behind-cap
            elif best_cp < BEHIND_CP:
                lim = min(lim, BEHIND_RISK)  # behind: gamble, but never hand over another big chunk
            return lichess_wp(best_cp) - lichess_wp(best_cp - lim)

        def admissible(cp: float, feats: dict, mv: chess.Move, verified: float | None = None) -> bool:
            """The admissibility bound: best_root_wp - move_root_wp <= delta_wp, plus the stage-2 sacrifice budget,
            the Immortal gate, the Trojan guardrails and the showman floor."""
            loss = best_cp - cp
            is_sac = material_given(board, mv) >= 2 or bool(set(feats) & set(_SAC_TERMS[:7]))
            if is_sac and not sac_allowed(self.sacs_played, loss, best_cp, verified):
                return False  # stage 2 sacrifice limits
            gate = immortal_gate(board, mv, cp)
            if gate is not None:
                return gate  # material is an illusion: no loss limits, only a forced mate against us stops it
            if CONFIG.get("TROJAN") and not master_admissible(best_cp, cp):
                return False  # controlled madness: never below -90 cp, never more than 140 cp for style
            if lichess_wp(best_cp) - lichess_wp(cp) > delta_wp(mv) + 1e-9:
                return False  # codex 081: eval-bar whiplash limiter, as a Win% budget
            if not (last_stand or aggro) and showman and best_cp >= floor and cp < floor:
                return False  # entertainment, not suicide: never step from a playable game into a lost one
            return True

        reck = float(self.options["Recklessness"]) / 100.0
        own_probs = {}
        hm = self.human_model()
        if hm is not None:
            try:
                own_probs, _ = hm[2].inference_each(hm[0], hm[1], board.fen(), CONFIG["UNSEEN_ELO"], CONFIG["UNSEEN_ELO"])
            except Exception:
                own_probs = {}
        T, UT, cap = CONFIG["U_TIERS"], CONFIG["U_TERMS"], float(CONFIG["U_STYLE_CAP"])
        rows: list = []
        terms_of: dict = {}
        style_mult: dict = {}
        for mv, cp, pv in pool:
            terms: dict = {}
            if (board.fen(), mv.uci()) in self.refuted:
                terms["refuted"] = T["refuted"]  # Autobiographer: refuted this game, last resort only
            feats = motifs(board, mv, cp, best_cp, self.plan)
            if mv != best_mv and not admissible(cp, feats, mv):
                continue
            if board.ply() < 24 and mv != best_mv and best_cp - cp <= risk / 2:
                feats["anti_theory"] = 1
            if board.ply() < 20:
                seen_here = self.memory.get("pos", {}).get(_pos_key(board), {})
                if seen_here.get(mv.uci()):
                    feats["repeat_prep"] = seen_here[mv.uci()]  # it played this here before: a preparer would expect it
            if self.inventing and board.ply() < 12 and mv.uci() not in COMMON_OPENING_MOVES:
                feats["anti_theory"] = feats.get("anti_theory", 0) + 1  # a first move nobody has prepared
            if phase == "explosion" and not board.is_capture(mv) and not board.gives_check(mv) and "retreat" not in feats:
                piece = board.piece_at(mv.from_square)
                if piece and piece.piece_type != chess.PAWN and rel_rank(mv.to_square, board.turn) < rel_rank(mv.from_square, board.turn):
                    feats["cowardice"] = 1  # balls: in an attack we do not back off without a reason
            if hunger and self.calm_streak >= (1 if phase != "prison" else 2) and not board.is_capture(mv) \
                    and not board.gives_check(mv) and not is_endgame(board) and not (
                    {"sacrifice", "queen_sac", "exchange_sac", "greek_gift", "clearance_sac", "pawn_storm", "king_hunt",
                     "bait", "magic", "trap_density"} & set(feats)):
                feats["calm_move"] = min(self.calm_streak, 6) * hunger  # another quiet move: the crowd is getting bored
            if last_stand and not board.is_capture(mv) and not board.gives_check(mv) and not (
                    {"sacrifice", "king_ring", "trap_density", "quiet_shock", "king_hunt", "pawn_storm"} & set(feats)):
                feats["slow_death"] = 1
            feats.update(rule_features(board, mv, best_cp, low_clock))
            if CONFIG["STAGE1_SOFT"]:
                for r in stage1_flags(board, mv, cp, best_cp):
                    feats[f"soft_{r}"] = 1  # a nudge, not a ban: sometimes it trades down or repeats anyway
            if own_probs and mv != best_mv:
                u = unseen_units(own_probs.get(mv.uci(), 1e-6))
                if u > 0:
                    feats["unseen"] = round(u, 2)  # the Unseen Hand
            if not is_endgame(board):  # relentless pressure: every move must leave them something to fear
                feats["relentless" if leaves_threat(board, mv) else "no_threat"] = 1
            if own_probs and own_probs.get(mv.uci(), 0.0) >= CONFIG["ORTHODOX_P"] and mv != best_mv:
                feats["orthodox"] = 1  # anti-modern: never the move they prepared for
            if is_retreat(board, mv) and mv != best_mv and not board.is_check():
                feats["retreat_any"] = 1  # never back down
            if deforms_structure(board, mv):
                feats["deformed_structure"] = 1                                  # item 2 specialty family
            if self.specialty and self.specialty not in feats and not self.specialty_fired:
                overdue = board.ply() >= CONFIG["STRUCTURE_DEADLINE"]
                feats["specialty_absent"] = 2 if overdue else 1                  # stage 3: doubled after ply 12
            if hole_fires(self.hole, board, mv, best_cp):
                feats["hole"] = 1                                                # item 3
            if commitment_breach(board, mv, self.commit_wing, self.commit_ply):
                feats["commitment"] = 1                                          # item 7 (fixed term)
            if self.structure_broken and undoes_structure(board, mv):
                feats["undo_structure"] = 1                                      # item 8
            if "mate_art" in feats:
                mpost = board.copy(stack=False)
                mpost.push(mv)
                if mate_kind(board, mv, mpost) in self.memory.get("mate_suppress", {}):
                    feats["mate_repeat"] = 1                                     # item 9
            fresh = [k for k in feats if k in NOVEL_MOTIFS and not self.game_motifs.get(k)]
            if fresh:
                feats["novelty"] = len(fresh)
            # former filters, now weighted Win% terms of U(m)
            if best_cp - cp > WORSEN_EPS and not continues_idea(board, mv):
                terms["continue"] = UT["continue"]                               # item 4
            if s1.get(mv):
                terms["stage1"] = min(T[f"stage1_{r}"] for r in s1[mv])          # rules 6 / 27 / 10 (hard mode)
            if mv in stale17:
                terms["rule17"] = T["rule17"]
            if shuffles(mv):
                terms["shuffle"] = UT["shuffle"]
            # the Artist, in Win%: every motif / mate bonus / fixed term weight x 0.08 (100 cp = 8 Win%)
            art = artist_score(feats, weights)
            executioner = best_cp >= EXECUTIONER_CP
            if executioner:
                art = art * 2.0 if "mate_art" in feats else art * 0.3
            elif art > 0:
                art *= reck
            eval_weight = 0.35 / self.tempo()  # above the human-accuracy target the evaluation matters less
            if last_stand:
                eval_weight = 0.15
            mult = (1.0 / eval_weight) if (showman and not executioner) else 1.0
            style_mult[mv] = mult
            style_cp = mult * (art + fixed_score(feats) + immortal_fixed(board, mv, feats))
            terms["style"] = max(-cap, min(cap, WP_PER_CP * style_cp))
            terms_of[mv] = terms
            rows.append((root_wp(cp) + sum(terms.values()), cp, mv, feats, pv))

        def rescore():
            rows[:] = sorted(((root_wp(x[1]) + sum(terms_of[x[2]].values()), x[1], x[2], x[3], x[4]) for x in rows),
                             key=lambda s: -s[0])

        def clean(x):
            return not ({"refuted", "stage1"} & set(terms_of[x[2]]))

        rescore()
        # 001 / item 10: never take a draw while a fighting move exists and the draw is not acceptable
        fighting = [x for x in rows if clean(x) and "draw_contempt" not in x[3]]
        refuse_all = bool(self.memory.get("refuse_draws"))
        drawish = [x for x in rows if "draw_contempt" in x[3]]
        if fighting and drawish and (refuse_all or not draw_acceptable(board.ply(), max(x[1] for x in fighting))):
            for x in drawish:
                terms_of[x[2]]["draw_refused"] = T["draw_refused"]
            rescore()
        lead = next((x for x in rows if clean(x)), None)
        if lead is None or "draw_contempt" in lead[3]:
            # every admissible move draws: reach past the budget for any fighting move worth refusing the draw for
            admitted = {x[2] for x in rows if clean(x)}
            extra = [(cp, mv, pv) for mv, cp, pv in pool if mv not in admitted and not banned(mv)]
            for cp, mv, pv in sorted(extra, key=lambda c: -c[0]):
                feats = motifs(board, mv, cp, best_cp, self.plan)
                if "draw_contempt" not in feats and (refuse_all or not draw_acceptable(board.ply(), cp)):
                    self.diary.append(f"ply {board.ply()}: refused the draw, played {mv.uci()} ({cp:+d})")
                    report.update(source="no-draw", motifs=feats, eval=cp, pv=pv)
                    self.game_motifs.update(feats.keys())
                    return mv, report
        if not rows:  # nothing fits the budget: the top engine move that survived the vetoes
            fb_mv, fb_cp, fb_pv = pool[0] if pool else (best_mv, best_cp, best_pv)
            feats = motifs(board, fb_mv, fb_cp, best_cp, self.plan)
            report.update(source="engine", motifs=feats, eval=fb_cp, pv=fb_pv)
            self.game_motifs.update(feats.keys())
            return fb_mv, report
        # stages 3-5 (threshold, 16, 25, 13, 19, forced events, top-1 band) as bounded tier terms
        alive = self.stage_terms(board, rows, terms_of, best_mv, best_cp, report)
        rescore()
        alive_moves = {x[2] for x in alive}
        alive = [x for x in rows if x[2] in alive_moves]
        event = bool(report.get("event"))
        proposals: dict = {}

        def propose(source, tier, mv, feats, v, pv, skeptic, diary):
            for i, x in enumerate(rows):
                if x[2] == mv:
                    rows.pop(i)
                    break
            terms_of[mv] = {tier: T[tier]}
            rows.append((root_wp(v) + T[tier], v, mv, feats, pv))
            proposals[mv] = {"source": source, "eval": v, "pv": pv, "motifs": feats, "skeptic": skeptic, "diary": diary}
            rows.sort(key=lambda s: -s[0])

        if not event:  # the accuracy governor: its spend budget admits a measured Win% slip
            gov_pool = [c for c in engine_cands if not {"6", "27"} & set(stage1_filter(board, [c], best_cp)[1])]
            gov = self.governor_proposal(board, gov_pool or cands, best_cp, weights, verify_limit, report, motif_live)
            if gov is not None:
                propose("governor", "governor", *gov)
        locked = bool(proposals) or report.get("top1") == "force"
        if not locked:
            show = self.showstopper(board, alive, verify_limit)
            if show is not None:
                mv, feats, v, pv = show
                propose("showstopper", "showstopper", mv, feats, v, pv, f"sac into forced mate {v:+d}",
                        f"SHOWSTOPPER {mv.uci()} {sorted(feats)}")
            elif not event:
                tal = self.speculate(board, cands, best_cp, phase, weights, reck, verify_limit,
                                     allow=lambda cp, feats, mv, ver=None: admissible(cp, feats, mv, ver))
                if tal is not None:
                    mv, feats, v, pv = tal
                    propose("tal", "tal", mv, feats, v, pv, f"speculative {v:+d} [{phase}]",
                            f"TAL {mv.uci()} {sorted(feats)} speculative {v:+d}")
            locked = bool(proposals)
        if not locked and self.options.get("Pressure") and len(rows) > 1:
            # tail terms: one shared shallow reply search per top candidate feeds pressure, bait and the blind spot
            tl = self.tail_limit()
            vf = _scaled(verify_limit, float(self.options["VerifyFactor"]))
            for i, (u, cp, mv, feats, pv) in enumerate(list(rows[:CONFIG["PRESSURE_TOP"]])):
                if mv not in alive_moves:
                    continue
                extra = self.pressure(board, mv, tl)
                if self.options.get("Bait"):
                    extra.update(self.bait(board, mv, tl))
                if CONFIG.get("BLINDSPOT"):
                    extra.update(self.blind_spot(board, mv, vf))
                if not extra:
                    continue
                bonus = sum(weights.get(k, 0.0) * v for k, v in extra.items() if k not in FIXED_TERMS) * reck
                bonus += fixed_score(extra)
                terms_of[mv]["tail"] = max(-cap, min(cap, WP_PER_CP * style_mult.get(mv, 1.0) * bonus))
                rows[i] = (u, cp, mv, {**feats, **extra}, pv)
            rescore()
        order = [x for x in rows if "refuted" not in terms_of[x[2]]]
        temp = self.persona["temperature"] if getattr(self, "persona", None) else 0.0
        if temp > 0 and not locked and len(order) > 1:
            top = order[:6]
            hi = top[0][0]
            t_wp = temp * WP_PER_CP  # persona temperature, in Win%
            ws = [math.exp(max(-30.0, (t[0] - hi) / t_wp)) for t in top]
            picked = []
            idx = list(range(len(top)))
            while idx:
                i = self.rng.choices(idx, weights=[ws[j] for j in idx])[0]
                picked.append(top[i])
                idx.remove(i)
            order = picked + order[6:]  # no favourite moves: same position, different answer
        # ── the Skeptic walks the single ranking ──
        for u, cp, mv, feats, pv in order[:5]:
            prop = proposals.get(mv)
            if prop is not None:  # already verified by the module that proposed it
                report.update(source=prop["source"], motifs=prop["motifs"], eval=prop["eval"], pv=prop["pv"],
                              skeptic=prop["skeptic"], utility=self._utility(u, terms_of[mv]))
                self.diary.append(f"ply {board.ply()}: {prop['diary']}")
                self.game_motifs.update(prop["motifs"].keys())
                return mv, report
            if mv == best_mv:
                report.update(source="engine", motifs=feats, eval=cp, pv=pv, utility=self._utility(u, terms_of[mv]))
                self.game_motifs.update(feats.keys())
                return mv, report
            vlim = verify_limit
            if "sacrifice" in feats or "queen_sac" in feats:  # codex 029: critical-branch extension
                vlim = _scaled(verify_limit, float(self.options["VerifyFactor"]) * self.knobs()["verify"] / 2.25)
            verified = self.verify(board, mv, vlim)
            # Uncertainty (math #18): if the deeper look disagrees a lot, demand a margin.
            margin = 0.25 * abs(verified - cp) if verified is not None else 0
            keeps_win = best_cp < EXECUTIONER_CP or (verified is not None and verified >= EXECUTIONER_CP)
            if verified is not None and keeps_win and admissible(verified - margin, feats, mv, verified=verified):
                cert = f"accepted {verified:+d} [{phase}]"
                report.update(source="artist", motifs=feats, skeptic=cert, eval=verified, pv=pv,
                              utility=self._utility(u, terms_of[mv]))
                self.diary.append(f"ply {board.ply()}: {mv.uci()} {sorted(feats)} verified {verified:+d} ({phase})")
                self.game_motifs.update(feats.keys())
                return mv, report
            self.refuted.add((board.fen(), mv.uci()))
            self.diary.append(f"ply {board.ply()}: skeptic refuted {mv.uci()} ({verified})")
            report["skeptic"] += f"refuted {mv.uci()} "
        fb_mv, fb_cp, fb_pv = (best_mv, best_cp, best_pv) if best_mv in pool_moves else pool[0]
        feats = motifs(board, fb_mv, fb_cp, best_cp, self.plan)
        report.update(source="engine", motifs=feats, eval=fb_cp, pv=fb_pv)
        self.game_motifs.update(feats.keys())
        return fb_mv, report

    @staticmethod
    def _utility(u: float, terms: dict) -> dict:
        return {"u": round(u, 2), "terms": {k: round(v, 2) for k, v in terms.items()}}

    def finish(self, board, engine_cands, best_mv, best_cp, best_pv, report):
        """Hard veto 1 (must_finish). With a forced mate only the moves that mate in the minimum number of moves
        are candidates (style may choose among them, never slow the mate); otherwise (bare king / won endgame)
        the engine's conversion is played, never into a repetition and never as a shuffle."""
        self.eval_history.append(best_cp)
        mating = [c for c in engine_cands if c[1] >= best_cp and not draws_now(board, c[0])
                  and not own_revisit(board, c[0])] if best_cp >= MATE_CP // 2 else []
        if len(mating) > 1:  # several moves keep the fastest forced mate: pick the most absurd, humiliating one
            def style(c):
                post = board.copy(stack=False)
                post.push(c[0])
                return mate_style(board, c[0], post.is_checkmate())
            pick = max(mating, key=lambda c: (style(c), c[1]))
            if style(pick) > 0:
                report.update(source="finisher-art", eval=pick[1], pv=pick[2],
                              motifs=motifs(board, pick[0], pick[1], best_cp, self.plan))
                self.diary.append(f"ply {board.ply()}: ARTISTIC FINISH {pick[0].uci()} (style {style(pick):.0f})")
                return pick[0], report
        fin = [c for c in engine_cands if not draws_now(board, c[0])]  # never circle into a repetition
        fin = progress_filter(board, fin or engine_cands, best_cp)       # ... and never dance with the king
        fin_mv, fin_cp, fin_pv = fin[0] if fin else (best_mv, best_cp, best_pv)
        if fin_mv != best_mv:
            self.diary.append(f"ply {board.ply()}: finisher avoids repetition with {best_mv.uci()}, plays {fin_mv.uci()}")
        report.update(source="finisher", eval=fin_cp, pv=fin_pv, motifs=motifs(board, fin_mv, fin_cp, best_cp, self.plan))
        return fin_mv, report

    def stage_terms(self, board, rows, terms_of, best_mv, best_cp, report) -> list:
        """Stages 3-5 as bounded U(m) tier terms instead of list filters. Each rule is applied, in the original
        precedence, to the moves that every earlier rule kept ("alive"); a move a rule would have removed gets that
        rule's (negative) tier term and stays in the ranking as a fallback. Positive tiers (underpromotion, forced
        events, top-1 force) go to the moves the rule selects. Returns the alive moves."""
        T = CONFIG["U_TIERS"]

        def tier_of(x):
            t = terms_of[x[2]]
            return -1e9 if "refuted" in t else t.get("stage1", 0.0)

        if not rows:
            return []
        best_tier = max(tier_of(x) for x in rows)
        alive = [x for x in rows if tier_of(x) == best_tier]

        def drop(term, kept):
            nonlocal alive
            ks = {x[2] for x in kept}
            for x in alive:
                if x[2] not in ks:
                    terms_of[x[2]][term] = T[term]
            alive = [x for x in alive if x[2] in ks]

        def mate_kind_of(mv):
            post = board.copy(stack=False)
            post.push(mv)
            return mate_kind(board, mv, post) if post.is_checkmate() else None

        if report.get("threshold") and self.commit_wing is not None:
            drop("threshold", stage3_threshold_filter(board, alive, self.commit_wing))  # (15)
        if self.rule_on("16"):
            kept16 = drop_used_mates(board, alive, self.game_mates)
            if len(kept16) < len(alive):
                self.fire("16")
                drop("rule16", kept16)
        if best_cp > CONFIG["CONVERT_ABOVE"] and self.rule_on("25"):
            kept25 = [x for x in alive if conversion_ok(board, x[2]) or mate_kind_of(x[2]) is not None]
            if kept25 and len(kept25) < len(alive):
                self.fire("25")
                drop("rule25", kept25)
        if self.rule_on("13"):
            kept13 = band_filter(alive, best_cp, self.band_hist)
            if len(kept13) < len(alive):
                self.fire("13")
                drop("band", kept13)
        under = underpromo_choice(alive, best_cp, self.memory.get("games_since_unpromo", 0)) \
            if self.rule_on("19") else None
        if under:
            self.fire("19")
            for x in under:
                terms_of[x[2]]["unpromo"] = T["unpromo"]
            alive = under
            report["unpromo"] = True
        # STAGE 4: forced events, first unsatisfied wins
        infos = [{"mv": x[2], "loss": best_cp - x[1], "sac": material_given(board, x[2]) >= 2,
                  "enprise": leaves_en_prise(board, x[2]),
                  "committal": self.commit_wing is not None and committal(board, x[2], self.commit_wing)}
                 for x in alive]
        ev, elig = pick_forced_event(board.ply(), self.satisfied, infos, self.memory.get("disabled_rules", []))
        if ev and elig:
            moves = {i["mv"] for i in elig}
            for x in alive:
                if x[2] in moves:
                    terms_of[x[2]]["event"] = T["event"]
            report["event"] = ev
            return [x for x in alive if x[2] in moves]
        # top-1 band (4)
        if self.rule_on("4"):
            mode = top1_mode(self.top1_hist)
            if mode == "force" and any(x[2] == best_mv for x in alive):
                self.fire("4")
                terms_of[best_mv]["top1_force"] = T["top1_force"]
                report["top1"] = "force"
            elif mode == "suppress" and len(alive) > 1:
                rest = [x for x in alive if x[2] != best_mv]
                if rest and len(rest) < len(alive):
                    self.fire("4")
                    report["top1"] = "suppress"
                    terms_of[best_mv]["top1_suppress"] = T["top1_suppress"]
                    alive = rest
        return alive
