# Opening Recall

A chess opening memorisation app built on learning science. You build a repertoire, learn it in short guided chunks, and then recall it from memory on a schedule set by FSRS spaced repetition.

## Running it

```sh
cd opening-recall
npm install
npm run dev            # http://localhost:5173
npm test               # unit tests (library, repertoire, learning plan, scheduler, PGN, play)
npm run validate       # replays every library move with chess.js
npm run build:pages    # validate + type-check + build into ../recall (GitHub Pages)
npm run build:artifact # single-page build into dist-artifact/ (engine from a CDN)
```

The `/recall` folder at the repository root is the built app, so GitHub Pages serves it at `https://<user>.github.io/<repo>/recall/`.

## How it works

**Cards.** Every move *you* play in your repertoire, from a given position, is one card (`colour | position | move`). Opponent moves are not cards. Positions are keyed by FEN without the move counters, so transpositions share a card.

**Repertoire.** There is one move of your own per position and any number of opponent replies. White and Black repertoires are separate. Add lines from the library (choosing the depth), from PGN, or from a Play It Out game. Pruning a move removes everything that is only reachable through it.

**Learn (blocked).** New lines are learned one opening at a time, in three steps:
1. A preview plays the line with each move's idea.
2. A guided pass shows each move as an arrow.
3. Recall from memory until you get 2 clean passes in a row.

Lines longer than 8 new moves are split into chunks of 4. After learning, the moves become FSRS cards.

**Review (interleaved).** Due cards are mixed across openings.
- Each run plays from move 1, with the opponent steered towards your due positions. About 25% of runs drop straight into the position instead.
- A wrong move shows the right one and asks you to play it. A missed line is replayed at the end.
- The grade comes from your answer: shown the answer or 2+ mistakes is Again, 1 mistake or a hint is Hard, a correct move within 2.5 s is Easy, and anything else is Good.
- About 1 answer in 8 is followed by a "Why is this played?" self-check.

**Workload.** Due reviews come first. The cap on new lines is 3–5 a day (4 by default). Target retention is 90% by default, adjustable from 80 to 95%. The dashboard shows a 30-day forecast of reviews.

**Dashboard (Today).**
- Due and new counts, a 30-day forecast, and your true retention against the target.
- Your streak, and mastery: moves with a stability of 21 days or more.
- Leeches: moves with 4+ lapses since you last re-learned them, each with a re-learn button.
- A heatmap tree of your repertoire.

**Play it out.** You play a game from the start.
- The bot answers from your repertoire and the library, then hands over to Stockfish (8 strengths).
- The report says where your preparation ended and what the opponent played. One click adds that line.

**Drill.** Cram any opening or your whole repertoire without touching the schedule.

**Data.**
- Everything is stored in IndexedDB (Dexie), including every review in a full log (rating, elapsed time, state before and after) so the scheduler can later be fitted to you.
- PGN import and export, with variations, and comments imported as ideas.
- JSON backup and restore of everything.

**Keyboard.**
- `R` / `L`: review / learn (Today).
- `H` / `S`: hint / show the answer.
- `Enter`, `1`–`3`: answer a why-check.
- `Space` / `→`: control the preview.
- `F`: flip the board.
- `Esc`: end a review or drill.

## Library data

There are 146 openings and traps with 266 lines, shared with the Opening Trainer format, in `src/data/openings/*.json`. They are merged into a position graph: one node per position, one edge per move, with the move's idea and its weight. Each opening also carries a name, a popularity score and its tags.

```jsonc
{
  "id": "najdorf", "name": "Najdorf Variation", "family": "Sicilian Defence", "eco": "B90",
  "moves": "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 {Idea shown for this move.}",
  "popularity": 9, "summary": "…", "ideas": ["…"],
  "lines": ["Be2 e5 Nb3 Be7 O-O O-O", { "moves": "Bg5 e6 f4 Qb6", "weight": 2 }]
}
```

`npm run validate` (and every build) fails on any of these:
- an illegal move
- non-canonical SAN
- a duplicate id
- two names for one position

Tags are derived automatically:
- main line: popularity 6 or more
- sideline: popularity 2 or less
- gambit and trap: from the data
- sharp or positional: by family

`npx tsx scripts/engine-check.ts [depth] [cp]` has Stockfish evaluate every book move.

## Code map

| Path | What it is |
| --- | --- |
| `src/lib/library.ts` | Parses openings into the position graph, validates and tags them |
| `src/lib/repertoire.ts` | Repertoire model: add lines (conflict-checked), prune, reachability, paths |
| `src/lib/scheduler.ts` | ts-fsrs wrapper: grading, due cards, interleaving, forecast, retention, mastery, leeches, streak |
| `src/lib/review.ts` | Opponent steering towards due positions, drop-in starts |
| `src/lib/learn.ts` | Chunking and clean-pass plan for Learn mode |
| `src/lib/play.ts` | Repertoire-aware bot and the post-game report |
| `src/lib/pgn.ts` | PGN parser (variations, comments, multiple games) and exporter |
| `src/lib/db.ts`, `store.ts`, `actions.ts` | Dexie database, in-memory store, write-through actions, backup |
| `src/lib/engine.ts` | Stockfish (WASM) in a web worker |
| `src/components/` | Today, Repertoire, Library, Learn, Review, Why-check, Play it out, Drill, Settings |

## Licence

Chessground and Stockfish are GPL-3.0, so this app is GPL-3.0-or-later as well.
