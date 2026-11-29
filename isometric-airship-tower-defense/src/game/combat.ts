import type { Game } from "./game";
import type { Building, Enemy, Proj, ProjKind } from "./types";
import { BMAP, ENEMIES, hpScale, lvlEcon, BOSS_ORDER } from "./data";
import { buildingArt, enemyArt } from "./models";
import { xf } from "./gfx";
import { CELL, TAU, angNorm, clamp, pick, rnd, turnToward } from "./util";
import { addP, explosion, fireP, floatText, fxs, glow, muzzleFlash, ringFx, smoke, sparks, debris } from "./fx";
import { audio } from "./audio";
import { cellAt, cellKind } from "./ship";

const DECKZ = 4;

/* ------------------------------------------------------------------ helpers */
export function mkProj(kind: ProjKind, owner: "p" | "e", x: number, y: number, z: number, vx: number, vy: number, vz: number, o: Partial<Proj> = {}): Proj {
  const p: Proj = {
    kind, owner, x, y, z, vx, vy, vz, dmg: 1, splash: 0, life: 3, target: null, tb: null, tx: 0, ty: 0, tz: 0, sx: x, sy: y, sz: z,
    t: 0, T: 1, speed: Math.hypot(vx, vy, vz), turn: 0, r: 4, ap: false, dead: false, trail: 0, hullHit: false, lvl: 1, ...o,
  };
  return p;
}
function lead(px: number, py: number, pz: number, e: Enemy, sp: number): [number, number, number] {
  let tx = e.x,
    ty = e.y,
    tz = e.z;
  for (let k = 0; k < 3; k++) {
    const t = Math.hypot(tx - px, ty - py, tz - pz) / sp;
    tx = e.x + e.vx * t;
    ty = e.y + e.vy * t;
    tz = e.z + e.vz * t;
  }
  return [tx, ty, tz];
}
function insideHull(x: number, y: number, g: Game) {
  const c = cellAt(x, y);
  return cellKind(c.i, c.j, g.dockLevel) !== "void";
}

/* ------------------------------------------------------------------ player damage to enemies */
export function hurtEnemy(g: Game, e: Enemy, dmg: number, ap = 0, quiet = false) {
  if (e.dying || e.dead) return;
  const armor = e.armor * (1 - ap);
  const d = Math.max(dmg * 0.2, dmg - armor);
  e.hp -= d;
  e.flash = 0.12;
  if (!quiet && g.settings.numbers && (d >= 25 || Math.random() < 0.06)) floatText(e.x, e.y, e.z + e.r * 0.6, String(Math.round(d)), d > 60 ? [255, 120, 80] : [255, 245, 200], d > 60 ? 16 : 12);
  if (e.hp <= 0) killEnemy(g, e);
}

export function killEnemy(g: Game, e: Enemy, noReward = false) {
  if (e.dying || e.dead) return;
  e.dying = true;
  e.deadT = 0;
  e.vz = 0;
  if (!noReward) {
    const k = g.lootMul() * (g.throttle === 2 ? 1.15 : 1);
    const gold = Math.round(e.def.gold * k * g.goldMul());
    g.gainRes(gold, Math.round(e.def.coal * k), e.def.aether, e.x, e.y, e.z + 20);
    g.stats.kills++;
    g.meta.kills++;
    if (e.boss) g.bossDown(e);
  }
  if (!e.boss && e.r < 45) audio.play("explode", 0.8);
}

function finishDeath(g: Game, e: Enemy) {
  e.dead = true;
  const s = e.boss ? 4 : e.r > 40 ? 2.4 : e.r > 20 ? 1.4 : 0.9;
  explosion(e.x, e.y, e.z, s, (n) => g.shake(n));
  if (e.boss) {
    for (let i = 0; i < 6; i++) explosion(e.x + rnd(-80, 80), e.y + rnd(-80, 80), e.z + rnd(-20, 40), 2, (n) => g.shake(n));
    audio.play("big");
  } else if (e.r > 40) audio.play("big", 0.7);
}

/* ------------------------------------------------------------------ enemy damage to ship */
export function enemyBlast(g: Game, x: number, y: number, z: number, dmg: number, splash: number, tb: Building | null) {
  if (splash > 0) {
    for (const b of g.buildings) {
      const d = Math.hypot(b.x - x, b.y - y) - (b.w * CELL) / 2;
      if (d < splash) g.damageBuilding(b, dmg * (1 - 0.55 * Math.max(0, d) / splash));
    }
    if (insideHull(x, y, g)) g.hurtHull(dmg * 0.3);
    explosion(x, y, z, clamp(splash / 55, 0.5, 1.8), (n) => g.shake(n * 0.6));
    audio.play("explode", 0.7);
  } else {
    if (tb && tb.hp > 0) {
      g.damageBuilding(tb, dmg);
      sparks(x, y, z, 4, 90, [255, 200, 100]);
      audio.play("bldHit", 0.6);
    } else {
      g.hurtHull(dmg * 0.7);
      sparks(x, y, z, 3, 70);
    }
  }
}

/* ------------------------------------------------------------------ turrets */
function pickTarget(g: Game, b: Building, range: number): Enemy | null {
  let best: Enemy | null = null;
  let score = Infinity;
  for (const e of g.enemies) {
    if (e.dead || e.dying) continue;
    const d = Math.hypot(e.x - b.x, e.y - b.y, e.z - 20);
    if (d > range + e.r * 0.5) continue;
    const s = b.prio === "near" ? d : b.prio === "strong" ? -e.hp : e.hp;
    if (s < score) {
      score = s;
      best = e;
    }
  }
  return best;
}

export function updateBuildings(g: Game, dt: number) {
  for (const b of g.buildings) {
    b.flash = Math.max(0, b.flash - dt * 4);
    b.recoil = Math.max(0, b.recoil - dt * 5);
    b.firing = Math.max(0, b.firing - dt);
    b.shieldHit = Math.max(0, b.shieldHit - dt * 3);
    b.anim += dt;
    if (b.built < 1) b.built = Math.min(1, b.built + dt * 2.2);
    const def = BMAP[b.kind];
    if (def.kind !== "turret") continue;
    if (b.built < 1) continue;
    b.cd -= dt;
    const range = g.tRange(b);
    b.retarget -= dt;
    const t = b.target;
    if (!t || t.dead || t.dying || Math.hypot(t.x - b.x, t.y - b.y, t.z - 20) > range + t.r * 0.5 || b.retarget <= 0) {
      b.target = pickTarget(g, b, range);
      b.retarget = 0.25 + Math.random() * 0.15;
    }
    const art = buildingArt(b.kind, b.lvl);
    // missile salvo
    if (b.salvo > 0) {
      b.salvoT -= dt;
      if (b.salvoT <= 0) {
        b.salvo--;
        b.salvoT = 0.17;
        fireRocket(g, b, art);
      }
    }
    if (b.kind === "tesla") {
      if (b.target) b.aim = Math.atan2(b.target.y - b.y, b.target.x - b.x);
    }
    const e = b.target;
    if (!e) {
      b.spin += dt * 2;
      continue;
    }
    const sp = def.speed ?? 900;
    const [ax, ay] = def.speed ? lead(b.x, b.y, 20, e, sp) : [e.x, e.y];
    const want = Math.atan2(ay - b.y, ax - b.x);
    b.aim = turnToward(b.aim, want, (def.turn ?? 4) * dt);
    const aligned = Math.abs(angNorm(want - b.aim)) < 0.1 || b.kind === "tesla";
    if (b.kind === "gatling" && (aligned || b.firing > 0)) b.spin += dt * 28;
    if (aligned && b.cd <= 0) {
      const rate = g.tRate(b);
      b.cd = 1 / rate;
      fire(g, b, e, art);
    }
  }
}

function fire(g: Game, b: Building, e: Enemy, art: ReturnType<typeof buildingArt>) {
  const def = BMAP[b.kind];
  const dmg = g.tDmg(b);
  const mz = art.muzzle - b.recoil * art.recoil;
  const mx = b.x + Math.cos(b.aim) * mz,
    my = b.y + Math.sin(b.aim) * mz,
    mzz = art.pivot[2] + DECKZ;
  g.useCoal(def.coal ?? 0);
  b.recoil = 1;
  b.firing = 0.25;
  switch (b.kind) {
    case "gatling": {
      const [tx, ty, tz] = lead(mx, my, mzz, e, 950);
      const dx = tx - mx + rnd(-4, 4),
        dy = ty - my + rnd(-4, 4),
        dz = tz - mzz + rnd(-3, 3);
      const L = Math.hypot(dx, dy, dz) || 1;
      g.projs.push(mkProj("bullet", "p", mx, my, mzz, (dx / L) * 950, (dy / L) * 950, (dz / L) * 950, { dmg, life: g.tRange(b) / 950 + 0.2, r: 4 }));
      muzzleFlash(mx, my, mzz, 16);
      audio.play("gatling");
      addP("spark", mx, my, mzz, { life: 0.4, size: 1.6, vx: -Math.sin(b.aim) * rnd(40, 80), vy: Math.cos(b.aim) * rnd(40, 80), vz: rnd(30, 80), r: 255, g: 210, b: 100, grav: 300, add: true });
      break;
    }
    case "flak": {
      const [tx, ty, tz] = lead(mx, my, mzz, e, 720);
      const dx = tx - mx,
        dy = ty - my,
        dz = tz - mzz;
      const L = Math.hypot(dx, dy, dz) || 1;
      g.projs.push(mkProj("flak", "p", mx, my, mzz, (dx / L) * 720, (dy / L) * 720, (dz / L) * 720, { dmg, splash: def.splash, life: L / 720 + 0.05, r: 5, tx, ty, tz }));
      muzzleFlash(mx, my, mzz, 28);
      smoke(mx, my, mzz, 6, 0.8, 0.6, 10);
      audio.play("flak");
      g.shake(0.6);
      break;
    }
    case "missile": {
      b.salvo = 2;
      b.salvoT = 0;
      break;
    }
    case "tesla": {
      const list: Enemy[] = [e];
      let last = e;
      for (let k = 0; k < 4; k++) {
        let best: Enemy | null = null,
          bd = 170 + b.lvl * 10;
        for (const o of g.enemies) {
          if (o.dead || o.dying || list.includes(o)) continue;
          const d = Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z);
          if (d < bd) {
            bd = d;
            best = o;
          }
        }
        if (!best) break;
        list.push(best);
        last = best;
      }
      let px = b.x,
        py = b.y,
        pz = art.pivot[2] + DECKZ + 4;
      list.forEach((o, idx) => {
        boltFx(px, py, pz, o.x, o.y, o.z);
        hurtEnemy(g, o, dmg * Math.pow(0.78, idx), 0.5, idx > 0);
        sparks(o.x, o.y, o.z, 5, 120, [150, 230, 255]);
        px = o.x;
        py = o.y;
        pz = o.z;
      });
      glow(b.x, b.y, art.pivot[2] + DECKZ + 4, 42, 0.18, [150, 230, 255], 0.9);
      audio.play("tesla");
      break;
    }
    case "rail": {
      const ux = Math.cos(b.aim),
        uy = Math.sin(b.aim);
      const Lr = g.tRange(b);
      let ex = mx + ux * Lr,
        ey = my + uy * Lr;
      const ez = e.z;
      for (const o of g.enemies) {
        if (o.dead || o.dying) continue;
        const rx = o.x - mx,
          ry = o.y - my;
        const along = rx * ux + ry * uy;
        if (along < 0 || along > Lr) continue;
        const perp = Math.abs(rx * uy - ry * ux);
        if (perp < o.r + 12) {
          hurtEnemy(g, o, dmg, 1);
          explosion(o.x, o.y, o.z, 0.5);
        }
      }
      fxs.push({ kind: "beam", x: mx, y: my, z: mzz, x2: ex, y2: ey, z2: ez, life: 0.35, max: 0.35, r: 140, g: 200, b: 255, w: 10, seed: 0 });
      ex = 0;
      glow(mx, my, mzz, 80, 0.25, [150, 200, 255], 1);
      ringFx(mx, my, mzz, 70, 0.4, [150, 200, 255]);
      sparks(mx, my, mzz, 14, 200, [150, 210, 255]);
      audio.play("rail");
      g.shake(5);
      break;
    }
  }
}

function boltFx(x: number, y: number, z: number, x2: number, y2: number, z2: number) {
  const pts: number[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const j = i === 0 || i === n ? 0 : 1;
    pts.push(x + (x2 - x) * t + rnd(-9, 9) * j, y + (y2 - y) * t + rnd(-9, 9) * j, z + (z2 - z) * t + rnd(-7, 7) * j);
  }
  fxs.push({ kind: "bolt", x, y, z, x2, y2, z2, life: 0.16, max: 0.16, r: 160, g: 230, b: 255, w: 3, pts, seed: Math.random() });
}

function fireRocket(g: Game, b: Building, art: ReturnType<typeof buildingArt>) {
  const def = BMAP[b.kind];
  const e = b.target;
  const side = (b.salvo % 2 === 0 ? -1 : 1) * 6;
  const mx = b.x + Math.cos(b.aim) * art.muzzle - Math.sin(b.aim) * side,
    my = b.y + Math.sin(b.aim) * art.muzzle + Math.cos(b.aim) * side,
    mz = art.pivot[2] + DECKZ + 6;
  const sp0 = 150;
  g.projs.push(
    mkProj("rocket", "p", mx, my, mz, Math.cos(b.aim) * sp0, Math.sin(b.aim) * sp0, 90, {
      dmg: g.tDmg(b), splash: def.splash, life: 4, target: e && !e.dead ? e : null, speed: 400, turn: 3.6, r: 6,
    })
  );
  b.recoil = 1;
  muzzleFlash(mx, my, mz, 24);
  smoke(mx, my, mz, 9, 0.9, 0.3, 10);
  audio.play("missile");
}

/* ------------------------------------------------------------------ projectiles */
export function updateProjs(g: Game, dt: number) {
  const ps = g.projs;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.life -= dt;
    if (p.owner === "p") updatePlayerProj(g, p, dt);
    else updateEnemyProj(g, p, dt);
  }
  // compact
  let w = 0;
  for (let i = 0; i < ps.length; i++) if (!ps[i].dead) ps[w++] = ps[i];
  ps.length = w;
}

function flakBurst(g: Game, p: Proj) {
  p.dead = true;
  for (const e of g.enemies) {
    if (e.dead || e.dying) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) - e.r;
    if (d < p.splash) hurtEnemy(g, e, p.dmg * (1 - 0.55 * Math.max(0, d) / p.splash));
  }
  glow(p.x, p.y, p.z, 60, 0.2, [255, 200, 120], 0.9);
  for (let k = 0; k < 4; k++) smoke(p.x + rnd(-8, 8), p.y + rnd(-8, 8), p.z + rnd(-5, 8), rnd(10, 16), 1.4, 0.85, 6);
  for (let k = 0; k < 5; k++) fireP(p.x, p.y, p.z, rnd(8, 12), 0.3);
  sparks(p.x, p.y, p.z, 8, 150);
  ringFx(p.x, p.y, p.z, 40, 0.25);
  audio.play("explode", 0.35);
}

function rocketBurst(g: Game, p: Proj) {
  p.dead = true;
  for (const e of g.enemies) {
    if (e.dead || e.dying) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) - e.r;
    if (d < p.splash) hurtEnemy(g, e, p.dmg * (1 - 0.5 * Math.max(0, d) / p.splash));
  }
  explosion(p.x, p.y, p.z, 0.75, (n) => g.shake(n * 0.5));
  audio.play("explode", 0.6);
}

function updatePlayerProj(g: Game, p: Proj, dt: number) {
  if (p.kind === "rocket") {
    let t = p.target;
    if (!t || t.dead || t.dying) {
      t = null;
      let bd = 500;
      for (const e of g.enemies) {
        if (e.dead || e.dying) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z);
        if (d < bd) {
          bd = d;
          t = e;
        }
      }
      p.target = t;
    }
    p.speed = Math.min(400, p.speed + 260 * dt);
    let dx = p.vx,
      dy = p.vy,
      dz = p.vz;
    const L0 = Math.hypot(dx, dy, dz) || 1;
    dx /= L0;
    dy /= L0;
    dz /= L0;
    if (t) {
      let tx = t.x - p.x,
        ty = t.y - p.y,
        tz = t.z - p.z;
      const L = Math.hypot(tx, ty, tz) || 1;
      tx /= L;
      ty /= L;
      tz /= L;
      const k = Math.min(1, p.turn * dt);
      dx += (tx - dx) * k;
      dy += (ty - dy) * k;
      dz += (tz - dz) * k;
      const Ln = Math.hypot(dx, dy, dz) || 1;
      dx /= Ln;
      dy /= Ln;
      dz /= Ln;
    }
    p.vx = dx * p.speed;
    p.vy = dy * p.speed;
    p.vz = dz * p.speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.trail -= dt;
    if (p.trail <= 0) {
      p.trail = 0.016;
      smoke(p.x, p.y, p.z, 4.5, 0.9, 0.1, 0);
      if (Math.random() < 0.5) fireP(p.x, p.y, p.z, 4, 0.18);
    }
    for (const e of g.enemies) {
      if (e.dead || e.dying) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) < e.r + 8) {
        rocketBurst(g, p);
        return;
      }
    }
    if (p.life <= 0 || p.z < -50) rocketBurst(g, p);
    return;
  }
  // bullet / flak
  const steps = 2;
  for (let s = 0; s < steps; s++) {
    p.x += (p.vx * dt) / steps;
    p.y += (p.vy * dt) / steps;
    p.z += (p.vz * dt) / steps;
    for (const e of g.enemies) {
      if (e.dead || e.dying) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z);
      if (p.kind === "flak") {
        if (d < e.r + 24) {
          flakBurst(g, p);
          return;
        }
      } else if (d < e.r + 3) {
        hurtEnemy(g, e, p.dmg);
        sparks(p.x, p.y, p.z, 2, 80, [255, 220, 130]);
        p.dead = true;
        audio.play("hit", 0.6);
        return;
      }
    }
  }
  if (p.life <= 0) {
    if (p.kind === "flak") flakBurst(g, p);
    else p.dead = true;
  }
}

function updateEnemyProj(g: Game, p: Proj, dt: number) {
  p.trail -= dt;
  if (p.kind === "ebullet") {
    const dx = p.tx - p.x,
      dy = p.ty - p.y,
      dz = p.tz - p.z;
    const L = Math.hypot(dx, dy, dz);
    const step = p.speed * dt;
    if (L <= step * 1.05 || p.life <= 0) {
      enemyBlast(g, p.tx, p.ty, p.tz, p.dmg, 0, p.tb);
      p.dead = true;
      return;
    }
    p.vx = (dx / L) * p.speed;
    p.vy = (dy / L) * p.speed;
    p.vz = (dz / L) * p.speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  } else if (p.kind === "erocket") {
    const tb = p.tb && p.tb.hp > 0 ? p.tb : null;
    if (tb) {
      p.tx = tb.x;
      p.ty = tb.y;
      p.tz = 14;
    }
    let dx = p.tx - p.x,
      dy = p.ty - p.y,
      dz = p.tz - p.z;
    const L = Math.hypot(dx, dy, dz);
    p.speed = Math.min(330, p.speed + 200 * dt);
    if (L < p.speed * dt * 1.2 || p.life <= 0) {
      enemyBlast(g, p.x, p.y, Math.max(p.z, 8), p.dmg, p.splash, tb);
      p.dead = true;
      return;
    }
    dx /= L;
    dy /= L;
    dz /= L;
    let vx = p.vx / (p.speed || 1),
      vy = p.vy / (p.speed || 1),
      vz = p.vz / (p.speed || 1);
    const k = Math.min(1, 2.4 * dt);
    vx += (dx - vx) * k;
    vy += (dy - vy) * k;
    vz += (dz - vz) * k;
    const Ln = Math.hypot(vx, vy, vz) || 1;
    p.vx = (vx / Ln) * p.speed;
    p.vy = (vy / Ln) * p.speed;
    p.vz = (vz / Ln) * p.speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.trail <= 0) {
      p.trail = 0.03;
      smoke(p.x, p.y, p.z, 4, 0.8, 0.3, 0);
    }
  } else if (p.kind === "eshell") {
    p.t += dt;
    const u = p.t / p.T;
    if (u >= 1) {
      enemyBlast(g, p.tx, p.ty, 8, p.dmg, p.splash, p.tb);
      p.dead = true;
      return;
    }
    p.x = p.sx + (p.tx - p.sx) * u;
    p.y = p.sy + (p.ty - p.sy) * u;
    p.z = p.sz + (p.tz - p.sz) * u + 4 * p.turn * u * (1 - u);
    if (p.trail <= 0) {
      p.trail = 0.04;
      smoke(p.x, p.y, p.z, 4, 0.6, 0.5, 0);
    }
  } else if (p.kind === "bomb") {
    p.vz -= 520 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.z <= 6) {
      enemyBlast(g, p.x, p.y, 8, p.dmg, p.splash, null);
      p.dead = true;
    }
  }
}

/* ------------------------------------------------------------------ enemies */
export function spawnEnemy(g: Game, kind: string, x: number, y: number, z: number, hdg: number, opts: { slot?: number; hpMul?: number } = {}): Enemy {
  const def = ENEMIES[kind];
  const hpm = (def.boss ? hpScale(g.wave) * 0.55 : hpScale(g.wave)) * (opts.hpMul ?? 1) * [0.85, 1, 1.25][g.settings.difficulty];
  const e: Enemy = {
    id: g.nextId(), kind, def, x, y, z, zt: z, vx: 0, vy: 0, vz: 0, hdg, roll: 0, pitch: 0, hp: def.hp * hpm, maxHp: def.hp * hpm, armor: def.armor, speed: def.speed, r: def.r,
    state: "attack", t: 0, cd: rnd(0.2, 1.5), cd2: 0, burst: 0, bt: 0, bombs: 0, tgt: null, aimX: 0, aimY: 0, wx: 0, wy: 0,
    slot: opts.slot ?? Math.atan2(y, x), slotR: 300, flash: 0, dying: false, deadT: 0, dead: false, stun: 0, spin: rnd(TAU), boss: !!def.boss, phase: 0, patT: 3, pat: -1,
    dmgMul: 1 + 0.065 * (g.wave - 1), seed: rnd(TAU), spawned: 0, beam: null, hitT: 0, warned: false,
  };
  e.armor *= 1 + (def.boss ? 0 : 0.02 * Math.floor(g.wave / 4));
  switch (kind) {
    case "heli":
      e.slotR = rnd(250, 330);
      e.zt = 70;
      e.state = "hover";
      break;
    case "zeppelin":
      e.slotR = rnd(360, 420);
      e.zt = 80;
      e.state = "hover";
      break;
    case "barge":
      e.slotR = rnd(520, 580);
      e.zt = 95;
      e.state = "hover";
      break;
    case "leviathan":
      e.slotR = 470;
      e.zt = 110;
      e.state = "hover";
      break;
    case "dreadnought":
      e.slotR = 500;
      e.zt = 120;
      e.state = "hover";
      break;
    case "condor":
      e.zt = 120;
      e.state = "enter";
      break;
    case "bomber":
      e.zt = 100;
      break;
    case "drone":
      e.zt = 40;
      break;
    default:
      e.zt = 70;
  }
  e.vx = Math.cos(hdg) * e.speed;
  e.vy = Math.sin(hdg) * e.speed;
  g.enemies.push(e);
  return e;
}

function pickAim(g: Game, e: Enemy) {
  const bs = g.buildings;
  if (bs.length && Math.random() > 0.1) {
    let best: Building | null = null,
      bd = 1e9;
    for (let k = 0; k < 3; k++) {
      const b = pick(bs);
      const d = Math.hypot(b.x - e.x, b.y - e.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    e.tgt = best;
    e.aimX = best!.x;
    e.aimY = best!.y;
  } else {
    e.tgt = null;
    e.aimX = rnd(-160, 220);
    e.aimY = rnd(-100, 100);
  }
}
function aimPoint(e: Enemy) {
  if (e.tgt && e.tgt.hp > 0) {
    e.aimX = e.tgt.x;
    e.aimY = e.tgt.y;
  }
}
function steer(e: Enemy, tx: number, ty: number, dt: number, turn: number, speed: number) {
  const want = Math.atan2(ty - e.y, tx - e.x);
  const prev = e.hdg;
  e.hdg = turnToward(e.hdg, want, turn * dt);
  const rate = angNorm(e.hdg - prev) / Math.max(dt, 1e-4);
  e.roll += (clamp(rate * 0.28, -0.9, 0.9) - e.roll) * Math.min(1, dt * 6);
  e.vx = Math.cos(e.hdg) * speed;
  e.vy = Math.sin(e.hdg) * speed;
  return want;
}
function hover(e: Enemy, tx: number, ty: number, dt: number, maxV: number, faceX: number, faceY: number, faceRate = 1.2) {
  let dx = tx - e.x,
    dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  const k = Math.min(maxV, d * 1.1);
  if (d > 1) {
    dx = (dx / d) * k;
    dy = (dy / d) * k;
  } else {
    dx = dy = 0;
  }
  const a = Math.min(1, dt * 1.6);
  e.vx += (dx - e.vx) * a;
  e.vy += (dy - e.vy) * a;
  e.hdg = turnToward(e.hdg, Math.atan2(faceY - e.y, faceX - e.x), faceRate * dt);
  const lat = -Math.sin(e.hdg) * e.vx + Math.cos(e.hdg) * e.vy;
  const fwd = Math.cos(e.hdg) * e.vx + Math.sin(e.hdg) * e.vy;
  e.roll += (clamp(lat * 0.004, -0.3, 0.3) - e.roll) * Math.min(1, dt * 3);
  e.pitch += (clamp(-fwd * 0.003, -0.25, 0.25) - e.pitch) * Math.min(1, dt * 3);
}
function muzzle(e: Enemy, idx: number): [number, number, number] {
  const art = enemyArt(e.kind);
  const m = art.muzzles.length ? art.muzzles[idx % art.muzzles.length] : [0, 0, 0];
  return xf({ x: e.x, y: e.y, z: e.z, yaw: e.hdg, roll: e.roll, pitch: e.pitch }, m[0], m[1], m[2]);
}
function shootBullet(g: Game, e: Enemy, idx: number, dmg: number, speed = 520) {
  const [mx, my, mz] = muzzle(e, idx);
  let tb = e.tgt && e.tgt.hp > 0 ? e.tgt : null;
  if (!tb && g.buildings.length && Math.random() < 0.8) tb = pick(g.buildings);
  const tx = (tb ? tb.x : e.aimX) + rnd(-10, 10),
    ty = (tb ? tb.y : e.aimY) + rnd(-10, 10),
    tz = 16;
  const dx = tx - mx,
    dy = ty - my,
    dz = tz - mz;
  const L = Math.hypot(dx, dy, dz) || 1;
  g.projs.push(mkProj("ebullet", "e", mx, my, mz, (dx / L) * speed, (dy / L) * speed, (dz / L) * speed, { dmg: dmg * e.dmgMul, tb, tx, ty, tz, speed, life: 4, r: 3 }));
  muzzleFlash(mx, my, mz, 10);
  audio.play("enemyShot", 0.7);
}
function shootShell(g: Game, e: Enemy, idx: number, dmg: number, splash: number, speed: number, apex: number, tbIn?: Building | null) {
  const [mx, my, mz] = muzzle(e, idx);
  const tb = tbIn ?? (g.buildings.length ? pick(g.buildings) : null);
  const tx = (tb ? tb.x : rnd(-100, 150)) + rnd(-14, 14),
    ty = (tb ? tb.y : rnd(-60, 60)) + rnd(-14, 14);
  const T = Math.max(0.9, Math.hypot(tx - mx, ty - my) / speed);
  g.projs.push(mkProj("eshell", "e", mx, my, mz, 0, 0, 0, { dmg: dmg * e.dmgMul, splash, tb, tx, ty, tz: 6, T, turn: apex, speed: 1, life: T + 1, r: 5 }));
  fxs.push({ kind: "warn", x: tx, y: ty, z: 2, x2: 0, y2: 0, z2: 0, life: T, max: T, r: 255, g: 90, b: 70, w: splash, seed: Math.random() });
  muzzleFlash(mx, my, mz, 30);
  smoke(mx, my, mz, 10, 1.2, 0.5, 10);
  audio.play("flak", 0.6);
  audio.play("warn", 0.6);
}
function shootRocket(g: Game, e: Enemy, idx: number, dmg: number, splash: number) {
  const [mx, my, mz] = muzzle(e, idx);
  const tb = g.buildings.length ? (e.tgt && e.tgt.hp > 0 ? e.tgt : pick(g.buildings)) : null;
  const a = Math.atan2((tb ? tb.y : 0) - my, (tb ? tb.x : 0) - mx);
  g.projs.push(mkProj("erocket", "e", mx, my, mz, Math.cos(a) * 120, Math.sin(a) * 120, -20, { dmg: dmg * e.dmgMul, splash, tb, tx: tb ? tb.x : 0, ty: tb ? tb.y : 0, tz: 14, speed: 120, life: 6, r: 5 }));
  smoke(mx, my, mz, 8, 0.8, 0.3, 0);
  muzzleFlash(mx, my, mz, 18);
  audio.play("missile", 0.5);
}
function dropBomb(g: Game, e: Enemy, dmg: number, splash: number) {
  g.projs.push(mkProj("bomb", "e", e.x, e.y, e.z - 6, e.vx * 0.9, e.vy * 0.9, -20, { dmg: dmg * e.dmgMul, splash, life: 6, r: 5 }));
  audio.play("bomb");
}

function updateDying(g: Game, e: Enemy, dt: number) {
  e.deadT += dt;
  const heavy = e.boss ? 3.4 : e.r > 40 ? 2.0 : e.r > 20 ? 1.1 : 0.8;
  e.vz -= (e.boss || e.r > 40 ? 40 : 320) * dt;
  e.z += e.vz * dt;
  e.x += e.vx * dt * 0.7;
  e.y += e.vy * dt * 0.7;
  e.roll += dt * (e.boss ? 0.3 : 5);
  e.pitch += dt * (e.boss ? 0.1 : 1.2);
  if (Math.random() < dt * 40) {
    fireP(e.x + rnd(-e.r, e.r) * 0.5, e.y + rnd(-e.r, e.r) * 0.5, e.z, e.r * 0.4 + 5, 0.4);
    smoke(e.x + rnd(-e.r, e.r) * 0.5, e.y + rnd(-e.r, e.r) * 0.5, e.z, e.r * 0.35 + 6, 1.4, 0.8, 5);
  }
  if ((e.boss || e.r > 40) && Math.random() < dt * (e.boss ? 7 : 4)) {
    explosion(e.x + rnd(-e.r, e.r) * 0.8, e.y + rnd(-e.r, e.r) * 0.8, e.z + rnd(-10, 20), e.boss ? 1.3 : 0.9, (n) => g.shake(n * 0.5));
    audio.play("explode", 0.7);
  }
  if (e.deadT > heavy || e.z < -200) finishDeath(g, e);
}

export function updateEnemies(g: Game, dt: number) {
  const es = g.enemies;
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    e.flash = Math.max(0, e.flash - dt * 6);
    e.spin += dt * 30;
    if (e.dying) {
      updateDying(g, e, dt);
      continue;
    }
    if (e.stun > 0) {
      e.stun -= dt;
      e.vx *= 0.96;
      e.vy *= 0.96;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z -= 10 * dt;
      if (Math.random() < dt * 20) sparks(e.x, e.y, e.z, 2, 80, [150, 230, 255]);
      continue;
    }
    e.t += dt;
    e.cd -= dt;
    e.bt -= dt;
    e.cd2 -= dt;
    aiTick(g, e, dt);
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.z += (e.zt - e.z) * Math.min(1, dt * 1.2);
    // damage smoke
    const frac = e.hp / e.maxHp;
    if (frac < 0.5 && Math.random() < dt * (e.boss ? 18 : 8) * (1 - frac)) {
      smoke(e.x + rnd(-e.r, e.r) * 0.4, e.y + rnd(-e.r, e.r) * 0.4, e.z, e.r * 0.3 + 5, 1.2, frac < 0.25 ? 0.8 : 0.6, 8);
      if (frac < 0.3) fireP(e.x + rnd(-e.r, e.r) * 0.4, e.y + rnd(-e.r, e.r) * 0.4, e.z, e.r * 0.25 + 4, 0.35);
    }
    // exhaust trail for fast flyers
    if ((e.kind === "fighter" || e.kind === "bomber") && Math.random() < dt * 10) {
      addP("smoke", e.x - Math.cos(e.hdg) * e.r, e.y - Math.sin(e.hdg) * e.r, e.z, { life: 0.7, size: 3, grow: 4, r: 235, g: 240, b: 250, a: 0.22, vz: 0 });
    }
  }
  let w = 0;
  for (let i = 0; i < es.length; i++) {
    if (!es[i].dead) es[w++] = es[i];
    else if (g.selectedEnemy === es[i]) g.selectedEnemy = null;
  }
  es.length = w;
}

function aiTick(g: Game, e: Enemy, dt: number) {
  const wave = g.wave;
  switch (e.kind) {
    case "fighter": {
      if (e.state === "attack") {
        if (!e.tgt || e.tgt.hp <= 0 || !g.buildings.includes(e.tgt)) if (!e.aimX || e.t < 0.05 || (e.tgt && e.tgt.hp <= 0)) pickAim(g, e);
        aimPoint(e);
        const d = Math.hypot(e.aimX - e.x, e.aimY - e.y);
        const want = steer(e, e.aimX, e.aimY, dt, e.def.turn, e.speed);
        e.zt = 60 + 24 * Math.sin(e.seed + e.t * 1.3);
        if (e.burst <= 0 && e.cd <= 0 && d < 340 && Math.abs(angNorm(want - e.hdg)) < 0.22) {
          e.burst = 5 + (wave > 8 ? 2 : 0);
          e.cd = 1.7 + rnd(0, 1.2);
        }
        if (e.burst > 0 && e.bt <= 0) {
          shootBullet(g, e, e.burst, 4);
          e.burst--;
          e.bt = 0.075;
        }
        if (d < 110 || e.t > 7) {
          e.state = "break";
          e.t = 0;
          const a = rnd(TAU);
          e.wx = Math.cos(a) * 640;
          e.wy = Math.sin(a) * 640;
        }
      } else {
        steer(e, e.wx, e.wy, dt, e.def.turn, e.speed);
        e.zt = 90;
        if (Math.hypot(e.x - e.wx, e.y - e.wy) < 120 || e.t > 4.5) {
          e.state = "attack";
          e.t = 0;
          pickAim(g, e);
        }
      }
      break;
    }
    case "drone": {
      if (!e.tgt || e.tgt.hp <= 0) pickAim(g, e);
      aimPoint(e);
      const d = Math.hypot(e.aimX - e.x, e.aimY - e.y);
      const want = Math.atan2(e.aimY - e.y, e.aimX - e.x) + 0.35 * Math.sin(e.t * 6 + e.seed) * Math.min(1, d / 200);
      e.hdg = turnToward(e.hdg, want, e.def.turn * dt);
      e.vx = Math.cos(e.hdg) * e.speed;
      e.vy = Math.sin(e.hdg) * e.speed;
      e.roll = Math.sin(e.t * 8) * 0.3;
      e.zt = d < 150 ? 14 : 45;
      if (d < 20) {
        enemyBlast(g, e.x, e.y, 14, 38 * e.dmgMul, 55, e.tgt);
        e.hp = 0;
        killEnemy(g, e, true);
        finishDeathSilently(e);
      }
      break;
    }
    case "heli": {
      e.slot += dt * 0.05 * Math.sin(e.seed);
      const sx = Math.cos(e.slot) * e.slotR,
        sy = Math.sin(e.slot) * e.slotR;
      if (!e.tgt || e.tgt.hp <= 0) pickAim(g, e);
      aimPoint(e);
      hover(e, sx + Math.cos(e.t * 0.7 + e.seed) * 30, sy + Math.sin(e.t * 0.9 + e.seed) * 30, dt, e.speed, e.aimX, e.aimY, 1.6);
      const d = Math.hypot(e.aimX - e.x, e.aimY - e.y);
      if (e.burst <= 0 && e.cd <= 0 && d < 470) {
        e.burst = 2;
        e.cd = 2.6 + rnd(0, 1);
      }
      if (e.burst > 0 && e.bt <= 0) {
        shootRocket(g, e, e.burst, 15, 30);
        e.burst--;
        e.bt = 0.28;
      }
      break;
    }
    case "bomber": {
      if (e.state === "attack") {
        if (!e.tgt || e.tgt.hp <= 0) pickAim(g, e);
        aimPoint(e);
        const d = Math.hypot(e.aimX - e.x, e.aimY - e.y);
        steer(e, e.aimX, e.aimY, dt, e.def.turn, e.speed);
        if (d < 80) {
          e.state = "over";
          e.t = 0;
          e.bombs = 5 + Math.floor(wave / 6);
        }
        if (e.t > 14) pickAim(g, e), (e.t = 0);
      } else {
        e.roll *= 0.95;
        if (e.bombs > 0 && e.cd <= 0) {
          const c = cellAt(e.x, e.y);
          if (cellKind(c.i, c.j, g.dockLevel) !== "void") {
            dropBomb(g, e, 30, 44);
            e.bombs--;
            e.cd = 0.18;
          }
        }
        if (Math.hypot(e.x, e.y) > 600 || e.t > 9) {
          e.state = "attack";
          e.t = 0;
          pickAim(g, e);
        }
      }
      e.zt = 100;
      break;
    }
    case "zeppelin":
    case "barge": {
      const isZ = e.kind === "zeppelin";
      e.slot += dt * 0.035 * (e.seed > 3 ? 1 : -1);
      const sx = Math.cos(e.slot) * e.slotR,
        sy = Math.sin(e.slot) * e.slotR;
      if (!e.tgt || e.tgt.hp <= 0) pickAim(g, e);
      hover(e, sx, sy, dt, e.speed, e.aimX, e.aimY, 0.5);
      if (isZ) {
        if (e.cd <= 0 && Math.hypot(e.x, e.y) < 520) {
          shootShell(g, e, e.spawned++, 32, 55, 360, 90);
          e.cd = 2.9;
        }
        if (e.burst <= 0 && e.cd2 <= 0) {
          e.burst = 4;
          e.cd2 = 1.8;
        }
        if (e.burst > 0 && e.bt <= 0) {
          pickAim(g, e);
          shootBullet(g, e, e.burst, 5, 480);
          e.burst--;
          e.bt = 0.12;
        }
      } else if (e.cd <= 0 && Math.hypot(e.x, e.y) < 760) {
        shootShell(g, e, e.spawned++, 52, 78, 300, 220);
        e.cd = 3.8;
      }
      break;
    }
    case "condor":
      bossCondor(g, e, dt);
      break;
    case "leviathan":
      bossLeviathan(g, e, dt);
      break;
    case "dreadnought":
      bossDread(g, e, dt);
      break;
  }
}
function finishDeathSilently(e: Enemy) {
  e.dying = false;
  e.dead = true;
}

/* ---------------- bosses ---------------- */
function bossSummon(g: Game, e: Enemy, kind: string, n: number) {
  for (let i = 0; i < n; i++) {
    const m = spawnEnemy(g, kind, e.x + rnd(-40, 40), e.y + rnd(-40, 40), e.z, rnd(TAU), { hpMul: 0.8 });
    m.state = kind === "heli" ? "hover" : "attack";
    if (kind === "drone") m.speed *= 1.1;
  }
  g.toast("Босс вызывает подкрепление!", "bad");
  audio.play("warn");
}

function bossCondor(g: Game, e: Enemy, dt: number) {
  const hpf = e.hp / e.maxHp;
  if (e.phase === 0 && hpf < 0.66) {
    e.phase = 1;
    bossSummon(g, e, "fighter", 3);
  } else if (e.phase === 1 && hpf < 0.33) {
    e.phase = 2;
    bossSummon(g, e, "fighter", 4);
  }
  const sp = e.speed * (1 + e.phase * 0.12);
  switch (e.state) {
    case "enter":
      steer(e, 0, 0, dt, 0.7, sp);
      if (Math.hypot(e.x, e.y) < 330) {
        e.state = "pass";
        e.t = 0;
        e.bombs = 18;
        pickAim(g, e);
      }
      break;
    case "pass":
      steer(e, e.aimX, e.aimY, dt, 0.35, sp);
      if (Math.hypot(e.aimX - e.x, e.aimY - e.y) < 90) {
        e.state = "over";
        e.t = 0;
        e.bombs = 18 + e.phase * 5;
      }
      if (e.t > 12) e.state = "orbit", (e.t = 0);
      break;
    case "over": {
      if (e.bombs > 0 && e.cd <= 0) {
        const c = cellAt(e.x, e.y);
        if (cellKind(c.i, c.j, g.dockLevel) !== "void" || Math.abs(e.x) < 380) {
          dropBomb(g, e, 26, 46);
          dropBomb(g, { ...e, x: e.x, y: e.y + 28 } as Enemy, 26, 46);
          e.bombs--;
          e.cd = 0.14;
        }
      }
      if (Math.hypot(e.x, e.y) > 560 || e.t > 9) {
        e.state = "orbit";
        e.t = 0;
      }
      break;
    }
    case "orbit": {
      const a = Math.atan2(e.y, e.x);
      steer(e, Math.cos(a + 0.5) * 440, Math.sin(a + 0.5) * 440, dt, 0.9, sp * 0.85);
      if (e.cd2 <= 0 && Math.hypot(e.x, e.y) < 620) {
        pickAim(g, e);
        shootBullet(g, e, Math.floor(e.t * 7), 6, 540);
        e.cd2 = 0.16 - e.phase * 0.02;
      }
      if (e.t > 8) {
        e.state = "pass";
        e.t = 0;
        pickAim(g, e);
      }
      break;
    }
  }
  e.zt = 120;
}

function bossLeviathan(g: Game, e: Enemy, dt: number) {
  const hpf = e.hp / e.maxHp;
  if (e.phase === 0 && hpf < 0.5) {
    e.phase = 1;
    bossSummon(g, e, "heli", 2);
  }
  e.slot += dt * 0.025;
  hover(e, Math.cos(e.slot) * e.slotR, Math.sin(e.slot) * e.slotR, dt, e.speed, 0, 0, 0.4);
  e.patT -= dt;
  if (e.patT <= 0) {
    e.pat = (e.pat + 1) % 3;
    if (e.pat === 0) {
      e.patT = 5.5;
      e.burst = 5 + e.phase * 2;
      e.bt = 0;
    } else if (e.pat === 1) {
      e.patT = 3.8;
      e.bt = 0;
    } else {
      e.patT = 6.5;
      bossSummon(g, e, "drone", 4 + e.phase * 3);
    }
  }
  if (e.pat === 0 && e.burst > 0 && e.bt <= 0) {
    shootShell(g, e, e.burst, 42, 72, 330, 120);
    e.burst--;
    e.bt = 0.5;
  }
  if (e.pat === 1 && e.bt <= 0) {
    pickAim(g, e);
    shootBullet(g, e, Math.floor(e.t * 11), 6, 520);
    e.bt = 0.085;
  }
  e.zt = 110;
}

function bossDread(g: Game, e: Enemy, dt: number) {
  const hpf = e.hp / e.maxHp;
  if (e.phase === 0 && hpf < 0.6) {
    e.phase = 1;
    bossSummon(g, e, "bomber", 2);
  } else if (e.phase === 1 && hpf < 0.3) {
    e.phase = 2;
    bossSummon(g, e, "fighter", 5);
  }
  e.slot += dt * 0.02;
  hover(e, Math.cos(e.slot) * e.slotR, Math.sin(e.slot) * e.slotR, dt, e.speed, 0, 0, 0.35);
  if (e.beam) {
    const bm = e.beam;
    bm.t += dt;
    const charge = 2.2,
      sweep = 2.4;
    if (bm.t > charge + sweep) e.beam = null;
    else {
      const u = clamp((bm.t - charge) / sweep, 0, 1);
      bm.on = bm.t > charge;
      bm.tx = bm.a0 + (bm.a1 - bm.a0) * u;
      bm.ty = -130 + 260 * (e.seed > 3 ? u : 1 - u);
      if (bm.on) {
        for (const b of g.buildings) {
          if (Math.hypot(b.x - bm.tx, b.y - bm.ty) < 44) g.damageBuilding(b, 70 * dt * e.dmgMul);
        }
        if (insideHull(bm.tx, bm.ty, g)) g.hurtHull(10 * dt * e.dmgMul);
        if (Math.random() < dt * 40) {
          fireP(bm.tx + rnd(-14, 14), bm.ty + rnd(-14, 14), 6, 12, 0.4);
          sparks(bm.tx, bm.ty, 8, 2, 120, [255, 120, 255]);
        }
        g.shake(0.4);
      }
    }
  }
  e.patT -= dt;
  if (e.patT <= 0 && !e.beam) {
    e.pat = (e.pat + 1) % 3;
    if (e.pat === 0) {
      e.patT = 5;
      e.burst = 8 + e.phase * 3;
      e.bt = 0;
    } else if (e.pat === 1) {
      e.patT = 7;
      e.beam = { a0: rnd(-140, 60), a1: rnd(60, 260), t: 0, T: 4.6, on: false, tx: 0, ty: 0 };
      g.toast("Дредноут заряжает лазер!", "bad");
      audio.play("boss", 0.5);
    } else {
      e.patT = 5;
      e.burst = 5 + e.phase;
      e.bt = 0;
    }
  }
  if (e.pat === 0 && e.burst > 0 && e.bt <= 0) {
    pickAim(g, e);
    shootRocket(g, e, e.burst, 22, 38);
    e.burst--;
    e.bt = 0.17;
  }
  if (e.pat === 2 && e.burst > 0 && e.bt <= 0) {
    shootShell(g, e, e.burst, 56, 82, 320, 140);
    e.burst--;
    e.bt = 0.45;
  }
  e.zt = 120;
}

export function bossForWave(wave: number) {
  return BOSS_ORDER[(Math.floor(wave / 5) - 1) % BOSS_ORDER.length];
}
export const _unused = { debris, lvlEcon };
