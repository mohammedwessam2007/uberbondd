TROJAN_OPTION_KEYS = ("OwnBook", "InventRate", "VerifyFactor")


def apply_trojan(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate the active profile .with_trojan() / .without_trojan(). `options` (the
    engine's own option dict) gets OwnBook, InventRate and VerifyFactor set, and restored when switched off."""
    p = active_style()
    if on and not p.has("trojan"):
        saved = {k: options[k] for k in TROJAN_OPTION_KEYS} if options is not None else None
        activate_style(p.with_trojan(saved_options=saved))
        if options is not None:
            options.update(OwnBook=True, InventRate=0, VerifyFactor=CONFIG["BS_VERIFY"])
    elif not on and p.has("trojan"):
        saved = p.layer("trojan").get("options")
        activate_style(p.without_trojan())
        if options is not None and saved:
            options.update(_thaw(saved))
