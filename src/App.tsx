import { useCallback, useEffect, useRef, useState } from "react";
import { game as g } from "./game/game";
import { Renderer } from "./game/render";
import { BMAP, type BDef } from "./game/data";
import { CELL } from "./game/util";
import { GH, GW } from "./game/ship";
import { audio } from "./game/audio";
import { spawnEnemy } from "./game/combat";
import { GameOver, Hangar, HelpPanel, MainMenu, PauseMenu, SettingsPanel, TechPanel } from "./ui/Menus";
import { Hud, tabItems, useTick, type Panel } from "./ui/Hud";

const TAB_ORDER: BDef["kind"][] = ["turret", "support", "econ"];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [tab, setTab] = useState<BDef["kind"]>("turret");
  const panelRef = useRef<Panel>(null);
  const tabRef = useRef(tab);
  panelRef.current = panel;
  tabRef.current = tab;
  useTick(100);

  const open = useCallback((p: Panel) => setPanel(p), []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const r = new Renderer(canvas);
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (!document.hidden) {
        g.update(dt);
        r.draw(g, now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const toWorld = (cx: number, cy: number) => {
      const rect = canvas.getBoundingClientRect();
      const v = g.view;
      const isoX = (cx - rect.left - v.cx) / v.zoom;
      const isoY = (cy - rect.top - v.cy) / v.zoom - v.bob;
      return { isoX, isoY, x: isoY + isoX / 2, y: isoY - isoX / 2 };
    };
    const updateHover = (cx: number, cy: number) => {
      if (!g.buildKind) {
        g.hover = null;
        return;
      }
      const def = BMAP[g.buildKind];
      const w = toWorld(cx, cy);
      const i = Math.round(w.x / CELL + GW / 2 - def.w / 2);
      const j = Math.round(w.y / CELL + GH / 2 - def.h / 2);
      g.hover = { i, j };
    };
    const onMove = (e: PointerEvent) => updateHover(e.clientX, e.clientY);
    const onDown = (e: PointerEvent) => {
      audio.init();
      if (g.phase !== "play" || g.paused || panelRef.current) return;
      if (e.button === 2) {
        g.buildKind = null;
        g.selected = null;
        return;
      }
      if (e.button !== 0) return;
      updateHover(e.clientX, e.clientY);
      if (g.buildKind) {
        if (g.hover) g.place(g.buildKind, g.hover.i, g.hover.j);
        return;
      }
      const w = toWorld(e.clientX, e.clientY);
      const b = g.pickBuilding(w.isoX, w.isoY);
      g.selected = b;
      if (b) audio.play("click");
    };
    const onCtx = (e: Event) => e.preventDefault();
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("contextmenu", onCtx);

    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (panelRef.current) setPanel(null);
        else if (g.buildKind) g.buildKind = null;
        else if (g.selected) g.selected = null;
        else if (g.phase === "play") g.paused = !g.paused;
        return;
      }
      if (g.phase !== "play") return;
      if (k === " ") {
        e.preventDefault();
        g.paused = !g.paused;
      } else if (k === "f") g.fast = g.fast === 1 ? 2 : 1;
      else if (k === "t") setPanel(panelRef.current === "tech" ? null : "tech");
      else if (g.paused) return;
      else if (k === "q") g.useAbility("pulse");
      else if (k === "e") g.useAbility("emp");
      else if (k === "r") g.repairAll();
      else if (k === "u" && g.selected) g.upgradeBuilding(g.selected);
      else if ((k === "x" || k === "delete") && g.selected) g.sellBuilding(g.selected);
      else if (k === "tab") {
        e.preventDefault();
        const idx = TAB_ORDER.indexOf(tabRef.current);
        setTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
      } else if (/^[1-9]$/.test(k)) {
        const it = tabItems(tabRef.current)[parseInt(k) - 1];
        if (it && it.unlock <= Math.max(1, g.wave)) {
          g.buildKind = g.buildKind === it.id ? null : it.id;
          g.selected = null;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const onBlur = () => {
      if (g.phase === "play") g.paused = true;
      g.saveRun();
    };
    window.addEventListener("blur", onBlur);
    const onHide = () => {
      if (document.hidden) g.saveRun();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", () => g.saveRun());
    // expose for debugging / automated testing
    (window as unknown as { __game: typeof g; __spawn: typeof spawnEnemy }).__game = g;
    (window as unknown as { __spawn: typeof spawnEnemy }).__spawn = spawnEnemy;
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  const phase = g.phase;
  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1426]">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ cursor: g.buildKind ? "crosshair" : "default" }} />
      {phase === "play" && <Hud open={open} tab={tab} setTab={setTab} />}
      {phase === "menu" && <MainMenu open={open} />}
      {phase === "play" && g.paused && !panel && <PauseMenu open={open} />}
      {phase === "over" && <GameOver open={open} />}
      {panel === "tech" && <TechPanel onClose={() => setPanel(null)} />}
      {panel === "settings" && <SettingsPanel onClose={() => setPanel(null)} />}
      {panel === "help" && <HelpPanel onClose={() => setPanel(null)} />}
      {panel === "hangar" && <Hangar onClose={() => setPanel(null)} />}
    </div>
  );
}
