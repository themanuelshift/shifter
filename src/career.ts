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
