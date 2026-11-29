import type { Building, Enemy, Meta, Proj, Settings, Toast } from "./types";
import { BMAP, BUILDINGS, ENEMIES, MAX_LVL, PERKS, UMAP, UNLOCK_TEXT, UPGRADES, BOSS_ORDER, waveBudget, upgradeCost, lvlDmg, lvlEcon, lvlHp, lvlRange, lvlRate, zoneOf, type BDef, type Res } from "./data";
import { CELL, TAU, clamp, pick, rnd } from "./util";
import { GH, GW, cellCenter, cellKind } from "./ship";
import { FXCFG, addP, explosion, floatText, fxs, glow, parts, ringFx, smoke, sparks, fireP } from "./fx";
import { hurtEnemy, killEnemy, spawnEnemy, updateBuildings, updateEnemies, updateProjs } from "./combat";
import { audio } from "./audio";

const LS_META = "skyark.meta.v1",
  LS_RUN = "skyark.run.v1",
  LS_SET = "skyark.settings.v1";

const DEF_SETTINGS: Settings = { master: 0.7, music: 0.45, sfx: 0.8, shake: true, numbers: true, quality: 2, grid: true, difficulty: 1, hints: true };
const DEF_META: Meta = { bp: 0, perks: {}, bestWave: 0, bestDist: 0, runs: 0, kills: 0, bosses: 0, seenIntro: false };

export class Game {
  settings: Settings;
  meta: Meta;
  phase: "menu" | "play" | "over" = "menu";
  paused = false;
  fast = 1;
  t = 0;
  res = { gold: 0, coal: 0, aether: 0 };
  hull = 1000;
  wave = 0;
  waveTimer = 45;
  waveClock = 0;
  spawnQ: { t: number; kind: string; ang: number; hpMul: number; slot?: number }[] = [];
  waveCleared = true;
  distance = 0;
  speed = 0;
  throttle = 1;
  lowCoal = false;
  upg: Record<string, number> = {};
  buildings: Building[] = [];
  grid: (Building | null)[][] = [];
  enemies: Enemy[] = [];
  projs: Proj[] = [];
  selected: Building | null = null;
  selectedEnemy: Enemy | null = null;
  buildKind: string | null = null;
  hover: { i: number; j: number } | null = null;
  cd = { pulse: 0, emp: 0 };
  toasts: Toast[] = [];
  stats = { kills: 0, built: 0, bosses: 0, taken: 0 };
  view = { w: 1280, h: 720, cx: 640, cy: 380, zoom: 1, halfW: 640, halfH: 360, bob: 0 };
  shakeAmt = 0;
  redFlash = 0;
  whiteFlash = 0;
  income = { gold: 0, coal: 0, aether: 0 };
  coalNet = 0;
  prod = { gold: 0, coal: 0, aether: 0, coalUse: 0 };
  prodT = 0;
  zoneFrom = 0;
  zoneTo = 0;
  zoneT = 1;
  summary = { wave: 0, dist: 0, kills: 0, bp: 0, bosses: 0 };
  version = 0;
  idc = 1;
  hinted = new Set<string>();
  supT = 0;
  bpBonus = 0;
  lastLossToast = 0;
  wind = 0;
  runTime = 0;
  saveT = 0;
  warnT = 0;

  constructor() {
    this.settings = { ...DEF_SETTINGS, ...this.read(LS_SET) };
    this.meta = { ...DEF_META, ...this.read(LS_META) };
    this.meta.perks = { ...(this.meta.perks || {}) };
    this.clearGrid();
    this.applySettings();
  }
  read(k: string) {
    try {
      const s = localStorage.getItem(k);
      return s ? JSON.parse(s) : {};
    } catch {
      return {};
    }
  }
  write(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  }
  saveMeta() {
    this.write(LS_META, this.meta);
  }
  saveSettings() {
    this.write(LS_SET, this.settings);
    this.applySettings();
  }
  applySettings() {
    const s = this.settings;
    audio.setVol(s.master, s.music, s.sfx);
    FXCFG.maxParts = [350, 700, 1300][s.quality];
    FXCFG.density = [0.5, 0.8, 1][s.quality];
    FXCFG.numbers = s.numbers;
  }
  nextId() {
    return this.idc++;
  }
  perk(id: string) {
    return this.meta.perks[id] || 0;
  }
  u(id: string) {
    return this.upg[id] || 0;
  }
  get dockLevel() {
    return this.u("docks");
  }
  get hullMax() {
    return Math.round(1000 * (1 + 0.25 * this.u("hull")) * (1 + 0.08 * this.perk("hullPlus")));
  }
  caps() {
    let gold = 1500,
      coal = 400 + 100 * this.perk("startCoal"),
      aether = 80;
    for (const b of this.buildings) {
      if (b.kind === "depot" && b.built >= 1) {
        const m = lvlEcon(b.lvl);
        gold += 700 * m;
        coal += 250 * m;
        aether += 40 * m;
      }
    }
    return { gold, coal, aether };
  }
  lootMul() {
    return 1 + 0.06 * this.perk("loot");
  }
  goldMul() {
    return 1 + 0.12 * this.u("commerce");
  }
  tDmg(b: Building) {
    return BMAP[b.kind].dmg! * lvlDmg(b.lvl) * (1 + 0.08 * this.u("ballistics")) * (1 + 0.04 * this.perk("dmg"));
  }
  tRange(b: Building) {
    return BMAP[b.kind].range! * lvlRange(b.lvl) * (1 + 0.07 * this.u("optics"));
  }
  tRate(b: Building) {
    return BMAP[b.kind].rate! * lvlRate(b.lvl) * (1 + b.buff) * (this.lowCoal ? 0.6 : 1);
  }
  useCoal(n: number) {
    if (n <= 0) return;
    this.res.coal = Math.max(0, this.res.coal - n);
    this.prod.coalUse += n;
  }
  shake(n: number) {
    if (!this.settings.shake) return;
    this.shakeAmt = Math.min(16, this.shakeAmt + n);
  }
  toast(text: string, kind: Toast["kind"] = "info") {
    this.toasts.push({ id: this.nextId(), text, kind, t: kind === "boss" ? 4.5 : 3.4 });
    if (this.toasts.length > 4) this.toasts.shift();
  }
  hint(key: string, text: string) {
    if (!this.settings.hints || this.hinted.has(key)) return;
    this.hinted.add(key);
    this.toast(text, "info");
  }

  /* ---------------- grid ---------------- */
  clearGrid() {
    this.grid = [];
    for (let i = 0; i < GW; i++) this.grid.push(new Array(GH).fill(null));
  }
  costOf(def: BDef): Res {
    const c: Res = { ...def.cost };
    if (c.aether) c.aether = Math.ceil(c.aether * (1 - 0.1 * this.u("aethertech")));
    return c;
  }
  canAfford(c: Res) {
    return (c.gold ?? 0) <= this.res.gold + 1e-6 && (c.coal ?? 0) <= this.res.coal + 1e-6 && (c.aether ?? 0) <= this.res.aether + 1e-6;
  }
  pay(c: Res) {
    this.res.gold -= c.gold ?? 0;
    this.res.coal -= c.coal ?? 0;
    this.res.aether -= c.aether ?? 0;
  }
  gainRes(gold: number, coal: number, aether: number, x?: number, y?: number, z?: number) {
    const cap = this.caps();
    this.res.gold = Math.min(cap.gold, this.res.gold + gold);
    this.res.coal = Math.min(cap.coal, this.res.coal + coal);
    this.res.aether = Math.min(cap.aether, this.res.aether + aether);
    if (x !== undefined && y !== undefined) {
      let dz = 0;
      if (gold > 0) floatText(x, y, (z ?? 0) + dz, `+${gold}`, [255, 214, 80], 15), (dz += 14);
      if (coal > 0) floatText(x + 14, y, (z ?? 0) + dz, `+${coal}`, [190, 200, 215], 12);
      if (aether > 0) floatText(x - 14, y, (z ?? 0) + dz + 8, `+${aether}`, [120, 235, 255], 13);
      for (let k = 0; k < Math.min(6, 1 + gold / 15); k++) addP("coin", x, y, z ?? 0, { life: 0.9, size: 3.5, vx: rnd(-40, 40), vy: rnd(-40, 40), vz: rnd(80, 180), grav: 380, r: 255, g: 215, b: 80, world: false });
      audio.play("coin");
    }
  }
  canPlace(id: string, i: number, j: number): string {
    const def = BMAP[id];
    if (!def) return "?";
    if (def.unlock > Math.max(1, this.wave)) return "Недоступно";
    for (let a = 0; a < def.w; a++)
      for (let b = 0; b < def.h; b++) {
        const k = cellKind(i + a, j + b, this.dockLevel);
        if (k === "void" || k === "block") return "Нет места";
        if (this.grid[i + a][j + b]) return "Занято";
        if (def.zone === "deck" && k !== "deck") return def.kind === "turret" ? "Только на палубе" : "Только на палубе";
        if (def.zone === "dock" && k !== "dock") return "Только на доках";
      }
    return "";
  }
  place(id: string, i: number, j: number): boolean {
    const def = BMAP[id];
    const reason = this.canPlace(id, i, j);
    if (reason) {
      audio.play("error");
      this.toast(reason, "bad");
      return false;
    }
    const cost = this.costOf(def);
    if (!this.canAfford(cost)) {
      audio.play("error");
      this.toast("Не хватает ресурсов", "bad");
      return false;
    }
    this.pay(cost);
    const c = cellCenter(i, j);
    const x = c.x + ((def.w - 1) * CELL) / 2,
      y = c.y + ((def.h - 1) * CELL) / 2;
    const b: Building = {
      id: this.nextId(), kind: id, i, j, w: def.w, h: def.h, x, y, lvl: 1, hp: 1, maxHp: 1, cd: 0.5, aim: Math.atan2(y, x + 400), recoil: 0, target: null, retarget: 0, flash: 0, spin: 0,
      built: 0, prio: "near", buff: 0, shield: 0, shieldMax: 0, shieldT: 0, shieldHit: 0, salvo: 0, salvoT: 0, eff: 1, muzzle: 0, firing: 0, pulse: 0, invested: cost.gold ?? 0, healT: 0, anim: 0, warnT: 0,
    };
    b.maxHp = this.bMaxHp(b);
    b.hp = b.maxHp;
    if (def.id === "shield") {
      b.shieldMax = this.shieldMax(b);
      b.shield = b.shieldMax;
    }
    for (let a = 0; a < def.w; a++) for (let q = 0; q < def.h; q++) this.grid[i + a][j + q] = b;
    this.buildings.push(b);
    this.stats.built++;
    audio.play("build");
    for (let k = 0; k < 8; k++) smoke(x + rnd(-14, 14), y + rnd(-14, 14), 6, 8, 0.8, 0.2, 14);
    sparks(x, y, 8, 8, 120);
    this.selected = null;
    if (def.kind === "econ" && !this.hinted.has("econ")) this.hint("econ", "Экономика растёт — не забывайте про оборону!");
    return true;
  }
  bMaxHp(b: Building) {
    return Math.round(BMAP[b.kind].hp * 1.3 * lvlHp(b.lvl) * (1 + 0.15 * this.u("plating")));
  }
  shieldMax(b: Building) {
    return BMAP[b.kind].val! * (1 + 0.5 * (b.lvl - 1));
  }
  upCostOf(b: Building): Res {
    return b.lvl >= MAX_LVL ? {} : upgradeCost(BMAP[b.kind], b.lvl);
  }
  upgradeBuilding(b: Building) {
    if (b.lvl >= MAX_LVL) return;
    const c = this.upCostOf(b);
    if (!this.canAfford(c)) {
      audio.play("error");
      this.toast("Не хватает ресурсов", "bad");
      return;
    }
    this.pay(c);
    b.invested += c.gold ?? 0;
    b.lvl++;
    const old = b.maxHp;
    b.maxHp = this.bMaxHp(b);
    b.hp += b.maxHp - old;
    if (b.kind === "shield") {
      b.shieldMax = this.shieldMax(b);
      b.shield = b.shieldMax;
    }
    audio.play("upgrade");
    glow(b.x, b.y, 20, 70, 0.4, [255, 230, 140], 0.9);
    ringFx(b.x, b.y, 8, 70, 0.5, [255, 230, 140]);
    sparks(b.x, b.y, 20, 14, 150);
  }
  sellBuilding(b: Building) {
    const r = Math.floor(b.invested * 0.6);
    this.res.gold = Math.min(this.caps().gold, this.res.gold + r);
    this.removeBuilding(b);
    audio.play("sell");
    floatText(b.x, b.y, 30, `+${r}`, [255, 214, 80], 15);
    for (let k = 0; k < 6; k++) smoke(b.x + rnd(-12, 12), b.y + rnd(-12, 12), 8, 8, 0.7, 0.2, 14);
  }
  removeBuilding(b: Building) {
    for (let a = 0; a < b.w; a++) for (let q = 0; q < b.h; q++) if (this.grid[b.i + a]?.[b.j + q] === b) this.grid[b.i + a][b.j + q] = null;
    this.buildings = this.buildings.filter((x) => x !== b);
    if (this.selected === b) this.selected = null;
    for (const e of this.enemies) if (e.tgt === b) e.tgt = null;
  }
  repairCost(b: Building) {
    return Math.ceil((b.maxHp - b.hp) * 0.4);
  }
  repairBuilding(b: Building) {
    const c = this.repairCost(b);
    if (c <= 0) return;
    if (this.res.gold < c) return void (audio.play("error"), this.toast("Не хватает золота", "bad"));
    this.res.gold -= c;
    b.hp = b.maxHp;
    audio.play("heal");
    ringFx(b.x, b.y, 10, 50, 0.4, [120, 255, 160]);
  }
  repairAllCost() {
    return this.buildings.reduce((s, b) => s + this.repairCost(b), 0) + Math.ceil((this.hullMax - this.hull) * 0.5);
  }
  repairAll() {
    const c = this.repairAllCost();
    if (c <= 0) return;
    if (this.res.gold < c) return void (audio.play("error"), this.toast("Не хватает золота", "bad"));
    this.res.gold -= c;
    for (const b of this.buildings) b.hp = b.maxHp;
    this.hull = this.hullMax;
    audio.play("upgrade");
  }
  buyUpgrade(id: string) {
    const d = UMAP[id];
    const l = this.u(id);
    if (l >= d.max) return;
    const c = d.cost(l);
    if (!this.canAfford(c)) return void (audio.play("error"), this.toast("Не хватает ресурсов", "bad"));
    this.pay(c);
    this.upg[id] = l + 1;
    audio.play("upgrade");
    if (id === "hull") this.hull += 250;
    if (id === "plating") for (const b of this.buildings) {
      const o = b.maxHp;
      b.maxHp = this.bMaxHp(b);
      b.hp += b.maxHp - o;
    }
    if (id === "docks") this.dockDirty = true;
    this.toast(`${d.name}: уровень ${l + 1}`, "good");
  }
  dockDirty = true;
  buyPerk(id: string) {
    const p = PERKS.find((x) => x.id === id)!;
    const l = this.perk(id);
    if (l >= p.max) return;
    const c = p.cost[l];
    if (this.meta.bp < c) return void audio.play("error");
    this.meta.bp -= c;
    this.meta.perks[id] = l + 1;
    this.saveMeta();
    audio.play("upgrade");
    this.version++;
  }
  abilityReady(id: "pulse" | "emp") {
    return this.cd[id] <= 0 && this.wave >= (id === "pulse" ? 4 : 8);
  }
  useAbility(id: "pulse" | "emp") {
    if (this.phase !== "play" || !this.abilityReady(id)) return;
    audio.play("ability");
    if (id === "pulse") {
      this.cd.pulse = 60;
      for (const b of this.buildings) {
        b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.4);
        ringFx(b.x, b.y, 10, 60, 0.6, [120, 255, 160]);
      }
      this.hull = Math.min(this.hullMax, this.hull + this.hullMax * 0.15);
      ringFx(0, 0, 4, 420, 0.9, [120, 255, 170]);
      this.toast("Ремонтный импульс!", "good");
    } else {
      this.cd.emp = 90;
      for (const e of this.enemies) {
        if (e.dying) continue;
        e.stun = e.boss ? 1.8 : 4;
        hurtEnemy(this, e, (110 + this.wave * 12) * (e.boss ? 0.5 : 1), 1);
      }
      ringFx(0, 0, 30, 1100, 1, [140, 220, 255]);
      this.whiteFlash = 0.5;
      this.shake(8);
      this.toast("ЭМИ-импульс!", "good");
    }
  }
  setThrottle(n: number) {
    this.throttle = clamp(n, 0, 2);
    audio.play("click");
  }

  /* ---------------- hull / buildings damage ---------------- */
  hurtHull(d: number) {
    if (this.phase !== "play") return;
    const dm = d * 0.8;
    this.hull -= dm;
    this.stats.taken += dm;
    this.redFlash = Math.min(0.55, this.redFlash + 0.12);
    this.shake(1.2);
    if (this.hull <= 0) this.gameOver();
  }
  damageBuilding(b: Building, dmg: number) {
    if (b.hp <= 0) return;
    // shields
    for (const s of this.buildings) {
      if (s.kind !== "shield" || s.shield <= 0 || s.built < 1) continue;
      const r = BMAP.shield.radius!;
      if (Math.hypot(s.x - b.x, s.y - b.y) <= r) {
        const ab = Math.min(s.shield, dmg);
        s.shield -= ab;
        s.shieldT = 3;
        s.shieldHit = 1;
        dmg -= ab;
        audio.play("shield");
        if (dmg <= 0) return;
      }
    }
    b.hp -= dmg;
    b.flash = 1;
    if (b.hp <= 0) this.destroyBuilding(b);
  }
  destroyBuilding(b: Building) {
    explosion(b.x, b.y, 12, 1.3, (n) => this.shake(n));
    audio.play("explode");
    this.removeBuilding(b);
    this.redFlash = Math.min(0.55, this.redFlash + 0.15);
    for (let k = 0; k < 5; k++) smoke(b.x + rnd(-14, 14), b.y + rnd(-14, 14), 8, 14, 3.2, 0.9, 25);
    const now = this.t;
    if (now - this.lastLossToast > 2.5) {
      this.lastLossToast = now;
      this.toast(`Уничтожено: ${BMAP[b.kind].name}`, "bad");
    }
  }
  bossDown(e: Enemy) {
    this.stats.bosses++;
    this.meta.bosses++;
    this.bpBonus += 4;
    this.toast(`${e.def.name} повержен!`, "good");
    this.waveTimer = 22;
    audio.play("victory");
    this.whiteFlash = 0.35;
    this.hull = Math.min(this.hullMax, this.hull + this.hullMax * 0.2);
    this.hint("boss", "Награда за босса: ресурсы и ремонт корпуса");
  }

  /* ---------------- run lifecycle ---------------- */
  resetRun() {
    this.res = { gold: 460 + 120 * this.perk("startGold"), coal: 110 + 50 * this.perk("startCoal"), aether: 0 };
    this.upg = {};
    this.buildings = [];
    this.clearGrid();
    this.enemies = [];
    this.projs = [];
    parts.length = 0;
    fxs.length = 0;
    this.wave = 0;
    this.waveTimer = 40;
    this.waveCleared = true;
    this.spawnQ = [];
    this.distance = 0;
    this.stats = { kills: 0, built: 0, bosses: 0, taken: 0 };
    this.cd = { pulse: 0, emp: 0 };
    this.selected = null;
    this.buildKind = null;
    this.throttle = 1;
    this.toasts = [];
    this.hinted.clear();
    this.bpBonus = 0;
    this.runTime = 0;
    this.dockDirty = true;
    this.zoneFrom = this.zoneTo = 0;
    this.zoneT = 1;
    this.hull = this.hullMax;
    this.lowCoal = false;
  }
  start() {
    audio.init();
    this.resetRun();
    this.phase = "play";
    this.paused = false;
    this.fast = 1;
    this.meta.runs++;
    this.saveMeta();
    this.hint("start", "Выберите постройку внизу и кликните по палубе или доку");
    window.setTimeout(() => this.hint("start2", "Угольные сборщики и золотые турбины ставьте на доки по бортам"), 5000);
    this.version++;
  }
  hasRun() {
    return !!localStorage.getItem(LS_RUN);
  }
  continueRun(): boolean {
    const d = this.read(LS_RUN);
    if (!d || !d.v) return false;
    audio.init();
    this.resetRun();
    this.res = d.res;
    this.upg = d.upg || {};
    this.wave = d.wave;
    this.waveTimer = 12;
    this.distance = d.distance;
    this.throttle = d.throttle ?? 1;
    this.cd = d.cd || this.cd;
    this.stats = d.stats || this.stats;
    this.bpBonus = d.bpBonus || 0;
    this.settings.difficulty = d.diff ?? this.settings.difficulty;
    this.zoneFrom = this.zoneTo = zoneOf(Math.max(1, this.wave));
    for (const s of d.b as { k: string; i: number; j: number; l: number; hp: number; p: Building["prio"]; inv: number }[]) {
      const def = BMAP[s.k];
      if (!def) continue;
      const c = cellCenter(s.i, s.j);
      const b: Building = {
        id: this.nextId(), kind: s.k, i: s.i, j: s.j, w: def.w, h: def.h, x: c.x + ((def.w - 1) * CELL) / 2, y: c.y + ((def.h - 1) * CELL) / 2, lvl: s.l, hp: s.hp, maxHp: 1, cd: 0.5, aim: 0, recoil: 0, target: null, retarget: 0, flash: 0, spin: 0,
        built: 1, prio: s.p, buff: 0, shield: 0, shieldMax: 0, shieldT: 0, shieldHit: 0, salvo: 0, salvoT: 0, eff: 1, muzzle: 0, firing: 0, pulse: 0, invested: s.inv, healT: 0, anim: 0, warnT: 0,
      };
      b.maxHp = this.bMaxHp(b);
      b.hp = Math.min(b.hp, b.maxHp);
      if (b.kind === "shield") b.shieldMax = b.shield = this.shieldMax(b);
      for (let a = 0; a < def.w; a++) for (let q = 0; q < def.h; q++) this.grid[s.i + a][s.j + q] = b;
      this.buildings.push(b);
    }
    this.hull = Math.min(d.hull, this.hullMax);
    this.phase = "play";
    this.paused = false;
    this.toast("Полёт продолжается", "info");
    this.version++;
    return true;
  }
  saveRun() {
    if (this.phase !== "play") return;
    this.write(LS_RUN, {
      v: 1, res: this.res, upg: this.upg, wave: this.wave, distance: this.distance, throttle: this.throttle, cd: this.cd, stats: this.stats, hull: this.hull, bpBonus: this.bpBonus, diff: this.settings.difficulty,
      b: this.buildings.map((b) => ({ k: b.kind, i: b.i, j: b.j, l: b.lvl, hp: b.hp, p: b.prio, inv: b.invested })),
    });
  }
  abandon() {
    // go to menu, keep save
    this.saveRun();
    this.phase = "menu";
    this.paused = false;
    this.enemies = [];
    this.projs = [];
    this.spawnQ = [];
    this.selected = null;
    this.buildKind = null;
    this.version++;
  }
  toMenu() {
    this.phase = "menu";
    this.enemies = [];
    this.projs = [];
    this.buildings = [];
    this.clearGrid();
    this.selected = null;
    this.version++;
  }
  gameOver() {
    if (this.phase !== "play") return;
    this.phase = "over";
    const bp = Math.floor((this.wave * 2.2 + this.distance / 500 + this.bpBonus) * (1 + 0.15 * this.perk("bp")));
    this.summary = { wave: this.wave, dist: this.distance, kills: this.stats.kills, bp, bosses: this.stats.bosses };
    this.meta.bp += bp;
    this.meta.bestWave = Math.max(this.meta.bestWave, this.wave);
    this.meta.bestDist = Math.max(this.meta.bestDist, this.distance);
    this.saveMeta();
    try {
      localStorage.removeItem(LS_RUN);
    } catch {
      /* ignore */
    }
    audio.play("lose");
    for (let i = 0; i < 12; i++) window.setTimeout(() => explosion(rnd(-250, 250), rnd(-100, 100), rnd(0, 40), 1.6, (n) => this.shake(n)), i * 140);
    this.version++;
  }

  /* ---------------- waves ---------------- */
  spawnPos(ang: number, extra: number) {
    const v = this.view;
    const ca = Math.cos(ang),
      sa = Math.sin(ang);
    const sxd = Math.abs(ca - sa),
      syd = Math.abs(ca + sa) * 0.5;
    const rx = sxd > 0.05 ? (v.halfW / v.zoom + 160) / sxd : 1e9;
    const ry = syd > 0.05 ? (v.halfH / v.zoom + 220) / syd : 1e9;
    const R = Math.min(rx, ry, 1500) + extra;
    return { x: ca * R, y: sa * R };
  }
  callWave() {
    if (this.phase !== "play" || this.bossActive()) return;
    if (this.waveTimer > 3) {
      const bonus = Math.floor(this.waveTimer * 1.2);
      this.res.gold = Math.min(this.caps().gold, this.res.gold + bonus);
      floatText(0, 0, 60, `Досрочно +${bonus}`, [255, 214, 80], 16);
      this.waveTimer = 0;
    }
  }
  bossActive() {
    return this.enemies.some((e) => e.boss && !e.dead) || this.spawnQ.some((s) => ENEMIES[s.kind].boss);
  }
  launchWave() {
    this.wave++;
    const n = this.wave;
    this.waveCleared = false;
    this.waveClock = 0;
    audio.play("horn");
    const nz = zoneOf(n);
    if (nz !== this.zoneTo) {
      this.zoneFrom = this.zoneTo;
      this.zoneTo = nz;
      this.zoneT = 0;
    }
    if (UNLOCK_TEXT[n]) this.toast(UNLOCK_TEXT[n], "unlock");
    const diff = [0.8, 1, 1.25][this.settings.difficulty];
    let budget = waveBudget(n) * diff;
    const isBoss = n % 5 === 0;
    const q: Game["spawnQ"] = [];
    if (isBoss) {
      const kind = BOSS_ORDER[(n / 5 - 1) % BOSS_ORDER.length];
      q.push({ t: 2.5, kind, ang: rnd(TAU), hpMul: 1 + Math.floor((n - 1) / 15) * 0.5 });
      budget *= 0.45;
      this.toast(`⚠ БОСС: ${ENEMIES[kind].name}`, "boss");
      audio.play("boss");
    } else {
      this.toast(`Волна ${n}`, "info");
    }
    const avail = Object.values(ENEMIES).filter((e) => !e.boss && e.minWave <= n);
    let t = 1;
    let guard = 0;
    let total = 0;
    while (budget > 5 && guard++ < 60 && total < 60) {
      const cand = avail.filter((e) => e.threat <= budget + 6);
      if (!cand.length) break;
      const tot = cand.reduce((s, e) => s + e.weight, 0);
      let r = rnd(tot);
      let ed = cand[0];
      for (const c of cand) {
        r -= c.weight;
        if (r <= 0) {
          ed = c;
          break;
        }
      }
      const group = ed.id === "fighter" ? 2 + Math.floor(rnd(3)) : ed.id === "drone" ? 3 + Math.floor(rnd(4)) : ed.id === "heli" || ed.id === "bomber" ? 1 + Math.floor(rnd(2)) : 1;
      const ang = rnd(TAU);
      for (let k = 0; k < group && budget > 0; k++) {
        total++;
        q.push({ t: t + k * 0.35, kind: ed.id, ang: ang + rnd(-0.12, 0.12), hpMul: 1, slot: ang + (k - group / 2) * 0.35 });
        budget -= ed.threat;
      }
      t += rnd(0.8, 2.2) + Math.min(3, n * 0.08);
    }
    q.sort((a, b) => a.t - b.t);
    this.spawnQ = q;
    this.interval = 40 + Math.min(12, n);
    this.waveTimer = this.interval;
    if (n === 1) this.hint("w1", "Турели наводятся автоматически. Расставьте оборону!");
    this.autosave();
  }
  interval = 34;
  autosave() {
    this.saveRun();
  }

  /* ---------------- main step ---------------- */
  update(dtRaw: number) {
    if (this.phase === "play" && !this.paused) {
      let dt = Math.min(dtRaw, 0.1) * this.fast;
      while (dt > 1e-6) {
        const s = Math.min(dt, 1 / 60);
        this.step(s);
        dt -= s;
      }
    } else if (this.phase !== "play") {
      this.ambient(Math.min(dtRaw, 0.05));
    }
    // UI-only timers (real time)
    for (const t of this.toasts) t.t -= dtRaw;
    this.toasts = this.toasts.filter((t) => t.t > 0);
    this.redFlash = Math.max(0, this.redFlash - dtRaw * 0.9);
    this.whiteFlash = Math.max(0, this.whiteFlash - dtRaw * 1.5);
    this.shakeAmt *= Math.pow(0.02, dtRaw);
  }

  ambient(dt: number) {
    this.t += dt;
    this.speed += (22 - this.speed) * Math.min(1, dt);
    this.wind = this.speed * 5;
    this.updateFx(dt);
    this.emitShipFx(dt);
    for (const b of this.buildings) b.anim += dt;
    if (this.zoneT < 1) this.zoneT = Math.min(1, this.zoneT + dt / 8);
  }

  step(dt: number) {
    this.t += dt;
    this.runTime += dt;
    const thrMul = [0.6, 1, 1.5][this.throttle];
    const engines = this.u("engines");
    // engine / coal
    const burn = [0.25, 0.5, 1.0][this.throttle] * (1 - 0.12 * engines);
    if (this.res.coal <= 0.001) {
      if (!this.lowCoal) {
        this.lowCoal = true;
        this.toast("Нет угля! Скорость и огонь снижены", "bad");
        audio.play("warn");
      }
    } else if (this.res.coal > 6) this.lowCoal = false;
    this.useCoal(burn * dt);
    const effThr = this.lowCoal ? 0.35 : thrMul;
    const targetSpeed = 22 * effThr * (1 + 0.08 * engines);
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 0.8);
    this.wind = this.speed * 5;
    this.distance += this.speed * dt;
    // zones
    if (this.zoneT < 1) this.zoneT = Math.min(1, this.zoneT + dt / 8);
    // waves
    this.waveClock += dt;
    while (this.spawnQ.length && this.spawnQ[0].t <= this.waveClock) {
      const s = this.spawnQ.shift()!;
      const fast = s.kind === "fighter" || s.kind === "drone" || s.kind === "bomber";
      const p = this.spawnPos(s.ang, fast ? 120 : 0);
      const e = spawnEnemy(this, s.kind, p.x, p.y, 80, Math.atan2(-p.y, -p.x), { slot: s.slot ?? s.ang, hpMul: s.hpMul });
      if (e.boss) {
        this.hint("bossinfo", "У боссов своя шкала здоровья сверху. Нужны мощные турели!");
      }
    }
    const boss = this.bossActive();
    if (this.wave > 0 && this.spawnQ.length === 0 && this.enemies.length === 0 && !this.waveCleared) {
      this.waveCleared = true;
      const bonus = 25 + this.wave * 10;
      this.res.gold = Math.min(this.caps().gold, this.res.gold + bonus);
      this.toast(`Волна ${this.wave} отбита! +${bonus}`, "good");
      this.autosave();
    }
    if (!boss) {
      this.waveTimer -= dt * [0.8, 1, 1.35][this.throttle];
      if (this.waveTimer <= 0) this.launchWave();
    }
    // cooldowns
    this.cd.pulse = Math.max(0, this.cd.pulse - dt);
    this.cd.emp = Math.max(0, this.cd.emp - dt);

    this.economy(dt);
    this.support(dt);
    updateBuildings(this, dt);
    updateEnemies(this, dt);
    updateProjs(this, dt);
    this.updateFx(dt);
    this.emitShipFx(dt);

    // passive regen
    const rep = this.u("repair");
    {
      for (const b of this.buildings) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * (0.004 + 0.006 * rep) * dt);
      this.hull = Math.min(this.hullMax, this.hull + this.hullMax * 0.0015 * rep * dt);
    }
    // shields regen
    for (const b of this.buildings) {
      if (b.kind !== "shield") continue;
      b.shieldMax = this.shieldMax(b);
      if (b.shieldT > 0) b.shieldT -= dt;
      else b.shield = Math.min(b.shieldMax, b.shield + b.shieldMax * 0.12 * dt);
    }
    // low hull warning
    if (this.hull < this.hullMax * 0.3) {
      this.warnT -= dt;
      if (this.warnT <= 0) {
        this.warnT = 2.5;
        audio.play("warn");
        this.hint("hull", "Корпус в опасности! Ремонт (R) или ремонтные станции");
      }
    }
    // income sampling
    this.prodT += dt;
    if (this.prodT >= 1) {
      this.income = { gold: this.prod.gold / this.prodT, coal: this.prod.coal / this.prodT, aether: this.prod.aether / this.prodT };
      this.coalNet = (this.prod.coal - this.prod.coalUse) / this.prodT;
      this.prod = { gold: 0, coal: 0, aether: 0, coalUse: 0 };
      this.prodT = 0;
      this.version++;
    }
    // audio engine / music intensity
    audio.setEngine(this.speed / 33, true);
    audio.intensity += ((this.enemies.length > 0 ? Math.min(1, 0.3 + this.enemies.length / 14) : 0) - audio.intensity) * dt * 0.5;
    this.saveT += dt;
    if (this.saveT > 15) {
      this.saveT = 0;
      this.saveRun();
    }
  }

  economy(dt: number) {
    const cap = this.caps();
    const gm = this.goldMul() * 1;
    for (const b of this.buildings) {
      const def = BMAP[b.kind];
      if (b.built < 1) continue;
      if (def.kind === "econ") {
        const m = lvlEcon(b.lvl);
        let eff = 1;
        let gg = 0,
          cc = 0,
          aa = 0;
        if (b.kind === "coal") cc = def.val! * m * dt;
        else if (b.kind === "gold") gg = def.val! * m * gm * dt;
        else if (b.kind === "mint" || b.kind === "aether") {
          const need = def.coal! * m * dt;
          eff = need > 0 ? Math.min(1, this.res.coal / need) : 0;
          this.res.coal -= need * eff;
          this.prod.coalUse += need * eff;
          if (b.kind === "mint") gg = def.val! * m * gm * eff * dt;
          else aa = def.val! * m * eff * dt * (1 + 0.2 * this.u("aethertech"));
        }
        b.eff += (eff - b.eff) * Math.min(1, dt * 4);
        this.res.gold = Math.min(cap.gold, this.res.gold + gg);
        this.res.coal = Math.min(cap.coal, this.res.coal + cc);
        this.res.aether = Math.min(cap.aether, this.res.aether + aa);
        this.prod.gold += gg;
        this.prod.coal += cc;
        this.prod.aether += aa;
        b.pulse += gg + cc * 1.6 + aa * 12;
        if (b.pulse >= 9 && b.kind !== "depot") {
          const amt = Math.floor(b.pulse);
          b.pulse -= amt;
          const col: [number, number, number] = b.kind === "coal" ? [190, 200, 215] : b.kind === "aether" ? [120, 235, 255] : [255, 214, 80];
          floatText(b.x, b.y, 44, `+${b.kind === "coal" ? Math.round(amt / 1.6) : b.kind === "aether" ? Math.max(1, Math.round(amt / 12)) : amt}`, col, 12);
        }
      } else if (b.kind === "boiler") {
        if (this.res.coal > 0) {
          this.useCoal(def.coal! * dt);
          b.eff = 1;
        } else b.eff = 0;
      }
    }
  }

  support(dt: number) {
    this.supT += dt;
    if (this.supT < 0.5) return;
    const tick = this.supT;
    this.supT = 0;
    const boilers = this.buildings.filter((b) => b.kind === "boiler" && b.eff > 0.5 && b.built >= 1);
    for (const b of this.buildings) {
      if (BMAP[b.kind].kind === "turret") {
        let s = 0;
        for (const bo of boilers) if (Math.hypot(bo.x - b.x, bo.y - b.y) <= BMAP.boiler.radius!) s += BMAP.boiler.val! * (1 + 0.25 * (bo.lvl - 1));
        b.buff = Math.min(0.7, s);
      }
    }
    for (const h of this.buildings) {
      if (h.kind !== "healer" || h.built < 1) continue;
      const def = BMAP.healer;
      const amt = def.val! * (1 + 0.5 * (h.lvl - 1)) * tick;
      let healed = false;
      for (const b of this.buildings) {
        if (b.hp < b.maxHp && Math.hypot(b.x - h.x, b.y - h.y) <= def.radius!) {
          b.hp = Math.min(b.maxHp, b.hp + amt);
          healed = true;
          fxs.push({ kind: "heal", x: h.x, y: h.y, z: 30, x2: b.x, y2: b.y, z2: 14, life: 0.5, max: 0.5, r: 100, g: 255, b: 150, w: 2, seed: Math.random() });
          addP("glow", b.x + rnd(-8, 8), b.y + rnd(-8, 8), 14, { life: 0.7, size: 7, vz: 30, r: 120, g: 255, b: 160, a: 0.9, add: true, world: false });
        }
      }
      if (this.hull < this.hullMax) {
        this.hull = Math.min(this.hullMax, this.hull + amt * 0.25);
        healed = true;
      }
      h.eff = healed ? 1 : 0.3;
      if (healed) audio.play("heal");
    }
  }

  updateFx(dt: number) {
    const wind = this.wind;
    let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
        if (p.type !== "text" && p.type !== "coin") p.vz *= k;
      }
      p.vz -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.type === "smoke" || p.type === "debris" || p.type === "ember") p.x -= wind * dt;
      p.rot += p.vr * dt;
      p.size = Math.max(0.2, p.size + p.grow * dt);
      if (p.z < -350) continue;
      parts[w++] = p;
    }
    parts.length = w;
    w = 0;
    for (let i = 0; i < fxs.length; i++) {
      fxs[i].life -= dt;
      if (fxs[i].life > 0) fxs[w++] = fxs[i];
    }
    fxs.length = w;
  }

  emitShipFx(dt: number) {
    // funnels
    const k = 1 - Math.pow(0.0001, dt);
    if (Math.random() < k * 0.9 * (0.6 + this.speed / 40)) {
      for (const y of [-40, 40]) smoke(-120, y, 44, 9, 2.4, 0.55, 28);
    }
    // chimneys of boilers / mints
    for (const b of this.buildings) {
      if ((b.kind === "boiler" && b.eff > 0.5) || b.kind === "mint") {
        if (Math.random() < dt * 5 * (b.kind === "mint" ? b.eff : 1)) smoke(b.x + (b.kind === "boiler" ? -8 : -8), b.y + (b.kind === "boiler" ? 0 : -8), b.kind === "boiler" ? 40 : 38, 6, 1.6, 0.6, 24);
      }
      if (b.kind === "coal" && Math.random() < dt * 6 * b.eff) addP("ember", b.x + rnd(-6, 6), b.y + rnd(-6, 6), 20, { life: 0.6, size: 1.6, vz: 50, r: 255, g: 140, b: 40, add: true, vx: rnd(-10, 10) });
    }
    // engine glow sparks at stern nacelles
    if (Math.random() < dt * 14) for (const y of [-150, 150]) addP("smoke", -285, y, -16, { life: 0.9, size: 5, grow: 8, vx: -40, r: 230, g: 240, b: 255, a: 0.28 });
  }

  /* ---------------- picking ---------------- */
  pickBuilding(isoX: number, isoY: number): Building | null {
    const arr = [...this.buildings].sort((a, b) => b.x + b.y - (a.x + a.y));
    for (const b of arr) {
      const sx = b.x - b.y,
        sy = (b.x + b.y) * 0.5;
      const hw = b.w * 30 + 4;
      if (isoX > sx - hw && isoX < sx + hw && isoY > sy - 46 - (b.h - 1) * 6 && isoY < sy + 14 * b.h + 4) return b;
    }
    return null;
  }
  pickEnemy(isoX: number, isoY: number): Enemy | null {
    let best: Enemy | null = null,
      bd = 1e9;
    for (const e of this.enemies) {
      if (e.dying) continue;
      const sx = e.x - e.y,
        sy = (e.x + e.y) * 0.5 - e.z;
      const d = Math.hypot(sx - isoX, sy - isoY);
      if (d < e.r + 12 && d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
  buildingList(): BDef[] {
    return BUILDINGS;
  }
}

export const game = new Game();
export const _g = { pick, TAU, fireP, UPGRADES, killEnemy };
