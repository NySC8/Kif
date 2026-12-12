// src/support-ui.js — "مرکز پشتیبانی" inside the app: ticket list, live chat, attachments, rating, history page
import { Preferences } from '@capacitor/preferences';
import { SUPPORT, SUPPORT_CATEGORIES, SUPPORT_STATUS } from './support-config.js';
import { makeApi, supportMode, uuid } from './support-api.js';
import { ic, esc, field, selectOpts, openSheet, closeSheet, toast, confirmSheet, $, $$ } from './ui.js';
import { go, cur, rerender } from './nav.js';
import { notify, saveFile, platform, openExternal } from './native.js';
import { timeStr, relDay, d2, jshort } from './util.js';
import { APP_VERSION } from './config.js';
import { HISTORY } from './history.js';

const S = { connecting: false, api: null, uid: '', conn: 'connecting', tickets: [], unread: {}, msgs: {}, att: {}, unsub: null, settings: {}, outbox: [], used: false, err: '', booted: false, lastNotified: 0 };
const CAT = {}; SUPPORT_CATEGORIES.forEach(c => { CAT[c[0]] = c[1]; });
export const supportUnread = () => Object.keys(S.unread).reduce((n, k) => n + S.unread[k], 0);
const mode = supportMode;

async function loadLocal() {
  try { S.used = (await Preferences.get({ key: 'kifnet7_support_used' })).value === '1'; } catch (e) { /* ignore */ }
  try { S.outbox = JSON.parse((await Preferences.get({ key: 'kifnet7_outbox' })).value || '[]'); } catch (e) { S.outbox = []; }
}
const saveOutbox = () => { try { Preferences.set({ key: 'kifnet7_outbox', value: JSON.stringify(S.outbox) }); } catch (e) { /* ignore */ } };
async function markUsed() { S.used = true; try { await Preferences.set({ key: 'kifnet7_support_used', value: '1' }); } catch (e) { /* ignore */ } }

// ---------- connection ----------
async function connect() {
  if (mode() === 'off') return false;
  if (!S.api) { await loadLocal(); S.api = makeApi(); }
  try {
    S.uid = await S.api.init(); S.err = '';
    if (!S.unsub) S.unsub = S.api.subscribe(S.uid, onRealtime, st => { const was = S.conn; S.conn = st; paintConn(); if (st === 'online' && was !== 'online') { flushOutbox(); refreshTickets(); } });
    S.api.settings().then(s => { S.settings = s || {}; }).catch(() => {});
    await refreshTickets(true); await flushOutbox(); S.booted = true; return true;
  } catch (e) { S.conn = 'offline'; S.err = (e && e.message) || 'خطا'; paintConn(); return false; }
}
async function refreshTickets(quiet) {
  if (!S.api) return;
  try { S.tickets = await S.api.listTickets(); S.unread = await S.api.unreadCounts(); S.conn = S.conn === 'offline' ? 'online' : S.conn; } catch (e) { S.conn = 'offline'; }
  paintConn(); if (!quiet && cur().name === 'support') rerender();
}
function onRealtime(kind, p) {
  const row = p && p.new; if (!row) return;
  if (kind === 'message') {
    const list = S.msgs[row.ticket_id]; const open = cur().name === 'ticket' && cur().params.id === row.ticket_id;
    if (list) { const i = list.findIndex(m => m.id === row.id); if (i > -1) list[i] = Object.assign(list[i], row, { _s: '' }); else list.push(row); }
    if (row.sender === 'operator' && !row.read_at) {
      if (open) { S.api.markRead(row.ticket_id); row.read_at = new Date().toISOString(); } else { S.unread[row.ticket_id] = (S.unread[row.ticket_id] || 0) + 1; if (Date.now() - S.lastNotified > 4000) { S.lastNotified = Date.now(); notify('پاسخ جدید پشتیبانی', String(row.body || 'پیوست').slice(0, 80)); } }
    }
    if (open) renderMsgs();
  } else { const i = S.tickets.findIndex(t => t.id === row.id); if (i > -1) S.tickets[i] = row; else S.tickets.unshift(row); if (cur().name === 'support') rerender(); if (cur().name === 'ticket') paintHeader(); }
}
// called when the app opens / returns to foreground (only if the user has used support before: no anonymous accounts are created for nothing)
export async function supportWatcher() { if (mode() === 'off') return; await loadLocal(); if (!S.used && mode() !== 'demo') return; if (!S.api || !S.booted) await connect(); else await refreshTickets(); }

// ---------- views ----------
const pg = (title, inner, extra) => '<div class="page sup"><div class="top"><button class="iconbtn" data-act="back" aria-label="بازگشت">' + ic('chev', 20) + '</button><h2>' + esc(title) + '</h2><span class="grow"></span>' + (extra || '') + '</div>' + inner + '</div>';
const connLabel = { online: 'متصل', connecting: 'در حال اتصال…', offline: 'قطع (در تلاش برای اتصال)' };
const stBadge = s => '<span class="sup-badge st-' + s + '">' + esc(SUPPORT_STATUS[s] || s) + '</span>';
function paintConn() { $$('.supConn').forEach(e => { e.className = 'supConn conn ' + S.conn; e.textContent = connLabel[S.conn]; }); }

function supportView() {
  const m = mode(), st = S.settings;
  const demo = m === 'demo' ? '<div class="sup-demo">حالت نمایشی — پیام‌ها واقعی نیستند و به هیچ اپراتوری ارسال نمی‌شوند</div>' : '';
  const hero = '<div class="card glass sup-hero"><span class="ico big">' + ic('headset', 22) + '</span><div><b>مرکز پشتیبانی کیف‌نت</b><p>' + esc(st.welcome_text || 'مشکل یا پیشنهاد خود را بنویسید تا همکاران ما بررسی کنند.') + '</p></div></div>' +
    '<div class="card glass list"><div class="kv"><span>وضعیت پاسخ‌گویی</span><b>' + esc(st.status_text || 'در ساعات کاری') + '</b></div>' + (m !== 'off' ? '<div class="kv"><span>اتصال</span><b><span class="supConn conn ' + S.conn + '">' + connLabel[S.conn] + '</span></b></div>' : '') + '</div>';
  let acts = '<div class="row2">' + (m !== 'off' ? '<button class="btn" data-act="supNew">' + ic('plus', 18) + ' گفتگوی جدید</button>' : (SUPPORT.chatLink ? '<button class="btn" data-act="supLink">' + ic('send', 18) + ' گفتگو در پیام‌رسان</button>' : '')) + '<a class="btn ghost" href="tel:' + esc(SUPPORT.phone) + '">' + ic('phone', 18) + ' تماس تلفنی</a></div>';
  if (m === 'off') acts += '<p class="muted small c" style="line-height:2">گفتگوی آنلاین هنوز فعال نشده است. فعلاً از تماس تلفنی' + (SUPPORT.chatLink ? ' یا پیام‌رسان' : '') + ' استفاده کنید.</p>';
  let list = '';
  if (m !== 'off') {
    list = '<div class="sec"><b>گفتگوهای شما</b></div>' + (S.tickets.length ? S.tickets.map(t => '<button class="card glass sup-ticket" data-act="openTicket" data-id="' + t.id + '"><div class="between"><b>' + esc(t.subject) + '</b>' + stBadge(t.status) + '</div><div class="between"><small class="muted">' + esc(CAT[t.category] || '') + ' · ' + relDay(t.last_message_at) + ' ' + timeStr(t.last_message_at) + '</small>' + (S.unread[t.id] ? '<span class="sup-dot">' + d2(S.unread[t.id]) + '</span>' : '') + '</div></button>').join('') : '<p class="muted c">هنوز گفتگویی ندارید.</p>') + (S.err ? '<p class="small c" style="color:var(--out)">' + esc(S.err) + '</p>' : '');
  }
  return pg('پشتیبانی', demo + hero + acts + list + '<p class="muted small c" style="line-height:2;margin-top:14px">رمز عبور، رمز ۴ رقمی و اطلاعات کارت را هرگز در گفتگو ارسال نکنید. پشتیبانی هیچ‌وقت آن‌ها را نمی‌خواهد.</p>');
}
function ticketView() {
  const id = cur().params.id, t = S.tickets.find(x => x.id === id) || { subject: '…', status: 'open', category: 'general' };
  return '<div class="page sup chatpage"><div class="top"><button class="iconbtn" data-act="back" aria-label="بازگشت">' + ic('chev', 20) + '</button><div class="grow"><h2 class="sm" id="supTitle">' + esc(t.subject) + '</h2><small class="muted" id="supSub"></small></div><button class="iconbtn" data-act="supMenu" aria-label="گزینه‌ها">' + ic('settings', 20) + '</button></div>' + (mode() === 'demo' ? '<div class="sup-demo">حالت نمایشی</div>' : '') + '<div id="chatMsgs" class="chatmsgs"></div><div id="chatBar"></div><input type="file" id="chatFile" accept="image/jpeg,image/png,image/webp,application/pdf" hidden></div>';
}
function historyView() {
  return pg('تاریخچه و نسخه‌ها', '<p class="muted small" style="line-height:2">نسخه‌ی فعلی: <b dir="ltr">' + d2(APP_VERSION) + '</b></p>' + HISTORY.map((h, i) => '<div class="card glass hist"><div class="between"><b dir="ltr">' + d2(h.v) + '</b>' + (i === 0 ? '<span class="sup-badge st-answered">نسخه‌ی فعلی</span>' : '') + '<small class="muted">' + jshort(h.date) + '</small></div><ul>' + h.items.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>').join(''));
}
export const SUPPORT_VIEWS = { support: supportView, ticket: ticketView, history: historyView };

// ---------- chat rendering ----------
function paintHeader() {
  const id = cur().params.id, t = S.tickets.find(x => x.id === id); if (!t) return;
  const sub = $('#supSub'); if (sub) sub.innerHTML = esc(CAT[t.category] || '') + ' · ' + esc(SUPPORT_STATUS[t.status]) + ' · <span class="supConn conn ' + S.conn + '">' + connLabel[S.conn] + '</span>';
  const bar = $('#chatBar'); if (!bar) return;
  if (t.status === 'closed') bar.innerHTML = '<div class="chatclosed"><span>این گفتگو بسته شده است.</span>' + (t.rating ? '<b>امتیاز شما: ' + d2(t.rating) + ' از ۵</b>' : '<button class="chip on" data-act="supRate">ثبت امتیاز</button>') + '</div>';
  else if (!bar.querySelector('#chatIn')) bar.innerHTML = '<div class="chatbar"><button class="iconbtn" data-act="supAttach" aria-label="پیوست">' + ic('clip', 20) + '</button><textarea id="chatIn" rows="1" maxlength="2000" placeholder="پیام خود را بنویسید…"></textarea><button class="iconbtn send" data-act="supSend" aria-label="ارسال">' + ic('send', 20) + '</button></div>';
}
function tick(m) { if (m.sender !== 'user') return ''; if (m._s === 'sending') return '<span class="tk">در حال ارسال…</span>'; if (m._s === 'failed') return '<button class="tk bad" data-act="supRetry" data-id="' + m.id + '">ناموفق — تلاش مجدد</button>'; return '<span class="tk">' + (m.read_at ? '✓✓ خوانده شد' : '✓ ارسال شد') + '</span>'; }
function renderMsgs() {
  const id = cur().params.id, box = $('#chatMsgs'); if (!box) return;
  const list = (S.msgs[id] || []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 140; let last = '';
  box.innerHTML = list.length ? list.map(m => {
    const day = relDay(m.created_at), sep = day !== last ? '<div class="day c">' + esc(day) + '</div>' : ''; last = day;
    const att = m.has_attachment ? '<div class="att" data-att="' + m.id + '">' + (S.att[m.id] ? attHtml(m.id) : '<button class="chip" data-act="supLoadAtt" data-id="' + m.id + '">نمایش پیوست</button>') + '</div>' : '';
    return sep + '<div class="mb ' + (m.sender === 'user' ? 'me' : 'op') + '">' + att + (m.body ? '<div class="mt">' + esc(m.body) + '</div>' : '') + '<div class="mm"><span>' + timeStr(m.created_at) + '</span>' + tick(m) + '</div></div>';
  }).join('') : '<p class="muted c" style="margin-top:40px">پیام خود را بنویسید.</p>';
  paintHeader(); paintConn(); if (near || list.length < 2) box.scrollTop = box.scrollHeight;
}
function attHtml(id) { const a = S.att[id]; if (!a) return ''; return a.mime === 'application/pdf' ? '<button class="chip on" data-act="supSaveAtt" data-id="' + id + '">' + ic('download', 16) + ' ' + esc(a.name) + '</button>' : '<img src="data:' + a.mime + ';base64,' + a.data + '" alt="' + esc(a.name) + '">'; }

export async function afterSupportRender(c) {
  if (c.name === 'support') {
    if (!S.booted) { if (!S.connecting) { S.connecting = true; connect().finally(() => { S.connecting = false; if (cur().name === 'support') rerender(); }); } }
    else if (!c.refreshed) { c.refreshed = true; refreshTickets(); }
  }
  if (c.name === 'ticket') {
    const id = c.params.id; if (!S.api) { await connect(); }
    renderMsgs(); paintHeader();
    try { S.msgs[id] = merge(await S.api.getMessages(id), S.msgs[id]); S.api.markRead(id); S.unread[id] = 0; } catch (e) { /* offline */ }
    if (cur().name === 'ticket' && cur().params.id === id) renderMsgs();
  }
}
function merge(server, local) { const out = server.slice(); (local || []).forEach(m => { if ((m._s || Date.now() - new Date(m.created_at).getTime() < 60000) && !out.some(x => x.id === m.id)) out.push(m); }); return out; }

// ---------- sending ----------
const SENSITIVE = /(?:\d[ -]?){15,19}\d|رمز|پسورد|password|cvv|پین/i;
async function sendNow(m) {
  m._s = 'sending'; renderMsgs();
  try { await S.api.sendMessage({ id: m.id, ticketId: m.ticket_id, body: m.body, att: m._att || null }); m._s = ''; S.outbox = S.outbox.filter(x => x.id !== m.id); saveOutbox(); }
  catch (e) {
    const code = (e && (e.message || '')) + '';
    if (code.indexOf('ticket_closed') > -1) { m._s = 'failed'; S.outbox = S.outbox.filter(x => x.id !== m.id); toast('این گفتگو بسته شده است'); }
    else if (code.indexOf('rate_limited') > -1) { m._s = 'failed'; toast('پیام‌ها زیاد است؛ کمی صبر کنید'); }
    else { m._s = 'failed'; if (!S.outbox.some(x => x.id === m.id)) { S.outbox.push({ id: m.id, ticketId: m.ticket_id, body: m.body, att: m._att || null }); saveOutbox(); } S.conn = 'offline'; paintConn(); }
  }
  renderMsgs();
}
async function flushOutbox() {
  if (!S.api || !S.outbox.length) return;
  for (const o of S.outbox.slice()) {
    const list = S.msgs[o.ticketId] || (S.msgs[o.ticketId] = []); let m = list.find(x => x.id === o.id);
    if (!m) { m = { id: o.id, ticket_id: o.ticketId, sender: 'user', body: o.body, has_attachment: !!o.att, created_at: new Date().toISOString(), _att: o.att, _s: 'failed' }; list.push(m); if (o.att) S.att[o.id] = o.att; }
    await sendNow(m);
  }
}
function submitText(ticketId, body, att) {
  const m = { id: uuid(), ticket_id: ticketId, sender: 'user', body: body, has_attachment: !!att, created_at: new Date().toISOString(), read_at: null, _att: att || null, _s: 'sending' };
  (S.msgs[ticketId] || (S.msgs[ticketId] = [])).push(m); if (att) S.att[m.id] = att;
  sendNow(m);
}
async function prepAttachment(file) {
  const OK = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (OK.indexOf(file.type) < 0) throw new Error('فقط تصویر (JPG/PNG/WebP) یا PDF مجاز است');
  const read = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('خواندن فایل ناموفق بود')); r.readAsDataURL(f); });
  const url = await read(file);
  if (file.type === 'application/pdf') { if (file.size > 700000) throw new Error('حجم PDF حداکثر ۷۰۰ کیلوبایت'); return { name: file.name.slice(0, 100), mime: file.type, size: file.size, data: url.split(',')[1] }; }
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('تصویر نامعتبر است')); i.src = url; });
  const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let q = 0.82, data = '';
  for (let i = 0; i < 6; i++) { data = c.toDataURL('image/jpeg', q).split(',')[1]; if (data.length * 0.75 < 700000) break; q -= 0.12; }
  if (data.length * 0.75 >= 900000) throw new Error('حجم تصویر زیاد است');
  return { name: (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', size: Math.round(data.length * 0.75), data: data };
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'chatFile' || !e.target.files || !e.target.files[0]) return;
  const f = e.target.files[0]; e.target.value = '';
  try { const att = await prepAttachment(f); submitText(cur().params.id, '', att); } catch (x) { toast(x.message || 'پیوست نامعتبر است'); }
});

// ---------- actions ----------
const stars = n => [1, 2, 3, 4, 5].map(i => '<button type="button" class="star ' + (i <= n ? 'on' : '') + '" data-act="supStar" data-n="' + i + '" aria-label="' + i + '">' + ic('star', 28) + '</button>').join('');
let rating = 0;
export const supportActions = {
  supLink() { if (SUPPORT.chatLink) openExternal(SUPPORT.chatLink); },
  supNew() {
    openSheet('گفتگوی جدید', '<form class="form"><div class="sup-demo" ' + (mode() === 'demo' ? '' : 'hidden') + '>حالت نمایشی</div>' + field('دسته‌بندی', '<select name="cat">' + selectOpts(SUPPORT_CATEGORIES, 'general') + '</select>') + field('موضوع', '<input name="subject" required maxlength="120" minlength="3" placeholder="مثلاً: خروجی PDF باز نمی‌شود">') + field('توضیحات', '<textarea name="msg" rows="4" maxlength="2000" required placeholder="مشکل را کامل بنویسید. رمز و اطلاعات کارت ننویسید."></textarea>') + '<button class="btn">شروع گفتگو</button></form>', async (f, fd) => {
      const subject = fd.get('subject').toString().trim(), msg = fd.get('msg').toString().trim(); if (subject.length < 3 || !msg) return toast('موضوع و توضیحات را کامل کنید');
      const go2 = async () => {
        try {
          if (!S.api) await connect(); closeSheet(); toast('در حال ایجاد گفتگو…');
          const t = await S.api.createTicket({ subject: subject, category: fd.get('cat'), appVersion: APP_VERSION, platform: platform });
          await markUsed(); S.tickets.unshift(t); S.msgs[t.id] = []; go('ticket', { id: t.id }); submitText(t.id, msg, null);
        } catch (e) { toast('ایجاد گفتگو ناموفق بود: ' + ((e && e.message) || '')); }
      };
      if (SENSITIVE.test(msg + ' ' + subject)) confirmSheet('هشدار امنیتی', 'به‌نظر می‌رسد متن شامل رمز یا شماره کارت است. این اطلاعات را هرگز ارسال نکنید. با همین متن ادامه می‌دهید؟', 'ارسال', go2); else go2();
    });
  },
  openTicket(el) { go('ticket', { id: el.dataset.id }); },
  supSend() {
    const inp = $('#chatIn'); if (!inp) return; const body = inp.value.trim(); if (!body) return;
    const run = () => { inp.value = ''; submitText(cur().params.id, body, null); };
    if (SENSITIVE.test(body)) confirmSheet('هشدار امنیتی', 'به‌نظر می‌رسد پیام شامل رمز یا شماره کارت است. ارسال نکنید؛ پشتیبانی هرگز این‌ها را نمی‌خواهد. باز هم ارسال شود؟', 'ارسال', run); else run();
  },
  supRetry(el) { const id = cur().params.id, m = (S.msgs[id] || []).find(x => x.id === el.dataset.id); if (m) sendNow(m); },
  supAttach() { const f = $('#chatFile'); if (f) f.click(); },
  async supLoadAtt(el) { const id = el.dataset.id; try { const a = await S.api.getAttachment(id); if (a) { S.att[id] = a; renderMsgs(); } } catch (e) { toast('بارگیری پیوست ناموفق بود'); } },
  supSaveAtt(el) { const a = S.att[el.dataset.id]; if (!a) return; const bin = atob(a.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); saveFile(a.name, u8, a.mime).catch(() => toast('ذخیره ناموفق بود')); },
  supMenu() {
    const t = S.tickets.find(x => x.id === cur().params.id); if (!t) return;
    openSheet('گزینه‌های گفتگو', '<div class="form"><div class="card glass list"><div class="kv"><span>وضعیت</span><b>' + esc(SUPPORT_STATUS[t.status]) + '</b></div><div class="kv"><span>دسته</span><b>' + esc(CAT[t.category] || '') + '</b></div></div>' + (t.status !== 'closed' ? '<button class="btn danger" data-act="supClose">بستن گفتگو</button>' : '') + '</div>');
  },
  supClose() { rating = 0; openSheet('بستن گفتگو', '<div class="form"><p class="muted c">کیفیت پاسخ‌گویی را ارزیابی کنید (اختیاری)</p><div class="stars" id="stars">' + stars(0) + '</div><button class="btn" data-act="supCloseDo">بستن گفتگو</button></div>'); },
  supRate() { rating = 0; openSheet('امتیاز به پشتیبانی', '<div class="form"><div class="stars" id="stars">' + stars(0) + '</div><button class="btn" data-act="supRateDo">ثبت امتیاز</button></div>'); },
  supStar(el) { rating = +el.dataset.n; $('#stars').innerHTML = stars(rating); },
  async supCloseDo() { const id = cur().params.id; try { await S.api.closeTicket(id, rating || null); const t = S.tickets.find(x => x.id === id); if (t) { t.status = 'closed'; if (rating) t.rating = rating; } closeSheet(); paintHeader(); toast('گفتگو بسته شد'); } catch (e) { toast('بستن ناموفق بود'); } },
  async supRateDo() { const id = cur().params.id; if (!rating) return toast('امتیاز را انتخاب کنید'); try { await S.api.rateTicket(id, rating); const t = S.tickets.find(x => x.id === id); if (t) t.rating = rating; closeSheet(); paintHeader(); toast('ممنون از امتیاز شما'); } catch (e) { toast('ثبت ناموفق بود'); } }
};
