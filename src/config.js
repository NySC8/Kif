// src/config.js
// ======================================================================
// فایل: src/config.js   <<< فقط همین یک خط را باید عوض کنید >>>
// مقدار = «نام‌کاربری/نام‌ریپو»ی ریپویی که نسخه‌ها (Releases) در آن منتشر می‌شود.
//   • حالت ساده (ریپوی عمومی):   'ali/Kif'
//   • حالت خصوصی (پیشنهادی):    'ali/Kif-releases'   ← ریپوی عمومیِ دوم، فقط برای نسخه‌ها
// جزئیات در README.md
// ======================================================================
export const GITHUB_REPO = 'Farrokh/Kif-releases';
// Build number: grows with every build (used by the updater). Shown version (1.0.x) is only a label.
export const APP_BUILD = typeof __KIF_BUILD__ !== 'undefined' ? __KIF_BUILD__ : 0;
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '7.0.0';
export const REMOTE_CONFIG_URL = 'https://raw.githubusercontent.com/' + GITHUB_REPO + '/main/data/announce.json';
export const ADMINS_URL = 'https://raw.githubusercontent.com/' + GITHUB_REPO + '/main/data/admins.json';
export const RELEASES_API = 'https://api.github.com/repos/' + GITHUB_REPO + '/releases/latest';
// Store build (Myket / Bazaar / Play): the store handles updates, so the in-app updater is switched off.
export const STORE_BUILD = typeof __KIF_STORE__ !== 'undefined' ? __KIF_STORE__ : false;
export const REPO_CONFIGURED = GITHUB_REPO.indexOf('OWNER') === -1;
export const CATS = ['خوراکی', 'قبض', 'اینترنت', 'حمل‌ونقل', 'خرید', 'پوشاک', 'تفریح', 'سلامت', 'آموزش', 'اجاره', 'حقوق', 'فروش', 'هدیه', 'قسط اعتباری', 'سایر'];
export const THEMES = [['آبی', '#1769ff'], ['سرمه‌ای', '#31558f'], ['فیروزه‌ای', '#149eaa'], ['سبز', '#16a36a'], ['بنفش', '#7957d5'], ['نارنجی', '#e98a2b'], ['صورتی', '#e74d9b'], ['قرمز', '#e24f52']];

// URLs for any repo (the repo can be changed from the admin panel without rebuilding)
export const urlsFor = r => ({ api: 'https://api.github.com/repos/' + r, releases: 'https://api.github.com/repos/' + r + '/releases/latest', announce: 'https://raw.githubusercontent.com/' + r + '/main/data/announce.json', admins: 'https://raw.githubusercontent.com/' + r + '/main/data/admins.json' });
