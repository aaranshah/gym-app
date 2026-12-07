import { Chess, type Square } from 'chess.js';
import { isAncestor, leavesUnder, sideToMove, type Color, type TreeNode } from './tree';

export type Mode = 'learn' | 'drill';

export interface TrainerConfig {
  /** The named position (or any node) being trained. Moves before it are forced. */
  target: TreeNode;
  color: Color;
  mode: Mode;
  /** Weight the bot's choices by popularity (otherwise uniform). */
  weighted: boolean;
  /** Leaf ids already seen this sitting; the bot steers towards other lines when `preferNew` is set. */
  seenLeaves?: Set<string>;
  preferNew?: boolean;
  random?: () => number;
}

export type Status = 'user' | 'bot' | 'wrong' | 'ended';

export interface WrongMove {
  from: string;
  to: string;
  san: string;
  fen: string;
  book: TreeNode[];
}

export type MoveResult =
  | { kind: 'book'; node: TreeNode }
  | { kind: 'wrong'; wrong: WrongMove }
  | { kind: 'illegal' };

/**
 * One practice run through a line. The trainer walks the opening tree:
 * - before the target node only the moves leading to it count as book;
 * - inside the target's subtree every branch is book, and the bot picks among them.
 */
export class Trainer {
  readonly config: TrainerConfig;
  /** Nodes played so far (excluding the root). */
  history: TreeNode[] = [];
  status: Status = 'user';
  wrong: WrongMove | null = null;
  /** The book move suggested for the current user turn (shown in Learn mode, used for hints). */
  suggestion: TreeNode | null = null;
  hintLevel = 0;
  correct = 0;
  mistakes = 0;
  hints = 0;
  /** Positions (node ids, user to move) where the user went wrong. */
  mistakeNodes = new Set<string>();
  /** Positions where the user needed a hint (or was shown the move). */
  assistedNodes = new Set<string>();
  /** Whether the current user turn has already been spoiled by a mistake or hint. */
  private turnTainted = false;
  private rand: () => number;

  constructor(readonly root: TreeNode, config: TrainerConfig) {
    this.config = config;
    this.rand = config.random ?? Math.random;
    this.refresh();
  }

  get current(): TreeNode {
    return this.history[this.history.length - 1] ?? this.root;
  }

  get turn(): Color {
    return sideToMove(this.current);
  }

  get isUserTurn(): boolean {
    return this.status === 'user';
  }

  /** Book continuations from a node, respecting the forced path to the target. */
  bookMoves(node: TreeNode = this.current): TreeNode[] {
    const target = this.config.target;
    if (node !== target && isAncestor(node, target)) {
      const next = node.children.find((c) => isAncestor(c, target));
      return next ? [next] : [];
    }
    return node.children;
  }

  private weightOf(n: TreeNode): number {
    const base = this.config.weighted ? Math.max(n.weight, 0.01) : 1;
    if (this.config.preferNew && this.config.seenLeaves) {
      const fresh = leavesUnder(n).some((l) => !this.config.seenLeaves!.has(l.id));
      return fresh ? base : base * 0.0001;
    }
    return base;
  }

  /** Weighted random choice among book moves. */
  pick(options: TreeNode[]): TreeNode {
    if (options.length === 1) return options[0];
    const weights = options.map((o) => this.weightOf(o));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rand() * total;
    for (let i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) return options[i];
    }
    return options[options.length - 1];
  }

  /** Recompute status after any change. */
  private refresh() {
    this.wrong = null;
    this.hintLevel = 0;
    this.turnTainted = false;
    const options = this.bookMoves();
    if (!options.length) {
      this.status = 'ended';
      this.suggestion = null;
      return;
    }
    if (this.turn === this.config.color) {
      this.status = 'user';
      this.suggestion = this.pick(options);
    } else {
      this.status = 'bot';
      this.suggestion = null;
    }
  }

  /** Play the bot's move. Returns the node played, or null if it isn't the bot's turn. */
  botMove(): TreeNode | null {
    if (this.status !== 'bot') return null;
    const node = this.pick(this.bookMoves());
    this.history.push(node);
    this.refresh();
    return node;
  }

  /** Try a user move given as squares. */
  userMove(from: string, to: string, promotion?: string): MoveResult {
    if (this.status !== 'user') return { kind: 'illegal' };
    const options = this.bookMoves();
    const hit = options.find((n) => n.from === from && n.to === to && (!promotion || n.san.includes(`=${promotion.toUpperCase()}`)))
      ?? options.find((n) => n.from === from && n.to === to);
    if (hit) {
      if (!this.turnTainted) this.correct++;
      this.history.push(hit);
      this.refresh();
      return { kind: 'book', node: hit };
    }
    const chess = new Chess(this.current.fen);
    let mv;
    try {
      mv = chess.move({ from: from as Square, to: to as Square, promotion: promotion ?? 'q' });
    } catch {
      mv = null;
    }
    if (!mv) return { kind: 'illegal' };
    this.mistakes++;
    this.turnTainted = true;
    this.mistakeNodes.add(this.current.id);
    this.status = 'wrong';
    this.wrong = { from, to, san: mv.san, fen: chess.fen(), book: options };
    return { kind: 'wrong', wrong: this.wrong };
  }

  /** Take back a wrong move so the user can try again. */
  retry() {
    if (this.status !== 'wrong') return;
    this.wrong = null;
    this.status = 'user';
  }

  /** After a mistake, play the book move for the user. */
  playBookMove(): TreeNode | null {
    if (this.status !== 'wrong' && this.status !== 'user') return null;
    const options = this.bookMoves();
    if (!options.length) return null;
    const node = this.suggestion && options.includes(this.suggestion) ? this.suggestion : options[0];
    if (this.status === 'user') this.assistedNodes.add(this.current.id);
    this.history.push(node);
    this.refresh();
    return node;
  }

  /** Hint: first reveal the piece, then the target square. */
  hint(): number {
    if (this.status !== 'user' || !this.suggestion) return 0;
    if (this.hintLevel < 2) {
      this.hintLevel++;
      if (!this.turnTainted) this.hints++;
      this.turnTainted = true;
      this.assistedNodes.add(this.current.id);
    }
    return this.hintLevel;
  }

  /** Undo back to the user's previous turn. */
  undo(): boolean {
    if (!this.history.length) return false;
    if (this.status === 'wrong') {
      this.retry();
      return true;
    }
    // Remove moves until it's the user's turn at an earlier position.
    do {
      this.history.pop();
    } while (this.history.length && sideToMove(this.current) !== this.config.color);
    this.refresh();
    return true;
  }

  get ended(): boolean {
    return this.status === 'ended';
  }

  /** Accuracy for this run: book moves found without help, over user moves. */
  get accuracy(): number | null {
    const total = this.correct + this.mistakeOrHintTurns;
    return total ? this.correct / total : null;
  }

  private get mistakeOrHintTurns(): number {
    const userMoves = this.history.filter((n) => sideToMove(n.parent!) === this.config.color).length;
    return Math.max(0, userMoves - this.correct);
  }

  get userMoveCount(): number {
    return this.history.filter((n) => sideToMove(n.parent!) === this.config.color).length;
  }
}
