// src/sms.js
import { toEn } from './util.js';
import { detectBank } from './banks.js';
import { sha256, utf8, toHex } from './sha.js';

const INCOME = /واریز|دریافت|بستانکار|شارژ حساب|\+\s*\d/;
const EXPENSE = /برداشت|خرید|پرداخت|بدهکار|خروج|انتقال از|پرداخت قبض|-\s*\d/;
const CARD_PREFIX = /^(6037|5892|6274|6104|6219|5022|5058|5041|6367|5029|6273|6280|6392|6393|6221|6362|6393)/;

export function smsKey(m) { return toHex(sha256(utf8((m.address || '') + '|' + m.date + '|' + (m.body || '')))).slice(0, 20); }

// returns null when the text does not look like a bank transaction
export function parseBankSms(text, sender) {
  const raw = String(text || '');
  const clean = toEn(raw).replace(/\u200c/g, ' ').replace(/[,٬،]/g, '').replace(/\s+/g, ' ');
  const income = INCOME.test(clean), expense = EXPENSE.test(clean);
  if (!income && !expense) return null;
  const pats = [/(?:مبلغ|مبلغ تراکنش|مبلغ واریز|مبلغ برداشت|مبلغ خرید)\D{0,30}(\d{4,})/i, /(?:واریز|برداشت|خرید|پرداخت|دریافت)\D{0,25}(\d{4,})/i, /(\d{4,})\s*(?:ریال|تومان)/i, /[+-]\s*(\d{4,})/];
  let amount = 0;
  for (let i = 0; i < pats.length; i++) { const m = pats[i].exec(clean); if (m) { amount = Number(m[1]); break; } }
  if (!amount) {
    const c = (clean.match(/\d{4,}/g) || []).filter(n => !/^\d{4}$/.test(n) && !CARD_PREFIX.test(n) && n.length < 13);
    amount = Number(c[0] || 0);
  }
  if (!amount) return null;
  if (/تومان/.test(clean) && !/ریال/.test(clean)) amount *= 10;
  let type = income && !expense ? 'income' : expense && !income ? 'expense' : /واریز|دریافت/.test(clean.slice(0, 40)) ? 'income' : 'expense';
  const bal = /(?:مانده|موجودی)\D{0,12}(\d{4,})/.exec(clean);
  const first = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || '';
  const title = (sender ? 'پیامک ' + sender : 'تراکنش پیامکی') + (first && first.length < 28 && !/\d{5,}/.test(first) ? ' · ' + first : '');
  return { bank: detectBank(raw, sender), type, amount, balance: bal ? Number(bal[1]) * (/تومان/.test(clean) && !/ریال/.test(clean) ? 10 : 1) : null, title };
}
