// src/export.js — Excel (.xlsx), PDF and CSV export, all generated inside the app (no server, no libraries).
import { state, accountName, monthTotals } from './store.js';
import { jshort, timeStr, jlong, jmonthLabel, num, unitLabel, fromRial, cfg } from './util.js';

const TYPE = { income: 'دخل', expense: 'خرج', transfer: 'انتقال' };
export function exportRows(range) {
  const now = Date.now(), days = range === 'month' ? 31 : range === '3m' ? 93 : 0;
  const list = state.transactions.slice().filter(t => !days || now - new Date(t.date).getTime() <= days * 86400000).sort((a, b) => new Date(a.date) - new Date(b.date));
  return list.map(t => ({ t: t, date: jshort(t.date), time: timeStr(t.date), type: TYPE[t.type], amount: t.amount, title: t.title, cat: t.category, acc: t.type === 'transfer' ? accountName(t.accountId) + ' ← ' + accountName(t.toAccountId) : accountName(t.accountId), note: t.note || '' }));
}
export function totals(rows) {
  let i = 0, e = 0; rows.forEach(r => { if (r.t.type === 'income') i += r.amount; else if (r.t.type === 'expense') e += r.amount; });
  return { income: i, expense: e, net: i - e };
}
export function toCsv(rows) {
  const head = ['تاریخ', 'ساعت', 'نوع', 'مبلغ (' + unitLabel() + ')', 'عنوان', 'دسته', 'حساب', 'یادداشت'];
  return '\ufeff' + [head].concat(rows.map(r => [r.date, r.time, r.type, fromRial(r.amount), r.title, r.cat, r.acc, r.note])).map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
}

// ---------------- minimal ZIP (store, no compression) + XLSX ----------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function u8(str) { return new TextEncoder().encode(str); }
function zip(files) {
  const chunks = [], central = []; let off = 0;
  files.forEach(f => {
    const name = u8(f.name), data = f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    chunks.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  });
  let csize = 0; central.forEach(x => { csize += x.length; });
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = chunks.concat(central, [new Uint8Array(e.buffer)]); let total = 0; all.forEach(x => { total += x.length; });
  const out = new Uint8Array(total); let p = 0; all.forEach(x => { out.set(x, p); p += x.length; });
  return out;
}
const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => String.fromCharCode(65 + i);
export function toXlsx(rows) {
  const head = ['تاریخ', 'ساعت', 'نوع', 'مبلغ (' + unitLabel() + ')', 'عنوان', 'دسته', 'حساب', 'یادداشت'];
  const cell = (r, c, v, st) => typeof v === 'number' ? '<c r="' + col(c) + r + '"' + (st ? ' s="' + st + '"' : '') + '><v>' + v + '</v></c>' : '<c r="' + col(c) + r + '" t="inlineStr"' + (st ? ' s="' + st + '"' : '') + '><is><t xml:space="preserve">' + X(v) + '</t></is></c>';
  let sheet = '<row r="1">' + head.map((h, i) => cell(1, i, h, 1)).join('') + '</row>';
  rows.forEach((r, k) => { const n = k + 2; sheet += '<row r="' + n + '">' + [r.date, r.time, r.type, fromRial(r.amount), r.title, r.cat, r.acc, r.note].map((v, i) => cell(n, i, v, i === 3 ? 2 : 0)).join('') + '</row>'; });
  const t = totals(rows), n0 = rows.length + 3;
  [['جمع دخل', fromRial(t.income)], ['جمع خرج', fromRial(t.expense)], ['مانده', fromRial(t.net)]].forEach((x, i) => { sheet += '<row r="' + (n0 + i) + '">' + cell(n0 + i, 2, x[0], 1) + cell(n0 + i, 3, x[1], 2) + '</row>'; });
  const ws = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="8" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/><col min="4" max="4" width="18" customWidth="1"/><col min="5" max="5" width="26" customWidth="1"/><col min="6" max="7" width="16" customWidth="1"/><col min="8" max="8" width="30" customWidth="1"/></cols><sheetData>' + sheet + '</sheetData></worksheet>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return zip([
    { name: '[Content_Types].xml', data: u8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: u8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: u8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Transactions" sheetId="1" r:id="rId1"/></sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: u8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'xl/styles.xml', data: u8(styles) },
    { name: 'xl/worksheets/sheet1.xml', data: u8(ws) }
  ]);
}

// ---------------- PDF (pages are drawn on a canvas, so Persian shaping is exact, then embedded as JPEG) ----------------
function loadImg(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
export async function toPdf(rows, rangeLabel) {
  try { await Promise.all([document.fonts.load('400 24px Vazir'), document.fonts.load('600 24px Vazir'), document.fonts.load('800 24px Vazir')]); } catch (e) { /* ignore */ }
  const logo = await loadImg('mark-light.png');
  const W = 1240, H = 1754, M = 70, RH = 56, t = totals(rows), pages = [];
  const cols = [['تاریخ', 0.13], ['نوع', 0.08], ['مبلغ', 0.19], ['عنوان', 0.25], ['دسته', 0.15], ['حساب', 0.20]];
  const NAVY = '#0b2a5b';
  let cv, g, y, pageNo = 0;
  const fit = (s, w) => { s = String(s); if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  function newPage() {
    cv = document.createElement('canvas'); cv.width = W; cv.height = H; g = cv.getContext('2d'); pageNo++;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'middle';
    if (pageNo === 1) {
      g.fillStyle = NAVY; g.fillRect(0, 0, W, 190);
      g.fillStyle = '#fff'; g.font = '800 54px Vazir'; g.fillText('گزارش تراکنش‌های کیف‌نت', W - M, 70);
      g.font = '400 26px Vazir'; g.fillStyle = '#cfe0ff'; g.fillText(rangeLabel + ' · ' + jlong(new Date()), W - M, 128);
      if (logo) { const h = 110, w = logo.width / logo.height * h; g.save(); g.globalAlpha = 0.95; g.filter = 'brightness(0) invert(1)'; g.drawImage(logo, M, 40, w, h); g.restore(); g.filter = 'none'; }
      const box = (x, label, v, color) => { g.fillStyle = '#f2f5fb'; g.fillRect(x, 220, 340, 110); g.fillStyle = '#5b6b8c'; g.font = '400 24px Vazir'; g.fillText(label, x + 320, 252); g.fillStyle = color; g.font = '800 30px Vazir'; g.fillText(num(fromRial(v)) + ' ' + unitLabel(), x + 320, 300); };
      box(W - M - 340, 'جمع دخل', t.income, '#0e8a5f'); box(W - M - 700, 'جمع خرج', t.expense, '#c63c3f'); box(W - M - 1060, 'مانده', t.net, NAVY);
      y = 370;
    } else y = M + 10;
    header();
  }
  function header() {
    g.fillStyle = NAVY; g.fillRect(M, y, W - 2 * M, RH); g.fillStyle = '#fff'; g.font = '600 24px Vazir';
    let x = W - M; cols.forEach(c => { const w = (W - 2 * M) * c[1]; g.fillText(c[0], x - 14, y + RH / 2); x -= w; }); y += RH;
  }
  newPage();
  rows.forEach((r, i) => {
    if (y + RH > H - 90) { pages.push(cv); newPage(); }
    if (i % 2) { g.fillStyle = '#f6f8fc'; g.fillRect(M, y, W - 2 * M, RH); }
    g.fillStyle = '#1a2640'; g.font = '400 23px Vazir';
    const vals = [r.date, r.type, num(fromRial(r.amount)), r.title, r.cat, r.acc];
    let x = W - M; cols.forEach((c, k) => { const w = (W - 2 * M) * c[1]; g.fillStyle = k === 2 ? (r.t.type === 'income' ? '#0e8a5f' : r.t.type === 'expense' ? '#c63c3f' : NAVY) : '#1a2640'; g.fillText(fit(vals[k], w - 22), x - 14, y + RH / 2); x -= w; });
    y += RH;
  });
  if (!rows.length) { g.fillStyle = '#5b6b8c'; g.font = '400 28px Vazir'; g.textAlign = 'center'; g.fillText('تراکنشی برای این بازه ثبت نشده', W / 2, y + 60); }
  pages.push(cv);
  pages.forEach((c, i) => { const x = c.getContext('2d'); x.fillStyle = '#8a97b2'; x.font = '400 22px Vazir'; x.textAlign = 'center'; x.direction = 'ltr'; x.fillText('Kif Net · ' + (i + 1) + ' / ' + pages.length, W / 2, H - 40); });
  // --- assemble PDF ---
  const parts = [], offs = []; let len = 0;
  const push = b => { const a = typeof b === 'string' ? u8(b) : b; parts.push(a); len += a.length; };
  const obj = (n, body) => { offs[n] = len; push(n + ' 0 obj\n'); push(body); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const np = pages.length; let id = 3; const kids = [];
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const pageObjs = [];
  pages.forEach(() => { kids.push(id + ' 0 R'); pageObjs.push([id, id + 1, id + 2]); id += 3; });
  obj(2, '<< /Type /Pages /Count ' + np + ' /Kids [' + kids.join(' ') + '] >>');
  pages.forEach((c, i) => {
    const jpg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), ch => ch.charCodeAt(0)), o = pageObjs[i];
    obj(o[0], '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ' + o[1] + ' 0 R >> >> /Contents ' + o[2] + ' 0 R >>');
    offs[o[1]] = len; push(o[1] + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + W + ' /Height ' + H + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n'); push(jpg); push('\nendstream\nendobj\n');
    const cs = 'q 595 0 0 842 0 0 cm /Im0 Do Q'; obj(o[2], '<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream');
  });
  const xr = len; push('xref\n0 ' + id + '\n0000000000 65535 f \n');
  for (let n = 1; n < id; n++) push(String(offs[n]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size ' + id + ' /Root 1 0 R >>\nstartxref\n' + xr + '\n%%EOF');
  const out = new Uint8Array(len); let p = 0; parts.forEach(a => { out.set(a, p); p += a.length; });
  return out;
}
export function rangeLabel(r) { return r === 'month' ? 'یک ماه اخیر' : r === '3m' ? 'سه ماه اخیر' : 'همه‌ی تراکنش‌ها'; }
