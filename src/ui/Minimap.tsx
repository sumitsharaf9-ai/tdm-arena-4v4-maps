import { useEffect, useRef } from "react";
import { ARENA, OBSTACLES } from "@/game/map";
import { TEAMS } from "@/game/config";
import type { HudData } from "@/game/types";

const MAP_W = 170;
const MAP_H = 112;
const PAD = 7;

/**
 * Canvas minimap. It is deliberately cheap: a static plan plus a handful of
 * dots, redrawn only when the HUD snapshot changes (about 10 times a second).
 * Enemies are only plotted when they have fired recently or are very close.
 */
export default function Minimap({ hud, className }: { hud: HudData; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== MAP_W * dpr || canvas.height !== MAP_H * dpr) {
      canvas.width = MAP_W * dpr;
      canvas.height = MAP_H * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MAP_W, MAP_H);

    const scaleX = (MAP_W - PAD * 2) / (ARENA.playX * 2);
    const scaleZ = (MAP_H - PAD * 2) / (ARENA.playZ * 2);
    const px = (x: number) => MAP_W / 2 + x * scaleX;
    const py = (z: number) => MAP_H / 2 + z * scaleZ;

    // Background + arena floor.
    ctx.fillStyle = "rgba(6,12,14,.86)";
    ctx.fillRect(0, 0, MAP_W, MAP_H);
    ctx.fillStyle = "rgba(183,163,132,.14)";
    ctx.fillRect(PAD, PAD, MAP_W - PAD * 2, MAP_H - PAD * 2);
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD + 0.5, PAD + 0.5, MAP_W - PAD * 2 - 1, MAP_H - PAD * 2 - 1);

    // Spawn zones.
    ctx.fillStyle = "rgba(63,224,208,.14)";
    ctx.fillRect(px(-30.4), py(-9), 6.6 * scaleX, 18 * scaleZ);
    ctx.fillStyle = "rgba(255,106,61,.14)";
    ctx.fillRect(px(23.8), py(-9), 6.6 * scaleX, 18 * scaleZ);

    // Lane guides.
    ctx.strokeStyle = "rgba(255,255,255,.08)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px(-29), py(-9));
    ctx.lineTo(px(29), py(-9));
    ctx.moveTo(px(-29), py(9));
    ctx.lineTo(px(29), py(9));
    ctx.moveTo(px(-25), py(0));
    ctx.lineTo(px(25), py(0));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(px(0), py(0), 3.2 * scaleX * 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Cover footprints.
    for (const o of OBSTACLES) {
      const x = px(o.x - o.hx);
      const y = py(o.z - o.hz);
      const w = Math.max(2, o.hx * 2 * scaleX);
      const h = Math.max(2, o.hz * 2 * scaleZ);
      ctx.fillStyle = o.kind === "container" ? "rgba(112,160,166,.5)" : o.kind === "crate" ? "rgba(196,154,92,.46)" : o.kind === "barrier" ? "rgba(216,204,182,.42)" : "rgba(142,160,168,.55)";
      ctx.fillRect(x, y, w, h);
    }

    // Dots.
    let local: { x: number; z: number; yaw: number; team: 0 | 1 } | null = null;
    for (const d of hud.dots) {
      if (!d.alive) continue;
      if (d.local) {
        if (!local) local = { x: d.x, z: d.z, yaw: d.yaw, team: d.team };
        continue;
      }
      if (d.team === 0 || d.team === 1) {
        if (d.visible) {
          const ally = hud.dots.some((x) => x.local && x.team === d.team);
          const col = ally ? TEAMS[d.team].css : "#ff5a4a";
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px(d.x), py(d.z), ally ? 2.6 : 2.3, 0, Math.PI * 2);
          ctx.fill();
          if (!ally) {
            ctx.strokeStyle = "rgba(0,0,0,.55)";
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
    }
    // Local operator arrow.
    if (local) {
      const teamCol = TEAMS[local.team].css;
      const cxp = px(local.x);
      const cyp = py(local.z);
      ctx.save();
      ctx.translate(cxp, cyp);
      ctx.rotate(-local.yaw);
      ctx.fillStyle = "rgba(255,255,255,.95)";
      ctx.strokeStyle = teamCol;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -5.4);
      ctx.lineTo(4.1, 4.2);
      ctx.lineTo(0, 2.2);
      ctx.lineTo(-4.1, 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Faint forward cone.
      ctx.save();
      ctx.translate(cxp, cyp);
      ctx.rotate(-local.yaw);
      ctx.fillStyle = local.team === 0 ? "rgba(63,224,208,.09)" : "rgba(255,106,61,.09)";
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(-12, -22);
      ctx.lineTo(12, -22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Corner ticks + north marker.
    ctx.fillStyle = "rgba(255,255,255,.42)";
    ctx.font = "600 7px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("N", 4, 11);
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(7.5, 14);
    ctx.lineTo(7.5, 21);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7.5, 14);
    ctx.lineTo(5.4, 17);
    ctx.moveTo(7.5, 14);
    ctx.lineTo(9.6, 17);
    ctx.stroke();
  }, [hud]);

  return (
    <div className={className}>
      <canvas
        ref={ref}
        role="img"
        aria-label="Minimap showing cover, teammates and recently firing enemies"
        className="block w-[170px] rounded-xl border border-white/[0.14] shadow-[0_10px_30px_rgba(0,0,0,.45)]"
        style={{ width: MAP_W, height: MAP_H }}
      />
      <div className="mt-1 flex items-center justify-between px-0.5 text-[9px] font-semibold tracking-[0.15em] text-white/38">
        <span>FOUNDRY 09</span>
        <span className="text-white/28">N ↑</span>
      </div>
    </div>
  );
}
