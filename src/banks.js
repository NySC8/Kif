// src/banks.js — bank + BNPL icons (one sprite: banks.png) and bank detection from SMS text
export const COLS = 8, ROWS = 4;
export const BANKS = [{"id": "mellat", "x": 0, "y": 0, "name": "ملت", "words": ["ملت", "mellat", "bmi.ir/mellat"], "bins": ["610433", "991975"]}, {"id": "melli", "x": 1, "y": 0, "name": "ملی", "words": ["بانک ملی", "ملی ایران", "bmi", "melli"], "bins": ["603799", "170019"]}, {"id": "blu", "x": 2, "y": 0, "name": "بلو", "words": ["بلو", "blu", "blubank"], "bins": []}, {"id": "saman", "x": 3, "y": 0, "name": "سامان", "words": ["سامان", "saman"], "bins": ["621986"]}, {"id": "pasargad", "x": 4, "y": 0, "name": "پاسارگاد", "words": ["پاسارگاد", "pasargad"], "bins": ["502229", "639347"]}, {"id": "parsian", "x": 5, "y": 0, "name": "پارسیان", "words": ["پارسیان", "parsian"], "bins": ["622106", "639194", "627884"]}, {"id": "tejarat", "x": 6, "y": 0, "name": "تجارت", "words": ["تجارت", "tejarat"], "bins": ["627353", "585983"]}, {"id": "saderat", "x": 7, "y": 0, "name": "صادرات", "words": ["صادرات", "saderat"], "bins": ["603769"]}, {"id": "sepah", "x": 0, "y": 1, "name": "سپه", "words": ["سپه", "sepah"], "bins": ["589210"]}, {"id": "refah", "x": 1, "y": 1, "name": "رفاه", "words": ["رفاه", "refah"], "bins": ["589463"]}, {"id": "keshavarzi", "x": 2, "y": 1, "name": "کشاورزی", "words": ["کشاورزی", "keshavarzi"], "bins": ["603770", "639217"]}, {"id": "maskan", "x": 3, "y": 1, "name": "مسکن", "words": ["مسکن", "maskan"], "bins": ["628023"]}, {"id": "shahr", "x": 4, "y": 1, "name": "شهر", "words": ["بانک شهر", "shahr"], "bins": ["502806", "504706"]}, {"id": "day", "x": 5, "y": 1, "name": "دی", "words": ["بانک دی", "dey"], "bins": ["502938"]}, {"id": "en", "x": 6, "y": 1, "name": "اقتصاد نوین", "words": ["اقتصاد نوین", "اقتصادنوین", "enbank"], "bins": ["627412"]}, {"id": "karafarin", "x": 7, "y": 1, "name": "کارآفرین", "words": ["کارآفرین", "karafarin"], "bins": ["502910", "627488"]}, {"id": "sina", "x": 0, "y": 2, "name": "سینا", "words": ["سینا", "sina"], "bins": ["639346"]}, {"id": "postbank", "x": 1, "y": 2, "name": "پست بانک", "words": ["پست بانک", "پستبانک", "postbank"], "bins": ["627760"]}, {"id": "iranzamin", "x": 2, "y": 2, "name": "ایران زمین", "words": ["ایران زمین", "iranzamin"], "bins": ["505785"]}, {"id": "resalat", "x": 3, "y": 2, "name": "رسالت", "words": ["رسالت", "resalat"], "bins": ["504172"]}, {"id": "mehr", "x": 4, "y": 2, "name": "مهر ایران", "words": ["مهر ایران", "قرض‌الحسنه مهر", "قرض الحسنه مهر"], "bins": ["606373"]}, {"id": "tourism", "x": 5, "y": 2, "name": "گردشگری", "words": ["گردشگری", "tourism"], "bins": ["505416"]}, {"id": "khavarmiane", "x": 6, "y": 2, "name": "خاورمیانه", "words": ["خاورمیانه"], "bins": ["585947"]}, {"id": "melal", "x": 7, "y": 2, "name": "موسسه ملل", "words": ["ملل"], "bins": ["606256"]}, {"id": "tosee", "x": 0, "y": 3, "name": "توسعه تعاون", "words": ["توسعه تعاون", "تعاون"], "bins": ["502908"]}, {"id": "digipay", "x": 1, "y": 3, "name": "دیجی‌پی", "words": ["دیجی‌پی", "دیجی پی", "دیجیپی", "digipay"], "bins": []}, {"id": "snapppay", "x": 2, "y": 3, "name": "اسنپ‌پی", "words": ["اسنپ‌پی", "اسنپ پی", "اسنپی", "snapppay", "snapp pay"], "bins": []}, {"id": "torobpay", "x": 3, "y": 3, "name": "ترب‌پی", "words": ["ترب‌پی", "ترب پی", "torobpay"], "bins": []}, {"id": "other", "x": 4, "y": 3, "name": "سایر", "words": [], "bins": []}];
export const BNPL = ['digipay', 'snapppay', 'torobpay'];
export const BNPL_URL = { digipay: 'https://digipay.ir', snapppay: 'https://snapppay.ir', torobpay: 'https://torobpay.com' };
const BY = {}; BANKS.forEach(b => { BY[b.id] = b; });
export const bankById = id => BY[id] || null;
export const bankName = id => (BY[id] ? BY[id].name : '');
// <i> showing the branded square icon of a bank / BNPL provider (size in px)
export function bankIcon(id, size) {
  const b = BY[id] || BY.other; size = size || 32;
  return '<i class="bk" style="--s:' + size + 'px;--x:' + b.x + ';--y:' + b.y + '"></i>';
}
export const bankOptions = () => [['', 'بدون بانک']].concat(BANKS.filter(b => b.id !== 'other' && BNPL.indexOf(b.id) < 0).map(b => [b.id, b.name]));
export const bankOptionsIco = () => bankOptions().map(o => [o[0], o[1], o[0] ? bankIcon(o[0], 26) : '']);
// returns a bank id or '' — looks at card prefixes (6 digits), then names/keywords, then the sender name
export function detectBank(text, sender) {
  const t = String(text || '').replace(/\u200c/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک');
  const hay = (String(sender || '') + ' ' + t).toLowerCase();
  // 1) names / keywords, earliest mention wins (the bank usually opens the message)
  let best = '', pos = 1e9;
  BANKS.forEach(b => { b.words.forEach(w => { const i = hay.indexOf(w.toLowerCase()); if (i > -1 && i < pos) { pos = i; best = b.id; } }); });
  if (best) return best;
  // 2) card number prefix like 610433****1234
  const m = /(?:^|\D)(\d{6})[\*xX•\-]{2,}/.exec(t.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (m) { const hit = BANKS.filter(b => b.bins.indexOf(m[1]) > -1)[0]; if (hit) return hit.id; }
  return '';
}
