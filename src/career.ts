import type { TierId } from './themes';

// The career: you start out playing in the sandbox and end up running real iron on contract.
// Veterancy (XP, from stars) unlocks stages; money (its name changes as you grow up) buys gear upgrades.
// Each tier ends in a timed boss job (water is coming).

export type StageId = 'play' | 'allowance' | 'neighbourhood' | 'apprentice' | 'bigtime';

export interface Stage {
  id: StageId;
  tier: TierId;
  title: string;
  blurb: string;
  needXp: number;
  /** what money is called at this stage; null = no money yet */
  money: string | null;
  /** multiplier on a job's base pay */
  payScale: number;
}

export const STAGES: Stage[] = [
  { id: 'play', tier: 'Sandbox', title: 'Just Playing', blurb: 'A sandbox, some toys, a whole afternoon.', needXp: 0, money: null, payScale: 0 },
  { id: 'allowance', tier: 'Sandbox', title: 'Allowance', blurb: 'Mum pays pocket money for sandbox chores.', needXp: 60, money: 'Pocket money', payScale: 1 },
  { id: 'neighbourhood', tier: 'Backyard', title: 'Neighbourhood Jobs', blurb: 'Rented compact gear, cash from the neighbours.', needXp: 150, money: 'Odd-job cash', payScale: 4 },
  { id: 'apprentice', tier: 'Job Site', title: 'Apprentice', blurb: 'Real iron. The foreman sets the job and watches every move.', needXp: 300, money: 'Wages', payScale: 10 },
  { id: 'bigtime', tier: 'Job Site', title: 'Operator', blurb: 'Big machines, big contracts, big trouble.', needXp: 400, money: 'Contract pay', payScale: 25 },
];

export const stageOf = (id: StageId) => STAGES.find(s => s.id === id)!;

/** money earned for a job: base pay x stage scale, more stars pay more */
export function payFor(stage: StageId, basePay: number, stars: number) {
  const s = stageOf(stage);
  return Math.round(basePay * s.payScale * (0.6 + 0.2 * stars));
}

export const fmtMoney = (n: number) => '$' + n.toLocaleString('en-US');

/** the gear shop: money buys permanent upgrades for every machine of that kind */
export interface Upgrade { id: 'sticks' | 'blade' | 'grip' | 'turbo' | 'bucket'; name: string; icon: string; desc: string; price: number; stage: StageId }
export const UPGRADES: Upgrade[] = [
  { id: 'sticks', name: 'Extra walls', icon: '🪵', desc: 'Two more retaining walls on every job that has them.', price: 40, stage: 'allowance' },
  { id: 'blade', name: 'Wide blade', icon: '🟧', desc: 'Dozer blade a fifth wider: more sand every push.', price: 150, stage: 'neighbourhood' },
  { id: 'grip', name: 'Grouser tracks', icon: '⛓️', desc: 'Bite into steeper slopes before the tracks spin.', price: 400, stage: 'neighbourhood' },
  { id: 'turbo', name: 'Turbo', icon: '💨', desc: 'Every machine 15% quicker in every gear.', price: 1200, stage: 'apprentice' },
  { id: 'bucket', name: 'Big bucket', icon: '🪣', desc: 'Excavator bucket holds a third more.', price: 2500, stage: 'apprentice' },
];

/** set the machines' multipliers from what's been bought */
export function applyUpgrades(owned: string[], u: { speed: number; blade: number; bucket: number; grip: number }) {
  const has = (id: Upgrade['id']) => owned.includes(id);
  u.blade = has('blade') ? 1.2 : 1;
  u.grip = has('grip') ? 1.25 : 1;
  u.speed = has('turbo') ? 1.15 : 1;
  u.bucket = has('bucket') ? 1.35 : 1;
}
export const extraSticks = (owned: string[], base: number) => base > 0 && owned.includes('sticks') ? base + 2 : base;
