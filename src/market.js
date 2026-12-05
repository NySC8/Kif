// src/market.js — live prices (all values stored in RIAL).
// Source 1: tgju.org profile pages (free-market prices, rial).  Source 2 (fallback): alanchand.com (toman -> x10).
import { state, save } from './store.js';
import { toEn } from './util.js';
import { isNative } from './native.js';

export const MARKET_ROWS = [
  ['usd', 'دلار آمریکا'], ['eur', 'یورو'], ['gbp', 'پوند انگلیس'], ['aed', 'درهم امارات'], ['try', 'لیر ترکیه'],
  ['newCoin', 'سکه امامی'], ['oldCoin', 'سکه بهار آزادی'], ['half', 'نیم سکه'], ['quarter', 'ربع سکه'],
  ['gold18', 'گرم طلای ۱۸ عیار'], ['gold24', 'گرم طلای ۲۴ عیار'], ['mesghal', 'مثقال طلا']
];
const TGJU = { usd: 'price_dollar_rl', eur: 'price_eur', gbp: 'price_gbp', aed: 'price_aed', try: 'price_try', newCoin: 'sekee', oldCoin: 'sekeb', half: 'nim', quarter: 'rob', gold18: 'geram18', gold24: 'geram24', mesghal: 'mesghal' };

function text(html) { try { return new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim(); } catch (e) { return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); } }
const toNum = s => Number(String(s).replace(/[^0-9]/g, '')) || 0;
export function parseTgju(html) {
  const raw = toEn(html).replace(/[٬،]/g, ',');
  let cur = 0, prev = 0;
  let m = /data-col="info\.last_trade\.PDrCotVal"[^>]*>\s*([0-9][0-9,]*)/.exec(raw);
  if (m) cur = toNum(m[1]);
  const t = text(raw);
  if (!cur) { m = /نرخ فعلی\s*[|:]?\s*([0-9][0-9,]*)/.exec(t); if (m) cur = toNum(m[1]); }
  m = /نرخ روز گذشته\s*[|:]?\s*([0-9][0-9,]*)/.exec(t); if (m) prev = toNum(m[1]);
  return cur ? { cur: cur, prev: prev } : null;
}
function timeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
async function getText(url) { const r = await timeout(fetch(url, { cache: 'no-store' }), 14000); if (!r.ok) throw new Error('http ' + r.status); return r.text(); }
async function fetchPage(url) {
  try { return await getText(url); }
  catch (e) { if (isNative) throw e; return getText('https://r.jina.ai/' + url); } // browser only: CORS proxy fallback
}

// ---- fallback: alanchand.com (prices are TOMAN there) ----
function numAfter(t, labels) { for (let i = 0; i < labels.length; i++) { const r = new RegExp(labels[i] + '[^0-9]{0,80}([0-9]{1,3}(?:[ ,]+[0-9]{3})+|[0-9]{5,})', 'i').exec(t); if (r) return toNum(r[1]); } return 0; }
function curAfter(t, labels) { for (let i = 0; i < labels.length; i++) { const r = new RegExp(labels[i] + '\\s+([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})\\s+([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})', 'i').exec(t); if (r) return toNum(r[2]) || toNum(r[1]); } return 0; }
export function parseAlanchand(html) {
  const t = text(toEn(html).replace(/[٬،٫]/g, ','));
  const out = {};
  const g = { gold18: ['گرم طلای 18 عیار', 'گرم طلای 18'], gold24: ['گرم طلای 24 عیار', 'گرم طلای 24'], mesghal: ['آبشده\\(مثقال طلا\\)', 'مثقال'], newCoin: ['سکه امامی \\(طرح جدید\\)', 'سکه امامی'], oldCoin: ['سکه بهار آزادی'], half: ['نیم سکه'], quarter: ['ربع سکه'] };
  Object.keys(g).forEach(k => { const v = numAfter(t, g[k]); if (v) out[k] = v * 10; });
  const c = { usd: ['دلار آمریکا'], eur: ['یورو'], aed: ['درهم'], try: ['لیر ترکیه'], gbp: ['پوند انگلیس'] };
  Object.keys(c).forEach(k => { const v = curAfter(t, c[k]); if (v) out[k] = v * 10; });
  return out;
}

export function val(v) { return v && typeof v === 'object' ? (Number(v.sell) || Number(v.buy) || Number(v.v) || 0) : Number(v) || 0; }
let busy = false;
export async function refreshMarket() {
  if (busy) return { ok: false }; busy = true;
  const items = {}, day = {}; let src = '';
  try {
    const keys = Object.keys(TGJU);
    const res = await Promise.all(keys.map(k => fetchPage('https://www.tgju.org/profile/' + TGJU[k]).then(parseTgju).catch(() => null)));
    keys.forEach((k, i) => { if (res[i]) { items[k] = res[i].cur; if (res[i].prev) day[k] = res[i].prev; } });
    if (Object.keys(items).length) src = 'tgju.org';
    if (!items.usd || Object.keys(items).length < 6) {
      try { const a = parseAlanchand(await fetchPage('https://alanchand.com/')); Object.keys(a).forEach(k => { if (!items[k]) items[k] = a[k]; }); if (!src && Object.keys(a).length) src = 'alanchand.com'; else if (src && Object.keys(a).length) src += ' + alanchand.com'; } catch (e) { /* ignore */ }
    }
  } catch (e) { /* handled below */ }
  const ok = Object.keys(items).length > 0;
  if (ok) {
    const m = state.market; m.prev = Object.assign({}, m.items || {});
    m.items = Object.assign({}, m.items || {}, items); m.day = day; m.source = src; m.updated = new Date().toISOString();
    const now = Date.now(), vals = {};
    ['newCoin', 'gold24', 'usd'].forEach(k => { const n = val(m.items[k]); if (n > 0) vals[k] = n; });
    const h = m.history, last = h[h.length - 1];
    if (Object.keys(vals).length >= 2 && !(last && now - last.t < 25000)) { h.push(Object.assign({ t: now }, vals)); m.history = h.filter(x => x.t >= now - 366 * 86400000); }
    save();
  }
  busy = false; return { ok: ok, count: Object.keys(items).length, src: src };
}
