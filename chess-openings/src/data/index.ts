import type { OpeningEntry } from '../lib/tree';
import structure from './openings/structure.json';
import openGames from './openings/open-games.json';
import sicilian from './openings/sicilian.json';
import frenchCaro from './openings/french-caro-kann.json';
import semiOpen from './openings/semi-open.json';
import queensPawn from './openings/queens-pawn.json';
import indian from './openings/indian.json';
import flank from './openings/flank.json';

/** Every opening file. To add openings, edit a JSON file here or add a new one to this list. */
export const ENTRIES: OpeningEntry[] = [
  ...structure,
  ...openGames,
  ...sicilian,
  ...frenchCaro,
  ...semiOpen,
  ...queensPawn,
  ...indian,
  ...flank,
] as OpeningEntry[];
