import { TAU, V3, clamp } from "./util";

export interface Face {
  p: V3[];
  c: V3;
  e?: boolean; // emissive
  d?: boolean; // double sided
  a?: number; // alpha
}
export type Model = Face[];

export interface TF {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  roll?: number;
  pitch?: number;
  s?: number;
  flash?: number;
  alpha?: number;
}

const ln = Math.hypot(-0.25, 0.7, 0.68);
export const LIGHT = {
  dir: [-0.25 / ln, 0.7 / ln, 0.68 / ln] as V3,
  amb: [0.55, 0.6, 0.72] as V3,
  sun: [1, 0.93, 0.8] as V3,
  glow: 0,
};
export function setLight(amb: V3, sun: V3, glow: number) {
  LIGHT.amb = amb;
  LIGHT.sun = sun;
  LIGHT.glow = glow;
}

/* ---------- builders ---------- */

function mk(p: V3[], c: V3, ctr: V3, o?: Partial<Face>): Face {
  // Newell normal
  let nx = 0,
    ny = 0,
    nz = 0,
    cx = 0,
    cy = 0,
    cz = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
    cx += a[0];
    cy += a[1];
    cz += a[2];
  }
  cx /= p.length;
  cy /= p.length;
  cz /= p.length;
  if (nx * (cx - ctr[0]) + ny * (cy - ctr[1]) + nz * (cz - ctr[2]) < 0) p = p.slice().reverse();
  return { p, c, ...o };
}

export function box(x: number, y: number, z: number, w: number, d: number, h: number, c: V3, o?: { bottom?: boolean; e?: boolean; top?: V3 }): Model {
  const x0 = x - w / 2,
    x1 = x + w / 2,
    y0 = y - d / 2,
    y1 = y + d / 2,
    z0 = z,
    z1 = z + h;
  const ctr: V3 = [x, y, z + h / 2];
  const e = o?.e;
  const m: Model = [
    mk([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], o?.top ?? c, ctr, { e }),
    mk([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], c, ctr, { e }),
    mk([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], c, ctr, { e }),
    mk([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], c, ctr, { e }),
    mk([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], c, ctr, { e }),
  ];
  if (o?.bottom) m.push(mk([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], c, ctr, { e }));
  return m;
}

export function prism(x: number, y: number, z: number, rb: number, rt: number, h: number, n: number, c: V3, o?: { top?: V3; e?: boolean; bottom?: boolean; rot?: number }): Model {
  const m: Model = [];
  const ctr: V3 = [x, y, z + h / 2];
  const rot = o?.rot ?? 0;
  const pts = (r: number, zz: number, k: number): V3 => [x + Math.cos(rot + (k / n) * TAU) * r, y + Math.sin(rot + (k / n) * TAU) * r, zz];
  for (let k = 0; k < n; k++) {
    m.push(mk([pts(rb, z, k), pts(rb, z, k + 1), pts(rt, z + h, k + 1), pts(rt, z + h, k)], c, ctr, { e: o?.e }));
  }
  if (rt > 0.01) {
    const cap: V3[] = [];
    for (let k = 0; k < n; k++) cap.push(pts(rt, z + h, k));
    m.push(mk(cap, o?.top ?? c, ctr, { e: o?.e }));
  }
  if (o?.bottom) {
    const cap: V3[] = [];
    for (let k = 0; k < n; k++) cap.push(pts(rb, z, k));
    m.push(mk(cap, c, ctr));
  }
  return m;
}

export function tube(a: V3, b: V3, r0: number, r1: number, n: number, c: V3, o?: { caps?: boolean; e?: boolean; capc?: V3 }): Model {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2];
  const L = Math.hypot(ux, uy, uz) || 1;
  const u: V3 = [ux / L, uy / L, uz / L];
  // perpendicular basis
  let t: V3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let p1: V3 = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]];
  const pl = Math.hypot(...p1) || 1;
  p1 = [p1[0] / pl, p1[1] / pl, p1[2] / pl];
  const p2: V3 = [u[1] * p1[2] - u[2] * p1[1], u[2] * p1[0] - u[0] * p1[2], u[0] * p1[1] - u[1] * p1[0]];
  const ctr: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const ring = (o2: V3, r: number, k: number): V3 => {
    const ang = (k / n) * TAU,
      cs = Math.cos(ang) * r,
      sn = Math.sin(ang) * r;
    return [o2[0] + p1[0] * cs + p2[0] * sn, o2[1] + p1[1] * cs + p2[1] * sn, o2[2] + p1[2] * cs + p2[2] * sn];
  };
  const m: Model = [];
  for (let k = 0; k < n; k++) m.push(mk([ring(a, r0, k), ring(a, r0, k + 1), ring(b, r1, k + 1), ring(b, r1, k)], c, ctr, { e: o?.e }));
  if (o?.caps) {
    const ca: V3[] = [],
      cb: V3[] = [];
    for (let k = 0; k < n; k++) {
      ca.push(ring(a, r0, k));
      cb.push(ring(b, r1, k));
    }
    m.push(mk(ca, o.capc ?? c, ctr, { e: o?.e }));
    m.push(mk(cb, o.capc ?? c, ctr, { e: o?.e }));
  }
  return m;
}

export function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number, nLon: number, nLat: number, col: V3 | ((u: number, v: number) => V3), o?: { e?: boolean }): Model {
  const m: Model = [];
  const ctr: V3 = [x, y, z];
  const P = (a: number, k: number): V3 => {
    const th = (a / nLat) * Math.PI;
    const ph = (k / nLon) * TAU;
    const s = Math.sin(th);
    return [x - rx * Math.cos(th), y + ry * s * Math.cos(ph), z + rz * s * Math.sin(ph)];
  };
  for (let a = 0; a < nLat; a++) {
    for (let k = 0; k < nLon; k++) {
      const c = typeof col === "function" ? col(a / nLat, k) : col;
      const pts = a === 0 ? [P(0, 0), P(1, k + 1), P(1, k)] : a === nLat - 1 ? [P(a, k), P(a, k + 1), P(nLat, 0)] : [P(a, k), P(a, k + 1), P(a + 1, k + 1), P(a + 1, k)];
      m.push(mk(pts, c, ctr, { e: o?.e }));
    }
  }
  return m;
}

export function poly(pts: V3[], c: V3, o?: { d?: boolean; e?: boolean; a?: number }): Model {
  return [{ p: pts, c, d: o?.d ?? true, e: o?.e, a: o?.a }];
}
/** one-sided convex poly with winding fixed so normal points away from `ctr` */
export function solidPoly(pts: V3[], c: V3, ctr: V3, o?: Partial<Face>): Face {
  return mk(pts, c, ctr, o);
}

export const merge = (...ms: Model[]): Model => ([] as Model).concat(...ms);
export function shift(m: Model, dx: number, dy: number, dz: number): Model {
  return m.map((f) => ({ ...f, p: f.p.map((q) => [q[0] + dx, q[1] + dy, q[2] + dz] as V3) }));
}
export function mirrorY(m: Model): Model {
  return m.map((f) => ({ ...f, p: f.p.map((q) => [q[0], -q[1], q[2]] as V3).reverse() }));
}
export function recolor(m: Model, f: (c: V3) => V3): Model {
  return m.map((q) => ({ ...q, c: f(q.c) }));
}

/* ---------- renderer ---------- */

interface Item {
  d: number;
  n: number;
  xs: number[];
  ys: number[];
  fill: string;
  stroke: string;
  a: number;
}
const pool: Item[] = [];
let used = 0;
const list: Item[] = [];
const WX = new Float64Array(64),
  WY = new Float64Array(64),
  WZ = new Float64Array(64);

function getItem(): Item {
  if (used >= pool.length) pool.push({ d: 0, n: 0, xs: new Array(12), ys: new Array(12), fill: "", stroke: "", a: 1 });
  return pool[used++];
}

export function drawModel(ctx: CanvasRenderingContext2D, m: Model, tf: TF) {
  const s = tf.s ?? 1;
  const cy = Math.cos(tf.yaw ?? 0),
    sy = Math.sin(tf.yaw ?? 0),
    cr = Math.cos(tf.roll ?? 0),
    sr = Math.sin(tf.roll ?? 0),
    cp = Math.cos(tf.pitch ?? 0),
    sp = Math.sin(tf.pitch ?? 0);
  const fl = tf.flash ?? 0;
  const alpha = tf.alpha ?? 1;
  const { dir, amb, sun, glow } = LIGHT;
  used = 0;
  list.length = 0;
  for (let fi = 0; fi < m.length; fi++) {
    const f = m[fi];
    const np = f.p.length > 64 ? 64 : f.p.length;
    let dsum = 0;
    for (let k = 0; k < np; k++) {
      const q = f.p[k];
      const x = q[0] * s,
        y = q[1] * s,
        z = q[2] * s;
      const y1 = y * cr - z * sr,
        z1 = y * sr + z * cr;
      const x2 = x * cp - z1 * sp,
        z2 = x * sp + z1 * cp;
      const X = tf.x + x2 * cy - y1 * sy,
        Y = tf.y + x2 * sy + y1 * cy,
        Z = tf.z + z2;
      WX[k] = X;
      WY[k] = Y;
      WZ[k] = Z;
      dsum += X + Y + Z;
    }
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let k = 0; k < np; k++) {
      const j = k + 1 === np ? 0 : k + 1;
      nx += (WY[k] - WY[j]) * (WZ[k] + WZ[j]);
      ny += (WZ[k] - WZ[j]) * (WX[k] + WX[j]);
      nz += (WX[k] - WX[j]) * (WY[k] + WY[j]);
    }
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-6) continue;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (nx + ny + nz <= 0) {
      if (!f.d) continue;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    let r: number, g: number, b: number;
    if (f.e) {
      const k = 1 + glow * 0.35;
      r = f.c[0] * k;
      g = f.c[1] * k;
      b = f.c[2] * k;
    } else {
      const lam = Math.max(0, nx * dir[0] + ny * dir[1] + nz * dir[2]);
      const base = 0.8 + 0.2 * (nz * 0.5 + 0.5);
      r = f.c[0] * (amb[0] * 0.9 * base + sun[0] * lam * 0.68);
      g = f.c[1] * (amb[1] * 0.9 * base + sun[1] * lam * 0.68);
      b = f.c[2] * (amb[2] * 0.9 * base + sun[2] * lam * 0.68);
    }
    if (fl > 0) {
      r += (255 - r) * fl;
      g += (255 - g) * fl;
      b += (255 - b) * fl;
    }
    r = clamp(r, 0, 255);
    g = clamp(g, 0, 255);
    b = clamp(b, 0, 255);
    const it = getItem();
    it.n = np;
    it.d = dsum / np;
    for (let k = 0; k < np; k++) {
      it.xs[k] = WX[k] - WY[k];
      it.ys[k] = (WX[k] + WY[k]) * 0.5 - WZ[k];
    }
    it.fill = `rgb(${r | 0},${g | 0},${b | 0})`;
    it.stroke = f.e ? it.fill : `rgb(${(r * 0.6) | 0},${(g * 0.6) | 0},${(b * 0.62) | 0})`;
    it.a = (f.a ?? 1) * alpha;
    list.push(it);
  }
  list.sort((a, b) => a.d - b.d);
  ctx.lineWidth = 0.8;
  ctx.lineJoin = "round";
  let lastA = -1;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it.a !== lastA) {
      ctx.globalAlpha = it.a;
      lastA = it.a;
    }
    ctx.beginPath();
    ctx.moveTo(it.xs[0], it.ys[0]);
    for (let k = 1; k < it.n; k++) ctx.lineTo(it.xs[k], it.ys[k]);
    ctx.closePath();
    ctx.fillStyle = it.fill;
    ctx.fill();
    ctx.strokeStyle = it.stroke;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** local -> world for dynamic effects (muzzles, rotors). */
export function xf(tf: TF, lx: number, ly: number, lz: number): V3 {
  const s = tf.s ?? 1;
  const cy = Math.cos(tf.yaw ?? 0),
    sy = Math.sin(tf.yaw ?? 0),
    cr = Math.cos(tf.roll ?? 0),
    sr = Math.sin(tf.roll ?? 0),
    cp = Math.cos(tf.pitch ?? 0),
    sp = Math.sin(tf.pitch ?? 0);
  const x = lx * s,
    y = ly * s,
    z = lz * s;
  const y1 = y * cr - z * sr,
    z1 = y * sr + z * cr;
  const x2 = x * cp - z1 * sp,
    z2 = x * sp + z1 * cp;
  return [tf.x + x2 * cy - y1 * sy, tf.y + x2 * sy + y1 * cy, tf.z + z2];
}

export const sx = (X: number, Y: number) => X - Y;
export const sy = (X: number, Y: number, Z: number) => (X + Y) * 0.5 - Z;

/** ground circle (world radius r) as iso ellipse path */
export function isoCircle(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, r: number) {
  ctx.ellipse(x - y, (x + y) * 0.5 - z, r * 1.4142, r * 0.7071, 0, 0, TAU);
}

export function softShadow(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, r: number, a = 0.3) {
  const X = x - y,
    Y = (x + y) * 0.5 - z;
  ctx.save();
  ctx.translate(X, Y);
  ctx.scale(1, 0.5);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(10,14,30,${a})`);
  g.addColorStop(1, "rgba(10,14,30,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** spinning rotor drawn in world space */
export function drawRotor(ctx: CanvasRenderingContext2D, tf: TF, lx: number, ly: number, lz: number, r: number, ang: number, blades = 3, col = "#222a36", alpha = 0.28) {
  const c = xf(tf, lx, ly, lz);
  const X = c[0] - c[1],
    Y = (c[0] + c[1]) * 0.5 - c[2];
  const rr = r * (tf.s ?? 1);
  ctx.save();
  ctx.globalAlpha = (tf.alpha ?? 1) * alpha;
  ctx.fillStyle = "#dfe8f2";
  ctx.beginPath();
  ctx.ellipse(X, Y, rr * 1.4142, rr * 0.7071, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = tf.alpha ?? 1;
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1.2, rr * 0.07);
  ctx.lineCap = "round";
  for (let b = 0; b < blades; b++) {
    const a = ang + (b / blades) * TAU;
    ctx.beginPath();
    ctx.moveTo(X, Y);
    ctx.lineTo(X + Math.cos(a) * rr * 1.4142 * Math.cos(0), Y + Math.sin(a) * rr * 0.7071);
    ctx.stroke();
  }
  ctx.restore();
}
