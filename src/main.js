// src/main.js
import { loadState, state, save, saveNow, log, normalize, replaceState, applyCfg, accountName } from './store.js';
import { toRial, fromRial, uid, d2, jshort, cfg, JMONTHS, jmonthKey, toEn } from './util.js';
import { $, $$, ic, esc, field, selectOpts, readAmount, dateFields, readDate, openSheet, closeSheet, toast, confirmSheet, bindSheet, sheetOpen } from './ui.js';
import { nav, cur, go, tab, back, rerender } from './nav.js';
import { VIEWS } from './views.js';
import { CATS, APP_VERSION } from './config.js';
import { hashSecret, randomHex, safeEqual } from './sha.js';
import { adminActions, openAdminLogin } from './admin.js';
import { refreshMarket } from './market.js';
import { checkUpdate, updateTarget, fetchRemoteConfig } from './updater.js';
import { notify, openUrl, readSms, smsSupported, onBack, onResume, onPause, exitApp, saveFile, askNotifyPermission } from './native.js';
import { parseBankSms, smsKey } from './sms.js';

const PIN_ROUNDS = 5000;
const TABS = ['home', 'tx', 'reports', 'more'];
let lastPause = 0, locked = false, adminOpen = false;

// ---------- theme ----------
function applyTheme() {
  const s = state.settings, r = document.documentElement;
  r.style.setProperty('--brand', s.theme);
  const dark = s.mode === 'dark' || (s.mode === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  r.setAttribute('data-theme', dark ? 'dark' : 'light');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#070d1c' : '#eef3fb';
}

// ---------- render ----------
function render() {
  const c = cur(), v = $('#view'), top = v.scrollTop;
  const fn = VIEWS[c.name] || VIEWS.home;
  v.innerHTML = fn();
  v.scrollTop = c.keepScroll ? top : 0;
  const isTab = TABS.indexOf(c.name) > -1 && nav.stack.length === 1;
  $('#nav').classList.toggle('hidden', !isTab);
  $$('#nav [data-to]').forEach(b => b.classList.toggle('on', b.dataset.to === c.name));
}
nav.renderer = render;

// ---------- gate (onboarding + lock) ----------
function dots(n) { let s = ''; for (let i = 0; i < 4; i++) s += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return s; }
function keypad(title, sub, done, extra) {
  const g = $('#gate'); let pin = '';
  const paint = (shake) => {
    g.innerHTML = '<div class="gatebox glass"><img class="logo l" src="mark-light.png" alt=""><img class="logo d" src="mark-dark.png" alt=""><h3>' + esc(title) + '</h3><p class="muted">' + esc(sub) + '</p><div class="dots ' + (shake ? 'shake' : '') + '">' + dots(pin.length) + '</div><div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map(k => k === '' ? '<span></span>' : '<button data-k="' + k + '">' + (k === 'x' ? ic('chev', 20) : d2(k)) + '</button>').join('') + '</div>' + (extra || '') + '</div>';
    $$('.pad button', g).forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      if (k === 'x') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k;
      paint(false);
      if (pin.length === 4) setTimeout(() => { const p = pin; pin = ''; done(p, () => paint(true)); }, 120);
    }));
    const sk = $('#skipPin', g); if (sk) sk.addEventListener('click', () => done(null));
  };
  g.classList.add('open'); paint(false);
}
function closeGate() { $('#gate').classList.remove('open'); $('#gate').innerHTML = ''; locked = false; }
function showLock() {
  if (!state.security.pinHash || locked) return; locked = true;
  const sec = state.security;
  keypad('رمز ورود را وارد کنید', 'کیف‌نت قفل است', (pin, fail) => {
    if (sec.lockUntil > Date.now()) { toast('چند ثانیه صبر کنید'); return fail(); }
    if (safeEqual(hashSecret(pin, sec.pinSalt, PIN_ROUNDS), sec.pinHash)) { sec.fails = 0; save(); closeGate(); }
    else { sec.fails++; if (sec.fails >= 5) { sec.lockUntil = Date.now() + 30000; sec.fails = 0; } save(); toast('رمز نادرست است'); fail(); }
  }, '<button class="link" id="forgotPin">رمز را فراموش کرده‌ام</button>');
  const f = $('#forgotPin'); if (f) f.addEventListener('click', () => confirmSheet('فراموشی رمز', 'برای حفظ امنیت، تنها راه بازیابی پاک‌کردن همه‌ی داده‌های این دستگاه است (می‌توانید بعد از آن از فایل پشتیبان بازیابی کنید). ادامه می‌دهید؟', 'پاک‌کردن و ادامه', () => { replaceState({}); location.reload(); }, true));
}
function onboarding() {
  const g = $('#gate'); g.classList.add('open');
  g.innerHTML = '<form class="gatebox glass form" id="obForm"><img class="logo l big" src="logo-light.png" alt="کیف‌نت"><img class="logo d big" src="logo-dark.png" alt=""><h3>به کیف‌نت خوش آمدید</h3><p class="muted">مدیریت هوشمند دخل و خرج، ساده و امن</p>' + field('نام شما', '<input name="name" required maxlength="40" autocomplete="off" placeholder="مثلاً علی">') + '<button class="btn">ادامه</button><small class="muted c">اطلاعات شما فقط روی همین دستگاه ذخیره می‌شود</small></form>';
  $('#obForm').addEventListener('submit', e => {
    e.preventDefault(); const name = new FormData(e.target).get('name').toString().trim(); if (!name) return;
    state.profile.name = name; state.profile.onboarded = true; save();
    createPin(() => { closeGate(); boot2(); });
  });
}
function createPin(after, isChange) {
  let first = null;
  const step = () => keypad(first ? 'تکرار رمز' : 'رمز ورود ۴ رقمی', first ? 'رمز را دوباره وارد کنید' : 'برای قفل برنامه یک رمز انتخاب کنید', (pin, fail) => {
    if (pin === null) { state.profile.onboarded = true; save(); return after(); }
    if (!first) { first = pin; return step(); }
    if (pin !== first) { first = null; toast('رمزها یکسان نبود'); return step(); }
    const salt = randomHex(12); state.security.pinSalt = salt; state.security.pinHash = hashSecret(pin, salt, PIN_ROUNDS); save(); toast('رمز ورود ذخیره شد'); after();
  }, isChange ? '' : '<button class="link" id="skipPin">فعلاً نه</button>');
  step();
}

// ---------- forms ----------
function txForm(type, t) {
  t = t || { type: type, amount: 0, title: '', category: 'خوراکی', accountId: state.accounts[0].id, toAccountId: (state.accounts[1] || state.accounts[0]).id, note: '', date: new Date().toISOString() };
  const accs = state.accounts.map(a => [a.id, a.name]);
  const tr = t.type === 'transfer';
  const html = '<form class="form"><div class="seg"><button type="button" class="' + (t.type === 'expense' ? 'on' : '') + '" data-act="txType" data-v="expense">خرج</button><button type="button" class="' + (t.type === 'income' ? 'on' : '') + '" data-act="txType" data-v="income">دخل</button><button type="button" class="' + (t.type === 'transfer' ? 'on' : '') + '" data-act="txType" data-v="transfer">انتقال</button></div><input type="hidden" name="type" value="' + t.type + '">' +
    field('مبلغ (' + (cfg.unit === 'toman' ? 'تومان' : 'ریال') + ')', '<input name="amount" inputmode="numeric" autocomplete="off" value="' + (t.amount ? fromRial(t.amount) : '') + '" required>') +
    '<div data-hide="transfer">' + field('عنوان', '<input name="title" value="' + esc(t.title) + '" maxlength="60" placeholder="مثلاً ناهار">') + field('دسته', '<select name="category">' + selectOpts(CATS, t.category) + '</select>') + '</div>' +
    field(tr ? 'از حساب' : 'حساب', '<select name="accountId">' + selectOpts(accs, t.accountId) + '</select>') + '<div data-show="transfer">' + field('به حساب', '<select name="toAccountId">' + selectOpts(accs, t.toAccountId) + '</select>') + '</div>' +
    field('تاریخ و ساعت', dateFields('dt', t.date, true)) + field('یادداشت', '<input name="note" value="' + esc(t.note) + '" maxlength="120">') +
    '<div class="row2">' + (t.id ? '<button type="button" class="btn danger" data-act="delTx" data-id="' + t.id + '">حذف</button>' : '') + '<button class="btn">' + (t.id ? 'ذخیره' : 'ثبت') + '</button></div></form>';
  openSheet(t.id ? 'ویرایش تراکنش' : 'تراکنش جدید', html, (f, fd) => {
    const type = fd.get('type'), amount = toRial(readAmount(fd.get('amount')));
    if (!amount) return toast('مبلغ را وارد کنید');
    if (type === 'transfer' && fd.get('accountId') === fd.get('toAccountId')) return toast('حساب مبدأ و مقصد یکی است');
    const rec = { id: t.id || uid(), type: type, amount: amount, title: (fd.get('title') || '').toString().trim() || (type === 'transfer' ? 'انتقال' : 'بدون عنوان'), category: type === 'transfer' ? 'انتقال' : fd.get('category'), accountId: fd.get('accountId'), toAccountId: type === 'transfer' ? fd.get('toAccountId') : '', note: (fd.get('note') || '').toString(), date: readDate(fd, 'dt', true).toISOString(), src: t.src || '' };
    if (t.id) state.transactions[state.transactions.findIndex(x => x.id === t.id)] = rec; else state.transactions.push(rec);
    save(); closeSheet(); rerender(); toast('ثبت شد');
  });
  syncTxType();
}
function syncTxType() { const f = $('#sheetBody form'); if (!f) return; const t = f.elements.type.value; $$('[data-hide]', f).forEach(e => e.style.display = t === 'transfer' ? 'none' : ''); $$('[data-show]', f).forEach(e => e.style.display = t === 'transfer' ? '' : 'none'); }

function accForm(a) {
  a = a || { name: '', type: 'کیف پول', balance: 0, card: '' };
  openSheet(a.id ? 'ویرایش حساب' : 'حساب جدید', '<form class="form">' + field('نام', '<input name="name" required maxlength="40" value="' + esc(a.name) + '">') + field('نوع', '<select name="type">' + selectOpts(['کیف پول', 'حساب بانکی', 'کارت', 'نقدی'], a.type) + '</select>') + field('موجودی اولیه (' + (cfg.unit === 'toman' ? 'تومان' : 'ریال') + ')', '<input name="balance" inputmode="numeric" value="' + (a.balance ? fromRial(a.balance) : '') + '">') + field('۴ رقم آخر کارت (اختیاری)', '<input name="card" inputmode="numeric" maxlength="4" value="' + esc(a.card) + '">') + '<div class="row2">' + (a.id && state.accounts.length > 1 ? '<button type="button" class="btn danger" data-act="delAcc" data-id="' + a.id + '">حذف</button>' : '') + '<button class="btn">ذخیره</button></div></form>', (f, fd) => {
    const rec = { id: a.id || uid(), name: fd.get('name').toString().trim(), type: fd.get('type'), balance: toRial(readAmount(fd.get('balance'))), card: toEn(fd.get('card') || '') };
    if (!rec.name) return;
    if (a.id) state.accounts[state.accounts.findIndex(x => x.id === a.id)] = rec; else state.accounts.push(rec);
    save(); closeSheet(); rerender();
  });
}
function budgetForm() {
  openSheet('بودجه جدید', '<form class="form">' + field('دسته (خالی = کل)', '<select name="category"><option value="">همه‌ی هزینه‌ها</option>' + selectOpts(CATS, '') + '</select>') + field('حساب', '<select name="accountId">' + selectOpts(state.accounts.map(a => [a.id, a.name]), state.accounts[0].id) + '</select>') + field('سقف (' + (cfg.unit === 'toman' ? 'تومان' : 'ریال') + ')', '<input name="amount" inputmode="numeric" required>') + '<button class="btn">ثبت</button></form>', (f, fd) => {
    const amount = toRial(readAmount(fd.get('amount'))); if (!amount) return;
    state.budgets.push({ id: uid(), amount: amount, category: fd.get('category'), accountId: fd.get('accountId'), month: jmonthKey(new Date()) }); save(); closeSheet(); rerender();
  });
}
function obForm() {
  openSheet('چک / قسط جدید', '<form class="form">' + field('عنوان', '<input name="title" required maxlength="60">') + field('نوع', '<select name="kind">' + selectOpts(['قسط', 'چک', 'قبض', 'بدهی', 'سایر'], 'قسط') + '</select>') + field('مبلغ (' + (cfg.unit === 'toman' ? 'تومان' : 'ریال') + ')', '<input name="amount" inputmode="numeric" required>') + field('سررسید', dateFields('due', new Date(), false)) + '<button class="btn">ثبت</button></form>', (f, fd) => {
    const d = readDate(fd, 'due', false), iso = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    state.obligations.push({ id: uid(), title: fd.get('title').toString().trim(), kind: fd.get('kind'), amount: toRial(readAmount(fd.get('amount'))), due: iso, done: false }); save(); closeSheet(); rerender();
  });
}

// ---------- sms ----------
async function smsScan(manual) {
  try {
    const msgs = await readSms(400, Date.now() - 45 * 86400000), items = [];
    msgs.forEach(m => { const key = smsKey(m); if (state.sms.imported[key]) return; const p = parseBankSms(m.body, m.address); if (p) items.push({ key: key, date: m.date, body: m.body, address: m.address, p: p }); });
    state.sms.lastScan = Date.now(); state.sms.pending = items.length; save();
    if (manual) { cur().params = { items: items }; rerender(); }
    return items.length;
  } catch (e) { if (manual) toast(String(e && e.message || e).indexOf('permission') > -1 ? 'اجازه‌ی خواندن پیامک داده نشد' : 'خواندن پیامک ممکن نشد'); return 0; }
}
function addSms(m) {
  state.transactions.push({ id: uid(), type: m.p.type, amount: m.p.amount, title: m.p.title, category: 'سایر', accountId: state.accounts[0].id, toAccountId: '', note: m.body.slice(0, 120), date: new Date(m.date || Date.now()).toISOString(), src: 'sms' });
  state.sms.imported[m.key || smsKey({ address: '', date: Date.now(), body: m.body })] = 1;
}
function csv() {
  const rows = [['تاریخ', 'ساعت', 'نوع', 'مبلغ(ریال)', 'عنوان', 'دسته', 'حساب', 'یادداشت']].concat(state.transactions.slice().sort((a, b) => new Date(a.date) - new Date(b.date)).map(t => [jshort(t.date), new Date(t.date).toTimeString().slice(0, 5), t.type === 'income' ? 'دخل' : t.type === 'expense' ? 'خرج' : 'انتقال', t.amount, t.title, t.category, accountName(t.accountId), t.note]));
  return '\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
}

// ---------- actions ----------
const A = Object.assign({}, adminActions, {
  back() { back(); }, closeSheet() { closeSheet(); },
  go(el) { go(el.dataset.to); }, tab(el) { tab(el.dataset.to); },
  newTx(el) { txForm(el.dataset.type || 'expense'); },
  editTx(el) { const t = state.transactions.find(x => x.id === el.dataset.id); if (t) txForm(t.type, t); },
  txType(el) { const f = $('#sheetBody form'); f.elements.type.value = el.dataset.v; $$('.seg button', f).forEach(b => b.classList.toggle('on', b === el)); syncTxType(); },
  delTx(el) { state.transactions = state.transactions.filter(t => t.id !== el.dataset.id); save(); closeSheet(); rerender(); },
  txFilter(el) { cur().params = Object.assign({}, cur().params, { filter: el.dataset.f }); rerender(); },
  newAcc() { accForm(); }, editAcc(el) { accForm(state.accounts.find(a => a.id === el.dataset.id)); },
  delAcc(el) { confirmSheet('حذف حساب', 'تراکنش‌های این حساب هم حذف می‌شود.', 'حذف', () => { const id = el.dataset.id; state.accounts = state.accounts.filter(a => a.id !== id); state.transactions = state.transactions.filter(t => t.accountId !== id && t.toAccountId !== id); state.budgets = state.budgets.filter(b => b.accountId !== id); save(); rerender(); }, true); },
  newBudget() { budgetForm(); }, delBudget(el) { state.budgets = state.budgets.filter(b => b.id !== el.dataset.id); save(); rerender(); },
  newOb() { obForm(); }, obDone(el) { const o = state.obligations.find(x => x.id === el.dataset.id); o.done = !o.done; save(); rerender(); }, obDel(el) { state.obligations = state.obligations.filter(o => o.id !== el.dataset.id); save(); rerender(); },
  toggle(el) { const k = el.dataset.k; state.settings[k] = !state.settings[k]; save(); if (k === 'notify' && state.settings[k]) askNotifyPermission(); rerender(); },
  setPref(el) { state.settings[el.dataset.k] = el.dataset.v; applyCfg(); applyTheme(); save(); rerender(); },
  lockAfter(el) { state.security.lockAfter = +el.dataset.v; save(); rerender(); },
  pinSet() { createPin(() => { closeGate(); rerender(); }, true); },
  pinOff() { confirmSheet('حذف رمز', 'قفل برنامه غیرفعال شود؟', 'حذف رمز', () => { state.security.pinHash = ''; state.security.pinSalt = ''; save(); rerender(); }); },
  mkSet(el) { cur().params = { key: el.dataset.key, per: el.dataset.per }; rerender(); },
  async mkRefresh(el) { el.disabled = true; toast('در حال دریافت نرخ‌ها…'); const ok = await refreshMarket(); toast(ok ? 'نرخ‌ها بروزرسانی شد' : 'دریافت نرخ ممکن نشد؛ اینترنت را بررسی کنید'); rerender(); },
  backup() { saveFile('kifnet-backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8').catch(() => toast('ذخیره ناموفق بود')); },
  exportCsv() { saveFile('kifnet-transactions.csv', csv(), 'text/csv;charset=utf-8').catch(() => toast('ذخیره ناموفق بود')); },
  restore() { const f = $('#restoreFile'); f.onchange = () => { const r = new FileReader(); r.onload = () => { try { const s = normalize(JSON.parse(r.result)); confirmSheet('بازیابی', 'داده‌های فعلی با فایل پشتیبان جایگزین می‌شود.', 'بازیابی', () => { replaceState(s); toast('بازیابی شد'); setTimeout(() => location.reload(), 500); }, true); } catch (e) { toast('فایل نامعتبر است'); } }; r.readAsText(f.files[0]); }; f.click(); },
  resetAll() { confirmSheet('پاک‌کردن همه‌ی داده‌ها', 'همه‌ی تراکنش‌ها، حساب‌ها و تنظیمات پاک می‌شود و قابل بازگشت نیست.', 'پاک‌کردن', () => { replaceState({}); location.reload(); }, true); },
  dismissUpdate() { state.update.dismissed = state.update.info.version; save(); rerender(); },
  dismissAnn() { state.remote.dismissedAnnouncement = state.remote.announcement.id; save(); rerender(); },
  doUpdate() { const i = state.update.info; if (!i) return; notify('کیف‌نت', 'دانلود نسخه ' + i.version + ' شروع شد. پس از پایان، فایل را باز و نصب کنید.'); toast('دانلود شروع شد؛ بعد از پایان فایل را باز و نصب کنید'); openUrl(updateTarget(i)); },
  async checkUpd(el) { el.disabled = true; const r = await checkUpdate({ silentNotify: true }); el.disabled = false; toast(r.error === 'repo' ? 'آدرس ریپو در config.js تنظیم نشده' : r.error ? 'بررسی ممکن نشد' : r.newer ? 'نسخه جدید پیدا شد' : 'برنامه به‌روز است'); rerender(); },
  verTap() { const c = cur(); c.taps = (c.taps || 0) + 1; clearTimeout(c.tt); c.tt = setTimeout(() => { c.taps = 0; }, 2500); if (c.taps >= 7) { c.taps = 0; openAdminLogin(() => { go('admin', { tab: 'over' }); }); } },
  adminTab(el) { cur().params = { tab: el.dataset.tab }; rerender(); },
  smsScan() { toast('در حال خواندن…'); smsScan(true); },
  smsAdd(el) { const items = cur().params.items, m = items.splice(+el.dataset.i, 1)[0]; addSms(m); state.sms.pending = items.length; save(); toast('تراکنش ثبت شد'); rerender(); },
  smsAll() { const items = cur().params.items; items.forEach(addSms); state.sms.pending = 0; cur().params.items = []; save(); toast('همه ثبت شد'); rerender(); },
  smsParse() { const t = $('#smsPaste').value, p = parseBankSms(t, ''); if (!p) return toast('پیامک بانکی شناخته نشد'); addSms({ p: p, body: t, date: Date.now(), key: smsKey({ address: 'paste', date: Date.now(), body: t }) }); save(); $('#smsPaste').value = ''; toast('تراکنش ثبت شد'); },
  async smsClip() { try { const t = await navigator.clipboard.readText(); $('#smsPaste').value = t; } catch (e) { toast('اجازه‌ی دسترسی به کلیپ‌بورد نیست؛ دستی بچسبانید'); } }
});

function bindEvents() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const fn = A[el.dataset.act]; if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('submit', e => {
    if (e.target.dataset.form === 'profile') { e.preventDefault(); const fd = new FormData(e.target); state.profile.name = fd.get('name').toString().trim() || state.profile.name; state.profile.phone = toEn(fd.get('phone') || ''); save(); toast('ذخیره شد'); rerender(); }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'txq') { const p = cur().params = Object.assign({}, cur().params, { q: e.target.value }), pos = e.target.selectionStart; cur().keepScroll = true; rerender(); const i = $('#txq'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } }
    if (e.target.id === 'notesInput') { state.notes = e.target.value; save(); }
    if (e.target.name === 'amount') { const v = toEn(e.target.value).replace(/[^0-9]/g, ''); e.target.value = v; }
  });
  $('#addBtn').addEventListener('click', () => txForm('expense'));
  onBack(() => { if (locked) return; if (sheetOpen()) closeSheet(); else if (!back()) { if (cur().name !== 'home') tab('home'); else exitApp(); } });
  onPause(() => { lastPause = Date.now(); });
  onResume(() => {
    if (state.security.pinHash && lastPause && (Date.now() - lastPause) / 1000 >= state.security.lockAfter) showLock();
    background();
  });
  if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: dark)').addListener(applyTheme); } catch (e) { /* ignore */ } }
}

// ---------- background jobs ----------
let bgBusy = false;
async function background() {
  if (bgBusy) return; bgBusy = true;
  try {
    if (state.settings.autoUpdate && Date.now() - state.update.lastCheck > 6 * 3600000) { await checkUpdate(); if (nav.stack.length === 1) rerender(); }
    const rc = await fetchRemoteConfig();
    if (rc) { state.remote.announcement = rc.announcement || null; save(); }
    if (smsSupported && state.settings.smsAuto && state.sms.lastScan) await smsScan(false);
    if (nav.stack.length === 1 && !sheetOpen()) rerender();
  } catch (e) { log('bg: ' + e.message); }
  bgBusy = false;
}

function boot2() { render(); background(); }
async function boot() {
  await loadState(); applyTheme(); bindSheet(); bindEvents();
  if (!state.profile.onboarded && !state.profile.name) onboarding();
  else { if (!state.profile.onboarded) { state.profile.onboarded = true; save(); } render(); if (state.security.pinHash) showLock(); background(); }
  setTimeout(() => { const s = $('#splash'); if (s) { s.classList.add('out'); setTimeout(() => s.remove(), 500); } }, 700);
}
boot().catch(e => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:0;background:#fff;color:#c00;padding:16px;z-index:99;direction:ltr;white-space:pre-wrap">' + esc(e && e.stack || e) + '</pre>'); });
