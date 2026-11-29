import type { ReactNode } from "react";
import { game as g } from "../game/game";
import { PERKS, UPGRADES } from "../game/data";
import { ResIcon, buildingIcon } from "./icons";
import { fmt } from "../game/util";
import { useTick, type Panel } from "./Hud";
import { audio } from "../game/audio";

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#050a18]/70 backdrop-blur-[2px] pointer-events-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`panel p-4 max-h-[88vh] overflow-auto ${wide ? "w-[860px]" : "w-[460px]"} max-w-[96vw]`}>
        <div className="flex items-center justify-between mb-3">
          <div className="title-font font-black text-[18px] text-[#ffd98a]">{title}</div>
          <button className="btn btn-dark !px-2.5 !py-1" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Pips({ n, max }: { n: number; max: number }) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: max }).map((_, i) => (
        <span key={i} className="w-4 h-1.5 rounded-sm" style={{ background: i < n ? "#ffd34e" : "rgba(255,255,255,0.15)" }} />
      ))}
    </div>
  );
}

function CostRow({ c }: { c: Partial<Record<"gold" | "coal" | "aether", number>> }) {
  return (
    <span className="inline-flex gap-2 text-[12px] font-bold">
      {(["gold", "coal", "aether"] as const)
        .filter((k) => (c[k] ?? 0) > 0)
        .map((k) => (
          <span key={k} className="inline-flex items-center gap-0.5" style={{ color: (c[k] ?? 0) <= g.res[k] ? "#fff" : "#ff8a7a" }}>
            <ResIcon k={k} size={13} />
            {fmt(c[k] ?? 0)}
          </span>
        ))}
    </span>
  );
}

export function TechPanel({ onClose }: { onClose: () => void }) {
  useTick(150);
  return (
    <Modal title="Модернизация корабля" onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-2.5">
        {UPGRADES.map((u) => {
          const l = g.u(u.id);
          const locked = Math.max(1, g.wave) < u.unlock;
          const maxed = l >= u.max;
          const c = u.cost(l);
          const ok = !locked && !maxed && g.canAfford(c);
          return (
            <div key={u.id} className={`panel-soft p-2.5 flex flex-col gap-1 ${locked ? "opacity-50" : ""}`}>
              <div className="flex items-center gap-2">
                <div className="text-[26px] leading-none">{u.icon}</div>
                <div>
                  <div className="font-black text-[13px] leading-tight">{u.name}</div>
                  <Pips n={l} max={u.max} />
                </div>
              </div>
              <div className="text-[11px] text-[#b9c9e8] leading-snug flex-1">{u.desc}</div>
              <button className={`btn ${ok ? "btn-green" : "btn-dark off"} !justify-between`} disabled={!ok} onClick={() => g.buyUpgrade(u.id)}>
                {locked ? <span>✖ Волна {u.unlock}</span> : maxed ? <span>Максимум</span> : <><span>Купить</span><CostRow c={c} /></>}
              </button>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

export function Hangar({ onClose }: { onClose: () => void }) {
  useTick(200);
  return (
    <Modal title="Ангар · постоянные улучшения" onClose={onClose}>
      <div className="flex items-center justify-between mb-2 chip w-full !rounded-lg">
        <span className="text-[12px] text-[#b9c9e8]">Чертежи за полёты открывают бонусы навсегда</span>
        <span className="text-[16px] text-[#8fd8ff] font-black">◆ {g.meta.bp}</span>
      </div>
      <div className="flex flex-col gap-2">
        {PERKS.map((p) => {
          const l = g.perk(p.id);
          const maxed = l >= p.max;
          const cost = p.cost[l];
          const ok = !maxed && g.meta.bp >= cost;
          return (
            <div key={p.id} className="panel-soft p-2 flex items-center gap-3">
              <div className="text-[26px] w-9 text-center">{p.icon}</div>
              <div className="flex-1">
                <div className="font-black text-[13px]">{p.name}</div>
                <div className="text-[11px] text-[#b9c9e8]">{p.desc}</div>
                <Pips n={l} max={p.max} />
              </div>
              <button className={`btn ${ok ? "btn-green" : "btn-dark off"} min-w-[84px]`} disabled={!ok} onClick={() => g.buyPerk(p.id)}>
                {maxed ? "Макс." : `◆ ${cost}`}
              </button>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

function Toggle({ label, v, set }: { label: string; v: boolean; set: (b: boolean) => void }) {
  return (
    <button className="flex items-center justify-between w-full py-1" onClick={() => set(!v)}>
      <span className="text-[13px] font-bold">{label}</span>
      <span className={`w-11 h-6 rounded-full relative border ${v ? "bg-[#4fd982] border-[#0d5a2b]" : "bg-[#0b1426] border-[#d6a24a]/40"}`}>
        <span className="absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white transition-all" style={{ width: 18, height: 18, left: v ? 22 : 2 }} />
      </span>
    </button>
  );
}
function Seg({ label, opts, v, set }: { label: string; opts: string[]; v: number; set: (n: number) => void }) {
  return (
    <div className="py-1">
      <div className="text-[13px] font-bold mb-1">{label}</div>
      <div className="flex gap-1">
        {opts.map((o, i) => (
          <button key={o} onClick={() => set(i)} className={`flex-1 text-[11px] font-black rounded py-1.5 border ${v === i ? "bg-[#e0a73c] text-[#2a1a04] border-[#ffe9a8]" : "bg-[#0b1426]/80 text-[#cfe0ff] border-[#d6a24a]/30"}`}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
function Slider({ label, v, set }: { label: string; v: number; set: (n: number) => void }) {
  return (
    <div className="py-1">
      <div className="flex justify-between text-[13px] font-bold mb-1">
        <span>{label}</span>
        <span className="text-[#ffd98a]">{Math.round(v * 100)}%</span>
      </div>
      <input type="range" min={0} max={1} step={0.01} value={v} onChange={(e) => set(parseFloat(e.target.value))} />
    </div>
  );
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  useTick(150);
  const s = g.settings;
  const upd = (patch: Partial<typeof s>) => {
    Object.assign(g.settings, patch);
    g.saveSettings();
  };
  return (
    <Modal title="Настройки" onClose={onClose}>
      <Slider label="Общая громкость" v={s.master} set={(n) => upd({ master: n })} />
      <Slider label="Музыка" v={s.music} set={(n) => upd({ music: n })} />
      <Slider label="Звуковые эффекты" v={s.sfx} set={(n) => upd({ sfx: n })} />
      <div className="h-px bg-white/10 my-2" />
      <Seg label="Качество эффектов" opts={["Низкое", "Среднее", "Высокое"]} v={s.quality} set={(n) => upd({ quality: n as 0 | 1 | 2 })} />
      <Seg label="Сложность (для новых волн)" opts={["Лёгкая", "Обычная", "Сложная"]} v={s.difficulty} set={(n) => upd({ difficulty: n as 0 | 1 | 2 })} />
      <div className="h-px bg-white/10 my-2" />
      <Toggle label="Тряска камеры" v={s.shake} set={(b) => upd({ shake: b })} />
      <Toggle label="Числа урона и наград" v={s.numbers} set={(b) => upd({ numbers: b })} />
      <Toggle label="Подсказки" v={s.hints} set={(b) => upd({ hints: b })} />
      <div className="mt-3 flex gap-2 justify-end">
        <button
          className="btn btn-dark"
          onClick={() => {
            audio.init();
            audio.play("explode");
          }}
        >
          Проверить звук
        </button>
        <button className="btn" onClick={onClose}>
          Готово
        </button>
      </div>
    </Modal>
  );
}

export function HelpPanel({ onClose }: { onClose: () => void }) {
  const Row = ({ k, t }: { k: string; t: string }) => (
    <div className="flex gap-2 text-[12px] leading-snug py-0.5">
      <span className="font-black text-[#ffd98a] min-w-[92px]">{k}</span>
      <span className="text-[#cfe0ff]">{t}</span>
    </div>
  );
  return (
    <Modal title="Как играть" onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-5">
        <div>
          <div className="title-font font-black text-[12px] text-[#8fd8ff] mb-1">Цель</div>
          <p className="text-[12px] text-[#cfe0ff] leading-snug mb-2">
            Ваш воздушный корабль летит вперёд без остановки. Пока он в пути, налётчики атакуют его самолётами, вертолётами, дирижаблями и артиллерией. Защищайте корпус, развивайте экономику и дойдите как можно дальше. Каждые 5 волн — босс.
          </p>
          <div className="title-font font-black text-[12px] text-[#8fd8ff] mb-1">Строительство</div>
          <Row k="Палуба" t="турели и поддержка: пулемёт, зенитка, ракеты, Тесла, рельсотрон, ремонт, щит, паровой усилитель." />
          <Row k="Доки" t="по бортам: угольные сборщики, золотые турбины, монетный двор, эфирный конденсатор, склады. Расширяются в «Корабль»." />
          <Row k="Улучшение" t="кликните постройку — улучшайте до 5 уровня, чините, продавайте, выбирайте приоритет цели." />
          <div className="title-font font-black text-[12px] text-[#8fd8ff] mt-2 mb-1">Ресурсы</div>
          <Row k="Золото" t="строительство и улучшения." />
          <Row k="Уголь" t="топливо машин и боеприпасы. Без угля корабль замедляется, а огонь слабеет!" />
          <Row k="Эфир" t="редкий ресурс для передовых технологий." />
        </div>
        <div>
          <div className="title-font font-black text-[12px] text-[#8fd8ff] mb-1">Управление</div>
          <Row k="ЛКМ" t="построить / выбрать постройку" />
          <Row k="ПКМ / Esc" t="отмена" />
          <Row k="1–8" t="выбор постройки на текущей вкладке" />
          <Row k="Tab" t="сменить вкладку" />
          <Row k="U / X" t="улучшить / продать выбранное" />
          <Row k="R" t="починить всё за золото" />
          <Row k="Q / E" t="ремонтный импульс / ЭМИ" />
          <Row k="Пробел" t="пауза" />
          <Row k="F" t="ускорение ×2" />
          <Row k="T" t="улучшения корабля" />
          <div className="title-font font-black text-[12px] text-[#8fd8ff] mt-2 mb-1">Советы</div>
          <ul className="text-[12px] text-[#cfe0ff] leading-snug list-disc pl-4 space-y-0.5">
            <li>Гатлинг слаб против брони — берите зенитки, ракеты и рельсотрон.</li>
            <li>Красные круги на палубе — место падения снарядов артиллерии.</li>
            <li>Паровые усилители рядом с турелями ускоряют стрельбу.</li>
            <li>Щиты поглощают урон по всем постройкам в куполе.</li>
            <li>Полный ход приближает волны и повышает награды — но жжёт уголь.</li>
            <li>После поражения чертежи открывают постоянные бонусы в Ангаре.</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}

export function MainMenu({ open }: { open: (p: Panel) => void }) {
  useTick(200);
  const has = g.hasRun();
  return (
    <div className="absolute inset-0 z-30 pointer-events-auto">
      <div className="absolute inset-0 bg-gradient-to-r from-[#050a18]/85 via-[#050a18]/40 to-transparent" />
      <div className="absolute left-[7%] top-1/2 -translate-y-1/2 w-[420px]">
        <div className="title-font text-[13px] font-black text-[#ffd98a] tracking-[0.5em] mb-1">Воздушный бастион</div>
        <h1 className="m-0 font-black leading-[0.88] text-[92px] title-font" style={{ background: "linear-gradient(180deg,#fff7d6 0%,#ffd04a 45%,#c9791a 100%)", WebkitBackgroundClip: "text", color: "transparent", filter: "drop-shadow(0 4px 0 #4a2a06) drop-shadow(0 8px 18px rgba(0,0,0,0.6))" }}>
          Sky
          <br />
          Ark
        </h1>
        <div className="mt-3 text-[13px] text-[#cfe0ff] max-w-[360px] leading-snug">Стройте оборону на палубе летящего корабля, развивайте экономику и отбивайте атаки налётчиков. Как далеко вы долетите?</div>
        <div className="mt-5 flex flex-col gap-2 w-[260px]">
          <button className="btn !py-3 !text-[15px]" onClick={() => g.start()}>
            ▶ Новый полёт
          </button>
          {has && (
            <button className="btn btn-green !py-2.5 !text-[13px]" onClick={() => g.continueRun()}>
              ↻ Продолжить
            </button>
          )}
          <button className="btn btn-dark !py-2.5" onClick={() => open("hangar")}>
            ◆ Ангар <span className="ml-1 text-[#8fd8ff]">{g.meta.bp}</span>
          </button>
          <div className="flex gap-2">
            <button className="btn btn-dark flex-1" onClick={() => open("help")}>
              ? Как играть
            </button>
            <button className="btn btn-dark flex-1" onClick={() => open("settings")}>
              ⚙ Настройки
            </button>
          </div>
        </div>
        <div className="mt-5 flex gap-2 text-[11px] font-bold text-[#b9c9e8]">
          <span className="chip">≋ Рекорд: волна {g.meta.bestWave}</span>
          <span className="chip">➤ {(g.meta.bestDist / 1000).toFixed(1)} км</span>
          <span className="chip">☠ {g.meta.kills}</span>
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({ open }: { open: (p: Panel) => void }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050a18]/55 pointer-events-auto">
      <div className="panel p-4 w-[280px] flex flex-col gap-2">
        <div className="title-font font-black text-center text-[20px] text-[#ffd98a] mb-1">Пауза</div>
        <button className="btn !py-2.5" onClick={() => (g.paused = false)}>
          ▶ Продолжить
        </button>
        <button className="btn btn-dark" onClick={() => open("tech")}>
          ⚒ Корабль
        </button>
        <button className="btn btn-dark" onClick={() => open("settings")}>
          ⚙ Настройки
        </button>
        <button className="btn btn-dark" onClick={() => open("help")}>
          ? Как играть
        </button>
        <button className="btn btn-red" onClick={() => g.abandon()}>
          ⌂ Сохранить и выйти
        </button>
      </div>
    </div>
  );
}

export function GameOver({ open }: { open: (p: Panel) => void }) {
  const s = g.summary;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#1a0508]/70 pointer-events-auto">
      <div className="panel p-5 w-[400px]" style={{ borderColor: "#ff6a5a" }}>
        <div className="title-font font-black text-center text-[26px] text-[#ff8a7a]">Корабль потерян</div>
        <div className="text-center text-[12px] text-[#cfe0ff] mb-3">Налётчики одолели оборону...</div>
        <div className="grid grid-cols-2 gap-2 text-center">
          {[
            ["≋ Волна", s.wave],
            ["➤ Дистанция", (s.dist / 1000).toFixed(2) + " км"],
            ["☠ Побеждено", s.kills],
            ["♛ Боссов", s.bosses],
          ].map(([a, b]) => (
            <div key={String(a)} className="panel-soft p-2">
              <div className="text-[11px] text-[#9fb4d8] font-bold">{a}</div>
              <div className="text-[20px] font-black">{b}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 chip w-full justify-center !rounded-lg !py-2 text-[16px] text-[#8fd8ff]">◆ +{s.bp} чертежей</div>
        <div className="mt-1 text-center text-[11px] text-[#9fb4d8]">Потратьте их в Ангаре на постоянные улучшения</div>
        <div className="flex flex-col gap-2 mt-4">
          <button className="btn !py-2.5" onClick={() => g.start()}>
            ↻ Новый полёт
          </button>
          <div className="flex gap-2">
            <button className="btn btn-dark flex-1" onClick={() => open("hangar")}>
              ◆ Ангар
            </button>
            <button className="btn btn-dark flex-1" onClick={() => g.toMenu()}>
              ⌂ Меню
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
export const _m = { buildingIcon };
