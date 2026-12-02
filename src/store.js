// src/store.js
import { Preferences } from '@capacitor/preferences';
import { uid, debounce, jmonthKey, cfg } from './util.js';

const KEY = 'kifnet7';
export let state = null;

export function defaults() {
  return {
    v: 7,
    profile: { name: '', phone: '', createdAt: new Date().toISOString() },
    security: { pinHash: '', pinSalt: '', lockAfter: 60, fails: 0, lockUntil: 0, adminFails: 0, adminLockUntil: 0 },
    settings: { theme: '#1769ff', mode: 'system', unit: 'rial', digits: 'fa', autoUpdate: true, notify: true, hideBalance: false, smsAuto: true },
    accounts: [{ id: uid(), name: 'کیف اصلی', type: 'کیف پول', balance: 0, card: '' }],
    transactions: [], budgets: [], obligations: [], notes: '',
    market: { items: {}, updated: null, history: [] },
    sms: { imported: {}, lastScan: 0, rules: '' },
    update: { lastCheck: 0, lastNotified: '', dismissed: '', info: null },
    remote: { dismissedAnnouncement: '' },
    logs: []
  };
}
function merge(base, src) {
  Object.keys(src || {}).forEach(k => {
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], src[k]);
    else base[k] = src[k];
  });
  return base;
}
export function normalize(raw) {
  const s = merge(defaults(), raw || {});
  const arr = x => (Array.isArray(x) ? x : []);
  s.accounts = arr(s.accounts).map(a => ({ id: a.id || uid(), name: String(a.name || 'کیف اصلی'), type: a.type || 'کیف پول', balance: Number(a.balance) || 0, card: a.card || '' }));
  if (!s.accounts.length) s.accounts = defaults().accounts;
  s.transactions = arr(s.transactions).map(t => {
    const acc = t.accountId ? s.accounts.find(a => a.id === t.accountId) : s.accounts.find(a => a.name === t.account);
    return { id: t.id || uid(), type: ['income', 'expense', 'transfer'].indexOf(t.type) > -1 ? t.type : 'expense', amount: Number(t.amount) || 0, title: String(t.title || 'بدون عنوان'), category: t.category || 'سایر', accountId: acc ? acc.id : s.accounts[0].id, toAccountId: t.toAccountId || '', note: t.note || '', date: t.date || new Date().toISOString(), src: t.src || '' };
  });
  s.budgets = arr(s.budgets).map(b => {
    let m = b.month || jmonthKey(new Date());
    if (/^(19|20)\d\d-/.test(m)) { const p = m.split('-'); m = jmonthKey(new Date(+p[0], +p[1] - 1, 15)); } // old Gregorian key -> Jalali key
    return { id: b.id || uid(), amount: Number(b.amount) || 0, category: b.category || '', accountId: (s.accounts.find(a => a.id === b.accountId) || s.accounts[0]).id, month: m };
  });
  s.obligations = arr(s.obligations).map(o => ({ id: o.id || uid(), title: o.title || '', kind: o.kind || 'قسط', amount: Number(o.amount) || 0, due: o.due || new Date().toISOString().slice(0, 10), done: !!o.done }));
  s.market.items = s.market.items || {}; s.market.history = arr(s.market.history);
  s.logs = arr(s.logs).slice(-100);
  return s;
}
export function applyCfg() { cfg.digits = state.settings.digits; cfg.unit = state.settings.unit; }

export async function loadState() {
  let raw = null;
  try { const r = await Preferences.get({ key: KEY }); raw = r.value ? JSON.parse(r.value) : null; } catch (e) { raw = null; }
  if (!raw) { // one-time migration from the old web version (same origin only in a browser)
    try { const old = window.localStorage.getItem('kifnet'); if (old) raw = JSON.parse(old); } catch (e) { /* ignore */ }
  }
  state = normalize(raw);
  applyCfg();
  return state;
}
const flush = debounce(() => { try { Preferences.set({ key: KEY, value: JSON.stringify(state) }); } catch (e) { /* ignore */ } }, 250);
export function save() { flush(); }
export function saveNow() { return Preferences.set({ key: KEY, value: JSON.stringify(state) }); }
export function replaceState(s) { state = normalize(s); applyCfg(); saveNow(); }
export function log(msg) { state.logs.push({ t: Date.now(), m: String(msg).slice(0, 200) }); if (state.logs.length > 100) state.logs.shift(); save(); }

// ---------- derived ----------
export function accountBalance(a) {
  let b = Number(a.balance) || 0;
  state.transactions.forEach(t => {
    const m = Number(t.amount) || 0;
    if (t.type === 'income' && t.accountId === a.id) b += m;
    if (t.type === 'expense' && t.accountId === a.id) b -= m;
    if (t.type === 'transfer') { if (t.accountId === a.id) b -= m; if (t.toAccountId === a.id) b += m; }
  });
  return b;
}
export function totalBalance() { return state.accounts.reduce((s, a) => s + accountBalance(a), 0); }
export function accountName(id) { const a = state.accounts.find(x => x.id === id); return a ? a.name : '—'; }
export function monthTotals(d) {
  const k = jmonthKey(d);
  return state.transactions.filter(t => t.type !== 'transfer' && jmonthKey(t.date) === k).reduce((a, t) => { a[t.type] += Number(t.amount) || 0; return a; }, { income: 0, expense: 0 });
}
