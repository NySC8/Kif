// src/ui.js
import { esc, toEn, toFa, JMONTHS, toJalali, fromJalali, jMonthLen, d2, cfg, num, fromRial } from './util.js';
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
  enhanceSelects($('#sheetBody'));
  $$('.money', $('#sheetBody')).forEach(refreshMoney);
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
export function selectOpts(list, sel) { return list.map(o => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o, ico = Array.isArray(o) && o[2] ? ' data-ico="' + esc(o[2]) + '"' : ''; return '<option value="' + esc(v) + '"' + ico + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join(''); }
export function readAmount(v) { return Number(toEn(String(v || '')).replace(/[^0-9.]/g, '')) || 0; }

// Jalali date (+ optional time) selectors
export function dateFields(prefix, date, withTime) {
  const d = date ? new Date(date) : new Date(), j = toJalali(d);
  const years = []; for (let y = j.jy - 5; y <= j.jy + 6; y++) years.push([y, d2(y)]);
  const months = JMONTHS.map((m, i) => [i + 1, m]);
  const days = []; for (let i = 1; i <= 31; i++) days.push([i, d2(i)]);
  const hh = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  return '<div class="row3"><select name="' + prefix + 'd">' + selectOpts(days, j.jd) + '</select><select name="' + prefix + 'm">' + selectOpts(months, j.jm) + '</select><select name="' + prefix + 'y">' + selectOpts(years, j.jy) + '</select></div>' +
    (withTime ? '<input name="' + prefix + 't" value="' + hh + '" class="timeIn" dir="ltr" inputmode="numeric" maxlength="5" placeholder="14:30">' : '');
}
export function readDate(fd, prefix, withTime) {
  const y = +fd.get(prefix + 'y'), m = +fd.get(prefix + 'm'); let dd = +fd.get(prefix + 'd');
  dd = Math.min(dd, jMonthLen(y, m));
  let h = 12, mi = 0;
  if (withTime) { const p = toEn(String(fd.get(prefix + 't') || '12:00')).replace(/[^0-9:]/g, '').split(':'); h = Math.min(23, +p[0] || 0); mi = Math.min(59, +p[1] || 0); }
  return fromJalali(y, m, dd, h, mi);
}
export function empty(icon, text) { return '<div class="empty">' + ic(icon, 34) + '<p>' + esc(text) + '</p></div>'; }
export { ic, esc };

// ---- money input: number + (rial|toman) switch + live preview ----
export function moneyField(name, label, rial) {
  const u = cfg.unit, v = rial ? fromRial(rial) : '';
  return '<div class="fld"><span>' + esc(label) + '</span><div class="money"><input name="' + name + '" data-money inputmode="numeric" autocomplete="off" value="' + (v ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '') + '"><div class="seg sm"><button type="button" class="' + (u === 'rial' ? 'on' : '') + '" data-act="mUnit" data-v="rial">ریال</button><button type="button" class="' + (u === 'toman' ? 'on' : '') + '" data-act="mUnit" data-v="toman">تومان</button></div><input type="hidden" name="' + name + '_u" value="' + u + '"></div><small class="mprev muted"></small></div>';
}
export function readMoney(fd, name) {
  const v = Number(toEn(String(fd.get(name) || '')).replace(/[^0-9]/g, '')) || 0;
  return fd.get(name + '_u') === 'toman' ? v * 10 : v;
}
export function refreshMoney(box) {
  const inp = box.querySelector('[data-money]'), u = box.querySelector('input[type=hidden]').value, prev = box.parentNode.querySelector('.mprev');
  const raw = toEn(inp.value).replace(/[^0-9]/g, '');
  const pos = inp.selectionStart, before = inp.value.length;
  inp.value = raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  try { const d = inp.value.length - before; inp.setSelectionRange(pos + d, pos + d); } catch (e) { /* ignore */ }
  const n = Number(raw) || 0;
  prev.textContent = n ? (num(n) + ' ' + (u === 'toman' ? 'تومان' : 'ریال') + ' = ' + num(u === 'toman' ? n * 10 : n / 10) + ' ' + (u === 'toman' ? 'ریال' : 'تومان')) : '';
}

// ---- custom select (so the list uses the app font instead of the phone's default) ----
export function enhanceSelects(root) {
  $$('select', root).forEach(sel => {
    if (sel.dataset.enh) return; sel.dataset.enh = 1; sel.style.display = 'none';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'selbtn';
    const paint = () => { const op = sel.options[sel.selectedIndex]; b.innerHTML = '<span class="opt">' + (op && op.dataset.ico ? op.dataset.ico : '') + esc(op ? op.text : '') + '</span>' + ic('chev', 16, 'down90'); };
    paint(); sel.parentNode.insertBefore(b, sel.nextSibling);
    b.addEventListener('click', () => {
      const o = document.createElement('div'); o.className = 'pick';
      o.innerHTML = '<div class="pickbg"></div><div class="pickbox glass">' + Array.prototype.map.call(sel.options, (op, i) => '<button type="button" class="' + (i === sel.selectedIndex ? 'on' : '') + '" data-i="' + i + '"><span class="opt">' + (op.dataset.ico || '') + esc(op.text) + '</span></button>').join('') + '</div>';
      document.body.appendChild(o);
      const close = () => o.remove();
      o.querySelector('.pickbg').addEventListener('click', close);
      $$('.pickbox button', o).forEach(x => x.addEventListener('click', () => { sel.selectedIndex = +x.dataset.i; paint(); sel.dispatchEvent(new Event('change', { bubbles: true })); close(); }));
      const on = o.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' });
    });
  });
}
