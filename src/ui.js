// src/ui.js
import { esc, toEn, toFa, JMONTHS, toJalali, fromJalali, jMonthLen, d2 } from './util.js';
import { ic } from './icons.js';

export const $ = (s, r) => (r || document).querySelector(s);
export const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));

let toastTimer;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}
let sheetSubmit = null, sheetClose = null;
export function sheetOpen() { return $('#sheet').classList.contains('open'); }
export function openSheet(title, html, onSubmit, onClose) {
  $('#sheetTitle').textContent = title;
  $('#sheetBody').innerHTML = html;
  sheetSubmit = onSubmit || null; sheetClose = onClose || null;
  $('#sheet').classList.add('open');
}
export function closeSheet() {
  $('#sheet').classList.remove('open'); const c = sheetClose; sheetSubmit = null; sheetClose = null; if (c) c();
}
export function bindSheet() {
  $('#sheetBackdrop').addEventListener('click', closeSheet);
  $('#sheetBody').addEventListener('submit', e => {
    e.preventDefault();
    if (sheetSubmit) sheetSubmit(e.target, new FormData(e.target));
  });
}
export function confirmSheet(title, text, okLabel, onOk, danger) {
  openSheet(title, '<p class="muted" style="line-height:1.9">' + esc(text) + '</p><div class="row2"><button type="button" class="btn ghost" data-act="closeSheet">انصراف</button><button type="button" class="btn ' + (danger ? 'danger' : '') + '" id="confirmOk">' + esc(okLabel) + '</button></div>');
  $('#confirmOk').addEventListener('click', () => { closeSheet(); onOk(); });
}
export function field(label, inner) { return '<label class="fld"><span>' + esc(label) + '</span>' + inner + '</label>'; }
export function selectOpts(list, sel) { return list.map(o => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join(''); }
export function readAmount(v) { return Number(toEn(String(v || '')).replace(/[^0-9.]/g, '')) || 0; }

// Jalali date (+ optional time) selectors
export function dateFields(prefix, date, withTime) {
  const d = date ? new Date(date) : new Date(), j = toJalali(d);
  const years = []; for (let y = j.jy - 5; y <= j.jy + 6; y++) years.push([y, d2(y)]);
  const months = JMONTHS.map((m, i) => [i + 1, m]);
  const days = []; for (let i = 1; i <= 31; i++) days.push([i, d2(i)]);
  const hh = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  return '<div class="row3"><select name="' + prefix + 'd">' + selectOpts(days, j.jd) + '</select><select name="' + prefix + 'm">' + selectOpts(months, j.jm) + '</select><select name="' + prefix + 'y">' + selectOpts(years, j.jy) + '</select></div>' +
    (withTime ? '<input type="time" name="' + prefix + 't" value="' + hh + '" class="timeIn">' : '');
}
export function readDate(fd, prefix, withTime) {
  const y = +fd.get(prefix + 'y'), m = +fd.get(prefix + 'm'); let dd = +fd.get(prefix + 'd');
  dd = Math.min(dd, jMonthLen(y, m));
  let h = 12, mi = 0;
  if (withTime) { const p = String(fd.get(prefix + 't') || '12:00').split(':'); h = +p[0] || 0; mi = +p[1] || 0; }
  return fromJalali(y, m, dd, h, mi);
}
export function empty(icon, text) { return '<div class="empty">' + ic(icon, 34) + '<p>' + esc(text) + '</p></div>'; }
export { ic, esc };
