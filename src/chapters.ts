import type { Level } from './levels';

// The toy box: the build-then-test scenes come in chapters, and each chapter hands you a new toy machine.
// A chapter opens once you've cleared most of the one before it.

export interface Chapter { n: number; title: string; icon: string; blurb: string }

export const CHAPTERS: Chapter[] = [
  { n: 1, title: 'The Toy Dozer', icon: '🚜', blurb: 'Push it, pile it, flatten it. Everything starts with a bulldozer and a sandbox.' },
  { n: 2, title: 'The Toy Digger', icon: '🦾', blurb: 'Dig deep, and reach over the fences and toys the dozer can\'t drive past.' },
  { n: 3, title: 'Race Day', icon: '🏁', blurb: 'Lay a slot-car track over the sand, bank its bends, and race Captain Sandy round it.' },
  { n: 4, title: 'Free Play', icon: '🌟', blurb: 'The end of the toy box: the whole sandbox, every tool, and your toys. Build anything and race it.' },
];

/** how many scenes of the previous chapter you need to have cleared to open a chapter */
export const toOpen = (prev: Level[]) => Math.min(3, prev.length);

export function chapterOpen(n: number, levels: Level[], done: (l: Level) => boolean, unlockAll: boolean) {
  if (unlockAll || n <= 1) return true;
  const prev = levels.filter(l => l.toy && (l.chapter ?? 1) === n - 1);
  return prev.filter(done).length >= toOpen(prev);
}
