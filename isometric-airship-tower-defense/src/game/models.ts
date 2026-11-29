import { Model, box, prism, tube, ellipsoid, poly, merge, shift, mirrorY } from "./gfx";
import { V3, hex } from "./util";
import { ACCENTS } from "./data";

export const C = {
  steel: hex("#8b97a8"), steel2: hex("#aab4c2"), dark: hex("#465162"), darker: hex("#2d3441"), navy: hex("#2c4570"), navy2: hex("#355584"),
  brass: hex("#d8a548"), copper: hex("#b8683c"), cream: hex("#eadcb8"), red: hex("#c6443c"), glass: hex("#9be4ff"),
  wood: hex("#a97c4c"), wood2: hex("#8a6038"), black: hex("#1b1e26"), gold: hex("#ffd24a"), green: hex("#5fe38c"),
  eDark: hex("#3c4252"), eRed: hex("#b93a38"), eMid: hex("#555d70"), white: hex("#f2f5f8"), orange: hex("#ff9a3c"), cyan: hex("#59e0ff"), brick: hex("#9c5a45"),
};
const sc = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

export interface Rot {
  x: number;
  y: number;
  z: number;
  r: number;
  b: number;
}
export interface BuildingArt {
  base: Model;
  head?: Model;
  barrel?: Model;
  pivot: [number, number, number];
  pitch?: number;
  muzzle: number;
  recoil: number;
  rotors?: Rot[];
  top: number;
  smoke?: [number, number, number];
}

function plinth(acc: V3, w = 34, lvl = 1): Model {
  const m = merge(
    box(0, 0, 0, w, w, 4, C.dark, { top: C.darker }),
    box(0, 0, 4, w - 6, w - 6, 1.6, acc),
    // corner bolts
    box(w / 2 - 3, w / 2 - 3, 4, 3, 3, 2, C.steel),
    box(-w / 2 + 3, w / 2 - 3, 4, 3, 3, 2, C.steel),
    box(w / 2 - 3, -w / 2 + 3, 4, 3, 3, 2, C.steel),
    box(-w / 2 + 3, -w / 2 + 3, 4, 3, 3, 2, C.steel)
  );
  // level pips on +y face
  for (let k = 0; k < lvl; k++) m.push(...box(-w / 2 + 6 + k * 4.2, w / 2 + 0.2, 1, 2.4, 0.6, 2, acc, { e: true }));
  return m;
}

const cache = new Map<string, BuildingArt>();
export function buildingArt(id: string, lvl: number): BuildingArt {
  const key = id + lvl;
  let a = cache.get(key);
  if (!a) {
    a = makeBuilding(id, lvl);
    cache.set(key, a);
  }
  return a;
}

function makeBuilding(id: string, lvl: number): BuildingArt {
  const acc = ACCENTS[Math.min(4, lvl - 1)];
  switch (id) {
    case "gatling": {
      const base = merge(plinth(acc, 34, lvl), prism(0, 0, 5.6, 10, 8, 9, 8, C.steel, { top: C.dark }));
      const head = merge(
        box(-1, 0, -5, 15, 14, 9, C.navy2),
        box(-7, 0, -9, 8, 10, 8, C.brass),
        box(-1, 8.8, -3, 11, 3, 4, C.dark),
        box(-1, -8.8, -3, 11, 3, 4, C.dark)
      );
      const tubes: Model[] = [];
      for (let k = 0; k < 3; k++) {
        const a2 = (k / 3) * Math.PI * 2;
        tubes.push(tube([2, Math.cos(a2) * 3.2, Math.sin(a2) * 3.2], [24, Math.cos(a2) * 3.2, Math.sin(a2) * 3.2], 1.5, 1.4, 6, C.darker, { caps: true }));
      }
      const barrel = merge(...tubes, tube([0, 0, 0], [24, 0, 0], 1.6, 1.6, 6, C.steel), tube([12, 0, 0], [15, 0, 0], 5.2, 5.2, 8, acc, { caps: true }), tube([22, 0, 0], [24.5, 0, 0], 5, 5, 8, C.dark, { caps: true }));
      return { base, head, barrel, pivot: [0, 0, 19.5], muzzle: 25, recoil: 3, top: 28 };
    }
    case "flak": {
      const base = merge(plinth(acc, 34, lvl), prism(0, 0, 5.6, 12, 11, 6, 10, C.dark, { top: C.steel }));
      const head = merge(box(0, 0, -5, 20, 22, 9, hex("#c97b3e"), { top: hex("#e0954f") }), box(-8, 0, -1, 6, 24, 7, C.dark), box(5, 0, 3, 12, 20, 2, C.steel));
      const barrel = merge(
        tube([0, -5.5, 1], [30, -5.5, 6], 2.6, 2.3, 8, C.steel, { caps: true }),
        tube([0, 5.5, 1], [30, 5.5, 6], 2.6, 2.3, 8, C.steel, { caps: true }),
        tube([26, -5.5, 5.2], [33, -5.5, 6.6], 3.6, 3.2, 8, C.darker, { caps: true }),
        tube([26, 5.5, 5.2], [33, 5.5, 6.6], 3.6, 3.2, 8, C.darker, { caps: true }),
        box(0, 0, 0, 8, 14, 5, C.dark)
      );
      return { base, head, barrel, pivot: [0, 0, 16.5], muzzle: 33, recoil: 5, pitch: 0, top: 26 };
    }
    case "missile": {
      const base = merge(plinth(acc, 34, lvl), prism(0, 0, 5.6, 11, 9, 7, 8, C.steel, { top: C.dark }));
      const head = merge(box(-1, 0, -4, 22, 22, 6, C.dark), box(-2, 0, 2, 22, 24, 3, C.darker));
      const tubes: Model[] = [];
      for (const y of [-6, 6])
        for (const z of [7.5, 13]) {
          tubes.push(tube([-8, y, z], [22, y, z + 3], 3.2, 3.2, 8, C.steel2, { caps: true, capc: C.darker }));
          tubes.push(tube([22, y, z + 3], [27, y, z + 4], 2.6, 0.4, 8, C.red));
        }
      const barrel = merge(...tubes, box(-6, 0, 4, 6, 22, 11, C.navy2));
      return { base, head, barrel, pivot: [0, 0, 14], muzzle: 27, recoil: 2, top: 30 };
    }
    case "tesla": {
      const base = merge(
        plinth(acc, 34, lvl),
        prism(0, 0, 5.6, 11, 8, 4, 10, C.dark),
        prism(0, 0, 9.5, 7.5, 4.6, 16, 10, C.copper, { top: C.brass }),
        prism(0, 0, 14, 9, 9, 2.2, 12, C.brass),
        prism(0, 0, 20, 7.4, 7.4, 2.2, 12, C.brass),
        prism(0, 0, 25.6, 5.4, 5.4, 2, 12, C.brass)
      );
      const head = ellipsoid(0, 0, 0, 6, 6, 6, 8, 6, hex("#aef2ff"), { e: true });
      return { base, head, pivot: [0, 0, 32], muzzle: 0, recoil: 0, top: 40 };
    }
    case "rail": {
      const base = merge(
        box(0, 0, 0, 74, 74, 5, C.dark, { top: C.darker }),
        box(0, 0, 5, 66, 66, 1.8, acc),
        prism(0, 0, 6.8, 26, 22, 10, 10, C.steel, { top: C.dark }),
        box(30, 30, 5, 7, 7, 4, C.steel),
        box(-30, 30, 5, 7, 7, 4, C.steel),
        box(30, -30, 5, 7, 7, 4, C.steel),
        box(-30, -30, 5, 7, 7, 4, C.steel)
      );
      for (let k = 0; k < lvl; k++) base.push(...box(-30 + k * 5, 37.3, 1.4, 3, 0.6, 2.4, acc, { e: true }));
      const head = merge(
        box(-4, 0, -6, 44, 34, 16, C.navy2, { top: C.navy }),
        box(-14, 0, 10, 20, 24, 6, C.dark),
        box(-18, 0, -6, 12, 40, 12, C.darker),
        prism(-14, 12, 10, 4, 4, 8, 8, hex("#7ad4ff"), { e: true }),
        prism(-14, -12, 10, 4, 4, 8, 8, hex("#7ad4ff"), { e: true })
      );
      const barrel = merge(
        box(32, -8, -2, 70, 6, 7, C.steel2),
        box(32, 8, -2, 70, 6, 7, C.steel2),
        box(32, -8, 5, 64, 2.4, 1.6, hex("#6ec8ff"), { e: true }),
        box(32, 8, 5, 64, 2.4, 1.6, hex("#6ec8ff"), { e: true }),
        box(60, 0, -2, 5, 24, 8, C.dark)
      );
      return { base, head, barrel, pivot: [0, 0, 24], muzzle: 68, recoil: 8, top: 44 };
    }
    case "healer": {
      const base = merge(
        plinth(acc, 34, lvl),
        prism(0, 0, 5.6, 11, 8, 10, 8, C.white, { top: C.cream }),
        box(0, 0, 15.6, 17, 5, 1.6, C.green, { e: true }),
        box(0, 0, 15.6, 5, 17, 1.6, C.green, { e: true }),
        prism(0, 0, 17, 2, 1.4, 6, 6, C.steel)
      );
      const head = merge(prism(0, 0, 0, 8, 1.5, 3, 10, C.steel2, { top: C.white }), tube([0, 0, 3], [0, 0, 8], 0.8, 0.8, 5, C.steel), ellipsoid(0, 0, 9, 2.2, 2.2, 2.2, 6, 4, C.green, { e: true }));
      return { base, head, pivot: [0, 0, 25], muzzle: 0, recoil: 0, top: 36 };
    }
    case "shield": {
      const base = merge(plinth(acc, 34, lvl), prism(0, 0, 5.6, 9, 5, 9, 6, C.steel, { top: C.dark }), prism(0, 0, 14, 12, 12, 1.6, 10, C.cyan, { e: true }), prism(0, 0, 14, 7, 3, 4, 6, C.dark));
      const head = ellipsoid(0, 0, 0, 6, 6, 10, 8, 6, hex("#8ceaff"), { e: true });
      return { base, head, pivot: [0, 0, 29], muzzle: 0, recoil: 0, top: 42 };
    }
    case "boiler": {
      const base = merge(
        plinth(acc, 34, lvl),
        box(0, 0, 5.6, 24, 20, 3, C.dark),
        tube([-12, 0, 16], [12, 0, 16], 9, 9, 10, C.copper, { caps: true, capc: C.brass }),
        tube([-6, 0, 16], [-3.5, 0, 16], 9.6, 9.6, 10, C.brass),
        tube([3.5, 0, 16], [6, 0, 16], 9.6, 9.6, 10, C.brass),
        box(13.5, 0, 6, 7, 14, 11, C.darker),
        box(17.2, 0, 8, 0.6, 8, 6, C.orange, { e: true }),
        prism(-8, 0, 24, 3.6, 3, 12, 8, C.dark, { top: C.black }),
        ellipsoid(2, 0, 25.6, 3, 3, 3, 6, 4, C.brass),
        box(2, 0, 25, 5, 0.4, 0.4, C.black)
      );
      return { base, pivot: [0, 0, 0], muzzle: 0, recoil: 0, top: 36, smoke: [-8, 0, 36.5] };
    }
    case "coal": {
      const base = merge(
        plinth(acc, 34, lvl),
        prism(0, 0, 5.6, 14, 8, 11, 4, C.steel, { top: C.dark, rot: Math.PI / 4 }),
        ellipsoid(0, 0, 16, 9, 9, 3.4, 8, 5, C.black),
        ellipsoid(-6, 5, 17.5, 3, 3, 2.2, 6, 4, hex("#2a2f3a")),
        ellipsoid(5, -4, 18, 2.6, 2.6, 2, 6, 4, hex("#232731")),
        tube([-10, -10, 8], [-10, -10, 22], 2.2, 2.2, 6, C.brass),
        tube([-10, -10, 22], [-2, -4, 20], 2, 2, 6, C.brass),
        box(11, -10, 5.6, 7, 6, 4, hex("#2a2f3a")),
        box(10, 11, 5.6, 8, 5, 3, hex("#1f232c"))
      );
      return { base, pivot: [0, 0, 21], muzzle: 0, recoil: 0, top: 30, rotors: [{ x: 0, y: 0, z: 21, r: 11, b: 4 }] };
    }
    case "gold": {
      const base = merge(
        plinth(acc, 34, lvl),
        prism(0, 0, 5.6, 7, 4.5, 16, 8, C.steel, { top: C.dark }),
        ellipsoid(0, 0, 23, 3.4, 3.4, 3.4, 6, 4, C.gold),
        box(-10, 9, 5.6, 9, 5, 3, C.gold),
        box(-10, 9, 8.6, 8, 4.4, 3, hex("#ffe27a")),
        box(10, 10, 5.6, 8, 5, 3, C.gold),
        box(10, -10, 5.6, 6, 6, 2.4, hex("#ffe27a"))
      );
      return { base, pivot: [0, 0, 24], muzzle: 0, recoil: 0, top: 34, rotors: [{ x: 0, y: 0, z: 24, r: 14, b: 4 }] };
    }
    case "depot": {
      const base = merge(
        plinth(acc, 34, lvl),
        box(-6, -6, 5.6, 15, 15, 13, C.wood, { top: C.wood2 }),
        box(-6, -6, 14, 16, 3, 1.4, C.brass),
        box(9, -7, 5.6, 12, 12, 9, C.wood2, { top: C.wood }),
        box(1, 9, 5.6, 17, 12, 15, C.wood, { top: C.wood2 }),
        box(1, 9, 16, 18, 3, 1.4, C.brass),
        prism(10, 10, 5.6, 4.6, 4.6, 10, 8, C.copper, { top: C.brass }),
        poly([[-14, -14, 20], [2, -14, 19], [2, 2, 19], [-14, 2, 20]], hex("#cfd6c0"), { d: true })
      );
      return { base, pivot: [0, 0, 0], muzzle: 0, recoil: 0, top: 24 };
    }
    case "mint": {
      const base = merge(
        plinth(acc, 34, lvl),
        box(0, 0, 5.6, 26, 26, 14, C.cream, { top: C.cream }),
        box(0, 0, 5.6, 27, 27, 3, C.brick),
        prism(0, 0, 19.6, 20, 7, 9, 4, C.brick, { top: C.copper, rot: Math.PI / 4 }),
        prism(-8, -8, 22, 3.2, 2.6, 13, 8, C.dark, { top: C.black }),
        tube([13.8, 0, 12], [15.4, 0, 12], 6.2, 6.2, 14, C.gold, { caps: true }),
        box(0, 13.2, 11, 7, 0.5, 6, hex("#ffe7a0"), { e: true }),
        box(13.2, -8, 11, 0.5, 6, 6, hex("#ffe7a0"), { e: true })
      );
      return { base, pivot: [0, 0, 0], muzzle: 0, recoil: 0, top: 36, smoke: [-8, -8, 35.5] };
    }
    case "aether": {
      const base = merge(
        plinth(acc, 34, lvl),
        prism(0, 0, 5.6, 6, 5, 20, 10, hex("#8cf0ff"), { e: true }),
        tube([0, 0, 5.6], [0, 0, 26], 9, 9, 10, hex("#7cc8e0"), { caps: false }).map((f) => ({ ...f, a: 0.42 })),
        prism(0, 0, 25.6, 10, 8, 3, 10, C.brass),
        prism(0, 0, 5.6, 10.5, 10.5, 2.5, 10, C.brass),
        prism(0, 0, 14, 10, 10, 1.6, 10, C.brass),
        tube([9, 0, 10], [17, 0, 10], 1.4, 1.4, 6, C.brass),
        ellipsoid(17, 0, 10, 2.2, 2.2, 2.2, 6, 4, C.cyan, { e: true })
      );
      return { base, pivot: [0, 0, 0], muzzle: 0, recoil: 0, top: 34 };
    }
  }
  return { base: plinth(acc, 34, lvl), pivot: [0, 0, 0], muzzle: 0, recoil: 0, top: 20 };
}

/* ---------------- ship superstructure (world coords relative to ship centre) ---------------- */
export const SHIP = (() => {
  const bridge = merge(
    box(-240, 0, 0, 112, 112, 44, C.cream, { top: sc(C.cream, 0.95) }),
    box(-240, 0, 0, 114, 114, 6, C.navy),
    box(-240, 0, 38, 118, 118, 6, C.brass),
    box(-183.4, 0, 20, 1, 96, 12, hex("#ffe6a0"), { e: true }),
    box(0 - 240, 57.4, 20, 96, 1, 12, hex("#ffe6a0"), { e: true }),
    box(-250, 0, 44, 84, 84, 30, C.navy2, { top: C.navy }),
    box(-207.6, 0, 52, 1, 66, 12, hex("#ffe6a0"), { e: true }),
    box(-250, 42.4, 52, 66, 1, 12, hex("#ffe6a0"), { e: true }),
    box(-250, 0, 74, 94, 94, 5, C.brass),
    box(-258, 0, 79, 50, 50, 22, C.cream),
    box(-232.6, 0, 86, 1, 40, 9, hex("#ffe6a0"), { e: true }),
    box(-258, 25.4, 86, 40, 1, 9, hex("#ffe6a0"), { e: true }),
    box(-258, 0, 101, 58, 58, 4, C.red),
    // bridge wings
    box(-236, 64, 44, 34, 16, 3, C.dark),
    box(-236, -64, 44, 34, 16, 3, C.dark),
    box(-236, 74, 44, 34, 2, 7, C.brass),
    tube([-258, 0, 105], [-258, 0, 135], 1.8, 1.2, 6, C.steel),
    box(-258, 0, 120, 3, 26, 2, C.steel)
  );
  const funnel = merge(
    prism(0, 0, 0, 14, 12, 38, 12, C.red, { top: C.black }),
    prism(0, 0, 24, 12.6, 12.2, 6, 12, C.cream, { top: C.black }),
    prism(0, 0, 36, 13, 13, 4, 12, C.black, { top: C.black }),
    prism(0, 0, 0, 17, 17, 5, 12, C.dark),
    tube([0, 0, 14], [14, 0, 6], 1.2, 1.2, 5, C.brass)
  );
  const mast = merge(
    prism(0, 0, 0, 9, 7, 8, 8, C.dark),
    tube([0, 0, 8], [0, 0, 150], 4.2, 2.6, 8, C.wood),
    box(0, 0, 100, 5, 52, 3, C.wood),
    box(0, 0, 124, 4, 36, 3, C.wood),
    prism(0, 0, 112, 9, 11, 7, 8, C.wood2, { top: C.dark }),
    ellipsoid(0, 0, 153, 3, 3, 3, 6, 4, C.gold)
  );
  const winch = merge(
    box(0, 0, 0, 34, 34, 8, C.dark, { top: C.darker }),
    tube([0, -14, 14], [0, 14, 14], 8, 8, 10, C.brass, { caps: true }),
    box(0, -16, 8, 8, 3, 12, C.steel),
    box(0, 16, 8, 8, 3, 12, C.steel),
    tube([4, 0, 14], [18, 0, 4], 1.2, 1.2, 5, C.black)
  );
  const figure = merge(
    tube([0, 0, 8], [78, 0, 28], 3.4, 1.8, 6, C.wood),
    ellipsoid(40, 0, 20, 13, 6, 7, 8, 6, C.gold),
    poly([[36, 4, 22], [24, 22, 30], [14, 24, 20], [30, 4, 18]], C.gold),
    poly([[36, -4, 22], [24, -22, 30], [14, -24, 20], [30, -4, 18]], C.gold),
    ellipsoid(80, 0, 29, 3, 3, 3, 6, 4, hex("#ffe6a0"), { e: true })
  );
  const radar = merge(box(0, 0, 0, 3, 3, 4, C.steel), box(0, 0, 4, 2, 22, 3, C.steel2), box(0, 0, 7, 8, 22, 1.5, C.steel));
  const nacelle = merge(ellipsoid(0, 0, 0, 20, 7, 7, 10, 6, C.navy2), tube([-18, 0, 0], [-26, 0, 0], 2, 2, 6, C.steel), box(0, 0, 6, 20, 3, 3, C.brass));
  return { bridge, funnel, mast, winch, figure, radar, nacelle };
})();

/* ---------------- enemies ---------------- */
export interface EnemyArt {
  body: Model;
  rotors: Rot[];
  props: Rot[];
  shadow: number;
  muzzles: [number, number, number][];
  scale: number;
}
const ecache = new Map<string, EnemyArt>();
export function enemyArt(id: string): EnemyArt {
  let a = ecache.get(id);
  if (!a) {
    a = makeEnemy(id);
    ecache.set(id, a);
  }
  return a;
}

function wingPair(pts: V3[], c: V3): Model {
  const m = poly(pts, c, { d: true });
  const mm = poly(
    pts.map((p) => [p[0], -p[1], p[2]] as V3),
    c,
    { d: true }
  );
  return merge(m, mm);
}

function makeEnemy(id: string): EnemyArt {
  switch (id) {
    case "fighter": {
      const body = merge(
        ellipsoid(0, 0, 0, 17, 3.8, 4, 8, 6, (u) => (u > 0.72 ? C.eRed : u < 0.12 ? C.eDark : C.eMid)),
        ellipsoid(2, 0, 3, 5.5, 2.4, 2.2, 6, 4, C.glass, { e: true }),
        wingPair([[5, 3, 0], [-4, 3, 0.4], [-7, 21, 1.4], [1, 21, 1.4]], C.eDark),
        wingPair([[5, 3, 0.3], [-4, 3, 0.7], [-7, 21, 1.7], [1, 21, 1.7]], C.eRed),
        wingPair([[-13, 1, 0.4], [-18, 1, 0.4], [-19, 8, 0.6], [-15, 8, 0.6]], C.eDark),
        poly([[-11, 0, 2], [-18, 0, 2], [-19, 0, 10], [-15, 0, 9]], C.eRed)
      );
      return { body, rotors: [], props: [{ x: 18, y: 0, z: 0, r: 11, b: 2 }], shadow: 14, muzzles: [[10, 4, 1], [10, -4, 1]], scale: 1 };
    }
    case "drone": {
      const arms: Model[] = [];
      const rot: Rot[] = [];
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          arms.push(tube([0, 0, 0], [sx * 9, sy * 9, 2], 1.2, 1, 5, C.eDark));
          rot.push({ x: sx * 9, y: sy * 9, z: 3, r: 6.5, b: 2 });
        }
      const body = merge(ellipsoid(0, 0, 0, 7, 6, 4.4, 8, 6, C.eMid), ...arms, ellipsoid(5.4, 0, 0.5, 2.4, 2.4, 2.4, 6, 4, hex("#ff5a4a"), { e: true }), box(-2, 0, 3, 6, 4, 2, C.eRed));
      return { body, rotors: rot, props: [], shadow: 9, muzzles: [], scale: 1 };
    }
    case "heli": {
      const body = merge(
        ellipsoid(0, 0, 0, 17, 7.6, 8, 8, 6, (u) => (u > 0.5 ? C.eMid : C.eDark)),
        ellipsoid(9, 0, 2.2, 8, 5.4, 5, 6, 4, C.glass, { e: true }),
        tube([-14, 0, 2], [-40, 0, 5], 4, 1.4, 6, C.eDark),
        poly([[-36, 0, 4], [-42, 0, 4], [-42, 0, 13], [-38, 0, 12]], C.eRed),
        tube([-10, 6.5, -9], [10, 6.5, -9], 1, 1, 5, C.black),
        tube([-10, -6.5, -9], [10, -6.5, -9], 1, 1, 5, C.black),
        tube([-6, 5, -6], [-6, 6.5, -9], 0.8, 0.8, 4, C.black),
        tube([6, 5, -6], [6, 6.5, -9], 0.8, 0.8, 4, C.black),
        tube([-6, -5, -6], [-6, -6.5, -9], 0.8, 0.8, 4, C.black),
        tube([6, -5, -6], [6, -6.5, -9], 0.8, 0.8, 4, C.black),
        box(0, 11, -3, 8, 10, 2.5, C.eDark),
        box(0, -11, -3, 8, 10, 2.5, C.eDark),
        tube([-4, 14, -3], [9, 14, -3], 2.6, 2.6, 6, C.black, { caps: true }),
        tube([-4, -14, -3], [9, -14, -3], 2.6, 2.6, 6, C.black, { caps: true }),
        tube([0, 0, 6], [0, 0, 10.5], 1.6, 1.6, 6, C.black),
        box(-2, 0, 7, 10, 6, 3, C.eRed)
      );
      return { body, rotors: [{ x: 0, y: 0, z: 11, r: 31, b: 4 }, { x: -41, y: 1, z: 6, r: 6, b: 3 }], props: [], shadow: 18, muzzles: [[9, 14, -3], [9, -14, -3]], scale: 1 };
    }
    case "bomber": {
      const body = merge(
        ellipsoid(0, 0, 0, 34, 8, 8.4, 10, 6, (u) => (u > 0.78 ? C.eRed : C.eMid)),
        ellipsoid(18, 0, 4, 8, 4.6, 3.4, 6, 4, C.glass, { e: true }),
        ellipsoid(-8, 0, 6, 5, 3.6, 3, 6, 4, C.eDark),
        wingPair([[10, 6, 0], [-9, 6, 0], [-13, 52, 2.4], [-3, 52, 2.4]], C.eDark),
        wingPair([[10, 6, 0.4], [-9, 6, 0.4], [-13, 52, 2.8], [-3, 52, 2.8]], C.eMid),
        wingPair([[-28, 1, 0.5], [-38, 1, 0.5], [-40, 16, 0.8], [-33, 16, 0.8]], C.eDark),
        poly([[-24, 0, 3], [-38, 0, 3], [-40, 0, 19], [-33, 0, 17]], C.eRed),
        ellipsoid(6, 24, -1, 11, 4, 4, 8, 5, C.eDark),
        ellipsoid(6, -24, -1, 11, 4, 4, 8, 5, C.eDark),
        ellipsoid(4, 0, -8, 3, 2.2, 2.2, 6, 4, C.black),
        ellipsoid(-4, 0, -8, 3, 2.2, 2.2, 6, 4, C.black),
        ellipsoid(-12, 0, -8, 3, 2.2, 2.2, 6, 4, C.black)
      );
      return { body, rotors: [], props: [{ x: 17, y: 24, z: -1, r: 12, b: 3 }, { x: 17, y: -24, z: -1, r: 12, b: 3 }], shadow: 24, muzzles: [], scale: 1 };
    }
    case "zeppelin":
    case "leviathan": {
      const big = id === "leviathan";
      const rx = big ? 190 : 78,
        ry = big ? 58 : 27,
        rz = big ? 56 : 26;
      const env = ellipsoid(0, 0, 0, rx, ry, rz, big ? 18 : 14, big ? 12 : 9, (u, k) => {
        if (u > 0.43 && u < 0.5) return C.eRed;
        if (big && u > 0.2 && u < 0.26) return C.eRed;
        return k % 2 === 0 ? C.eMid : sc(C.eMid, 0.88);
      });
      const parts: Model[] = [env];
      const f = rx / 78;
      const fin = (a: number, b: number) => wingPair([[-rx * 0.55, 0, 0], [-rx * 0.95, 0, 0], [-rx * 1.05, a * f * 0.5, b * f * 0.5], [-rx * 0.82, a * f * 0.5, b * f * 0.5]], C.eRed);
      parts.push(fin(40, 0));
      parts.push(
        poly([[-rx * 0.55, 0, rz * 0.5], [-rx * 0.97, 0, rz * 0.3], [-rx * 1.06, 0, rz * 1.5], [-rx * 0.82, 0, rz * 1.4]], C.eRed),
        poly([[-rx * 0.55, 0, -rz * 0.5], [-rx * 0.97, 0, -rz * 0.3], [-rx * 1.06, 0, -rz * 1.5], [-rx * 0.82, 0, -rz * 1.4]], C.eRed)
      );
      parts.push(box(0, 0, -rz - 8 * f, 52 * f, 16 * f, 12 * f, C.eDark), box(0, 0, -rz + 3, 40 * f, 6 * f, 6 * f, C.eDark), box(rx * 0.26, 0, -rz - 2 * f, 1, 14 * f, 5 * f, hex("#ffd890"), { e: true }));
      const muz: [number, number, number][] = [];
      const guns = big ? 3 : 1;
      for (let g = 0; g < guns; g++) {
        const gx = (big ? 20 + g * 50 : 24) * f * (big ? 0.6 : 1) + (big ? 0 : 0);
        for (const sy of [-1, 1]) {
          parts.push(tube([gx, sy * 6 * f, -rz - 8 * f], [gx + 26 * f, sy * 6 * f, -rz - 8 * f], 2.6 * f, 2.2 * f, 6, C.steel, { caps: true }));
          muz.push([gx + 26 * f, sy * 6 * f, -rz - 8 * f]);
        }
      }
      if (big) {
        for (const [tx, ty, tz] of [[60, 0, rz - 4], [-30, 0, rz - 2], [110, 0, rz * 0.5], [10, ty0(rz), rz * 0.8], [10, -ty0(rz), rz * 0.8]] as number[][]) {
          parts.push(ellipsoid(tx, ty, tz, 11, 11, 7, 8, 5, C.eDark), tube([tx, ty, tz + 2], [tx + 20, ty, tz + 6], 2.4, 2.4, 6, C.steel, { caps: true }));
        }
      }
      const props: Rot[] = [];
      const ex = -rx * 0.5;
      for (const sy of [-1, 1]) {
        parts.push(ellipsoid(ex, sy * (ry + 7 * f), -rz * 0.3, 15 * f, 6 * f, 6 * f, 8, 5, C.eDark), tube([ex, sy * (ry + 2 * f), -rz * 0.3], [ex, sy * (ry + 7 * f), -rz * 0.3], 1.4, 1.4, 5, C.steel));
        props.push({ x: ex - 15 * f, y: sy * (ry + 7 * f), z: -rz * 0.3, r: 14 * f, b: 3 });
        if (big) {
          parts.push(ellipsoid(ex + 80, sy * (ry + 7 * f), -rz * 0.3, 15 * f, 6 * f, 6 * f, 8, 5, C.eDark));
          props.push({ x: ex + 80 - 15 * f, y: sy * (ry + 7 * f), z: -rz * 0.3, r: 14 * f, b: 3 });
        }
      }
      if (big) parts.push(box(40, 0, -rz - 2, 80, 30, 4, hex("#ff8a3a"), { e: true }));
      return { body: merge(...parts), rotors: [], props, shadow: big ? 90 : 46, muzzles: muz, scale: 1 };
    }
    case "barge": {
      const parts: Model[] = [
        box(0, 0, -6, 84, 46, 12, C.eDark, { top: C.eMid }),
        box(0, 0, 6, 74, 38, 3, hex("#6b5a48")),
        box(-24, 0, 9, 24, 22, 15, C.eMid),
        box(-24, 0, 24, 28, 26, 3, C.eRed),
        box(-12.4, 0, 16, 1, 16, 5, hex("#ffd890"), { e: true }),
        poly([[42, -23, 6], [42, 23, 6], [58, 0, 6]], C.eDark),
        box(0, 0, -10, 70, 36, 5, C.black),
        tube([10, -11, 10], [34, -11, 38], 5.5, 4.4, 8, C.steel, { caps: true }),
        tube([10, 11, 10], [34, 11, 38], 5.5, 4.4, 8, C.steel, { caps: true }),
        prism(8, -11, 8, 9, 7, 4, 8, C.dark),
        prism(8, 11, 8, 9, 7, 4, 8, C.dark),
      ];
      const rot: Rot[] = [];
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          parts.push(prism(sx * 36, sy * 22, -4, 5, 4, 12, 8, C.dark), tube([sx * 36, sy * 22, 8], [sx * 36, sy * 22, 12], 1.2, 1.2, 5, C.steel));
          rot.push({ x: sx * 36, y: sy * 22, z: 13, r: 16, b: 3 });
        }
      return { body: merge(...parts), rotors: rot, props: [], shadow: 44, muzzles: [[34, -11, 38], [34, 11, 38]], scale: 1 };
    }
    case "condor": {
      const body = merge(
        ellipsoid(0, 0, 0, 80, 15, 16, 12, 8, (u) => (u > 0.8 ? C.eRed : u < 0.1 ? C.eDark : C.eMid)),
        ellipsoid(52, 0, 9, 14, 7, 5, 6, 4, C.glass, { e: true }),
        box(-4, 0, -3, 44, 280, 5, C.eDark),
        box(14, 0, -2.4, 7, 280, 5.2, C.eRed),
        wingPair([[10, 14, 1], [-18, 14, 1], [-26, 140, 2], [-6, 140, 2]], C.eMid),
        wingPair([[-60, 1, 1], [-86, 1, 1], [-90, 38, 1.4], [-70, 38, 1.4]], C.eDark),
        poly([[-50, 0, 6], [-86, 0, 6], [-92, 0, 44], [-72, 0, 38]], C.eRed),
        ellipsoid(10, 0, 16, 11, 9, 6, 8, 5, C.eDark),
        ellipsoid(-34, 0, 14, 10, 8, 5, 8, 5, C.eDark),
        ellipsoid(0, 0, -15, 10, 8, 5, 8, 5, C.eDark),
        tube([14, 0, 17], [34, 0, 18], 2.2, 2.2, 6, C.steel, { caps: true }),
        tube([-30, 0, 15], [-50, 0, 16], 2.2, 2.2, 6, C.steel, { caps: true }),
        ...[-92, -46, 46, 92].map((y) => ellipsoid(8, y, -3, 24, 8, 8, 10, 6, C.eDark)),
        ...[-92, -46, 46, 92].map((y) => box(-14, y, 4, 22, 4, 2.6, C.eRed)),
        ...[-92, -46, 46, 92].map((y) => ellipsoid(-18, y, -3, 2, 5, 5, 6, 4, hex("#ff9a3c"), { e: true })),
        ...[-120, 120].map((y) => box(-10, y, 1, 12, 4, 3, hex("#ff4a3a"), { e: true }))
      );
      const props = [-92, -46, 46, 92].map((y) => ({ x: 32, y, z: -3, r: 22, b: 3 }));
      return { body, rotors: [], props, shadow: 80, muzzles: [[34, 0, 18], [-50, 0, 16]], scale: 1 };
    }
    case "dreadnought": {
      const parts: Model[] = [
        box(0, 0, -16, 230, 76, 30, C.eDark, { top: C.eMid }),
        box(0, 0, -24, 200, 60, 10, C.black),
        poly([[115, -38, 14], [115, 38, 14], [170, 0, 14]], C.eMid),
        poly([[115, -38, -16], [115, 38, -16], [170, 0, -16]], C.eDark),
        poly([[115, -38, -16], [115, -38, 14], [170, 0, 14], [170, 0, -16]], C.eDark),
        poly([[115, 38, -16], [115, 38, 14], [170, 0, 14], [170, 0, -16]], C.eDark),
        box(0, 0, 14, 224, 70, 4, C.eRed),
        box(-60, 0, 18, 56, 44, 40, C.eDark, { top: C.eMid }),
        box(-62, 0, 58, 34, 28, 28, C.eMid),
        box(-62, 0, 86, 40, 34, 4, C.eRed),
        box(-30.6, 0, 30, 1, 36, 7, hex("#ff8a6a"), { e: true }),
        box(-44.6, 0, 70, 1, 22, 8, hex("#ff8a6a"), { e: true }),
        tube([-62, 0, 90], [-62, 0, 128], 2, 1.2, 6, C.steel),
        box(-40, 0, 26, 3, 3, 3, C.black),
        ellipsoid(150, 0, 6, 12, 12, 12, 8, 6, hex("#ff4af0"), { e: true }),
        box(-20, 0, -20, 190, 82, 4, hex("#ff4a6a"), { e: true }),
      ];
      const muz: [number, number, number][] = [];
      for (const tx of [90, 20, -150]) {
        parts.push(prism(tx, 0, 18, 22, 18, 12, 10, C.eDark, { top: C.eMid }));
        for (const sy of [-6, 6]) {
          parts.push(tube([tx, sy, 31], [tx + 46, sy, 33], 4.4, 3.8, 8, C.steel, { caps: true }));
        }
        muz.push([tx + 46, 0, 33]);
      }
      const rot: Rot[] = [];
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const x = sx * 80,
            y = sy * 56;
          parts.push(prism(x, y, -20, 10, 8, 26, 8, C.eDark), tube([x, y, 6], [x, y, 12], 1.4, 1.4, 5, C.steel));
          rot.push({ x, y, z: 13, r: 30, b: 4 });
        }
      return { body: merge(...parts), rotors: rot, props: [], shadow: 110, muzzles: muz, scale: 1 };
    }
  }
  return { body: ellipsoid(0, 0, 0, 10, 10, 10, 6, 4, C.eMid), rotors: [], props: [], shadow: 10, muzzles: [], scale: 1 };
}
const ty0 = (rz: number) => rz * 0.8;

export const mirror = mirrorY;
export const shiftM = shift;
