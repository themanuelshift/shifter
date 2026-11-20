import { Terrain } from './terrain';

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Wall extends Rect { h: number; kind: 'stick' | 'frame' | 'castle' | 'bucket' }
export interface Goal extends Rect { type: 'fill' | 'clear'; target: number; label: string }

export interface Level {
  id: string;
  title: string;
  blurb: string;
  tier: string;
  needXp: number;
  par: number; // seconds
  spawn: { x: number; z: number; heading: number };
  walls: Wall[];
  goals: Goal[];
  build: (t: Terrain) => void;
}

export const GRID = 128, CELL = 0.1;
const HALF = ((GRID - 1) * CELL) / 2; // 6.35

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

export const LEVELS: Level[] = [
  {
    id: 'road',
    title: 'Make a Road',
    blurb: "Little brother dug a ditch right across the toy car road. Push the big pile in and bridge it.",
    tier: 'Sandbox',
    needXp: 0,
    par: 75,
    spawn: { x: -4.6, z: 1.4, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'fill', x0: -0.5, z0: -1.1, x1: 0.5, z1: 1.1, target: 0.42, label: 'Fill the ditch' }],
    build: t =>
      t.shape((x, z) => {
        let h = 0.45 + noise(x, z);
        if (Math.abs(x) < 0.7) h = 0.12 + Math.abs(x) * 0.25 + noise(x, z) * 0.5;
        h += mound(x, z, -2.6, -0.4, 1.6, 0.9);
        return h;
      }),
  },
  {
    id: 'pool',
    title: 'Dig the Pool',
    blurb: "The action figures want a swimming pool. Dig it out — but that sand mountain will cave in where the popsicle-stick wall ends.",
    tier: 'Sandbox',
    needXp: 40,
    par: 150,
    spawn: { x: -4, z: 3.5, heading: Math.PI / 2 },
    walls: [...frame(), { x0: -1.2, z0: -1.75, x1: 1.6, z1: -1.6, h: 1.1, kind: 'stick' }],
    goals: [{ type: 'clear', x0: -0.6, z0: -1.35, x1: 1.8, z1: 0.3, target: 0.25, label: 'Dig the pool' }],
    build: t =>
      t.shape((x, z) => {
        let h = 0.45 + noise(x, z);
        h += mound(x, z, 0.6, -3.6, 2.6, 1.15) * (z < -1.6 ? 1 : 0.2);
        return h;
      }),
  },
  {
    id: 'castle',
    title: 'Moat Patrol',
    blurb: 'Build a berm in front of the sandcastle before the bucket brigade arrives. Keep the moat dug out too.',
    tier: 'Sandbox',
    needXp: 100,
    par: 180,
    spawn: { x: -4.5, z: -4, heading: Math.PI / 4 },
    walls: [...frame(), { x0: 1.6, z0: 1.6, x1: 2.6, z1: 2.6, h: 1.0, kind: 'castle' },
      { x0: -4.4, z0: 3.6, x1: -3.6, z1: 4.4, h: 0.7, kind: 'bucket' }],
    goals: [
      { type: 'fill', x0: 0.2, z0: -0.4, x1: 3.6, z1: 0.2, target: 0.7, label: 'Build the berm' },
      { type: 'clear', x0: 1.0, z0: 1.0, x1: 3.2, z1: 1.4, target: 0.28, label: 'Dig the moat' },
    ],
    build: t =>
      t.shape((x, z) => {
        let h = 0.4 + noise(x, z);
        h += mound(x, z, -2.2, 1.4, 1.8, 0.8);
        h += mound(x, z, 3.2, -2.4, 1.6, 0.7);
        return h;
      }),
  },
];
