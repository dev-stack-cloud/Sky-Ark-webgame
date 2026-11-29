import type { EDef } from "./data";

export type Prio = "near" | "strong" | "weak";

export interface Building {
  id: number;
  kind: string;
  i: number;
  j: number;
  w: number;
  h: number;
  x: number;
  y: number;
  lvl: number;
  hp: number;
  maxHp: number;
  cd: number;
  aim: number;
  recoil: number;
  target: Enemy | null;
  retarget: number;
  flash: number;
  spin: number;
  built: number; // 0..1 construction animation
  prio: Prio;
  buff: number;
  shield: number;
  shieldMax: number;
  shieldT: number;
  shieldHit: number;
  salvo: number;
  salvoT: number;
  eff: number;
  muzzle: number;
  firing: number;
  pulse: number;
  invested: number;
  healT: number;
  anim: number;
  warnT: number;
}

export interface Enemy {
  id: number;
  kind: string;
  def: EDef;
  x: number;
  y: number;
  z: number;
  zt: number;
  vx: number;
  vy: number;
  vz: number;
  hdg: number;
  roll: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  r: number;
  state: string;
  t: number;
  cd: number;
  cd2: number;
  burst: number;
  bt: number;
  bombs: number;
  tgt: Building | null;
  aimX: number;
  aimY: number;
  wx: number;
  wy: number;
  slot: number;
  slotR: number;
  flash: number;
  dying: boolean;
  deadT: number;
  dead: boolean;
  stun: number;
  spin: number;
  boss: boolean;
  phase: number;
  patT: number;
  pat: number;
  dmgMul: number;
  seed: number;
  spawned: number;
  beam: { a0: number; a1: number; t: number; T: number; on: boolean; tx: number; ty: number } | null;
  hitT: number;
  warned: boolean;
}

export type ProjKind = "bullet" | "flak" | "rocket" | "ebullet" | "erocket" | "eshell" | "bomb";
export interface Proj {
  kind: ProjKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  splash: number;
  life: number;
  owner: "p" | "e";
  target: Enemy | null;
  tb: Building | null;
  tx: number;
  ty: number;
  tz: number;
  sx: number;
  sy: number;
  sz: number;
  t: number;
  T: number;
  speed: number;
  turn: number;
  r: number;
  ap: boolean;
  dead: boolean;
  trail: number;
  hullHit: boolean;
  lvl: number;
}

export type PType = "smoke" | "fire" | "spark" | "debris" | "glow" | "ring" | "text" | "ember" | "coin" | "cloudpuff";
export interface Particle {
  type: PType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  r: number;
  g: number;
  b: number;
  a: number;
  rot: number;
  vr: number;
  drag: number;
  grav: number;
  text?: string;
  world: boolean; // drifts backwards with the world
  add?: boolean;
}

export interface Fx {
  kind: "bolt" | "beam" | "warn" | "heal" | "laser" | "ringwave" | "flashline";
  x: number;
  y: number;
  z: number;
  x2: number;
  y2: number;
  z2: number;
  life: number;
  max: number;
  r: number;
  g: number;
  b: number;
  w: number;
  pts?: number[];
  seed: number;
}

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  shake: boolean;
  numbers: boolean;
  quality: 0 | 1 | 2;
  grid: boolean;
  difficulty: 0 | 1 | 2;
  hints: boolean;
}

export interface Meta {
  bp: number;
  perks: Record<string, number>;
  bestWave: number;
  bestDist: number;
  runs: number;
  kills: number;
  bosses: number;
  seenIntro: boolean;
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "good" | "bad" | "boss" | "unlock";
  t: number;
}
