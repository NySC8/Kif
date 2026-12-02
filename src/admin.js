// src/admin.js
import { state, save, log, normalize, replaceState, saveNow } from './store.js';
import { ADMIN } from './admin-config.js';
import { hashSecret, safeEqual } from './sha.js';
import { openSheet, closeSheet, toast, confirmSheet, esc, ic, $ } from './ui.js';
import { APP_VERSION, GITHUB_REPO, REPO_CONFIGURED } from './config.js';
import { checkUpdate, fetchRemoteConfig } from './updater.js';
import { notify, platform, smsSupported, readSms, saveFile } from './native.js';
import { parseBankSms } from './sms.js';
import { jshort, num } from './util.js';

// Hidden admin: opened by tapping the version number 7 times in "About".
export function openAdminLogin(onOk) {
  openSheet('ورود مدیریت', '<form class="form"><label class="fld"><span>نام کاربری</span><input name="u" autocomplete="off" autocapitalize="off" dir="ltr"></label><label class="fld"><span>رمز عبور</span><input name="p" type="password" autocomplete="off" dir="ltr"></label><button class="btn">ورود</button></form>', (f, fd) => {
    const sec = state.security, now = Date.now();
    if (sec.adminLockUntil > now) { toast('به‌دلیل تلاش ناموفق، موقتاً قفل است'); return; }
    const u = hashSecret(String(fd.get('u') || '').trim().toLowerCase(), ADMIN.salt + ':u', ADMIN.rounds);
    const p = hashSecret(String(fd.get('p') || ''), ADMIN.salt + ':p', ADMIN.rounds);
    if (safeEqual(u, ADMIN.user) && safeEqual(p, ADMIN.pass)) { sec.adminFails = 0; save(); closeSheet(); log('admin login'); onOk(); }
    else { sec.adminFails++; if (sec.adminFails >= 5) { sec.adminLockUntil = now + 15 * 60000; sec.adminFails = 0; } save(); toast('اطلاعات ورود نادرست است'); }
  });
}

export function toSql() {
  const q = v => (v === null || v === undefined || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
  const L = ['-- Kif Net export ' + new Date().toISOString(), 'BEGIN TRANSACTION;'];
  state.accounts.forEach(a => L.push('INSERT INTO accounts (id,name,type,opening_balance,card) VALUES (' + [a.id, a.name, a.type, a.balance, a.card].map(q).join(',') + ');'));
  state.transactions.forEach(t => L.push('INSERT INTO transactions (id,type,amount,title,category,account_id,to_account_id,note,occurred_at,source) VALUES (' + [t.id, t.type, t.amount, t.title, t.category, t.accountId, t.toAccountId, t.note, t.date, t.src].map(q).join(',') + ');'));
  state.budgets.forEach(b => L.push('INSERT INTO budgets (id,amount,category,account_id,month) VALUES (' + [b.id, b.amount, b.category, b.accountId, b.month].map(q).join(',') + ');'));
  state.obligations.forEach(o => L.push('INSERT INTO obligations (id,title,kind,amount,due,done) VALUES (' + [o.id, o.title, o.kind, o.amount, o.due, o.done ? 1 : 0].map(q).join(',') + ');'));
  L.push('COMMIT;'); return L.join('\n');
}
const download = (n, t, m) => saveFile(n, t, m).catch(() => toast('ذخیره فایل ناموفق بود'));

const TABS = [['over', 'نمای کلی', 'info'], ['sms', 'پیامک', 'sms'], ['upd', 'بروزرسانی', 'download'], ['data', 'دیتابیس', 'database'], ['log', 'گزارش', 'terminal']];
export function adminView(tab) {
  tab = tab || 'over';
  const tabs = '<div class="chips scroll">' + TABS.map(t => '<button class="chip ' + (t[0] === tab ? 'on' : '') + '" data-act="adminTab" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
  let body = '';
  const u = state.update;
  if (tab === 'over') {
    body = '<div class="card glass list"><div class="kv"><span>نسخه</span><b dir="ltr">' + esc(APP_VERSION) + '</b></div><div class="kv"><span>پلتفرم</span><b>' + esc(platform) + '</b></div><div class="kv"><span>ریپوی بروزرسانی</span><b dir="ltr">' + esc(REPO_CONFIGURED ? GITHUB_REPO : 'تنظیم نشده') + '</b></div><div class="kv"><span>تراکنش‌ها</span><b>' + num(state.transactions.length) + '</b></div><div class="kv"><span>حساب‌ها</span><b>' + num(state.accounts.length) + '</b></div><div class="kv"><span>پیامک‌های ثبت‌شده</span><b>' + num(Object.keys(state.sms.imported).length) + '</b></div><div class="kv"><span>حجم داده</span><b>' + num(Math.round(JSON.stringify(state).length / 1024)) + ' KB</b></div></div>';
  } else if (tab === 'sms') {
    body = '<div class="card glass"><h4>آزمایشگر تحلیل پیامک</h4><textarea id="admSmsTxt" rows="5" placeholder="متن یک پیامک بانکی را بچسبانید…"></textarea><div class="row2"><button class="btn" data-act="admSmsTest">تحلیل</button><button class="btn ghost" data-act="admSmsInbox">۲۰ پیامک اخیر</button></div><pre id="admSmsOut" class="pre"></pre></div>';
  } else if (tab === 'upd') {
    body = '<div class="card glass list"><div class="kv"><span>آخرین بررسی</span><b>' + (u.lastCheck ? jshort(u.lastCheck) : '—') + '</b></div><div class="kv"><span>نسخه یافت‌شده</span><b dir="ltr">' + esc(u.info ? u.info.version : 'جدیدتر نیست') + '</b></div></div><div class="row2"><button class="btn" data-act="admCheck">بررسی اکنون</button><button class="btn ghost" data-act="admNotif">اعلان آزمایشی</button></div><div class="row2"><button class="btn ghost" data-act="admFake">شبیه‌سازی نسخه جدید</button><button class="btn ghost" data-act="admRemote">خواندن config ریموت</button></div><pre id="admOut" class="pre"></pre>';
  } else if (tab === 'data') {
    body = '<div class="card glass list"><button class="rowbtn" data-act="admSql">' + ic('database') + '<span>خروجی SQL (سازگار با data/schema.sql)</span></button><button class="rowbtn" data-act="admJson">' + ic('download') + '<span>پشتیبان کامل JSON</span></button><button class="rowbtn" data-act="admImport">' + ic('upload') + '<span>بازیابی از JSON</span></button></div><input type="file" id="admFile" accept=".json,application/json" hidden>';
  } else {
    body = '<div class="card glass"><pre class="pre">' + (state.logs.slice().reverse().map(l => esc(new Date(l.t).toISOString().slice(5, 19).replace('T', ' ') + '  ' + l.m)).join('\n') || 'خالی') + '</pre></div><button class="btn ghost" data-act="admClearLog">پاک‌کردن گزارش</button>';
  }
  return tabs + body;
}
const out = (id, t) => { const e = $(id); if (e) e.textContent = t; };
export const adminActions = {
  admSmsTest() { const r = parseBankSms($('#admSmsTxt').value, 'test'); out('#admSmsOut', r ? JSON.stringify(r, null, 2) : 'تراکنش بانکی شناخته نشد'); },
  async admSmsInbox() {
    if (!smsSupported) { out('#admSmsOut', 'فقط اندروید'); return; }
    try { const m = await readSms(20, 0); out('#admSmsOut', m.map(x => (x.address || '?') + ' → ' + JSON.stringify(parseBankSms(x.body, x.address))).join('\n') || 'خالی'); } catch (e) { out('#admSmsOut', 'خطا: ' + (e.message || e)); }
  },
  async admCheck() { out('#admOut', 'در حال بررسی…'); const r = await checkUpdate({ silentNotify: true }); out('#admOut', JSON.stringify(r, null, 2)); },
  async admNotif() { const ok = await notify('کیف‌نت', 'این یک اعلان آزمایشی است'); out('#admOut', ok ? 'ارسال شد' : 'اعلان در دسترس/مجاز نیست'); },
  admFake() { state.update.info = { version: '99.0.0', notes: '• نمونه تغییرات\n• بهبود سرعت', url: 'https://github.com', page: 'https://github.com', size: 0, date: new Date().toISOString() }; save(); toast('کارت بروزرسانی در خانه نمایش داده می‌شود'); },
  async admRemote() { const c = await fetchRemoteConfig(); out('#admOut', c ? JSON.stringify(c, null, 2) : 'config ریموت پیدا نشد'); },
  admSql() { download('kifnet-export.sql', toSql(), 'application/sql;charset=utf-8'); toast('فایل SQL آماده شد'); },
  admJson() { download('kifnet-backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8'); },
  admImport() { const f = $('#admFile'); f.onchange = () => { const r = new FileReader(); r.onload = () => { try { const s = normalize(JSON.parse(r.result)); confirmSheet('بازیابی', 'داده‌های فعلی با فایل جایگزین شود؟', 'بازیابی', () => { replaceState(s); toast('بازیابی شد'); location.reload(); }, true); } catch (e) { toast('فایل نامعتبر است'); } }; r.readAsText(f.files[0]); }; f.click(); },
  admClearLog() { state.logs = []; save(); }
};
