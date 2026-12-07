import { buildLibrary } from '../lib/library';
import { ENTRIES, STYLE_TAGS } from './index';

/** The opening library, built (and checked with chess.js) once at startup. */
export const LIB = buildLibrary(ENTRIES, STYLE_TAGS);
