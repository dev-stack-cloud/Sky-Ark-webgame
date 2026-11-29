import { CELL, V3, hex, mulberry } from "./util";
import { Model, drawModel, LIGHT, solidPoly, box, tube, merge } from "./gfx";
import { DOCK_RANGES } from "./data";
import { C } from "./models";

export const GW = 15,
  GH = 9;
export type CellKind = "deck" | "dock" | "block" | "void";

const HALF: [number, number][] = [[-7.5, 3.0], [-7.2, 3.35], [-6.6, 3.5], [2.0, 3.5], [3.4, 3.35], [4.8, 2.95], [6.0, 2.4], [7.0, 1.7], [7.8, 0.9], [8.5, 0.0]];
export function hullHalf(x: number): number {
  if (x < HALF[0][0] || x > HALF[HALF.length - 1][0]) return 0;
  for (let i = 0; i < HALF.length - 1; i++) {
    const a = HALF[i],
      b = HALF[i + 1];
    if (x >= a[0] && x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
  }
  return 0;
}
export const cellCenter = (i: number, j: number) => ({ x: (i + 0.5 - GW / 2) * CELL, y: (j + 0.5 - GH / 2) * CELL });
export function cellAt(x: number, y: number) {
  return { i: Math.floor(x / CELL + GW / 2), j: Math.floor(y / CELL + GH / 2) };
}
const BLOCKED = new Set<string>();
for (let i = 0; i <= 2; i++) for (let j = 3; j <= 5; j++) BLOCKED.add(i + "," + j);
for (const [i, j] of [[4, 3], [4, 5], [9, 4], [14, 4]]) BLOCKED.add(i + "," + j);

const deckCache: CellKind[][] = [];
for (let i = 0; i < GW; i++) {
  deckCache[i] = [];
  for (let j = 0; j < GH; j++) {
    let k: CellKind = "void";
    if (j >= 1 && j <= 7) {
      const x0 = i - GW / 2,
        x1 = x0 + 1,
        ym = Math.max(Math.abs(j - GH / 2), Math.abs(j + 1 - GH / 2));
      if (hullHalf(x0 + 0.02) >= ym - 0.02 && hullHalf(x1 - 0.02) >= ym - 0.02) k = BLOCKED.has(i + "," + j) ? "block" : "deck";
      else if (BLOCKED.has(i + "," + j) && hullHalf(x0 + 0.5) > 1) k = "block";
    }
    deckCache[i][j] = k;
  }
}
export function cellKind(i: number, j: number, dockLevel: number): CellKind {
  if (i < 0 || j < 0 || i >= GW || j >= GH) return "void";
  if (j === 0 || j === GH - 1) {
    const [a, b] = DOCK_RANGES[Math.min(dockLevel, DOCK_RANGES.length - 1)];
    return i >= a && i <= b ? "dock" : "void";
  }
  return deckCache[i][j];
}

/* ---------- hull outline ---------- */
const OUT: [number, number][] = [];
for (const [x, w] of HALF) OUT.push([x * CELL, w * CELL]);
for (let k = HALF.length - 2; k >= 1; k--) OUT.push([HALF[k][0] * CELL, -HALF[k][1] * CELL]);
// start at bow tip, go starboard -> stern -> port (closed loop)
OUT.length = 0;
for (let k = HALF.length - 1; k >= 0; k--) OUT.push([HALF[k][0] * CELL, HALF[k][1] * CELL]);
for (let k = 0; k < HALF.length; k++) if (HALF[k][1] > 0 || k === 0) OUT.push([HALF[k][0] * CELL, -HALF[k][1] * CELL]);
export const OUTLINE = OUT;

const lit = (c: V3, n: V3): V3 => {
  const lam = Math.max(0, n[0] * LIGHT.dir[0] + n[1] * LIGHT.dir[1] + n[2] * LIGHT.dir[2]);
  const b = 0.8 + 0.2 * (n[2] * 0.5 + 0.5);
  return [0, 1, 2].map((k) => Math.min(255, c[k] * (LIGHT.amb[k] * 0.9 * b + LIGHT.sun[k] * lam * 0.68))) as V3;
};
const rgb = (c: V3, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export interface ShipLayers {
  cv: HTMLCanvasElement[];
  ox: number;
  oy: number;
  s: number;
}
const MINX = -560,
  MAXX = 580,
  MINY = -330,
  MAXY = 430;
const SC = 1.6;

function mkCanvas() {
  const c = document.createElement("canvas");
  c.width = Math.ceil((MAXX - MINX) * SC);
  c.height = Math.ceil((MAXY - MINY) * SC);
  const ctx = c.getContext("2d")!;
  ctx.setTransform(SC, 0, 0, SC, -MINX * SC, -MINY * SC);
  return { c, ctx };
}
const P = (x: number, y: number, z: number): [number, number] => [x - y, (x + y) * 0.5 - z];
function path(ctx: CanvasRenderingContext2D, pts: [number, number][], z: number, close = true) {
  ctx.beginPath();
  pts.forEach((p, k) => {
    const [a, b] = P(p[0], p[1], z);
    k ? ctx.lineTo(a, b) : ctx.moveTo(a, b);
  });
  if (close) ctx.closePath();
}
const outN = (a: [number, number], b: [number, number]): [number, number] => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  let nx = dy / l,
    ny = -dx / l;
  const mx = (a[0] + b[0]) / 2 - 20,
    my = (a[1] + b[1]) / 2;
  if (nx * mx + ny * my < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
};
const isNear = (n: [number, number]) => n[0] + n[1] > 0.05;

function face(pts: V3[], c: V3, n: [number, number, number], extra?: { e?: boolean; a?: number }) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length,
    cy = pts.reduce((s, p) => s + p[1], 0) / pts.length,
    cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  return solidPoly(pts, c, [cx - n[0] * 100, cy - n[1] * 100, cz - n[2] * 100], extra);
}

function railLine(ctx: CanvasRenderingContext2D, pts: [number, number][], z0: number, h: number, spacing: number) {
  // posts + rail along polyline
  ctx.save();
  ctx.lineCap = "round";
  const col = rgb(lit(C.brass, [0, 0.7, 0.7]));
  const dark = rgb(lit(C.dark, [0, 0.7, 0.7]));
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k],
      b = pts[k + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / spacing));
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const x = a[0] + (b[0] - a[0]) * t,
        y = a[1] + (b[1] - a[1]) * t;
      const [p0x, p0y] = P(x, y, z0),
        [p1x, p1y] = P(x, y, z0 + h);
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.stroke();
    }
  }
  for (const hh of [h, h * 0.5]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = hh === h ? 2 : 1.1;
    ctx.beginPath();
    pts.forEach((p, k) => {
      const [a, b] = P(p[0], p[1], z0 + hh);
      k ? ctx.lineTo(a, b) : ctx.moveTo(a, b);
    });
    ctx.stroke();
  }
  ctx.restore();
}

function dockPlatform(side: number, i0: number, i1: number): Model {
  const x0 = (i0 - GW / 2) * CELL,
    x1 = (i1 + 1 - GW / 2) * CELL;
  const cx = (x0 + x1) / 2,
    w = x1 - x0;
  const y = side * 4 * CELL;
  const parts: Model[] = [
    box(cx, y, -15, w, CELL - 1, 9, C.dark, { top: C.darker }),
    box(cx, y, -23, w - 20, CELL - 14, 8, C.darker),
    box(cx, y + side * 19, -15, w, 3, 11, C.brass),
  ];
  for (let x = x0 + CELL / 2; x < x1; x += CELL * 2) {
    parts.push(tube([x, side * 3.35 * CELL, -8], [x, y - side * 10, -22], 2.4, 2.4, 6, C.steel));
    parts.push(box(x, y, -30, 10, 14, 6, C.dark));
  }
  // corner lamp posts
  for (const px of [x0 + 6, x1 - 6]) parts.push(tube([px, y + side * 17, -6], [px, y + side * 17, 12], 1.6, 1.6, 6, C.dark), box(px, y + side * 17, 12, 4, 4, 3, hex("#ffe6a0"), { e: true }));
  return merge(...parts);
}

export function renderLayers(dockLevel: number): ShipLayers {
  const L1 = mkCanvas(),
    L2 = mkCanvas(),
    L3 = mkCanvas(),
    L4 = mkCanvas();
  const [d0, d1] = DOCK_RANGES[Math.min(dockLevel, DOCK_RANGES.length - 1)];
  const rand = mulberry(7);
  const N = OUT.length;

  /* ---- L1: port dock, hull, deck ---- */
  {
    const ctx = L1.ctx;
    ctx.save();
    // soft glow beneath handled dynamically
    drawModel(ctx, dockPlatform(-1, d0, d1), { x: 0, y: 0, z: 0 });
    // dock top texture
    const x0 = (d0 - GW / 2) * CELL,
      x1 = (d1 + 1 - GW / 2) * CELL;
    docktop(ctx, -1, x0, x1);
    railLine(ctx, [[x0 + 2, -3.5 * CELL], [x0 + 2, -4.5 * CELL + 2], [x1 - 2, -4.5 * CELL + 2], [x1 - 2, -3.5 * CELL]], -6, 15, 40);
    ctx.restore();

    // hull rings
    const rings = [
      { z: 0, lf: 1, wf: 1 },
      { z: -7, lf: 1, wf: 0.99 },
      { z: -30, lf: 0.985, wf: 0.93 },
      { z: -48, lf: 0.94, wf: 0.72 },
      { z: -80, lf: 0.8, wf: 0.3 },
    ];
    const cols: V3[] = [C.brass, C.navy, hex("#8c4a30"), hex("#5c3024")];
    const hull: Model = [];
    for (let k = 0; k < N; k++) {
      const a = OUT[k],
        b = OUT[(k + 1) % N];
      const n = outN(a, b);
      for (let r = 0; r < 4; r++) {
        const R0 = rings[r],
          R1 = rings[r + 1];
        const pt = (p: [number, number], R: { z: number; lf: number; wf: number }): V3 => [20 + (p[0] - 20) * R.lf, p[1] * R.wf, R.z];
        let c = cols[r];
        if (r === 1 && k % 2 === 1) c = C.navy2;
        hull.push(face([pt(a, R0), pt(b, R0), pt(b, R1), pt(a, R1)], c, [n[0], n[1], -0.35]));
      }
    }
    drawModel(ctx, hull, { x: 0, y: 0, z: 0 });
    // portholes
    const det: Model = [];
    for (let k = 0; k < N; k++) {
      const a = OUT[k],
        b = OUT[(k + 1) % N];
      const n = outN(a, b);
      if (!isNear(n)) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cnt = Math.floor(len / 40);
      for (let q = 0; q < cnt; q++) {
        const t = (q + 0.5) / cnt;
        const x = a[0] + (b[0] - a[0]) * t,
          y = a[1] + (b[1] - a[1]) * t;
        const ux = (b[0] - a[0]) / len,
          uy = (b[1] - a[1]) / len;
        const hw2 = 6;
        const sh = 0.985;
        const qx = 20 + (x - 20) * sh + n[0] * 0.8,
          qy = y * 0.965 + n[1] * 0.8;
        det.push(face([[qx - ux * hw2, qy - uy * hw2, -12], [qx + ux * hw2, qy + uy * hw2, -12], [qx + ux * hw2, qy + uy * hw2, -23], [qx - ux * hw2, qy - uy * hw2, -23]], hex("#ffd78a"), [n[0], n[1], 0], { e: true }));
        det.push(hullFrame(qx, qy, ux, uy, n, hw2));
      }
    }
    // frames drawn first (behind windows)
    drawModel(ctx, det.filter((f) => !f.e), { x: 0, y: 0, z: 0 });
    drawModel(ctx, det.filter((f) => f.e), { x: 0, y: 0, z: 0 });

    // deck surface
    const pts = OUT;
    const deckCol = lit(hex("#c79a60"), [0, 0, 1]);
    ctx.save();
    path(ctx, pts, 0);
    ctx.fillStyle = rgb(deckCol);
    ctx.fill();
    ctx.clip();
    // plank strips
    for (let y = -170; y < 170; y += 9) {
      const v = (rand() - 0.5) * 0.12;
      ctx.fillStyle = v > 0 ? `rgba(255,236,200,${v})` : `rgba(40,20,0,${-v})`;
      const [a0, b0] = P(-320, y, 0),
        [a1, b1] = P(360, y, 0),
        [a2, b2] = P(360, y + 9, 0),
        [a3, b3] = P(-320, y + 9, 0);
      ctx.beginPath();
      ctx.moveTo(a0, b0);
      ctx.lineTo(a1, b1);
      ctx.lineTo(a2, b2);
      ctx.lineTo(a3, b3);
      ctx.fill();
      ctx.strokeStyle = "rgba(60,30,8,0.28)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(a0, b0);
      ctx.lineTo(a1, b1);
      ctx.stroke();
      // butt joints
      for (let x = -320 + rand() * 60; x < 360; x += 50 + rand() * 90) {
        const [jx, jy] = P(x, y, 0),
          [kx, ky] = P(x, y + 9, 0);
        ctx.beginPath();
        ctx.moveTo(jx, jy);
        ctx.lineTo(kx, ky);
        ctx.stroke();
      }
    }
    // cell grid hint
    ctx.strokeStyle = "rgba(60,30,8,0.18)";
    ctx.lineWidth = 1;
    for (let i = 0; i < GW; i++)
      for (let j = 1; j < GH - 1; j++) {
        if (deckCache[i][j] !== "deck") continue;
        const c = cellCenter(i, j),
          h = CELL / 2 - 1.5;
        path(ctx, [[c.x - h, c.y - h], [c.x + h, c.y - h], [c.x + h, c.y + h], [c.x - h, c.y + h]], 0);
        ctx.stroke();
      }
    // centre lane
    ctx.strokeStyle = "rgba(245,230,190,0.42)";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([14, 12]);
    path(ctx, [[-110, 0], [270, 0]], 0, false);
    ctx.stroke();
    ctx.setLineDash([]);
    // AO along rim
    path(ctx, pts, 0);
    ctx.strokeStyle = "rgba(30,18,6,0.35)";
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = "rgba(30,18,6,0.28)";
    ctx.lineWidth = 6;
    ctx.stroke();
    // hatches / decals
    for (const [i, j] of [[6, 2], [11, 6], [7, 6], [12, 3]] as number[][]) {
      if (deckCache[i][j] !== "deck") continue;
      const c = cellCenter(i, j);
      const h = 15;
      path(ctx, [[c.x - h, c.y - h], [c.x + h, c.y - h], [c.x + h, c.y + h], [c.x - h, c.y + h]], 0);
      ctx.fillStyle = "rgba(58,40,24,0.55)";
      ctx.fill();
      ctx.strokeStyle = rgb(lit(C.brass, [0, 0, 1]), 0.8);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let q = -10; q <= 10; q += 7) {
        path(ctx, [[c.x + q, c.y - h + 3], [c.x + q, c.y + h - 3]], 0, false);
        ctx.strokeStyle = "rgba(20,12,4,0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.restore();
    // shadow of bridge etc. on deck
    ctx.save();
    path(ctx, pts, 0);
    ctx.clip();
    ctx.fillStyle = "rgba(20,14,10,0.26)";
    for (const [x, y, r] of [[-240, 0, 66], [-120, -40, 18], [-120, 40, 18], [80, 0, 12]] as number[][]) {
      ctx.beginPath();
      ctx.ellipse(...P(x + r * 0.6, y, 0), r * 1.5, r * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---- L2 far bulwark / L3 near bulwark ---- */
  {
    const Hb = 11;
    const far: Model = [],
      near: Model = [];
    for (let k = 0; k < N; k++) {
      const a = OUT[k],
        b = OUT[(k + 1) % N];
      const n = outN(a, b);
      const ia: [number, number] = [20 + (a[0] - 20) * 0.985, a[1] * 0.95],
        ib: [number, number] = [20 + (b[0] - 20) * 0.985, b[1] * 0.95];
      const nr = isNear(n);
      const tgt = nr ? near : far;
      const col: V3 = k % 2 ? C.navy : C.navy2;
      if (nr) tgt.push(face([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], Hb], [a[0], a[1], Hb]], col, [n[0], n[1], 0]));
      else tgt.push(face([[ia[0], ia[1], 0], [ib[0], ib[1], 0], [ib[0], ib[1], Hb], [ia[0], ia[1], Hb]], hex("#b48650"), [-n[0], -n[1], 0]));
      tgt.push(face([[a[0], a[1], Hb], [b[0], b[1], Hb], [ib[0], ib[1], Hb], [ia[0], ia[1], Hb]], C.brass, [0, 0, 1]));
      if (nr) tgt.push(face([[a[0], a[1], Hb - 3], [b[0], b[1], Hb - 3], [b[0], b[1], Hb - 5.5], [a[0], a[1], Hb - 5.5]], C.brass, [n[0], n[1], 0]));
    }
    drawModel(L2.ctx, far, { x: 0, y: 0, z: 0 });
    drawModel(L3.ctx, near, { x: 0, y: 0, z: 0 });
    // rails
    const farPts: [number, number][][] = [],
      nearPts: [number, number][][] = [];
    let cur: [number, number][] = [];
    let curNear: boolean | null = null;
    for (let k = 0; k < N; k++) {
      const a = OUT[k],
        b = OUT[(k + 1) % N];
      const nr = isNear(outN(a, b));
      if (curNear === null || curNear !== nr) {
        if (cur.length) (curNear ? nearPts : farPts).push(cur);
        cur = [a];
        curNear = nr;
      }
      cur.push(b);
    }
    if (cur.length) (curNear ? nearPts : farPts).push(cur);
    for (const p of farPts) railLine(L2.ctx, p, Hb, 12, 38);
    for (const p of nearPts) railLine(L3.ctx, p, Hb, 12, 38);

    // starboard dock + rail
    const x0 = (d0 - GW / 2) * CELL,
      x1 = (d1 + 1 - GW / 2) * CELL;
    drawModel(L3.ctx, dockPlatform(1, d0, d1), { x: 0, y: 0, z: 0 });
    docktop(L3.ctx, 1, x0, x1);
    railLine(L4.ctx, [[x0 + 2, 3.5 * CELL], [x0 + 2, 4.5 * CELL - 2], [x1 - 2, 4.5 * CELL - 2], [x1 - 2, 3.5 * CELL]], -6, 15, 40);
  }
  return { cv: [L1.c, L2.c, L3.c, L4.c], ox: MINX, oy: MINY, s: SC };
}

function hullFrame(qx: number, qy: number, ux: number, uy: number, n: [number, number], hw2: number) {
  const k = hw2 + 2.2;
  return face([[qx - ux * k, qy - uy * k, -10.4], [qx + ux * k, qy + uy * k, -10.4], [qx + ux * k, qy + uy * k, -24.6], [qx - ux * k, qy - uy * k, -24.6]], C.brass, [n[0], n[1], 0]);
}

function docktop(ctx: CanvasRenderingContext2D, side: number, x0: number, x1: number) {
  const y0 = side * 3.5 * CELL + side * 1,
    y1 = side * 4.5 * CELL - side * 1;
  const z = -6;
  ctx.save();
  path(ctx, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z);
  ctx.clip();
  ctx.strokeStyle = "rgba(10,14,22,0.35)";
  ctx.lineWidth = 0.8;
  for (let x = x0; x < x1; x += 8) {
    path(ctx, [[x, y0], [x, y1]], z, false);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  for (let y = Math.min(y0, y1); y < Math.max(y0, y1); y += 10) {
    path(ctx, [[x0, y], [x1, y]], z, false);
    ctx.stroke();
  }
  // hazard stripe on outer edge
  const ye = side * 4.5 * CELL - side * 5;
  for (let x = x0; x < x1; x += 12) {
    path(ctx, [[x, ye], [x + 6, ye], [x + 6, ye + side * 4], [x, ye + side * 4]], z);
    ctx.fillStyle = "rgba(255,200,60,0.55)";
    ctx.fill();
  }
  // cell borders
  ctx.strokeStyle = "rgba(255,230,160,0.2)";
  ctx.lineWidth = 1;
  for (let x = x0; x <= x1; x += CELL) {
    path(ctx, [[x, y0], [x, y1]], z, false);
    ctx.stroke();
  }
  ctx.restore();
}
