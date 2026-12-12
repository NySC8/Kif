// src/views.js
import { state, save, log, repoReady, accountBalance, totalBalance, accountName, monthTotals } from './store.js';
import { CATS, THEMES, APP_VERSION } from './config.js';
import { num, money, toRial, fromRial, pct, d2, jshort, jlong, jmonthLabel, jmonthKey, relDay, timeStr, uid, toFa, JMONTHS } from './util.js';
import { ic, esc, field, selectOpts, readAmount, dateFields, readDate, empty, openSheet, closeSheet, toast, confirmSheet, $ } from './ui.js';
import { cur, go, env } from './nav.js';
import { MARKET_ROWS, val } from './market.js';
import { smsSupported, platform, isNative } from './native.js';
import { adminView } from './admin.js';
import { supportUnread } from './support-ui.js';
import { bankIcon, bankName } from './banks.js';
import { debtBanner } from './debts.js';

const avatarHtml = cls => '<span class="avatar ' + (cls || '') + '">' + (state.profile.photo ? '<img src="' + state.profile.photo + '" alt="">' : esc((state.profile.name || 'ک').trim().charAt(0))) + '</span>';
const unitL = () => (state.settings.unit === 'toman' ? 'تومان' : 'ریال');
const hide = n => (state.settings.hideBalance ? '••••••' : money(n));
const page = (title, inner, extra) => '<div class="page"><div class="top"><button class="iconbtn" data-act="back" aria-label="بازگشت">' + ic('chev', 20) + '</button><h2>' + esc(title) + '</h2><span class="grow"></span>' + (extra || '') + '</div>' + inner + '</div>';
const rowBtn = (icon, label, act, sub, extra) => '<button class="rowbtn" data-act="' + act + '"' + (extra || '') + '><span class="ico">' + ic(icon, 20) + '</span><span class="lbl">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + ic('chev', 16, 'flip') + '</button>';
const toggle = (key, label, sub) => '<div class="rowbtn static"><span class="lbl">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><button class="sw ' + (state.settings[key] ? 'on' : '') + '" data-act="toggle" data-k="' + key + '" role="switch" aria-checked="' + !!state.settings[key] + '"><i></i></button></div>';

// ---------- transactions ----------
export function txRow(t) {
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '';
  const sub = (t.type === 'transfer' ? accountName(t.accountId) + ' ← ' + accountName(t.toAccountId) : (t.bank ? bankName(t.bank) + ' · ' : '') + t.category + ' · ' + accountName(t.accountId)) + ' · ' + relDay(t.date) + ' ' + timeStr(t.date);
  const lead = t.bank ? '<span class="bkwrap">' + bankIcon(t.bank, 38) + '<em class="dir ' + t.type + '">' + (t.type === 'income' ? '↑' : t.type === 'expense' ? '↓' : '⇄') + '</em></span>' : '<span class="tico ' + t.type + '">' + ic(t.type === 'income' ? 'up' : t.type === 'expense' ? 'down' : 'swap', 18) + '</span>';
  return '<button class="tx" data-act="editTx" data-id="' + t.id + '">' + lead + '<span class="tmid"><b>' + esc(t.title) + '</b><small>' + esc(sub) + '</small></span><span class="amt ' + t.type + '">' + sign + hide(t.amount) + '</span></button>';
}
const sorted = () => state.transactions.slice().sort((a, b) => new Date(b.date) - new Date(a.date));

function updateCard(full) {
  const i = state.update.info; if (!i) return '';
  if (!full && state.update.dismissed === i.version) return '';
  const notes = i.notes ? '<div class="notes">' + esc(i.notes) + '</div>' : '';
  return '<div class="card glass upd"><div class="updh"><span class="ico big">' + ic('download', 22) + '</span><div><b>نسخه ' + d2(i.version) + ' آماده است</b><small>' + (i.size ? d2((i.size / 1048576).toFixed(1)) + ' مگابایت · ' : '') + 'نسخه فعلی ' + d2(APP_VERSION) + '</small></div></div><h5>تغییرات جدید</h5>' + notes + '<div class="updprog" id="updProg" hidden><div class="bar"><span id="updBar" style="width:0%"></span></div><small class="muted" id="updTxt"></small></div><div class="row2"><button class="btn" id="updBtn" data-act="doUpdate">بروزرسانی</button>' + (full ? '' : '<button class="btn ghost" data-act="dismissUpdate">بعداً</button>') + '</div></div>';
}
function clipBanner() {
  const c = env.clip; if (!c) return '';
  return '<div class="card glass ann">' + (c.p.bank ? bankIcon(c.p.bank, 40) : '') + '<div class="grow"><b>پیامک بانکی در کلیپ‌بورد' + (c.p.bank ? ' — ' + esc(bankName(c.p.bank)) : '') + '</b><p>' + (c.p.type === 'income' ? 'دخل' : 'خرج') + ' ' + money(c.p.amount) + ' — ثبت شود؟</p></div><button class="chip on" data-act="clipAdd">ثبت</button><button class="chip" data-act="clipDismiss">نه</button></div>';
}
function announce() {
  const a = state.remote.announcement; if (!a || !a.id || state.remote.dismissedAnnouncement === a.id) return '';
  return '<div class="card glass ann"><div><b>' + esc(a.title || 'اطلاعیه') + '</b><p>' + esc(a.body || '') + '</p></div><button class="iconbtn sm" data-act="dismissAnn">' + ic('x', 16) + '</button></div>';
}

export const VIEWS = {
  home() {
    const m = monthTotals(new Date()), k = jmonthKey(new Date());
    const budget = state.budgets.filter(b => b.month === k).reduce((s, b) => s + b.amount, 0);
    const used = state.transactions.filter(t => t.type === 'expense' && jmonthKey(t.date) === k).reduce((s, t) => s + t.amount, 0);
    const p = budget ? Math.min(100, used / budget * 100) : 0;
    const h = new Date().getHours(), greet = h < 5 ? 'شب بخیر' : h < 12 ? 'صبح بخیر' : h < 17 ? 'روز بخیر' : h < 20 ? 'عصر بخیر' : 'شب بخیر';
    const mk = state.market.items, usd = val(mk.usd), coin = val(mk.newCoin);
    const newSms = smsSupported && state.sms.pending ? state.sms.pending : 0;
    return '<div class="page"><div class="top home"><button class="avatarbtn" data-act="go" data-to="profile">' + avatarHtml('') + '</button><div class="grow"><h2>' + esc(state.profile.name || 'کاربر کیف‌نت') + '</h2></div><button class="iconbtn" data-act="themeToggle" aria-label="تم روشن/تاریک">' + ic(document.documentElement.getAttribute('data-theme') === 'dark' ? 'sun' : 'moon', 20) + '</button><button class="iconbtn" data-act="toggle" data-k="hideBalance" aria-label="پنهان‌سازی مبالغ">' + ic(state.settings.hideBalance ? 'eyeoff' : 'eye', 20) + '</button></div>' +
      updateCard(false) + announce() + clipBanner() + debtBanner() +
      '<div class="hero"><small>موجودی کل</small><div class="big">' + hide(totalBalance()) + '</div><div class="hrow"><div><span class="dot in"></span><small>دخل این ماه</small><b>' + hide(m.income) + '</b></div><div><span class="dot out"></span><small>خرج این ماه</small><b>' + hide(m.expense) + '</b></div></div><div class="hdate">' + jlong(new Date()) + '</div></div>' +
      '<div class="quick"><button data-act="newTx" data-type="expense"><span>' + ic('down', 22) + '</span>خرج</button><button data-act="newTx" data-type="income"><span>' + ic('up', 22) + '</span>دخل</button><button data-act="newTx" data-type="transfer"><span>' + ic('swap', 22) + '</span>انتقال</button><button data-act="go" data-to="sms"><span>' + ic('sms', 22) + (newSms ? '<em>' + d2(newSms) + '</em>' : '') + '</span>پیامک</button></div>' +
      '<div class="card glass" data-act="go" data-to="budgets"><div class="between"><b>بودجه این ماه</b><small>' + (budget ? pct(p) : 'تعریف نشده') + '</small></div><div class="bar"><span style="width:' + p + '%"' + (p >= 90 ? ' class="warn"' : '') + '></span></div><small class="muted">' + (budget ? 'مصرف ' + money(used) + ' از ' + money(budget) : 'برای کنترل خرج، بودجه بسازید') + '</small></div>' +
      (usd || coin ? '<div class="card glass mini" data-act="go" data-to="market"><div class="between"><b>بازار</b><small class="muted">' + ic('trend', 16) + ' نبض بازار</small></div><div class="between"><span>دلار آمریکا</span><b>' + money(usd) + '</b></div><div class="between"><span>سکه امامی</span><b>' + money(coin) + '</b></div></div>' : '') +
      '<div class="sec"><b>آخرین تراکنش‌ها</b><button class="link" data-act="tab" data-to="tx">همه</button></div>' +
      (state.transactions.length ? '<div class="card glass list">' + sorted().slice(0, 6).map(txRow).join('') + '</div>' : empty('wallet', 'هنوز تراکنشی ثبت نشده. از دکمه + شروع کنید.')) + '</div>';
  },
  tx() {
    const f = cur().params.filter || 'all', q = (cur().params.q || '').trim();
    let list = sorted().filter(t => f === 'all' || t.type === f);
    if (q) list = list.filter(t => (t.title + ' ' + t.category + ' ' + t.note).indexOf(q) > -1);
    let html = '', last = '';
    list.forEach(t => { const d = relDay(t.date); if (d !== last) { html += '<div class="day">' + esc(d) + '</div>'; last = d; } html += txRow(t); });
    const chips = [['all', 'همه'], ['expense', 'خرج'], ['income', 'دخل'], ['transfer', 'انتقال']].map(c => '<button class="chip ' + (f === c[0] ? 'on' : '') + '" data-act="txFilter" data-f="' + c[0] + '">' + c[1] + '</button>').join('');
    return '<div class="page"><div class="top"><h2>تراکنش‌ها</h2></div><div class="search glass">' + ic('search', 18) + '<input id="txq" placeholder="جستجو در عنوان، دسته، یادداشت" value="' + esc(q) + '"></div><div class="chips">' + chips + '</div>' + (list.length ? '<div class="card glass list">' + html + '</div>' : empty('list', 'تراکنشی پیدا نشد')) + '</div>';
  },
  reports() {
    const m = monthTotals(new Date()), months = [];
    for (let i = 0; i < 6; i++) { const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() - i); months.push(Object.assign({ d }, monthTotals(d))); }
    const mx = Math.max.apply(null, months.map(x => Math.max(x.income, x.expense)).concat([1]));
    const cats = {}; const k = jmonthKey(new Date());
    state.transactions.filter(t => t.type === 'expense' && jmonthKey(t.date) === k).forEach(t => { cats[t.category] = (cats[t.category] || 0) + t.amount; });
    const ce = Object.keys(cats).map(c => [c, cats[c]]).sort((a, b) => b[1] - a[1]), cm = ce.length ? ce[0][1] : 1;
    const inc = {}, banks = {};
    state.transactions.filter(t => t.type !== 'transfer' && jmonthKey(t.date) === k).forEach(t => { if (t.type === 'income') inc[t.category] = (inc[t.category] || 0) + t.amount; const b = banks[t.bank || ''] || (banks[t.bank || ''] = { income: 0, expense: 0 }); b[t.type] += t.amount; });
    const ci = Object.keys(inc).map(c => [c, inc[c]]).sort((a, b) => b[1] - a[1]), cim = ci.length ? ci[0][1] : 1;
    const bl = Object.keys(banks).filter(b => b).map(b => [b, banks[b]]).sort((a, b) => (b[1].income + b[1].expense) - (a[1].income + a[1].expense));
    return '<div class="page"><div class="top"><h2>گزارش‌ها</h2><span class="grow"></span><button class="iconbtn" data-act="exportSheet" aria-label="خروجی گزارش">' + ic('download', 20) + '</button></div>' +
      '<div class="stats"><div class="card glass"><small>دخل ماه</small><b class="in">' + hide(m.income) + '</b></div><div class="card glass"><small>خرج ماه</small><b class="out">' + hide(m.expense) + '</b></div><div class="card glass"><small>مانده ماه</small><b>' + hide(m.income - m.expense) + '</b></div></div>' +
      '<div class="card glass"><div class="between"><b>روند ۶ ماه اخیر</b><small class="legend"><i class="in"></i>دخل <i class="out"></i>خرج</small></div>' + months.slice().reverse().map(x => '<div class="mrow"><span>' + esc(JMONTHS[+jmonthKey(x.d).split('-')[1] - 1]) + '</span><div><div class="bar in"><span style="width:' + x.income / mx * 100 + '%"></span></div><div class="bar out"><span style="width:' + x.expense / mx * 100 + '%"></span></div></div></div>').join('') + '</div>' +
      '<div class="card glass"><b>خرج بر اساس دسته (' + jmonthLabel(new Date()) + ')</b>' + (ce.length ? ce.slice(0, 8).map(c => '<div class="crow"><div class="between"><span>' + esc(c[0]) + '</span><b>' + hide(c[1]) + '</b></div><div class="bar"><span style="width:' + c[1] / cm * 100 + '%"></span></div></div>').join('') : '<p class="muted">برای این ماه خرجی ثبت نشده</p>') + '</div>' +
      '<div class="card glass"><b>دخل بر اساس دسته (' + jmonthLabel(new Date()) + ')</b>' + (ci.length ? ci.slice(0, 8).map(c => '<div class="crow"><div class="between"><span>' + esc(c[0]) + '</span><b class="in">' + hide(c[1]) + '</b></div><div class="bar in"><span style="width:' + c[1] / cim * 100 + '%"></span></div></div>').join('') : '<p class="muted">برای این ماه دخلی ثبت نشده</p>') + '</div>' +
      (bl.length ? '<div class="card glass"><b>بر اساس بانک (' + jmonthLabel(new Date()) + ')</b>' + bl.map(b => '<div class="crow bkrow">' + bankIcon(b[0], 30) + '<div class="grow"><div class="between"><span>' + esc(bankName(b[0]) || 'بدون بانک') + '</span><small><span class="in">' + hide(b[1].income) + '</span> · <span class="out">' + hide(b[1].expense) + '</span></small></div></div></div>').join('') + '</div>' : '') + '</div>';
  },
  more() {
    const ver = state.update.info ? 'بروزرسانی موجود است' : '';
    return '<div class="page"><div class="top"><h2>بیشتر</h2></div><button class="profilecard glass" data-act="go" data-to="profile">' + avatarHtml('lg') + '<span><b>' + esc(state.profile.name || 'کاربر کیف‌نت') + '</b><small>' + esc(state.profile.phone || 'مشاهده و ویرایش پروفایل') + '</small></span>' + ic('chev', 16, 'flip') + '</button>' +
      '<div class="card glass list">' + rowBtn('trend', 'بازار و نبض قیمت', 'go', 'سکه، طلا و ارز', ' data-to="market"') + rowBtn('card', 'حساب‌ها و کارت‌ها', 'go', '', ' data-to="accounts"') + rowBtn('coin', 'بدهی‌های اعتباری', 'go', 'دیجی‌پی، اسنپ‌پی، ترب‌پی', ' data-to="debts"') + rowBtn('target', 'بودجه', 'go', '', ' data-to="budgets"') + rowBtn('clock', 'چک و قسط', 'go', '', ' data-to="obligations"') + rowBtn('sms', 'پیامک‌های بانکی', 'go', smsSupported ? 'ثبت خودکار از صندوق پیامک' : 'چسباندن متن پیامک', ' data-to="sms"') + rowBtn('note', 'یادداشت‌ها', 'go', '', ' data-to="notes"') + '</div>' +
      '<div class="card glass list">' + rowBtn('headset', 'پشتیبانی', 'go', supportUnread() ? d2(supportUnread()) + ' پاسخ جدید' : 'گفتگو و تماس با پشتیبانی', ' data-to="support"') + rowBtn('list', 'تاریخچه و نسخه‌ها', 'go', 'تغییرات هر نسخه', ' data-to="history"') + '</div>' +
      '<div class="card glass list">' + rowBtn('settings', 'تنظیمات', 'go', 'ظاهر، امنیت، اعلان‌ها، داده', ' data-to="settings"') + rowBtn('info', 'درباره و بروزرسانی', 'go', ver || 'نسخه ' + d2(APP_VERSION), ' data-to="about"') + '</div></div>';
  },
  market() {
    const p = cur().params, per = p.per || 'live', key = p.key || 'usd';
    const rows = MARKET_ROWS.filter(r => state.market.items[r[0]]).map(r => {
      const v = val(state.market.items[r[0]]), pv = val((state.market.day || {})[r[0]]) || val((state.market.prev || {})[r[0]]), ch = pv ? (v - pv) / pv * 100 : 0;
      return '<div class="mk"><span>' + r[1] + '</span><span><b>' + money(v) + '</b>' + (ch ? '<em class="' + (ch > 0 ? 'in' : 'out') + '">' + (ch > 0 ? '▲' : '▼') + d2(Math.abs(ch).toFixed(1)) + '٪</em>' : '') + '</span></div>';
    }).join('');
    const span = { live: 6 * 3600000, week: 7 * 86400000, month: 30 * 86400000, year: 366 * 86400000 }[per], from = Date.now() - span;
    const pts = (state.market.history || []).filter(x => x.t >= from && x[key]);
    let svg = '<p class="muted c">برای رسم نمودار، چند بار بازار را بروزرسانی کنید</p>';
    if (pts.length > 1) {
      const ys = pts.map(x => x[key]), mn = Math.min.apply(null, ys), mxv = Math.max.apply(null, ys), t0 = pts[0].t, t1 = pts[pts.length - 1].t;
      const X = t => 6 + (t - t0) / Math.max(1, t1 - t0) * 288, Y = v => 84 - (v - mn) / Math.max(1, mxv - mn) * 70;
      const d = pts.map((x, i) => (i ? 'L' : 'M') + X(x.t).toFixed(1) + ' ' + Y(x[key]).toFixed(1)).join('');
      svg = '<svg viewBox="0 0 300 96" class="spark"><path d="' + d + 'L294 96L6 96Z" class="fill"/><path d="' + d + '" class="line"/></svg><div class="between"><small>کمترین ' + money(mn) + '</small><small>بیشترین ' + money(mxv) + '</small></div>';
    }
    const mkc = [['usd', 'دلار'], ['newCoin', 'سکه'], ['gold24', 'طلا ۲۴']].map(c => '<button class="chip ' + (key === c[0] ? 'on' : '') + '" data-act="mkSet" data-key="' + c[0] + '" data-per="' + per + '">' + c[1] + '</button>').join('');
    const pc = [['live', 'لحظه‌ای'], ['week', 'هفته'], ['month', 'ماه'], ['year', 'سال']].map(c => '<button class="chip ' + (per === c[0] ? 'on' : '') + '" data-act="mkSet" data-key="' + key + '" data-per="' + c[0] + '">' + c[1] + '</button>').join('');
    return page('بازار', '<div class="card glass"><div class="chips">' + mkc + '</div>' + svg + '<div class="chips">' + pc + '</div></div><div class="card glass list mkl">' + (rows || '<p class="muted c">هنوز نرخی دریافت نشده</p>') + '</div><button class="btn" data-act="mkRefresh">' + ic('refresh', 18) + ' بروزرسانی نرخ‌ها</button><p class="muted c small">' + (state.market.updated ? 'آخرین بروزرسانی: ' + jshort(state.market.updated) + ' ' + timeStr(state.market.updated) : '') + ' · منبع: ' + esc(state.market.source || '—') + ' (بازار آزاد). درصد تغییر نسبت به روز قبل است.</p>');
  },
  accounts() {
    return page('حساب‌ها', (state.accounts.map(a => '<button class="card glass acc" data-act="editAcc" data-id="' + a.id + '">' + (a.bank ? bankIcon(a.bank, 46) : '<span class="ico big">' + ic(a.type === 'کیف پول' ? 'wallet' : 'card', 22) + '</span>') + '<span class="grow"><b>' + esc(a.name) + '</b><small>' + esc(a.type) + (a.card ? ' · ' + esc(a.card) : '') + '</small></span><b>' + hide(accountBalance(a)) + '</b></button>').join('')) + '<button class="btn" data-act="newAcc">' + ic('plus', 18) + ' حساب جدید</button>');
  },
  budgets() {
    const k = jmonthKey(new Date());
    const list = state.budgets.filter(b => b.month === k).map(b => {
      const spent = state.transactions.filter(t => t.type === 'expense' && t.accountId === b.accountId && jmonthKey(t.date) === b.month && (!b.category || t.category === b.category)).reduce((s, t) => s + t.amount, 0);
      const p = b.amount ? Math.min(100, spent / b.amount * 100) : 0;
      return '<div class="card glass"><div class="between"><div><b>' + esc(b.category || 'کل هزینه‌ها') + '</b><small class="muted" style="display:block">' + esc(accountName(b.accountId)) + '</small></div><b>' + money(b.amount) + '</b></div><div class="bar"><span style="width:' + p + '%"' + (p >= 90 ? ' class="warn"' : '') + '></span></div><div class="between"><small class="muted">مصرف ' + money(spent) + ' (' + pct(p) + ')</small><button class="chip danger" data-act="delBudget" data-id="' + b.id + '">حذف</button></div></div>';
    }).join('');
    return page('بودجه ' + jmonthLabel(new Date()), (list || empty('target', 'برای این ماه بودجه‌ای ثبت نشده')) + '<button class="btn" data-act="newBudget">' + ic('plus', 18) + ' بودجه جدید</button>');
  },
  obligations() {
    const list = state.obligations.slice().sort((a, b) => a.due.localeCompare(b.due)).map(o => {
      const days = Math.ceil((new Date(o.due + 'T12:00:00') - Date.now()) / 86400000);
      const st = o.done ? 'پرداخت شد' : days < 0 ? d2(-days) + ' روز گذشته' : days === 0 ? 'امروز' : d2(days) + ' روز مانده';
      return '<div class="card glass ob ' + (o.done ? 'done' : days < 0 ? 'late' : '') + '"><div class="between"><div><b>' + esc(o.title) + '</b><small class="muted" style="display:block">' + esc(o.kind) + ' · ' + jshort(new Date(o.due + 'T12:00:00')) + ' · ' + st + '</small></div><b>' + money(o.amount) + '</b></div><div class="row2"><button class="chip" data-act="obDone" data-id="' + o.id + '">' + (o.done ? 'برگشت' : 'پرداخت شد') + '</button><button class="chip danger" data-act="obDel" data-id="' + o.id + '">حذف</button></div></div>';
    }).join('');
    return page('چک و قسط', (list || empty('clock', 'موردی ثبت نشده')) + '<button class="btn" data-act="newOb">' + ic('plus', 18) + ' ثبت مورد جدید</button>');
  },
  notes() { return page('یادداشت‌ها', '<textarea id="notesInput" class="notes-area glass" placeholder="هر چیزی که باید یادتان بماند…">' + esc(state.notes) + '</textarea>'); },
  sms() {
    const c = cur().params, items = c.items;
    let body = '';
    if (smsSupported) {
      body = '<div class="card glass"><p class="muted" style="line-height:1.9">پیامک‌های بانکی صندوق گوشی خوانده و تراکنش‌های تشخیص‌داده‌شده نمایش داده می‌شود. هر مورد را با دکمه‌ی «افزودن» ثبت کنید. پیامک‌ها از گوشی خارج نمی‌شوند.</p><button class="btn" data-act="smsScan">' + ic('sms', 18) + ' خواندن پیامک‌ها</button></div>';
      if (items) body += items.length ? '<div class="between pad"><b>' + d2(items.length) + ' تراکنش جدید</b><button class="chip on" data-act="smsAll">افزودن همه</button></div><div class="card glass list">' + items.map((m, i) => '<div class="smsrow"><span class="tico ' + m.p.type + '">' + ic(m.p.type === 'income' ? 'up' : 'down', 18) + '</span><span class="tmid"><b>' + esc(m.p.title) + '</b><small>' + jshort(m.date) + ' ' + timeStr(m.date) + (m.p.balance ? ' · مانده ' + money(m.p.balance) : '') + '</small></span><span class="amt ' + m.p.type + '">' + money(m.p.amount) + '</span><button class="chip on" data-act="smsAdd" data-i="' + i + '">افزودن</button></div>').join('') + '</div>' : empty('check', 'پیامک جدیدی برای ثبت نیست');
    } else {
      body = '<div class="card glass"><p class="muted" style="line-height:1.9">خواندن خودکار پیامک در این نسخه فعال نیست (iOS اجازه نمی‌دهد و در اندروید برای عبور از هشدار Play Protect غیرفعال شده). متن پیامک بانکی را اینجا بچسبانید یا کپی‌کنید تا تراکنش ثبت شود.</p></div>';
    }
    body += '<div class="card glass"><b>ثبت از متن پیامک</b><p class="muted small" style="line-height:1.9;margin:6px 0">در برنامه‌ی پیامک، پیام بانک را نگه دارید ← «کپی». بعد اینجا «چسباندن» را بزنید (یا داخل کادر نگه دارید و Paste کنید). هیچ مجوزی لازم نیست.</p><textarea id="smsPaste" rows="4" placeholder="متن پیامک بانکی…"></textarea><div class="row2"><button class="btn" data-act="smsParse">ثبت از متن</button><button class="btn ghost" data-act="smsClip">' + ic('paste', 18) + ' چسباندن</button></div></div>';
    return page('پیامک بانکی', body);
  },
  profile() {
    return page('پروفایل', '<form class="form card glass" data-form="profile"><div class="avwrap">' + avatarHtml('xl') + '<div class="row2 photoRow"><button type="button" class="chip on" data-act="pickPhoto">' + (state.profile.photo ? 'تغییر عکس' : 'انتخاب عکس') + '</button>' + (state.profile.photo ? '<button type="button" class="chip danger" data-act="delPhoto">حذف عکس</button>' : '') + '</div><input type="file" id="photoFile" accept="image/*" hidden></div>' + field('نام', '<input name="name" value="' + esc(state.profile.name) + '" maxlength="40">') + field('شماره موبایل (اختیاری)', '<input name="phone" inputmode="tel" value="' + esc(state.profile.phone) + '" dir="ltr" maxlength="15">') + '<button class="btn">ذخیره</button></form><div class="card glass list"><div class="kv"><span>نام کاربری</span><b dir="ltr">' + esc(state.profile.username || '—') + '</b></div><div class="kv"><span>عضویت از</span><b>' + jshort(state.profile.createdAt) + '</b></div><div class="kv"><span>تراکنش ثبت‌شده</span><b>' + num(state.transactions.length) + '</b></div></div>');
  },
  settings() {
    const s = state.settings, hasPin = !!state.security.pinHash;
    const sw = (arr, key, cur) => '<div class="seg">' + arr.map(a => '<button class="' + (cur === a[0] ? 'on' : '') + '" data-act="setPref" data-k="' + key + '" data-v="' + a[0] + '">' + a[1] + '</button>').join('') + '</div>';
    return page('تنظیمات',
      '<h5 class="sh">ظاهر</h5><div class="card glass"><div class="fld"><span>حالت نمایش</span>' + sw([['system', 'خودکار'], ['light', 'روشن'], ['dark', 'تیره']], 'mode', s.mode) + '</div><div class="fld"><span>رنگ برنامه</span><div class="swatches">' + THEMES.map(t => '<button class="swatch ' + (s.theme === t[1] ? 'on' : '') + '" style="background:' + t[1] + '" data-act="setPref" data-k="theme" data-v="' + t[1] + '" aria-label="' + t[0] + '"></button>').join('') + '</div></div><div class="fld"><span>واحد پول</span>' + sw([['rial', 'ریال'], ['toman', 'تومان']], 'unit', s.unit) + '</div><div class="fld"><span>ارقام</span>' + sw([['fa', '۱۲۳'], ['en', '123']], 'digits', s.digits) + '</div></div>' +
      '<h5 class="sh">امنیت و حریم خصوصی</h5><div class="card glass list">' + toggle('hideBalance', 'پنهان‌کردن مبالغ', 'مبالغ با ستاره نمایش داده می‌شود') + rowBtn('lock', hasPin ? 'تغییر رمز ورود' : 'تنظیم رمز ورود', 'pinSet', hasPin ? 'برنامه با رمز قفل است' : 'قفل برنامه غیرفعال است') + (hasPin && isNative ? '<div class="rowbtn static"><span class="lbl">ورود با اثر انگشت / چهره<small>' + (env.bio ? 'آماده' : 'در دسترس نیست: ' + esc(env.bioReason || '—')) + '</small></span><button class="sw ' + (state.security.biometric ? 'on' : '') + '" data-act="bioToggle" role="switch"><i></i></button></div>' : '') + rowBtn('key', 'تغییر رمز عبور حساب', 'pwChange', '@' + (state.profile.username || '—')) + (hasPin ? '<div class="rowbtn static"><span class="lbl">قفل خودکار</span><div class="seg sm">' + [[0, 'فوری'], [60, '۱ دقیقه'], [300, '۵ دقیقه']].map(a => '<button class="' + (state.security.lockAfter === a[0] ? 'on' : '') + '" data-act="lockAfter" data-v="' + a[0] + '">' + a[1] + '</button>').join('') + '</div></div>' + rowBtn('x', 'حذف رمز ورود', 'pinOff') : '') + '</div>' +
      '<h5 class="sh">اعلان‌ها و بروزرسانی</h5><div class="card glass list">' + toggle('autoUpdate', 'بررسی خودکار بروزرسانی', 'هنگام باز شدن برنامه') + toggle('notify', 'اعلان بروزرسانی', 'وقتی نسخه جدید آماده شد') + toggle('reminder', 'یادآور روزانه ساعت ۰۰:۰۰', 'یادآوری ثبت دخل و خرج هر شب') + (isNative ? rowBtn('bell', 'آزمایش یادآور (۱ دقیقه بعد)', 'reminderTest', 'برای اطمینان از رسیدن اعلان') + rowBtn('info', 'اگر یادآور نیامد…', 'reminderHelp', 'تنظیمات لازم گوشی (شیائومی و غیره)') : '') + (smsSupported ? toggle('smsAuto', 'بررسی پیامک بانکی', 'نمایش تعداد پیامک‌های جدید در خانه') : '') + '</div>' +
      '<h5 class="sh">داده‌ها</h5><div class="card glass list">' + rowBtn('download', 'پشتیبان‌گیری (JSON)', 'backup') + rowBtn('upload', 'بازیابی از پشتیبان', 'restore') + rowBtn('list', 'خروجی PDF / اکسل / CSV', 'exportSheet') + rowBtn('trash', 'پاک‌کردن همه‌ی داده‌ها', 'resetAll') + '</div><input type="file" id="restoreFile" accept=".json,application/json" hidden>');
  },
  about() {
    const i = state.update.info;
    return page('درباره کیف‌نت', '<div class="aboutlogo"><img class="logo l" src="logo-light.png" alt="کیف‌نت"><img class="logo d" src="logo-dark.png" alt=""><button class="ver" data-act="verTap">نسخه ' + d2(APP_VERSION) + '</button><small class="muted">' + (platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : 'Web') + '</small></div>' + (i ? updateCard(true) : '<div class="card glass c"><span class="ico big ok">' + ic('check', 22) + '</span><p>' + (state.update.lastCheck ? 'برنامه به‌روز است' : 'هنوز بررسی نشده') + '</p></div>') + '<button class="btn ' + (i ? 'ghost' : '') + '" data-act="checkUpd">' + ic('refresh', 18) + ' بررسی بروزرسانی</button>' + (repoReady() ? '' : '<p class="muted c small">آدرس ریپوی گیت‌هاب در config.js تنظیم نشده است.</p>'));
  },
  admin() { return page('مدیریت', adminView(cur().params.tab)); }
};
export const TITLES = {};
