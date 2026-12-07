/**
 * Validates every opening in src/data/openings with chess.js:
 * legal moves, canonical SAN, unique ids, unique named positions, required text.
 * Run: npm run validate
 */
import { ENTRIES } from '../src/data/index';
import { buildTree, TreeBuildError, leavesUnder } from '../src/lib/tree';

const problems: string[] = [];
let tree;
try {
  tree = buildTree(ENTRIES);
} catch (e) {
  if (e instanceof TreeBuildError) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
  throw e;
}

for (const e of ENTRIES) {
  if (!/^[a-z0-9-]+$/.test(e.id)) problems.push(`${e.id}: id must be kebab-case`);
  if (!e.summary || e.summary.length < 30) problems.push(`${e.id}: missing or very short summary`);
  if (!e.ideas || e.ideas.length < 2) problems.push(`${e.id}: needs at least two ideas`);
  if (e.eco && !/^[A-E]\d\d$/.test(e.eco)) problems.push(`${e.id}: bad ECO code ${e.eco}`);
}

const leaves = leavesUnder(tree.root);
const shortLeaves = leaves.filter((l) => l.ply < 6);
for (const l of shortLeaves) problems.push(`line ends very early: ${l.id}`);

const comments = [...tree.nodes.values()].filter((n) => n.comment).length;
console.log(`Openings: ${tree.openings.length} named positions (${tree.openings.filter((o) => o.gambit).length} gambits)`);
console.log(`Families: ${new Set(tree.openings.map((o) => o.family)).size}`);
console.log(`Tree: ${tree.nodes.size - 1} moves, ${leaves.length} distinct lines, ${comments} annotated moves`);
console.log(`Deepest line: ${Math.max(...leaves.map((l) => l.ply))} plies`);

if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log('✓ All lines are legal and every opening is documented.');
