// src/updater.js
import { state, save, log } from './store.js';
import { RELEASES_API, REMOTE_CONFIG_URL, REPO_CONFIGURED, APP_VERSION } from './config.js';
import { cmpVersion } from './util.js';
import { notify, platform } from './native.js';

// Reads the latest GitHub Release: tag = version, body = changelog, first .apk asset = download.
export async function checkUpdate(opts) {
  opts = opts || {};
  if (!REPO_CONFIGURED) return { error: 'repo' };
  try {
    const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const apk = (j.assets || []).filter(a => /\.apk$/i.test(a.name))[0];
    const info = { version: String(j.tag_name || '').replace(/^v/i, ''), notes: String(j.body || '').trim(), url: apk ? apk.browser_download_url : j.html_url, page: j.html_url, size: apk ? apk.size : 0, date: j.published_at || '' };
    state.update.lastCheck = Date.now();
    const newer = cmpVersion(info.version, APP_VERSION) > 0;
    state.update.info = newer ? info : null;
    save();
    if (newer && state.settings.notify && state.update.lastNotified !== info.version && !opts.silentNotify) {
      state.update.lastNotified = info.version; save();
      notify('بروزرسانی کیف‌نت', 'نسخه ' + info.version + ' آماده نصب است. برای دیدن تغییرات برنامه را باز کنید.');
    }
    return { newer, info };
  } catch (e) { log('update check failed: ' + e.message); return { error: 'net' }; }
}
export function updateTarget(info) { return platform === 'ios' ? info.page : info.url; }

// Optional announcement / force-update message from data/announce.json in your public releases repo.
export async function fetchRemoteConfig() {
  if (!REPO_CONFIGURED) return null;
  try { const r = await fetch(REMOTE_CONFIG_URL + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; }
}
