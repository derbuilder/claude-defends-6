// Original chunky SVG glyphs (32x32 design grid). White fill + dark outline by default.
import { ICON_IDS } from '../data/ids';

const OUT = '#1f2a3a';

/** Glyph body builders. `c` = fill colour. Shapes inherit fill/outline from the wrapping group. */
type Glyph = (c: string) => string;

/** A stroked line with an outline (drawn twice). */
function ln(d: string, w: number, c: string): string {
  return `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="${w + 3}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
}
/** A dark detail line (no outline). */
function dk(d: string, w = 2): string {
  return `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="${w}"/>`;
}
function poly(points: number[][]): string {
  return 'M' + points.map((p) => `${round(p[0])} ${round(p[1])}`).join(' L') + ' Z';
}
function round(n: number): number {
  return Math.round(n * 100) / 100;
}
function star(cx: number, cy: number, n: number, ro: number, ri: number, rot = -90): string {
  const pts: number[][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const r = i % 2 === 0 ? ro : ri;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return poly(pts);
}
function gearPath(cx: number, cy: number, teeth: number, ro: number, ri: number): string {
  const pts: number[][] = [];
  const step = 360 / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    for (const [da, r] of [[-step * 0.22, ro], [step * 0.22, ro], [step * 0.32, ri], [step * 0.68, ri]] as [number, number][]) {
      const a = ((a0 + da) * Math.PI) / 180;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return poly(pts);
}
const rot = (deg: number, body: string) => `<g transform="rotate(${deg} 16 16)">${body}</g>`;
const dartBody = `<path d="M16 2.5 L20.5 11 L11.5 11 Z"/><rect x="14.2" y="10" width="3.6" height="12" rx="1"/><path d="M16 19 L22.5 28.5 L16 26 L9.5 28.5 Z"/>`;
const bombBody = (cx: number, cy: number, r: number) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}"/><rect x="${cx - r * 0.35}" y="${cy - r * 1.25}" width="${r * 0.7}" height="${r * 0.5}" rx="1"/>` +
  dk(`M${cx - r * 0.45} ${cy - r * 0.2} A${r * 0.55} ${r * 0.55} 0 0 1 ${cx + r * 0.05} ${cy - r * 0.6}`, 1.6);

const GLYPHS: Record<string, Glyph> = {
  dart: () => rot(45, dartBody),
  darts3: () =>
    [-30, 0, 30].map((a) => `<g transform="rotate(${a} 16 29) translate(16 29) scale(0.78) translate(-16 -29.5)">${dartBody}</g>`).join(''),
  bomb: (c) => bombBody(14.5, 18.5, 9.5) + ln('M18 8.5 Q21 4 25 5', 1.8, c) + star(26, 5, 4, 3.6, 1.4, 0),
  cluster: () => bombBody(10, 21, 6.5) + bombBody(22, 21, 6.5) + bombBody(16, 11, 6),
  flame: () =>
    `<path d="M16 2.5 C19 8.5 25.5 11.5 25.5 19 C25.5 25 21.5 29.5 16 29.5 C10.5 29.5 6.5 25 6.5 19 C6.5 14 10 11.5 11.5 7 C13.5 9.5 14.5 11 15 13 C16.5 10 17 6.5 16 2.5 Z"/>` +
    dk('M16 27 C12.5 27 11 24.5 11.5 21.5 C12.5 23 13.5 23 14 22 C14 19.5 15.5 17.5 17 16.5 C17 19 21 20.5 20.5 23.5 C20.2 25.5 18.5 27 16 27 Z', 1.8),
  snowflake: (c) => {
    let d = '';
    for (const a of [0, 60, 120]) {
      const r = (a * Math.PI) / 180;
      const x = Math.cos(r) * 12, y = Math.sin(r) * 12;
      d += `M${round(16 - x)} ${round(16 - y)} L${round(16 + x)} ${round(16 + y)} `;
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 * Math.PI) / 180;
      const bx = 16 + Math.cos(a) * 8, by = 16 + Math.sin(a) * 8;
      for (const s of [-1, 1]) {
        const b = a + s * 0.75;
        d += `M${round(bx)} ${round(by)} L${round(bx + Math.cos(b) * 4.5)} ${round(by + Math.sin(b) * 4.5)} `;
      }
    }
    return ln(d, 2.6, c);
  },
  eye: () =>
    `<path d="M2.5 16 C8 6.5 24 6.5 29.5 16 C24 25.5 8 25.5 2.5 16 Z"/>` +
    `<circle cx="16" cy="16" r="6" fill="${OUT}" stroke="none"/><circle cx="18" cy="14" r="2" fill="#fff" stroke="none"/>`,
  crosshair: (c) =>
    ln('M16 5.5 A10.5 10.5 0 1 1 15.99 5.5 Z', 2.6, c) + ln('M16 2 V10 M16 22 V30 M2 16 H10 M22 16 H30', 2.6, c) + `<circle cx="16" cy="16" r="2.6"/>`,
  gear: () => `<path d="${gearPath(16, 16, 8, 13.5, 10)}"/>` + `<circle cx="16" cy="16" r="4.2" fill="${OUT}" stroke="none"/>`,
  coin: () =>
    `<circle cx="16" cy="16" r="12.5"/><circle cx="16" cy="16" r="8.5" fill="none" stroke="${OUT}" stroke-width="1.6"/>` +
    `<path d="${star(16, 16, 5, 5.2, 2.3)}" fill="${OUT}" stroke="none"/>`,
  crate: () =>
    `<rect x="4" y="5" width="24" height="22" rx="2.5"/>` + dk('M4 11 H28 M4 21 H28 M8 11 L24 21', 2) + dk('M8 5 V27 M24 5 V27', 1.4),
  fruit: () =>
    `<path d="M16 9.5 C12 6.5 4.5 8 4.5 16.5 C4.5 24 10 29.5 16 27.5 C22 29.5 27.5 24 27.5 16.5 C27.5 8 20 6.5 16 9.5 Z"/>` +
    `<path d="M16.5 9 C17 6 19 3.5 23.5 3 C23 7 20.5 9 16.5 9 Z"/>` + dk('M16 9.5 L15 4.5', 2) + dk('M9 15 C9 13 10.5 11.8 12 11.5', 1.6),
  spike: () => `<path d="${star(16, 16, 4, 14, 4.5, -90)}"/><path d="${star(16, 16, 4, 9, 3, -45)}"/><circle cx="16" cy="16" r="2.2" fill="${OUT}" stroke="none"/>`,
  wheel: () => {
    let s = `<path d="${star(16, 16, 10, 14, 9.5)}"/>`;
    s += `<circle cx="16" cy="16" r="7.5" fill="none" stroke="${OUT}" stroke-width="1.6"/><circle cx="16" cy="16" r="2.8" fill="${OUT}" stroke="none"/>`;
    return s;
  },
  glaive: () =>
    `<path d="M5 25 C4 13 13 4.5 27.5 4.5 C18 8 11.5 14 10.5 22 L14 21 L8.5 28.5 Z"/>` + dk('M10 19 C11 13 15.5 9 21 7', 1.6),
  blade: () =>
    rot(45, `<path d="M16 2 L19.5 6 L19 20 L13 20 L12.5 6 Z"/><rect x="9" y="19.5" width="14" height="3.6" rx="1.5"/><rect x="14.3" y="23" width="3.4" height="5" rx="1"/><circle cx="16" cy="29" r="2"/>` + dk('M16 6 V18', 1.4)),
  bolt: (c) =>
    rot(45, `<path d="M16 2 L21 10 L17.6 9.4 L17.6 24 L14.4 24 L14.4 9.4 L11 10 Z"/><path d="M14.4 21 L10.5 28 L14.4 26 Z M17.6 21 L21.5 28 L17.6 26 Z"/>`) +
    ln('M5 21 L9 17 M3 15 L7 13', 1.6, c),
  orb: () =>
    `<circle cx="16" cy="15" r="10.5"/><path d="M8 26 L24 26 L22 29.5 L10 29.5 Z"/>` +
    `<path d="M11 13 C11 10 13 8.5 15 8.2" fill="none" stroke="${OUT}" stroke-width="1.8"/>` + `<path d="${star(19.5, 17, 4, 3.4, 1.2, 0)}" fill="${OUT}" stroke="none"/>`,
  shuriken: () => `<path d="${star(16, 16, 4, 14.5, 4, -70)}"/><circle cx="16" cy="16" r="2.6" fill="${OUT}" stroke="none"/>`,
  potion: () =>
    `<path d="M13 4 H19 V11 C24 12.5 27 16.5 27 20.5 C27 26 22 29.5 16 29.5 C10 29.5 5 26 5 20.5 C5 16.5 8 12.5 13 11 Z"/>` +
    `<rect x="11.5" y="2" width="9" height="4" rx="1.5"/>` + dk('M7 19.5 C11 17.5 21 21.5 25 19.5', 1.8) + `<circle cx="13" cy="23.5" r="1.7" fill="${OUT}" stroke="none"/><circle cx="19" cy="25" r="1.2" fill="${OUT}" stroke="none"/>`,
  flask: () =>
    `<path d="M12.5 3 H19.5 V12 L27.5 26 C28.5 28 27.5 29.5 25.5 29.5 H6.5 C4.5 29.5 3.5 28 4.5 26 L12.5 12 Z"/>` +
    dk('M8.5 21 H23.5', 1.8) + dk('M11 3 H21', 2.2) + `<circle cx="14" cy="25" r="1.6" fill="${OUT}" stroke="none"/><circle cx="19" cy="24.5" r="1.1" fill="${OUT}" stroke="none"/>`,
  leaf: () =>
    `<path d="M5 27 C3.5 15 10 4.5 27.5 4 C28 20 18 28.5 5 27 Z"/>` + dk('M5 27 C11 20 16 15 22 9.5 M11 20.5 L10.5 15 M15.5 16 L20 16.5', 1.8),
  vine: (c) =>
    ln('M6 29 C6 20 14 20 14 13 C14 7 20 5 25 7', 2.8, c) +
    `<path d="M14 15 C10 15 6.5 12.5 6 8.5 C10 8.5 13.5 11 14 15 Z"/><path d="M10 23.5 C14 21 19 21.5 21.5 25 C17.5 27 13 26.5 10 23.5 Z"/><path d="M22 6 C23 3 26.5 2 29 3 C28.5 6.5 25 8 22 6 Z"/>`,
  storm: () =>
    `<path d="M8 19.5 C3.5 19.5 3 13 7.5 12 C7.5 6.5 14.5 4 17.5 8.5 C20 5.5 26 6.5 26 11.5 C30 12 29.5 19.5 25 19.5 Z"/>` +
    `<path d="M16 15.5 L11 24 L15.5 24 L13 30.5 L21.5 21 L17 21 L19.5 15.5 Z"/>`,
  sun: () => {
    let s = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * 45 * Math.PI) / 180;
      const p = (r: number, da: number) => [16 + Math.cos(a + da) * r, 16 + Math.sin(a + da) * r];
      s += `<path d="${poly([p(14.5, 0), p(9, 0.28), p(9, -0.28)])}"/>`;
    }
    return s + `<circle cx="16" cy="16" r="8"/>` + dk('M12.5 17.5 Q16 21 19.5 17.5', 1.8) + `<circle cx="13" cy="14" r="1.2" fill="${OUT}" stroke="none"/><circle cx="19" cy="14" r="1.2" fill="${OUT}" stroke="none"/>`;
  },
  star: () => `<path d="${star(16, 17, 5, 14, 6.2)}" stroke-linejoin="round"/>`,
  shield: () =>
    `<path d="M16 2.5 L27.5 7 C27.5 17 24 25 16 29.5 C8 25 4.5 17 4.5 7 Z"/>` + dk('M16 7 L23 10 C23 17 20.5 22 16 25', 1.8),
  range: (c) =>
    `<circle cx="16" cy="16" r="12.5" fill="none" stroke="${OUT}" stroke-width="5" stroke-dasharray="4.5 3"/>` +
    `<circle cx="16" cy="16" r="12.5" fill="none" stroke="${c}" stroke-width="2.2" stroke-dasharray="4.5 3"/>` +
    ln('M16 16 L24 16', 2.4, c) + `<path d="M23 11.5 L28.5 16 L23 20.5 Z"/><circle cx="16" cy="16" r="3.2"/>`,
  clock: () =>
    `<circle cx="16" cy="17" r="12"/><rect x="13" y="1.8" width="6" height="3.5" rx="1"/>` + dk('M16 17 V10 M16 17 L21 20', 2.4) +
    dk('M16 6.5 V8 M26.5 17 H25 M16 27.5 V26 M5.5 17 H7', 1.6),
  pierce: (c) =>
    `<circle cx="11" cy="17" r="5.8"/><circle cx="21" cy="15" r="5.8"/>` + ln('M2.5 19 L26 13.5', 2.4, c) + `<path d="M24.5 9.5 L30.5 12.5 L26 17.5 Z"/>`,
  anchor: (c) =>
    ln('M16 9 V27 M10.5 13 H21.5', 2.8, c) + ln('M5 18 C5 25 10 28 16 28 C22 28 27 25 27 18', 2.8, c) +
    `<circle cx="16" cy="6.5" r="3.6"/><path d="M2.5 19.5 L5 15.5 L7.5 19.5 Z M24.5 19.5 L27 15.5 L29.5 19.5 Z"/>`,
  torpedo: () =>
    `<path d="M5 16 C5 12 8 11 12 11 H24 C28 11 30 13.5 30 16 C30 18.5 28 21 24 21 H12 C8 21 5 20 5 16 Z"/>` +
    `<path d="M8 11.5 L4 6.5 L10 11 Z M8 20.5 L4 25.5 L10 21 Z"/><rect x="1.5" y="13" width="3" height="6" rx="1"/>` + dk('M22 11 V21', 1.6),
  cannon: () =>
    rot(-20, `<rect x="6" y="9.5" width="22" height="9" rx="4"/><rect x="26" y="8" width="4" height="12" rx="1.5"/>`) +
    `<circle cx="11" cy="22" r="7"/><circle cx="11" cy="22" r="2.4" fill="${OUT}" stroke="none"/>` + dk('M11 15.5 V28.5 M4.5 22 H17.5', 1.4),
  plane: () =>
    `<path d="M16 2 C18 2 18.5 5 18.5 8 L18.5 12 L29.5 17 L29.5 20 L18.5 17.5 L18 24.5 L22 27.5 L22 29.5 L16 28 L10 29.5 L10 27.5 L14 24.5 L13.5 17.5 L2.5 20 L2.5 17 L13.5 12 L13.5 8 C13.5 5 14 2 16 2 Z"/>` +
    dk('M14.5 7 H17.5', 1.8),
  rotor: () =>
    [0, 120, 240].map((a) => rot(a, `<path d="M14 15 C13.5 9 14 4 16 2.5 C18 4 18.5 9 18 15 Z"/>`)).join('') +
    `<circle cx="16" cy="16" r="4.5"/><circle cx="16" cy="16" r="1.8" fill="${OUT}" stroke="none"/>`,
  mortar: () =>
    rot(-30, `<path d="M11.5 4 H20.5 V20 H11.5 Z"/><rect x="10" y="3" width="12" height="3.5" rx="1"/>`) +
    `<path d="M4 29.5 L8 21 H24 L28 29.5 Z"/>` + dk('M10 25 H22', 1.6),
  barrel: () =>
    `<path d="M8 3.5 H24 C27 9 27 23 24 28.5 H8 C5 23 5 9 8 3.5 Z"/>` + dk('M6.2 10 H25.8 M6.2 22 H25.8', 2.2) + dk('M13 4 V28 M19 4 V28', 1.2),
  skull: () =>
    `<path d="M16 3 C23.5 3 27.5 8 27.5 14 C27.5 18 25.5 20.5 23 21.5 L23 26.5 C23 28 22 29 20.5 29 H11.5 C10 29 9 28 9 26.5 L9 21.5 C6.5 20.5 4.5 18 4.5 14 C4.5 8 8.5 3 16 3 Z"/>` +
    `<circle cx="11" cy="14.5" r="3.4" fill="${OUT}" stroke="none"/><circle cx="21" cy="14.5" r="3.4" fill="${OUT}" stroke="none"/>` +
    `<path d="M16 18 L18 22 H14 Z" fill="${OUT}" stroke="none"/>` + dk('M13 25 V29 M16 25 V29 M19 25 V29', 1.4),
  heart: () =>
    `<path d="M16 28.5 C10 24 3 18.5 3 11.5 C3 7 6.5 4 10 4 C12.5 4 14.5 5.5 16 7.5 C17.5 5.5 19.5 4 22 4 C25.5 4 29 7 29 11.5 C29 18.5 22 24 16 28.5 Z"/>` +
    dk('M8 10.5 C8 9 9 8 10.5 8', 1.8),
  crown: () =>
    `<path d="M3.5 10 L10 16 L16 6 L22 16 L28.5 10 L26 25 H6 Z"/><rect x="6" y="24" width="20" height="4.5" rx="1.2"/>` +
    `<circle cx="16" cy="19" r="2" fill="${OUT}" stroke="none"/><circle cx="10.5" cy="20" r="1.4" fill="${OUT}" stroke="none"/><circle cx="21.5" cy="20" r="1.4" fill="${OUT}" stroke="none"/>`,
  lightning: () => `<path d="M19 2 L6 18 H14.5 L11.5 30 L26 12.5 H17.5 L21.5 2 Z"/>`,
  fist: () =>
    `<path d="M8 11 C8 8.5 10 7.5 11.5 8 C12 6 14.5 5.5 16 6.8 C17 5 19.5 5 20.5 6.8 C22 5.8 24.5 6.5 24.5 9 L24.5 21 C24.5 26 21 29 16.5 29 C11 29 8 25.5 8 21 Z"/>` +
    `<path d="M5 15 C5 12.5 9 12 11 14 L13 17.5 L9 20 C6.5 19 5 17.5 5 15 Z"/>` + dk('M12 8.5 V14 M16.5 7 V13.5 M20.8 7 V13.5', 1.6) + dk('M13 17.5 C16 17 19 17.5 21 19', 1.6),
  ring: () =>
    `<circle cx="16" cy="19" r="10"/><circle cx="16" cy="19" r="6" fill="${OUT}" stroke="none"/>` +
    `<path d="M11 6 L13.5 2.5 H18.5 L21 6 L16 11 Z"/>` + dk('M11 6 H21 M14 6 L16 11 L18 6', 1.2),
  drop: () =>
    `<path d="M16 2.5 C19 8.5 26 14 26 20 C26 25.5 21.5 29.5 16 29.5 C10.5 29.5 6 25.5 6 20 C6 14 13 8.5 16 2.5 Z"/>` + dk('M10.5 20.5 C10.5 23.5 12.5 25 14.5 25.5', 1.8),
  acid: () =>
    `<path d="M3 24 C3 19 8 18.5 10 20 C11 15 18 14 20 18 C22.5 16 29 17.5 29 23 C29 27 25 28.5 22 28 C18 30 12 30 9 28 C5.5 28.5 3 27 3 24 Z"/>` +
    `<circle cx="13" cy="9" r="3.5"/><circle cx="21" cy="5" r="2.4"/><circle cx="22.5" cy="12" r="2"/>` + `<circle cx="11" cy="24" r="1.6" fill="${OUT}" stroke="none"/><circle cx="19" cy="23" r="2" fill="${OUT}" stroke="none"/>`,
  wind: (c) => ln('M3 11 H19 C23 11 24 6 21 5 C19 4.2 17 5.5 17.5 7.5', 2.8, c) + ln('M3 17.5 H25 C29 17.5 30 23 26.5 24 C24 24.7 22.5 23 23 21.5', 2.8, c) + ln('M5 24 H14', 2.8, c),
  moneybag: () =>
    `<path d="M12 9 C6 12 3.5 18 3.5 22 C3.5 27 8 29.5 16 29.5 C24 29.5 28.5 27 28.5 22 C28.5 18 26 12 20 9 Z"/>` +
    `<path d="M11 3.5 C13 5 19 5 21 3.5 L19.5 9 H12.5 Z"/>` + dk('M11.5 9.5 H20.5', 2.2) +
    `<circle cx="16" cy="20.5" r="5" fill="none" stroke="${OUT}" stroke-width="1.8"/><path d="${star(16, 20.5, 4, 2.8, 1.1, 0)}" fill="${OUT}" stroke="none"/>`,
  flag: (c) => ln('M7 29.5 V4', 2.8, c) + `<path d="M8.5 4.5 C13 2 17 7.5 22 5 C24.5 4 26.5 4 28 4.5 L28 17 C26.5 16.5 24.5 16.5 22 17.5 C17 20 13 14.5 8.5 17 Z"/>` + `<circle cx="7" cy="3.5" r="2.4"/>`,
  binoculars: () =>
    `<path d="M5 14 L8 6 H13 L14 14 Z M27 14 L24 6 H19 L18 14 Z"/><rect x="13" y="11" width="6" height="6" rx="1.5"/>` +
    `<circle cx="9" cy="21" r="7.5"/><circle cx="23" cy="21" r="7.5"/>` +
    `<circle cx="9" cy="21" r="4" fill="${OUT}" stroke="none"/><circle cx="23" cy="21" r="4" fill="${OUT}" stroke="none"/><circle cx="10.3" cy="19.5" r="1.3" fill="#fff" stroke="none"/><circle cx="24.3" cy="19.5" r="1.3" fill="#fff" stroke="none"/>`,
  magnet: () =>
    `<path d="M4 4 H12 V16 C12 18.5 13.8 20 16 20 C18.2 20 20 18.5 20 16 V4 H28 V16 C28 23 22.5 28.5 16 28.5 C9.5 28.5 4 23 4 16 Z"/>` +
    `<rect x="4" y="4" width="8" height="5" fill="${OUT}" stroke="none"/><rect x="20" y="4" width="8" height="5" fill="${OUT}" stroke="none"/>`,
  missile: () =>
    rot(45, `<path d="M16 1.5 C19 4 20 8 20 12 V23 H12 V12 C12 8 13 4 16 1.5 Z"/><path d="M12 16 L7 24 L12 23 Z M20 16 L25 24 L20 23 Z"/><path d="M13 23 H19 L18 27 H14 Z"/>` +
      dk('M12.5 10 H19.5', 1.6) + `<path d="M14 27.5 L16 31 L18 27.5 Z" fill="#ffb02e" stroke="none"/>`),
  laser: (c) =>
    `<rect x="2.5" y="10" width="10" height="12" rx="2.5"/>` + ln('M12 16 H29', 3.2, c) + `<path d="${star(26, 16, 4, 5, 1.6, 0)}"/>` +
    `<circle cx="7.5" cy="16" r="2.2" fill="${OUT}" stroke="none"/>`,
  meteor: (c) =>
    ln('M3.5 9 L13 15 M8 4 L16 12 M2.5 16 L10 19', 2.4, c) + `<circle cx="19.5" cy="20" r="9"/>` +
    `<circle cx="17" cy="18" r="2.2" fill="${OUT}" stroke="none"/><circle cx="22.5" cy="23" r="1.6" fill="${OUT}" stroke="none"/><circle cx="23" cy="16.5" r="1.2" fill="${OUT}" stroke="none"/>`,
  wave: () =>
    `<path d="M2.5 28.5 V20 C6 20 7 13 13 9 C18 5.5 25 6.5 28.5 11 C24 9.5 20 11.5 20 15.5 C20 18.5 23 19.5 25 18 C25 22 22 23.5 19 23 C22 24.5 26 24 29.5 22.5 V28.5 Z"/>` +
    dk('M7 25 C10 23.5 13 24 15 25.5', 1.6),
  // UI-only glyphs (not part of ICON_IDS)
  back: () => `<path d="M3 16 L14 5.5 V11.5 H28 V20.5 H14 V26.5 Z"/>`,
  lock: (c) =>
    `<path d="M10 14 V10 C10 6 12.5 3.5 16 3.5 C19.5 3.5 22 6 22 10 V14" fill="none" stroke="${OUT}" stroke-width="6.5"/>` +
    `<path d="M10 14 V10 C10 6 12.5 3.5 16 3.5 C19.5 3.5 22 6 22 10 V14" fill="none" stroke="${c}" stroke-width="3"/>` +
    `<rect x="5.5" y="13" width="21" height="16.5" rx="3"/><circle cx="16" cy="20" r="2.4" fill="${OUT}" stroke="none"/>` + dk('M16 21 V25', 2.4),
  check: (c) => ln('M5 17 L12.5 24.5 L27 8', 4, c),
  paw: () =>
    `<path d="M16 15 C21 15 25.5 20 25.5 24 C25.5 27.5 22.5 29 19.5 28 C17.5 27.4 14.5 27.4 12.5 28 C9.5 29 6.5 27.5 6.5 24 C6.5 20 11 15 16 15 Z"/>` +
    `<ellipse cx="5.5" cy="14" rx="3.2" ry="4"/><ellipse cx="11.5" cy="7.5" rx="3.3" ry="4.3"/><ellipse cx="20.5" cy="7.5" rx="3.3" ry="4.3"/><ellipse cx="26.5" cy="14" rx="3.2" ry="4"/>`,
};

/** Glyph ids implemented here (superset check against ICON_IDS in tests). */
export function hasIcon(id: string): boolean {
  return id in GLYPHS;
}

/** Inline SVG markup for an icon glyph. Unknown ids render a star. */
export function iconSvg(id: string, color = '#ffffff', size = 32): string {
  const g = GLYPHS[id] ?? GLYPHS.star;
  const safeColor = /^[#\w(),.\s%-]+$/.test(color) ? color : '#ffffff';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" class="pf-icon" aria-hidden="true">` +
    `<g fill="${safeColor}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke">` +
    g(safeColor) +
    `</g></svg>`
  );
}

const urlCache = new Map<string, string>();
/** data: URL for use in <img> / canvas / CSS. */
export function iconDataUrl(id: string, color = '#ffffff', size = 64): string {
  const key = `${id}|${color}|${size}`;
  let u = urlCache.get(key);
  if (!u) {
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(id, color, size));
    urlCache.set(key, u);
  }
  return u;
}

/** All ICON_IDS have a glyph (compile-time-ish sanity for dev builds). */
export const MISSING_ICONS: string[] = ICON_IDS.filter((id) => !(id in GLYPHS));
