import type { Level, Wall } from './levels';
import type { Terrain } from './terrain';

// Thinking jobs: each one adds a twist on top of push / dig / haul — a cat you mustn't wake, a lawn you
// mustn't dig, a gas line under the pad, a truck that can't climb the bank loaded. Rules live in rules.ts.
// Kept apart from levels.ts so the career/boss work there doesn't collide with these; appended to LEVELS.

const HALF = ((128 - 1) * 0.1) / 2; // 6.35, matches GRID/CELL in levels.ts

const frame = (): Wall[] => {
  const w = 0.25, h = 0.9;
  return [
    { x0: -HALF - 1, z0: -HALF - 1, x1: HALF + 1, z1: -HALF + w, h, kind: 'frame' },
    { x0: -HALF - 1, z0: HALF - w, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
    { x0: -HALF - 1, z0: -HALF - 1, x1: -HALF + w, z1: HALF + 1, h, kind: 'frame' },
    { x0: HALF - w, z0: -HALF - 1, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
  ];
};
const mound = (x: number, z: number, cx: number, cz: number, r: number, hgt: number) => {
  const d = Math.hypot(x - cx, z - cz) / r;
  return d < 1 ? hgt * (1 - d * d) : 0;
};
const noise = (x: number, z: number) =>
  0.02 * Math.sin(x * 3.1 + z * 1.7) + 0.015 * Math.sin(x * 7.3 - z * 5.1) + 0.01 * Math.cos(z * 11.0);
/** a straight popsicle-stick / sleeper / barrier wall from (x0,z0) to (x1,z1), axis-aligned */
const stick = (x0: number, z0: number, x1: number, z1: number, h = 0.7): Wall =>
  ({ x0: Math.min(x0, x1) - 0.05, z0: Math.min(z0, z1) - 0.05, x1: Math.max(x0, x1) + 0.05, z1: Math.max(z0, z1) + 0.05, h, kind: 'stick' });
/** a raised bed: four sleeper walls round a square centred at (cx, cz), inside half-width 0.35 */
const bed = (cx: number, cz: number, r = 0.35, h = 0.66): Wall[] => [
  stick(cx - r, cz - r - 0.05, cx + r, cz - r - 0.05, h), stick(cx - r, cz + r + 0.05, cx + r, cz + r + 0.05, h),
  stick(cx - r - 0.05, cz - r, cx - r - 0.05, cz + r, h), stick(cx + r + 0.05, cz - r, cx + r + 0.05, cz + r, h)];
const flat = (t: Terrain, base = 0.45, f?: (x: number, z: number, h: number) => number) =>
  t.shape((x, z) => { const h = base + noise(x, z); return f ? f(x, z, h) : h; });

export const PUZZLES: Level[] = [
  // ───────────── JUST PLAYING (sandbox) ─────────────
  {
    id: 'catnap',
    stage: 'play', pay: 0,
    title: 'Cat Nap',
    blurb: "The cat's asleep in the middle of the sandbox, right between your sand pile and the ditch. Fill the ditch. Don't touch the cat. Don't bury the cat.",
    tier: 'Sandbox',
    needXp: 20,
    par: 115,
    spawn: { x: -4.6, z: 2.0, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'fill', x0: 2.35, z0: -1.6, x1: 3.05, z1: 1.6, target: 0.42, label: 'Fill the ditch' }],
    rules: [{ type: 'keep', prop: 'cat', x0: -1.0, z0: -0.75, x1: 1.0, z1: 0.75, label: "Don't wake the cat", bury: 12, dig: 0,
      title: 'MRRROWW!', fail: "You woke the cat. It stalks off, deeply offended, and the sandbox is closed for the afternoon. Go <i>around</i> her — and don't let sand pour onto her either." }],
    build: t => flat(t, 0.45, (x, z, h) => {
      if (Math.abs(x - 2.7) < 0.55 && Math.abs(z) < 1.9) h = 0.12 + Math.abs(x - 2.7) * 0.3 + noise(x, z) * 0.4;
      return h + mound(x, z, -3.0, 0, 2.0, 1.0);
    }),
  },
  {
    id: 'pies',
    stage: 'play', pay: 0,
    title: 'Sand Pies',
    blurb: "Your little sister set out a row of sand pies for the action figures' picnic. Knock the big bump flat for the race track — without squashing a single pie.",
    tier: 'Sandbox',
    needXp: 50,
    par: 165,
    spawn: { x: -4.4, z: 0.7, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'clear', x0: -1.1, z0: -2.1, x1: 1.1, z1: 0.1, target: 0.5, label: 'Flatten the bump' }],
    rules: [{ type: 'keep', prop: 'pies', x0: -2.4, z0: 1.5, x1: 2.4, z1: 1.9, label: "Don't squash the pies", bury: 4, dig: 4,
      title: 'SQUASHED!', fail: "That was the chocolate one. Your sister has gone to tell Mum. Push the bump <i>away</i> from the picnic — sand that spills off the blade ends lands on whatever's beside you." }],
    build: t => flat(t, 0.45, (x, z, h) => h + mound(x, z, 0, -1.0, 1.25, 0.42)),
  },
  {
    id: 'catrocks',
    stage: 'play', pay: 0,
    title: 'Pebbles and the Cat',
    blurb: "The cat's sunbathing on the race track and somebody's left rocks all round her. Shove them off the track — but never <i>towards</i> the cat. Some of them you'll have to push the long way round.",
    tier: 'Sandbox',
    needXp: 70,
    par: 85,
    spawn: { x: -4.4, z: -3.6, heading: Math.PI / 4 },
    walls: frame(),
    rocks: [[0.0, 1.35, 0.3], [1.55, 0.0, 0.34], [-1.55, 0.3, 0.26], [0.2, -1.35, 0.36]],
    goals: [{ type: 'rocks', x0: -2.3, z0: -1.9, x1: 2.3, z1: 1.9, target: 0.46, label: 'Clear the race track' }],
    rules: [{ type: 'keep', prop: 'cat', x0: -0.7, z0: -0.45, x1: 0.7, z1: 0.45, label: "Don't wake the cat", bury: 12, dig: 12,
      title: 'MRRROWW!', fail: "Rock, meet cat. Cat, meet rock. She's off over the fence and she's not coming back till dinner. Line up so the rock goes <i>past</i> her, not at her." }],
    build: t => flat(t, 0.45, (x, z, h) => h + mound(x, z, -3.6, 3.4, 1.6, 0.6)),
  },
  // ───────────── POCKET MONEY (sandbox chores) ─────────────
  {
    id: 'twosticks',
    stage: 'allowance', pay: 6,
    title: 'Two Sticks',
    blurb: "Dig a paddling pool for the action figures. The cat's asleep on one side, your sister's pies are on the other, and her sandcastle's over there. Dad could only spare two popsicle sticks — put them where they count.",
    tier: 'Sandbox',
    needXp: 90,
    par: 60,
    sticks: 2, exactSticks: true,
    machine: 'excavator',
    spawn: { x: 1.4, z: 0, heading: -Math.PI / 2 },
    walls: [...frame(), { x0: -2.4, z0: -0.4, x1: -1.6, z1: 0.4, h: 1.0, kind: 'castle' }],
    goals: [{ type: 'clear', x0: -0.5, z0: -0.35, x1: 0.5, z1: 0.35, target: 0.15, label: 'Dig the paddling pool' }],
    rules: [
      { type: 'keep', prop: 'cat', x0: -0.62, z0: 0.45, x1: 0.62, z1: 1.45, label: "Don't wake the cat", bury: 8, dig: 6,
        title: 'MRRROWW!', fail: "The sand under the cat slid into your pool and took her with it. She is not amused. Shore up the side next to her <i>before</i> you dig." },
      { type: 'keep', prop: 'pies', x0: -0.62, z0: -0.67, x1: 0.62, z1: -0.45, label: "Don't squash the pies", bury: 4, dig: 4,
        title: 'SQUASHED!', fail: "The pies slid into the pool. Plant a stick between the pies and the hole before you dig." },
      { type: 'keep', x0: -2.65, z0: -0.65, x1: -1.35, z1: 0.65, label: "Don't undermine the castle", bury: 12, dig: 6,
        title: 'CASTLE COLLAPSE!', fail: "The sand slid out from under your sister's castle. Keep your digging (and your tracks) away from it." },
    ],
    build: t => flat(t, 0.45),
  },
  {
    id: 'righttool',
    stage: 'allowance', pay: 8,
    title: 'The Right Toy',
    blurb: "Two chores: shove the big rocks off the race track, and fill the toy-box planter behind its popsicle-stick fence. You've got a dozer and a digger. Each one is useless at one of the jobs.",
    tier: 'Sandbox',
    needXp: 110,
    par: 105,
    spawn: { x: -4.6, z: -1.7, heading: Math.PI / 2 },
    crew: [
      { kind: 'dozer', x: -4.6, z: -1.7, heading: Math.PI / 2 },
      { kind: 'excavator', x: 1.6, z: 1.75, heading: Math.PI / 2 },
    ],
    walls: [...frame(),
      stick(2.2, 1.2, 3.3, 1.2, 0.75), stick(2.2, 2.3, 3.3, 2.3, 0.75), stick(2.2, 1.2, 2.2, 2.3, 0.75), stick(3.3, 1.2, 3.3, 2.3, 0.75)],
    rocks: [[-2.2, -1.6, 0.4], [-0.6, -2.0, 0.38], [0.6, -1.4, 0.24], [-1.4, -1.1, 0.22]],
    goals: [
      { type: 'rocks', x0: -3.2, z0: -2.6, x1: 1.2, z1: -0.7, target: 0.46, label: 'Clear the race track' },
      { type: 'fill', x0: 2.35, z0: 1.35, x1: 3.15, z1: 2.15, target: 0.6, label: 'Fill the toy-box planter' },
    ],
    build: t => flat(t, 0.45, (x, z, h) => (x > 2.15 && x < 3.35 && z > 1.15 && z < 2.35 ? 0.25 + noise(x, z) * 0.3 : h + mound(x, z, 0.4, 1.1, 1.0, 0.8))),
  },
  {
    id: 'wetpaint',
    stage: 'allowance', pay: 7,
    title: 'Wet Paint',
    blurb: "Dad's just painted a race track right across the sandbox, wall to wall. Nothing drives on it till it's dry. The ditch you've been told to fill is on the other side of it. Your sand isn't.",
    tier: 'Sandbox',
    needXp: 130,
    par: 120,
    spawn: { x: -4.4, z: -3.0, heading: 0 },
    crew: [
      { kind: 'dozer', x: -4.4, z: -3.0, heading: 0 },
      { kind: 'excavator', x: -1.6, z: -1.6, heading: 0 },
    ],
    walls: frame(),
    goals: [{ type: 'fill', x0: -1.4, z0: 0.45, x1: 1.4, z1: 0.85, target: 0.42, label: 'Fill the ditch' }],
    rules: [{ type: 'keep', prop: 'paint', x0: -6.2, z0: -0.25, x1: 6.2, z1: 0.25, label: 'Wet paint — keep off', bury: 10, dig: 10,
      title: 'TYRE TRACKS!', fail: "There are toy-sized tyre tracks right through Dad's fresh paint. Nothing crosses it — but an excavator's arm reaches a long way…" }],
    build: t => flat(t, 0.45, (x, z, h) => {
      if (z > 0.35 && z < 0.95 && Math.abs(x) < 1.5) h = 0.15 + Math.abs(z - 0.65) * 0.5 + noise(x, z) * 0.4;
      return h + mound(x, z, -1.2, -3.1, 1.5, 0.7);
    }),
  },
  // ───────────── NEIGHBOURHOOD JOBS (backyard) ─────────────
  {
    id: 'lawn',
    stage: 'neighbourhood', pay: 45,
    title: "Don't Dig the Lawn",
    blurb: "Mr Okafor wants the dip by his patio filled level. Use the old dirt heap by the shed — <b>only</b> the heap. Every other blade of grass in this yard is his pride and joy.",
    tier: 'Backyard',
    needXp: 170,
    par: 270,
    spawn: { x: -4.8, z: -2.4, heading: Math.PI / 2 },
    crew: [{ kind: 'dozer', x: -4.8, z: -2.4, heading: Math.PI / 2 }],
    walls: frame(),
    goals: [{ type: 'fill', x0: 1.0, z0: -0.8, x1: 2.6, z1: 0.8, target: 0.44, label: 'Fill the dip' }],
    rules: [{ type: 'borrow', x0: -4.3, z0: -1.9, x1: -0.9, z1: 1.9, label: 'Only dig the heap', dig: 60,
      title: 'THE LAWN!', fail: "You scalped Mr Okafor's lawn. He's out there with a ruler. Cut with the blade down on the heap, then let the blade <i>float</i> (no cut, no lift) as you push across the grass." }],
    build: t => flat(t, 0.44, (x, z, h) => h + mound(x, z, -2.6, 0, 1.55, 0.45) - mound(x, z, 1.8, 0, 1.2, 0.3)),
  },
  {
    id: 'roses',
    stage: 'neighbourhood', pay: 55,
    title: "Mrs Pike's Roses",
    blurb: "Dig Mrs Pike a little pond and put the dirt in her new raised bed — on the far side of her prize roses. There's one spot the digger reaches both from. And one sleeper to keep the roses out of the pond.",
    tier: 'Backyard',
    needXp: 200,
    par: 50,
    sticks: 1, exactSticks: true,
    spawn: { x: 3.8, z: -2.6, heading: -Math.PI / 4 },
    crew: [{ kind: 'excavator', x: 3.8, z: -2.6, heading: -Math.PI / 4 }],
    walls: [...frame(),
      { x0: 0.35, z0: 0.45, x1: 1.35, z1: 0.55, h: 0.65, kind: 'stick' },
      { x0: 0.35, z0: 1.3, x1: 1.35, z1: 1.4, h: 0.65, kind: 'stick' },
      { x0: 0.35, z0: 0.45, x1: 0.45, z1: 1.4, h: 0.65, kind: 'stick' },
      { x0: 1.25, z0: 0.45, x1: 1.35, z1: 1.4, h: 0.65, kind: 'stick' }],
    goals: [
      { type: 'clear', x0: 0.5, z0: -1.25, x1: 1.2, z1: -0.6, target: 0.18, label: 'Dig the pond' },
      { type: 'fill', x0: 0.5, z0: 0.6, x1: 1.2, z1: 1.25, target: 0.6, label: 'Fill the raised bed' },
    ],
    rules: [
      { type: 'keep', prop: 'roses', x0: -2.2, z0: -0.45, x1: 1.0, z1: 0.3, label: "Mind the roses", bury: 6, dig: 6,
        title: 'THE ROSES!', fail: "Mrs Pike's prize roses are in your pond. Put the sleeper between them and the hole <i>before</i> you dig." },
      { type: 'borrow', x0: 0.5, z0: -1.25, x1: 1.2, z1: -0.6, label: 'No mess on the lawn', dig: 30, bury: 30,
        title: 'MUD ON THE LAWN!', fail: "Mrs Pike wanted the dirt in the raised bed, not all over her lawn." },
    ],
    build: t => flat(t, 0.44, (x, z, h) => (x > 0.4 && x < 1.3 && z > 0.5 && z < 1.35 ? 0.26 + noise(x, z) * 0.3 : h)),
  },
  {
    id: 'footbridge',
    stage: 'neighbourhood', pay: 50,
    title: 'The Footbridge',
    blurb: "The new veggie bed is across the drain, and the only way over is Mr Okafor's little timber footbridge. \"It'll take a wheelbarrow,\" he says. \"It will <i>not</i> take a digger.\" So what can cross it?",
    tier: 'Backyard',
    needXp: 185,
    par: 195,
    spawn: { x: -1.6, z: -1.2, heading: Math.PI / 2 },
    crew: [
      { kind: 'excavator', x: -1.6, z: -1.2, heading: Math.PI / 2 },
      { kind: 'truck', x: -0.4, z: -4.2, heading: Math.PI / 2 },
      { kind: 'wagon', x: -0.4, z: -2.4, heading: 0 },
    ],
    walls: [...frame(),
      // the drain: two concrete sides, closed off either side of the footbridge
      { x0: 1.25, z0: -6.4, x1: 1.35, z1: -0.65, h: 0.5, kind: 'stick' }, { x0: 1.25, z0: 0.65, x1: 1.35, z1: 6.4, h: 0.5, kind: 'stick' },
      { x0: 1.85, z0: -6.4, x1: 1.95, z1: -0.65, h: 0.5, kind: 'stick' }, { x0: 1.85, z0: 0.65, x1: 1.95, z1: 6.4, h: 0.5, kind: 'stick' },
      { x0: 1.25, z0: -0.75, x1: 1.95, z1: -0.65, h: 0.5, kind: 'stick' }, { x0: 1.25, z0: 0.65, x1: 1.95, z1: 0.75, h: 0.5, kind: 'stick' },
      // the bed, open on the drain side so a hauler can back up to it
      { x0: 3.8, z0: -0.65, x1: 5.1, z1: -0.55, h: 0.65, kind: 'stick' },
      { x0: 3.8, z0: 0.55, x1: 5.1, z1: 0.65, h: 0.65, kind: 'stick' },
      { x0: 5.0, z0: -0.65, x1: 5.1, z1: 0.65, h: 0.65, kind: 'stick' }],
    goals: [{ type: 'fill', x0: 4.0, z0: -0.45, x1: 4.9, z1: 0.45, target: 0.6, label: 'Fill the veggie bed' }],
    rules: [{ type: 'keep', prop: 'bridge', x0: 1.2, z0: -0.6, x1: 2.0, z1: 0.6, label: 'Footbridge: light loads only', allow: ['wagon', 'skid'], bury: 0, dig: 0,
      title: 'CRACK!', fail: "That's Mr Okafor's footbridge in the drain, and a very heavy machine sitting on top of it. Only something wheelbarrow-sized goes over that bridge." }],
    build: t => flat(t, 0.44, (x, z, h) => {
      if (x > 1.3 && x < 1.9 && Math.abs(z) > 0.6) return 0.12 + noise(x, z) * 0.3;
      return x > 3.85 && x < 5.0 && z > -0.6 && z < 0.6 ? 0.3 + noise(x, z) * 0.3 : h + mound(x, z, -3.4, -1.0, 1.6, 0.8);
    }),
  },
  {
    id: 'threebeds',
    stage: 'neighbourhood', pay: 55,
    title: 'Three Beds, One Heap',
    blurb: "The Nguyens bought exactly one heap of topsoil for their three new garden beds. Fill all three. Not a bucket more in one than it needs — and don't go digging up their lawn when you run short.",
    tier: 'Backyard',
    needXp: 215,
    par: 140,
    spawn: { x: 0, z: 0, heading: -Math.PI / 2 },
    crew: [{ kind: 'excavator', x: 0, z: 0, heading: -Math.PI / 2 }],
    walls: [...frame(),
      ...bed(1.45, 0), ...bed(0, 1.45), ...bed(0, -1.45)],
    goals: [
      { type: 'fill', x0: 1.15, z0: -0.3, x1: 1.75, z1: 0.3, target: 0.62, label: 'Fill the east bed' },
      { type: 'fill', x0: -0.3, z0: 1.15, x1: 0.3, z1: 1.75, target: 0.62, label: 'Fill the north bed' },
      { type: 'fill', x0: -0.3, z0: -1.75, x1: 0.3, z1: -1.15, target: 0.62, label: 'Fill the south bed' },
    ],
    rules: [{ type: 'borrow', x0: -2.5, z0: -0.9, x1: -0.7, z1: 0.9, label: 'Only use the topsoil heap', dig: 40, floor: 0.36,
      title: 'THE LAWN!', fail: "You ran out of topsoil and started on the lawn. Mrs Nguyen saw. Share the heap out more carefully — a full bed doesn't need a mountain on top." }],
    build: t => flat(t, 0.44, (x, z, h) => {
      for (const [cx, cz] of [[1.45, 0], [0, 1.45], [0, -1.45]]) if (Math.abs(x - cx) < 0.4 && Math.abs(z - cz) < 0.4) return 0.3 + noise(x, z) * 0.3;
      return h + mound(x, z, -1.6, 0, 0.85, 0.6);
    }),
  },
  // ───────────── APPRENTICE (job site) ─────────────
  {
    id: 'gasline',
    stage: 'apprentice', pay: 160,
    title: 'Mind the Gas Line',
    blurb: "Foreman: \"Knock that hump down to grade. See the yellow paint? Gas main, and it's shallow. Put a cutting blade over it and you're done here.\"",
    tier: 'Job Site',
    needXp: 320,
    par: 235,
    spawn: { x: -4.6, z: -3.2, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'clear', x0: -1.2, z0: -0.9, x1: 1.2, z1: 1.1, target: 0.47, label: 'Cut the pad to grade' }],
    rules: [{ type: 'keep', prop: 'gas', x0: -6.1, z0: 0.3, x1: 6.1, z1: 0.5, label: 'Gas main', drive: true, bury: 0, dig: 0, floor: 0.33,
      title: 'GAS STRIKE!', fail: "The blade caught the gas main. The street's evacuated and the foreman isn't speaking to you. Over a marked service, never cut — let the blade float and shave it down to grade." }],
    build: t => flat(t, 0.46, (x, z, h) => h + mound(x, z, 0, 0.2, 1.6, 0.24)),
  },
  {
    id: 'livewires',
    stage: 'apprentice', pay: 180,
    title: 'Live Wires',
    blurb: "Foreman: \"Dig the footing, and the spoil goes on the berm over there. Those are live 11 kV lines across the middle of the site. Nothing goes up under them — not your boom, not a tipping bed. Nothing.\"",
    tier: 'Job Site',
    needXp: 350,
    par: 205,
    spawn: { x: 0, z: -2.6, heading: 0 },
    crew: [
      { kind: 'excavator', x: 0, z: -2.6, heading: 0 },
      { kind: 'truck', x: 1.6, z: -2.4, heading: 0 },
    ],
    walls: frame(),
    goals: [
      { type: 'clear', x0: -0.6, z0: -1.6, x1: 0.6, z1: -0.9, target: 0.2, label: 'Dig the footing' },
      { type: 'fill', x0: -0.4, z0: 1.75, x1: 0.4, z1: 2.45, target: 0.66, label: 'Build the spoil berm' },
    ],
    rules: [{ type: 'overhead', x0: -6.2, z0: -0.35, x1: 6.2, z1: 0.35, label: 'Clear of the power lines',
      title: 'FLASHOVER!', fail: "The power arced to your machine. Everyone's fine — this time — but the job's shut down and the foreman has your ticket. Under live lines: boom down, bed down, and turn round <i>before</i> you tip." }],
    build: t => flat(t, 0.46),
  },
  {
    id: 'pegs',
    stage: 'apprentice', pay: 170,
    title: 'Survey Pegs',
    blurb: "Foreman: \"Build the slab pad up from the stockpile. The surveyor's pegs mark the corners — and that one in the middle of the west side. Knock one and she comes back out to re-peg the lot, and that's coming out of your pay.\"",
    tier: 'Job Site',
    needXp: 335,
    par: 200,
    spawn: { x: -5.3, z: 2.6, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'fill', x0: -1.2, z0: -1.0, x1: 1.2, z1: 1.0, target: 0.56, label: 'Build up the pad' }],
    rules: [{ type: 'keep', prop: 'pegs', x0: -1.53, z0: -1.33, x1: 1.53, z1: 1.33, label: 'Mind the survey pegs', bury: 6, dig: 0,
      areas: [[-1.45, -1.25], [1.45, -1.25], [-1.45, 1.25], [1.45, 1.25], [-1.45, 0]].map(([x, z]) => ({ x0: x - 0.08, z0: z - 0.08, x1: x + 0.08, z1: z + 0.08 })),
      title: 'PEG DOWN!', fail: "You've flattened a survey peg. The surveyor's on her way back out, the slab's a day late, and the foreman's docking your wages. Plan your pushes so the blade never comes near one." }],
    build: t => flat(t, 0.46, (x, z, h) => h + mound(x, z, -4.0, 0, 1.6, 0.85)),
  },
  // ───────────── OPERATOR (big contracts) ─────────────
  {
    id: 'haulramp',
    stage: 'bigtime', pay: 320,
    title: 'Haul Ramp',
    blurb: "The foundation pad is up on the bench, the fill is down here, and the only way up is that slip of dirt through the gap in the wall. An empty truck will make it. A loaded one won't — not up that.",
    tier: 'Job Site',
    needXp: 420,
    par: 285,
    spawn: { x: -1.6, z: -5.0, heading: Math.PI / 2 },
    crew: [
      { kind: 'dozer', x: -1.6, z: -5.0, heading: Math.PI / 2 },
      { kind: 'excavator', x: 2.3, z: -2.6, heading: -Math.PI / 2 },
      { kind: 'truck', x: 3.7, z: -2.3, heading: 0 },
    ],
    walls: [...frame(),
      { x0: -6.4, z0: 1.55, x1: -0.9, z1: 1.65, h: 1.2, kind: 'stick' },
      { x0: 0.9, z0: 1.55, x1: 6.4, z1: 1.65, h: 1.2, kind: 'stick' }],
    goals: [{ type: 'fill', x0: -0.6, z0: 3.4, x1: 0.6, z1: 4.2, target: 1.15, label: 'Fill the foundation pad' }],
    rules: [
      { type: 'keep', x0: -6.2, z0: 2.6, x1: 6.2, z1: 6.2, label: 'Leave the bench alone', drive: true, bury: 0, dig: 40,
        areas: [{ x0: -6.2, z0: 2.6, x1: -1.1, z1: 6.2 }, { x0: 1.1, z0: 2.6, x1: 6.2, z1: 6.2 }, { x0: -1.1, z0: 4.7, x1: 1.1, z1: 6.2 }],
        title: 'NOT THE BENCH!', fail: "That bench was trimmed to grade yesterday and you've just cut into it. The fill comes from the stockpile down below — haul it up." },
    ],
    build: t => t.shape((x, z) => {
      if (z > 1.6) return (x > -0.75 && x < 0.75 && z > 3.3 && z < 4.3 ? 0.93 : 1.15) + noise(x, z) * 0.5;
      return 0.46 + noise(x, z) + mound(x, z, 0, -2.6, 1.7, 0.9);
    }),
  },
  {
    id: 'twoservices',
    stage: 'bigtime', pay: 300,
    title: 'Two Services',
    blurb: "Lift pit for the new pump station, dug deep, squeezed between the water main and the gas main. The locator says: water's close but deep, gas is further off but shallow. You've got one barrier. One.",
    tier: 'Job Site',
    needXp: 440,
    par: 115,
    sticks: 1, exactSticks: true,
    machine: 'excavator',
    spawn: { x: 1.9, z: 0, heading: -Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'clear', x0: -0.55, z0: -0.4, x1: 0.55, z1: 0.4, target: 0.1, label: 'Dig the pit' }],
    rules: [
      { type: 'keep', prop: 'water', x0: -6.2, z0: -0.75, x1: 6.2, z1: -0.6, label: 'Water main (deep)', drive: true, bury: 0, dig: 0, floor: 0.2,
        title: 'BURST MAIN!', fail: "You've undermined the water main and it's let go. The pit's a pond and the street's dry. (It was the deep one — so how did it get exposed?)" },
      { type: 'keep', prop: 'gas', x0: -6.2, z0: 0.65, x1: 6.2, z1: 0.8, label: 'Gas main (shallow)', drive: true, bury: 0, dig: 0, floor: 0.36,
        title: 'GAS LEAK!', fail: "The side of the pit slumped away and took the gas main's cover with it. A shallow service doesn't have to be close to be in danger — it's how far the slump reaches <i>down</i> to it." },
    ],
    build: t => flat(t, 0.46),
  },
  {
    id: 'wholesite',
    stage: 'bigtime', pay: 400,
    title: 'The Whole Site',
    blurb: "Your own contract. Cut the slab pad, and truck the spoil out to the berm across the site. Heritage oak on the east side, live lines across the middle, and the council inspector is watching from the gate. Whole crew. No excuses.",
    tier: 'Job Site',
    needXp: 470,
    par: 345,
    spawn: { x: 0.4, z: -3.9, heading: -Math.PI / 2 },
    crew: [
      { kind: 'dozer', x: 0.4, z: -3.9, heading: -Math.PI / 2 },
      { kind: 'excavator', x: -3.7, z: 0.4, heading: Math.PI },
      { kind: 'truck', x: -5.15, z: -0.95, heading: Math.PI },
    ],
    walls: frame(),
    goals: [
      { type: 'clear', x0: -2.1, z0: -2.6, x1: -0.1, z1: -0.9, target: 0.5, label: 'Cut the slab pad' },
      { type: 'fill', x0: -1.4, z0: 2.7, x1: -0.6, z1: 3.4, target: 0.68, label: 'Build the spoil berm' },
    ],
    rules: [
      { type: 'keep', prop: 'tree', x0: 1.3, z0: -2.9, x1: 2.9, z1: -1.3, label: 'Heritage oak', bury: 6, dig: 6,
        title: 'THE OAK!', fail: "You've been inside the oak's protection zone. That's a council fine, a stop-work notice, and an arborist's report — on your contract. Push the spoil <i>away</i> from the tree." },
      { type: 'overhead', x0: -6.2, z0: 0.6, x1: 6.2, z1: 1.2, label: 'Clear of the power lines',
        title: 'FLASHOVER!', fail: "Something went up under the live lines. Boom down, bed down — and only tip once you've turned round on the far side." },
    ],
    build: t => flat(t, 0.46, (x, z, h) => h + mound(x, z, -1.0, -1.75, 1.7, 0.32)),
  },
];

/** slot the thinking jobs into the career: each one goes after the last regular job of its stage,
 *  ahead of that stage's boss (so "Next job" walks you through them before the water comes) */
export function slotPuzzles(levels: Level[]) {
  for (const p of PUZZLES) {
    const boss = levels.findIndex(l => l.stage === p.stage && l.boss);
    let at = boss;
    if (at < 0) { at = levels.length; for (let i = levels.length - 1; i >= 0; i--) if (levels[i].stage === p.stage) { at = i + 1; break; } }
    levels.splice(at, 0, p);
  }
}
