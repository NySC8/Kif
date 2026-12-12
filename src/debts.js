// src/debts.js — "بدهی‌های اعتباری": DigiPay / SnappPay / TorobPay installments (tracking + reminders; paying happens in the provider's app)
import { state, save, accountName } from './store.js';
import { moneyField, readMoney, dateFields, readDate, field, selectOpts, openSheet, closeSheet, toast, confirmSheet, esc } from './ui.js';
import { ic } from './icons.js';
import { go, cur, rerender } from './nav.js';
import { bankIcon, bankName, BNPL, BNPL_URL } from './banks.js';
import { money, d2, jshort, uid, toJalali, fromJalali, jMonthLen } from './util.js';
import { openExternal } from './native.js';

const iso = d => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
const dueDate = s => new Date(s + 'T12:00:00');
const daysLeft = s => Math.ceil((dueDate(s) - Date.now()) / 86400000);
export const remaining = d => d.inst.filter(x => !x.paid).reduce((s, x) => s + d.amount, 0);
const nextInst = d => d.inst.find(x => !x.paid);
function monthsLater(first, i) { const j = toJalali(first); let y = j.jy + Math.floor((j.jm - 1 + i) / 12), m = ((j.jm - 1 + i) % 12) + 1; return fromJalali(y, m, Math.min(j.jd, jMonthLen(y, m)), 12, 0); }

// installments due within 3 days (or overdue) -> used by the home screen
export function debtAlerts() {
  const out = [];
  (state.debts || []).forEach(d => { const n = nextInst(d); if (n && daysLeft(n.due) <= 3) out.push({ d: d, n: n, days: daysLeft(n.due) }); });
  return out.sort((a, b) => a.days - b.days);
}
export function debtBanner() {
  const a = debtAlerts(); if (!a.length) return '';
  const x = a[0], t = x.days < 0 ? d2(-x.days) + ' روز گذشته' : x.days === 0 ? 'امروز' : d2(x.days) + ' روز دیگر';
  return '<button class="card glass ann debtbn" data-act="go" data-to="debts">' + bankIcon(x.d.provider, 36) + '<div class="grow"><b>قسط ' + esc(bankName(x.d.provider)) + ' سررسید می‌شود</b><p>' + esc(x.d.title) + ' · ' + money(x.d.amount) + ' · ' + t + (a.length > 1 ? ' (و ' + d2(a.length - 1) + ' مورد دیگر)' : '') + '</p></div></button>';
}

function debtsView() {
  const list = state.debts || [], tot = list.reduce((s, d) => s + remaining(d), 0);
  const prov = BNPL.map(p => { const mine = list.filter(d => d.provider === p), rem = mine.reduce((s, d) => s + remaining(d), 0); return '<div class="card glass pv"><div class="pvh">' + bankIcon(p, 44) + '<div><b>' + esc(bankName(p)) + '</b><small class="muted">' + (rem ? 'مانده: ' + money(rem) : 'بدهی ثبت نشده') + '</small></div></div><button class="chip on" data-act="openProv" data-p="' + p + '">' + ic('send', 14) + ' پرداخت در برنامه‌ی ' + esc(bankName(p)) + '</button>' + mine.map(d => debtCard(d)).join('') + '</div>'; }).join('');
  return '<div class="page"><div class="top"><button class="iconbtn" data-act="back" aria-label="بازگشت">' + ic('chev', 20) + '</button><h2>بدهی‌های اعتباری</h2></div><div class="card glass"><div class="between"><span class="muted">جمع مانده‌ی همه</span><b>' + money(tot) + '</b></div><p class="muted small" style="line-height:2;margin:8px 0 0">اقساط را اینجا ثبت و پیگیری کنید و پیش از سررسید یادآوری بگیرید. پرداخت واقعی را از دکمه‌ی هر سرویس در برنامه‌ی خودش انجام دهید؛ سپس «ثبت پرداخت» را بزنید تا به خرج‌ها اضافه شود.</p></div>' + prov + '<button class="btn" data-act="newDebt">' + ic('plus', 18) + ' ثبت بدهی / اقساط جدید</button></div>';
}
function debtCard(d) {
  const paid = d.inst.filter(x => x.paid).length, n = nextInst(d), left = n ? daysLeft(n.due) : null;
  const st = !n ? 'تسویه شد ✓' : (left < 0 ? 'سررسید گذشته (' + d2(-left) + ' روز)' : left === 0 ? 'سررسید امروز' : d2(left) + ' روز تا قسط بعد') + ' · ' + jshort(dueDate(n.due));
  return '<div class="debt ' + (n && left < 0 ? 'late' : '') + '"><div class="between"><b>' + esc(d.title) + '</b><span>' + money(d.amount) + '</span></div><div class="bar"><span style="width:' + paid / d.inst.length * 100 + '%"></span></div><div class="between"><small class="muted">' + d2(paid) + ' از ' + d2(d.inst.length) + ' قسط · ' + st + '</small></div><div class="row2">' + (n ? '<button class="chip on" data-act="payInst" data-id="' + d.id + '">ثبت پرداخت قسط</button>' : '') + '<button class="chip danger" data-act="delDebt" data-id="' + d.id + '">حذف</button></div></div>';
}
export const DEBT_VIEWS = { debts: debtsView };

export const debtActions = {
  openProv(el) { openExternal(BNPL_URL[el.dataset.p]); },
  newDebt() {
    openSheet('بدهی اعتباری جدید', '<form class="form">' + field('سرویس', '<select name="p">' + BNPL.map(p => '<option value="' + p + '" data-ico="' + esc(bankIcon(p, 26)) + '">' + esc(bankName(p)) + '</option>').join('') + '</select>') + field('عنوان (مثلاً خرید موبایل)', '<input name="title" required maxlength="60">') + moneyField('amount', 'مبلغ هر قسط', 0) + field('تعداد اقساط', '<input name="count" inputmode="numeric" value="4" maxlength="2">') + field('سررسید قسط اول', dateFields('due', new Date(), false)) + '<button class="btn">ثبت</button></form>', (f, fd) => {
      const amount = readMoney(fd, 'amount'), count = Math.min(36, Math.max(1, parseInt(String(fd.get('count')).replace(/[^0-9]/g, ''), 10) || 1)); if (!amount) return toast('مبلغ قسط را وارد کنید');
      const first = readDate(fd, 'due', false), inst = []; for (let i = 0; i < count; i++) inst.push({ due: iso(monthsLater(first, i)), paid: false, txId: '' });
      (state.debts = state.debts || []).push({ id: uid(), provider: fd.get('p'), title: fd.get('title').toString().trim(), amount: amount, inst: inst, created: new Date().toISOString() });
      save(); closeSheet(); rerender(); toast('ثبت شد');
    });
  },
  payInst(el) {
    const d = (state.debts || []).find(x => x.id === el.dataset.id); if (!d) return; const n = nextInst(d); if (!n) return;
    confirmSheet('ثبت پرداخت قسط', 'پرداخت قسط «' + d.title + '» به مبلغ ' + money(d.amount) + ' ثبت و به خرج‌ها اضافه شود؟ (' + accountName(state.accounts[0].id) + ')', 'ثبت پرداخت', () => {
      const t = { id: uid(), type: 'expense', amount: d.amount, title: 'قسط ' + d.title, category: 'قسط اعتباری', accountId: state.accounts[0].id, toAccountId: '', note: bankName(d.provider), date: new Date().toISOString(), src: '', bank: d.provider };
      state.transactions.push(t); n.paid = true; n.txId = t.id; save(); rerender(); toast('پرداخت ثبت شد');
    });
  },
  delDebt(el) { confirmSheet('حذف بدهی', 'این بدهی و برنامه‌ی اقساطش حذف شود؟ (خرج‌های ثبت‌شده‌ی قبلی باقی می‌مانند)', 'حذف', () => { state.debts = (state.debts || []).filter(x => x.id !== el.dataset.id); save(); rerender(); }, true); }
};
