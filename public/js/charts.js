// Grafice SVG simple, fara biblioteci (merg offline).
import { esc, ron } from './core.js';

export const PALETTE = ['#6b93ff', '#3ecf8e', '#f5b84a', '#c08cff', '#ff8a7a', '#4fd1e0', '#e6a1d0', '#a3b0c2'];
export const colorAt = (i) => PALETTE[i % PALETTE.length];

// Donut cu segmente; items: [{value, color}]
export function donut(items, centerTop, centerValue) {
  const R = 80;
  const C = 2 * Math.PI * R;
  const total = items.reduce((s, x) => s + x.value, 0);
  let offset = 0;
  const gap = items.filter((x) => x.value > 0).length > 1 ? 3 : 0;
  const segs = total > 0 ? items.filter((x) => x.value > 0).map((x) => {
    const len = (x.value / total) * C;
    const seg = `<circle r="${R}" cx="100" cy="100" fill="none" stroke="${x.color}" stroke-width="18"
      stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-offset}" stroke-linecap="butt"/>`;
    offset += len;
    return seg;
  }).join('') : '';
  return `
  <svg viewBox="0 0 200 200" class="chart" role="img" aria-label="${esc(centerTop)} ${esc(centerValue)}">
    <circle r="${R}" cx="100" cy="100" fill="none" stroke="var(--surface-3)" stroke-width="18"/>
    <circle r="62" cx="100" cy="100" fill="none" stroke="var(--surface-2)" stroke-width="2"/>
    <g transform="rotate(-90 100 100)">${segs}</g>
    <text x="100" y="94" text-anchor="middle" style="fill:var(--muted);font-size:12px">${esc(centerTop)}</text>
    <text x="100" y="117" text-anchor="middle" style="fill:var(--text);font-size:19px;font-weight:700">${esc(centerValue)}</text>
  </svg>`;
}

// Curba neteda monotona (Fritsch-Carlson): nu depaseste valorile reale
function smooth(pts) {
  const n = pts.length;
  if (n < 2) return '';
  const dx = [];
  const m = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  const r = (v) => Number(v.toFixed(1));
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${r(pts[i][0] + h)},${r(pts[i][1] + t[i] * h)} ${r(pts[i + 1][0] - h)},${r(pts[i + 1][1] - t[i + 1] * h)} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

// Grafic arie; points: [{label, value}]
export function areaChart(points, { height = 220 } = {}) {
  const W = 720;
  const H = height;
  const pad = { l: 8, r: 8, t: 16, b: 26 };
  const vals = points.map((p) => p.value);
  let min = Math.min(0, ...vals);
  let max = Math.max(0, ...vals);
  if (max === min) max = min + 1;
  const span = max - min;
  min -= span * 0.08; max += span * 0.08;
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  if (!points.length) return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Istoric sold"></svg>`;
  if (points.length === 1) points = [points[0], points[0]]; // linie plata
  const pts = points.map((p, i) => [Number(x(i).toFixed(1)), Number(y(p.value).toFixed(1))]);
  const line = smooth(pts);
  const base = y(Math.max(min, 0));
  const area = `${line} L${pts.at(-1)[0]},${base} L${pts[0][0]},${base} Z`;
  const grid = [0.25, 0.5, 0.75].map((f) => {
    const gy = pad.t + f * (H - pad.t - pad.b);
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" stroke="var(--line-soft)" stroke-dasharray="3 5"/>`;
  }).join('');
  const zero = min < 0 ? `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>` : '';
  const labels = points.map((p, i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${esc(p.label)}</text>`).join('');
  const dots = points.map((p, i) => `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="9" fill="transparent"><title>${esc(p.label)}: ${esc(ron(p.value))}</title></circle>`).join('');
  return `
  <svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Istoric sold">
    <defs>
      <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6b93ff" stop-opacity=".32"/>
        <stop offset="100%" stop-color="#6b93ff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${grid}${zero}
    <path d="${area}" fill="url(#areaFill)"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    <circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4" fill="var(--accent)"/>
    ${dots}${labels}
  </svg>`;
}
