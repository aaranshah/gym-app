import type { Entry, Tag } from '../lib/library';
import structure from './openings/structure.json';
import openGames from './openings/open-games.json';
import sicilian from './openings/sicilian.json';
import frenchCaro from './openings/french-caro-kann.json';
import semiOpen from './openings/semi-open.json';
import queensPawn from './openings/queens-pawn.json';
import indian from './openings/indian.json';
import flank from './openings/flank.json';
import additions from './openings/additions.json';

/** Every opening file. To add openings, edit a JSON file here or add a new one to this list. */
export const ENTRIES: Entry[] = [
  ...structure,
  ...openGames,
  ...sicilian,
  ...frenchCaro,
  ...semiOpen,
  ...queensPawn,
  ...indian,
  ...flank,
  ...additions,
] as Entry[];

/**
 * Character tags for openings that don't set `tags` themselves. Matched by id prefix.
 * "gambit" comes from the entry's gambit flag, and "main line"/"sideline" from popularity.
 */
export const STYLE_TAGS: [prefix: string, tags: Tag[]][] = [
  ['najdorf', ['sharp']], ['dragon', ['sharp']], ['accelerated-dragon', ['sharp']], ['sveshnikov', ['sharp']],
  ['smith-morra', ['sharp']], ['kings-gambit', ['sharp']], ['kga', ['sharp']], ['muzio', ['sharp']], ['falkbeer', ['sharp']],
  ['fried-liver', ['sharp']], ['traxler', ['sharp']], ['evans', ['sharp']], ['ruy-marshall', ['sharp']], ['ruy-schliemann', ['sharp']],
  ['scotch-gambit', ['sharp']], ['vienna-gambit', ['sharp']], ['danish', ['sharp']], ['latvian', ['sharp']], ['elephant-gambit', ['sharp']],
  ['benko', ['sharp']], ['budapest', ['sharp']], ['albin', ['sharp']], ['blackmar', ['sharp']], ['staunton', ['sharp']], ['froms', ['sharp']],
  ['kid', ['sharp']], ['kings-indian', ['sharp']], ['benoni', ['sharp']], ['dutch-leningrad', ['sharp']], ['botvinnik', ['sharp']],
  ['alekhine-four-pawns', ['sharp']], ['pirc-austrian', ['sharp']], ['milner-barry', ['sharp']], ['french-winawer', ['sharp']],
  ['two-knights-ng5', ['sharp']], ['grunfeld', ['sharp']], ['jobava', ['sharp']],
  ['london', ['positional']], ['catalan', ['positional']], ['qgd', ['positional']], ['slav', ['positional']], ['semi-slav', ['positional']],
  ['caro', ['positional']], ['english', ['positional']], ['reti', ['positional']], ['kia', ['positional']], ['queens-indian', ['positional']],
  ['nimzo', ['positional']], ['bogo', ['positional']], ['ruy-closed', ['positional']], ['ruy-breyer', ['positional']],
  ['ruy-zaitsev', ['positional']], ['ruy-chigorin', ['positional']], ['ruy-berlin', ['positional']], ['ruy-exchange', ['positional']],
  ['giuoco-pianissimo', ['positional']], ['petrov', ['positional']], ['french-exchange', ['positional']], ['qga', ['positional']],
  ['larsen', ['positional']], ['dutch-stonewall', ['positional']], ['french-rubinstein', ['positional']], ['scandinavian', ['positional']],
];
