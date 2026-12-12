// src/store.js
import { Preferences } from '@capacitor/preferences';
import { uid, debounce, jmonthKey, cfg } from './util.js';
import { GITHUB_REPO } from './config.js';

const KEY = 'kifnet7';
export let state = null;

export function defaults() {
  return {
    v: 7,
    profile: { name: '', username: '', phone: '', createdAt: new Date().toISOString() },
    security: { pinHash: '', pinSalt: '', pwHash: '', pwSalt: '', biometric: false, lockAfter: 60, fails: 0, lockUntil: 0, pwFails: 0, pwLockUntil: 0, adminFails: 0, adminLockUntil: 0 },
    settings: { theme: '#123f8a', mode: 'system', unit: 'rial', digits: 'fa', autoUpdate: true, notify: true, reminder: true, hideBalance: false, smsAuto: true },
    accounts: [{ id: uid(), name: 'کیف اصلی', type: 'کیف پول', balance: 0, card: '' }],
    transactions: [], debts: [], budgets: [], obligations: [], notes: '',
    market: { items: {}, updated: null, history: [] },
    sms: { imported: {}, lastScan: 0, rules: '' },
    update: { lastCheck: 0, lastNotified: '', dismissed: '', info: null },
    remote: { dismissedAnnouncement: '', lastNotified: '', repo: '' },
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
  s.accounts = arr(s.accounts).map(a => ({ id: a.id || uid(), name: String(a.name || 'کیف اصلی'), type: a.type || 'کیف پول', balance: Number(a.balance) || 0, card: a.card || '', bank: a.bank || '' }));
  if (!s.accounts.length) s.accounts = defaults().accounts;
  s.transactions = arr(s.transactions).map(t => {
    const acc = t.accountId ? s.accounts.find(a => a.id === t.accountId) : s.accounts.find(a => a.name === t.account);
    return { id: t.id || uid(), type: ['income', 'expense', 'transfer'].indexOf(t.type) > -1 ? t.type : 'expense', amount: Number(t.amount) || 0, title: String(t.title || 'بدون عنوان'), category: t.category || 'سایر', accountId: acc ? acc.id : s.accounts[0].id, toAccountId: t.toAccountId || '', note: t.note || '', date: t.date || new Date().toISOString(), src: t.src || '', bank: t.bank || '' };
  });
  s.debts = arr(s.debts).map(d => ({ id: d.id || uid(), provider: d.provider || 'digipay', title: d.title || '', amount: Number(d.amount) || 0, inst: arr(d.inst).map(x => ({ due: x.due, paid: !!x.paid, txId: x.txId || '' })), created: d.created || new Date().toISOString() }));
  s.budgets = arr(s.budgets).map(b => {
    let m = b.month || jmonthKey(new Date());
    if (/^(19|20)\d\d-/.test(m)) { const p = m.split('-'); m = jmonthKey(new Date(+p[0], +p[1] - 1, 15)); } // old Gregorian key -> Jalali key
    return { id: b.id || uid(), amount: Number(b.amount) || 0, category: b.category || '', accountId: (s.accounts.find(a => a.id === b.accountId) || s.accounts[0]).id, month: m };
  });
  s.obligations = arr(s.obligations).map(o => ({ id: o.id || uid(), title: o.title || '', kind: o.kind || 'قسط', amount: Number(o.amount) || 0, due: o.due || new Date().toISOString().slice(0, 10), done: !!o.done }));
  if (s.market.fmt !== 2) s.market = { items: {}, history: [], prev: {}, day: {}, updated: null, fmt: 2 }; // older versions mixed toman/rial: start clean
  s.market.items = s.market.items || {}; s.market.history = arr(s.market.history);
  s.logs = arr(s.logs).slice(-100);
  return s;
}
export const repo = () => (state && state.remote && state.remote.repo) || GITHUB_REPO;
export const repoReady = () => repo().indexOf('OWNER') === -1;
export function applyCfg() { cfg.digits = state.settings.digits; cfg.unit = state.settings.unit; }

const KEY_BAK = 'kifnet7_bak', KEY_UNDO = 'kifnet7_undo';
let saves = 0, lastBak = 0;
export async function loadState() {
  let raw = null;
  // 1) main copy  2) automatic safety copy  3) old web version (browser only). People's data is never discarded.
  for (const k of [KEY, KEY_BAK]) {
    try { const r = await Preferences.get({ key: k }); if (r.value) { raw = JSON.parse(r.value); if (raw) break; } } catch (e) { raw = null; }
  }
  if (!raw) { try { const old = window.localStorage.getItem('kifnet'); if (old) raw = JSON.parse(old); } catch (e) { /* ignore */ } }
  state = normalize(raw);
  applyCfg();
  return state;
}
async function write() {
  const str = JSON.stringify(state);
  await Preferences.set({ key: KEY, value: str });
  saves++;
  if (Date.now() - lastBak > 120000 || saves % 15 === 0) { lastBak = Date.now(); await Preferences.set({ key: KEY_BAK, value: str }); }
}
const flush = debounce(() => { write().catch(() => { /* ignore */ }); }, 250);
export function save() { flush(); }
export function saveNow() { return write(); }
// Replacing everything (restore) first keeps the previous data under a safety key.
export function replaceState(s) {
  try { Preferences.set({ key: KEY_UNDO, value: JSON.stringify(state) }); } catch (e) { /* ignore */ }
  state = normalize(s); applyCfg(); return write();
}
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
