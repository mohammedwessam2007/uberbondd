

# ─────────────────────────────── immutable style profile ───────────────────────────────
# Every style setting (codex terms, mate bonuses, CONFIG switches and the few former module-level knobs a preset
# used to rewrite through globals()) lives in one frozen StyleProfile. Presets are pure transforms that return a
# new profile (dataclasses.replace); nothing is mutated in place. Each transform records exactly what it changed
# as a "layer", so switching a preset off restores precisely those fields and composes with the other presets.
# TERMS / MATE_BONUS / CONFIG / _TROJAN_BASE_MATE and SPEC_MAX_LOSS / BLACK_* stay importable under their old names
# as read-through views of the active profile (writes to a view are copy-on-write: they activate a new profile).

WP_PER_CP = 0.08                  # Win% calibration for every style weight: 100 cp = 8.0 Win%
_KNOB_NAMES = ("SPEC_MAX_LOSS", "BLACK_TRAP_SCALE", "BLACK_TROLL_SCALE", "BLACK_CHAOS_KEEP", "BLACK_BOOK_FLOOR_SCALE")


def _freeze(value):
    """Read-only deep copy: dicts become MappingProxyType (recursively); everything else is kept as is."""
    if isinstance(value, Mapping):
        return MappingProxyType({k: _freeze(v) for k, v in value.items()})
    return value


def _thaw(value):
    """Plain mutable deep copy of a frozen mapping (used only to build the next profile)."""
    if isinstance(value, Mapping):
        return {k: _thaw(v) for k, v in value.items()}
    return value


_EMPTY = MappingProxyType({})


@dataclasses.dataclass(frozen=True)
class StyleProfile:
    terms: Mapping
    mate_bonus: Mapping
    config: Mapping
    knobs: Mapping
    trojan_base_mate: Mapping = _EMPTY
    layers: tuple = ()            # ((preset name, frozen record of the fields it replaced), ...), oldest first

    @classmethod
    def build(cls, terms, mate_bonus, config, knobs) -> "StyleProfile":
        return cls(_freeze(terms), _freeze(mate_bonus), _freeze(config), _freeze(knobs))

    # ── queries ──
    def has(self, name: str) -> bool:
        return any(n == name for n, _ in self.layers)

    def layer(self, name: str) -> Mapping:
        return next((rec for n, rec in self.layers if n == name), _EMPTY)

    def term_wp(self, name: str) -> float:
        """A codex term's base weight in Win% (100 cp = 8 Win%)."""
        return self.terms[name][1] * WP_PER_CP

    @property
    def terms_wp(self) -> dict:
        return {k: v[1] * WP_PER_CP for k, v in self.terms.items()}

    @property
    def mate_bonus_wp(self) -> dict:
        return {k: v * WP_PER_CP for k, v in self.mate_bonus.items()}

    # ── generic copy-on-write helpers ──
    def _push(self, name: str, record: dict, **changes) -> "StyleProfile":
        return dataclasses.replace(self, layers=self.layers + ((name, _freeze(record)),),
                                   **{k: _freeze(v) for k, v in changes.items()})

    def _pop(self, name: str, **changes) -> "StyleProfile":
        return dataclasses.replace(self, layers=tuple(x for x in self.layers if x[0] != name),
                                   **{k: _freeze(v) for k, v in changes.items()})

    def with_field(self, field: str, key, value) -> "StyleProfile":
        new = _thaw(getattr(self, field))
        new[key] = value
        return dataclasses.replace(self, **{field: _freeze(new)})

    def without_field(self, field: str, key) -> "StyleProfile":
        new = _thaw(getattr(self, field))
        del new[key]
        return dataclasses.replace(self, **{field: _freeze(new)})

    # ── Trojan: sound, hyper-weird, human-trap play ──
    def with_trojan(self, saved_options: dict | None = None) -> "StyleProfile":
        if self.has("trojan"):
            return self
        cfg = self.config
        record = {"terms": {k: self.terms[k] for k in _TROJAN_TERMS}, "mate": _thaw(self.mate_bonus),
                  "cfg": {k: cfg[k] for k in _TROJAN_CFG}, "options": saved_options}
        terms = _thaw(self.terms)
        for k in ("queen_trade_veto", "no_trade", "retreat_any"):
            terms[k] = (terms[k][0], -400, terms[k][2])
        for k in ("trap_ev", "magic"):  # super-boost
            terms[k] = (terms[k][0], terms[k][1] * 2, terms[k][2])
        mate = _thaw(self.mate_bonus)
        for k in cfg["TROJAN_MATE_KINDS"]:
            mate[k] = cfg["TROJAN_MATE"]
        config = _thaw(cfg)
        config.update(M_FLOOR=-90.0, M_MAX_DROP=140.0, ACC_TARGET=cfg["TROJAN_ACC"], PRESSURE_TOP=cfg["BS_TOP"],
                      TROJAN=True, BLINDSPOT=True, GOV_SPECTACLE_ONLY=True)
        return self._push("trojan", record, terms=terms, mate_bonus=mate, config=config,
                          trojan_base_mate=self.mate_bonus)

    def without_trojan(self) -> "StyleProfile":
        if not self.has("trojan"):
            return self
        rec = self.layer("trojan")
        return self._pop("trojan", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, mate_bonus=_thaw(rec["mate"]),
                         config={**_thaw(self.config), **_thaw(rec["cfg"])}, trojan_base_mate={})

    # ── Immortal: material is an illusion (stackable) ──
    def with_immortal(self, saved_options: dict | None = None) -> "StyleProfile":
        if self.has("immortal"):
            return self
        cfg = self.config
        record = {"terms": {k: self.terms[k] for k in ("ghost_chain", "windmill")}, "mate": _thaw(self.mate_bonus),
                  "sac_cap": cfg["SAC_CAP"], "options": saved_options}
        terms = _thaw(self.terms)
        for k in ("ghost_chain", "windmill"):
            terms[k] = (terms[k][0], 400, terms[k][2])
        mate = _thaw(self.mate_bonus)
        for k in IMMORTAL_ARTISTIC:
            mate[k] = cfg["IMMORTAL_MATE"]
        config = {**_thaw(cfg), "SAC_CAP": 10, "IMMORTAL": True}
        return self._push("immortal", record, terms=terms, mate_bonus=mate, config=config)

    def without_immortal(self) -> "StyleProfile":
        if not self.has("immortal"):
            return self
        rec = self.layer("immortal")
        return self._pop("immortal", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, mate_bonus=_thaw(rec["mate"]),
                         config={**_thaw(self.config), "SAC_CAP": rec["sac_cap"], "IMMORTAL": False})

    # ── berserk: one profile per engine ──
    def with_berserk(self) -> "StyleProfile":
        if self.has("berserk"):
            return self
        keys = list(BERSERK["terms_set"]) + list(BERSERK["terms_mult"])
        record = {"terms": {k: self.terms[k] for k in keys},
                  "config": {k: self.config.get(k) for k in BERSERK["config"]},
                  "knobs": {k: self.knobs[k] for k in BERSERK["globals"]}}
        terms = _thaw(self.terms)
        for k, v in BERSERK["terms_set"].items():
            terms[k] = (terms[k][0], v, terms[k][2])
        for k, m in BERSERK["terms_mult"].items():
            terms[k] = (terms[k][0], terms[k][1] * m, terms[k][2])
        return self._push("berserk", record, terms=terms, config={**_thaw(self.config), **BERSERK["config"]},
                          knobs={**_thaw(self.knobs), **BERSERK["globals"]})

    def without_berserk(self) -> "StyleProfile":
        if not self.has("berserk"):
            return self
        rec = self.layer("berserk")
        config = _thaw(self.config)
        for k, v in rec["config"].items():
            if v is None:
                config.pop(k, None)
            else:
                config[k] = _thaw(v)
        return self._pop("berserk", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, config=config,
                         knobs={**_thaw(self.knobs), **_thaw(rec["knobs"])})

    # ── master2500: guardrailed softmax near-best play (Gemini rules) ──
    def with_master2500(self) -> "StyleProfile":
        if self.has("master2500"):
            return self
        return self._push("master2500", {"flag": self.config.get("MASTER2500", False)},
                          config={**_thaw(self.config), "MASTER2500": True})

    def without_master2500(self) -> "StyleProfile":
        if not self.has("master2500"):
            return self
        return self._pop("master2500", config={**_thaw(self.config), "MASTER2500": self.layer("master2500")["flag"]})


class _StyleSlot:
    """The one reference to the active profile. Profiles are immutable; activating one only rebinds this slot."""
    __slots__ = ("active",)

    def __init__(self):
        self.active: StyleProfile | None = None


_STYLE = _StyleSlot()


def active_style() -> StyleProfile:
    return _STYLE.active


def activate_style(profile: StyleProfile) -> StyleProfile:
    if not isinstance(profile, StyleProfile):
        raise TypeError("activate_style() needs a StyleProfile")
    _STYLE.active = profile
    return profile


def knob(name: str):
    """A former module-level knob (SPEC_MAX_LOSS, BLACK_*), read from the active profile."""
    return _STYLE.active.knobs[name]


class _StyleView(MutableMapping):
    """Backward-compatible dict-like view of one StyleProfile field. Reads go to the active profile; a write builds
    and activates a new profile (copy-on-write), so code such as `CONFIG.update(...)` in the tests keeps working."""

    def __init__(self, field: str):
        self._field = field

    def _m(self) -> Mapping:
        return getattr(_STYLE.active, self._field)

    def __getitem__(self, key):
        return self._m()[key]

    def __setitem__(self, key, value):
        activate_style(_STYLE.active.with_field(self._field, key, value))

    def __delitem__(self, key):
        activate_style(_STYLE.active.without_field(self._field, key))

    def __iter__(self):
        return iter(self._m())

    def __len__(self):
        return len(self._m())

    def __contains__(self, key):
        return key in self._m()

    def get(self, key, default=None):
        return self._m().get(key, default)

    def copy(self) -> dict:
        return dict(self._m())

    def __repr__(self):
        return f"<{self._field} view {dict(self._m())!r}>"


class _KnobView:
    """A former module-level number (e.g. SPEC_MAX_LOSS) that now reads through to the active profile."""
    __slots__ = ("_name",)

    def __init__(self, name: str):
        self._name = name

    def _v(self):
        return _STYLE.active.knobs[self._name]

    def __float__(self):
        return float(self._v())

    def __int__(self):
        return int(self._v())

    def __index__(self):
        return int(self._v())

    def __bool__(self):
        return bool(self._v())

    def __repr__(self):
        return repr(self._v())

    def __hash__(self):
        return hash(self._v())

    def __eq__(self, o):
        return self._v() == o

    def __ne__(self, o):
        return self._v() != o

    def __lt__(self, o):
        return self._v() < o

    def __le__(self, o):
        return self._v() <= o

    def __gt__(self, o):
        return self._v() > o

    def __ge__(self, o):
        return self._v() >= o

    def __neg__(self):
        return -self._v()

    def __add__(self, o):
        return self._v() + o

    def __radd__(self, o):
        return o + self._v()

    def __sub__(self, o):
        return self._v() - o

    def __rsub__(self, o):
        return o - self._v()

    def __mul__(self, o):
        return self._v() * o

    def __rmul__(self, o):
        return o * self._v()

    def __truediv__(self, o):
        return self._v() / o

    def __rtruediv__(self, o):
        return o / self._v()
