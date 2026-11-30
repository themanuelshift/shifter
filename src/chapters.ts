import type { Level } from './levels';

// The toy box: the build-then-test scenes come in chapters, and each chapter hands you a new toy machine.
// A chapter opens once you've cleared most of the one before it. Each chapter's `ids` is its scenes in order:
// levels.ts lines the toy box up from these lists and sets every scene's chapter from them, so a new scene only
// needs its file in src/scenes and its id here.

export interface Chapter { n: number; title: string; icon: string; blurb: string; ids: string[] }

export const CHAPTERS: Chapter[] = [
  { n: 1, title: 'The Toy Dozer', icon: '🚜', blurb: 'Push it, pile it, flatten it. Wall out the aliens, jump the sleeping dragon, give the mech a flat place to land, stop the cannonballs, and keep your feet out of the lava.',
    ids: ['firstpush', 'aliens', 'truckjump', 'mechdrop', 'cannon', 'siege', 'poolparty', 'lava'] },
  { n: 2, title: 'The Toy Digger', icon: '🦾', blurb: "Dig deep and reach over things: a pit for the T-rex, a moat the army men can't swim, a channel for the pirate ship, and a ditch to put out the dollhouse fire.",
    ids: ['deepend', 'trexpit', 'armymoat', 'pirate', 'veggies'] },
  { n: 3, title: 'Big Adventures', icon: '🌋', blurb: 'The big builds, some with both toys (Tab swaps): a volcano, the high tide, boarding a pirate ship, alien bowling, moving the dollhouse, and the air show to finish.',
    ids: ['volcano', 'hightide', 'climb', 'derby', 'delivery', 'jet'] },
  { n: 4, title: 'Free Play', icon: '🌟', blurb: 'The end of the toy box: the whole sandbox, every tool, and your toys. Build anything, set out your toys, lay a track if you like.',
    ids: ['freeplay'] },
];

/** the toy box in order, every chapter's scenes one after the other */
export const TOY_BOX: string[] = CHAPTERS.flatMap(c => c.ids);

/** how many scenes of the previous chapter you need to have cleared to open a chapter */
export const toOpen = (prev: Level[]) => Math.min(3, prev.length);

export function chapterOpen(n: number, levels: Level[], done: (l: Level) => boolean, unlockAll: boolean) {
  if (unlockAll || n <= 1) return true;
  const prev = levels.filter(l => l.toy && (l.chapter ?? 1) === n - 1);
  return prev.filter(done).length >= toOpen(prev);
}
