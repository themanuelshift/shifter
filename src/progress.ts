// Veterancy (XP) + Hi-Vis Patches (achievements). Both gate unlocks.

export interface Save {
  xp: number;
  /** per scene: best stars and time, and (Race Day) whether you've beaten Captain Sandy there */
  levels: Record<string, { stars: number; best: number; bonus?: boolean }>;
  patches: string[];
  /** Dozer Guidebook pages found (guidebook.ts) */
  guide?: string[];
  unlockAll?: boolean;
  /** money in the bank (career.ts) */
  cash?: number;
  /** gear upgrades bought */
  upgrades?: string[];
  /** the Toy Shelf car you race with (shelf.ts) */
  car?: string;
  /** the Toy Shelf record the toy box plays (shelf.ts, music.ts) */
  record?: string;
  /** the credits have rolled by themselves once (after clearing the whole toy box) */
  credits?: boolean;
}

export const PATCHES: Record<string, { name: string; desc: string; icon: string }> = {
  first_push: { name: 'First Push', desc: 'Finish your first job.', icon: '🦺' },
  low_slow: { name: 'Low & Slow', desc: 'Win a job without leaving 1st gear.', icon: '🐢' },
  gear_jammer: { name: 'Gear Jammer', desc: 'Use all three gears in one job.', icon: '⚙️' },
  dug_out: { name: 'Dug Out', desc: 'Get half-buried and drive out anyway.', icon: '😅' },
  three_star: { name: 'Gold Star Kid', desc: 'Earn 3 stars on any job.', icon: '⭐' },
  swamped: { name: 'Swamped', desc: 'Get completely buried. It happens.', icon: '🏖️' },
  paleontologist: { name: 'Paleontologist', desc: 'Dig up the T-rex.', icon: '🦖' },
  over_wall: { name: 'Over the Wall', desc: 'Fill the castle courtyard.', icon: '🏰' },
  nose_dive: { name: 'Nose Dive', desc: 'Tip the skid steer onto its bucket. Classic.', icon: '🙃' },
  wrecked: { name: 'Insurance Claim', desc: 'Roll a machine or get hit by a boulder on the job site.', icon: '🚑' },
  teamwork: { name: 'Teamwork', desc: 'Load a hauler with another machine and tip it out.', icon: '🤝' },
  rock_mover: { name: 'Rock Mover', desc: 'Clear every rock off a job.', icon: '🪨' },
  engineer: { name: 'Civil Engineer', desc: 'Finish a job with a stick wall you planted.', icon: '🪵' },
};

const KEY = 'shifter-save-v1';

export function load(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '');
    if (s && typeof s.xp === 'number') {
      // Dolls' Pool Party used to share the id 'pool' with the grown-up Dig the Pool, so an old save's 'pool'
      // entry could be either: it counted for both then, so it still does
      if (s.levels?.pool && !s.levels.poolparty) s.levels.poolparty = { ...s.levels.pool };
      return s;
    }
  } catch { /* fresh save */ }
  return { xp: 0, levels: {}, patches: [] };
}

export function store(s: Save) { localStorage.setItem(KEY, JSON.stringify(s)); }

export function award(s: Save, id: string): boolean {
  if (s.patches.includes(id)) return false;
  s.patches.push(id);
  return true;
}
