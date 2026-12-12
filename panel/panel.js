// panel/panel.js — operator panel (separate from the user app). Login = Supabase Auth (e-mail + password).
import './panel.css';
import { makeApi, supportMode, uuid } from '../src/support-api.js';
import { SUPPORT, SUPPORT_CATEGORIES, SUPPORT_STATUS, SUPPORT_PRIORITY } from '../src/support-config.js';
import { jshort, timeStr, d2 } from '../src/util.js';

const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAT = {}; SUPPORT_CATEGORIES.forEach(c => { CAT[c[0]] = c[1]; });
const opts = (list, sel, all) => (all ? '<option value="">' + all + '</option>' : '') + list.map(o => '<option value="' + esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
const A = { api: null, me: null, tab: 'tickets', tickets: [], ops: [], canned: [], f: { status: '', category: '', assigned: '' }, q: '', sel: null, msgs: [], att: {}, unsub: null };
const root = $('#app');

async function boot() {
  if (supportMode() === 'off') { root.innerHTML = '<div class="login"><h2>پنل پشتیبانی</h2><p>اتصال به سرور تنظیم نشده است. مقدار url و anonKey را در src/support-config.js وارد کنید و پنل را دوباره بسازید.</p></div>'; return; }
  A.api = makeApi();
  try { A.me = await A.api.opMe(); } catch (e) { A.me = null; }
  A.me ? start() : loginView();
}
function loginView(err) {
  root.innerHTML = (supportMode() === 'demo' ? '<div class="demo">حالت نمایشی — داده‌ها واقعی نیستند</div>' : '') + '<form class="login" id="lf"><h2>ورود اپراتور — کیف‌نت</h2><label>ایمیل</label><input name="e" type="email" dir="ltr" required autocomplete="username"><label>رمز عبور</label><input name="p" type="password" dir="ltr" required autocomplete="current-password"><p style="color:var(--bad);min-height:20px">' + esc(err || '') + '</p><button class="btn" style="width:100%">ورود</button></form>';
  $('#lf').addEventListener('submit', async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await A.api.opLogin(f.get('e'), f.get('p')); A.me = await A.api.opMe(); if (!A.me || A.me.active === false) { await A.api.opLogout(); return loginView('این حساب دسترسی اپراتور ندارد.'); } start(); }
    catch (x) { loginView('ورود ناموفق: ' + (x.message || '')); }
  });
}
async function start() {
  A.ops = await A.api.opOperators().catch(() => []); A.canned = await A.api.opCanned().catch(() => []);
  A.unsub = A.api.subscribe(A.me.user_id, (k, p) => { loadTickets(); if (k === 'message' && A.sel && p.new && p.new.ticket_id === A.sel.id) openTicket(A.sel.id, true); }, () => {});
  shell(); loadTickets();
}
function shell() {
  const admin = A.me.role === 'admin';
  root.innerHTML = (supportMode() === 'demo' ? '<div class="demo">حالت نمایشی — داده‌ها واقعی نیستند</div>' : '') + '<header><h1>پنل پشتیبانی کیف‌نت</h1><nav>' + [['tickets', 'گفتگوها'], ['canned', 'پیام‌های آماده'], ['report', 'گزارش عملکرد']].concat(admin ? [['audit', 'تاریخچه اقدامات'], ['settings', 'تنظیمات']] : []).map(t => '<button data-t="' + t[0] + '" class="' + (A.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</nav><span>' + esc(A.me.name) + ' (' + (admin ? 'مدیر' : 'اپراتور') + ')</span><button class="btn ghost" id="lo">خروج</button></header><main id="main"></main>';
  root.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { A.tab = b.dataset.t; shell(); }));
  $('#lo').addEventListener('click', async () => { if (A.unsub) A.unsub(); await A.api.opLogout(); A.me = null; loginView(); });
  ({ tickets: ticketsView, canned: cannedView, report: reportView, audit: auditView, settings: settingsView })[A.tab]();
}
async function loadTickets() {
  try { A.tickets = A.q ? await A.api.opSearch(A.q) : await A.api.opTickets(Object.assign({}, A.f, { me: A.me.user_id })); } catch (e) { A.tickets = []; }
  if (A.tab === 'tickets') paintList();
}
const opName = id => { const o = A.ops.find(x => x.user_id === id); return o ? o.name : '—'; };
function ticketsView() {
  $('#main').innerHTML = '<div class="cols"><div class="list"><div class="filters"><select id="fs">' + opts(Object.keys(SUPPORT_STATUS).map(k => [k, SUPPORT_STATUS[k]]), A.f.status, 'همه‌ی وضعیت‌ها') + '</select><select id="fc">' + opts(SUPPORT_CATEGORIES, A.f.category, 'همه‌ی دسته‌ها') + '</select><select id="fa" class="full">' + opts([['me', 'اختصاص‌یافته به من'], ['none', 'بدون اپراتور']], A.f.assigned, 'همه') + '</select><input id="q" class="full" placeholder="جستجو در موضوع و متن گفتگوها…" value="' + esc(A.q) + '"></div><div id="tl"></div></div><div class="conv" id="conv"><div class="empty">یک گفتگو را انتخاب کنید</div></div></div>';
  const re = () => { A.f.status = $('#fs').value; A.f.category = $('#fc').value; A.f.assigned = $('#fa').value; loadTickets(); };
  ['fs', 'fc', 'fa'].forEach(i => $('#' + i).addEventListener('change', re));
  let tm; $('#q').addEventListener('input', e => { clearTimeout(tm); tm = setTimeout(() => { A.q = e.target.value.trim(); loadTickets(); }, 400); });
  paintList(); if (A.sel) openTicket(A.sel.id, true);
}
function paintList() {
  const box = $('#tl'); if (!box) return;
  box.innerHTML = A.tickets.length ? A.tickets.map(t => '<button class="t ' + (A.sel && A.sel.id === t.id ? 'on' : '') + '" data-id="' + t.id + '"><div class="row"><b>' + esc(t.subject) + '</b><span class="badge ' + t.status + '">' + esc(SUPPORT_STATUS[t.status]) + '</span></div><div class="row"><small>' + esc(CAT[t.category] || '') + ' · ' + esc(opName(t.assigned_to)) + '</small>' + (t.priority !== 'normal' ? '<span class="badge ' + t.priority + '">' + esc(SUPPORT_PRIORITY[t.priority]) + '</span>' : '') + '</div><small>' + jshort(t.last_message_at) + ' ' + timeStr(t.last_message_at) + '</small></button>').join('') : '<div class="empty">گفتگویی پیدا نشد</div>';
  box.querySelectorAll('.t').forEach(b => b.addEventListener('click', () => openTicket(b.dataset.id)));
}
async function openTicket(id, keep) {
  A.sel = A.tickets.find(t => t.id === id) || A.sel; if (!A.sel) return;
  try { A.msgs = await A.api.getMessages(id); A.api.markRead(id); } catch (e) { A.msgs = []; }
  const t = A.sel, conv = $('#conv'); if (!conv) return;
  const keepText = keep && $('#rt') ? $('#rt').value : '';
  conv.innerHTML = '<div class="chead"><div class="title">' + esc(t.subject) + ' <small style="font-weight:400">(' + esc(t.platform || '') + ' ' + esc(t.app_version || '') + ')</small></div><select id="cs">' + opts(Object.keys(SUPPORT_STATUS).map(k => [k, SUPPORT_STATUS[k]]), t.status) + '</select><select id="cp">' + opts(Object.keys(SUPPORT_PRIORITY).map(k => [k, SUPPORT_PRIORITY[k]]), t.priority) + '</select><select id="cc">' + opts(SUPPORT_CATEGORIES, t.category) + '</select><select id="ca">' + opts(A.ops.map(o => [o.user_id, o.name]), t.assigned_to || '', 'بدون اپراتور') + '</select></div><div class="msgs" id="ms">' + A.msgs.map(m => '<div class="mb ' + m.sender + '">' + (m.has_attachment ? '<div data-att="' + m.id + '">' + (A.att[m.id] ? attHtml(m.id) : '<button class="btn ghost" data-load="' + m.id + '">نمایش پیوست</button>') + '</div>' : '') + esc(m.body) + '<small>' + jshort(m.created_at) + ' ' + timeStr(m.created_at) + (m.sender === 'operator' ? (m.read_at ? ' · خوانده شد' : '') : '') + '</small></div>').join('') + '</div><div class="reply"><select id="cr" class="full">' + opts(A.canned.map(c => [c.id, c.title]), '', 'پیام‌های آماده…') + '</select><textarea id="rt" rows="2" placeholder="پاسخ…" ' + (t.status === 'closed' ? 'disabled' : '') + '>' + esc(keepText) + '</textarea><button class="btn" id="rs" ' + (t.status === 'closed' ? 'disabled' : '') + '>ارسال</button></div>';
  const ms = $('#ms'); ms.scrollTop = ms.scrollHeight;
  const upd = f => async () => { await A.api.opSetTicket(t.id, f()); loadTickets(); const i = A.tickets.findIndex(x => x.id === t.id); };
  $('#cs').addEventListener('change', e => A.api.opSetTicket(t.id, { status: e.target.value, closed_at: e.target.value === 'closed' ? new Date().toISOString() : null }).then(loadTickets));
  $('#cp').addEventListener('change', e => A.api.opSetTicket(t.id, { priority: e.target.value }).then(loadTickets));
  $('#cc').addEventListener('change', e => A.api.opSetTicket(t.id, { category: e.target.value }).then(loadTickets));
  $('#ca').addEventListener('change', e => A.api.opSetTicket(t.id, { assigned_to: e.target.value || null }).then(loadTickets));
  $('#cr').addEventListener('change', e => { const c = A.canned.find(x => x.id === e.target.value); if (c) $('#rt').value = c.body; });
  $('#rs').addEventListener('click', async () => { const body = $('#rt').value.trim(); if (!body) return; $('#rs').disabled = true; try { await A.api.opSendReply({ id: uuid(), ticketId: t.id, body: body }); $('#rt').value = ''; await loadTickets(); openTicket(t.id); } catch (e) { alert('ارسال ناموفق: ' + (e.message || '')); $('#rs').disabled = false; } });
  conv.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', async () => { const a = await A.api.getAttachment(b.dataset.load); if (a) { A.att[b.dataset.load] = a; openTicket(t.id, true); } }));
}
function attHtml(id) { const a = A.att[id]; return a.mime === 'application/pdf' ? '<a class="btn ghost" download="' + esc(a.name) + '" href="data:application/pdf;base64,' + a.data + '">' + esc(a.name) + '</a>' : '<img src="data:' + a.mime + ';base64,' + a.data + '">'; }
function cannedView() {
  $('#main').innerHTML = '<div class="card"><h3>افزودن پیام آماده</h3><div class="grid2"><input id="ct" placeholder="عنوان" maxlength="60"><input id="cb" placeholder="متن" maxlength="1000"></div><p><button class="btn" id="ca2">افزودن</button></p></div><div class="card"><table><tr><th>عنوان</th><th>متن</th><th></th></tr>' + A.canned.map(c => '<tr><td>' + esc(c.title) + '</td><td>' + esc(c.body) + '</td><td><button class="btn bad" data-d="' + c.id + '">حذف</button></td></tr>').join('') + '</table></div>';
  $('#ca2').addEventListener('click', async () => { const t = $('#ct').value.trim(), b = $('#cb').value.trim(); if (!t || !b) return; await A.api.opAddCanned(t, b); A.canned = await A.api.opCanned(); cannedView(); });
  document.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', async () => { await A.api.opDelCanned(b.dataset.d); A.canned = await A.api.opCanned(); cannedView(); }));
}
async function reportView() {
  const r = await A.api.opReport().catch(() => []);
  $('#main').innerHTML = '<div class="card"><h3>گزارش عملکرد اپراتورها</h3><table><tr><th>اپراتور</th><th>پاسخ‌ها</th><th>گفتگوهای بسته‌شده</th><th>میانگین امتیاز</th></tr>' + r.map(x => '<tr><td>' + esc(x.name) + '</td><td>' + d2(x.replies) + '</td><td>' + d2(x.closed) + '</td><td>' + (x.avg_rating == null ? '—' : d2(x.avg_rating)) + '</td></tr>').join('') + '</table></div>';
}
async function auditView() {
  const r = await A.api.opAudit().catch(() => []);
  $('#main').innerHTML = '<div class="card"><h3>تاریخچه اقدامات مدیریتی</h3><table><tr><th>زمان</th><th>اپراتور</th><th>اقدام</th><th>جزئیات</th></tr>' + r.map(x => '<tr><td>' + jshort(x.created_at) + ' ' + timeStr(x.created_at) + '</td><td>' + esc(opName(x.actor)) + '</td><td>' + esc(x.action) + '</td><td dir="ltr">' + esc(JSON.stringify(x.meta || {})) + '</td></tr>').join('') + '</table></div>';
}
async function settingsView() {
  const s = await A.api.settings().catch(() => ({}));
  $('#main').innerHTML = '<div class="card"><h3>متن‌های نمایش‌داده‌شده به کاربران</h3><label>وضعیت پاسخ‌گویی</label><input id="s1" maxlength="120" value="' + esc(s.status_text || '') + '"><label>پیام خوشامد</label><textarea id="s2" rows="3" maxlength="300">' + esc(s.welcome_text || '') + '</textarea><p><button class="btn" id="sv">ذخیره</button></p></div>';
  $('#sv').addEventListener('click', async () => { await A.api.opSaveSetting('status_text', $('#s1').value); await A.api.opSaveSetting('welcome_text', $('#s2').value); alert('ذخیره شد'); });
}
boot();
