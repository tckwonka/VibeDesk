// VibeDesk, Apache-2.0. Diagramme der Tabelle: Daten sammeln, zeichnen, in Excel-Dateien lesen und schreiben.
// Ein Diagramm ist { type: 'bar'|'hbar'|'line'|'pie', title, series: [{ name, cat, val }], x, y, w, h }.
// name, cat und val sind Bezuege wie $B$2:$B$9, ohne Blattname auf das eigene Blatt. Lage und Groesse in Punkten ab Zelle A1.
'use strict';
const Charts = (() => {
  const { esc, kid, kids, attr } = Office, PALETTE = ['#2a7f9e', '#e08a2e', '#5a9e4b', '#c0504d', '#7d64a8', '#c9a227', '#4b6cb7', '#8c6d5a'], EMU = 9525, FONT = 'Arial, sans-serif';
  const CW = 92, RH = 22; // wie in sheet.js
  const area = (r1, c1, r2, c2) => { const p = (r, c) => `$${Calc.colName(c)}$${r + 1}`; return p(r1, c1) + (r1 === r2 && c1 === c2 ? '' : ':' + p(r2, c2)); };
  const parse = (f) => { try { const t = Calc.tokens(f, Calc.EN).filter((x) => x.t !== 'ws'); return t.length === 1 && t[0].t === 'ref' && t[0].a.r !== null && t[0].a.c !== null ? t[0] : null; } catch (_) { return null; } };
  /// Zellen eines Bezugs in Leserichtung
  function cells(book, sheet, f) {
    const t = f && parse(f), s = t && (t.sheet === undefined ? sheet : book.sheet(t.sheet)); if (!s) return [];
    const b = t.b || t.a, out = []; for (let r = Math.min(t.a.r, b.r); r <= Math.max(t.a.r, b.r); r++) for (let c = Math.min(t.a.c, b.c); c <= Math.max(t.a.c, b.c); c++) { if (out.length >= 5000) return out; const x = s.get(r, c), v = x ? book.value(s, r, c) : null; out.push({ v, fmt: x && x.s && x.s.fmt, t: x ? Calc.text(v, x.s && x.s.fmt) : '' }); }
    return out;
  }
  function data(book, sheet, ch) {
    const series = ch.series.map((s, i) => { const v = cells(book, sheet, s.val); return { name: cells(book, sheet, s.name).map((x) => x.t).join(' ') || `Reihe ${i + 1}`, vals: v.map((x) => typeof x.v === 'number' ? x.v : null), fmt: v.find((x) => x.fmt)?.fmt }; });
    const n = Math.max(0, ...series.map((s) => s.vals.length)), c = cells(book, sheet, ch.series.find((s) => s.cat)?.cat);
    return { series, cats: Array.from({ length: n }, (_, i) => c[i] ? c[i].t : String(i + 1)), fmt: series.find((s) => s.fmt)?.fmt };
  }
  /// Aus einem markierten Block: Ueberschriften und Beschriftungen erkennen. null, wenn keine Zahlen darin stehen.
  function from(book, sheet, b, type) {
    const v = (r, c) => { const x = sheet.get(r, c); return x ? book.value(sheet, r, c) : null; }, isText = (r, c) => { const x = v(r, c); return typeof x === 'string' && x !== ''; }, isDay = (r, c) => { const x = sheet.get(r, c); return !!(x && x.s && x.s.fmt && Calc.isDate(x.s.fmt)); };
    let head = false, side = false; for (let c = b.c1 + (b.c2 > b.c1 ? 1 : 0); c <= b.c2; c++) if (isText(b.r1, c)) head = true;
    if (b.r1 === b.r2) head = false;
    if (b.c2 > b.c1) for (let r = b.r1 + (head ? 1 : 0); r <= b.r2; r++) if (isText(r, b.c1) || isDay(r, b.c1)) side = true;
    const r1 = b.r1 + (head ? 1 : 0), c1 = b.c1 + (side ? 1 : 0), series = [], add = (s, a) => { if (cells(book, sheet, s.val).some((x) => typeof x.v === 'number')) series.push(s); };
    if (b.c2 - c1 > b.r2 - r1) { for (let r = r1; r <= b.r2; r++) add({ name: side ? area(r, b.c1, r, b.c1) : '', cat: head ? area(b.r1, c1, b.r1, b.c2) : '', val: area(r, c1, r, b.c2) }); }
    else for (let c = c1; c <= b.c2; c++) add({ name: head ? area(b.r1, c, b.r1, c) : '', cat: side ? area(r1, b.c1, b.r2, b.c1) : '', val: area(r1, c, b.r2, c) });
    if (!series.length) return null; const names = cells(book, sheet, series[0].name);
    return { type, title: series.length === 1 && names.length ? names[0].t : '', series: series.slice(0, 40) };
  }
  /// Zeilen, Spalten oder Blattnamen haben sich geaendert. Reihen ohne Daten fallen weg.
  function remap(sheet, f) {
    if (!sheet.charts) return;
    sheet.charts = sheet.charts.map((ch) => ({ ...ch, series: ch.series.map((s) => ({ name: s.name && f(s.name), cat: s.cat && f(s.cat), val: f(s.val) })).filter((s) => parse(s.val)).map((s) => ({ name: parse(s.name) ? s.name : '', cat: parse(s.cat) ? s.cat : '', val: s.val })) })).filter((ch) => ch.series.length);
  }

  // MARK: Zeichnen
  function scale(lo, hi, steps) {
    if (lo > 0) lo = 0; if (hi < 0) hi = 0; if (lo === hi) hi = lo + 1;
    const raw = (hi - lo) / Math.max(1, steps), p = 10 ** Math.floor(Math.log10(raw)), d = [1, 2, 2.5, 5, 10].find((x) => x * p >= raw * 0.999) * p;
    const a = Math.floor(lo / d + 1e-9) * d, b = Math.ceil(hi / d - 1e-9) * d, t = []; for (let i = 0; a + i * d <= b + d / 2; i++) t.push(+(a + i * d).toPrecision(12)); return t;
  }
  function draw(g, ch, d, X, Y, W, H, C) {
    g.save(); g.beginPath(); g.rect(X, Y, W, H); g.clip(); g.fillStyle = C.cell; g.fillRect(X, Y, W, H); g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(X + 0.5, Y + 0.5, W - 1, H - 1); g.textBaseline = 'middle';
    const cut = (s, w) => { if (g.measureText(s).width <= w) return s; while (s && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }; let top = Y + 10, bottom = Y + H - 10;
    if (ch.title) { g.font = `700 14px ${FONT}`; g.textAlign = 'center'; g.fillStyle = C.text; g.fillText(cut(ch.title, W - 20), X + W / 2, top + 8); top += 26; }
    g.font = `11px ${FONT}`; const pie = ch.type === 'pie', legend = pie ? d.cats.map((c, i) => [c, i]).filter(([, i]) => (d.series[0]?.vals[i] || 0) > 0) : d.series.length > 1 ? d.series.map((s, i) => [s.name, i]) : [];
    if (legend.length) { // unten, in so vielen Zeilen wie noetig, hoechstens einem Drittel der Hoehe
      const rows = [[]]; let x = 0; for (const [s, i] of legend) { const t = cut(s, 130), w = g.measureText(t).width + 26; if (x + w > W - 20 && rows.at(-1).length) { rows.push([]); x = 0; } rows.at(-1).push([t, i, w]); x += w; }
      const n = Math.min(rows.length, Math.max(1, Math.floor(H / 3 / 16))); bottom -= n * 16;
      rows.slice(0, n).forEach((r, k) => { let x = X + (W - r.reduce((a, b) => a + b[2], 0)) / 2 + 6; const y = bottom + 8 + k * 16; for (const [t, i, w] of r) { g.fillStyle = PALETTE[i % PALETTE.length]; g.fillRect(x, y - 5, 10, 10); g.fillStyle = C.text; g.textAlign = 'left'; g.fillText(t, x + 14, y); x += w; } }); bottom -= 6;
    }
    if (pie) {
      const v = (d.series[0]?.vals || []).map((x) => Math.max(0, x || 0)), sum = v.reduce((a, b) => a + b, 0), R = Math.max(4, Math.min(W - 30, bottom - top) / 2 - 2), cx = X + W / 2, cy = (top + bottom) / 2; let a = -Math.PI / 2;
      if (sum) v.forEach((x, i) => { if (!x) return; const e = a + x / sum * 2 * Math.PI; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a, e); g.closePath(); g.fillStyle = PALETTE[i % PALETTE.length]; g.fill(); g.strokeStyle = C.cell; g.lineWidth = 1.5; g.stroke(); if (x / sum > 0.05 && R > 34) { g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `700 11px ${FONT}`; g.fillText(Math.round(x / sum * 100) + ' %', cx + Math.cos((a + e) / 2) * R * 0.68, cy + Math.sin((a + e) / 2) * R * 0.68); } a = e; });
      g.restore(); return;
    }
    let lo = Infinity, hi = -Infinity; for (const s of d.series) for (const v of s.vals) if (v !== null) { if (v < lo) lo = v; if (v > hi) hi = v; } if (lo > hi) { g.restore(); return; }
    const flat = ch.type === 'hbar', n = d.cats.length, ticks = scale(lo, hi, Math.max(2, Math.floor((flat ? W / 90 : (bottom - top) / 34)))), label = (v) => Calc.text(v, d.fmt), min = ticks[0], max = ticks.at(-1), nw = Math.max(...ticks.map((t) => g.measureText(label(t)).width)), cw = Math.max(...d.cats.map((c) => Math.min(110, g.measureText(c).width)));
    const L = X + 12 + (flat ? cw : nw) + 6, R = X + W - (flat ? Math.max(14, nw / 2 + 6) : 14), B = bottom - 18, pos = flat ? (v) => L + (v - min) / (max - min) * (R - L) : (v) => B - (v - min) / (max - min) * (B - top); if (R - L < 20 || B - top < 20) { g.restore(); return; }
    for (const t of ticks) { const p = Math.round(pos(t)) + 0.5; g.strokeStyle = t === 0 ? C.dim : C.grid; g.lineWidth = 1; g.beginPath(); if (flat) { g.moveTo(p, top); g.lineTo(p, B); } else { g.moveTo(L, p); g.lineTo(R, p); } g.stroke(); g.fillStyle = C.dim; g.textAlign = flat ? 'center' : 'right'; g.fillText(label(t), flat ? p : L - 6, flat ? B + 11 : p); }
    const step = (flat ? B - top : R - L) / Math.max(1, n), every = flat ? Math.max(1, Math.ceil(14 / step)) : Math.max(1, Math.ceil((Math.min(cw, 60) + 8) / step));
    g.fillStyle = C.text; g.textAlign = flat ? 'right' : 'center'; d.cats.forEach((c, i) => { if (i % every) return; const p = (flat ? top : L) + step * (i + 0.5); g.fillText(cut(c, flat ? 110 : Math.max(step * every - 6, 10)), flat ? L - 6 : p, flat ? p : B + 11); });
    if (ch.type === 'line') d.series.forEach((s, k) => { g.strokeStyle = g.fillStyle = PALETTE[k % PALETTE.length]; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); let on = false; s.vals.forEach((v, i) => { if (v === null) { on = false; return; } const x = L + step * (i + 0.5), y = pos(v); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; }); g.stroke(); if (n <= 60) s.vals.forEach((v, i) => { if (v !== null) { g.beginPath(); g.arc(L + step * (i + 0.5), pos(v), 3, 0, 7); g.fill(); } }); });
    else { const w = step * 0.72 / d.series.length, zero = pos(0); d.series.forEach((s, k) => { g.fillStyle = PALETTE[k % PALETTE.length]; s.vals.forEach((v, i) => { if (v === null) return; const a = (flat ? top : L) + step * (i + 0.14) + w * k, p = pos(v), size = Math.max(1, w - (w > 6 ? 1 : 0)); if (flat) g.fillRect(Math.min(zero, p), a, Math.abs(p - zero), size); else g.fillRect(a, Math.min(zero, p), size, Math.abs(p - zero)); }); }); }
    g.restore();
  }

  // MARK: Excel
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  function xml(book, sheet, ch) {
    const full = (f) => { const t = parse(f); if (t && t.sheet === undefined) t.sheet = sheet.name; return esc(t ? Calc.render([t], Calc.EN) : f); }, fill = (i) => `<a:solidFill><a:srgbClr val="${PALETTE[i % PALETTE.length].slice(1).toUpperCase()}"/></a:solidFill>`;
    const str = (f) => { const v = cells(book, sheet, f); return `<c:strRef><c:f>${full(f)}</c:f><c:strCache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(x.t)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`; };
    const num = (f) => { const v = cells(book, sheet, f); return `<c:numRef><c:f>${full(f)}</c:f><c:numCache><c:formatCode>${esc(v.find((x) => x.fmt)?.fmt || 'General')}</c:formatCode><c:ptCount val="${v.length}"/>${v.map((x, i) => typeof x.v === 'number' ? `<c:pt idx="${i}"><c:v>${x.v}</c:v></c:pt>` : '').join('')}</c:numCache></c:numRef>`; };
    const line = ch.type === 'line', pie = ch.type === 'pie', look = (i) => pie ? '' : line ? `<c:spPr><a:ln w="28575">${fill(i)}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill(i)}</c:spPr></c:marker>` : `<c:spPr>${fill(i)}</c:spPr><c:invertIfNegative val="0"/>`;
    const points = pie ? cells(book, sheet, ch.series[0].val).map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${fill(i)}</c:spPr></c:dPt>`).join('') : '';
    const ser = ch.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${s.name ? `<c:tx>${str(s.name)}</c:tx>` : ''}${look(i)}${points}${s.cat ? `<c:cat>${str(s.cat)}</c:cat>` : ''}<c:val>${num(s.val)}</c:val>${line ? '<c:smooth val="0"/>' : ''}</c:ser>`).join(''), ids = '<c:axId val="111111111"/><c:axId val="222222222"/>', flat = ch.type === 'hbar';
    const plot = pie ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>` : (line ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ids}</c:lineChart>` : `<c:barChart><c:barDir val="${flat ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="40"/>${ids}</c:barChart>`)
      + `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="${flat ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${flat ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="222222222"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${flat ? 'b' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111111"/><c:crosses val="${flat ? 'max' : 'autoZero'}"/></c:valAx>`;
    return `${Office.HEAD}<c:chartSpace xmlns:c="${C}" ${NS}><c:roundedCorners val="0"/><c:chart>${ch.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="de-DE" sz="1400" b="1"/><a:t>${esc(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : ''}<c:autoTitleDeleted val="${ch.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}</c:plotArea>${pie || ch.series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
  }
  const colX = (sh, c) => { let x = 0; for (let i = 0; i < c; i++) x += sh.cols.get(i) ?? CW; return x; };
  function anchors(sheet) {
    const one = (ch, i) => { let c = 0, x = ch.x; while (c < Calc.COLS - 1 && x >= (sheet.cols.get(c) ?? CW)) x -= sheet.cols.get(c++) ?? CW; const r = Math.floor(ch.y / RH), e = (n) => Math.round(n * EMU);
      return `<xdr:oneCellAnchor><xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${e(x)}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${e(ch.y - r * RH)}</xdr:rowOff></xdr:from><xdr:ext cx="${e(ch.w)}" cy="${e(ch.h)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Diagramm ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${C}"><c:chart xmlns:c="${C}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`; };
    return `${Office.HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ${NS}>${sheet.charts.map(one).join('')}</xdr:wsDr>`;
  }
  const KINDS = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'line', area3DChart: 'line', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'pie' };
  /// Liest alle Diagramme einer Zeichnung. `lost` nimmt auf, was wir nicht darstellen.
  async function read(z, part, sheet, lost) {
    const d = await z.xml(part), rel = await Office.relations(z, part), own = await Office.isOwn(z); if (!d) return;
    for (const a of kids(d.documentElement)) {
      const e = a.getElementsByTagNameNS(C, 'chart')[0], r = e && rel.get(attr(e, 'id')), x = r && await z.xml(r.to); if (!x) { if (/Anchor$/.test(a.localName)) lost.add('Bilder und Formen'); continue; }
      const root = kid(x.documentElement, 'chart'), plots = kids(kid(root, 'plotArea')).filter((p) => /Chart$/.test(p.localName)), p = plots.find((q) => KINDS[q.localName]); if (!p) { lost.add('Einige Diagrammarten'); continue; }
      if (plots.length > 1) lost.add('Gemischte Diagramme'); if (!own) lost.add('Gestaltung der Diagramme');
      const local = (f) => { const t = f && parse(f.trim()); if (!t) return ''; if (t.sheet !== undefined && t.sheet.toLowerCase() === sheet.name.toLowerCase()) t.sheet = undefined; return Calc.render([t], Calc.EN); }, ref = (s, n) => { const q = kid(s, n), f = q && q.getElementsByTagNameNS(C, 'f')[0]; return f ? local(f.textContent) : ''; };
      const series = kids(p, 'ser').map((s) => ({ name: ref(s, 'tx'), cat: ref(s, 'cat'), val: ref(s, 'val') })).filter((s) => s.val); if (!series.length) { lost.add('Einige Diagramme'); continue; }
      const t = kid(root, 'title'), title = t ? Array.from(t.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 't'), (n) => n.textContent).join('') : '', n = (q, k) => +(kid(q, k)?.textContent || 0), spot = (q) => [colX(sheet, n(q, 'col')) + n(q, 'colOff') / EMU, n(q, 'row') * RH + n(q, 'rowOff') / EMU];
      const f = kid(a, 'from'), to = kid(a, 'to'), ext = kid(a, 'ext'), abs = kid(a, 'pos'), [X, Y] = f ? spot(f) : [+(attr(abs, 'x') || 0) / EMU, +(attr(abs, 'y') || 0) / EMU], [w, h] = to ? spot(to).map((v, i) => v - [X, Y][i]) : [+(attr(ext, 'cx') || 0) / EMU, +(attr(ext, 'cy') || 0) / EMU];
      (sheet.charts ||= []).push({ type: KINDS[p.localName] === 'bar' && attr(kid(p, 'barDir'), 'val') === 'bar' ? 'hbar' : KINDS[p.localName], title, series, x: Math.round(X), y: Math.round(Y), w: Math.max(120, Math.round(w) || 480), h: Math.max(90, Math.round(h) || 288) });
    }
  }
  return { from, data, draw, remap, xml, anchors, read };
})();
