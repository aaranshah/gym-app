/**
 * Checks every opening in src/data/openings with chess.js: legal moves, canonical SAN,
 * unique ids, one name per position, and the required text. Run: npm run validate
 */
import { ENTRIES, STYLE_TAGS } from '../src/data/index';
import { buildLibrary, LibraryError } from '../src/lib/library';

let lib;
try {
  lib = buildLibrary(ENTRIES, STYLE_TAGS);
} catch (e) {
  if (e instanceof LibraryError) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
  throw e;
}
const problems: string[] = [];
for (const e of ENTRIES) {
  if (!/^[a-z0-9-]+$/.test(e.id)) problems.push(`${e.id}: id must be kebab-case`);
  if (!e.summary || e.summary.length < 30) problems.push(`${e.id}: missing or very short summary`);
  if (!e.ideas || e.ideas.length < 2) problems.push(`${e.id}: needs at least two ideas`);
  if (e.eco && !/^[A-E]\d\d$/.test(e.eco)) problems.push(`${e.id}: bad ECO code ${e.eco}`);
}
const edges = [...lib.nodes.values()].flatMap((n) => n.out);
const merges = [...lib.nodes.values()].filter((n) => lib.nodes.size && edges.filter((e) => e.to === n.key).length > 1).length;
console.log(`Openings: ${lib.openings.length} (${lib.openings.filter((o) => o.gambit).length} gambits, ${lib.openings.filter((o) => o.trap).length} traps) in ${new Set(lib.openings.map((o) => o.family)).size} families`);
console.log(`Graph: ${lib.nodes.size} positions, ${edges.length} moves, ${merges} transpositions merged, ${edges.filter((e) => e.idea).length} moves with an idea`);
console.log(`Lines: ${lib.lines.length}, deepest ${Math.max(...lib.lines.map((l) => l.sans.length))} plies`);
if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log('✓ Every line is legal and every opening is documented.');
