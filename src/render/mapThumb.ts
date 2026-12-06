// 2D top-down map thumbnails (owner: maps).
import type { MapDef, Vec2 } from '../sim/types';
import { MAP_W, MAP_H } from '../sim/types';
import { Track } from '../sim/track';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const THEME_EDGE: Record<string, string> = { park: '#3f7d34', harbour: '#2d6f8f', canyon: '#a5633a', snow: '#9fb7c9', volcanic: '#3a2a2a', sky: '#7fc4ef' };

export function drawMapThumbnail(map: MapDef, canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const sx = W / MAP_W, sy = H / MAP_H;
  ctx.save();
  ctx.fillStyle = map.theme === 'sky' ? '#8fd0f5' : hex(map.palette[0]);
  ctx.fillRect(0, 0, W, H);
  // ground speckle
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = hex(map.palette[1]);
  for (let i = 0; i < 220; i++) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, 1 + rnd() * 3 * sx * 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  const poly = (p: Vec2[]) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x * sx, y * sy) : ctx.moveTo(x * sx, y * sy))); ctx.closePath(); };
  for (const b of map.blocked) { poly(b); ctx.fillStyle = map.theme === 'volcanic' ? '#ff6a1a' : map.theme === 'sky' ? '#bfe6ff' : '#5b4a3a'; ctx.fill(); }
  if (map.theme === 'sky') {
    // islands = everything not blocked: draw blocked as sky (already), outline them
    ctx.strokeStyle = '#ffffff88'; ctx.lineWidth = 1.5; for (const b of map.blocked) { poly(b); ctx.stroke(); }
  }
  for (const w of map.water) { poly(w); ctx.fillStyle = map.theme === 'snow' ? '#7fc8e8' : '#3aa6d8'; ctx.fill(); ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = Math.max(1, 3 * sx); ctx.stroke(); }
  for (const pts of map.tracks) {
    const t = new Track(pts);
    for (const [w, col] of [[map.trackWidth * 2 + 6, '#00000055'], [map.trackWidth * 2, hex(map.palette[2])]] as const) {
      ctx.beginPath();
      for (let i = 0; i < t.count; i += 3) { const x = t.xs[i] * sx, y = t.ys[i] * sy; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = col; ctx.lineWidth = w * sx; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    }
  }
  for (const o of map.obstacles) { ctx.beginPath(); ctx.arc(o.x * sx, o.y * sy, o.radius * sx, 0, Math.PI * 2); ctx.fillStyle = o.blocksLOS ? '#00000066' : '#00000033'; ctx.fill(); }
  ctx.strokeStyle = THEME_EDGE[map.theme] ?? '#333'; ctx.lineWidth = Math.max(2, W / 80); ctx.strokeRect(0, 0, W, H);
  ctx.restore();
}
