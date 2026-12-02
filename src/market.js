// src/market.js
import { state, save } from './store.js';
import { toEn } from './util.js';

export const MARKET_ROWS = [
  ['newCoin', 'سکه امامی', 'coin'], ['oldCoin', 'سکه بهار آزادی', 'coin'], ['half', 'نیم سکه', 'coin'], ['quarter', 'ربع سکه', 'coin'],
  ['gold18', 'گرم طلای ۱۸ عیار', 'coin'], ['gold24', 'گرم طلای ۲۴ عیار', 'coin'], ['mesghal', 'مثقال طلا', 'coin'],
  ['usd', 'دلار آمریکا', 'cur'], ['eur', 'یورو', 'cur'], ['aed', 'درهم امارات', 'cur'], ['try', 'لیر ترکیه', 'cur'], ['gbp', 'پوند انگلیس', 'cur']
];
function clean(t) { try { return new DOMParser().parseFromString(t, 'text/html').body.textContent.replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim(); } catch (e) { return String(t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); } }
function numAfter(text, labels) {
  for (let i = 0; i < labels.length; i++) {
    const r = new RegExp(labels[i] + '[^0-9]{0,80}([0-9]{1,3}(?:[ ,]+[0-9]{3})+|[0-9]{5,})', 'i').exec(text);
    if (r) return Number(r[1].replace(/[ ,]/g, ''));
  }
  return 0;
}
function cur(text, labels) {
  for (let i = 0; i < labels.length; i++) {
    const r = new RegExp(labels[i] + '\\s+([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})\\s+([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})', 'i').exec(text);
    if (r) return { buy: Number(r[1].replace(/,/g, '')), sell: Number(r[2].replace(/,/g, '')) };
  }
  return null;
}
export function parseMarket(html) {
  const t = clean(toEn(html).replace(/[٬،٫]/g, ','));
  const items = {};
  const gold = { gold18: ['گرم طلای 18 عیار', 'گرم طلای 18', 'طلای 18 عیار'], gold24: ['گرم طلای 24 عیار', 'گرم طلای 24'], mesghal: ['آبشده\\(مثقال طلا\\)', 'مظنه', 'آبشده'], newCoin: ['سکه امامی \\(طرح جدید\\)', 'سکه امامی'], oldCoin: ['سکه بهار آزادی'], half: ['نیم سکه'], quarter: ['ربع سکه'] };
  Object.keys(gold).forEach(k => { const v = numAfter(t, gold[k]); if (v) items[k] = v; });
  const cc = { usd: ['دلار آمریکا'], eur: ['یورو'], aed: ['درهم'], try: ['لیر ترکیه'], gbp: ['پوند انگلیس'] };
  Object.keys(cc).forEach(k => { const v = cur(t, cc[k]); if (v) items[k] = v; });
  return items;
}
export function val(v) { return v && typeof v === 'object' ? (Number(v.sell) || Number(v.buy) || 0) : Number(v) || 0; }
async function getText(url) { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('http'); return r.text(); }
async function fetchSource(url) {
  try { return await getText(url + '?kifnet=' + Date.now()); }
  catch (e) { return getText('https://r.jina.ai/http://' + url.replace(/^https?:\/\//, '') + '?kifnet=' + Date.now()); }
}
let busy = false;
export async function refreshMarket() {
  if (busy) return false; busy = true;
  let merged = {}, ok = false;
  for (const url of ['https://alanchand.com/', 'https://www.estjt.ir/price/']) {
    try { const x = parseMarket(await fetchSource(url)); if (Object.keys(x).length) { merged = Object.assign(merged, x); ok = true; } } catch (e) { /* next source */ }
  }
  if (ok) {
    const m = state.market, prev = m.items || {};
    m.prev = Object.assign({}, prev); m.items = Object.assign({}, prev, merged); m.updated = new Date().toISOString();
    const now = Date.now(), vals = {};
    ['newCoin', 'gold24', 'usd'].forEach(k => { const n = val(m.items[k]); if (n > 0) vals[k] = n; });
    const h = m.history, last = h[h.length - 1];
    if (Object.keys(vals).length >= 2 && !(last && now - last.t < 25000)) { h.push(Object.assign({ t: now }, vals)); m.history = h.filter(x => x.t >= now - 366 * 86400000); }
    save();
  }
  busy = false; return ok;
}
