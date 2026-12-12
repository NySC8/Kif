// src/native.js — bridge to the phone (notifications, SMS, biometrics, in-app updater, file saving)
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { Clipboard } from '@capacitor/clipboard';
import { Browser } from '@capacitor/browser';

export const platform = Capacitor.getPlatform(); // 'android' | 'ios' | 'web'
export const isNative = Capacitor.isNativePlatform();
export const isDesktop = platform === 'web' && /Electron/i.test(navigator.userAgent);
const SmsInbox = registerPlugin('SmsInbox');
const AppUpdater = registerPlugin('AppUpdater');

// SMS reading is compiled in only when the APK is built with sms=true (see workflow). Off by default:
// the READ_SMS permission makes Google Play Protect block sideloaded installs.
const SMS_ENABLED = typeof __KIF_SMS__ !== 'undefined' ? __KIF_SMS__ : false;
export const smsSupported = platform === 'android' && SMS_ENABLED;

export async function readSms(limit, since) {
  if (!smsSupported) throw new Error('unsupported');
  const r = await SmsInbox.readInbox({ limit: limit || 300, since: since || 0 });
  return r.messages || [];
}

// ---------- notifications ----------
export async function notify(title, body, id) {
  try {
    if (isNative) {
      let p = await LocalNotifications.checkPermissions();
      if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
      if (p.display !== 'granted') return false;
      await LocalNotifications.schedule({ notifications: [{ id: id || (Date.now() % 2147483000), title: title, body: body, smallIcon: 'ic_stat_kif' }] });
      return true;
    }
    if ('Notification' in window) {
      if (Notification.permission !== 'granted') await Notification.requestPermission();
      if (Notification.permission === 'granted') { new Notification(title, { body: body, icon: 'mark-light.png' }); return true; }
    }
  } catch (e) { /* ignore */ }
  return false;
}
export async function askNotifyPermission() {
  try {
    if (isNative) { const p = await LocalNotifications.requestPermissions(); return p.display === 'granted'; }
    if ('Notification' in window) return (await Notification.requestPermission()) === 'granted';
  } catch (e) { /* ignore */ }
  return false;
}

// ---------- biometrics (fingerprint / face) ----------
// biometricInfo() never throws: it returns { available, reason } so the UI can explain what is wrong.
export async function biometricInfo() {
  if (!isNative) return { available: false, reason: 'فقط روی گوشی' };
  try {
    const r = await BiometricAuth.checkBiometry();
    return { available: !!r.isAvailable, reason: r.reason || r.code || '', type: r.biometryType };
  } catch (e) { return { available: false, reason: 'plugin: ' + (e && (e.message || e.code) || e) }; }
}
export async function biometricAvailable() { return (await biometricInfo()).available; }
// returns { ok:true } or { ok:false, err:'...' }
export async function biometricAuth(reason) {
  try {
    await BiometricAuth.authenticate({ reason: reason || 'ورود به کیف‌نت', cancelTitle: 'انصراف', allowDeviceCredential: false, androidTitle: 'کیف‌نت', androidSubtitle: reason || 'ورود با اثر انگشت یا چهره' });
    return { ok: true };
  } catch (e) { return { ok: false, err: String(e && (e.code || e.message) || e) }; }
}

// ---------- clipboard ----------
export async function readClipboard() {
  try {
    if (isNative) { const r = await Clipboard.read(); return r.type === 'text/plain' || !r.type ? (r.value || '') : ''; }
    return await navigator.clipboard.readText();
  } catch (e) { return ''; }
}

// ---------- daily reminder (every night 00:00) ----------
// Android delays repeating "cron" alarms in Doze / battery saver, so we schedule 30 separate one-shot alarms
// (one per coming midnight) and refill them every time the app is opened. One-shot alarms wake the phone.
const REMINDER_OLD = 4001, REMINDER_BASE = 4100, REMINDER_DAYS = 30, REMINDER_TEST = 4999;
const REMINDER_BODY = 'دخل و خرج امروزت رو ثبت کردی؟ همین حالا ثبت کن تا یادت نره.';
export async function setDailyReminder(on) {
  if (!isNative) return 0;
  try {
    const ids = [{ id: REMINDER_OLD }]; for (let i = 0; i < REMINDER_DAYS; i++) ids.push({ id: REMINDER_BASE + i });
    await LocalNotifications.cancel({ notifications: ids });
    if (!on) return 0;
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    if (p.display !== 'granted') return -1;
    const list = [];
    for (let i = 0; i < REMINDER_DAYS; i++) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1 + i);
      list.push({ id: REMINDER_BASE + i, title: 'کیف‌نت', body: REMINDER_BODY, smallIcon: 'ic_stat_kif', schedule: { at: d, allowWhileIdle: true } });
    }
    await LocalNotifications.schedule({ notifications: list });
    return list.length;
  } catch (e) { return -2; }
}
export async function testReminder() {
  if (!isNative) return false;
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    if (p.display !== 'granted') return false;
    await LocalNotifications.schedule({ notifications: [{ id: REMINDER_TEST, title: 'کیف‌نت', body: 'آزمایش یادآور: این پیام باید ۱ دقیقه بعد از زدن دکمه برسد.', smallIcon: 'ic_stat_kif', schedule: { at: new Date(Date.now() + 60000), allowWhileIdle: true } }] });
    return true;
  } catch (e) { return false; }
}
export async function reminderStatus() {
  const st = { perm: 'نامشخص', pending: 0, exact: null };
  if (!isNative) return st;
  try { st.perm = (await LocalNotifications.checkPermissions()).display; } catch (e) { /* ignore */ }
  try { st.pending = ((await LocalNotifications.getPending()).notifications || []).length; } catch (e) { /* ignore */ }
  if (platform === 'android') { try { st.exact = (await AppUpdater.exactAlarm()).granted; } catch (e) { /* ignore */ } }
  return st;
}
export const sys = {
  requestExactAlarm: () => AppUpdater.requestExactAlarm().catch(() => {}),
  openBatterySettings: () => AppUpdater.openBatterySettings().catch(() => {}),
  openAppSettings: () => AppUpdater.openAppSettings().catch(() => {})
};

// ---------- in-app update (downloads the APK inside the app, then opens the system installer) ----------
export const canSelfUpdate = platform === 'android';
export async function downloadAndInstall(url, onProgress) {
  const h = await AppUpdater.addListener('progress', e => { if (onProgress) onProgress(e.percent || 0); });
  try { return await AppUpdater.downloadAndInstall({ url: url }); } finally { try { h.remove(); } catch (e) { /* ignore */ } }
}

// ---------- app lifecycle ----------
export function onBack(fn) { if (isNative) App.addListener('backButton', fn); }
export function onResume(fn) { if (isNative) App.addListener('appStateChange', s => { if (s.isActive) fn(); }); else document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); }); }
export function onPause(fn) { if (isNative) App.addListener('appStateChange', s => { if (!s.isActive) fn(); }); else document.addEventListener('visibilitychange', () => { if (document.hidden) fn(); }); }
export function exitApp() { try { App.exitApp(); } catch (e) { /* ignore */ } }

// ---------- saving / sharing files ----------
function bytesToB64(bytes) { let s = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }
export async function saveFile(name, data, mime) {
  const isText = typeof data === 'string';
  if (isNative) {
    const opt = isText ? { path: name, data: data, directory: Directory.Cache, encoding: Encoding.UTF8 } : { path: name, data: bytesToB64(data), directory: Directory.Cache };
    const r = await Filesystem.writeFile(opt);
    await Share.share({ title: name, url: r.uri, dialogTitle: 'ذخیره / اشتراک‌گذاری' });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: mime || 'application/octet-stream' })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

// Opens a link in the phone's browser/messenger (used only for the optional support chat link; never for updates)
export async function openExternal(url) { try { if (isNative) await Browser.open({ url: url }); else window.open(url, '_blank'); } catch (e) { window.open(url, '_blank'); } }
