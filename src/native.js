// src/native.js
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { LocalNotifications } from '@capacitor/local-notifications';

export const platform = Capacitor.getPlatform(); // 'android' | 'ios' | 'web'
export const isNative = Capacitor.isNativePlatform();
const SmsInbox = registerPlugin('SmsInbox');
// SMS reading is compiled in only when the APK is built with sms=true (see workflow). Off by default:
// the READ_SMS permission makes Google Play Protect block sideloaded installs.
const SMS_ENABLED = typeof __KIF_SMS__ !== 'undefined' ? __KIF_SMS__ : false;
export const smsSupported = platform === 'android' && SMS_ENABLED;

export async function readSms(limit, since) {
  if (!smsSupported) throw new Error('unsupported');
  const r = await SmsInbox.readInbox({ limit: limit || 300, since: since || 0 });
  return r.messages || [];
}
export async function openUrl(url) {
  try { if (isNative) await Browser.open({ url }); else window.open(url, '_blank'); } catch (e) { window.open(url, '_blank'); }
}
export async function notify(title, body, id) {
  if (!isNative) return false;
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    if (p.display !== 'granted') return false;
    await LocalNotifications.schedule({ notifications: [{ id: id || (Date.now() % 2147483000), title, body, smallIcon: 'ic_stat_kif' }] });
    return true;
  } catch (e) { return false; }
}
export async function askNotifyPermission() {
  if (!isNative) return false;
  try { const p = await LocalNotifications.requestPermissions(); return p.display === 'granted'; } catch (e) { return false; }
}
export function onBack(fn) { if (isNative) App.addListener('backButton', fn); }
export function onResume(fn) { if (isNative) App.addListener('appStateChange', s => { if (s.isActive) fn(); }); else document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); }); }
export function onPause(fn) { if (isNative) App.addListener('appStateChange', s => { if (!s.isActive) fn(); }); }
export function exitApp() { try { App.exitApp(); } catch (e) { /* ignore */ } }

import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
// Saves/exports a text file: native share sheet on phones, normal download in a browser.
export async function saveFile(name, text, mime) {
  if (isNative) {
    const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: r.uri, dialogTitle: 'ذخیره / اشتراک‌گذاری' });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain;charset=utf-8' })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
