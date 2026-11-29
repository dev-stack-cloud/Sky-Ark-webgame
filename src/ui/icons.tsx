import { BMAP, ZONES } from "../game/data";
import { drawModel, LIGHT, setLight } from "../game/gfx";
import { buildingArt } from "../game/models";

const cache = new Map<string, string>();
export function buildingIcon(id: string, lvl = 1): string {
  const key = id + lvl;
  const hit = cache.get(key);
  if (hit) return hit;
  const sv = { amb: LIGHT.amb, sun: LIGHT.sun, glow: LIGHT.glow };
  setLight(ZONES[0].amb, ZONES[0].sun, 0);
  const S = 2;
  const c = document.createElement("canvas");
  c.width = 96 * S;
  c.height = 88 * S;
  const ctx = c.getContext("2d")!;
  ctx.scale(S, S);
  const def = BMAP[id];
  const sc = def.w > 1 ? 0.62 : 1.18;
  ctx.translate(48, def.w > 1 ? 56 : 62);
  ctx.scale(sc, sc);
  const art = buildingArt(id, lvl);
  drawModel(ctx, art.base, { x: 0, y: 0, z: 0 });
  const pz = art.pivot[2];
  if (art.head) drawModel(ctx, art.head, { x: 0, y: 0, z: pz, yaw: 0.6, pitch: art.pitch ?? 0 });
  if (art.barrel) drawModel(ctx, art.barrel, { x: 0, y: 0, z: pz, yaw: 0.6, pitch: art.pitch ?? 0 });
  if (art.rotors) {
    ctx.strokeStyle = id === "gold" ? "#a87a14" : "#2a2f3a";
    ctx.lineWidth = 2;
    for (const r of art.rotors) {
      const cx0 = r.x - r.y,
        cy0 = (r.x + r.y) / 2 - r.z;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(cx0, cy0);
        ctx.lineTo(cx0 + Math.cos(a) * r.r * 1.4, cy0 + Math.sin(a) * r.r * 0.7);
        ctx.stroke();
      }
    }
  }
  setLight(sv.amb, sv.sun, sv.glow);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export function ResIcon({ k, size = 16 }: { k: "gold" | "coal" | "aether"; size?: number }) {
  if (k === "gold")
    return (
      <svg width={size} height={size} viewBox="0 0 20 20">
        <defs>
          <radialGradient id="rg" cx="35%" cy="30%">
            <stop offset="0" stopColor="#fff3b0" />
            <stop offset="0.6" stopColor="#ffc933" />
            <stop offset="1" stopColor="#c27a10" />
          </radialGradient>
        </defs>
        <circle cx="10" cy="10" r="9" fill="url(#rg)" stroke="#7a4a08" strokeWidth="1" />
        <circle cx="10" cy="10" r="5.5" fill="none" stroke="#b36d0c" strokeWidth="1.2" />
        <path d="M8 10h4M10 8v4" stroke="#b36d0c" strokeWidth="1.2" />
      </svg>
    );
  if (k === "coal")
    return (
      <svg width={size} height={size} viewBox="0 0 20 20">
        <path d="M3 12 5 5l5-3 6 3 2 7-4 5-7 1z" fill="#3a404d" stroke="#14171e" strokeWidth="1" />
        <path d="M5 5l5 4 6-4M10 9v9" stroke="#6b7385" strokeWidth="0.9" fill="none" />
        <path d="M5 5l5-3 3 2-4 3z" fill="#7b8499" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <defs>
        <linearGradient id="ag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d6fbff" />
          <stop offset="1" stopColor="#2aa8e0" />
        </linearGradient>
      </defs>
      <path d="M10 1l6 8-6 10L4 9z" fill="url(#ag)" stroke="#0e6a99" strokeWidth="1" />
      <path d="M4 9h12M10 1v18" stroke="#fff" strokeOpacity="0.6" strokeWidth="0.8" />
    </svg>
  );
}
