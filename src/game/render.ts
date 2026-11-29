import type { Game } from "./game";
import type { Building, Enemy } from "./types";
import { BMAP, ZONES, ENEMIES } from "./data";
import { buildingArt, enemyArt, SHIP } from "./models";
import { LIGHT, drawModel, drawRotor, isoCircle, setLight, softShadow, xf, type TF } from "./gfx";
import { CELL, TAU, V3, clamp, hex, lerp, mixC, mulberry, rnd, smooth } from "./util";
import { GH, GW, OUTLINE, cellCenter, cellKind, renderLayers, type ShipLayers } from "./ship";
import { fxs, parts } from "./fx";
import { C } from "./models";

const DECK = 4;
const P = (x: number, y: number, z: number): [number, number] => [x - y, (x + y) * 0.5 - z];

/* ---------------- sprite caches ---------------- */
function cv(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
const glowCache = new Map<number, HTMLCanvasElement>();
function glowSprite(r: number, g: number, b: number) {
  const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
  let c = glowCache.get(key);
  if (!c) {
    c = cv(64, 64);
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    const R = (r >> 4) * 17,
      G = (g >> 4) * 17,
      B = (b >> 4) * 17;
    gr.addColorStop(0, `rgba(${R},${G},${B},1)`);
    gr.addColorStop(0.35, `rgba(${R},${G},${B},0.55)`);
    gr.addColorStop(1, `rgba(${R},${G},${B},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    glowCache.set(key, c);
  }
  return c;
}
const smokeSprites: HTMLCanvasElement[] = [];
function buildSmoke() {
  for (const v of [30, 130, 235]) {
    const c = cv(64, 64);
    const x = c.getContext("2d")!;
    for (let k = 0; k < 5; k++) {
      const ox = 32 + (k % 3 - 1) * 8 + rnd(-4, 4),
        oy = 32 + (Math.floor(k / 2) - 1) * 7 + rnd(-4, 4);
      const gr = x.createRadialGradient(ox, oy, 0, ox, oy, 20);
      gr.addColorStop(0, `rgba(${v},${v},${v + 8},0.55)`);
      gr.addColorStop(1, `rgba(${v},${v},${v + 8},0)`);
      x.fillStyle = gr;
      x.fillRect(0, 0, 64, 64);
    }
    smokeSprites.push(c);
  }
}

function buildCloud(seed: number, col: V3): HTMLCanvasElement {
  const w = 320,
    h = 160;
  const c = cv(w, h);
  const x = c.getContext("2d")!;
  const rand = mulberry(seed);
  const pu: [number, number, number][] = [];
  for (let k = 0; k < 11; k++) pu.push([w * (0.18 + 0.64 * rand()), h * (0.42 + 0.16 * rand()) - (k > 6 ? h * 0.1 : 0), h * (0.18 + 0.2 * rand())]);
  const shade = mixC(col, [110, 135, 190], 0.45);
  for (const [px, py, r] of pu) {
    const g = x.createRadialGradient(px, py + r * 0.4, 0, px, py + r * 0.4, r * 1.15);
    g.addColorStop(0, `rgba(${shade[0] | 0},${shade[1] | 0},${shade[2] | 0},0.7)`);
    g.addColorStop(1, `rgba(${shade[0] | 0},${shade[1] | 0},${shade[2] | 0},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  for (const [px, py, r] of pu) {
    const g = x.createRadialGradient(px - r * 0.2, py - r * 0.25, 0, px, py, r);
    g.addColorStop(0, `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},0.98)`);
    g.addColorStop(0.6, `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},0.75)`);
    g.addColorStop(1, `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  return c;
}

interface Cloud {
  x: number;
  y: number;
  v: number;
  s: number;
  a: number;
}
interface CloudLayer {
  items: Cloud[];
  f: number;
}

export class Renderer {
  ctx: CanvasRenderingContext2D;
  dpr = 1;
  W = 0;
  H = 0;
  layers: ShipLayers | null = null;
  layerKey = "";
  cloudSprites: HTMLCanvasElement[] = [];
  cloudKey = "";
  low: CloudLayer[] = [];
  high: CloudLayer;
  islands: { x: number; y: number; s: number; v: number }[] = [];
  streaks: { x: number; y: number; l: number; a: number; f: number }[] = [];
  stars: { x: number; y: number; s: number; p: number }[] = [];
  rain: { x: number; y: number; l: number }[] = [];
  lightning = { t: 8, flash: 0, bolt: 0, pts: [] as number[] };
  curZone = ZONES[0];
  night = 0;
  rainAmt = 0;
  last = 0;
  scrollT = 0;
  indicatorT = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    buildSmoke();
    const rand = mulberry(11);
    const mk = (n: number, smin: number, smax: number, a: number, f: number): CloudLayer => ({
      f,
      items: Array.from({ length: n }, () => ({ x: rand() * 2 - 1, y: rand() * 2 - 1, v: Math.floor(rand() * 4), s: smin + rand() * (smax - smin), a })),
    });
    this.low = [mk(16, 1.8, 2.8, 0.6, 0.3), mk(22, 1.2, 2, 0.8, 0.6), mk(12, 0.9, 1.5, 0.92, 1.0)];
    this.high = mk(6, 0.8, 1.4, 0.3, 1.35);
    for (let i = 0; i < 5; i++) this.islands.push({ x: rand() * 2 - 1, y: rand() * 2 - 1, s: 0.7 + rand() * 0.8, v: i });
    for (let i = 0; i < 40; i++) this.streaks.push({ x: rand(), y: rand(), l: 60 + rand() * 140, a: 0.08 + rand() * 0.2, f: 1 + rand() * 1.5 });
    for (let i = 0; i < 140; i++) this.stars.push({ x: rand(), y: rand() * 0.7, s: 0.6 + rand() * 1.4, p: rand() * TAU });
    for (let i = 0; i < 90; i++) this.rain.push({ x: rand(), y: rand(), l: 14 + rand() * 22 });
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (this.W !== w || this.H !== h || this.dpr !== dpr) {
      this.W = w;
      this.H = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  /* ---------------- main ---------------- */
  draw(g: Game, nowMs: number) {
    this.resize();
    const dt = Math.min(0.05, (nowMs - this.last) / 1000 || 0.016);
    this.last = nowMs;
    const ctx = this.ctx,
      W = this.W,
      H = this.H,
      dpr = this.dpr;
    const zoom = clamp(Math.min(W / 1350, H / 960), 0.42, 1.5);
    const bob = Math.sin(g.t * 0.9) * 3.5 + Math.sin(g.t * 1.7 + 1) * 1.3;
    const shx = (Math.random() - 0.5) * g.shakeAmt,
      shy = (Math.random() - 0.5) * g.shakeAmt;
    const cx = W / 2,
      cy = H * 0.5 - 30 * zoom;
    g.view = { w: W, h: H, cx, cy, zoom, halfW: W / 2, halfH: H / 2, bob };

    this.updateZone(g);
    const z = this.curZone;
    const tAnim = g.t;

    /* sky (screen space) */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawSky(ctx, z, W, H, tAnim);

    /* iso space */
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (cx + shx), dpr * (cy + shy));
    const bw = W / zoom / 2 + 420,
      bh = H / zoom / 2 + 300;
    this.scrollT += dt;
    const wind = g.phase === "play" || g.phase === "menu" || g.phase === "over" ? (g.paused ? 0 : g.wind || 110) : 0;
    this.refreshClouds(z);

    // lower cloud layers 0,1
    this.drawCloudLayer(ctx, this.low[0], bw, bh, wind, dt, 130);
    // islands (very far)
    for (const isl of this.islands) {
      isl.x -= (wind * 0.2 * dt) / bw;
      isl.y -= (wind * 0.1 * dt) / bh;
      if (isl.x < -1) isl.x += 2;
      if (isl.y < -1) isl.y += 2;
      this.drawIsland(ctx, isl.x * bw, isl.y * bh + 140, isl.s, isl.v, z);
    }
    this.drawCloudLayer(ctx, this.low[1], bw, bh, wind, dt, 60);
    // ship shadow on clouds
    this.drawShipShadow(ctx, tAnim);
    // enemy cloud shadows
    ctx.fillStyle = "rgba(20,30,70,0.13)";
    for (const e of g.enemies) {
      if (e.dying) continue;
      const [sx, sy] = P(e.x, e.y, -330);
      ctx.beginPath();
      ctx.ellipse(sx, sy, e.r * 1.1, e.r * 0.55, 0, 0, TAU);
      ctx.fill();
    }
    this.drawCloudLayer(ctx, this.low[2], bw, bh, wind, dt, 0);
    // levitation glow
    this.drawUnderGlow(ctx, tAnim);

    /* ship */
    const key = `${g.dockLevel}|${Math.round(LIGHT.amb[0] * 20)}|${Math.round(LIGHT.sun[1] * 20)}|${Math.round(LIGHT.amb[2] * 20)}|${Math.round(LIGHT.sun[2] * 20)}`;
    if (!this.layers || key !== this.layerKey) {
      this.layers = renderLayers(g.dockLevel);
      this.layerKey = key;
    }
    ctx.save();
    ctx.translate(0, bob);
    ctx.rotate(Math.sin(g.t * 0.7) * 0.0035);
    this.drawShip(ctx, g, tAnim);
    ctx.restore();

    /* enemies */
    const es = [...g.enemies].sort((a, b) => a.x + a.y + a.z - (b.x + b.y + b.z));
    for (const e of es) this.drawEnemy(ctx, e, g, tAnim);

    /* projectiles */
    this.drawProjs(ctx, g);
    /* fx & particles */
    this.drawFx(ctx, g);
    this.drawParticles(ctx);

    // high clouds & streaks
    this.drawCloudLayer(ctx, this.high, bw, bh, wind, dt, -200);

    /* overlay screen space */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawStreaks(ctx, W, H, wind, dt);
    this.drawWeather(ctx, W, H, dt, g);
    this.drawOffscreen(ctx, g);
    this.drawVignette(ctx, W, H, g);
  }

  /* ---------------- zone / light ---------------- */
  updateZone(g: Game) {
    const a = ZONES[g.zoneFrom],
      b = ZONES[g.zoneTo];
    const t = smooth(g.zoneT);
    const z = {
      name: b.name,
      top: mixC(a.top, b.top, t),
      mid: mixC(a.mid, b.mid, t),
      bot: mixC(a.bot, b.bot, t),
      cloud: mixC(a.cloud, b.cloud, t),
      amb: mixC(a.amb, b.amb, t),
      sun: mixC(a.sun, b.sun, t),
      rain: lerp(a.rain, b.rain, t),
      night: lerp(a.night, b.night, t),
      sunPos: lerp(a.sunPos, b.sunPos, t),
    };
    this.curZone = z;
    setLight(z.amb, z.sun, z.night);
    this.night = z.night;
    this.rainAmt = z.rain;
  }

  refreshClouds(z: { cloud: V3 }) {
    const k = z.cloud.map((v) => Math.round(v / 10)).join(",");
    if (k !== this.cloudKey) {
      this.cloudKey = k;
      this.cloudSprites = [1, 2, 3, 4].map((s) => buildCloud(s * 17, z.cloud));
    }
  }

  drawSky(ctx: CanvasRenderingContext2D, z: ReturnType<Renderer["updateZoneType"]>, W: number, H: number, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    const c = (v: V3) => `rgb(${v[0] | 0},${v[1] | 0},${v[2] | 0})`;
    g.addColorStop(0, c(z.top));
    g.addColorStop(0.5, c(z.mid));
    g.addColorStop(1, c(z.bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // sun glow
    const sx = W * (0.12 + 0.7 * z.sunPos),
      sy = H * (0.1 + 0.12 * (1 - z.sunPos));
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.7);
    const sc = z.sun;
    sg.addColorStop(0, `rgba(${sc[0] * 255 | 0},${sc[1] * 255 | 0},${sc[2] * 255 | 0},${0.5 * (1 - z.night * 0.7)})`);
    sg.addColorStop(0.25, `rgba(${sc[0] * 255 | 0},${sc[1] * 255 | 0},${sc[2] * 255 | 0},${0.14 * (1 - z.night * 0.7)})`);
    sg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
    if (z.night < 0.8) {
      ctx.fillStyle = `rgba(255,250,235,${0.9 * (1 - z.night)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 22, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(230,240,255,0.9)";
      ctx.beginPath();
      ctx.arc(sx, sy, 20, 0, TAU);
      ctx.fill();
      ctx.fillStyle = c(z.top);
      ctx.beginPath();
      ctx.arc(sx + 8, sy - 4, 18, 0, TAU);
      ctx.fill();
    }
    if (z.night > 0.3) {
      for (const s of this.stars) {
        ctx.globalAlpha = clamp((z.night - 0.3) * 1.4, 0, 1) * (0.5 + 0.5 * Math.sin(t * 2 + s.p));
        ctx.fillStyle = "#fff";
        ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }
    if (z.night > 0.9) {
      ctx.globalCompositeOperation = "lighter";
      for (let band = 0; band < 3; band++) {
        const gr = ctx.createLinearGradient(0, H * 0.05, 0, H * 0.45);
        gr.addColorStop(0, "rgba(60,255,160,0)");
        gr.addColorStop(0.5, band === 1 ? "rgba(170,90,255,0.16)" : "rgba(60,255,170,0.16)");
        gr.addColorStop(1, "rgba(60,255,160,0)");
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(0, H * 0.5);
        for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H * (0.2 + band * 0.05) + Math.sin(x * 0.004 + t * 0.4 + band * 2) * 40 + Math.sin(x * 0.011 - t * 0.3) * 14);
        ctx.lineTo(W, H * 0.55);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
  }
  updateZoneType() {
    return ZONES[0];
  }

  drawCloudLayer(ctx: CanvasRenderingContext2D, L: CloudLayer, bw: number, bh: number, wind: number, dt: number, yoff: number) {
    const dx = (wind * L.f * dt) / bw,
      dy = (wind * L.f * 0.5 * dt) / bh;
    const sprites = this.cloudSprites;
    for (const c of L.items) {
      c.x -= dx;
      c.y -= dy;
      if (c.x < -1) c.x += 2;
      if (c.y < -1) c.y += 2;
      const w = 320 * c.s,
        h = 160 * c.s;
      ctx.globalAlpha = c.a;
      ctx.drawImage(sprites[c.v], c.x * bw - w / 2, c.y * bh - h / 2 + yoff, w, h);
    }
    ctx.globalAlpha = 1;
  }

  drawIsland(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, v: number, z: { bot: V3; mid: V3 }) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const haze = (c: V3, k = 0.3) => {
      const m = mixC(c, z.bot, k);
      return `rgb(${m[0] | 0},${m[1] | 0},${m[2] | 0})`;
    };
    // rock underside
    ctx.beginPath();
    ctx.moveTo(-150, 0);
    const pts = [[-110, 40], [-70, 70], [-40, 140], [0, 190], [30, 120], [60, 70], [110, 40], [150, 0]];
    pts.forEach(([a, b]) => ctx.lineTo(a + (v % 2) * 6, b));
    ctx.closePath();
    const gr = ctx.createLinearGradient(0, 0, 0, 190);
    gr.addColorStop(0, haze([140, 110, 90], 0.3));
    gr.addColorStop(1, haze([80, 70, 80], 0.45));
    ctx.fillStyle = gr;
    ctx.fill();
    // top
    ctx.beginPath();
    ctx.ellipse(0, 0, 150, 52, 0, 0, TAU);
    ctx.fillStyle = haze([110, 170, 90], 0.3);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -4, 128, 40, 0, 0, TAU);
    ctx.fillStyle = haze([140, 200, 100], 0.28);
    ctx.fill();
    // trees
    ctx.fillStyle = haze([60, 120, 70], 0.3);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + v;
      const tx = Math.cos(a) * 80 * (0.4 + (k % 3) * 0.2),
        ty = Math.sin(a) * 24 * (0.4 + (k % 3) * 0.2) - 8;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 22);
      ctx.lineTo(tx - 9, ty);
      ctx.lineTo(tx + 9, ty);
      ctx.fill();
    }
    ctx.restore();
  }

  drawShipShadow(ctx: CanvasRenderingContext2D, t: number) {
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = `rgba(15,25,60,${0.05})`;
      ctx.beginPath();
      OUTLINE.forEach((p, i) => {
        const s = 1 - k * 0.06;
        const [sx, sy] = P(p[0] * s + 20 + Math.sin(t * 0.5) * 3, p[1] * s * 1.05, -330);
        i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
    }
  }

  drawUnderGlow(ctx: CanvasRenderingContext2D, t: number) {
    ctx.globalCompositeOperation = "lighter";
    for (const x of [-150, 10, 170]) {
      const [sx, sy] = P(x, 0, -92);
      const a = 0.32 + 0.1 * Math.sin(t * 3 + x);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 90);
      g.addColorStop(0, `rgba(120,230,255,${a})`);
      g.addColorStop(1, "rgba(60,160,255,0)");
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1.2, 0.6);
      ctx.translate(-sx, -sy);
      ctx.fillRect(sx - 100, sy - 100, 200, 200);
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  /* ---------------- ship ---------------- */
  blit(ctx: CanvasRenderingContext2D, i: number) {
    const L = this.layers!;
    const c = L.cv[i];
    ctx.drawImage(c, L.ox, L.oy, c.width / L.s, c.height / L.s);
  }

  drawShip(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    this.blit(ctx, 0);
    // port side (far) stuff
    this.drawNacelle(ctx, -1, t);
    const dockB = g.buildings.filter((b) => b.j === 0);
    for (const b of dockB.sort((a, c) => a.x + a.y - (c.x + c.y))) this.drawBuilding(ctx, b, g, t);
    this.blit(ctx, 1);
    // deck overlays
    this.drawDeckOverlay(ctx, g, t);
    const items: { d: number; f: () => void }[] = [];
    for (const b of g.buildings) if (b.j !== 0 && b.j !== GH - 1) items.push({ d: b.x + b.y + (b.w - 1) * 20, f: () => this.drawBuilding(ctx, b, g, t) });
    items.push({ d: -240, f: () => this.drawBridge(ctx, t) });
    for (const y of [-40, 40]) items.push({ d: -120 + y, f: () => drawModel(ctx, SHIP.funnel, { x: -120, y, z: 0 }) });
    items.push({ d: 80, f: () => drawModel(ctx, SHIP.mast, { x: 80, y: 0, z: 0 }) });
    items.push({ d: 280, f: () => drawModel(ctx, SHIP.winch, { x: 280, y: 0, z: 0 }) });
    items.push({ d: 330, f: () => drawModel(ctx, SHIP.figure, { x: 300, y: 0, z: 0 }) });
    items.sort((a, b) => a.d - b.d);
    for (const it of items) it.f();
    this.drawRigging(ctx, t);
    this.drawShields(ctx, g, t);
    this.blit(ctx, 2);
    this.drawNacelle(ctx, 1, t);
    const dockS = g.buildings.filter((b) => b.j === GH - 1);
    for (const b of dockS.sort((a, c) => a.x + a.y - (c.x + c.y))) this.drawBuilding(ctx, b, g, t);
    this.blit(ctx, 3);
    this.drawSelection(ctx, g, t);
  }

  drawNacelle(ctx: CanvasRenderingContext2D, side: number, t: number) {
    const y = side * 152;
    // strut
    drawModel(ctx, SHIP.nacelle, { x: -262, y, z: -20 });
    const tf: TF = { x: -262, y, z: -20 };
    this.drawProp(ctx, tf, -26, 0, 0, 20, t * 40 + side, 4);
    // exhaust glow
    const [sx, sy] = P(-290, y, -20);
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 26);
    g.addColorStop(0, "rgba(140,230,255,0.5)");
    g.addColorStop(1, "rgba(60,160,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(sx - 30, sy - 30, 60, 60);
    ctx.globalCompositeOperation = "source-over";
  }

  drawProp(ctx: CanvasRenderingContext2D, tf: TF, lx: number, ly: number, lz: number, r: number, ang: number, blades: number) {
    const pts: [number, number][] = [];
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      const p = xf(tf, lx, ly + Math.cos(a) * r, lz + Math.sin(a) * r);
      pts.push([p[0] - p[1], (p[0] + p[1]) * 0.5 - p[2]]);
    }
    ctx.save();
    ctx.globalAlpha = (tf.alpha ?? 1) * 0.22;
    ctx.fillStyle = "#e8f0f8";
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.fill();
    ctx.globalAlpha = (tf.alpha ?? 1) * 0.8;
    ctx.strokeStyle = "#20252e";
    ctx.lineWidth = Math.max(1.4, r * 0.1);
    ctx.lineCap = "round";
    for (let b = 0; b < blades; b++) {
      const a = ang + (b / blades) * Math.PI * 2;
      const p0 = xf(tf, lx, ly, lz),
        p1 = xf(tf, lx, ly + Math.cos(a) * r, lz + Math.sin(a) * r);
      ctx.beginPath();
      ctx.moveTo(p0[0] - p0[1], (p0[0] + p0[1]) * 0.5 - p0[2]);
      ctx.lineTo(p1[0] - p1[1], (p1[0] + p1[1]) * 0.5 - p1[2]);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawBridge(ctx: CanvasRenderingContext2D, t: number) {
    drawModel(ctx, SHIP.bridge, { x: 0, y: 0, z: 0 });
    drawModel(ctx, SHIP.radar, { x: -258, y: 0, z: 134, yaw: t * 1.6 });
    // pennant
    this.flag(ctx, -258, 0, 150, t, [214, 70, 60], 26, 8);
  }

  flag(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, t: number, col: V3, len: number, h: number) {
    const n = 8;
    const top: [number, number][] = [],
      bot: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const wy = Math.sin(t * 7 - u * 4) * 4 * u;
      const droop = u * u * 2;
      top.push(P(x - u * len, y + wy, z - droop));
      bot.push(P(x - u * len, y + wy, z - h * (1 - u * 0.4) - droop));
    }
    ctx.beginPath();
    top.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    for (let i = n; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath();
    ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  drawRigging(ctx: CanvasRenderingContext2D, t: number) {
    ctx.save();
    ctx.strokeStyle = "rgba(60,40,24,0.75)";
    ctx.lineWidth = 0.9;
    const L = (a: number[], b: number[]) => {
      const p = P(a[0], a[1], a[2]),
        q = P(b[0], b[1], b[2]);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    };
    L([80, 0, 152], [385, 0, 36]);
    L([80, 0, 152], [-258, 0, 134]);
    L([80, 0, 124], [80, 150, 14]);
    L([80, 0, 124], [80, -150, 14]);
    L([80, 0, 124], [30, 138, 14]);
    L([80, 0, 124], [30, -138, 14]);
    ctx.restore();
    this.flag(ctx, 80, 0, 160, t, [225, 180, 60], 46, 20);
    this.flag(ctx, 80, 0, 160, t + 0.4, [196, 58, 52], 46, 9);
  }

  drawDeckOverlay(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    const diamond = (cxx: number, cyy: number, hx: number, hy: number, z: number) => {
      ctx.beginPath();
      const pts = [P(cxx - hx, cyy - hy, z), P(cxx + hx, cyy - hy, z), P(cxx + hx, cyy + hy, z), P(cxx - hx, cyy + hy, z)];
      pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.closePath();
    };
    // warn markers
    for (const f of fxs) {
      if (f.kind !== "warn") continue;
      const u = f.life / f.max;
      ctx.beginPath();
      isoCircle(ctx, f.x, f.y, 2, f.w);
      ctx.fillStyle = `rgba(255,70,50,${0.1 + 0.12 * Math.sin(t * 16)})`;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,90,70,0.8)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      isoCircle(ctx, f.x, f.y, 2, f.w * u);
      ctx.strokeStyle = "rgba(255,230,160,0.9)";
      ctx.stroke();
    }
    // build mode highlight
    if (g.buildKind && g.phase === "play") {
      const def = BMAP[g.buildKind];
      for (let i = 0; i < GW; i++)
        for (let j = 0; j < GH; j++) {
          const k = cellKind(i, j, g.dockLevel);
          if (k !== "deck" && k !== "dock") continue;
          if (g.grid[i][j]) continue;
          const ok = (def.zone === "both" || def.zone === k) && !(def.w > 1 && g.canPlace(def.id, i, j));
          if (!(def.zone === "both" || def.zone === k)) continue;
          if (def.w > 1 && !ok) continue;
          const c = cellCenter(i, j);
          diamond(c.x, c.y, CELL / 2 - 2, CELL / 2 - 2, k === "dock" ? -6 : 0);
          ctx.fillStyle = `rgba(110,255,170,${0.1 + 0.07 * pulse})`;
          ctx.fill();
          ctx.strokeStyle = "rgba(140,255,190,0.5)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      const h = g.hover;
      if (h) {
        const reason = g.canPlace(def.id, h.i, h.j);
        const aff = g.canAfford(g.costOf(def));
        const ok = !reason && aff;
        const c0 = cellCenter(h.i, h.j);
        const x = c0.x + ((def.w - 1) * CELL) / 2,
          y = c0.y + ((def.h - 1) * CELL) / 2;
        const k = cellKind(h.i, h.j, g.dockLevel);
        diamond(x, y, (def.w * CELL) / 2 - 1, (def.h * CELL) / 2 - 1, k === "dock" ? -6 : 0);
        ctx.fillStyle = ok ? "rgba(100,255,160,0.35)" : "rgba(255,80,70,0.38)";
        ctx.fill();
        ctx.strokeStyle = ok ? "#9fffc0" : "#ff8a7a";
        ctx.lineWidth = 2;
        ctx.stroke();
        // range
        const r = def.kind === "turret" ? (def.range ?? 0) * (1 + 0.07 * g.u("optics")) : def.radius ?? 0;
        if (r > 0 && (k === "deck" || k === "dock")) {
          ctx.beginPath();
          isoCircle(ctx, x, y, 0, r);
          ctx.strokeStyle = def.kind === "turret" ? "rgba(255,220,140,0.55)" : "rgba(120,255,180,0.55)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = def.kind === "turret" ? "rgba(255,220,140,0.06)" : "rgba(120,255,180,0.06)";
          ctx.fill();
        }
        if (k === "deck" || k === "dock") {
          const art = buildingArt(def.id, 1);
          this.drawBldModels(ctx, def.id, 1, x, y, Math.atan2(y, x + 300), { alpha: ok ? 0.75 : 0.45, t, z: k === "dock" ? -6 : DECK, scale: 1 });
          void art;
        }
      }
    }
  }

  drawSelection(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    const b = g.selected;
    if (!b) return;
    const def = BMAP[b.kind];
    const r = def.kind === "turret" ? g.tRange(b) : def.radius ?? 0;
    ctx.save();
    ctx.beginPath();
    isoCircle(ctx, b.x, b.y, 0, (b.w * CELL) / 2 + 2 + Math.sin(t * 5) * 1.5);
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (r > 0) {
      ctx.beginPath();
      isoCircle(ctx, b.x, b.y, 0, r);
      ctx.fillStyle = def.kind === "turret" ? "rgba(255,220,140,0.05)" : "rgba(120,255,180,0.06)";
      ctx.fill();
      ctx.strokeStyle = def.kind === "turret" ? "rgba(255,220,140,0.55)" : "rgba(120,255,180,0.55)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = -t * 20;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawShields(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    for (const b of g.buildings) {
      if (b.kind !== "shield" || b.built < 1) continue;
      const r = BMAP.shield.radius!;
      const f = b.shield / Math.max(1, b.shieldMax);
      const [sx, sy] = P(b.x, b.y, 0);
      const a = (0.05 + 0.1 * f) + b.shieldHit * 0.2;
      ctx.save();
      const h = r * 0.55;
      const gr = ctx.createRadialGradient(sx, sy - h * 0.5, r * 0.2, sx, sy - h * 0.3, r * 1.45);
      gr.addColorStop(0, `rgba(120,230,255,${a * 0.2})`);
      gr.addColorStop(0.85, `rgba(120,230,255,${a * 0.9})`);
      gr.addColorStop(1, `rgba(180,250,255,${a * 1.6})`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(sx, sy - h * 0.3, r * 1.414, r * 0.707 + h * 0.55, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(170,245,255,${0.2 + 0.4 * f + b.shieldHit * 0.4})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      isoCircle(ctx, b.x, b.y, 0, r);
      ctx.stroke();
      // hex shimmer
      ctx.globalAlpha = 0.12 + b.shieldHit * 0.4;
      ctx.strokeStyle = "#bff";
      ctx.lineWidth = 0.8;
      for (let k = 0; k < 6; k++) {
        const a2 = t * 0.3 + (k / 6) * TAU;
        ctx.beginPath();
        ctx.ellipse(sx, sy - h * 0.3, r * 1.414 * Math.abs(Math.cos(a2)), r * 0.707 + h * 0.55, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ---------------- buildings ---------------- */
  drawBuilding(ctx: CanvasRenderingContext2D, b: Building, g: Game, t: number) {
    const def = BMAP[b.kind];
    const art = buildingArt(b.kind, b.lvl);
    const z0 = b.j === 0 || b.j === GH - 1 ? -6 : DECK;
    softShadow(ctx, b.x + 8, b.y + 4, z0, 26 * b.w, 0.4);
    const e = b.built < 1 ? smooth(b.built) : 1;
    const opts = { alpha: e, t, z: z0, scale: 0.6 + 0.4 * e, flash: b.flash * 0.55, recoil: b.recoil, spin: b.spin, eff: b.eff, b };
    this.drawBldModels(ctx, b.kind, b.lvl, b.x, b.y, b.aim, opts);
    if (b.built < 1) {
      // sparks while constructing
      const [sx, sy] = P(b.x, b.y, z0 + 10);
      ctx.fillStyle = "rgba(255,230,160,0.8)";
      ctx.fillRect(sx + Math.sin(t * 30) * 12, sy - 6 * Math.random(), 2, 2);
    }
    // bars
    if (b.hp < b.maxHp - 0.5 || (def.kind === "turret" && false)) {
      const [sx, sy] = P(b.x, b.y, z0 + art.top + 8);
      const w = 30,
        f = clamp(b.hp / b.maxHp, 0, 1);
      ctx.fillStyle = "rgba(10,12,20,0.75)";
      ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 6);
      ctx.fillStyle = f > 0.5 ? "#6fe38a" : f > 0.25 ? "#ffcc4a" : "#ff5a4a";
      ctx.fillRect(sx - w / 2, sy, w * f, 4);
    }
    if (def.kind === "turret" && g.settings.grid && g.selected !== b && false) void 0;
  }

  drawBldModels(
    ctx: CanvasRenderingContext2D,
    kind: string,
    lvl: number,
    x: number,
    y: number,
    aim: number,
    o: { alpha?: number; t: number; z: number; scale?: number; flash?: number; recoil?: number; spin?: number; eff?: number; b?: Building }
  ) {
    const art = buildingArt(kind, lvl);
    const s = o.scale ?? 1,
      al = o.alpha ?? 1,
      fl = o.flash ?? 0;
    const t = o.t;
    drawModel(ctx, art.base, { x, y, z: o.z, s, alpha: al, flash: fl });
    const pz = o.z + art.pivot[2] * s;
    const eff = o.eff ?? 1;
    if (art.head) {
      if (kind === "tesla") {
        const pulse = 1 + 0.12 * Math.sin(t * 9) + (o.recoil ?? 0) * 0.5;
        drawModel(ctx, art.head, { x, y, z: pz, s: pulse * s, alpha: al });
        const [sx, sy] = P(x, y, pz);
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, 34);
        gr.addColorStop(0, `rgba(150,235,255,${0.55 * al})`);
        gr.addColorStop(1, "rgba(80,180,255,0)");
        ctx.fillStyle = gr;
        ctx.fillRect(sx - 36, sy - 36, 72, 72);
        ctx.globalCompositeOperation = "source-over";
        if (Math.random() < 0.3 * al) {
          const a = rnd(TAU);
          const ex = sx + Math.cos(a) * 16,
            ey = sy + Math.sin(a) * 12 - 6;
          ctx.strokeStyle = "rgba(190,240,255,0.9)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo((sx + ex) / 2 + rnd(-4, 4), (sy + ey) / 2 + rnd(-4, 4));
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      } else if (kind === "healer") {
        drawModel(ctx, art.head, { x, y, z: pz, s, alpha: al, yaw: t * (1.2 + eff * 2) });
        // drones
        for (let k = 0; k < 2; k++) {
          const a = t * 1.7 + k * Math.PI;
          const dx = x + Math.cos(a) * 24,
            dy = y + Math.sin(a) * 24,
            dz = o.z + 38 + Math.sin(t * 3 + k) * 3;
          const [sx, sy] = P(dx, dy, dz);
          ctx.fillStyle = `rgba(240,248,250,${al})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.2, 0, TAU);
          ctx.fill();
          ctx.fillStyle = `rgba(110,255,160,${al})`;
          ctx.beginPath();
          ctx.arc(sx, sy + 1, 1.5, 0, TAU);
          ctx.fill();
          drawRotor(ctx, { x: dx, y: dy, z: dz + 3 }, 0, 0, 0, 5, t * 40 + k, 2, "#33404e", 0.3);
        }
      } else if (kind === "shield") {
        drawModel(ctx, art.head, { x, y, z: pz + Math.sin(t * 2) * 2, s, alpha: al, yaw: t * 0.8 });
        const [sx, sy] = P(x, y, pz);
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, 30);
        gr.addColorStop(0, `rgba(120,230,255,${0.45 * al})`);
        gr.addColorStop(1, "rgba(80,180,255,0)");
        ctx.fillStyle = gr;
        ctx.fillRect(sx - 32, sy - 32, 64, 64);
        ctx.globalCompositeOperation = "source-over";
      } else {
        const pitch = art.pitch ?? 0;
        const rc = (o.recoil ?? 0) * art.recoil * s;
        const front = Math.cos(aim) + Math.sin(aim) > 0;
        const ht: TF = { x, y, z: pz, s, alpha: al, flash: fl, yaw: aim, pitch };
        const bt: TF = { x: x - Math.cos(aim) * rc, y: y - Math.sin(aim) * rc, z: pz, s, alpha: al, flash: fl, yaw: aim, pitch, roll: kind === "gatling" ? o.spin ?? 0 : 0 };
        if (front) {
          drawModel(ctx, art.head, ht);
          if (art.barrel) drawModel(ctx, art.barrel, bt);
        } else {
          if (art.barrel) drawModel(ctx, art.barrel, bt);
          drawModel(ctx, art.head, ht);
        }
      }
    } else if (art.barrel) {
      drawModel(ctx, art.barrel, { x, y, z: pz, s, alpha: al });
    }
    if (art.rotors) {
      for (const r of art.rotors) {
        const ang = t * (6 + eff * 14) * (kind === "gold" ? 1 : -1);
        drawRotor(ctx, { x, y, z: o.z, s, alpha: al }, r.x, r.y, r.z, r.r, ang, r.b, kind === "gold" ? "#a87a14" : "#2a2f3a", 0.2);
      }
    }
  }

  /* ---------------- enemies ---------------- */
  drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, g: Game, t: number) {
    const art = enemyArt(e.kind);
    const c = ctx.canvas;
    void c;
    const tf: TF = { x: e.x, y: e.y, z: e.z, yaw: e.hdg, roll: e.roll, pitch: e.pitch, flash: e.flash * 0.9 };
    // deck shadow
    const ck = cellKind(Math.floor(e.x / CELL + GW / 2), Math.floor(e.y / CELL + GH / 2), g.dockLevel);
    if (ck !== "void") softShadow(ctx, e.x + e.z * 0.3, e.y - e.z * 0.05, DECK, art.shadow * 0.9, 0.25);
    drawModel(ctx, art.body, tf);
    const rotAng = e.spin * 0.8;
    for (const r of art.rotors) this.rotorTF(ctx, tf, r.x, r.y, r.z, r.r, rotAng + r.x, r.b, e.kind);
    for (const p of art.props) this.drawProp(ctx, tf, p.x, p.y, p.z, p.r, e.spin * 0.9, p.b);
    if (e.stun > 0) {
      const [sx, sy] = P(e.x, e.y, e.z);
      ctx.strokeStyle = "rgba(160,235,255,0.9)";
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const a = rnd(TAU);
        ctx.moveTo(sx + Math.cos(a) * e.r * 0.5, sy + Math.sin(a) * e.r * 0.3);
        ctx.lineTo(sx + Math.cos(a + 1) * e.r, sy + Math.sin(a + 1) * e.r * 0.6);
        ctx.stroke();
      }
    }
    if (e.beam) this.drawLaser(ctx, e, t);
    if (e.hp < e.maxHp && !e.boss) {
      const [sx, sy] = P(e.x, e.y, e.z + e.r * 0.7 + 12);
      const w = Math.max(24, e.r * 1.1);
      const f = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = "rgba(10,12,20,0.7)";
      ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 5);
      ctx.fillStyle = "#ff6a58";
      ctx.fillRect(sx - w / 2, sy, w * f, 3);
    }
    if (g.selectedEnemy === e) {
      const [sx, sy] = P(e.x, e.y, e.z);
      ctx.strokeStyle = "#ff7a6a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, e.r * 1.2 + 6, e.r * 0.8 + 4, 0, 0, TAU);
      ctx.stroke();
    }
  }
  rotorTF(ctx: CanvasRenderingContext2D, tf: TF, x: number, y: number, z: number, r: number, ang: number, b: number, kind: string) {
    drawRotor(ctx, tf, x, y, z, r, ang, b, kind === "drone" ? "#161a22" : "#1c2230", kind === "heli" ? 0.2 : 0.28);
  }

  drawLaser(ctx: CanvasRenderingContext2D, e: Enemy, t: number) {
    const bm = e.beam!;
    const art = enemyArt(e.kind);
    const m = art.muzzles[0] ?? [150, 0, 6];
    const src = xf({ x: e.x, y: e.y, z: e.z, yaw: e.hdg }, 150, 0, 6);
    void m;
    const [sx, sy] = P(src[0], src[1], src[2]);
    const targetX = bm.on ? bm.tx : bm.a0,
      targetY = bm.on ? bm.ty : -130;
    const [tx, ty] = P(targetX, targetY, 4);
    ctx.save();
    if (!bm.on) {
      const u = bm.t / 2.2;
      ctx.strokeStyle = `rgba(255,80,200,${0.25 + 0.4 * Math.abs(Math.sin(t * 20))})`;
      ctx.lineWidth = 1 + u * 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      // sweep path preview
      const [ax, ay] = P(bm.a0, -130, 3),
        [bx, by] = P(bm.a1, 130, 3);
      ctx.strokeStyle = "rgba(255,90,170,0.5)";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      const gl = ctx.createRadialGradient(sx, sy, 0, sx, sy, 20 + u * 40);
      gl.addColorStop(0, "rgba(255,120,240,0.9)");
      gl.addColorStop(1, "rgba(255,60,200,0)");
      ctx.fillStyle = gl;
      ctx.fillRect(sx - 70, sy - 70, 140, 140);
    } else {
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,60,200,0.35)";
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,150,240,0.8)";
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.stroke();
      const gl = ctx.createRadialGradient(tx, ty, 0, tx, ty, 50);
      gl.addColorStop(0, "rgba(255,200,250,0.9)");
      gl.addColorStop(1, "rgba(255,60,200,0)");
      ctx.fillStyle = gl;
      ctx.fillRect(tx - 55, ty - 55, 110, 110);
    }
    ctx.restore();
  }

  /* ---------------- projectiles ---------------- */
  drawProjs(ctx: CanvasRenderingContext2D, g: Game) {
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";
    for (const p of g.projs) {
      const [sx, sy] = P(p.x, p.y, p.z);
      if (p.kind === "bullet" || p.kind === "ebullet") {
        const L = 0.032;
        const [ex, ey] = P(p.x - p.vx * L, p.y - p.vy * L, p.z - p.vz * L);
        const player = p.owner === "p";
        ctx.strokeStyle = player ? "rgba(255,200,90,0.5)" : "rgba(255,70,50,0.55)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = player ? "#fff6d0" : "#ffd0a0";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (p.kind === "flak") {
        const sp = glowSprite(255, 200, 100);
        ctx.drawImage(sp, sx - 9, sy - 9, 18, 18);
        ctx.fillStyle = "#fff";
        ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
      } else if (p.kind === "rocket" || p.kind === "erocket") {
        const sp = glowSprite(255, p.owner === "p" ? 180 : 100, 80);
        ctx.drawImage(sp, sx - 12, sy - 12, 24, 24);
        const L = 0.04;
        const [ex, ey] = P(p.x - p.vx * L, p.y - p.vy * L, p.z - p.vz * L);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = "source-over";
    for (const p of g.projs) {
      if (p.kind === "eshell" || p.kind === "bomb") {
        const [sx, sy] = P(p.x, p.y, p.z);
        if (p.kind === "bomb") {
          const [gx, gy] = P(p.x, p.y, 4);
          ctx.strokeStyle = "rgba(255,80,60,0.25)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(gx, gy);
          ctx.stroke();
        }
        ctx.fillStyle = "#1c1f27";
        ctx.beginPath();
        ctx.arc(sx, sy, p.kind === "bomb" ? 4.5 : 5.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,200,150,0.7)";
        ctx.beginPath();
        ctx.arc(sx - 1.5, sy - 1.5, 1.6, 0, TAU);
        ctx.fill();
      }
    }
  }

  /* ---------------- fx / particles ---------------- */
  drawFx(ctx: CanvasRenderingContext2D, g: Game) {
    void g;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const f of fxs) {
      const u = f.life / f.max;
      if (f.kind === "bolt" && f.pts) {
        ctx.globalCompositeOperation = "lighter";
        for (const [w, a, col] of [[7, 0.3, "rgb(90,190,255)"], [3, 0.8, "rgb(170,235,255)"], [1.3, 1, "#fff"]] as [number, number, string][]) {
          ctx.globalAlpha = a * u;
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.beginPath();
          for (let i = 0; i < f.pts.length; i += 3) {
            const [sx, sy] = P(f.pts[i], f.pts[i + 1], f.pts[i + 2]);
            i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
          }
          ctx.stroke();
        }
      } else if (f.kind === "beam") {
        ctx.globalCompositeOperation = "lighter";
        const [ax, ay] = P(f.x, f.y, f.z),
          [bx, by] = P(f.x2, f.y2, f.z2);
        for (const [w, a, col] of [[f.w * 3 * u, 0.25, "rgb(80,150,255)"], [f.w * 1.4 * u, 0.7, "rgb(150,200,255)"], [f.w * 0.5 * u, 1, "#fff"]] as [number, number, string][]) {
          ctx.globalAlpha = a;
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(0.5, w);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      } else if (f.kind === "heal") {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.6 * u;
        ctx.strokeStyle = "rgb(120,255,170)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 5]);
        ctx.lineDashOffset = -g.t * 30;
        const [ax, ay] = P(f.x, f.y, f.z + 4 * 1),
          [bx, by] = P(f.x2, f.y2, f.z2);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  drawParticles(ctx: CanvasRenderingContext2D) {
    ctx.lineCap = "round";
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const u = p.life / p.max;
      const sx = p.x - p.y,
        sy = (p.x + p.y) * 0.5 - p.z;
      switch (p.type) {
        case "smoke": {
          const sp = smokeSprites[p.r < 80 ? 0 : p.r < 190 ? 1 : 2];
          ctx.globalAlpha = p.a * Math.min(1, u * 2.2) * Math.min(1, (1 - u) * 8 + 0.2);
          const s = p.size * 1.6;
          ctx.drawImage(sp, sx - s, sy - s, s * 2, s * 2);
          break;
        }
        case "fire":
        case "glow": {
          const sp = glowSprite(p.r, p.g, p.b);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = p.a * (p.type === "glow" ? u : Math.min(1, u * 1.6));
          const s = p.size;
          ctx.drawImage(sp, sx - s, sy - s, s * 2, s * 2);
          ctx.globalCompositeOperation = "source-over";
          break;
        }
        case "ember":
        case "spark": {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = u;
          ctx.strokeStyle = `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`;
          ctx.lineWidth = p.size;
          const [ex, ey] = P(p.x - p.vx * 0.04, p.y - p.vy * 0.04, p.z - p.vz * 0.04);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
          break;
        }
        case "debris": {
          ctx.globalAlpha = Math.min(1, u * 2);
          ctx.fillStyle = `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
          ctx.restore();
          break;
        }
        case "ring": {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = p.a * u;
          ctx.strokeStyle = `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`;
          ctx.lineWidth = 2 + 4 * u;
          ctx.beginPath();
          ctx.ellipse(sx, sy, p.size * 1.414, p.size * 0.707, 0, 0, TAU);
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
          break;
        }
        case "coin": {
          ctx.globalAlpha = Math.min(1, u * 3);
          ctx.fillStyle = "#ffd24a";
          ctx.beginPath();
          ctx.arc(sx, sy, p.size, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#fff6c0";
          ctx.fillRect(sx - 1, sy - 2, 1.5, 2.5);
          break;
        }
        case "text": {
          ctx.globalAlpha = Math.min(1, u * 2.5);
          ctx.font = `800 ${p.size}px "Trebuchet MS", "Segoe UI", sans-serif`;
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(10,14,28,0.85)";
          ctx.lineJoin = "round";
          ctx.strokeText(p.text!, sx, sy);
          ctx.fillStyle = `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`;
          ctx.fillText(p.text!, sx, sy);
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- screen overlays ---------------- */
  drawStreaks(ctx: CanvasRenderingContext2D, W: number, H: number, wind: number, dt: number) {
    ctx.lineCap = "round";
    const speed = wind * 3.2;
    for (const s of this.streaks) {
      s.x -= (speed * s.f * dt) / W;
      s.y -= (speed * s.f * 0.5 * dt) / H;
      if (s.x < -0.2) s.x += 1.4;
      if (s.y < -0.1) s.y += 1.2;
      const x = s.x * W,
        y = s.y * H;
      ctx.strokeStyle = `rgba(255,255,255,${s.a * Math.min(1, wind / 90)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s.l, y + s.l * 0.5);
      ctx.stroke();
    }
  }

  drawWeather(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number, g: Game) {
    if (this.rainAmt > 0.05) {
      ctx.strokeStyle = `rgba(200,220,255,${0.28 * this.rainAmt})`;
      ctx.lineWidth = 1.1;
      const n = Math.floor(this.rain.length * this.rainAmt);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const r = this.rain[i];
        r.y += dt * 1.6;
        r.x -= dt * 0.25;
        if (r.y > 1.05) {
          r.y -= 1.1;
          r.x = Math.random() * 1.2;
        }
        if (r.x < -0.05) r.x += 1.1;
        const x = r.x * W,
          y = r.y * H;
        ctx.moveTo(x, y);
        ctx.lineTo(x - r.l * 0.4, y + r.l);
      }
      ctx.stroke();
    }
    // lightning in storm zone
    const L = this.lightning;
    if (g.zoneTo === 1 && this.rainAmt > 0.6 && !g.paused) {
      L.t -= dt;
      if (L.t <= 0) {
        L.t = rnd(5, 11);
        L.flash = 0.6;
        L.bolt = 0.18;
        L.pts = [];
        let x = rnd(0.15, 0.85) * W,
          y = 0;
        while (y < H * 0.55) {
          L.pts.push(x, y);
          x += rnd(-30, 30);
          y += rnd(20, 50);
        }
      }
    }
    if (L.flash > 0) {
      ctx.fillStyle = `rgba(210,225,255,${L.flash * 0.45})`;
      ctx.fillRect(0, 0, W, H);
      L.flash -= dt * 2.5;
    }
    if (L.bolt > 0) {
      L.bolt -= dt;
      ctx.strokeStyle = "rgba(240,248,255,0.95)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < L.pts.length; i += 2) i ? ctx.lineTo(L.pts[i], L.pts[i + 1]) : ctx.moveTo(L.pts[i], L.pts[i + 1]);
      ctx.stroke();
    }
  }

  drawVignette(ctx: CanvasRenderingContext2D, W: number, H: number, g: Game) {
    const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.78);
    gr.addColorStop(0, "rgba(5,10,30,0)");
    gr.addColorStop(1, `rgba(5,10,30,${0.3 + this.night * 0.2})`);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    if (g.redFlash > 0.01) {
      const rg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      rg.addColorStop(0, "rgba(255,30,20,0)");
      rg.addColorStop(1, `rgba(255,30,20,${g.redFlash})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    if (g.whiteFlash > 0.01) {
      ctx.fillStyle = `rgba(220,240,255,${g.whiteFlash * 0.6})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawOffscreen(ctx: CanvasRenderingContext2D, g: Game) {
    if (g.phase !== "play") return;
    const v = g.view;
    const x0 = 24,
      x1 = v.w - 24,
      y0 = 80,
      y1 = v.h - 150;
    for (const e of g.enemies) {
      if (e.dying) continue;
      const sx = v.cx + (e.x - e.y) * v.zoom,
        sy = v.cy + ((e.x + e.y) * 0.5 - e.z + v.bob) * v.zoom;
      if (sx > x0 && sx < x1 && sy > y0 - 40 && sy < y1 + 80) continue;
      const px = clamp(sx, x0, x1),
        py = clamp(sy, y0, y1);
      const ang = Math.atan2(sy - py, sx - px);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      const s = e.boss ? 1.6 : 1;
      ctx.fillStyle = e.boss ? "rgba(255,70,200,0.9)" : "rgba(255,90,70,0.8)";
      ctx.strokeStyle = "rgba(20,0,0,0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10 * s, 0);
      ctx.lineTo(-6 * s, 7 * s);
      ctx.lineTo(-2 * s, 0);
      ctx.lineTo(-6 * s, -7 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

export const _r = { ENEMIES, hex, C };
