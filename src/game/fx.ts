import type { Fx, Particle, PType } from "./types";
import { TAU, rnd } from "./util";

export const parts: Particle[] = [];
export const fxs: Fx[] = [];
export const FXCFG = { maxParts: 900, density: 1, numbers: true };

export function addP(type: PType, x: number, y: number, z: number, o: Partial<Particle> & { life: number; size: number }): Particle | null {
  if (parts.length >= FXCFG.maxParts && type !== "text" && type !== "ring") return null;
  const p: Particle = {
    type, x, y, z, vx: 0, vy: 0, vz: 0, max: o.life, grow: 0, r: 255, g: 255, b: 255, a: 1, rot: rnd(TAU), vr: 0, drag: 0, grav: 0, world: true, ...o,
  };
  p.max = o.life;
  parts.push(p);
  return p;
}

export function smoke(x: number, y: number, z: number, size = 8, life = 1.4, dark = 0.5, vz = 20) {
  const c = 255 * (1 - dark);
  addP("smoke", x, y, z, { life: life * rnd(0.8, 1.2), size, grow: size * 1.4, vx: rnd(-10, 10), vy: rnd(-10, 10), vz: vz + rnd(-5, 10), r: c, g: c, b: c, a: 0.55, drag: 0.8, vr: rnd(-1, 1) });
}
export function fireP(x: number, y: number, z: number, size = 8, life = 0.5) {
  addP("fire", x, y, z, { life: life * rnd(0.7, 1.3), size, grow: -size * 0.8, vx: rnd(-25, 25), vy: rnd(-25, 25), vz: rnd(0, 30), r: 255, g: 170 + rnd(60), b: 60, a: 1, add: true, drag: 1.5 });
}
export function sparks(x: number, y: number, z: number, n: number, speed = 160, col: [number, number, number] = [255, 220, 120]) {
  n = Math.ceil(n * FXCFG.density);
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU),
      s = rnd(0.3, 1) * speed;
    addP("spark", x, y, z, { life: rnd(0.25, 0.6), size: rnd(1.5, 2.6), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(-40, 140), r: col[0], g: col[1], b: col[2], add: true, grav: 260, drag: 0.6 });
  }
}
export function glow(x: number, y: number, z: number, size: number, life: number, c: [number, number, number], a = 1) {
  addP("glow", x, y, z, { life, size, grow: size * 0.5, r: c[0], g: c[1], b: c[2], a, add: true });
}
export function floatText(x: number, y: number, z: number, text: string, c: [number, number, number], size = 13) {
  if (!FXCFG.numbers) return;
  addP("text", x, y, z, { life: 1.1, size, vz: 46, r: c[0], g: c[1], b: c[2], text, world: false, drag: 1 });
}
export function debris(x: number, y: number, z: number, n: number, speed = 140, col: [number, number, number] = [90, 96, 110]) {
  n = Math.ceil(n * FXCFG.density);
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU),
      s = rnd(0.2, 1) * speed;
    addP("debris", x, y, z, { life: rnd(0.8, 1.8), size: rnd(2, 5), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(60, 220), r: col[0] + rnd(-20, 20), g: col[1] + rnd(-20, 20), b: col[2] + rnd(-20, 20), grav: 360, vr: rnd(-12, 12) });
  }
}
export function ringFx(x: number, y: number, z: number, size: number, life = 0.45, c: [number, number, number] = [255, 230, 190]) {
  addP("ring", x, y, z, { life, size: size * 0.2, grow: size * 0.8 / life, r: c[0], g: c[1], b: c[2], a: 0.8, add: true });
}

export function explosion(x: number, y: number, z: number, size = 1, shake?: (n: number) => void) {
  const n = Math.ceil((6 + size * 8) * FXCFG.density);
  glow(x, y, z, 40 * size + 14, 0.28, [255, 210, 130], 0.9);
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU),
      s = rnd(10, 60) * size;
    addP("fire", x + Math.cos(a) * 4 * size, y + Math.sin(a) * 4 * size, z + rnd(-3, 6), {
      life: rnd(0.35, 0.8) * (0.7 + size * 0.3), size: rnd(8, 15) * size + 4, grow: -4 * size, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(-10, 40),
      r: 255, g: rnd(120, 210), b: rnd(30, 80), a: 1, add: true, drag: 2.2,
    });
  }
  const ns = Math.ceil((3 + size * 4) * FXCFG.density);
  for (let i = 0; i < ns; i++) smoke(x + rnd(-8, 8) * size, y + rnd(-8, 8) * size, z + rnd(0, 10), rnd(10, 18) * size + 4, rnd(1.1, 2.2) * (0.8 + size * 0.3), rnd(0.55, 0.85), rnd(10, 40));
  sparks(x, y, z, 6 + size * 8, 180 * size + 60);
  if (size > 0.8) debris(x, y, z, 4 + size * 4, 130 * size);
  ringFx(x, y, z, 50 * size + 10, 0.35);
  if (shake) shake(size * 3.2);
}

export function muzzleFlash(x: number, y: number, z: number, size = 12) {
  glow(x, y, z, size, 0.07, [255, 230, 150], 1);
}
