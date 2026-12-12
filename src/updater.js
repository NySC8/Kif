// src/updater.js — update check (reads the public Releases of your repo through the GitHub API) + remote announcement
import { state, save, log, repo, repoReady } from './store.js';
import { urlsFor, APP_VERSION, APP_BUILD, STORE_BUILD } from './config.js';
import { cmpVersion } from './util.js';
import { notify } from './native.js';

export async function checkUpdate(opts) {
  opts = opts || {};
  if (STORE_BUILD) return { error: 'store' };
  if (!repoReady()) return { error: 'repo' };
  try {
    const r = await fetch(urlsFor(repo()).releases, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (r.status === 404) { state.update.lastCheck = Date.now(); state.update.info = null; save(); return { error: 'norelease' }; }
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const apk = (j.assets || []).filter(a => /\.apk$/i.test(a.name) && !/-(sms|store)\.apk$/i.test(a.name))[0] || (j.assets || []).filter(a => /\.apk$/i.test(a.name))[0];
    const info = { version: String(j.tag_name || '').replace(/^v/i, ''), build: apk ? (parseInt((/-b(\d+)(?:-|\.apk)/.exec(apk.name) || [])[1], 10) || 0) : 0, notes: String(j.body || '').trim(), url: apk ? apk.browser_download_url : '', size: apk ? apk.size : 0, date: j.published_at || '' };
    state.update.lastCheck = Date.now();
    // builds with a build number in the file name (KifNet-1.0.5-b123.apk) are compared by that number; older releases by version
    const newer = (info.build && APP_BUILD ? info.build > APP_BUILD : cmpVersion(info.version, APP_VERSION) > 0) && !!info.url;
    state.update.info = newer ? info : null;
    save();
    if (newer && state.settings.notify && state.update.lastNotified !== info.version && !opts.silentNotify) {
      state.update.lastNotified = info.version; save();
      notify('بروزرسانی کیف‌نت', 'نسخه ' + info.version + ' آماده است. برنامه را باز کنید و «بروزرسانی» را بزنید.');
    }
    return { newer: newer, info: info };
  } catch (e) { log('update check failed: ' + e.message); return { error: 'net' }; }
}
// Announcement from data/announce.json in the public releases repo.
export async function fetchRemoteConfig() {
  if (!repoReady()) return null;
  try { const r = await fetch(urlsFor(repo()).announce + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; }
}
