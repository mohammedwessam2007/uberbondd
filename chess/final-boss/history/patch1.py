import sys, pathlib
SP = pathlib.Path(__file__).parent
path = SP / "work" / "chimera.py"
src = path.read_text()


def once(old, new):
    global src
    n = src.count(old)
    assert n == 1, (n, old[:80])
    src = src.replace(old, new)


def region(start, end, new):
    """Replace from `start` (inclusive) up to `end` (exclusive)."""
    global src
    i = src.index(start)
    j = src.index(end, i)
    assert src.count(start) == 1, start[:60]
    src = src[:i] + new + src[j:]


# imports
once("import time\nfrom collections import Counter\n",
     "import time\nimport dataclasses\nfrom collections import Counter\nfrom collections.abc import Mapping, MutableMapping\n"
     "from types import MappingProxyType\n")

# _TROJAN_BASE_MATE becomes a view (defined at activation)
once("_TROJAN_BASE_MATE: dict = {}\n", "")

# new config key for the master2500 transform
once('    "LATE_DRAW_PLY": 70, "LATE_DRAW_MULT": 2.0,',
     '    "MASTER2500": False,                   # set by StyleProfile.with_master2500() (UCI Profile=master2500)\n'
     '    "LATE_DRAW_PLY": 70, "LATE_DRAW_MULT": 2.0,')

# StyleProfile class after the CONFIG-derived constants
anchor = 'PRUNABLE_RULES = ("4", "5", "6", "8", "10", "13", "15", "16", "17", "18", "19", "21", "23", "24", "25", "27")\n'
once(anchor, anchor + (SP / "p1_profile.py").read_text())

# Trojan shim
region("_TROJAN_BACKUP: dict = {}\n", "def blindspot_verdict(",
       '_TROJAN_TERMS = ("queen_trade_veto", "no_trade", "retreat_any", "trap_ev", "magic")\n'
       '_TROJAN_CFG = ("M_FLOOR", "M_MAX_DROP", "ACC_TARGET", "PRESSURE_TOP", "TROJAN", "BLINDSPOT", "GOV_SPECTACLE_ONLY")\n'
       + (SP / "p1_shims.py").read_text() + "\n\n")

region("_IMMORTAL_BACKUP: dict = {}\n", "def immortal_unleashed(", '''IMMORTAL_OPTION_KEYS = ("OwnBook", "InventRate", "BookFloor")


def apply_immortal(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_immortal() / .without_immortal(). Stackable with any profile."""
    p = active_style()
    if on and not p.has("immortal"):
        saved = {k: options[k] for k in IMMORTAL_OPTION_KEYS} if options is not None else None
        activate_style(p.with_immortal(saved_options=saved))
        if options is not None:
            options.update(OwnBook=True, InventRate=0, BookFloor=min(options["BookFloor"], CONFIG["IMMORTAL_BOOK_FLOOR"]))
    elif not on and p.has("immortal"):
        saved = p.layer("immortal").get("options")
        activate_style(p.without_immortal())
        if options is not None and saved:
            options.update(_thaw(saved))


''')

region("_PRESET_BACKUP: dict = {}\n", "def wild_moves(", '''

def apply_berserk(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_berserk() / .without_berserk(). Process-wide: one profile per engine."""
    p = active_style()
    if on and not p.has("berserk"):
        activate_style(p.with_berserk())
        if options is not None:
            options.update(BERSERK["options"])
    elif not on and p.has("berserk"):
        activate_style(p.without_berserk())


def apply_master2500(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_master2500() / .without_master2500() (UCI Profile=master2500)."""
    p = active_style()
    activate_style(p.with_master2500() if on else p.without_master2500())


''')

# activation: after PHASE_MULT (all base dicts and knobs exist by now)
pm_end = '''    "explosion": {**{t: 1.8 for t in _SAC_TERMS}, **{t: 1.0 for t in _PRISON_TERMS}},
}
'''
once(pm_end, pm_end + '''
# ── activate the default StyleProfile; the old names become read-through views of it ──
activate_style(StyleProfile.build(TERMS, MATE_BONUS, CONFIG, {k: globals()[k] for k in _KNOB_NAMES}))
DEFAULT_STYLE = active_style()
TERMS = _StyleView("terms")
MATE_BONUS = _StyleView("mate_bonus")
CONFIG = _StyleView("config")
_TROJAN_BASE_MATE = _StyleView("trojan_base_mate")
SPEC_MAX_LOSS = _KnobView("SPEC_MAX_LOSS")
BLACK_TRAP_SCALE = _KnobView("BLACK_TRAP_SCALE")
BLACK_TROLL_SCALE = _KnobView("BLACK_TROLL_SCALE")
BLACK_CHAOS_KEEP = _KnobView("BLACK_CHAOS_KEEP")
BLACK_BOOK_FLOOR_SCALE = _KnobView("BLACK_BOOK_FLOOR_SCALE")
''')

# internal reads go straight to the profile
once('* BLACK_TRAP_SCALE\n', '* knob("BLACK_TRAP_SCALE")\n')
once('* BLACK_TROLL_SCALE\n', '* knob("BLACK_TROLL_SCALE")\n')
once('>= BLACK_CHAOS_KEEP:', '>= knob("BLACK_CHAOS_KEEP"):')
once('best_cp - cp > SPEC_MAX_LOSS:', 'best_cp - cp > knob("SPEC_MAX_LOSS"):')
once('(BLACK_BOOK_FLOOR_SCALE if board.turn', '(knob("BLACK_BOOK_FLOOR_SCALE") if board.turn')

# UCI Profile option: berserk and master2500 are both profile transforms
once('''                    apply_berserk(str(value).lower() == "berserk", self.options)
''', '''                    apply_berserk(str(value).lower() == "berserk", self.options)
                    apply_master2500(str(value).lower() == "master2500", self.options)
''')

path.write_text(src)
print("patch1 ok")
