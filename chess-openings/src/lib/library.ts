import { ENTRIES } from '../data/index';
import { buildTree } from './tree';

/** The opening tree, built once at start-up from the JSON files. */
export const LIBRARY = buildTree(ENTRIES);
