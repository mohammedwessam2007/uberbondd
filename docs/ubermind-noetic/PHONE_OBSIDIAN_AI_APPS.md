# UberMind on an Android phone: Obsidian plus your Claude, ChatGPT and Gemini apps

Phone apps can't drive each other. So UberMind lives in two places, and you connect them by copy and paste or the share button:

1. **Inside each AI app** (Claude, ChatGPT, Gemini): an UberMind project or Gem that has the library files and the UberMind instructions. Every chat there answers through UberMind on your normal subscription. No API keys, no extra cost.
2. **In Obsidian** (free): the whole library as notes you can read, search and link, plus an `Inbox` where your decisions and what happened are kept.

## One-time setup

### Get the files (Google Drive → phone)
- The vault comes in several zips:
  - `UberMind-Obsidian-1-notes.zip`: cards, ideas, Greene, layers, validation and the AI pack;
  - `UberMind-Obsidian-2-books-a.zip`, `-b.zip`, and so on: the full texts of the books.
- In the Drive app, open each zip → ⋮ → **Download**.
- In the OnePlus **File Manager**, go to Downloads, tap each zip → **Extract**, all into the same folder, e.g. `Documents/UberMind`.
- The AI pack is also in Drive as separate files (folder `UberMind AI pack`). The Gemini Gem can read those straight from Drive.

### Obsidian
- Install **Obsidian** from the Play Store.
- Choose **Open folder as vault** and pick `Documents/UberMind`. Allow storage access when asked.
- Start at `00 Home/START HERE`. No plugins are needed.

### Claude app (Pro): a Project
- Projects → **New project** → name it *UberMind*.
- **Set project instructions**: paste all of `16 AI Pack/UberMind instructions.md`.
- **Add content** → upload the four files `UberMind 1 … 4`.
  - On a Pro plan, a large project switches to searching its files automatically.

### ChatGPT app (Plus): a Project
- Sidebar → **Projects** → New project → *UberMind*.
- Open the project's settings → **Instructions**: paste `UberMind instructions.md`.
- **Add files**: the four `UberMind 1 … 4` files.

### Gemini app: a Gem
- Gemini → **Gems** → New Gem → *UberMind*.
  - If the app doesn't show Gems, open gemini.google.com in Chrome.
- Instructions: paste `UberMind instructions.md`.
- Knowledge: add the four files (from Google Drive or from the phone).

## Daily use
1. Ask a real decision in the UberMind project of whichever app has quota left.
2. The answer ends with a forecast question and a **For Obsidian** block.
   - Copy that block. In Obsidian, make a new note in `Inbox` (name it with the date and a few words) and paste.
   - Or press Share on the answer → Obsidian.
3. About three weeks later, open the note, fill in **What happened**, and paste it into the same AI chat. It tells you which lenses helped and which misled.
4. Want a second opinion? Paste the same question into another app's UberMind project. Each app's quota is separate, so when one runs out, use another.

## The Noetic universe
The 3D view and the automatic auditor are at your private link (Noetic): Reason, then the Claude, ChatGPT or Gemini buttons. Its decision log is separate from Obsidian; use whichever you like.

## Limits
- AI apps can paraphrase or miss part of large project files. Always check the codes and quotes they give against the cards or ideas in Obsidian.
  - Quotations are only for words copied exactly.
- The full book texts are in Obsidian, not in the AI apps, because they are too large for project files. The cards carry their quotes and methods.
- Nothing syncs automatically between the apps and Obsidian. You move text by copy and paste or Share. That is the price of using subscriptions instead of paid API keys.

## The vault as a brain (Obsidian visuals)

`node scripts/ubermind-brain-visuals.mjs --vault <vault>` (also run by `ubermind-vault.mjs build`) draws the vault as a nervous system, using only Obsidian's built-in features (no plugins):

- `00 Home/UberMind Brain.md`: a video of the live cortex growing from the spinal cord up, a poster, and a table of regions. Every light in it is a real record (105,657 passages, 890 founder ideas, 52 cards), placed by the atlas in `src/ubermind-cortex-atlas.mjs`.
- The live cortex itself is `Noetic/cortex.html` (WebGL2, offline, reads `data/cortex.js`; tap a light to read the passage). Media are rendered from it into `docs/ubermind-cortex/` (`?render` mode, `window.cortexFrame(t)`); without them the procedural SVG brain is the fallback.
- `00 Home/UberMind Brain.canvas`: the rendered brain as a JSON Canvas background; each label opens that region's hub note, and its dot sits on that region in the render.
- `00 Home/Brain/*.md`: one hub note per region, listing its notes and the regions it signals to. The 890 founder ideas are the spine (9 segments of 100); the constitution and PHOENIX are the brainstem; the Ω layers are the thalamus; the 52 cards are the frontal lobe; Greene and Ω46 are the limbic system; falsifiers and validation are the cerebellum.
- `.obsidian/graph.json`: graph view coloured by region (merged with existing settings); `.obsidian/snippets/ubermind-neural.css`: black theme in the cortex colours, enabled in `appearance.json`.

Preview: `docs/ubermind-cortex/UberMind Cortex.jpg`. The anatomy is a navigation map, not a claim about neuroscience. Optional 3D graph plugins with mobile support exist (Cortex Graph, CosmoGraph 3D); check their licence and permissions before installing.
