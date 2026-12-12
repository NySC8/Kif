// src/main.js — app start, login/lock, forms and actions
import { loadState, state, save, log, normalize, replaceState, applyCfg, accountName } from './store.js';
import { uid, d2, jshort, cfg, toEn } from './util.js';
import { $, $$, ic, esc, field, selectOpts, moneyField, readMoney, refreshMoney, dateFields, readDate, openSheet, closeSheet, toast, confirmSheet, bindSheet, sheetOpen } from './ui.js';
import { nav, cur, go, tab, back, rerender, env } from './nav.js';
import { VIEWS } from './views.js';
import { SUPPORT_VIEWS, supportActions, afterSupportRender, supportWatcher } from './support-ui.js';
import { CATS } from './config.js';
import { hashSecret, randomHex, safeEqual } from './sha.js';
import { adminActions, openAdminLogin, afterAdminRender } from './admin.js';
import { refreshMarket } from './market.js';
import { checkUpdate, fetchRemoteConfig } from './updater.js';
import { notify, readSms, smsSupported, onBack, onResume, onPause, exitApp, saveFile, askNotifyPermission, biometricInfo, biometricAuth, canSelfUpdate, downloadAndInstall, platform, isNative, isDesktop, readClipboard, setDailyReminder, testReminder, reminderStatus, sys } from './native.js';
import { parseBankSms, smsKey } from './sms.js';
import { bankOptionsIco, bankName } from './banks.js';
import { DEBT_VIEWS, debtActions } from './debts.js';
import { exportRows, toCsv, toXlsx, toPdf, rangeLabel } from './export.js';

const PIN_ROUNDS = 5000;
const TABS = ['home', 'tx', 'reports', 'more'];
let lastPause = 0, locked = false, updating = false;

// ---------- theme ----------
function applyTheme() {
  const s = state.settings, r = document.documentElement;
  r.style.setProperty('--brand', s.theme);
  const dark = s.mode === 'dark' || (s.mode === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  r.setAttribute('data-theme', dark ? 'dark' : 'light');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#0a1020' : '#eef1f6';
}

// ---------- render ----------
function render() {
  const c = cur(), v = $('#view'), top = v.scrollTop;
  const fn = VIEWS[c.name] || VIEWS.home;
  v.innerHTML = fn();
  v.scrollTop = c.keepScroll ? top : 0;
  if (c.name === 'admin') afterAdminRender();
  v.classList.toggle('chatmode', c.name === 'ticket');
  if (c.name === 'support' || c.name === 'ticket') afterSupportRender(c);
  if (c.name === 'market') autoMarket(2 * 60000);
  const isTab = TABS.indexOf(c.name) > -1 && nav.stack.length === 1;
  $('#nav').classList.toggle('hidden', !isTab);
  $$('#nav [data-to]').forEach(b => b.classList.toggle('on', b.dataset.to === c.name));
}
nav.renderer = render;

// ---------- gate: account setup, PIN, biometrics, lock ----------
const gate = () => $('#gate');
function openGate(html) { gate().classList.add('open'); gate().innerHTML = html; }
function closeGate() { gate().classList.remove('open'); gate().innerHTML = ''; locked = false; }
const dots = n => { let s = ''; for (let i = 0; i < 4; i++) s += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return s; };
const logoImgs = '<img class="logo l" src="mark-light.png" alt=""><img class="logo d" src="mark-dark.png" alt="">';

function keypad(title, sub, done, extra, onExtra) {
  let pin = '';
  const paint = shake => {
    openGate('<div class="gatebox glass">' + logoImgs + '<h3>' + esc(title) + '</h3><p class="muted">' + esc(sub) + '</p><div class="dots ' + (shake ? 'shake' : '') + '">' + dots(pin.length) + '</div><div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map(k => k === '' ? '<span></span>' : '<button data-k="' + k + '">' + (k === 'x' ? ic('chev', 20) : d2(k)) + '</button>').join('') + '</div>' + (extra || '') + '</div>');
    $$('.pad button', gate()).forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      if (k === 'x') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k;
      paint(false);
      if (pin.length === 4) setTimeout(() => { const p = pin; pin = ''; done(p, () => paint(true)); }, 120);
    }));
    if (onExtra) onExtra();
  };
  paint(false);
}

function accountForm(prefillName, after) {
  openGate('<form class="gatebox glass form" id="obForm"><img class="logo l big" src="logo-light.png" alt="کیف‌نت"><img class="logo d big" src="logo-dark.png" alt=""><h3>ساخت حساب کیف‌نت</h3><p class="muted">اطلاعات شما فقط روی همین دستگاه ذخیره می‌شود</p>' +
    field('نام', '<input name="name" required maxlength="40" autocomplete="off" value="' + esc(prefillName || '') + '">') +
    field('نام کاربری (انگلیسی)', '<input name="user" required maxlength="20" dir="ltr" autocapitalize="off" autocomplete="off" placeholder="مثلاً ali_85">') +
    field('رمز عبور (حداقل ۶ کاراکتر)', '<input name="pw" type="password" required minlength="6" dir="ltr" autocomplete="new-password">') +
    field('تکرار رمز عبور', '<input name="pw2" type="password" required minlength="6" dir="ltr" autocomplete="new-password">') +
    '<button class="btn">ادامه</button></form>');
  $('#obForm').addEventListener('submit', e => {
    e.preventDefault(); const fd = new FormData(e.target);
    const name = fd.get('name').toString().trim(), user = fd.get('user').toString().trim().toLowerCase(), pw = fd.get('pw').toString();
    if (!/^[a-z0-9_.]{3,20}$/.test(user)) return toast('نام کاربری فقط حروف انگلیسی، عدد و _ . (۳ تا ۲۰ کاراکتر)');
    if (pw.length < 6) return toast('رمز عبور حداقل ۶ کاراکتر باشد');
    if (pw !== fd.get('pw2')) return toast('رمز و تکرار آن یکی نیست');
    const salt = randomHex(12);
    state.profile.name = name; state.profile.username = user; state.profile.onboarded = true;
    state.security.pwSalt = salt; state.security.pwHash = hashSecret(pw, salt, PIN_ROUNDS); save();
    after();
  });
}
function createPin(after, isChange) {
  let first = null;
  const step = () => keypad(first ? 'تکرار رمز' : 'رمز ورود ۴ رقمی', first ? 'رمز را دوباره وارد کنید' : 'برای قفل برنامه یک رمز انتخاب کنید', (pin) => {
    if (pin === null) return after();
    if (!first) { first = pin; return step(); }
    if (pin !== first) { first = null; toast('رمزها یکسان نبود'); return step(); }
    const salt = randomHex(12); state.security.pinSalt = salt; state.security.pinHash = hashSecret(pin, salt, PIN_ROUNDS); state.security.fails = 0; save(); toast('رمز ورود ذخیره شد'); after();
  }, isChange ? '' : '<button class="link" id="skipPin">فعلاً نه</button>', () => { const sk = $('#skipPin'); if (sk) sk.addEventListener('click', () => { after(); }); });
  step();
}
function offerBiometric(after) {
  if (!env.bio || !state.security.pinHash) return after();
  openGate('<div class="gatebox glass">' + logoImgs + '<h3>ورود سریع</h3><p class="muted">می‌خواهید با اثر انگشت یا چهره وارد شوید؟</p><button class="btn" id="bioYes">فعال‌سازی</button><button class="btn ghost" id="bioNo">فعلاً نه</button></div>');
  $('#bioNo').addEventListener('click', after);
  $('#bioYes').addEventListener('click', async () => { const r = await biometricAuth('فعال‌سازی ورود سریع'); if (r.ok) { state.security.biometric = true; save(); toast('ورود با اثر انگشت/چهره فعال شد'); } else toast('تأیید نشد (' + r.err + ')'); after(); });
}
function finishSetup() { closeGate(); rerender(); if (state.settings.reminder) setDailyReminder(true); }
function startOnboarding(prefill) { accountForm(prefill, () => createPin(() => offerBiometric(() => { finishSetup(); background(); }))); }

function showLock(onUnlock) {
  if (!state.security.pinHash || locked) return; locked = true;
  const sec = state.security, unlocked = () => { closeGate(); if (onUnlock) onUnlock(); };
  keypad('رمز ورود را وارد کنید', 'کیف‌نت قفل است', (pin, fail) => {
    if (sec.lockUntil > Date.now()) { toast('چند ثانیه صبر کنید'); return fail(); }
    if (safeEqual(hashSecret(pin, sec.pinSalt, PIN_ROUNDS), sec.pinHash)) { sec.fails = 0; save(); unlocked(); }
    else { sec.fails++; if (sec.fails >= 5) { sec.lockUntil = Date.now() + 30000; sec.fails = 0; } save(); toast('رمز نادرست است'); fail(); }
  }, (sec.biometric && isNative ? '<button class="link" id="bioBtn">ورود با اثر انگشت / چهره</button>' : '') + '<button class="link" id="forgotPin">فراموشی رمز</button>', () => {
    const b = $('#bioBtn'); if (b) b.addEventListener('click', () => { biometricAuth('ورود به کیف‌نت').then(r => { if (r.ok) unlocked(); else toast('تأیید نشد (' + r.err + ')'); }); });
    const f = $('#forgotPin'); if (f) f.addEventListener('click', () => forgotPin(unlocked));
  });
  if (sec.biometric && isNative) setTimeout(() => { biometricAuth('ورود به کیف‌نت').then(r => { if (r.ok && locked) unlocked(); }); }, 350);
}
// Forgot PIN: prove who you are with the account username + password, then choose a new PIN. NOTHING is erased.
function forgotPin(unlocked) {
  openGate('<form class="gatebox glass form" id="fgForm">' + logoImgs + '<h3>بازیابی رمز ورود</h3><p class="muted">با نام کاربری و رمز عبور حساب وارد شوید. اطلاعات شما پاک نمی‌شود.</p>' + field('نام کاربری', '<input name="user" dir="ltr" autocapitalize="off" autocomplete="off">') + field('رمز عبور حساب', '<input name="pw" type="password" dir="ltr">') + '<button class="btn">ادامه</button><button type="button" class="btn ghost" id="fgBack">بازگشت</button></form>');
  $('#fgBack').addEventListener('click', () => { locked = false; showLock(); });
  $('#fgForm').addEventListener('submit', e => {
    e.preventDefault(); const fd = new FormData(e.target), sec = state.security;
    if (sec.pwLockUntil > Date.now()) return toast('چند دقیقه دیگر دوباره تلاش کنید');
    const okUser = fd.get('user').toString().trim().toLowerCase() === state.profile.username;
    const okPw = sec.pwHash && safeEqual(hashSecret(fd.get('pw').toString(), sec.pwSalt, PIN_ROUNDS), sec.pwHash);
    if (okUser && okPw) { sec.pwFails = 0; save(); createPin(() => unlocked(), true); }
    else { sec.pwFails++; if (sec.pwFails >= 5) { sec.pwLockUntil = Date.now() + 5 * 60000; sec.pwFails = 0; } save(); toast('نام کاربری یا رمز عبور نادرست است'); }
  });
}

// ---------- forms ----------
function txForm(type, t) {
  t = t || { type: type, amount: 0, title: '', category: 'خوراکی', accountId: state.accounts[0].id, toAccountId: (state.accounts[1] || state.accounts[0]).id, note: '', date: new Date().toISOString() };
  const accs = state.accounts.map(a => [a.id, a.name]), tr = t.type === 'transfer';
  const html = '<form class="form"><div class="seg"><button type="button" class="' + (t.type === 'expense' ? 'on' : '') + '" data-act="txType" data-v="expense">خرج</button><button type="button" class="' + (t.type === 'income' ? 'on' : '') + '" data-act="txType" data-v="income">دخل</button><button type="button" class="' + (t.type === 'transfer' ? 'on' : '') + '" data-act="txType" data-v="transfer">انتقال</button></div><input type="hidden" name="type" value="' + t.type + '">' +
    moneyField('amount', 'مبلغ', t.amount) +
    '<div data-hide="transfer">' + field('عنوان', '<input name="title" value="' + esc(t.title) + '" maxlength="60" placeholder="مثلاً ناهار">') + field('دسته', '<select name="category">' + selectOpts(CATS, t.category) + '</select>') + '</div>' +
    '<div data-hide="transfer">' + field('بانک', '<select name="bank">' + selectOpts(bankOptionsIco(), t.bank || '') + '</select>') + '</div>' + field(tr ? 'از حساب' : 'حساب', '<select name="accountId">' + selectOpts(accs, t.accountId) + '</select>') + '<div data-show="transfer">' + field('به حساب', '<select name="toAccountId">' + selectOpts(accs, t.toAccountId) + '</select>') + '</div>' +
    field('تاریخ و ساعت', dateFields('dt', t.date, true)) + field('یادداشت', '<input name="note" value="' + esc(t.note) + '" maxlength="120">') +
    '<div class="row2">' + (t.id ? '<button type="button" class="btn danger" data-act="delTx" data-id="' + t.id + '">حذف</button>' : '') + '<button class="btn">' + (t.id ? 'ذخیره' : 'ثبت') + '</button></div></form>';
  openSheet(t.id ? 'ویرایش تراکنش' : 'تراکنش جدید', html, (f, fd) => {
    const type = fd.get('type'), amount = readMoney(fd, 'amount');
    if (!amount) return toast('مبلغ را وارد کنید');
    if (type === 'transfer' && fd.get('accountId') === fd.get('toAccountId')) return toast('حساب مبدأ و مقصد یکی است');
    const rec = { id: t.id || uid(), type: type, amount: amount, title: (fd.get('title') || '').toString().trim() || (type === 'transfer' ? 'انتقال' : 'بدون عنوان'), category: type === 'transfer' ? 'انتقال' : fd.get('category'), bank: type === 'transfer' ? '' : (fd.get('bank') || ''), accountId: fd.get('accountId'), toAccountId: type === 'transfer' ? fd.get('toAccountId') : '', note: (fd.get('note') || '').toString(), date: readDate(fd, 'dt', true).toISOString(), src: t.src || '' };
    if (t.id) state.transactions[state.transactions.findIndex(x => x.id === t.id)] = rec; else state.transactions.push(rec);
    save(); closeSheet(); rerender(); toast('ثبت شد');
  });
  syncTxType();
}
function syncTxType() { const f = $('#sheetBody form'); if (!f) return; const t = f.elements.type.value; $$('[data-hide]', f).forEach(e => e.style.display = t === 'transfer' ? 'none' : ''); $$('[data-show]', f).forEach(e => e.style.display = t === 'transfer' ? '' : 'none'); }

function accForm(a) {
  a = a || { name: '', type: 'کیف پول', balance: 0, card: '' };
  openSheet(a.id ? 'ویرایش حساب' : 'حساب جدید', '<form class="form">' + field('نام', '<input name="name" required maxlength="40" value="' + esc(a.name) + '">') + field('نوع', '<select name="type">' + selectOpts(['کیف پول', 'حساب بانکی', 'کارت', 'نقدی'], a.type) + '</select>') + field('بانک (برای نمایش لوگو و تشخیص خودکار پیامک)', '<select name="bank">' + selectOpts(bankOptionsIco(), a.bank || '') + '</select>') + moneyField('balance', 'موجودی اولیه', a.balance) + field('۴ رقم آخر کارت (اختیاری)', '<input name="card" inputmode="numeric" maxlength="4" value="' + esc(a.card) + '">') + '<div class="row2">' + (a.id && state.accounts.length > 1 ? '<button type="button" class="btn danger" data-act="delAcc" data-id="' + a.id + '">حذف</button>' : '') + '<button class="btn">ذخیره</button></div></form>', (f, fd) => {
    const rec = { id: a.id || uid(), name: fd.get('name').toString().trim(), type: fd.get('type'), balance: readMoney(fd, 'balance'), card: toEn(fd.get('card') || ''), bank: fd.get('bank') || '' };
    if (!rec.name) return;
    if (a.id) state.accounts[state.accounts.findIndex(x => x.id === a.id)] = rec; else state.accounts.push(rec);
    save(); closeSheet(); rerender();
  });
}
function budgetForm() {
  openSheet('بودجه جدید', '<form class="form">' + field('دسته (خالی = کل)', '<select name="category"><option value="">همه‌ی هزینه‌ها</option>' + selectOpts(CATS, '') + '</select>') + field('حساب', '<select name="accountId">' + selectOpts(state.accounts.map(a => [a.id, a.name]), state.accounts[0].id) + '</select>') + moneyField('amount', 'سقف بودجه', 0) + '<button class="btn">ثبت</button></form>', (f, fd) => {
    const amount = readMoney(fd, 'amount'); if (!amount) return toast('مبلغ را وارد کنید');
    state.budgets.push({ id: uid(), amount: amount, category: fd.get('category'), accountId: fd.get('accountId'), month: jmonthKeyNow() }); save(); closeSheet(); rerender();
  });
}
import { jmonthKey } from './util.js';
const jmonthKeyNow = () => jmonthKey(new Date());
function obForm() {
  openSheet('چک / قسط جدید', '<form class="form">' + field('عنوان', '<input name="title" required maxlength="60">') + field('نوع', '<select name="kind">' + selectOpts(['قسط', 'چک', 'قبض', 'بدهی', 'سایر'], 'قسط') + '</select>') + moneyField('amount', 'مبلغ', 0) + field('سررسید', dateFields('due', new Date(), false)) + '<button class="btn">ثبت</button></form>', (f, fd) => {
    const d = readDate(fd, 'due', false), iso = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    const amount = readMoney(fd, 'amount'); if (!amount) return toast('مبلغ را وارد کنید');
    state.obligations.push({ id: uid(), title: fd.get('title').toString().trim(), kind: fd.get('kind'), amount: amount, due: iso, done: false }); save(); closeSheet(); rerender();
  });
}
function pwForm() {
  openSheet('تغییر رمز عبور حساب', '<form class="form">' + field('رمز فعلی', '<input name="old" type="password" dir="ltr" required>') + field('رمز جدید (حداقل ۶ کاراکتر)', '<input name="n1" type="password" dir="ltr" required minlength="6">') + field('تکرار رمز جدید', '<input name="n2" type="password" dir="ltr" required minlength="6">') + '<button class="btn">ذخیره</button></form>', (f, fd) => {
    const sec = state.security;
    if (!sec.pwHash || !safeEqual(hashSecret(fd.get('old').toString(), sec.pwSalt, PIN_ROUNDS), sec.pwHash)) return toast('رمز فعلی نادرست است');
    if (fd.get('n1') !== fd.get('n2') || fd.get('n1').toString().length < 6) return toast('رمز جدید معتبر نیست یا تکرار آن یکی نیست');
    const salt = randomHex(12); sec.pwSalt = salt; sec.pwHash = hashSecret(fd.get('n1').toString(), salt, PIN_ROUNDS); save(); closeSheet(); toast('رمز عبور تغییر کرد');
  });
}
function resetForm() {
  openSheet('پاک‌کردن همه‌ی داده‌ها', '<form class="form"><p class="muted" style="line-height:1.9">همه‌ی تراکنش‌ها، حساب‌ها و تنظیمات پاک می‌شود. برای ادامه رمز عبور حساب را وارد کنید. (پیشنهاد: اول پشتیبان بگیرید.)</p>' + field('رمز عبور حساب', '<input name="pw" type="password" dir="ltr" required>') + '<button class="btn danger">پاک‌کردن همه</button></form>', async (f, fd) => {
    const sec = state.security;
    if (!sec.pwHash || !safeEqual(hashSecret(fd.get('pw').toString(), sec.pwSalt, PIN_ROUNDS), sec.pwHash)) return toast('رمز عبور نادرست است');
    await replaceState({}); location.reload();
  });
}
function exportSheet() {
  openSheet('خروجی گزارش', '<div class="form">' + field('بازه', '<select id="expRange">' + selectOpts([['month', 'یک ماه اخیر'], ['3m', 'سه ماه اخیر'], ['all', 'همه‌ی تراکنش‌ها']], 'month') + '</select>') + '<div class="row2"><button class="btn" data-act="exportDo" data-fmt="pdf">PDF</button><button class="btn" data-act="exportDo" data-fmt="xlsx">Excel</button></div><button class="btn ghost" data-act="exportDo" data-fmt="csv">CSV</button><p class="muted small c" id="expMsg"></p></div>');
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
  // pick the account: last 4 card digits in the SMS, else an account of the same bank, else the first one
  const txt = toEn(m.body || ''), acc = state.accounts.find(a => a.card && txt.indexOf(a.card) > -1) || state.accounts.find(a => m.p.bank && a.bank === m.p.bank) || state.accounts[0];
  const bank = m.p.bank || acc.bank || '';
  state.transactions.push({ id: uid(), type: m.p.type, amount: m.p.amount, title: m.p.bank ? 'پیامک ' + bankName(m.p.bank) : m.p.title, category: 'سایر', accountId: acc.id, toAccountId: '', note: m.body.slice(0, 120), date: new Date(m.date || Date.now()).toISOString(), src: 'sms', bank: bank });
  state.sms.imported[m.key || smsKey({ address: '', date: Date.now(), body: m.body })] = 1;
}

// ---------- actions ----------
Object.assign(VIEWS, SUPPORT_VIEWS, DEBT_VIEWS);
const A = Object.assign({}, adminActions, supportActions, debtActions, {
  back() { back(); }, closeSheet() { closeSheet(); },
  go(el) { go(el.dataset.to); }, tab(el) { tab(el.dataset.to); },
  newTx(el) { txForm(el.dataset.type || 'expense'); },
  editTx(el) { const t = state.transactions.find(x => x.id === el.dataset.id); if (t) txForm(t.type, t); },
  txType(el) { const f = $('#sheetBody form'); f.elements.type.value = el.dataset.v; $$('.seg button', f).forEach(b => b.classList.toggle('on', b === el)); syncTxType(); },
  delTx(el) { state.transactions = state.transactions.filter(t => t.id !== el.dataset.id); save(); closeSheet(); rerender(); },
  txFilter(el) { cur().params = Object.assign({}, cur().params, { filter: el.dataset.f }); rerender(); },
  mUnit(el) { const box = el.closest('.money'); box.querySelector('input[type=hidden]').value = el.dataset.v; $$('.seg button', box).forEach(b => b.classList.toggle('on', b === el)); refreshMoney(box); },
  newAcc() { accForm(); }, editAcc(el) { accForm(state.accounts.find(a => a.id === el.dataset.id)); },
  delAcc(el) { confirmSheet('حذف حساب', 'تراکنش‌های این حساب هم حذف می‌شود.', 'حذف', () => { const id = el.dataset.id; state.accounts = state.accounts.filter(a => a.id !== id); state.transactions = state.transactions.filter(t => t.accountId !== id && t.toAccountId !== id); state.budgets = state.budgets.filter(b => b.accountId !== id); save(); rerender(); }, true); },
  newBudget() { budgetForm(); }, delBudget(el) { state.budgets = state.budgets.filter(b => b.id !== el.dataset.id); save(); rerender(); },
  newOb() { obForm(); }, obDone(el) { const o = state.obligations.find(x => x.id === el.dataset.id); o.done = !o.done; save(); rerender(); }, obDel(el) { state.obligations = state.obligations.filter(o => o.id !== el.dataset.id); save(); rerender(); },
  async toggle(el) { const k = el.dataset.k; state.settings[k] = !state.settings[k]; save(); if (k === 'notify' && state.settings[k]) askNotifyPermission(); if (k === 'reminder') { const n = await setDailyReminder(state.settings.reminder); if (state.settings.reminder) toast(n > 0 ? 'یادآور هر شب ساعت ۰۰:۰۰ فعال شد' : n === -1 ? 'اجازه‌ی اعلان داده نشد؛ از «اگر یادآور نیامد» اجازه را بدهید' : 'فعال‌سازی یادآور ممکن نشد'); } rerender(); },
  async reminderTest() { const ok = await testReminder(); toast(ok ? 'تا ۱ دقیقه‌ی دیگر یک اعلان می‌رسد؛ می‌توانید از برنامه خارج شوید' : 'اجازه‌ی اعلان داده نشده است'); },
  async reminderHelp() {
    const st = await reminderStatus();
    openSheet('اگر یادآور ساعت ۰۰:۰۰ نیامد', '<div class="form"><div class="card glass list"><div class="kv"><span>اجازه‌ی اعلان</span><b>' + (st.perm === 'granted' ? 'داده شده ✓' : 'داده نشده ✗') + '</b></div><div class="kv"><span>یادآورهای زمان‌بندی‌شده</span><b>' + d2(st.pending) + '</b></div>' + (st.exact === null ? '' : '<div class="kv"><span>آلارم دقیق</span><b>' + (st.exact ? 'مجاز ✓' : 'غیرمجاز ✗') + '</b></div>') + '</div><p class="muted small" style="line-height:2">گوشی‌های شیائومی/سامسونگ/اوپو برنامه‌های بسته‌شده را برای صرفه‌جویی باتری خاموش می‌کنند. این ۳ کار را یک‌بار انجام دهید:</p><button class="btn ghost" data-act="sysExact">۱) اجازه‌ی «آلارم‌ها و یادآورها»</button><button class="btn ghost" data-act="sysBattery">۲) باتری: «بدون محدودیت» برای کیف‌نت</button><button class="btn ghost" data-act="sysApp">۳) تنظیمات برنامه ← «شروع خودکار / Autostart» را روشن کنید</button><p class="muted small" style="line-height:2">شیائومی: امنیت ← مجوزها ← شروع خودکار ← کیف‌نت روشن. همچنین در صفحه‌ی برنامه‌های اخیر، کیف‌نت را «قفل» کنید. بعد دکمه‌ی «آزمایش یادآور» را بزنید.</p></div>');
  },
  sysExact() { sys.requestExactAlarm(); }, sysBattery() { sys.openBatterySettings(); }, sysApp() { sys.openAppSettings(); },
  themeToggle() { const dark = document.documentElement.getAttribute('data-theme') === 'dark'; state.settings.mode = dark ? 'light' : 'dark'; applyTheme(); save(); rerender(); },
  pickPhoto() { $('#photoFile').click(); },
  delPhoto() { state.profile.photo = ''; save(); rerender(); },
  clipAdd() { const c = env.clip; if (!c) return; addSms({ p: c.p, body: c.text, date: Date.now(), key: c.key }); state.sms.clipSeen = c.key; env.clip = null; save(); toast('تراکنش ثبت شد'); rerender(); },
  clipDismiss() { if (env.clip) state.sms.clipSeen = env.clip.key; env.clip = null; save(); rerender(); },
  setPref(el) { state.settings[el.dataset.k] = el.dataset.v; applyCfg(); applyTheme(); save(); rerender(); },
  lockAfter(el) { state.security.lockAfter = +el.dataset.v; save(); rerender(); },
  pinSet() { createPin(() => { closeGate(); rerender(); }, true); },
  pinOff() { confirmSheet('حذف رمز', 'قفل برنامه غیرفعال شود؟', 'حذف رمز', () => { state.security.pinHash = ''; state.security.pinSalt = ''; state.security.biometric = false; save(); rerender(); }); },
  async bioToggle() {
    if (state.security.biometric) { state.security.biometric = false; save(); return rerender(); }
    if (!env.bio) { const i = await biometricInfo(); env.bio = i.available; env.bioReason = i.reason; if (!i.available) { toast('اثر انگشت در دسترس نیست: ' + (i.reason || 'در تنظیمات گوشی یک اثر انگشت ثبت کنید')); return rerender(); } }
    const r = await biometricAuth('فعال‌سازی ورود سریع');
    if (r.ok) { state.security.biometric = true; save(); toast('ورود با اثر انگشت/چهره فعال شد'); } else toast('تأیید نشد (' + r.err + ')');
    rerender();
  },
  pwChange() { pwForm(); },
  mkSet(el) { cur().params = { key: el.dataset.key, per: el.dataset.per }; rerender(); },
  async mkRefresh(el) { el.disabled = true; toast('در حال دریافت نرخ‌ها…'); const r = await refreshMarket(); toast(r.ok ? 'نرخ‌ها بروزرسانی شد (' + d2(r.count) + ' مورد)' : 'دریافت نرخ ممکن نشد؛ اینترنت/فیلترشکن را بررسی کنید'); rerender(); },
  backup() { saveFile('kifnet-backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8').catch(() => toast('ذخیره ناموفق بود')); },
  exportSheet() { exportSheet(); },
  async exportDo(el) {
    const fmt = el.dataset.fmt, range = $('#expRange').value, rows = exportRows(range), msg = $('#expMsg');
    if (msg) msg.textContent = 'در حال ساخت فایل…';
    try {
      if (fmt === 'pdf') await saveFile('KifNet-report.pdf', await toPdf(rows, rangeLabel(range)), 'application/pdf');
      else if (fmt === 'xlsx') await saveFile('KifNet-transactions.xlsx', toXlsx(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      else await saveFile('KifNet-transactions.csv', toCsv(rows), 'text/csv;charset=utf-8');
      if (msg) msg.textContent = '';
    } catch (e) { if (msg) msg.textContent = 'ساخت فایل ناموفق بود'; log('export failed: ' + (e && e.message)); }
  },
  restore() { const f = $('#restoreFile'); f.onchange = () => { const r = new FileReader(); r.onload = () => { try { const s = normalize(JSON.parse(r.result)); confirmSheet('بازیابی', 'داده‌های فعلی با فایل پشتیبان جایگزین می‌شود (یک نسخه‌ی ایمنی از داده‌ی فعلی نگه‌داشته می‌شود).', 'بازیابی', async () => { await replaceState(s); toast('بازیابی شد'); setTimeout(() => location.reload(), 500); }); } catch (e) { toast('فایل نامعتبر است'); } }; r.readAsText(f.files[0]); }; f.click(); },
  resetAll() { resetForm(); },
  dismissUpdate() { state.update.dismissed = state.update.info.version; save(); rerender(); },
  dismissAnn() { state.remote.dismissedAnnouncement = state.remote.announcement.id; save(); rerender(); },
  async doUpdate() {
    const i = state.update.info; if (!i || updating) return;
    if (!i.url) return toast('این کارت فقط شبیه‌سازی است و فایل دانلود ندارد');
    if (!canSelfUpdate) return toast(platform === 'ios' ? 'در iOS نصب نسخه‌ی جدید از طریق TestFlight یا ابزار نصب انجام می‌شود' : 'برای این نسخه، فایل نصب جدید را از مدیر دریافت کنید');
    updating = true;
    const ui = (p, t) => { const b = $('#updBar'), x = $('#updTxt'), pr = $('#updProg'), bt = $('#updBtn'); if (pr) pr.hidden = false; if (b) b.style.width = p + '%'; if (x) x.textContent = t; if (bt) bt.disabled = p < 100 && p >= 0 && t.indexOf('دانلود') === 0; };
    ui(0, 'دانلود شروع شد…'); notify('کیف‌نت', 'دانلود نسخه ' + i.version + ' شروع شد');
    try {
      const r = await downloadAndInstall(i.url, p => ui(p, 'دانلود ' + d2(Math.round(p)) + '٪'));
      if (r && r.needsPermission) ui(0, 'اجازه‌ی «نصب برنامه‌های ناشناس» را برای کیف‌نت روشن کنید و دوباره «بروزرسانی» را بزنید');
      else { ui(100, 'دانلود شد. در پنجره‌ی نصب، «Install / نصب» را بزنید'); notify('کیف‌نت', 'نسخه ' + i.version + ' آماده نصب است'); }
    } catch (e) { ui(0, 'دانلود ناموفق بود؛ اینترنت را بررسی و دوباره تلاش کنید'); log('update failed: ' + (e && e.message)); }
    updating = false; const bt = $('#updBtn'); if (bt) bt.disabled = false;
  },
  async checkUpd(el) { el.disabled = true; const r = await checkUpdate({ silentNotify: true }); el.disabled = false; toast(r.error === 'norelease' ? 'ریپوی نسخه‌ها پیدا نشد یا هنوز Release ندارد (پنل مدیریت ← اعلان‌ها ← بررسی توکن را بزنید)' : r.error === 'store' ? 'بروزرسانی این نسخه از طریق فروشگاه (مایکت/بازار) انجام می‌شود' : r.error === 'repo' ? 'آدرس ریپو در config.js تنظیم نشده' : r.error ? 'بررسی ممکن نشد' : r.newer ? 'نسخه جدید پیدا شد' : 'برنامه به‌روز است'); rerender(); },
  verTap() { if (platform === 'ios' || isDesktop) return; /* hidden admin entry exists on Android only */ const c = cur(); c.taps = (c.taps || 0) + 1; clearTimeout(c.tt); c.tt = setTimeout(() => { c.taps = 0; }, 2500); if (c.taps >= 7) { c.taps = 0; openAdminLogin(() => { go('admin', { tab: 'over' }); }); } },
  adminTab(el) { cur().params = { tab: el.dataset.tab }; rerender(); },
  smsScan() { toast('در حال خواندن…'); smsScan(true); },
  smsAdd(el) { const items = cur().params.items, m = items.splice(+el.dataset.i, 1)[0]; addSms(m); state.sms.pending = items.length; save(); toast('تراکنش ثبت شد'); rerender(); },
  smsAll() { const items = cur().params.items; items.forEach(addSms); state.sms.pending = 0; cur().params.items = []; save(); toast('همه ثبت شد'); rerender(); },
  smsParse() {
    const t = $('#smsPaste').value.trim(); if (!t) return toast('اول متن پیامک را بچسبانید');
    const p = parseBankSms(t, '');
    if (!p) { const nums = (toEn(t).replace(/[,٬،]/g, '').match(/\d{4,}/g) || []).map(Number); toast('پیامک را کامل نشناختم؛ فرم دستی باز شد'); return txForm('expense', { type: 'expense', amount: nums[0] || 0, title: 'پیامک بانکی', category: 'سایر', accountId: state.accounts[0].id, toAccountId: '', note: t.slice(0, 120), date: new Date().toISOString(), src: 'sms' }); }
    addSms({ p: p, body: t, date: Date.now(), key: smsKey({ address: 'paste', date: Date.now(), body: t }) }); save(); $('#smsPaste').value = ''; toast('تراکنش ثبت شد');
  },
  async smsClip() { const t = await readClipboard(); if (t) { $('#smsPaste').value = t; toast('چسبانده شد'); } else toast('کلیپ‌بورد خالی است؛ ابتدا پیامک را کپی کنید'); }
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
    const t = e.target;
    if (t.id === 'txq') { cur().params = Object.assign({}, cur().params, { q: t.value }); const pos = t.selectionStart; cur().keepScroll = true; rerender(); const i = $('#txq'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } }
    if (t.id === 'notesInput') { state.notes = t.value; save(); }
    if (t.matches && t.matches('[data-money]')) refreshMoney(t.closest('.money'));
  });
  document.addEventListener('change', e => { if (e.target.id === 'photoFile' && e.target.files && e.target.files[0]) setPhoto(e.target.files[0]); });
  $('#addBtn').addEventListener('click', () => txForm('expense'));
  onBack(() => { if (locked) return; const pk = document.querySelector('.pick'); if (pk) return pk.remove(); if (sheetOpen()) closeSheet(); else if (!back()) { if (cur().name !== 'home') tab('home'); else exitApp(); } });
  onPause(() => { lastPause = Date.now(); });
  onResume(() => {
    if (state.security.pinHash && lastPause && (Date.now() - lastPause) / 1000 >= state.security.lockAfter) showLock();
    background(); autoMarket(10 * 60000); if (!locked) { checkClipboard(); supportWatcher(); }
  });
  if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: dark)').addListener(applyTheme); } catch (e) { /* ignore */ } }
}

// ---------- profile photo (resized and stored with the app data) ----------
function setPhoto(file) {
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const S = 320, c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d');
      const m = Math.min(img.width, img.height), sx = (img.width - m) / 2, sy = (img.height - m) / 2;
      g.drawImage(img, sx, sy, m, m, 0, 0, S, S);
      state.profile.photo = c.toDataURL('image/jpeg', 0.85); save(); toast('عکس پروفایل ذخیره شد'); rerender();
    };
    img.onerror = () => toast('این عکس خوانده نشد'); img.src = r.result;
  };
  r.readAsDataURL(file);
}
// ---------- bank SMS copied to the clipboard -> offer to add ----------
async function checkClipboard() {
  try {
    const t = (await readClipboard() || '').trim(); if (t.length < 15 || t.length > 900) return;
    const key = smsKey({ address: 'clip', date: 0, body: t });
    if (state.sms.imported[key] || state.sms.clipSeen === key) return;
    const p = parseBankSms(t, ''); if (!p) return;
    env.clip = { text: t, p: p, key: key }; if (nav.stack.length === 1 && cur().name === 'home' && !sheetOpen()) rerender();
  } catch (e) { /* ignore */ }
}

// ---------- automatic prices: refresh on open, on resume, when the market page opens, and every 5 minutes ----------
let marketBusy = false, marketTry = 0;
async function autoMarket(maxAge) {
  if (marketBusy || Date.now() - marketTry < 60000) return;
  const u = state.market.updated; if (u && Date.now() - new Date(u).getTime() < maxAge) return;
  marketBusy = true; marketTry = Date.now();
  try { const r = await refreshMarket(); if (!r.ok) marketTry = Date.now() + 4 * 60000; if (r.ok && !sheetOpen() && !locked && (cur().name === 'market' || (nav.stack.length === 1 && cur().name === 'home'))) rerender(); } catch (e) { /* ignore */ }
  marketBusy = false;
}

// ---------- background jobs ----------
let bgBusy = false;
async function background() {
  if (bgBusy) return; bgBusy = true;
  try {
    if (state.settings.autoUpdate && Date.now() - state.update.lastCheck > 6 * 3600000) await checkUpdate();
    const rc = await fetchRemoteConfig();
    if (rc) {
      const a = rc.announcement || null; state.remote.announcement = a; save();
      if (a && a.id && a.id !== state.remote.lastNotified && state.settings.notify) { state.remote.lastNotified = a.id; save(); notify(a.title || 'کیف‌نت', a.body || ''); }
    }
    if (smsSupported && state.settings.smsAuto && state.sms.lastScan) await smsScan(false);
    if (nav.stack.length === 1 && !sheetOpen() && !updating && !locked) rerender();
  } catch (e) { log('bg: ' + (e && e.message)); }
  bgBusy = false;
}

async function boot() {
  await loadState(); applyTheme(); bindSheet(); bindEvents();
  { const bi = await biometricInfo(); env.bio = bi.available; env.bioReason = bi.reason; }
  const afterUnlock = () => { if (!state.profile.username) startOnboarding(state.profile.name); else { render(); background(); } };
  if (!state.profile.username) {
    // new user, or someone who used an older version: create the account (existing data is kept)
    if (state.security.pinHash) { render(); showLock(() => startOnboarding(state.profile.name)); } else startOnboarding(state.profile.name);
  } else { render(); if (state.security.pinHash) showLock(); background(); }
  if (state.profile.username && state.settings.reminder) setDailyReminder(true);
  supportWatcher(); autoMarket(10 * 60000); setInterval(() => { if (!document.hidden && !locked) autoMarket(5 * 60000); }, 60000);
  if (state.profile.username && !state.security.pinHash) checkClipboard();
  setTimeout(() => { const s = $('#splash'); if (s) { s.classList.add('out'); setTimeout(() => s.remove(), 500); } }, 700);
}
boot().catch(e => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;left:0;right:0;top:0;bottom:0;background:#fff;color:#c00;padding:16px;z-index:99;direction:ltr;white-space:pre-wrap">' + esc(e && e.stack || e) + '</pre>'); });
