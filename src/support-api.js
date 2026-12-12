// src/support-api.js — ONE interface for the support system. Live = Supabase, Demo = in-memory sample data (clearly labelled).
import { createClient } from '@supabase/supabase-js';
import { Preferences } from '@capacitor/preferences';
import { SUPPORT } from './support-config.js';

export const supportConfigured = () => !!(SUPPORT.url && SUPPORT.anonKey);
export const supportMode = () => (supportConfigured() ? 'live' : SUPPORT.demo ? 'demo' : 'off');

const uuid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
export { uuid };

// session storage in Capacitor Preferences (survives app updates)
const storage = { getItem: async k => (await Preferences.get({ key: 'sb_' + k })).value, setItem: async (k, v) => { await Preferences.set({ key: 'sb_' + k, value: v }); }, removeItem: async k => { await Preferences.remove({ key: 'sb_' + k }); } };

function errMsg(e) { return (e && (e.message || e.error_description || e.code)) || String(e); }

// ====================== LIVE (Supabase) ======================
function liveApi() {
  const sb = createClient(SUPPORT.url, SUPPORT.anonKey, { auth: { storage: storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  const ok = r => { if (r.error) { const e = new Error(errMsg(r.error)); e.code = r.error.code; throw e; } return r.data; };
  const api = {
    mode: 'live',
    async init() {
      const s = (await sb.auth.getSession()).data.session;
      if (s) return s.user.id;
      const r = await sb.auth.signInAnonymously(); if (r.error) throw new Error(errMsg(r.error)); return r.data.user.id;
    },
    async settings() { const rows = ok(await sb.from('site_settings').select('key,value')); const o = {}; rows.forEach(x => { o[x.key] = x.value; }); return o; },
    async listTickets() { return ok(await sb.from('tickets').select('*').order('last_message_at', { ascending: false }).limit(100)); },
    async unreadCounts() { const rows = ok(await sb.from('messages').select('ticket_id').eq('sender', 'operator').is('read_at', null).limit(500)); const o = {}; rows.forEach(x => { o[x.ticket_id] = (o[x.ticket_id] || 0) + 1; }); return o; },
    async createTicket(t) { const r = ok(await sb.from('tickets').insert({ subject: t.subject, category: t.category, app_version: t.appVersion, platform: t.platform }).select('*').single()); return r; },
    async getMessages(ticketId) { return ok(await sb.from('messages').select('*').eq('ticket_id', ticketId).order('created_at', { ascending: true }).limit(500)); },
    async sendMessage(m) { ok(await sb.rpc('send_message', { p_id: m.id, p_ticket: m.ticketId, p_body: m.body || '', p_name: m.att ? m.att.name : null, p_mime: m.att ? m.att.mime : null, p_size: m.att ? m.att.size : null, p_data: m.att ? m.att.data : null })); },
    async getAttachment(messageId) { const r = ok(await sb.from('attachments').select('name,mime,size,data').eq('message_id', messageId).single()); return r; },
    async markRead(ticketId) { await sb.rpc('mark_read', { p_ticket: ticketId }); },
    async closeTicket(ticketId, rating) { ok(await sb.rpc('close_ticket', { p_ticket: ticketId, p_rating: rating || null })); },
    async rateTicket(ticketId, rating) { ok(await sb.rpc('rate_ticket', { p_ticket: ticketId, p_rating: rating })); },
    subscribe(uid, onChange, onStatus) {
      const ch = sb.channel('kif-support-' + uid)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, p => onChange('message', p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, p => onChange('ticket', p))
        .subscribe(st => onStatus(st === 'SUBSCRIBED' ? 'online' : st === 'CONNECTING' ? 'connecting' : 'offline'));
      return () => { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } };
    },
    // ---- operator side ----
    async opLogin(email, password) { const r = await sb.auth.signInWithPassword({ email: email, password: password }); if (r.error) throw new Error(errMsg(r.error)); return r.data.user.id; },
    async opLogout() { await sb.auth.signOut(); },
    async opMe() { const s = (await sb.auth.getSession()).data.session; if (!s) return null; const r = await sb.from('operators').select('*').eq('user_id', s.user.id).maybeSingle(); return r.data || null; },
    async opOperators() { return ok(await sb.from('operators').select('*').order('name')); },
    async opTickets(f) { let q = sb.from('tickets').select('*').order('last_message_at', { ascending: false }).limit(300); if (f && f.status) q = q.eq('status', f.status); if (f && f.category) q = q.eq('category', f.category); if (f && f.priority) q = q.eq('priority', f.priority); if (f && f.assigned === 'me') q = q.eq('assigned_to', f.me); if (f && f.assigned === 'none') q = q.is('assigned_to', null); return ok(await q); },
    async opSearch(text) { return ok(await sb.rpc('search_tickets', { p_q: text })); },
    async opSetTicket(id, fields) { ok(await sb.from('tickets').update(fields).eq('id', id)); },
    async opCanned() { return ok(await sb.from('canned_replies').select('*').order('title')); },
    async opAddCanned(title, body) { ok(await sb.from('canned_replies').insert({ title: title, body: body })); },
    async opDelCanned(id) { ok(await sb.from('canned_replies').delete().eq('id', id)); },
    async opReport() { return ok(await sb.rpc('operator_report')); },
    async opAudit() { return ok(await sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(200)); },
    async opSaveSetting(key, value) { ok(await sb.from('site_settings').upsert({ key: key, value: value })); }
  };
  return api;
}

// ====================== DEMO (fake data, always labelled "نمایشی") ======================
function demoApi() {
  const KEY = 'kifnet_support_demo';
  let db = null;
  const load = () => { if (db) return db; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; } if (!db) db = { uid: 'demo-user', tickets: [], messages: [], att: {}, canned: [{ id: 'c1', title: 'خوشامد', body: 'سلام، ممنون از تماس شما. در حال بررسی هستیم.' }], ops: [{ user_id: 'demo-op', name: 'اپراتور نمایشی', role: 'admin', active: true }], audit: [], settings: { status_text: 'نمایشی: پاسخ‌گویی در ساعات کاری', welcome_text: 'این یک نمونه‌ی نمایشی است؛ پیام‌ها واقعی نیستند.' } }; return db; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ } };
  const listeners = [];
  const emit = (kind, row) => listeners.forEach(f => f(kind, { eventType: 'UPDATE', new: row }));
  const api = {
    mode: 'demo',
    async init() { load(); return db.uid; },
    async settings() { return load().settings; },
    async listTickets() { return load().tickets.slice().sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)); },
    async unreadCounts() { const o = {}; load().messages.forEach(m => { if (m.sender === 'operator' && !m.read_at) o[m.ticket_id] = (o[m.ticket_id] || 0) + 1; }); return o; },
    async createTicket(t) { load(); const now = new Date().toISOString(); const row = { id: uuid(), user_id: db.uid, subject: t.subject, category: t.category, priority: 'normal', status: 'open', assigned_to: null, rating: null, app_version: t.appVersion, platform: t.platform, created_at: now, updated_at: now, last_message_at: now, closed_at: null }; db.tickets.push(row); save(); return row; },
    async getMessages(id) { return load().messages.filter(m => m.ticket_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)); },
    async sendMessage(m) {
      load(); if (db.messages.some(x => x.id === m.id)) return;
      const t = db.tickets.find(x => x.id === m.ticketId); if (!t) throw new Error('ticket_not_found'); if (t.status === 'closed') throw new Error('ticket_closed');
      const now = new Date().toISOString(); const row = { id: m.id, ticket_id: m.ticketId, sender: 'user', sender_id: db.uid, body: m.body || '', has_attachment: !!m.att, created_at: now, read_at: null };
      db.messages.push(row); if (m.att) db.att[m.id] = m.att; t.status = 'open'; t.last_message_at = now; save(); emit('message', row);
      setTimeout(() => { load(); const n = new Date().toISOString(); const r = { id: uuid(), ticket_id: t.id, sender: 'operator', sender_id: 'demo-op', body: '(نمایشی) پیام شما دریافت شد.', has_attachment: false, created_at: n, read_at: null }; row.read_at = n; db.messages.push(r); t.status = 'answered'; t.last_message_at = n; save(); emit('message', row); emit('message', r); }, 1800);
    },
    async getAttachment(id) { return load().att[id]; },
    async markRead(id) { load(); const now = new Date().toISOString(); db.messages.forEach(m => { if (m.ticket_id === id && m.sender === 'operator' && !m.read_at) m.read_at = now; }); save(); },
    async closeTicket(id, rating) { load(); const t = db.tickets.find(x => x.id === id); if (t) { t.status = 'closed'; t.closed_at = new Date().toISOString(); if (rating) t.rating = rating; save(); emit('ticket', t); } },
    async rateTicket(id, rating) { load(); const t = db.tickets.find(x => x.id === id); if (t) { t.rating = rating; save(); } },
    subscribe(uid, onChange, onStatus) { listeners.push(onChange); setTimeout(() => onStatus('online'), 200); return () => { const i = listeners.indexOf(onChange); if (i > -1) listeners.splice(i, 1); }; },
    async opLogin() { return 'demo-op'; }, async opLogout() {}, async opMe() { return load().ops[0]; }, async opOperators() { return load().ops; },
    async opTickets(f) { return load().tickets.filter(t => (!f || !f.status || t.status === f.status) && (!f || !f.category || t.category === f.category)).sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)); },
    async opSearch(q) { load(); return db.tickets.filter(t => t.subject.indexOf(q) > -1 || db.messages.some(m => m.ticket_id === t.id && m.body.indexOf(q) > -1)); },
    async opSetTicket(id, fields) { load(); const t = db.tickets.find(x => x.id === id); Object.assign(t, fields); t.updated_at = new Date().toISOString(); db.audit.unshift({ id: Date.now(), actor: 'demo-op', action: 'update_ticket', ticket_id: id, meta: fields, created_at: t.updated_at }); save(); },
    async opCanned() { return load().canned; }, async opAddCanned(title, body) { load().canned.push({ id: uuid(), title: title, body: body }); save(); }, async opDelCanned(id) { db.canned = load().canned.filter(c => c.id !== id); save(); },
    async opReport() { load(); return [{ operator_id: 'demo-op', name: 'اپراتور نمایشی', replies: db.messages.filter(m => m.sender === 'operator').length, closed: db.tickets.filter(t => t.status === 'closed').length, avg_rating: null }]; },
    async opAudit() { return load().audit; }, async opSaveSetting(k, v) { load().settings[k] = v; save(); },
    async opSendReply(m) { load(); const t = db.tickets.find(x => x.id === m.ticketId); const now = new Date().toISOString(); const row = { id: m.id, ticket_id: t.id, sender: 'operator', sender_id: 'demo-op', body: m.body, has_attachment: false, created_at: now, read_at: null }; db.messages.push(row); t.status = 'answered'; t.last_message_at = now; save(); emit('message', row); }
  };
  return api;
}
// operators reply through the same RPC in live mode
export function makeApi() {
  const mode = supportMode(); if (mode === 'off') return null;
  const a = mode === 'live' ? liveApi() : demoApi();
  if (mode === 'live') a.opSendReply = a.sendMessage;
  return a;
}
