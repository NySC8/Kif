// src/views.js
import { state, save, log, accountBalance, totalBalance, accountName, monthTotals } from './store.js';
import { CATS, THEMES, APP_VERSION, REPO_CONFIGURED, GITHUB_REPO } from './config.js';
import { num, money, toRial, fromRial, pct, d2, jshort, jlong, jmonthLabel, jmonthKey, relDay, timeStr, uid, toFa, JMONTHS } from './util.js';
import { ic, esc, field, selectOpts, readAmount, dateFields, readDate, empty, openSheet, closeSheet, toast, confirmSheet, $ } from './ui.js';
import { cur, go } from './nav.js';
import { MARKET_ROWS, val } from './market.js';
import { smsSupported, platform } from './native.js';
import { adminView } from './admin.js';

const unitL = () => (state.settings.unit === 'toman' ? 'تومان' : 'ریال');
const hide = n => (state.settings.hideBalance ? '••••••' : money(n));
const page = (title, inner, extra) => '<div class="page"><div class="top"><button class="iconbtn" data-act="back" aria-label="بازگشت">' + ic('chev', 20) + '</button><h2>' + esc(title) + '</h2><span class="grow"></span>' + (extra || '') + '</div>' + inner + '</div>';
const rowBtn = (icon, label, act, sub, extra) => '<button class="rowbtn" data-act="' + act + '"' + (extra || '') + '><span class="ico">' + ic(icon, 20) + '</span><span class="lbl">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + ic('chev', 16, 'flip') + '</button>';
const toggle = (key, label, sub) => '<div class="rowbtn static"><span class="lbl">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><button class="sw ' + (state.settings[key] ? 'on' : '') + '" data-act="toggle" data-k="' + key + '" role="switch" aria-checked="' + !!state.settings[key] + '"><i></i></button></div>';

// ---------- transactions ----------
export function txRow(t) {
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '';
  const sub = (t.type === 'transfer' ? accountName(t.accountId) + ' ← ' + accountName(t.toAccountId) : t.category + ' · ' + accountName(t.accountId)) + ' · ' + relDay(t.date) + ' ' + timeStr(t.date);
  return '<button class="tx" data-act="editTx" data-id="' + t.id + '"><span class="tico ' + t.type + '">' + ic(t.type === 'income' ? 'up' : t.type === 'expense' ? 'down' : 'swap', 18) + '</span><span class="tmid"><b>' + esc(t.title) + '</b><small>' + esc(sub) + '</small></span><span class="amt ' + t.type + '">' + sign + hide(t.amount) + '</span></button>';
}
const sorted = () => state.transactions.slice().sort((a, b) => new Date(b.date) - new Date(a.date));

function updateCard(full) {
  const i = state.update.info; if (!i) return '';
  if (!full && state.update.dismissed === i.version) return '';
  const notes = i.notes ? '<div class="notes">' + esc(i.notes) + '</div>' : '';
  return '<div class="card glass upd"><div class="updh"><span class="ico big">' + ic('download', 22) + '</span><div><b>نسخه ' + d2(i.version) + ' آماده است</b><small>' + (i.size ? d2((i.size / 1048576).toFixed(1)) + ' مگابایت · ' : '') + 'نسخه فعلی ' + d2(APP_VERSION) + '</small></div></div><h5>تغییرات جدید</h5>' + notes + '<div class="row2"><button class="btn" data-act="doUpdate">بروزرسانی</button>' + (full ? '' : '<button class="btn ghost" data-act="dismissUpdate">بعداً</button>') + '</div></div>';
}
function announce() {
  const a = state.remote.announcement; if (!a || !a.id || state.remote.dismissedAnnouncement === a.id) return '';
  return '<div class="card glass ann"><span class="ico">' + ic('bell', 20) + '</span><div><b>' + esc(a.title || 'اطلاعیه') + '</b><p>' + esc(a.body || '') + '</p></div><button class="iconbtn sm" data-act="dismissAnn">' + ic('x', 16) + '</button></div>';
}
