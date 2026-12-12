// src/admin.js — hidden admin area (2 admins). Open: More > About > tap the version number 7 times.
import { state, save, log, normalize, replaceState, repo, repoReady } from './store.js';
import { ADMIN } from './admin-config.js';
import { hashSecret, safeEqual, randomHex, HASH_ROUNDS } from './sha.js';
import { openSheet, closeSheet, toast, confirmSheet, esc, ic, $ } from './ui.js';
import { APP_VERSION, APP_BUILD, urlsFor } from './config.js';
import { checkUpdate, fetchRemoteConfig } from './updater.js';
import { notify, platform, smsSupported, readSms, saveFile, isNative } from './native.js';
import { parseBankSms } from './sms.js';
import { jshort, num } from './util.js';
import { Preferences } from '@capacitor/preferences';

// ---------- roles ----------
// OWNER (built into the app): full access + the "مدیران" tab to add/remove admins and switch their permissions on/off.
// ADMINS: stored in data/admins.json of your public repo (hashes only). They only get the tabs the owner enabled.
export const PERMS = [['over', 'نمای کلی'], ['sms', 'پیامک'], ['ann', 'اعلان‌ها'], ['upd', 'بروزرسانی'], ['data', 'دیتابیس'], ['log', 'گزارش']];
let session = null, draft = null, suggested = '';
async function loadAdmins() {
  if (repoReady() && !state.remote.adminsPending) {
    try { const r = await Promise.race([fetch(urlsFor(repo()).admins + '?t=' + Date.now(), { cache: 'no-store' }), new Promise((_, rej) => setTimeout(() => rej(new Error('t')), 8000))]); if (r.ok) { const j = await r.json(); if (Array.isArray(j.admins)) { state.remote.admins = j.admins; save(); return j.admins; } } } catch (e) { /* fall back */ }
  }
  return state.remote.admins || ADMIN.seed;
}
const syncLocal = () => { state.remote.admins = JSON.parse(JSON.stringify(draft)); state.remote.adminsPending = true; save(); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export function openAdminLogin(onOk) {
  openSheet('ورود مدیریت', '<form class="form"><label class="fld"><span>نام کاربری</span><input name="u" autocomplete="off" autocapitalize="off" dir="ltr"></label><label class="fld"><span>رمز عبور</span><input name="p" type="password" autocomplete="off" dir="ltr"></label><button class="btn">ورود</button></form>', async (f, fd) => {
    const sec = state.security, now = Date.now();
    if (sec.adminLockUntil > now) { toast('به‌دلیل تلاش ناموفق، موقتاً قفل است'); return; }
    const u = String(fd.get('u') || '').trim().toLowerCase(), p = String(fd.get('p') || '');
    toast('در حال بررسی…'); await sleep(40);
    let found = null;
    const o = ADMIN.owner;
    if (safeEqual(hashSecret(u, o.salt + ':u', o.rounds), o.user) && safeEqual(hashSecret(p, o.salt + ':p', o.rounds), o.pass)) found = { name: u, owner: true, perms: {} };
    else {
      const list = await loadAdmins();
      for (const e of list) {
        if (safeEqual(hashSecret(u, e.salt + ':u', e.rounds || HASH_ROUNDS), e.user) && safeEqual(hashSecret(p, e.salt + ':p', e.rounds || HASH_ROUNDS), e.pass)) { found = { name: e.name || u, owner: false, perms: e.perms || {} }; break; }
      }
    }
    if (found) { session = found; draft = null; sec.adminFails = 0; save(); closeSheet(); log('admin login: ' + found.name); onOk(); }
    else { sec.adminFails++; if (sec.adminFails >= 5) { sec.adminLockUntil = now + 15 * 60000; sec.adminFails = 0; } save(); toast('اطلاعات ورود نادرست است'); }
  });
}
const can = k => !!session && (session.owner || !!session.perms[k]);

export function toSql() {
  const q = v => (v === null || v === undefined || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
  const L = ['-- Kif Net export ' + new Date().toISOString(), 'BEGIN TRANSACTION;'];
  state.accounts.forEach(a => L.push('INSERT INTO accounts (id,name,type,opening_balance,card) VALUES (' + [a.id, a.name, a.type, a.balance, a.card].map(q).join(',') + ');'));
  state.transactions.forEach(t => L.push('INSERT INTO transactions (id,type,amount,title,category,account_id,to_account_id,note,occurred_at,source) VALUES (' + [t.id, t.type, t.amount, t.title, t.category, t.accountId, t.toAccountId, t.note, t.date, t.src].map(q).join(',') + ');'));
  state.budgets.forEach(b => L.push('INSERT INTO budgets (id,amount,category,account_id,month) VALUES (' + [b.id, b.amount, b.category, b.accountId, b.month].map(q).join(',') + ');'));
  state.obligations.forEach(o => L.push('INSERT INTO obligations (id,title,kind,amount,due,done) VALUES (' + [o.id, o.title, o.kind, o.amount, o.due, o.done ? 1 : 0].map(q).join(',') + ');'));
  L.push('COMMIT;'); return L.join('\n');
}
const dl = (n, t, m) => saveFile(n, t, m).catch(() => toast('ذخیره فایل ناموفق بود'));

const kv = (a, b) => '<div class="kv"><span>' + a + '</span><b>' + b + '</b></div>';
export function adminView(tab) {
  if (!session) return '<p class="muted c">نشست منقضی شد؛ دوباره وارد شوید.</p>';
  const tabs = PERMS.filter(t => can(t[0])).map(t => t.slice()); if (session.owner) tabs.push(['own', 'مدیران']);
  if (!tabs.length) return '<div class="card glass c"><span class="ico big">' + ic('lock', 22) + '</span><p>سلام ' + esc(session.name) + '؛ هنوز هیچ دسترسی‌ای برای شما فعال نشده است. از مالک بخواهید دسترسی‌ها را روشن کند.</p></div>';
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
  const bar = '<div class="chips scroll">' + tabs.map(t => '<button class="chip ' + (t[0] === tab ? 'on' : '') + '" data-act="adminTab" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
  const u = state.update, a = state.remote.announcement || {};
  let body = '';
  if (tab === 'over') {
    body = '<div class="card glass list">' + kv('نقش', session.owner ? 'مالک' : 'مدیر') + kv('نسخه', '<span dir="ltr">' + esc(APP_VERSION) + (APP_BUILD ? ' (build ' + APP_BUILD + ')' : '') + '</span>') + kv('پلتفرم', esc(platform)) + kv('ریپوی نسخه‌ها', '<span dir="ltr">' + esc(repoReady() ? repo() : 'تنظیم نشده') + '</span>') + kv('کاربر برنامه', '<span dir="ltr">@' + esc(state.profile.username || '—') + '</span>') + kv('تراکنش‌ها', num(state.transactions.length)) + kv('حساب‌ها', num(state.accounts.length)) + kv('پیامک ثبت‌شده', num(Object.keys(state.sms.imported).length)) + kv('خواندن پیامک', smsSupported ? 'فعال' : 'غیرفعال در این بیلد') + kv('حجم داده', num(Math.round(JSON.stringify(state).length / 1024)) + ' KB') + '</div>' + (session.owner ? '<div class="card glass"><label class="fld"><span>ریپوی نسخه‌ها (نام‌کاربری/نام‌ریپو)</span><input id="repoIn" dir="ltr" autocapitalize="off" value="' + esc(repo()) + '"></label><button class="btn ghost" data-act="admRepoSave">ذخیره‌ی ریپو</button></div>' : '');
  } else if (tab === 'sms') {
    body = '<div class="card glass"><h4>پنل پیامک</h4><p class="muted small" style="line-height:1.9">' + (smsSupported ? 'خواندن صندوق پیامک فعال است.' : 'این بیلد مجوز خواندن پیامک ندارد (برای جلوگیری از بلاک Play Protect). برای فعال‌کردن، بیلد را با sms=true بسازید.') + '</p><textarea id="admSmsTxt" rows="5" placeholder="متن یک پیامک بانکی را اینجا بچسبانید…"></textarea><div class="row2"><button class="btn" data-act="admSmsTest">تحلیل متن</button><button class="btn ghost" data-act="admSmsInbox">۲۰ پیامک اخیر</button></div><pre id="admSmsOut" class="pre"></pre></div>';
  } else if (tab === 'ann') {
    body = '<div class="card glass"><h4>پنل اعلانات</h4><p class="muted small" style="line-height:1.9">اعلان برای همه‌ی کاربران منتشر می‌شود؛ کاربران در اولین بازشدن برنامه یک کارت و یک نوتیفیکیشن می‌بینند.</p><label class="fld"><span>عنوان</span><input id="annTitle" maxlength="60" value="' + esc(a.title || '') + '"></label><label class="fld"><span>متن</span><textarea id="annBody" rows="4" maxlength="400">' + esc(a.body || '') + '</textarea></label>' + tokField() + '<div class="row2"><button class="btn" data-act="admAnnPublish">انتشار برای همه</button><button class="btn ghost" data-act="admAnnClear">برداشتن اعلان</button></div><button class="btn ghost" data-act="admAnnTest">اعلان آزمایشی روی این گوشی</button><pre id="admOut" class="pre"></pre></div>';
  } else if (tab === 'upd') {
    body = '<div class="card glass list">' + kv('آخرین بررسی', u.lastCheck ? jshort(u.lastCheck) : '—') + kv('نسخه یافت‌شده', '<span dir="ltr">' + esc(u.info ? u.info.version : 'جدیدتر نیست') + '</span>') + '</div><div class="row2"><button class="btn" data-act="admCheck">بررسی اکنون</button><button class="btn ghost" data-act="admFake">شبیه‌سازی نسخه جدید</button></div><button class="btn ghost" data-act="admRemote">خواندن اطلاعیه‌ی ریموت</button><pre id="admOut" class="pre"></pre>';
  } else if (tab === 'data') {
    body = '<div class="card glass list"><button class="rowbtn" data-act="admSql">' + ic('database') + '<span class="lbl">خروجی SQL (data/schema.sql)</span></button><button class="rowbtn" data-act="admJson">' + ic('download') + '<span class="lbl">پشتیبان کامل JSON</span></button><button class="rowbtn" data-act="admImport">' + ic('upload') + '<span class="lbl">بازیابی از JSON</span></button></div><input type="file" id="admFile" accept=".json,application/json" hidden>';
  } else if (tab === 'own') {
    if (!draft) draft = JSON.parse(JSON.stringify(state.remote.admins || ADMIN.seed));
    body = '<div class="card glass"><h4>مدیریت مدیران (فقط مالک)</h4>' + (state.remote.adminsPending ? '<p class="small" style="color:var(--out)">تغییرات هنوز منتشر نشده؛ روی این گوشی اعمال شده ولی گوشی‌های دیگر تا «انتشار تغییرات» نمی‌بینند.</p>' : '') + '<p class="muted small" style="line-height:1.9">هر مدیر فقط به بخش‌هایی که اینجا روشن می‌کنید دسترسی دارد. تغییرات بعد از «انتشار تغییرات» روی همه‌ی گوشی‌ها اعمال می‌شود.</p></div>' +
      (draft.length ? draft.map((e, i) => '<div class="card glass"><div class="between"><b dir="ltr">' + esc(e.name) + '</b><button class="chip danger" data-act="admDel" data-i="' + i + '">حذف</button></div>' + PERMS.map(pm => '<div class="rowbtn static"><span class="lbl">' + pm[1] + '</span><button class="sw ' + ((e.perms || {})[pm[0]] ? 'on' : '') + '" data-act="admPerm" data-i="' + i + '" data-k="' + pm[0] + '" role="switch"><i></i></button></div>').join('') + '</div>').join('') : '<p class="muted c">مدیری ثبت نشده</p>') +
      '<div class="card glass"><h4>افزودن مدیر</h4><label class="fld"><span>نام کاربری</span><input id="admNewUser" dir="ltr" autocapitalize="off" autocomplete="off"></label><label class="fld"><span>رمز عبور</span><input id="admNewPass" type="password" dir="ltr" autocomplete="new-password"></label><button class="btn ghost" data-act="admAdd">افزودن به فهرست</button></div>' +
      '<div class="card glass">' + tokField() + '<button class="btn" data-act="admPublishAdmins">انتشار تغییرات</button><pre id="admOut" class="pre"></pre></div>';
  } else {
    body = '<div class="card glass"><pre class="pre">' + (state.logs.slice().reverse().map(l => esc(new Date(l.t).toISOString().slice(5, 19).replace('T', ' ') + '  ' + l.m)).join('\n') || 'خالی') + '</pre></div><button class="btn ghost" data-act="admClearLog">پاک‌کردن گزارش</button>';
  }
  return bar + body;
}
const tokField = () => '<label class="fld"><span>توکن گیت‌هاب (فقط روی همین گوشی ذخیره می‌شود)</span><input id="annTok" type="password" dir="ltr" autocomplete="off" placeholder="github_pat_…"></label><small id="tokState" class="muted"></small><div class="row2"><button type="button" class="btn ghost" data-act="admTokCheck">بررسی توکن</button><button type="button" class="btn ghost" data-act="admTokDel">حذف توکن</button></div>';
const out = (id, t) => { const e = $(id); if (e) e.textContent = t; };
const b64 = s => btoa(unescape(encodeURIComponent(s)));
async function ghErr(r) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { /* ignore */ } return r.status + (m ? ' - ' + m : ''); }
async function ghPut(path, obj, token) {
  const url = urlsFor(repo()).api + '/contents/' + path, H = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
  let sha; const g = await fetch(url, { headers: H, cache: 'no-store' });
  if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw new Error(await ghErr(g));
  const body = { message: 'update ' + path, content: b64(JSON.stringify(obj, null, 2)) }; if (sha) body.sha = sha;
  const r = await fetch(url, { method: 'PUT', headers: H, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await ghErr(r));
}
const ghPublish = (announcement, token) => ghPut('data/announce.json', { announcement: announcement }, token);
async function savedToken() { try { return (await Preferences.get({ key: 'kifnet7_gh' })).value || ''; } catch (e) { return ''; } }
async function getToken() {
  const typed = ($('#annTok') && $('#annTok').value.trim()) || '';
  if (typed && typed !== '••••••••') { try { await Preferences.set({ key: 'kifnet7_gh', value: typed }); } catch (e) { /* ignore */ } return typed; }
  return savedToken();
}
// called after the admin page is drawn: shows that a token is already saved (it is never cleared by the app)
export async function afterAdminRender() {
  const f = $('#annTok'); if (!f) return;
  const t = await savedToken(); if (t && !f.value) { f.value = '••••••••'; const h = $('#tokState'); if (h) h.textContent = 'توکن ذخیره شده است ✓ (تا وقتی خودتان حذف نکنید می‌ماند)'; }
}
import { rerender } from './nav.js';
const rerenderAdmin = () => rerender();
export const adminActions = {
  admSmsTest() { const r = parseBankSms($('#admSmsTxt').value, 'test'); out('#admSmsOut', r ? JSON.stringify(r, null, 2) : 'تراکنش بانکی شناخته نشد'); },
  async admSmsInbox() {
    if (!smsSupported) { out('#admSmsOut', 'در این بیلد فعال نیست'); return; }
    try { const m = await readSms(20, 0); out('#admSmsOut', m.map(x => (x.address || '?') + ' → ' + JSON.stringify(parseBankSms(x.body, x.address))).join('\n') || 'خالی'); } catch (e) { out('#admSmsOut', 'خطا: ' + (e.message || e)); }
  },
  async admAnnPublish() {
    if (!can('ann')) return;
    const title = $('#annTitle').value.trim(), body = $('#annBody').value.trim(); let tok = '';
    if (!title || !body) return toast('عنوان و متن را بنویسید');
    tok = await getToken();
    if (!tok) return toast('توکن گیت‌هاب را وارد کنید');
    if (!repoReady()) return toast('ریپوی نسخه‌ها در config.js تنظیم نشده');
    out('#admOut', 'در حال انتشار…');
    try { await ghPublish({ id: String(Date.now()), title: title, body: body }, tok); state.remote.announcement = { id: String(Date.now()), title: title, body: body }; save(); out('#admOut', 'منتشر شد ✓\nکاربران حداکثر تا چند دقیقه بعد، با اولین بازشدن برنامه می‌بینند (کش گیت‌هاب).'); log('announcement published'); }
    catch (e) { out('#admOut', 'انتشار ناموفق بود:\n' + (e.message || e) + '\n\nراهنما: «بررسی توکن» را بزنید. توکن باید برای ریپوی ' + repo() + ' دسترسی Contents: Read and write داشته باشد.'); }
  },
  async admAnnClear() {
    if (!can('ann')) return;
    const tok = await getToken(); if (!tok) return toast('توکن گیت‌هاب را وارد کنید');
    try { await ghPublish({ id: '', title: '', body: '' }, tok); out('#admOut', 'اعلان برداشته شد'); } catch (e) { out('#admOut', 'ناموفق: ' + (e.message || e)); }
  },
  async admAnnTest() { const ok = await notify($('#annTitle').value || 'کیف‌نت', $('#annBody').value || 'اعلان آزمایشی'); out('#admOut', ok ? 'ارسال شد' : 'اعلان در دسترس/مجاز نیست'); },
  async admCheck() { out('#admOut', 'در حال بررسی…'); const r = await checkUpdate({ silentNotify: true }); out('#admOut', JSON.stringify(r, null, 2)); },
  admFake() { state.update.info = { version: '99.0.0', notes: '• نمونه تغییرات\n• بهبود سرعت', url: '', page: '', size: 0, date: new Date().toISOString(), fake: true }; save(); toast('کارت نمایشی بروزرسانی در خانه نشان داده می‌شود (فقط شبیه‌سازی؛ دانلود ندارد)'); },
  async admRemote() { const c = await fetchRemoteConfig(); out('#admOut', c ? JSON.stringify(c, null, 2) : 'اطلاعیه‌ی ریموت پیدا نشد'); },
  admSql() { dl('kifnet-export.sql', toSql(), 'application/sql;charset=utf-8'); },
  admJson() { dl('kifnet-backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8'); },
  admImport() { const f = $('#admFile'); f.onchange = () => { const r = new FileReader(); r.onload = () => { try { const s = normalize(JSON.parse(r.result)); confirmSheet('بازیابی', 'داده‌های فعلی با فایل جایگزین شود؟ (یک نسخه‌ی ایمنی از داده‌ی فعلی نگه‌داشته می‌شود)', 'بازیابی', async () => { await replaceState(s); toast('بازیابی شد'); location.reload(); }); } catch (e) { toast('فایل نامعتبر است'); } }; r.readAsText(f.files[0]); }; f.click(); },
  admClearLog() { state.logs = []; save(); },
  async admTokCheck() {
    const tok = await getToken(); if (!tok) return toast('اول توکن را وارد کنید');
    const H = { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, L = [];
    out('#admOut', 'در حال بررسی…');
    try {
      const me = await fetch('https://api.github.com/user', { headers: H, cache: 'no-store' });
      let login = '';
      if (me.ok) { login = (await me.json()).login; L.push('✓ توکن معتبر است؛ صاحب توکن: ' + login); } else L.push('✗ توکن نامعتبر/منقضی: ' + await ghErr(me));
      L.push('ریپوی تنظیم‌شده: ' + repo());
      const rp = await fetch(urlsFor(repo()).api, { headers: H, cache: 'no-store' });
      if (rp.ok) { const j = await rp.json(); L.push('✓ ریپو پیدا شد (' + (j.private ? 'خصوصی' : 'عمومی') + ')'); L.push(j.permissions && j.permissions.push ? '✓ دسترسی نوشتن دارد' : '✗ دسترسی نوشتن ندارد؛ در ساخت توکن Contents را روی Read and write بگذارید'); if (j.private) L.push('⚠ ریپو خصوصی است؛ کاربران نمی‌توانند بروزرسانی/اعلان بگیرند. باید Public باشد'); }
      else { L.push('✗ ریپو پیدا نشد (' + await ghErr(rp) + ')'); if (login) { L.push('→ شاید نام درست «' + login + '/Kif-releases» باشد'); suggested = login + '/Kif-releases'; } L.push('یا ریپو اشتباه ساخته شده، یا در توکن، این ریپو انتخاب نشده (Only select repositories).'); }
      const rl = await fetch(urlsFor(repo()).releases, { cache: 'no-store' });
      L.push(rl.ok ? '✓ آخرین Release عمومی: ' + (await rl.json()).tag_name : '✗ Release عمومی پیدا نشد (' + rl.status + ') — باید حداقل یک Release با فایل APK در این ریپو منتشر شده باشد');
    } catch (e) { L.push('خطای شبکه: ' + (e.message || e)); }
    out('#admOut', L.join('\n'));
    if (suggested) { const o = $('#admOut'); if (o) o.insertAdjacentHTML('afterend', '<button class="btn ghost" data-act="admRepoUse">استفاده از «' + esc(suggested) + '»</button>'); }
  },
  admRepoSave() { const v = ($('#repoIn').value || '').trim(); if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(v)) return toast('فرمت: نام‌کاربری/نام‌ریپو'); state.remote.repo = v; state.update.lastCheck = 0; save(); toast('ریپو ذخیره شد'); },
  admRepoUse() { if (!suggested) return; state.remote.repo = suggested; state.update.lastCheck = 0; save(); toast('ریپو تنظیم شد: ' + suggested); },
  async admTokDel() { try { await Preferences.remove({ key: 'kifnet7_gh' }); } catch (e) { /* ignore */ } const f = $('#annTok'); if (f) f.value = ''; const h = $('#tokState'); if (h) h.textContent = 'توکن حذف شد'; },
  admPerm(el) { if (!session || !session.owner) return; const e = draft[+el.dataset.i]; e.perms = e.perms || {}; e.perms[el.dataset.k] = !e.perms[el.dataset.k]; el.classList.toggle('on', !!e.perms[el.dataset.k]); syncLocal(); },
  admDel(el) { if (!session || !session.owner) return; const e = draft[+el.dataset.i]; confirmSheet('حذف مدیر', 'مدیر «' + e.name + '» حذف شود؟ (بعد از «انتشار تغییرات» اعمال می‌شود)', 'حذف', () => { draft.splice(+el.dataset.i, 1); syncLocal(); rerenderAdmin(); }, true); },
  admAdd() {
    if (!session || !session.owner) return;
    const u = $('#admNewUser').value.trim(), p = $('#admNewPass').value;
    if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return toast('نام کاربری فقط حروف انگلیسی/عدد (۳ تا ۲۰ کاراکتر)');
    if (p.length < 6) return toast('رمز حداقل ۶ کاراکتر باشد');
    if (draft.some(e => (e.name || '').toLowerCase() === u.toLowerCase())) return toast('این نام کاربری تکراری است');
    toast('در حال ثبت مدیر…');
    setTimeout(() => {
      const salt = randomHex(16);
      draft.push({ name: u, salt: salt, rounds: HASH_ROUNDS, user: hashSecret(u.toLowerCase(), salt + ':u', HASH_ROUNDS), pass: hashSecret(p, salt + ':p', HASH_ROUNDS), perms: {} });
      syncLocal(); toast('مدیر «' + u + '» ثبت شد. دسترسی‌هایش را روشن کنید و «انتشار تغییرات» را بزنید'); rerenderAdmin();
    }, 60);
  },
  async admPublishAdmins() {
    if (!session || !session.owner) return;
    const tok = await getToken(); if (!tok) return toast('توکن گیت‌هاب را وارد کنید');
    if (!repoReady()) return toast('ریپوی نسخه‌ها در config.js تنظیم نشده');
    out('#admOut', 'در حال انتشار…');
    try { await ghPut('data/admins.json', { admins: draft }, tok); await Preferences.set({ key: 'kifnet7_gh', value: tok }); state.remote.admins = JSON.parse(JSON.stringify(draft)); state.remote.adminsPending = false; save(); out('#admOut', 'منتشر شد ✓ تغییرات با ورود بعدی هر مدیر اعمال می‌شود.'); log('admins published'); }
    catch (e) { out('#admOut', 'انتشار ناموفق بود:\n' + (e.message || e) + '\n\nراهنما: «بررسی توکن» را بزنید. توکن باید برای ریپوی ' + repo() + ' دسترسی Contents: Read and write داشته باشد.'); }
  }
};

// every admin action is checked against the logged-in admin's permissions
const ACT_PERM = { admSmsTest: 'sms', admSmsInbox: 'sms', admAnnTest: 'ann', admAnnClear: 'ann', admCheck: 'upd', admFake: 'upd', admRemote: 'upd', admSql: 'data', admJson: 'data', admImport: 'data', admClearLog: 'log' };
Object.keys(ACT_PERM).forEach(k => { const f = adminActions[k]; adminActions[k] = function () { if (!can(ACT_PERM[k])) return toast('دسترسی ندارید'); return f.apply(this, arguments); }; });
