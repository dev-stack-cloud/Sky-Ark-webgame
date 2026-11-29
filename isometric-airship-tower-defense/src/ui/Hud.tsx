import { useEffect, useState } from "react";
import { game as g } from "../game/game";
import { BMAP, BUILDINGS, MAX_LVL, ZONES, lvlDmg, lvlEcon, lvlHp, lvlRange, lvlRate, zoneOf, type BDef, type Res } from "../game/data";
import { buildingIcon, ResIcon } from "./icons";
import { fmt, fmtTime } from "../game/util";
import type { Building } from "../game/types";

export function useTick(ms = 100) {
  const [, s] = useState(0);
  useEffect(() => {
    const id = setInterval(() => s((v) => v + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export type Panel = null | "tech" | "settings" | "help" | "hangar";

function Cost({ c, small }: { c: Res; small?: boolean }) {
  const items = (["gold", "coal", "aether"] as const).filter((k) => (c[k] ?? 0) > 0);
  return (
    <span className={`inline-flex gap-1.5 ${small ? "text-[10px]" : "text-[11px]"} font-bold`}>
      {items.map((k) => {
        const ok = (c[k] ?? 0) <= g.res[k];
        return (
          <span key={k} className="inline-flex items-center gap-0.5" style={{ color: ok ? "#fff" : "#ff8a7a" }}>
            <ResIcon k={k} size={small ? 10 : 12} />
            {fmt(c[k] ?? 0)}
          </span>
        );
      })}
    </span>
  );
}

function ResChip({ k, label }: { k: "gold" | "coal" | "aether"; label: string }) {
  const cap = g.caps()[k];
  const v = g.res[k];
  const rate = k === "coal" ? g.coalNet : g.income[k];
  const low = k === "coal" && g.lowCoal;
  return (
    <div className={`chip ${low ? "pulse-red" : ""}`} title={`${label}: ${Math.floor(v)} / ${Math.floor(cap)}`}>
      <ResIcon k={k} size={20} />
      <div className="leading-none">
        <div className="text-[15px]" style={{ color: v >= cap - 1 ? "#ffd98a" : "#fff" }}>
          {fmt(v)}
        </div>
        <div className="text-[9px] font-bold" style={{ color: rate < -0.05 ? "#ff8a7a" : "#8fe6a8" }}>
          {rate >= 0 ? "+" : ""}
          {rate.toFixed(1)}/с
        </div>
      </div>
    </div>
  );
}

function TopBar({ open }: { open: (p: Panel) => void }) {
  const hf = g.hull / g.hullMax;
  const zone = ZONES[zoneOf(Math.max(1, g.wave))];
  const boss = g.enemies.find((e) => e.boss && !e.dying);
  const interval = g.interval;
  const prog = g.wave === 0 ? 1 - g.waveTimer / 40 : 1 - g.waveTimer / interval;
  const bossIn = (g.wave + 1) % 5 === 0;
  return (
    <>
      <div className="absolute top-2 left-2 panel p-2 w-[260px] pointer-events-auto">
        <div className="flex items-center justify-between text-[10px] title-font font-bold text-[#ffd98a]">
          <span>⚓ Корпус</span>
          <span className="text-white text-[12px] tracking-normal">
            {Math.max(0, Math.ceil(g.hull))} / {g.hullMax}
          </span>
        </div>
        <div className="bar mt-1" style={{ height: 11 }}>
          <i style={{ width: `${Math.max(0, hf) * 100}%`, background: hf > 0.5 ? "linear-gradient(#8dfcae,#2fbf62)" : hf > 0.25 ? "linear-gradient(#ffe38a,#e0a020)" : "linear-gradient(#ff9a8a,#d0301f)" }} />
        </div>
        <div className="flex justify-between mt-1.5 text-[11px] text-[#b9c9e8] font-semibold">
          <span>➤ {(g.distance / 1000).toFixed(2)} км</span>
          <span style={{ color: "#ffd98a" }}>{zone.name}</span>
        </div>
      </div>

      <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none">
        <div className="panel px-3 py-1.5 w-[300px] pointer-events-auto">
          <div className="flex items-center justify-between">
            <div className="title-font font-black text-[15px] text-white">
              Волна <span className="text-[#ffd98a]">{Math.max(1, g.wave)}</span>
            </div>
            <div className="text-[11px] text-[#b9c9e8] font-semibold">
              {boss ? <span className="text-[#ff7ad8]">⚔ БОСС</span> : g.enemies.length > 0 ? <span className="text-[#ff9a8a]">Врагов: {g.enemies.length}</span> : <span>Небо чисто</span>}
            </div>
            <button className="btn btn-dark !py-0.5 !px-2 !text-[10px]" onClick={() => g.callWave()} disabled={!!boss} title="Вызвать следующую волну досрочно (бонус золота)">
              Вызвать ▶
            </button>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <div className="bar flex-1">
              <i style={{ width: `${(boss ? 1 : Math.min(1, prog)) * 100}%`, background: boss ? "linear-gradient(#ff8ae6,#c02ab0)" : bossIn ? "linear-gradient(#ffb0a0,#e0483a)" : "linear-gradient(#9fd4ff,#3d8ee8)" }} />
            </div>
            <div className="text-[11px] font-bold tabular-nums w-9 text-right">{boss ? "—" : fmtTime(g.waveTimer)}</div>
          </div>
          {bossIn && !boss && <div className="text-[10px] text-center text-[#ff9a8a] font-bold mt-0.5">⚠ Следующая волна — БОСС</div>}
        </div>
        {boss && (
          <div className="panel px-3 py-1.5 w-[420px]" style={{ borderColor: "#ff6ad8" }}>
            <div className="flex justify-between text-[11px] title-font font-black text-[#ffb0f0]">
              <span>{boss.def.name}</span>
              <span className="text-white tracking-normal">{Math.ceil(boss.hp)}</span>
            </div>
            <div className="bar mt-1" style={{ height: 12 }}>
              <i style={{ width: `${(boss.hp / boss.maxHp) * 100}%`, background: "linear-gradient(#ff9af0,#b0209e)" }} />
            </div>
          </div>
        )}
      </div>

      <div className="absolute top-2 right-2 flex items-start gap-2 pointer-events-auto">
        <ResChip k="gold" label="Золото" />
        <ResChip k="coal" label="Уголь" />
        <ResChip k="aether" label="Эфир" />
        <div className="flex gap-1.5 ml-1">
          <button className="btn btn-dark !px-2.5 !py-2" onClick={() => (g.paused = !g.paused)} title="Пауза (Пробел)">
            {g.paused ? "▶" : "ǀǀ"}
          </button>
          <button className={`btn !px-2.5 !py-2 ${g.fast === 2 ? "" : "btn-dark"}`} onClick={() => (g.fast = g.fast === 1 ? 2 : 1)} title="Ускорение ×2 (F)">
            ▶▶
          </button>
          <button className="btn btn-dark !px-2.5 !py-2" onClick={() => open("settings")} title="Настройки">
            ⚙
          </button>
        </div>
      </div>
    </>
  );
}

function LeftColumn({ open }: { open: (p: Panel) => void }) {
  const thr = [
    { n: 2, name: "Полный ход", sub: "x1.5 · 1.0 угля/с" },
    { n: 1, name: "Средний ход", sub: "x1.0 · 0.5 угля/с" },
    { n: 0, name: "Малый ход", sub: "x0.6 · 0.25 угля/с" },
  ];
  const eng = 1 - 0.12 * g.u("engines");
  const rc = g.repairAllCost();
  return (
    <div className="absolute left-2 top-[112px] flex flex-col gap-2 pointer-events-auto w-[150px]">
      <div className="panel p-1.5">
        <div className="title-font text-[9px] font-black text-[#ffd98a] text-center mb-1">Машинный телеграф</div>
        <div className="flex flex-col gap-1">
          {thr.map((t) => (
            <button key={t.n} onClick={() => g.setThrottle(t.n)} className={`text-left rounded-md px-2 py-1 border transition ${g.throttle === t.n ? "bg-[#e0a73c]/90 border-[#ffe9a8] text-[#2a1a04]" : "bg-[#0b1426]/70 border-[#d6a24a]/30 text-[#cfe0ff] hover:border-[#ffd98a]"}`}>
              <div className="text-[11px] font-black leading-tight">{t.name}</div>
              <div className="text-[9px] font-semibold opacity-80 leading-tight">{t.sub.replace(/([\d.]+) угля/, (_, a) => `${(parseFloat(a) * eng).toFixed(2)} угля`)}</div>
            </button>
          ))}
        </div>
        <div className="text-[9px] text-[#9fb4d8] mt-1 leading-tight px-0.5">Быстрее — волны чаще и награды выше</div>
      </div>
      <button className="btn btn-dark w-full" onClick={() => open("tech")}>
        ⚒ Корабль <span className="opacity-60">[T]</span>
      </button>
      <button className={`btn w-full ${rc > 0 ? "btn-green" : "btn-dark off"}`} onClick={() => g.repairAll()} disabled={rc <= 0} title="Починить всё (R)">
        ⚙ Ремонт <span className="inline-flex items-center gap-0.5 ml-0.5"><ResIcon k="gold" size={11} />{rc}</span>
      </button>
      <div className="flex gap-1.5">
        <Ability id="pulse" icon="✚" name="Ремонтный импульс" keyc="Q" need={4} max={60} />
        <Ability id="emp" icon="⚡" name="ЭМИ-импульс" keyc="E" need={8} max={90} />
      </div>
    </div>
  );
}

function Ability({ id, icon, name, keyc, need, max }: { id: "pulse" | "emp"; icon: string; name: string; keyc: string; need: number; max: number }) {
  const locked = g.wave < need;
  const cd = g.cd[id];
  const ready = !locked && cd <= 0;
  return (
    <button onClick={() => g.useAbility(id)} title={locked ? `Откроется на волне ${need}` : name} className={`relative flex-1 h-[52px] rounded-lg border overflow-hidden ${ready ? "border-[#ffe9a8] bg-gradient-to-b from-[#3d6aa8] to-[#1d3560] shadow-[0_0_14px_rgba(120,200,255,0.5)]" : "border-[#d6a24a]/30 bg-[#0b1426]/80"}`}>
      <div className="text-[20px] leading-none">{locked ? "✖" : icon}</div>
      <div className="text-[9px] font-black opacity-90 mt-0.5">[{keyc}]</div>
      {!locked && cd > 0 && (
        <>
          <div className="absolute inset-x-0 bottom-0 bg-black/60" style={{ height: `${(cd / max) * 100}%` }} />
          <div className="absolute inset-0 flex items-center justify-center text-[13px] font-black">{Math.ceil(cd)}</div>
        </>
      )}
      {locked && <div className="absolute bottom-0.5 inset-x-0 text-[8px] font-bold text-[#9fb4d8]">волна {need}</div>}
    </button>
  );
}

function statLines(def: BDef, lvl: number): [string, string][] {
  const fake = { kind: def.id, lvl, buff: 0 } as Building;
  const out: [string, string][] = [];
  if (def.kind === "turret") {
    const d = g.tDmg(fake);
    const rate = g.tRate(fake);
    const per = def.id === "missile" ? 2 : 1;
    out.push(["Урон", `${Math.round(d)}${def.splash ? ` (⌀${def.splash})` : ""}${def.id === "missile" ? " ×2" : ""}`]);
    out.push(["В секунду", `${(d * rate * per).toFixed(0)} DPS`]);
    out.push(["Дальность", `${Math.round(g.tRange(fake))}`]);
  } else if (def.id === "healer") {
    out.push(["Ремонт", `${(def.val! * (1 + 0.5 * (lvl - 1))).toFixed(0)} HP/с`]);
    out.push(["Радиус", `${def.radius}`]);
  } else if (def.id === "boiler") {
    out.push(["Скорострельность", `+${Math.round(def.val! * (1 + 0.25 * (lvl - 1)) * 100)}%`]);
    out.push(["Радиус", `${def.radius}`]);
    out.push(["Уголь", `${def.coal}/с`]);
  } else if (def.id === "shield") {
    out.push(["Щит", `${Math.round(def.val! * (1 + 0.5 * (lvl - 1)))}`]);
    out.push(["Радиус", `${def.radius}`]);
  } else if (def.kind === "econ") {
    const m = lvlEcon(lvl);
    if (def.id === "coal") out.push(["Уголь", `+${(def.val! * m).toFixed(1)}/с`]);
    if (def.id === "gold") out.push(["Золото", `+${(def.val! * m * g.goldMul()).toFixed(1)}/с`]);
    if (def.id === "mint") {
      out.push(["Золото", `+${(def.val! * m * g.goldMul()).toFixed(1)}/с`]);
      out.push(["Уголь", `−${(def.coal! * m).toFixed(1)}/с`]);
    }
    if (def.id === "aether") {
      out.push(["Эфир", `+${(def.val! * m * (1 + 0.2 * g.u("aethertech"))).toFixed(2)}/с`]);
      out.push(["Уголь", `−${(def.coal! * m).toFixed(1)}/с`]);
    }
    if (def.id === "depot") out.push(["Склад", `+${Math.round(700 * m)} ● +${Math.round(250 * m)} ●`]);
  }
  out.push(["Прочность", `${Math.round(def.hp * lvlHp(lvl) * (1 + 0.15 * g.u("plating")))}`]);
  return out;
}

const TABS: { id: BDef["kind"]; name: string; icon: string }[] = [
  { id: "turret", name: "Оборона", icon: "◎" },
  { id: "support", name: "Поддержка", icon: "✚" },
  { id: "econ", name: "Экономика", icon: "★" },
];

export function tabItems(tab: BDef["kind"]) {
  return BUILDINGS.filter((b) => b.kind === tab);
}

function BuildBar({ tab, setTab }: { tab: BDef["kind"]; setTab: (t: BDef["kind"]) => void }) {
  const [tip, setTip] = useState<BDef | null>(null);
  const items = tabItems(tab);
  const w = Math.max(1, g.wave);
  return (
    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center">
      {tip && (
        <div className="panel absolute bottom-full mb-2 w-[290px] p-2.5 z-10" style={{ pointerEvents: "none" }}>
          <div className="flex items-center gap-2">
            <img src={buildingIcon(tip.id)} className="w-12 h-11 object-contain" />
            <div>
              <div className="font-black text-[14px] text-[#ffd98a] leading-tight">{tip.name}</div>
              <Cost c={g.costOf(tip)} />
            </div>
          </div>
          <div className="text-[11px] text-[#cfe0ff] mt-1.5 leading-snug">{tip.desc}</div>
          <div className="grid grid-cols-2 gap-x-3 mt-1.5 text-[11px]">
            {statLines(tip, 1).map(([a, b]) => (
              <div key={a} className="flex justify-between border-b border-white/10">
                <span className="text-[#9fb4d8]">{a}</span>
                <span className="font-bold">{b}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 mt-1.5">
            {tip.tips.map((t) => (
              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-[#d6a24a]/20 text-[#ffd98a] font-semibold">
                {t}
              </span>
            ))}
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#cfe0ff] font-semibold">{tip.zone === "deck" ? "Палуба" : tip.zone === "dock" ? "Доки" : "Палуба / доки"}</span>
            {tip.w > 1 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#cfe0ff] font-semibold">{tip.w}×{tip.h}</span>}
          </div>
        </div>
      )}
      <div className="flex gap-1 mb-1">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`px-3 py-1 rounded-t-lg text-[11px] font-black title-font border border-b-0 ${tab === t.id ? "bg-[#e0a73c] text-[#2a1a04] border-[#ffe9a8]" : "bg-[#0b1426]/85 text-[#cfe0ff] border-[#d6a24a]/40 hover:text-white"}`}>
            {t.icon} {t.name}
          </button>
        ))}
      </div>
      <div className="panel p-1.5 flex gap-1.5">
        {items.map((d, idx) => {
          const locked = d.unlock > w;
          const cost = g.costOf(d);
          const afford = g.canAfford(cost);
          return (
            <div
              key={d.id}
              className={`card ${g.buildKind === d.id ? "sel" : ""} ${locked ? "locked" : !afford ? "dim" : ""}`}
              onMouseEnter={() => setTip(d)}
              onMouseLeave={() => setTip(null)}
              onClick={() => {
                if (locked) return;
                g.buildKind = g.buildKind === d.id ? null : d.id;
                g.selected = null;
              }}
            >
              <div className="absolute top-0.5 left-1 text-[9px] font-black text-[#ffd98a]/80">{idx + 1}</div>
              <img src={buildingIcon(d.id)} className="w-full h-[52px] object-contain" draggable={false} />
              <div className="text-[9.5px] font-extrabold leading-tight text-center h-[24px] flex items-center justify-center px-0.5">{locked ? `Волна ${d.unlock}` : d.name}</div>
              <div className="flex justify-center">{locked ? <span className="text-[14px]">✖</span> : <Cost c={cost} small />}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SelPanel() {
  const b = g.selected;
  if (!b) return null;
  const def = BMAP[b.kind];
  const up = g.upCostOf(b);
  const maxed = b.lvl >= MAX_LVL;
  const rc = g.repairCost(b);
  const cur = statLines(def, b.lvl);
  const next = maxed ? null : statLines(def, b.lvl + 1);
  return (
    <div className="absolute right-2 bottom-2 panel p-2.5 w-[250px] pointer-events-auto" style={{ marginBottom: 2 }}>
      <div className="flex items-center gap-2">
        <img src={buildingIcon(b.kind, b.lvl)} className="w-14 h-12 object-contain" />
        <div className="flex-1 min-w-0">
          <div className="font-black text-[14px] text-[#ffd98a] leading-tight">{def.name}</div>
          <div className="flex gap-0.5 mt-0.5">
            {Array.from({ length: MAX_LVL }).map((_, i) => (
              <span key={i} className="w-3.5 h-1.5 rounded-sm" style={{ background: i < b.lvl ? "#ffd34e" : "rgba(255,255,255,0.15)" }} />
            ))}
            <span className="text-[10px] ml-1 font-bold text-[#cfe0ff]">Ур. {b.lvl}</span>
          </div>
        </div>
        <button className="text-[#9fb4d8] hover:text-white text-lg leading-none px-1" onClick={() => (g.selected = null)}>
          ✕
        </button>
      </div>
      <div className="mt-1.5">
        <div className="flex justify-between text-[10px] font-bold">
          <span className="text-[#9fb4d8]">Прочность</span>
          <span>{Math.ceil(b.hp)} / {b.maxHp}</span>
        </div>
        <div className="bar">
          <i style={{ width: `${(b.hp / b.maxHp) * 100}%`, background: b.hp / b.maxHp > 0.5 ? "linear-gradient(#8dfcae,#2fbf62)" : "linear-gradient(#ff9a8a,#d0301f)" }} />
        </div>
      </div>
      <div className="mt-1.5 text-[11px]">
        {cur.map(([a, v], i) => (
          <div key={a} className="flex justify-between border-b border-white/10 py-0.5">
            <span className="text-[#9fb4d8]">{a}</span>
            <span className="font-bold">
              {v}
              {next && next[i][1] !== v && <span className="text-[#8fe6a8]"> → {next[i][1]}</span>}
            </span>
          </div>
        ))}
      </div>
      {def.kind === "turret" && (
        <div className="mt-1.5">
          <div className="text-[9px] title-font font-black text-[#9fb4d8] mb-0.5">Приоритет цели</div>
          <div className="flex gap-1">
            {(["near", "strong", "weak"] as const).map((p) => (
              <button key={p} onClick={() => (b.prio = p)} className={`flex-1 text-[10px] font-black rounded py-1 border ${b.prio === p ? "bg-[#e0a73c] text-[#2a1a04] border-[#ffe9a8]" : "bg-[#0b1426]/80 text-[#cfe0ff] border-[#d6a24a]/30"}`}>
                {p === "near" ? "Ближний" : p === "strong" ? "Сильный" : "Слабый"}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5 mt-2">
        <button className={`btn ${maxed ? "off" : "btn-green"} col-span-2 !py-2`} disabled={maxed} onClick={() => g.upgradeBuilding(b)}>
          {maxed ? "Максимум" : (<>⬆ Улучшить <Cost c={up} small /></>)}
        </button>
        <button className={`btn btn-dark ${rc <= 0 ? "off" : ""}`} disabled={rc <= 0} onClick={() => g.repairBuilding(b)}>
          ⚙ <span className="inline-flex items-center gap-0.5"><ResIcon k="gold" size={10} />{rc}</span>
        </button>
        <button className="btn btn-red" onClick={() => g.sellBuilding(b)}>
          Продать +{Math.floor(b.invested * 0.6)}
        </button>
      </div>
    </div>
  );
}

function Toasts() {
  return (
    <div className="absolute top-[128px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none">
      {g.toasts.map((t) => {
        const col = t.kind === "bad" ? "border-[#ff6a5a] text-[#ffb0a4]" : t.kind === "good" ? "border-[#5fe38c] text-[#b6ffd0]" : t.kind === "boss" ? "border-[#ff6ad8] text-[#ffc0f2] text-[18px]" : t.kind === "unlock" ? "border-[#59e0ff] text-[#bff4ff]" : "border-[#d6a24a]/70 text-[#ffe9b8]";
        return (
          <div key={t.id} className={`toast panel-soft px-4 py-1.5 font-extrabold text-[13px] border ${col}`} style={{ opacity: Math.min(1, t.t * 2) }}>
            {t.text}
          </div>
        );
      })}
    </div>
  );
}

export function Hud({ open, tab, setTab }: { open: (p: Panel) => void; tab: BDef["kind"]; setTab: (t: BDef["kind"]) => void }) {
  useTick(100);
  return (
    <div className="absolute inset-0 pointer-events-none">
      <TopBar open={open} />
      <LeftColumn open={open} />
      <Toasts />
      <SelPanel />
      <BuildBar tab={tab} setTab={setTab} />
      {g.buildKind && (
        <div className="absolute bottom-[168px] left-1/2 -translate-x-1/2 panel-soft px-3 py-1 text-[11px] font-bold text-[#ffe9b8] pointer-events-none">
          ЛКМ — построить · ПКМ / Esc — отмена
        </div>
      )}
      {g.paused && <div className="absolute top-[100px] left-1/2 -translate-x-1/2 text-[#ffd98a] font-black title-font text-2xl drop-shadow">Пауза</div>}
    </div>
  );
}
export const _h = { lvlDmg, lvlRange, lvlRate };
