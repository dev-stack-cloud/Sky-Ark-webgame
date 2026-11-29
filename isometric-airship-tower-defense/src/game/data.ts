import { V3, hex } from "./util";

export type ResKey = "gold" | "coal" | "aether";
export type Res = Partial<Record<ResKey, number>>;
export type BKind = "turret" | "econ" | "support";

export interface BDef {
  id: string;
  name: string;
  kind: BKind;
  desc: string;
  tips: string[];
  cost: Res;
  w: number;
  h: number;
  zone: "deck" | "dock" | "both";
  hp: number;
  unlock: number;
  range?: number;
  dmg?: number;
  rate?: number;
  speed?: number;
  splash?: number;
  coal?: number; // coal per shot / per second for processors
  turn?: number;
  val?: number;
  radius?: number;
  accent: string;
}

export const BUILDINGS: BDef[] = [
  {
    id: "gatling", name: "Пулемёт Гатлинга", kind: "turret", accent: "#f2c14e",
    desc: "Скорострельная турель. Дёшево и эффективно против лёгких самолётов и дронов.",
    tips: ["Быстрая стрельба", "Слаб против брони"],
    cost: { gold: 70 }, w: 1, h: 1, zone: "deck", hp: 110, unlock: 1,
    range: 280, dmg: 9, rate: 8, speed: 950, coal: 0.05, turn: 6,
  },
  {
    id: "flak", name: "Зенитная пушка", kind: "turret", accent: "#ff9a4a",
    desc: "Разрывные снаряды с уроном по площади. Отлично косит стаи.",
    tips: ["Урон по площади", "Средняя дальность"],
    cost: { gold: 130, coal: 20 }, w: 1, h: 1, zone: "deck", hp: 130, unlock: 2,
    range: 420, dmg: 36, rate: 1.1, speed: 720, splash: 70, coal: 0.5, turn: 3.6,
  },
  {
    id: "missile", name: "Ракетная установка", kind: "turret", accent: "#ff5a4a",
    desc: "Самонаводящиеся ракеты залпом по два. Бьёт на большую дистанцию.",
    tips: ["Самонаведение", "Дальний бой", "Хороша против бронированных"],
    cost: { gold: 240, coal: 40 }, w: 1, h: 1, zone: "deck", hp: 120, unlock: 4,
    range: 640, dmg: 52, rate: 0.48, speed: 380, splash: 45, coal: 0.9, turn: 3,
  },
  {
    id: "tesla", name: "Катушка Тесла", kind: "turret", accent: "#6fd8ff",
    desc: "Цепная молния поражает до пяти целей. Игнорирует половину брони.",
    tips: ["Цепная молния", "Бьёт мгновенно", "Нужен эфир"],
    cost: { gold: 260, aether: 12 }, w: 1, h: 1, zone: "deck", hp: 140, unlock: 6,
    range: 260, dmg: 30, rate: 1.4, coal: 0.35, turn: 99,
  },
  {
    id: "rail", name: "Рельсотрон", kind: "turret", accent: "#7a9bff",
    desc: "Тяжёлое орудие 2×2. Пробивает всё на линии огня и игнорирует броню.",
    tips: ["Пробивает насквозь", "Игнорирует броню", "Огромная дальность"],
    cost: { gold: 520, coal: 40, aether: 40 }, w: 2, h: 2, zone: "deck", hp: 280, unlock: 8,
    range: 900, dmg: 240, rate: 0.27, coal: 2.2, turn: 2.2,
  },
  {
    id: "healer", name: "Ремонтная станция", kind: "support", accent: "#5ee08a",
    desc: "Ремонтные дроны чинят постройки поблизости и понемногу корпус корабля.",
    tips: ["Лечит постройки в радиусе", "Чинит корпус"],
    cost: { gold: 150 }, w: 1, h: 1, zone: "both", hp: 130, unlock: 2,
    val: 14, radius: 200,
  },
  {
    id: "boiler", name: "Паровой усилитель", kind: "support", accent: "#ffb347",
    desc: "Подаёт пар на соседние турели: ускоряет стрельбу. Сжигает уголь.",
    tips: ["+ к скорострельности рядом", "Потребляет уголь"],
    cost: { gold: 160, coal: 30 }, w: 1, h: 1, zone: "both", hp: 150, unlock: 3,
    val: 0.22, radius: 150, coal: 0.35,
  },
  {
    id: "shield", name: "Щитовой генератор", kind: "support", accent: "#59d6ff",
    desc: "Создаёт энергокупол: поглощает урон по постройкам внутри радиуса.",
    tips: ["Поглощает урон", "Регенерирует"],
    cost: { gold: 220, aether: 8 }, w: 1, h: 1, zone: "both", hp: 120, unlock: 5,
    val: 240, radius: 175,
  },
  {
    id: "coal", name: "Угольный сборщик", kind: "econ", accent: "#9aa3b2",
    desc: "Собирает угольную пыль из облаков. Уголь — топливо двигателей и пушек.",
    tips: ["Производит уголь"],
    cost: { gold: 80 }, w: 1, h: 1, zone: "dock", hp: 90, unlock: 1, val: 1.4,
  },
  {
    id: "gold", name: "Золотая турбина", kind: "econ", accent: "#ffd34e",
    desc: "Ловит золотистую эфирную пыль и сплавляет в слитки. Стабильный доход.",
    tips: ["Производит золото"],
    cost: { gold: 100 }, w: 1, h: 1, zone: "dock", hp: 90, unlock: 1, val: 2.7,
  },
  {
    id: "depot", name: "Склад", kind: "econ", accent: "#c9955a",
    desc: "Увеличивает лимиты хранения золота, угля и эфира.",
    tips: ["+ лимит ресурсов"],
    cost: { gold: 110 }, w: 1, h: 1, zone: "dock", hp: 130, unlock: 2, val: 1,
  },
  {
    id: "mint", name: "Монетный двор", kind: "econ", accent: "#ffe08a",
    desc: "Перерабатывает уголь в золото с отличной выгодой. Без угля простаивает.",
    tips: ["Уголь → золото", "Выгоднее прииска"],
    cost: { gold: 220, coal: 20 }, w: 1, h: 1, zone: "dock", hp: 120, unlock: 3, val: 4.6, coal: 1.5,
  },
  {
    id: "aether", name: "Эфирный конденсатор", kind: "econ", accent: "#7fe8ff",
    desc: "Сжигает уголь, чтобы выделять редкий эфир для передовых технологий.",
    tips: ["Уголь → эфир", "Нужен для Теслы, щита, рельсотрона"],
    cost: { gold: 300, coal: 40 }, w: 1, h: 1, zone: "dock", hp: 110, unlock: 5, val: 0.3, coal: 1.2,
  },
];
export const BMAP: Record<string, BDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

export const MAX_LVL = 5;
export const lvlDmg = (l: number) => 1 + 0.5 * (l - 1);
export const lvlRate = (l: number) => 1 + 0.12 * (l - 1);
export const lvlRange = (l: number) => 1 + 0.05 * (l - 1);
export const lvlHp = (l: number) => 1 + 0.35 * (l - 1);
export const lvlEcon = (l: number) => 1 + 0.55 * (l - 1);
export function upgradeCost(def: BDef, lvl: number): Res {
  const k = 0.55 + 0.6 * lvl;
  const r: Res = {};
  for (const key of Object.keys(def.cost) as ResKey[]) r[key] = Math.round((def.cost[key] ?? 0) * k);
  return r;
}
export const ACCENTS: V3[] = ["#d9a441", "#cfd6e0", "#ffd34e", "#ff6a5a", "#59e0ff"].map(hex);

/* ---------------- enemies ---------------- */

export interface EDef {
  id: string;
  name: string;
  hp: number;
  armor: number;
  speed: number;
  turn: number;
  r: number;
  threat: number;
  gold: number;
  coal: number;
  aether: number;
  minWave: number;
  weight: number;
  boss?: boolean;
  desc: string;
}
export const ENEMIES: Record<string, EDef> = {
  fighter: { id: "fighter", name: "Ястреб", hp: 36, armor: 0, speed: 250, turn: 2.6, r: 15, threat: 10, gold: 8, coal: 1, aether: 0, minWave: 1, weight: 10, desc: "Быстрый истребитель. Заходит на штурмовку." },
  drone: { id: "drone", name: "Шмель", hp: 20, armor: 0, speed: 200, turn: 3.5, r: 11, threat: 6, gold: 5, coal: 0, aether: 0, minWave: 2, weight: 7, desc: "Дрон-камикадзе. Взрывается при контакте." },
  heli: { id: "heli", name: "Шершень", hp: 120, armor: 1, speed: 115, turn: 2, r: 22, threat: 24, gold: 20, coal: 4, aether: 0, minWave: 3, weight: 6, desc: "Вертолёт с ракетами. Зависает и бьёт издали." },
  bomber: { id: "bomber", name: "Громила", hp: 240, armor: 2, speed: 150, turn: 0.9, r: 28, threat: 34, gold: 32, coal: 6, aether: 0, minWave: 4, weight: 5, desc: "Бомбардировщик. Бомбит палубу при пролёте." },
  zeppelin: { id: "zeppelin", name: "Цеппелин", hp: 850, armor: 4, speed: 42, turn: 0.8, r: 64, threat: 90, gold: 90, coal: 20, aether: 2, minWave: 7, weight: 3, desc: "Тяжёлый дирижабль с пушками. Очень прочный." },
  barge: { id: "barge", name: "Мортирная баржа", hp: 520, armor: 3, speed: 55, turn: 1, r: 40, threat: 60, gold: 80, coal: 12, aether: 1, minWave: 9, weight: 3, desc: "Артиллерия дальнего боя. Снаряды видны заранее." },
  condor: { id: "condor", name: "Железный Кондор", hp: 2500, armor: 3, speed: 135, turn: 0.8, r: 74, threat: 0, gold: 420, coal: 80, aether: 20, minWave: 5, weight: 0, boss: true, desc: "Босс. Ковровые бомбардировки." },
  leviathan: { id: "leviathan", name: "Левиафан", hp: 8200, armor: 6, speed: 40, turn: 0.5, r: 110, threat: 0, gold: 900, coal: 150, aether: 40, minWave: 10, weight: 0, boss: true, desc: "Босс. Бронированный дирижабль-матка." },
  dreadnought: { id: "dreadnought", name: "Штормовой Дредноут", hp: 14500, armor: 8, speed: 36, turn: 0.45, r: 120, threat: 0, gold: 1600, coal: 250, aether: 70, minWave: 15, weight: 0, boss: true, desc: "Босс. Лазерные лучи и ракетные залпы." },
};

export const hpScale = (wave: number) => 1 + 0.11 * (wave - 1) + 0.0075 * (wave - 1) * (wave - 1);
export const waveBudget = (n: number) => 30 + n * 16 + n * n * 1.7;
export const BOSS_ORDER = ["condor", "leviathan", "dreadnought"];

/* ---------------- ship upgrades ---------------- */

export interface UDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  unlock: number;
  icon: string;
  cost: (lvl: number) => Res;
}
export const UPGRADES: UDef[] = [
  { id: "hull", name: "Усиленный корпус", desc: "+25% прочности корабля за уровень", max: 4, unlock: 1, icon: "◈", cost: (l) => ({ gold: Math.round(260 * Math.pow(1.75, l)), coal: 20 * l }) },
  { id: "plating", name: "Броня палубы", desc: "+15% прочности всех построек", max: 4, unlock: 1, icon: "⚙", cost: (l) => ({ gold: Math.round(220 * Math.pow(1.7, l)), coal: 30 * l }) },
  { id: "docks", name: "Расширение доков", desc: "Открывает новые места для экономики", max: 3, unlock: 1, icon: "⚓", cost: (l) => ({ gold: Math.round(180 * Math.pow(2, l)) }) },
  { id: "engines", name: "Паровые машины", desc: "−12% расхода угля, +8% скорости", max: 3, unlock: 2, icon: "⚙", cost: (l) => ({ gold: Math.round(280 * Math.pow(1.9, l)), coal: 40 }) },
  { id: "repair", name: "Ремонтные бригады", desc: "Постоянная починка построек и корпуса", max: 4, unlock: 2, icon: "✚", cost: (l) => ({ gold: Math.round(240 * Math.pow(1.7, l)) }) },
  { id: "ballistics", name: "Баллистика", desc: "+8% урона всех турелей", max: 5, unlock: 2, icon: "◎", cost: (l) => ({ gold: Math.round(300 * Math.pow(1.6, l)), coal: 25 }) },
  { id: "optics", name: "Дальномеры", desc: "+7% дальности всех турелей", max: 3, unlock: 3, icon: "◎", cost: (l) => ({ gold: Math.round(260 * Math.pow(1.8, l)) }) },
  { id: "commerce", name: "Торговые пути", desc: "+12% золота из всех источников", max: 4, unlock: 3, icon: "★", cost: (l) => ({ gold: Math.round(300 * Math.pow(1.8, l)) }) },
  { id: "aethertech", name: "Эфирные технологии", desc: "+20% к выработке эфира, −10% цены эфирных построек", max: 3, unlock: 6, icon: "✦", cost: (l) => ({ gold: Math.round(400 * Math.pow(1.8, l)), aether: 10 + 10 * l }) },
];
export const UMAP: Record<string, UDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const DOCK_RANGES: [number, number][] = [
  [5, 9],
  [4, 10],
  [3, 10],
  [1, 10],
];

/* ---------------- meta perks ---------------- */
export interface PerkDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  icon: string;
  cost: number[];
}
export const PERKS: PerkDef[] = [
  { id: "startGold", name: "Казна экспедиции", desc: "+120 золота на старте", max: 5, icon: "●", cost: [3, 5, 8, 12, 18] },
  { id: "startCoal", name: "Запас угля", desc: "+50 угля на старте и +100 к лимиту", max: 4, icon: "●", cost: [3, 6, 10, 15] },
  { id: "hullPlus", name: "Броневая сталь", desc: "+8% прочности корпуса", max: 5, icon: "◈", cost: [4, 6, 9, 13, 18] },
  { id: "dmg", name: "Меткие наводчики", desc: "+4% урона турелей", max: 5, icon: "◎", cost: [4, 6, 9, 13, 18] },
  { id: "loot", name: "Мародёры", desc: "+6% наград за врагов", max: 5, icon: "◆", cost: [3, 5, 8, 12, 16] },
  { id: "bp", name: "Чертёжник", desc: "+15% чертежей за полёт", max: 3, icon: "◆", cost: [5, 9, 14] },
];

/* ---------------- zones ---------------- */
export interface Zone {
  name: string;
  top: V3;
  mid: V3;
  bot: V3;
  cloud: V3;
  amb: V3;
  sun: V3;
  rain: number;
  night: number;
  sunPos: number;
}
const H = hex;
export const ZONES: Zone[] = [
  { name: "Лазурное небо", top: H("#2a78d0"), mid: H("#79bdf0"), bot: H("#d9effc"), cloud: H("#ffffff"), amb: [0.6, 0.66, 0.78], sun: [1, 0.94, 0.82], rain: 0, night: 0, sunPos: 0.25 },
  { name: "Грозовой фронт", top: H("#18233a"), mid: H("#374866"), bot: H("#7b88a2"), cloud: H("#8794ad"), amb: [0.46, 0.52, 0.68], sun: [0.78, 0.86, 1], rain: 1, night: 0.15, sunPos: 0.5 },
  { name: "Багровый закат", top: H("#3a2868"), mid: H("#d5625a"), bot: H("#ffc47c"), cloud: H("#ffcfb0"), amb: [0.66, 0.52, 0.62], sun: [1, 0.68, 0.42], rain: 0, night: 0.05, sunPos: 0.8 },
  { name: "Звёздная ночь", top: H("#040818"), mid: H("#12234a"), bot: H("#2c4878"), cloud: H("#5876a8"), amb: [0.36, 0.45, 0.72], sun: [0.6, 0.7, 1], rain: 0, night: 1, sunPos: 0.15 },
  { name: "Эфирная буря", top: H("#2a0f4a"), mid: H("#6a2fa0"), bot: H("#e08af0"), cloud: H("#d0a8ff"), amb: [0.55, 0.45, 0.76], sun: [0.95, 0.72, 1], rain: 0.4, night: 0.5, sunPos: 0.6 },
];
export const zoneOf = (wave: number) => Math.floor(Math.max(0, wave - 1) / 5) % ZONES.length;

export const UNLOCK_TEXT: Record<number, string> = {
  2: "Открыто: Зенитная пушка, Ремонтная станция, Склад",
  3: "Открыто: Паровой усилитель, Монетный двор",
  4: "Открыто: Ракетная установка · Способность «Ремонтный импульс»",
  5: "Открыто: Щитовой генератор, Эфирный конденсатор",
  6: "Открыто: Катушка Тесла",
  8: "Открыто: Рельсотрон · Способность «ЭМИ-импульс»",
};
