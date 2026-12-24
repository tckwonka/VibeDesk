// VibeDesk, Apache-2.0. Oberflaeche der Tabelle. Gezeichnet wird nur, was zu sehen ist, darum bleiben auch grosse Tabellen fluessig.
'use strict';
const $ = (id) => document.getElementById(id), { COLS, ROWS } = Calc, RH = 22, CW = 92, HW = 48, HH = 22;
let book = new Calc.Book(), sh = book.sheets[0], csv = null;
let sel = { r: 0, c: 0, r2: 0, c2: 0 }, editing = null, clip = null, fill = null, drag = null;
const undo = [], redo = [];
for (const p of document.querySelectorAll('.colors')) p.innerHTML = (p.dataset.kind === 'color' ? ['#000000', '#5f6368', '#c0392b', '#e67e22', '#1e8449', '#0b6e69', '#2471a3', '#6c3483'] : ['#fff59d', '#c8e6c9', '#b3e5fc', '#f8bbd0', '#ffe0b2', '#e1bee7', '#cfd8dc']).map((c) => `<button data-do="${p.dataset.kind}" data-v="${c}" style="background:${c}"></button>`).join('') + `<button class="wide" data-do="${p.dataset.kind}" data-v="">Ohne</button>`;

// MARK: Lage der Zellen
const width = (c) => sh.cols.get(c) ?? CW;
let edges = null; // aufsummierte Breiten aller Spalten bis zur letzten geaenderten
function colX(c) {
  if (!edges || edges.s !== sh) { edges = { s: sh, x: [0] }; const last = Math.max(-1, ...sh.cols.keys()); for (let i = 0; i <= last; i++) edges.x.push(edges.x[i] + width(i)); }
  const n = edges.x.length - 1; return c <= n ? edges.x[c] : edges.x[n] + (c - n) * CW;
}
function colAt(x) { colX(0); const e = edges.x, n = e.length - 1; if (x >= e[n]) return Math.min(COLS - 1, n + Math.floor((x - e[n]) / CW)); let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (e[m] <= x) lo = m; else hi = m - 1; } return lo; }
const view = $('view'), frozen = () => sh.freeze || [0, 0];
const screenX = (c) => HW + colX(c) - (c < frozen()[1] ? 0 : view.scrollLeft), screenY = (r) => HH + r * RH - (r < frozen()[0] ? 0 : view.scrollTop);
const cellUnder = (x, y) => { const [fr, fc] = frozen(), px = x - HW, py = y - HH; return [Math.max(0, Math.min(ROWS - 1, Math.floor((py < fr * RH ? py : py + view.scrollTop) / RH))), Math.max(0, colAt(Math.max(0, px < colX(fc) ? px : px + view.scrollLeft)))]; };
const mergeAt = (r, c) => sh.merges.find((m) => r >= m[0] && r <= m[2] && c >= m[1] && c <= m[3]);
const box = (s = sel) => ({ r1: Math.min(s.r, s.r2), c1: Math.min(s.c, s.c2), r2: Math.max(s.r, s.r2), c2: Math.max(s.c, s.c2) });
const extent = () => { const f = sh.charts || [], [b, w] = [Math.max(sh.rows + 60, sel.r2 + 40, 200, ...f.map((x) => Math.ceil((x.y + x.h) / RH) + 3)), Math.max(sh.width + 8, sel.c2 + 6, 27, ...f.map((x) => colAt(x.x + x.w) + 3))]; return [Math.min(ROWS, b), Math.min(COLS, w)]; };
/// Ein Element darf in WebKit nicht beliebig hoch sein, 33 Millionen Punkte sind die Grenze
function resize() { const [r, c] = extent(); $('size').style.height = Math.min(3e7, HH + r * RH) + 'px'; $('size').style.width = HW + colX(c) + 'px'; }

// MARK: Zeichnen
const cv = $('grid'), g = cv.getContext('2d'); let planned = false, theme = null;
const paint = () => { if (!planned) { planned = true; requestAnimationFrame(() => { planned = false; draw(); }); } };
const colors = () => theme ||= (() => { const s = getComputedStyle(document.documentElement), v = (n) => s.getPropertyValue(n).trim(); return { bar: v('--bar'), line: v('--line'), text: v('--text'), dim: v('--dim'), cell: v('--cell'), grid: v('--grid'), accent: v('--accent'), on: v('--on') }; })();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { theme = null; paint(); });
const dark = (c) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 < 128; };
function draw() {
  const W = view.clientWidth, H = view.clientHeight, k = devicePixelRatio || 1, C = colors();
  if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = C.cell; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
  const [fr, fc] = frozen(), fx = HW + colX(fc), fy = HH + fr * RH;
  const top = Math.max(fr, Math.floor((view.scrollTop + fr * RH) / RH)), bottom = Math.min(ROWS - 1, Math.floor((view.scrollTop + H - HH) / RH)), left = Math.max(fc, colAt(view.scrollLeft + colX(fc))), right = colAt(view.scrollLeft + W - HW);
  const part = (r1, r2, c1, c2, x, y) => { if (r2 < r1 || c2 < c1) return; g.save(); g.beginPath(); g.rect(x, y, W - x, H - y); g.clip(); cells(r1, r2, c1, c2, C); g.restore(); };
  part(top, bottom, left, right, fx, fy); if (fr) part(0, fr - 1, left, right, fx, HH); if (fc) part(top, bottom, 0, fc - 1, HW, fy); if (fr && fc) part(0, fr - 1, 0, fc - 1, HW, HH);
  if (fr || fc) { g.fillStyle = C.dim; if (fr) g.fillRect(0, fy - 1, W, 1); if (fc) g.fillRect(fx - 1, 0, 1, H); }
  figures(fx, fy, W, H, C);
  // Kopfzeilen
  const b = box(); g.font = '12px -apple-system, Arial, sans-serif'; g.textAlign = 'center';
  const head = (r, c, x, y, w, h, on, s) => { g.fillStyle = on ? C.on : C.bar; g.fillRect(x, y, w, h); g.fillStyle = C.line; g.fillRect(x + w - 1, y, 1, h); g.fillRect(x, y + h - 1, w, 1); g.fillStyle = on ? C.text : C.dim; g.fillText(s, x + w / 2, y + h / 2 + 0.5); };
  g.save(); g.beginPath(); g.rect(HW, 0, W, HH); g.clip(); for (let c = right; c >= left; c--) head(0, c, screenX(c), 0, width(c), HH, c >= b.c1 && c <= b.c2, Calc.colName(c)); for (let c = fc - 1; c >= 0; c--) head(0, c, screenX(c), 0, width(c), HH, c >= b.c1 && c <= b.c2, Calc.colName(c)); g.restore();
  g.save(); g.beginPath(); g.rect(0, HH, HW, H); g.clip(); for (let r = bottom; r >= top; r--) head(r, 0, 0, screenY(r), HW, RH, r >= b.r1 && r <= b.r2, r + 1); for (let r = fr - 1; r >= 0; r--) head(r, 0, 0, screenY(r), HW, RH, r >= b.r1 && r <= b.r2, r + 1); g.restore();
  g.fillStyle = C.bar; g.fillRect(0, 0, HW, HH); g.fillStyle = C.line; g.fillRect(HW - 1, 0, 1, HH); g.fillRect(0, HH - 1, HW, 1);
  if (editing) place();
}
// MARK: Diagramme
let picked = null; // angeklicktes Diagramm
const spotOf = (f) => [HW + f.x - view.scrollLeft, HH + f.y - view.scrollTop];
function figures(fx, fy, W, H, C) {
  if (!sh.charts?.length) return; g.save(); g.beginPath(); g.rect(fx, fy, W - fx, H - fy); g.clip();
  for (const f of sh.charts) { const [x, y] = spotOf(f); if (x > W || y > H || x + f.w < fx || y + f.h < fy) continue; Charts.draw(g, f, Charts.data(book, sh, f), x, y, f.w, f.h, C); if (f === picked) { g.strokeStyle = g.fillStyle = C.accent; g.lineWidth = 2; g.strokeRect(x, y, f.w, f.h); g.fillRect(x + f.w - 6, y + f.h - 6, 9, 9); } }
  g.restore();
}
const figureAt = (x, y) => { const [fr, fc] = frozen(); return x < HW + colX(fc) || y < HH + fr * RH ? null : (sh.charts || []).findLast((f) => { const [a, b] = spotOf(f); return x >= a && x <= a + f.w + 3 && y >= b && y <= b + f.h + 3; }) || null; };
const onCorner = (f, x, y) => { const [a, b] = spotOf(f); return f === picked && x > a + f.w - 12 && y > b + f.h - 12; };
/// Der zusammenhaengende Block um die gewaehlte Zelle
function block() {
  const any = (r1, c1, r2, c2) => { for (const [, , x] of sh.area(r1, c1, r2, c2)) if (x.v !== undefined || x.f !== undefined) return true; return false; }, b = { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c }; let grow = true;
  while (grow) { grow = false; if (b.r1 > 0 && any(b.r1 - 1, b.c1, b.r1 - 1, b.c2)) { b.r1--; grow = true; } if (b.r2 < sh.rows - 1 && any(b.r2 + 1, b.c1, b.r2 + 1, b.c2)) { b.r2++; grow = true; } if (b.c1 > 0 && any(b.r1, b.c1 - 1, b.r2, b.c1 - 1)) { b.c1--; grow = true; } if (b.c2 < sh.width - 1 && any(b.r1, b.c2 + 1, b.r2, b.c2 + 1)) { b.c2++; grow = true; } }
  return b;
}

const FONT = 'Arial, sans-serif', shown = (x, r, c) => { const v = book.value(sh, r, c); return [v, Calc.text(v, x.s && x.s.fmt)]; };
function cells(r1, r2, c1, c2, C) {
  g.fillStyle = C.grid; for (let r = r1; r <= r2; r++) g.fillRect(0, screenY(r) + RH - 1, view.clientWidth, 1); for (let c = c1; c <= c2; c++) g.fillRect(screenX(c) + width(c) - 1, 0, 1, view.clientHeight);
  const merges = sh.merges.filter((m) => m[2] >= r1 && m[0] <= r2 && m[3] >= c1 && m[1] <= c2), covered = (r, c) => merges.some((m) => r >= m[0] && r <= m[2] && c >= m[1] && c <= m[3]);
  const one = (r, c, w, h) => {
    const x = sh.get(r, c); if (!x) return; const X = screenX(c), Y = screenY(r), s = x.s || {};
    if (s.fill) { g.fillStyle = s.fill; g.fillRect(X, Y, w - 1, h - 1); }
    if (x.v === undefined && x.f === undefined) return;
    const [v, raw] = shown(x, r, c); let t = raw; if (t === '') return;
    g.font = `${s.i ? 'italic ' : ''}${s.b ? '700 ' : ''}13px ${FONT}`;
    const al = s.align || (typeof v === 'number' ? 'right' : typeof v === 'boolean' || v instanceof Calc.Err ? 'center' : 'left'), lines = s.wrap || t.includes('\n') ? broken(t, w - 8, h) : [t], tw = g.measureText(lines[0]).width; let cl = X, cw = w;
    if (lines.length === 1 && tw > w - 6) {
      if (typeof v === 'number') t = lines[0] = !(s.fmt) && w > 40 ? short(v, w - 6) : '#'.repeat(Math.max(1, Math.floor((w - 6) / 7)));
      // Langer Text laeuft in leere Nachbarzellen weiter
      else if (al === 'left') for (let n = c + 1; n < COLS && cw < tw + 6; n++) { const y = sh.get(r, n); if ((y && (y.v !== undefined || y.f !== undefined)) || covered(r, n)) break; cw += width(n); }
    }
    g.save(); g.beginPath(); g.rect(cl, Y, cw - 1, h - 1); g.clip(); g.textAlign = al;
    g.fillStyle = s.color && !(s.color && !s.fill && dark(s.color) && dark(C.cell.length === 4 ? '#ffffff' : C.cell)) ? s.color : s.fill ? (dark(s.fill) ? '#fff' : '#000') : v instanceof Calc.Err ? '#c0392b' : C.text;
    const tx = al === 'right' ? X + w - 4 : al === 'center' ? X + w / 2 : X + 3; lines.forEach((l, i) => { const ty = Y + RH / 2 + i * 17; g.fillText(l, tx, ty); if (s.u) { const n = g.measureText(l).width; g.fillRect(al === 'right' ? tx - n : al === 'center' ? tx - n / 2 : tx, ty + 7, n, 1); } }); g.restore();
  };
  const edge = (s, X, Y, w, h) => { g.fillStyle = C.text; const k = (n) => n > 1 ? 2 : 1; if (s.bl) g.fillRect(X - 1, Y - 1, k(s.bl), h + 1); if (s.bt) g.fillRect(X - 1, Y - 1, w + 1, k(s.bt)); if (s.br) g.fillRect(X + w - k(s.br), Y - 1, k(s.br), h + 1); if (s.bm) g.fillRect(X - 1, Y + h - k(s.bm), w + 1, k(s.bm)); };
  // Text aus Spalten links vom Bild kann hereinragen
  for (let r = r1; r <= r2; r++) { for (let c = Math.max(0, c1 - 12); c <= c2; c++) if (!merges.length || !covered(r, c)) one(r, c, width(c), RH); }
  for (const m of merges) { const X = screenX(m[1]), Y = screenY(m[0]), w = colX(m[3] + 1) - colX(m[1]), h = (m[2] - m[0] + 1) * RH; g.fillStyle = C.cell; g.fillRect(X, Y, w - 1, h - 1); one(m[0], m[1], w, h); }
  for (const [r, c, x] of sh.area(r1, c1, r2, c2)) if (x.s && (x.s.bl || x.s.br || x.s.bt || x.s.bm) && !(merges.length && covered(r, c))) edge(x.s, screenX(c), screenY(r), width(c), RH);
  for (const m of merges) { const a = sh.get(m[0], m[1])?.s || {}, z = sh.get(m[2], m[3])?.s || {}; edge({ bl: a.bl, bt: a.bt, br: z.br || a.br, bm: z.bm || a.bm }, screenX(m[1]), screenY(m[0]), colX(m[3] + 1) - colX(m[1]), (m[2] - m[0] + 1) * RH); }
  const b = box(), X = screenX(b.c1), Y = screenY(b.r1), w = colX(b.c2 + 1) - colX(b.c1), h = (b.r2 - b.r1 + 1) * RH;
  g.globalAlpha = 0.12; g.fillStyle = C.accent; if (b.r1 !== b.r2 || b.c1 !== b.c2) g.fillRect(X, Y, w, h); g.globalAlpha = 1; g.strokeStyle = C.accent; g.lineWidth = 2; g.strokeRect(X, Y, w - 1, h - 1);
  g.fillStyle = C.accent; g.fillRect(X + w - 5, Y + h - 5, 7, 7);
  if (fill) { g.setLineDash([4, 3]); g.strokeRect(screenX(fill.c1), screenY(fill.r1), colX(fill.c2 + 1) - colX(fill.c1) - 1, (fill.r2 - fill.r1 + 1) * RH - 1); g.setLineDash([]); }
}
function short(v, w) { for (let d = 9; d >= 0; d--) { const t = String(+v.toFixed(d)).replace('.', ','); if (!t.includes('e') && g.measureText(t).width <= w) return t; } return '#'.repeat(Math.max(1, Math.floor(w / 7))); }
function broken(t, w, h) { const out = []; for (const p of t.split('\n')) { let l = ''; for (const x of p.split(/(?<= )/)) { if (l && g.measureText(l + x.trimEnd()).width > w) { out.push(l.trimEnd()); l = ''; } l += x; } out.push(l); } return out.slice(0, Math.max(1, Math.floor((h + 2) / 17))); }

// MARK: Aendern mit Rueckgaengig
/// list: [r, c, neue Zelle oder null]
function change(list, note) {
  const old = list.map(([r, c]) => [r, c, sh.get(r, c) || null]); apply(sh, list);
  push({ s: sh, do: list, undo: old, sel: { ...sel } }); return note;
}
function apply(s, list) { for (const [r, c, x] of list) s.put(r, c, x); }
function push(e) { undo.push(e); if (undo.length > 200) undo.shift(); redo.length = 0; done(); }
/// Fuer Umbauten am ganzen Blatt: vorher und nachher als Kopie
const snap = () => book.sheets.map((s) => ({ s, name: s.name, cells: new Map(s.cells), cols: new Map(s.cols), merges: s.merges.map((m) => m.slice()), rows: s.rows, width: s.width, freeze: s.freeze, charts: JSON.stringify(s.charts || []) }));
function restore(p) { book.sheets = p.map((x) => { Object.assign(x.s, { name: x.name, cells: new Map(x.cells), cols: new Map(x.cols), merges: x.merges.map((m) => m.slice()), rows: x.rows, width: x.width, freeze: x.freeze, charts: JSON.parse(x.charts) }); return x.s; }); picked = null; if (!book.sheets.includes(sh)) sh = book.sheets[0]; }
function rebuild(f) { const a = snap(); if (f() === false) { restore(a); return; } const b = snap(); push({ before: a, after: b, s: sh, sel: { ...sel } }); }
function done() { book.changed(); edges = null; resize(); paint(); bar(); Office.touched(); }
function step(from, to, back) {
  if (editing) cancel(); const e = from.pop(); if (!e) return; to.push(e);
  if (e.before) restore(back ? e.before : e.after); else apply(e.s, back ? e.undo : e.do);
  if (book.sheets.includes(e.s)) sh = e.s; sel = { ...e.sel }; tabs(); done(); show();
}
const tidyCell = (x) => x.v === undefined && x.f === undefined && !x.s ? null : x;
function setStyle(f) {
  const b = box(), list = []; let n = 0;
  const each = (r, c) => { const x = sh.get(r, c) || {}, s = { ...x.s }; f(s, r, c); for (const k in s) if (s[k] === undefined || s[k] === '' || s[k] === false) delete s[k]; const y = { ...(x.f !== undefined ? { f: x.f, cache: x.cache } : x.v !== undefined ? { v: x.v } : {}) }; if (Object.keys(s).length) y.s = s; list.push([r, c, tidyCell(y)]); n++; };
  const full = b.r2 - b.r1 >= ROWS - 1 || b.c2 - b.c1 >= COLS - 1; // ganze Spalte: nur belegte Zellen, sonst waeren es eine Million
  if (full) { for (const [r, c] of sh.area(b.r1, b.c1, b.r2, b.c2)) each(r, c); } else if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 300000) { Office.say('Dafür sind zu viele Zellen markiert.'); return; } else for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) each(r, c);
  if (n) change(list);
}

// MARK: Bearbeiten
const ed = $('cell'), fx = $('fx');
const current = () => { const m = mergeAt(sel.r, sel.c); return m ? [m[0], m[1]] : [sel.r, sel.c]; };
function edit(text, inBar = false) {
  const [r, c] = current(); editing = { s: sh, r, c, typed: text !== undefined }; const t = text ?? Calc.editText(sh.get(r, c));
  if (!inBar) { ed.value = t; ed.focus({ preventScroll: true }); ed.setSelectionRange(t.length, t.length); } fx.value = inBar ? fx.value : t; if (inBar) ed.value = t; place();
}
function place() {
  const { r, c } = editing, m = mergeAt(r, c); g.font = `13px ${FONT}`;
  const need = Math.max(...ed.value.split('\n').map((l) => g.measureText(l).width)) + 14, w = m ? colX(m[3] + 1) - colX(c) : width(c), x = screenX(c), y = screenY(r), lines = ed.value.split('\n').length;
  if (editing.s !== sh) return; Object.assign(ed.style, { left: x - 1 + 'px', top: y - 1 + 'px', width: Math.min(Math.max(w + 1, need), Math.max(w + 1, view.clientWidth - x)) + 'px', height: Math.max(m ? (m[2] - m[0] + 1) * RH : RH, lines * 17 + 5) + 1 + 'px' });
}
function hide() { editing = null; ed.value = ''; ed.style.left = '-9000px'; ed.focus({ preventScroll: true }); }
function cancel() { hide(); show(); }
function commit() {
  if (!editing) return true; const { r, c, s } = editing, t = (document.activeElement === fx ? fx : ed).value, x = s.get(r, c) || null;
  if (t === Calc.editText(x)) { hide(); show(); return true; }
  let e; try { e = Calc.entry(t); } catch (_) {
    // Vergessene Klammern am Ende ergaenzen wir, wie es Tabellenprogramme sonst auch tun
    const miss = (t.replace(/"[^"]*"/g, '').match(/\(/g) || []).length - (t.replace(/"[^"]*"/g, '').match(/\)/g) || []).length;
    try { if (miss <= 0) throw 0; e = Calc.entry(t + ')'.repeat(miss)); } catch (_) { Office.say('Diese Formel verstehe ich nicht. Beispiel: =SUMME(A1:A5)'); return false; }
  }
  if (x && x.s && x.s.fmt === '@' && t[0] !== '=') e = { v: t };
  const st = { ...(x && x.s) }; if (e.fmt && !st.fmt) st.fmt = e.fmt; else if (e.fmt && Calc.isDate(e.fmt) && !Calc.isDate(st.fmt)) st.fmt = e.fmt;
  const y = e.f !== undefined ? { f: e.f } : e.v === null ? {} : { v: e.v }; if (e.f !== undefined && !st.fmt) { const f = guess(e.f); if (f) st.fmt = f; } if (Object.keys(st).length) y.s = st;
  if (s !== sh) { sh = s; tabs(); } hide(); change([[r, c, tidyCell(y)]]); show(); return true;
}
/// Eine Summe aus Geldbetraegen soll auch wie Geld aussehen
function guess(f) { try { for (const t of Calc.tokens(f, Calc.EN)) { if (t.t === 'fn' && !/^(SUM|SUMIF|SUMIFS|AVERAGE|MIN|MAX|ROUND|IF)$/.test(t.v)) return null; if (t.t === 'ref' && t.a.r !== null && t.a.c !== null) { const s = t.sheet === undefined ? sh : book.sheet(t.sheet), x = s && s.get(t.a.r, t.a.c); return x && x.s && x.s.fmt !== '@' ? x.s.fmt : null; } } } catch (_) {} return null; }
ed.addEventListener('input', () => { if (!editing) { const t = ed.value; if (t) { editing = { s: sh, r: current()[0], c: current()[1], typed: true }; } } if (editing) { fx.value = ed.value; place(); } });
fx.addEventListener('focus', () => { if (!editing) edit(undefined, true); }); fx.addEventListener('input', () => { if (!editing) edit(undefined, true); ed.value = fx.value; place(); });

// MARK: Auswahl
function show() {
  const [r, c] = current(), x = sh.get(r, c); if (!editing) fx.value = Calc.editText(x); $('name').textContent = Calc.cellName(r, c); bar(); paint(); totals();
}
let totalTimer = 0;
function totals() { clearTimeout(totalTimer); totalTimer = setTimeout(() => {
  const b = box(), el = $('tabs').querySelector('span'); if (!el) return; if (b.r1 === b.r2 && b.c1 === b.c2) { el.textContent = ''; return; }
  let n = 0, s = 0, k = 0; for (const [r, c] of sh.area(b.r1, b.c1, b.r2, b.c2)) { const v = book.value(sh, r, c); if (v === null || v === undefined) continue; k++; if (typeof v === 'number') { n++; s += v; } }
  el.textContent = k ? (n ? `Summe ${Calc.text(+s.toPrecision(12))}   Mittelwert ${Calc.text(+(s / n).toPrecision(8))}   ` : '') + `Anzahl ${k}` : '';
}, 60); }
function bar() { const [r, c] = current(), s = (sh.get(r, c) || {}).s || {}; for (const b of document.querySelectorAll('#bar > button[data-do]')) { const d = b.dataset; b.classList.toggle('on', d.do === 'align' ? s.align === d.v : ['b', 'i', 'u', 'wrap'].includes(d.do) && !!s[d.do]); } }
function select(r, c, extend = false) {
  picked = null;
  r = Math.max(0, Math.min(ROWS - 1, r)); c = Math.max(0, Math.min(COLS - 1, c));
  if (extend) { sel.r2 = r; sel.c2 = c; } else { const m = mergeAt(r, c); sel = m ? { r: m[0], c: m[1], r2: m[2], c2: m[3] } : { r, c, r2: r, c2: c }; }
  resize(); reveal(r, c); show();
}
function reveal(r, c) {
  const [fr, fc] = frozen(), x = colX(c), y = r * RH, l = view.scrollLeft + colX(fc), t = view.scrollTop + fr * RH, w = view.clientWidth - HW, h = view.clientHeight - HH;
  if (c >= fc) { if (x < l) view.scrollLeft = x - colX(fc); else if (x + width(c) > view.scrollLeft + w) view.scrollLeft = x + width(c) - w + 1; }
  if (r >= fr) { if (y < t) view.scrollTop = y - fr * RH; else if (y + RH > view.scrollTop + h) view.scrollTop = y + RH - h + 1; }
}
/// ⌘ und Pfeil: bis ans Ende des Blocks
function jump(r, c, dr, dc) {
  const full = (a, b) => { const x = sh.get(a, b); return !!x && (x.v !== undefined || x.f !== undefined); }, inside = (a, b) => a >= 0 && b >= 0 && a < Math.max(sh.rows, r + 1) && b < Math.max(sh.width, c + 1);
  const start = full(r, c) && full(r + dr, c + dc); let [a, b] = [r + dr, c + dc]; if (!inside(a, b)) return [Math.max(0, r + (dr < 0 ? -r : 0)), Math.max(0, c + (dc < 0 ? -c : 0))];
  if (start) { while (inside(a + dr, b + dc) && full(a + dr, b + dc)) { a += dr; b += dc; } } else while (inside(a, b) && !full(a, b)) { a += dr; b += dc; }
  return [Math.max(0, Math.min(a, Math.max(sh.rows - 1, 0))), Math.max(0, Math.min(b, Math.max(sh.width - 1, 0)))];
}

document.addEventListener('keydown', (e) => {
  const k = e.key, cmd = e.metaKey || e.ctrlKey, t = e.target, inCell = t === ed || t === fx || t === document.body; if (!inCell) return;
  if (cmd && !e.altKey) {
    const low = k.toLowerCase();
    if (low === 'z') { e.preventDefault(); if (editing) { cancel(); return; } e.shiftKey ? step(redo, undo, false) : step(undo, redo, true); return; }
    if (!editing && ['b', 'i', 'u'].includes(low)) { e.preventDefault(); act(low); return; }
    if (low === 'f') { e.preventDefault(); act('find'); return; }
    if (!editing && low === 'a') { e.preventDefault(); sel = { r: 0, c: 0, r2: Math.max(0, sh.rows - 1), c2: Math.max(0, sh.width - 1) }; show(); return; }
  }
  const dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (editing) {
    if (k === 'Escape') { e.preventDefault(); cancel(); }
    else if (k === 'Enter' && (e.altKey || cmd)) { e.preventDefault(); if (t === ed) document.execCommand('insertText', false, '\n') || ed.setRangeText('\n', ed.selectionStart, ed.selectionEnd, 'end'); place(); }
    else if (k === 'Enter' || k === 'Tab') { e.preventDefault(); if (commit()) k === 'Tab' ? select(sel.r, sel.c + (e.shiftKey ? -1 : 1)) : select(sel.r + (e.shiftKey ? -1 : 1), sel.c); }
    // Wer einfach losgetippt hat, wechselt mit dem Pfeil zur naechsten Zelle
    else if (dir && editing.typed && t === ed && !e.shiftKey && !cmd && ed.value[0] !== '=') { e.preventDefault(); if (commit()) select(sel.r + dir[0], sel.c + dir[1]); }
    return;
  }
  const page = Math.max(1, Math.floor((view.clientHeight - HH) / RH) - 1), [r, c] = e.shiftKey ? [sel.r2, sel.c2] : [sel.r, sel.c], m = !e.shiftKey && mergeAt(r, c);
  const go = (a, b) => { e.preventDefault(); select(a, b, e.shiftKey); };
  if (dir) cmd ? go(...jump(r, c, ...dir)) : go(dir[0] > 0 && m ? m[2] + 1 : r + dir[0], dir[1] > 0 && m ? m[3] + 1 : c + dir[1]);
  else if (k === 'Enter') { e.preventDefault(); select(sel.r + (e.shiftKey ? -1 : 1), sel.c); } else if (k === 'Tab') { e.preventDefault(); select(sel.r, sel.c + (e.shiftKey ? -1 : 1)); }
  else if (k === 'PageDown') go(r + page, c); else if (k === 'PageUp') go(r - page, c); else if (k === 'Home') go(cmd ? 0 : r, 0); else if (k === 'End') go(cmd ? Math.max(0, sh.rows - 1) : r, Math.max(0, sh.width - 1));
  else if (picked && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); act('chartDelete'); } else if (picked && k === 'Escape') { picked = null; paint(); }
  else if (k === 'F2') { e.preventDefault(); edit(); } else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clear(); } else if (k === 'Escape') { clip = null; }
});
const kept = (x) => x.s ? { s: x.s } : null;
function clear() { const b = box(), list = []; for (const [r, c, x] of sh.area(b.r1, b.c1, b.r2, b.c2)) if (x.v !== undefined || x.f !== undefined) list.push([r, c, kept(x)]); if (list.length) { change(list); show(); } }

// MARK: Maus
const at = (e) => { const b = view.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const divider = (x, y) => { if (y > HH || x < HW) return -1; for (const c of [cellUnder(x - 4, HH)[1], cellUnder(x + 4, HH)[1]]) if (Math.abs(screenX(c) + width(c) - x) <= 4) return c; return -1; };
const onHandle = (x, y) => { const b = box(); return Math.abs(screenX(b.c2) + width(b.c2) - 1 - x) < 6 && Math.abs(screenY(b.r2) + RH - 1 - y) < 6; };
view.addEventListener('mousedown', (e) => {
  const [x, y] = at(e); if (x > view.clientWidth || y > view.clientHeight) return; e.preventDefault(); for (const p of document.querySelectorAll('.pop.open')) p.classList.remove('open');
  const [r, c] = cellUnder(x, y);
  // Beim Schreiben einer Formel setzt ein Klick den Bezug ein
  if (editing && x > HW && y > HH && !(editing.s === sh && r === editing.r && c === editing.c)) { const f = document.activeElement === fx ? fx : ed, v = f.value.slice(0, f.selectionStart); if (f.value[0] === '=' && (/[=(;+\-*/^&<>:]\s*$/.test(v) || (drag && drag.kind === 'ref'))) { drag = { kind: 'ref', f, r, c, from: f.selectionStart, to: f.selectionStart }; insertRef(r, c); return; } }
  const f = figureAt(x, y);
  if (f) {
    if (editing && !commit()) return; picked = f; paint(); ed.focus({ preventScroll: true }); if (e.button) return; if (e.detail === 2) { act('chartTitle'); return; }
    drag = { kind: onCorner(f, x, y) ? 'scale' : 'chart', f, x, y, from: { ...f }, before: snap() }; return;
  }
  if (picked) { picked = null; paint(); }
  if (e.button === 2) { const b = box(); if (editing && !commit()) return; if (r < b.r1 || r > b.r2 || c < b.c1 || c > b.c2) select(r, c); return; }
  if (e.button) return; if (editing && !commit()) return; ed.focus({ preventScroll: true });
  const d = divider(x, y); if (d >= 0) { if (e.detail >= 2) { fit(d); return; } drag = { kind: 'width', c: d, x, w: width(d), before: snap() }; return; }
  if (y < HH && x < HW) { sel = { r: 0, c: 0, r2: ROWS - 1, c2: COLS - 1 }; show(); return; }
  if (y < HH) { if (!e.shiftKey) sel = { r: 0, c, r2: ROWS - 1, c2: c }; else sel.c2 = c; drag = { kind: 'cols' }; show(); return; }
  if (x < HW) { if (!e.shiftKey) sel = { r, c: 0, r2: r, c2: COLS - 1 }; else sel.r2 = r; drag = { kind: 'rows' }; show(); return; }
  if (onHandle(x, y)) { drag = { kind: 'fill' }; return; }
  if (e.detail === 2) { select(r, c); edit(); return; }
  select(r, c, e.shiftKey); drag = { kind: 'cells' };
});
function insertRef(r, c) { const d = drag, s = (editing.s !== sh ? `${/^[A-Za-zÀ-ž_][\wÀ-ž.]*$/.test(sh.name) ? sh.name : `'${sh.name.replace(/'/g, "''")}'`}!` : '') + Calc.cellName(d.r, d.c) + (r === d.r && c === d.c ? '' : ':' + Calc.cellName(r, c)); d.f.setRangeText(s, d.from, d.to, 'end'); d.to = d.from + s.length; const o = d.f === fx ? ed : fx; o.value = d.f.value; place(); paint(); }
window.addEventListener('mousemove', (e) => {
  const [x, y] = at(e); if (!drag) { const f = figureAt(x, y); view.style.cursor = f ? onCorner(f, x, y) ? 'nwse-resize' : 'move' : divider(x, y) >= 0 ? 'col-resize' : x < HW || y < HH ? 'default' : onHandle(x, y) ? 'crosshair' : 'cell'; return; }
  const [r, c] = cellUnder(x, y);
  if (drag.kind === 'chart' || drag.kind === 'scale') { const { f, from: o } = drag, dx = x - drag.x, dy = y - drag.y; if (drag.kind === 'chart') Object.assign(f, { x: Math.max(0, Math.round(o.x + dx)), y: Math.max(0, Math.round(o.y + dy)) }); else Object.assign(f, { w: Math.max(160, Math.round(o.w + dx)), h: Math.max(120, Math.round(o.h + dy)) }); paint(); return; }
  if (drag.kind === 'width') { sh.cols.set(drag.c, Math.max(16, Math.min(900, drag.w + x - drag.x))); edges = null; paint(); }
  else if (drag.kind === 'ref') insertRef(r, c); else if (drag.kind === 'cells') { if (r !== sel.r2 || c !== sel.c2) select(r, c, true); } else if (drag.kind === 'cols') { sel.c2 = c; show(); } else if (drag.kind === 'rows') { sel.r2 = r; show(); }
  else if (drag.kind === 'fill') { const b = box(), down = Math.max(r - b.r2, b.r1 - r), side = Math.max(c - b.c2, b.c1 - c); fill = down >= side ? { r1: Math.min(b.r1, r), r2: Math.max(b.r2, r), c1: b.c1, c2: b.c2 } : { r1: b.r1, r2: b.r2, c1: Math.min(b.c1, c), c2: Math.max(b.c2, c) }; paint(); }
});
window.addEventListener('mouseup', () => { const d = drag; drag = null; if (!d) return; if (d.kind === 'width' && width(d.c) !== d.w) push({ before: d.before, after: snap(), s: sh, sel: { ...sel } }); if ((d.kind === 'chart' || d.kind === 'scale') && ['x', 'y', 'w', 'h'].some((k) => d.f[k] !== d.from[k])) push({ before: d.before, after: snap(), s: sh, sel: { ...sel } }); if (d.kind === 'fill' && fill) { const f = fill; fill = null; spread(f); } });
view.addEventListener('contextmenu', (e) => { e.preventDefault(); Office.post({ menu: true }); });
view.addEventListener('scroll', paint); new ResizeObserver(paint).observe(view);
function fit(c) { rebuild(() => { let w = 30; for (const [r, , x] of sh.area(0, c, sh.rows - 1, c)) { g.font = `${x.s && x.s.b ? '700 ' : ''}13px ${FONT}`; w = Math.max(w, g.measureText(shown(x, r, c)[1]).width + 12); } sh.cols.set(c, Math.min(600, Math.ceil(w))); }); }

/// Ausfuellen: Formeln wandern mit, zwei Zahlen oder ein Datum werden als Reihe fortgesetzt.
function spread(f) {
  const b = box(), down = f.r1 !== b.r1 || f.r2 !== b.r2, list = [], n = down ? b.r2 - b.r1 + 1 : b.c2 - b.c1 + 1, lanes = down ? [b.c1, b.c2] : [b.r1, b.r2], get = (i, l) => down ? sh.get(b.r1 + i, l) : sh.get(l, b.c1 + i);
  if ((f.r2 - f.r1 + 1) * (f.c2 - f.c1 + 1) > 300000) return;
  for (let l = lanes[0]; l <= lanes[1]; l++) {
    const src = Array.from({ length: n }, (_, i) => get(i, l)), nums = src.every((x) => x && x.f === undefined && typeof x.v === 'number'), date = nums && src[0].s && src[0].s.fmt && Calc.isDate(src[0].s.fmt), gap = nums ? n > 1 ? (src[n - 1].v - src[0].v) / (n - 1) : date ? 1 : 0 : 0;
    const end = !nums && n === 1 && src[0] && typeof src[0].v === 'string' && /^(.*?)(\d+)$/.exec(src[0].v);
    for (let i = (down ? f.r1 - b.r1 : f.c1 - b.c1); i <= (down ? f.r2 - b.r1 : f.c2 - b.c1); i++) {
      if (i >= 0 && i < n) continue; const j = ((i % n) + n) % n, x = src[j], [r, c] = down ? [b.r1 + i, l] : [l, b.c1 + i];
      if (!x) { list.push([r, c, null]); continue; } const y = { ...(x.s ? { s: x.s } : {}) };
      if (x.f !== undefined) y.f = Calc.shifted(x.f, down ? i - j : 0, down ? 0 : i - j); else if (nums) y.v = +(src[0].v + gap * i).toPrecision(14); else if (end && +end[2] + i >= 0) y.v = end[1] + String(+end[2] + i).padStart(end[2].length, '0'); else if (x.v !== undefined) y.v = x.v;
      list.push([r, c, tidyCell(y)]);
    }
  }
  sel = { r: f.r1, c: f.c1, r2: f.r2, c2: f.c2 }; change(list); show();
}

// MARK: Zwischenablage
const quote = (s) => /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
for (const t of ['copy', 'cut']) document.addEventListener(t, (e) => {
  if (editing || ![ed, document.body].includes(document.activeElement)) return; e.preventDefault(); const b = box(); b.r2 = Math.min(b.r2, Math.max(b.r1, sh.rows - 1)); b.c2 = Math.min(b.c2, Math.max(b.c1, sh.width - 1));
  if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 500000) { Office.say('Dafür sind zu viele Zellen markiert.'); return; }
  const rows = [], data = []; for (let r = b.r1; r <= b.r2; r++) { const a = [], d = []; for (let c = b.c1; c <= b.c2; c++) { const x = sh.get(r, c); a.push(x ? quote(shown(x, r, c)[1]) : ''); d.push(x || null); } rows.push(a.join('\t')); data.push(d); }
  clip = { text: rows.join('\n'), data, r: b.r1, c: b.c1, s: sh, cut: t === 'cut' }; e.clipboardData.setData('text/plain', clip.text || ' ');
  if (t === 'cut') change(data.flatMap((d, i) => d.map((x, j) => [b.r1 + i, b.c1 + j, null])).filter(([r, c]) => sh.get(r, c)));
});
document.addEventListener('paste', (e) => {
  if (editing || ![ed, document.body].includes(document.activeElement)) return; e.preventDefault(); const t = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n'); if (!t) return;
  const b = box(), own = clip && (clip.text || ' ') === t, src = own ? clip.data : Xlsx.split(t.replace(/\n$/, ''), '\t').map((r) => r.map((s) => { let x; try { x = Calc.entry(s); } catch (_) { x = { v: s }; } return x.f !== undefined ? { f: x.f } : x.v === null ? null : { v: x.v, ...(x.fmt ? { s: { fmt: x.fmt } } : {}) }; })), list = [];
  if (!src.length || !src[0].length) return; const h = src.length, w = Math.max(...src.map((r) => r.length)), one = b.r2 - b.r1 < ROWS - 1 && b.c2 - b.c1 < COLS - 1;
  // Ist ein Vielfaches markiert, wird wiederholt
  const R = one && (b.r2 - b.r1 + 1) % h === 0 ? b.r2 - b.r1 + 1 : h, W = one && (b.c2 - b.c1 + 1) % w === 0 ? b.c2 - b.c1 + 1 : w; if (R * W > 500000) { Office.say('Dafür sind zu viele Zellen markiert.'); return; }
  for (let i = 0; i < R; i++) for (let j = 0; j < W; j++) { const r = b.r1 + i, c = b.c1 + j, x = src[i % h][j % w]; if (r >= ROWS || c >= COLS) continue; const old = sh.get(r, c); let y = x ? { ...(x.f !== undefined ? { f: own && !clip.cut ? Calc.shifted(x.f, r - clip.r - i % h, c - clip.c - j % w) : x.f } : x.v !== undefined ? { v: x.v } : {}), ...(own ? x.s ? { s: x.s } : {} : old && old.s ? { s: { ...x.s, ...old.s } } : x.s ? { s: x.s } : {}) } : own ? null : old ? kept(old) : null; if (y || old) list.push([r, c, y && tidyCell(y)]); }
  sel = { r: b.r1, c: b.c1, r2: Math.min(ROWS - 1, b.r1 + R - 1), c2: Math.min(COLS - 1, b.c1 + W - 1) }; change(list); show();
});

// MARK: Befehle
function move(axis, from, n) {
  const target = sh; for (const s of book.sheets) for (const [k, x] of s.cells) if (x.f !== undefined) { const f = Calc.adjusted(x.f, axis, from, n, target.name, s === target); if (f !== x.f) s.cells.set(k, { ...(x.s ? { s: x.s } : {}), f, ...(x.cache !== undefined ? { cache: x.cache } : {}) }); }
  for (const s of book.sheets) Charts.remap(s, (f) => Calc.adjusted(f, axis, from, n, target.name, s === target));
  const old = sh.cells; sh.cells = new Map(); sh.rows = sh.width = 0; const to = (i) => n > 0 ? (i >= from ? i + n : i) : i >= from - n ? i + n : i >= from ? -1 : i;
  for (const [k, x] of old) { let r = Math.floor(k / COLS), c = k % COLS; if (axis === 'r') r = to(r); else c = to(c); if (r >= 0 && c >= 0 && r < ROWS && c < COLS) sh.put(r, c, x); }
  if (axis === 'c') { const w = [...sh.cols]; sh.cols.clear(); for (const [c, x] of w) if (to(c) >= 0) sh.cols.set(to(c), x); }
  const [a, b] = axis === 'r' ? [0, 2] : [1, 3]; sh.merges = sh.merges.map((m) => { const x = m.slice(), end = from - n; if (n > 0) { if (x[a] >= from) x[a] += n; if (x[b] >= from) x[b] += n; } else { if (x[a] >= from && x[b] < end) return null; x[a] = x[a] >= end ? x[a] + n : Math.min(x[a], from); x[b] = x[b] >= end ? x[b] + n : x[b] >= from ? from - 1 : x[b]; } return x[a] === x[b] && (axis === 'r' ? x[1] === x[3] : x[0] === x[2]) ? null : x; }).filter(Boolean);
}
const actions = {
  undo: () => step(undo, redo, true), redo: () => step(redo, undo, false),
  fmt: (v) => setStyle((s) => { s.fmt = v; }), color: (v) => setStyle((s) => { s.color = v; }), fill: (v) => setStyle((s) => { s.fill = v; }), wrap: () => toggle('wrap'), b: () => toggle('b'), i: () => toggle('i'), u: () => toggle('u'),
  align: (v) => { const [r, c] = current(), on = ((sh.get(r, c) || {}).s || {}).align === v; setStyle((s) => { s.align = on ? undefined : v; }); },
  more: () => decimals(1), less: () => decimals(-1),
  insRow: () => { const b = box(); rebuild(() => move('r', b.r1, b.r2 - b.r1 >= ROWS - 1 ? 1 : b.r2 - b.r1 + 1)); }, insCol: () => { const b = box(); rebuild(() => move('c', b.c1, b.c2 - b.c1 >= COLS - 1 ? 1 : b.c2 - b.c1 + 1)); },
  delRow: () => { const b = box(); if (b.r2 - b.r1 >= ROWS - 1) { clear(); return; } rebuild(() => move('r', b.r1, -(b.r2 - b.r1 + 1))); select(b.r1, b.c1); }, delCol: () => { const b = box(); if (b.c2 - b.c1 >= COLS - 1) { clear(); return; } rebuild(() => move('c', b.c1, -(b.c2 - b.c1 + 1))); select(b.r1, b.c1); },
  merge() {
    const b = box(), hit = sh.merges.filter((m) => m[2] >= b.r1 && m[0] <= b.r2 && m[3] >= b.c1 && m[1] <= b.c2);
    if (hit.length) { rebuild(() => { sh.merges = sh.merges.filter((m) => !hit.includes(m)); }); return; } if (b.r1 === b.r2 && b.c1 === b.c2) { Office.say('Markiere zuerst mehrere Zellen.'); return; }
    const more = [...sh.area(b.r1, b.c1, b.r2, b.c2)].filter(([r, c, x]) => (r !== b.r1 || c !== b.c1) && (x.v !== undefined || x.f !== undefined));
    if (more.length) { Office.say('Nur die erste Zelle darf gefüllt sein, sonst ginge Inhalt verloren.'); return; } rebuild(() => { sh.merges.push([b.r1, b.c1, b.r2, b.c2]); });
  },
  freeze: () => rebuild(() => { sh.freeze = sh.freeze ? undefined : [Math.min(50, sel.r), Math.min(20, sel.c)]; if (sh.freeze && !sh.freeze[0] && !sh.freeze[1]) { sh.freeze = undefined; Office.say('Wähle die Zelle rechts unter dem Teil, der stehen bleiben soll.'); return false; } view.scrollTop = view.scrollLeft = 0; }),
  sum() {
    const b = box(), [r, c] = [sel.r, sel.c], n = (a, d) => { const x = sh.get(a, d); return !!x && typeof book.value(sh, a, d) === 'number'; };
    if (b.r2 > b.r1 && b.r2 < ROWS - 1) { change(Array.from({ length: b.c2 - b.c1 + 1 }, (_, i) => { const at = b.c1 + i, x = sh.get(b.r1, at); return [b.r2 + 1, at, { f: `SUM(${Calc.cellName(b.r1, at)}:${Calc.cellName(b.r2, at)})`, ...(x && x.s && x.s.fmt ? { s: { fmt: x.s.fmt } } : {}) }]; }).filter(([a, d]) => { const x = sh.get(a, d); return !x || (x.v === undefined && x.f === undefined); })); select(b.r2 + 1, b.c1); return; }
    let a = r; while (a > 0 && n(a - 1, c)) a--; let d = c; if (a === r) while (d > 0 && n(r, d - 1)) d--; edit(`=SUMME(${a < r ? Calc.cellName(a, c) + ':' + Calc.cellName(r - 1, c) : d < c ? Calc.cellName(r, d) + ':' + Calc.cellName(r, c - 1) : ''})`); editing.typed = false; if (a === r && d === c) ed.setSelectionRange(7, 7);
  },
  sort(v) {
    let b = box(); const key = sel.c, dir = +v;
    if (b.r1 === b.r2) { // nur eine Zelle: der zusammenhaengende Block darum
      b = block();
      // Ueberschrift: oben Text, darunter etwas anderes, oder die erste Zeile ist fett
      const v0 = book.value(sh, b.r1, key), v1 = book.value(sh, b.r1 + 1, key), h = sh.get(b.r1, key); if (b.r2 > b.r1 && ((typeof v0 === 'string' && typeof v1 === 'number') || (h && h.s && h.s.b))) b.r1++;
    }
    b.r2 = Math.min(b.r2, sh.rows - 1); b.c2 = Math.min(b.c2, sh.width - 1); if (b.r2 <= b.r1) return; if (sh.merges.some((m) => m[2] >= b.r1 && m[0] <= b.r2)) { Office.say('Mit verbundenen Zellen geht Sortieren nicht.'); return; }
    const rows = []; for (let r = b.r1; r <= b.r2; r++) rows.push([r, book.value(sh, r, key)]); const empty = (x) => x === null || x === undefined || x === '', cmp = (a, c) => a instanceof Calc.Err || c instanceof Calc.Err ? (a instanceof Calc.Err) - (c instanceof Calc.Err) : Calc.compare(a, c);
    rows.sort((a, c) => empty(a[1]) - empty(c[1]) || (empty(a[1]) ? 0 : cmp(a[1], c[1]) * dir) || a[0] - c[0]);
    const list = []; rows.forEach(([from], i) => { const to = b.r1 + i; for (let c = b.c1; c <= b.c2; c++) { const x = sh.get(from, c), y = sh.get(to, c); if (x || y) list.push([to, c, x ? (x.f !== undefined && from !== to ? { ...(x.s ? { s: x.s } : {}), f: Calc.shifted(x.f, to - from, 0) } : x) : null]); } }); change(list); show();
  },
  find: () => Office.post({ ask: 'find', text: last }),
  border(v) {
    const b = box(), r2 = mergeAt(b.r2, b.c2)?.[2] ?? b.r2; if (!v) { setStyle((s) => { s.bl = s.br = s.bt = s.bm = undefined; }); return; }
    setStyle((s, r, c) => { const all = v === 'all', out = v === 'outer'; if (all || (out && c === b.c1)) s.bl = 1; if (all || (out && c === b.c2)) s.br = 1; if (all || ((out || v === 'top') && r === b.r1)) s.bt = 1; if (all || ((out || v === 'bottom') && r === r2)) s.bm = 1; if (v === 'thick' && r === r2) s.bm = 2; });
  },
  chart(v) {
    if (picked) { const i = sh.charts.indexOf(picked); rebuild(() => { sh.charts[i].type = v; }); picked = sh.charts[i]; return; }
    let b = box(); if (b.r1 === b.r2 && b.c1 === b.c2) b = block(); b.r2 = Math.min(b.r2, sh.rows - 1); b.c2 = Math.min(b.c2, sh.width - 1);
    const f = b.r2 >= b.r1 && b.c2 >= b.c1 && Charts.from(book, sh, b, v); if (!f) { Office.say('Markiere zuerst Zellen mit Zahlen.'); return; }
    // Rechts neben die Daten, bei wenig Platz darunter
    const right = colX(b.c2 + 1) + 20, beside = right + 300 < view.scrollLeft + view.clientWidth - HW; Object.assign(f, { x: beside ? right : colX(b.c1) + 10, y: (beside ? b.r1 : b.r2 + 2) * RH + 4, w: 460, h: 280 });
    if (beside) f.w = Math.min(460, view.scrollLeft + view.clientWidth - HW - right - 16); rebuild(() => { (sh.charts ||= []).push(f); }); picked = sh.charts.at(-1);
    const low = f.y + f.h - view.scrollTop - (view.clientHeight - HH); if (low > 0) view.scrollTop += Math.min(low + 10, f.y - view.scrollTop);
  },
  chartTitle() { if (!picked && sh.charts?.length === 1) picked = sh.charts[0]; if (!picked) { Office.say('Klicke zuerst auf ein Diagramm.'); return; } Office.post({ ask: 'chart', text: picked.title }); },
  chartDelete() { if (!picked) { Office.say('Klicke zuerst auf ein Diagramm.'); return; } const i = sh.charts.indexOf(picked); rebuild(() => { sh.charts.splice(i, 1); }); picked = null; },
  addSheet: () => { let s; rebuild(() => { let n = book.sheets.length + 1; while (book.sheet('Tabelle' + n)) n++; s = new Calc.Sheet('Tabelle' + n); book.sheets.push(s); }); go(s); },
};
let last = '';
const toggle = (k) => { const [r, c] = current(), on = !((sh.get(r, c) || {}).s || {})[k]; setStyle((s) => { s[k] = on || undefined; }); };
function decimals(d) { const [r, c] = current(), x = sh.get(r, c), code = (x && x.s && x.s.fmt) || ''; if (Calc.isDate(code)) return; const base = code && code !== '@' ? code : (() => { const v = book.value(sh, r, c), n = typeof v === 'number' ? (String(v).split('.')[1] || '').length : 0; return '0' + (n ? '.' + '0'.repeat(Math.min(9, n)) : ''); })(); const f = base.replace(/(0|#)(\.0+)?(?=[^0#.,]|$)/g, (m, a, z = '') => { const n = Math.max(0, Math.min(10, z.length - (z ? 1 : 0) + d)); return a + (n ? '.' + '0'.repeat(n) : ''); }); setStyle((s) => { s.fmt = f; }); }
function act(n, v) { if (editing && n !== 'sum' && !commit()) return; if (editing) cancel(); actions[n](v); bar(); paint(); if (!editing) ed.focus({ preventScroll: true }); }
Office.toolbar($('bar'), act);

function go(s) { if (editing && !(ed.value[0] === '=' || fx.value[0] === '=') && !commit()) return; picked = null; s.view = undefined; sh.spot = { ...sel, x: view.scrollLeft, y: view.scrollTop }; sh = s; const p = s.spot || { r: 0, c: 0, r2: 0, c2: 0, x: 0, y: 0 }; sel = { r: p.r, c: p.c, r2: p.r2, c2: p.c2 }; edges = null; resize(); view.scrollLeft = p.x; view.scrollTop = p.y; tabs(); show(); }
function tabs() { const t = $('tabs'); t.replaceChildren(...book.sheets.map((s) => { const b = document.createElement('button'); b.textContent = s.name; b.classList.toggle('on', s === sh); b.onclick = () => go(s); b.ondblclick = () => Office.post({ ask: 'rename', text: s.name }); return b; }), (() => { const b = document.createElement('button'); b.textContent = '+'; b.title = 'Neues Blatt'; b.onclick = () => act('addSheet'); return b; })(), document.createElement('span')); }
$('tabs').addEventListener('mousedown', (e) => e.preventDefault()); $('line').addEventListener('mousedown', (e) => { if (e.target !== fx) e.preventDefault(); });

Object.assign(Office, {
  async load(b64, name = '') {
    const b = Office.fromBase64(b64), r = /\.(csv|tsv|txt)$/i.test(name) ? Xlsx.readCsv(b) : await Xlsx.read(b); book = r.book; sh = book.sheets[0]; csv = r.sep || null; undo.length = redo.length = 0; picked = null; sel = { r: 0, c: 0, r2: 0, c2: 0 }; hide(); edges = null; resize(); view.scrollTop = view.scrollLeft = 0; tabs(); show(); Office.saved(); return { lost: r.lost, own: r.own };
  },
  async save(name = '', draft = false) { if (!draft && editing && !commit()) throw new Error('Eine Formel ist noch unvollständig.'); return Office.toBase64(/\.(csv|tsv)$/i.test(name) ? Xlsx.writeCsv(book, sh, csv || (/tsv$/i.test(name) ? '\t' : ';')) : await Xlsx.write(book)); },
  /// Was eine CSV-Datei nicht aufnehmen kann
  csvLoses: () => [...(book.sheets.length > 1 ? ['weitere Blätter'] : []), ...(book.sheets.some((s) => [...s.cells.values()].some((x) => x.f !== undefined)) ? ['Formeln'] : []), ...(sh.merges.length || [...sh.cells.values()].some((x) => x.s && (x.s.b || x.s.i || x.s.u || x.s.color || x.s.fill || x.s.bl || x.s.br || x.s.bt || x.s.bm)) ? ['Farben und Formate'] : []), ...(sh.charts?.length ? ['Diagramme'] : [])],
  chartTitle(s) { const i = (sh.charts || []).indexOf(picked); if (i < 0) return; rebuild(() => { sh.charts[i].title = s.trim(); }); picked = sh.charts[i]; paint(); },
  find(q) {
    last = q; const s = q.toLowerCase(); if (!s) return; const n = [...sh.cells.keys()].sort((a, b) => a - b), here = Calc.key(sel.r, sel.c), hit = (k) => { const r = Math.floor(k / COLS), c = k % COLS, x = sh.cells.get(k); return shown(x, r, c)[1].toLowerCase().includes(s) || Calc.editText(x).toLowerCase().includes(s); };
    const k = n.find((k) => k > here && hit(k)) ?? n.find((k) => k <= here && hit(k)); if (k === undefined) Office.say(`„${q}“ kommt nicht vor.`); else select(Math.floor(k / COLS), k % COLS);
  },
  rename(n) { n = n.trim().replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31); if (!n || n === sh.name) return; if (book.sheet(n) && book.sheet(n) !== sh) { Office.say('So heißt schon ein Blatt.'); return; } const old = sh.name; rebuild(() => { for (const s of book.sheets) for (const [k, x] of s.cells) if (x.f !== undefined && x.f.toLowerCase().includes(old.toLowerCase())) { try { const t = Calc.tokens(x.f, Calc.EN); let hit = false; for (const y of t) if (y.t === 'ref' && y.sheet !== undefined && y.sheet.toLowerCase() === old.toLowerCase()) { y.sheet = n; hit = true; } if (hit) s.cells.set(k, { ...(x.s ? { s: x.s } : {}), f: Calc.render(t, Calc.EN) }); } catch (_) {} } for (const s of book.sheets) Charts.remap(s, (f) => { try { const t = Calc.tokens(f, Calc.EN); for (const y of t) if (y.t === 'ref' && y.sheet !== undefined && y.sheet.toLowerCase() === old.toLowerCase()) y.sheet = n; return Calc.render(t, Calc.EN); } catch (_) { return f; } }); sh.name = n; }); tabs(); },
  removeSheet() { if (book.sheets.length < 2) { Office.say('Ein Blatt muss bleiben.'); return; } const i = book.sheets.indexOf(sh); rebuild(() => { book.sheets.splice(i, 1); }); go(book.sheets[Math.max(0, i - 1)]); },
  /// Fuellt die Tabelle fuer den Druck, der Bildschirm zeigt nur eine Zeichenflaeche
  print() {
    const rows = Math.min(sh.rows, 5000), out = document.createElement('tbody'); $('print').replaceChildren(out);
    for (let r = 0; r < rows; r++) { const tr = out.insertRow(); for (let c = 0; c < Math.min(sh.width, 60); c++) { const m = mergeAt(r, c); if (m && (m[0] !== r || m[1] !== c)) continue; const td = tr.insertCell(), x = sh.get(r, c); if (m) { td.rowSpan = m[2] - r + 1; td.colSpan = m[3] - c + 1; } if (!x) { if (!r) td.style.minWidth = width(c) * 0.8 + 'px'; continue; } const [v, t] = shown(x, r, c), s = x.s || {}; td.textContent = t; Object.assign(td.style, { textAlign: s.align || (typeof v === 'number' ? 'right' : ''), fontWeight: s.b ? 700 : '', fontStyle: s.i ? 'italic' : '', textDecoration: s.u ? 'underline' : '', color: s.color || '', background: s.fill || '', whiteSpace: s.wrap ? 'pre-wrap' : 'nowrap' }); if (!r) td.style.minWidth = width(c) * 0.8 + 'px'; for (const [k, n] of [['bl', 'borderLeft'], ['br', 'borderRight'], ['bt', 'borderTop'], ['bm', 'borderBottom']]) if (s[k]) td.style[n] = `${s[k]}px solid #000`; } }
    const light = { cell: '#ffffff', line: '#bbbbbb', text: '#000000', dim: '#555555', grid: '#dddddd' }; $('figures').replaceChildren(...(sh.charts || []).map((f) => { const c = document.createElement('canvas'), k = c.getContext('2d'), i = new Image(); c.width = f.w * 2; c.height = f.h * 2; k.scale(2, 2); Charts.draw(k, f, Charts.data(book, sh, f), 0, 0, f.w, f.h, light); i.src = c.toDataURL(); i.style.width = f.w + 'px'; return i; }));
    let w = 0; for (let c = 0; c < Math.min(sh.width, 60); c++) w += width(c); return { cut: sh.rows > rows, wide: w > 760 };
  },
  act, focus: () => ed.focus({ preventScroll: true }),
  peek: (a) => { const p = Calc.parseCell(a), x = sh.get(p.r, p.c); return x ? shown(x, p.r, p.c)[1] : ''; },
});
tabs(); resize(); show(); ed.focus({ preventScroll: true });
