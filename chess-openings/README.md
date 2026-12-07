# Opening Trainer

Learn chess openings by playing them. Pick an opening, pick a colour, and play your side on the board while a bot answers from opening theory.

## Running it

```sh
cd chess-openings
npm install
npm run dev        # http://localhost:5173
npm run build      # validates the opening data, type-checks, builds to dist/
npm test           # unit tests (tree, trainer, progress, data legality)
npm run validate   # checks every opening line with chess.js
```

`dist/` is a static site (relative paths), so it can be served from any folder.

### GitHub Pages

The built app is committed in `/chess` at the repository root, so GitHub Pages serves it at `https://<user>.github.io/<repo>/chess/` (the gym app stays at the root). After changing the app or its openings, rebuild that folder and commit it:

```sh
npm run build:pages   # validates, then builds into ../chess
```

## What it does

- **Library**: 134 named openings and variations in 41 families (1.e4, 1.d4 and flank openings), with 252 distinct lines. You can search by name, ECO code or first moves (`1.e4 c5 2.c3`), filter by side, show or hide gambits, and sort by family or by how often each opening is played. Each opening has a summary and its key ideas.
- **Play against the book**: choose White, Black or Random. If you play Black, the bot moves first. Where theory branches, the bot picks a branch at random. By default it favours popular lines; you can turn that off in the footer.
- **Mistakes**: a move outside the line shows "Not the book move" and the correct move or moves, with the reason. You can try again or have the book move played for you.
- **Learn and Drill**: Learn mode shows each of your moves as an arrow before you play it. Drill mode makes you play from memory. **Surprise me** starts a drill on a random opening.
- **Hints**: the first press highlights the piece to move; the second shows the target square.
- **Live opening name**: the name above the board updates as the line deepens. After you leave the book it is looked up by position, so transpositions are recognised.
- **Explanations**: 400+ key moves are annotated. The note is shown when the move is played, or before you play it in Learn mode.
- **End of line**: a summary shows the opening, the moves, your accuracy and the typical plans. From there you can replay, try another variation, or **continue playing against Stockfish** at one of eight strengths.
- **Progress**: lines attempted and completed, accuracy per opening, and a spaced-repetition review queue. Every position where you missed the book move is queued for review; each clean review pushes it back by 1, 3, 7, 16, 35 and then 90 days.
- **Board**: drag-and-drop and tap-to-move, last-move and legal-move highlights, an auto-flip to your colour plus a manual flip, a clickable move list (or use ← / →), and undo, reset and next-variation buttons. Move sounds are synthesised, with a mute toggle. Light, dark and auto themes. Works on desktop and mobile.

All progress and settings are kept in `localStorage`.

## Opening data

Openings live in `src/data/openings/*.json` and are merged into a single move tree when the app starts. Each named position becomes a node with a name attached, so lines branch naturally and sub-variations nest inside their parents.

```jsonc
{
  "id": "najdorf",                       // unique, kebab-case
  "name": "Najdorf Variation",
  "family": "Sicilian Defence",          // used for grouping and the full name
  "eco": "B90",                          // optional
  "moves": "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 {Optional note shown when this move is played.}",
  "popularity": 9,                       // 1–10, weights the bot's choices (default 3)
  "gambit": false,                       // optional; inherited from the parent opening otherwise
  "side": "b",                           // optional; defaults to whoever made the last move
  "summary": "One or two sentences.",
  "ideas": ["Typical plan", "Another plan"],
  "lines": [                             // continuations FROM the named position
    "Be2 e5 Nb3 Be7 O-O O-O",
    { "moves": "Bg5 e6 f4 Qb6", "weight": 2 }
  ]
}
```

- Moves are SAN. Move numbers (`1.`, `5...`) are optional, and `{...}` after a move is its explanation.
- To add an opening, add an object to one of the JSON files (or add a new file and list it in `src/data/index.ts`), then run `npm run validate`. Every move is replayed with chess.js. Illegal moves, non-canonical SAN (`Ngf3` where `Nf3` is unambiguous), duplicate ids, two names for one position and missing descriptions all fail the build.
- `npx tsx scripts/engine-check.ts [depth] [cp]` has Stockfish evaluate every book move and lists the ones that lose more than `cp` centipawns. Gambits and traps appear on purpose; anything else deserves a second look. At depth 20 with a 50 cp threshold (flagged moves re-checked at depth 24), the only non-gambit moves more than half a pawn off the engine's choice are a few established main lines it ranks slightly lower (10.b3 in the Closed Catalan, 8...h5 in the Keres Attack, 9.e4 in the Ilyin-Zhenevsky Dutch) and the deliberate mistake 5...Nxd5 that the Fried Liver punishes.

## Code map

| Path | What it is |
| --- | --- |
| `src/lib/tree.ts` | Parses the move text, builds the tree with chess.js, and handles names, lineage and position lookup |
| `src/lib/trainer.ts` | One practice run: forced path to the target, branching, bot choice, mistakes, hints, undo |
| `src/lib/progress.ts` | localStorage persistence, per-opening stats and the Leitner review queue |
| `src/lib/engine.ts` | Stockfish (WASM, single-threaded lite build) in a web worker |
| `src/components/` | Board (chessground), training screen, library, progress |

## Licence

Chessground and Stockfish are GPL-3.0, so this app is GPL-3.0-or-later as well.
