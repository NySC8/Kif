// src/util.js
// ---------- digits / money ----------
const FA = '۰۱۲۳۴۵۶۷۸۹';
export function toFa(s) { return String(s).replace(/[0-9]/g, d => FA[d]); }
export function toEn(s) {
  return String(s).replace(/[۰-۹]/g, d => FA.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}
export const cfg = { digits: 'fa', unit: 'rial' }; // updated from settings
export function num(n) {
  const v = Math.round(Number(n) || 0), neg = v < 0;
  let s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (cfg.digits === 'fa') s = toFa(s).replace(/,/g, '٬');
  return (neg ? '-' : '') + s;
}
export function unitLabel() { return cfg.unit === 'toman' ? 'تومان' : 'ریال'; }
export function money(rial) { return num(cfg.unit === 'toman' ? Math.round((Number(rial) || 0) / 10) : rial) + ' ' + unitLabel(); }
export function toRial(inputAmount) { const v = Number(inputAmount) || 0; return cfg.unit === 'toman' ? v * 10 : v; }
export function fromRial(r) { return cfg.unit === 'toman' ? Math.round((Number(r) || 0) / 10) : (Number(r) || 0); }
export function pct(n) { return (cfg.digits === 'fa' ? toFa(Math.round(n)) : Math.round(n)) + (cfg.digits === 'fa' ? '٪' : '%'); }
export function d2(n) { return cfg.digits === 'fa' ? toFa(n) : String(n); }
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function uid() {
  let a;
  if (window.crypto && crypto.getRandomValues) { a = new Uint8Array(16); crypto.getRandomValues(a); }
  else { a = []; for (let i = 0; i < 16; i++) a.push(Math.floor(Math.random() * 256)); }
  return Array.prototype.map.call(a, b => (b < 16 ? '0' : '') + b.toString(16)).join('');
}
export function debounce(fn, ms) { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(null, a), ms); }; }

// ---------- Jalali calendar (algorithm of jalaali-js, no Intl dependency) ----------
function div(a, b) { return ~~(a / b); }
function mod(a, b) { return a - ~~(a / b) * b; }
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
function jalCal(jy) {
  const bl = BREAKS.length, gy = jy + 621;
  let leapJ = -14, jp = BREAKS[0], jm, jump = 0, leap, leapG, march, n, i;
  for (i = 1; i < bl; i += 1) {
    jm = BREAKS[i]; jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}
function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}
function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}
function j2d(jy, jm, jd) { const r = jalCal(jy); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; }
function d2j(jdn) {
  const gy = d2g(jdn).gy; let jy = gy - 621;
  const r = jalCal(jy), jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f, jm, jd;
  if (k >= 0) {
    if (k <= 185) { jm = 1 + div(k, 31); jd = mod(k, 31) + 1; return { jy, jm, jd }; }
    k -= 186;
  } else { jy -= 1; k += 179; if (r.leap === 1) k += 1; }
  jm = 7 + div(k, 30); jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}
export function toJalali(date) { const d = date instanceof Date ? date : new Date(date); return d2j(g2d(d.getFullYear(), d.getMonth() + 1, d.getDate())); }
export function fromJalali(jy, jm, jd, h, mi) { const g = d2g(j2d(jy, jm, jd)); return new Date(g.gy, g.gm - 1, g.gd, h || 0, mi || 0, 0, 0); }
export function jMonthLen(jy, jm) { return jm <= 6 ? 31 : jm <= 11 ? 30 : (jalCal(jy).leap === 0 ? 30 : 29); }
export const JMONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const JDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];
const p2 = n => (n < 10 ? '0' : '') + n;
export function jshort(date) { const j = toJalali(date); return d2(j.jy + '/' + p2(j.jm) + '/' + p2(j.jd)); }
export function jlong(date) { const d = new Date(date), j = toJalali(d); return JDAYS[d.getDay()] + ' ' + d2(j.jd) + ' ' + JMONTHS[j.jm - 1] + ' ' + d2(j.jy); }
export function jmonthLabel(date) { const j = toJalali(date); return JMONTHS[j.jm - 1] + ' ' + d2(j.jy); }
export function jmonthKey(date) { const j = toJalali(date); return j.jy + '-' + p2(j.jm); }
export function timeStr(date) { const d = new Date(date); return d2(p2(d.getHours()) + ':' + p2(d.getMinutes())); }
export function relDay(date) {
  const d = new Date(date), t = new Date();
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), b = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const diff = Math.round((b - a) / 86400000);
  return diff === 0 ? 'امروز' : diff === 1 ? 'دیروز' : jshort(d);
}
export function cmpVersion(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0), pb = String(b).replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) { const x = (pa[i] || 0) - (pb[i] || 0); if (x) return x > 0 ? 1 : -1; }
  return 0;
}
