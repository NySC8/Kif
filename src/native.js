// src/native.js — bridge to the phone (notifications, SMS, biometrics, in-app updater, file saving)
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { Clipboard } from '@capacitor/clipboard';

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
      await LocalNotifications.schedule({ notifications: [{ id: id || (Date.now() % 2147483000), title: title, body: body, smallIcon: 'ic_stat_kif', largeIcon: 'ic_large_kif' }] });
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

// ---------- daily reminder (00:00) ----------
const REMINDER_ID = 4001;
export async function setDailyReminder(on) {
  if (!isNative) return false;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
    if (!on) return true;
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    if (p.display !== 'granted') return false;
    await LocalNotifications.schedule({ notifications: [{ id: REMINDER_ID, title: 'کیف‌نت', body: 'دخل و خرج امروزت رو ثبت کردی؟ همین حالا ثبت کن تا یادت نره.', smallIcon: 'ic_stat_kif', largeIcon: 'ic_large_kif', schedule: { on: { hour: 0, minute: 0 }, allowWhileIdle: true } }] });
    return true;
  } catch (e) { return false; }
}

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
