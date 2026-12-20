"""Check that the offline viewer still uses the E bench model's envelopes."""
import json
from pathlib import Path
from html.parser import HTMLParser
from fit_e import layout

class Offline(HTMLParser):
    def handle_starttag(self, tag, attrs):
        if tag in ("iframe", "object", "embed", "link") or "src" in dict(attrs):
            raise ValueError("Viewer must remain self-contained")

html = Path(__file__).with_name("ToothLink_3D.html").read_text(encoding="utf8")
Offline().feed(html)
slots = json.loads(html.split("const slots=", 1)[1].split(";", 1)[0])
size, parts = layout()
if slots != [list(part) for part in parts.values()]:
    raise ValueError("Viewer slots changed relative to fit_e.py")
if " × ".join(f"{n:g}" for n in size) + " mm" not in html:
    raise ValueError("Displayed dimensions changed")
print("All nine viewer envelopes and the outside dimensions match E.")
