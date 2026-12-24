// VibeDesk, Apache-2.0. Excel-Dateien (.xlsx) und CSV lesen und schreiben.
'use strict';
const Xlsx = (() => {
  const { kids, kid, attr, esc } = Office, BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'dd.mm.yyyy', 15: 'd. mmm yy', 16: 'd. mmm', 17: 'mmm yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'hh:mm', 21: 'hh:mm:ss', 22: 'dd.mm.yyyy hh:mm', 37: '#,##0;-#,##0', 38: '#,##0;-#,##0', 39: '#,##0.00;-#,##0.00', 40: '#,##0.00;-#,##0.00', 44: '#,##0.00 "€"', 45: 'mm:ss', 49: '@' };
  const THEME = ['#ffffff', '#000000', '#eeece1', '#1f497d', '#4f81bd', '#c0504d', '#9bbb59', '#8064a2', '#4bacc6', '#f79646'];
  const PXW = 7; // Breite einer Ziffer in der Standardschrift

  async function read(bytes) {
    const z = Office.unzip(bytes), main = [...(await Office.relations(z, '')).values()].find((r) => r.type === 'officeDocument'), part = main ? main.to : 'xl/workbook.xml', wb = await z.xml(part);
    if (!wb || !kid(wb.documentElement, 'sheets')) throw new Error('In der Datei steckt keine Excel-Tabelle.');
    const rel = await Office.relations(z, part), lost = new Set(), of = async (t) => { const r = [...rel.values()].find((x) => x.type === t); return r ? z.xml(r.to) : null; };
    if (z.names.some((n) => /vbaProject/.test(n))) lost.add('Makros'); 
    if (z.names.some((n) => /pivotTable/.test(n))) lost.add('Pivot-Tabellen'); if (z.names.some((n) => /comments/.test(n))) lost.add('Kommentare'); if (z.names.some((n) => /tables\//.test(n))) lost.add('Tabellenvorlagen');
    if (kids(kid(wb.documentElement, 'definedNames')).length) lost.add('Namen und Druckbereiche');
    const sst = await of('sharedStrings'), plain = (e) => { let s = ''; for (const c of e.children) if (c.localName === 't') s += c.textContent; else if (c.localName === 'r') s += plain(c); return s; };
    const strings = sst ? kids(sst.documentElement, 'si').map(plain) : [], sx = await of('styles'), theme = await of('theme');
    const palette = theme ? (() => { const s = theme.getElementsByTagNameNS('*', 'clrScheme')[0], p = s ? Array.from(s.children, (c) => '#' + (attr(c.firstElementChild, 'lastClr') || attr(c.firstElementChild, 'val') || '000000')) : THEME; [p[0], p[1], p[2], p[3]] = [p[1], p[0], p[3], p[2]]; return p; })() : THEME;
    const color = (e) => {
      if (!e) return undefined; const rgb = attr(e, 'rgb'), t = attr(e, 'theme'); let c = rgb && /^[0-9a-f]{8}$/i.test(rgb) ? '#' + rgb.slice(2) : t !== null ? palette[+t] : undefined;
      const tint = +(attr(e, 'tint') || 0); if (!c || !tint) return c && c.toLowerCase();
      return '#' + [1, 3, 5].map((i) => { const x = parseInt(c.slice(i, i + 2), 16); return Math.round(tint < 0 ? x * (1 + tint) : x + (255 - x) * tint).toString(16).padStart(2, '0'); }).join('');
    };
    const root = sx && sx.documentElement, codes = new Map(kids(kid(root, 'numFmts'), 'numFmt').map((e) => [attr(e, 'numFmtId'), attr(e, 'formatCode')]));
    const fonts = kids(kid(root, 'fonts'), 'font').map((f) => { const on = (n) => { const e = kid(f, n); return !!e && !['0', 'false', 'none'].includes(attr(e, 'val')); }, c = color(kid(f, 'color')); return { b: on('b') || undefined, i: on('i') || undefined, u: on('u') || undefined, color: c && c !== '#000000' ? c : undefined }; });
    const fills = kids(kid(root, 'fills'), 'fill').map((f) => { const p = kid(f, 'patternFill'); return p && attr(p, 'patternType') === 'solid' ? color(kid(p, 'fgColor')) : undefined; });
    const borders = kids(kid(root, 'borders'), 'border').map((b) => {
      const r = {}; for (const [k, ...names] of [['l', 'left', 'start'], ['r', 'right', 'end'], ['t', 'top'], ['m', 'bottom']]) { const e = names.map((n) => kid(b, n)).find(Boolean), st = e && attr(e, 'style'); if (st && st !== 'none') { r['b' + k] = /medium|thick|double/i.test(st) ? 2 : 1; if (/dash|dot|double/i.test(st) || !['#000000', undefined].includes(color(kid(e, 'color')))) lost.add('Farbe und Art der Rahmenlinien'); } }
      const x = kid(b, 'diagonal'); if (x && attr(x, 'style')) lost.add('Diagonale Linien'); return r;
    });
    const clean = (o) => { const r = {}; for (const k in o) if (o[k] !== undefined) r[k] = o[k]; return Object.keys(r).length ? r : undefined; };
    const styles = kids(kid(root, 'cellXfs'), 'xf').map((x) => { const id = attr(x, 'numFmtId') || '0', al = kid(x, 'alignment'), h = attr(al, 'horizontal'); return clean({ ...fonts[+attr(x, 'fontId') || 0], ...borders[+attr(x, 'borderId') || 0], fill: fills[+attr(x, 'fillId') || 0], fmt: codes.get(id) || BUILTIN[id], align: ['left', 'center', 'right'].includes(h) ? h : undefined, wrap: attr(al, 'wrapText') === '1' || undefined }); });
    const book = new Calc.Book(); book.sheets = [];
    const offset = attr(kid(wb.documentElement, 'workbookPr'), 'date1904') === '1' ? 1462 : 0;
    for (const s of kids(kid(wb.documentElement, 'sheets'), 'sheet')) {
      const r = rel.get(Array.from(s.attributes).find((a) => a.localName === 'id' && a.prefix)?.value); if (!r || r.type !== 'worksheet') { lost.add('Diagrammblätter'); continue; }
      const x = await z.xml(r.to), sh = new Calc.Sheet(attr(s, 'name')), e = x.documentElement, shared = new Map();
      if (['hidden', 'veryHidden'].includes(attr(s, 'state'))) lost.add('Ausgeblendete Blätter');
      if (kid(e, 'conditionalFormatting')) lost.add('Bedingte Formatierung'); if (kid(e, 'dataValidations')) lost.add('Auswahllisten in Zellen'); if (kid(e, 'autoFilter')) lost.add('Filter');
      for (const c of kids(kid(e, 'cols'), 'col')) { const w = Math.round(+attr(c, 'width') * PXW + 5); for (let i = +attr(c, 'min') - 1; i < Math.min(+attr(c, 'max'), +attr(c, 'min') + 200); i++) if (attr(c, 'customWidth') === '1') sh.cols.set(i, attr(c, 'hidden') === '1' ? 8 : Math.max(8, Math.min(900, w))); }
      for (const m of kids(kid(e, 'mergeCells'), 'mergeCell')) { const [a, b] = attr(m, 'ref').split(':').map(Calc.parseCell); if (a && b) sh.merges.push([a.r, a.c, b.r, b.c]); }
      if (kid(kid(e, 'sheetViews', 'sheetView'), 'pane')) { const p = kid(e, 'sheetViews', 'sheetView', 'pane'); if (/^frozen/.test(attr(p, 'state') || '')) { sh.freeze = [Math.min(50, +attr(p, 'ySplit') || 0), Math.min(20, +attr(p, 'xSplit') || 0)]; } }
      let row = -1;
      for (const rw of kids(kid(e, 'sheetData'), 'row')) {
        row = attr(rw, 'r') ? +attr(rw, 'r') - 1 : row + 1; let col = -1;
        for (const c of rw.children) {
          if (c.localName !== 'c') continue;
          const p = attr(c, 'r') ? Calc.parseCell(attr(c, 'r')) : null; col = p ? p.c : col + 1; if (col >= Calc.COLS || row >= Calc.ROWS) continue;
          const t = attr(c, 't') || 'n', ve = kid(c, 'v'), raw = ve ? ve.textContent : null, fe = kid(c, 'f'), st = styles[+attr(c, 's') || 0], cell = {}; let v;
          if (t === 'inlineStr') v = plain(kid(c, 'is')); else if (raw === null) v = undefined; else if (t === 's') v = strings[+raw]; else if (t === 'str') v = raw; else if (t === 'b') v = raw === '1'; else if (t === 'e') v = Calc.E[raw] || Calc.E['#VALUE!']; else if (t === 'd') v = Calc.input(raw.slice(0, 10)).v; else { v = +raw; if (offset && st && st.fmt && Calc.isDate(st.fmt)) v += offset; }
          if (st) cell.s = st;
          if (fe) {
            let f = fe.textContent; const si = attr(fe, 'si'), kind = attr(fe, 't');
            if (kind === 'shared') { if (f) shared.set(si, [f, row, col]); else if (shared.has(si)) { const [g, r0, c0] = shared.get(si); f = Calc.shifted(g, row - r0, col - c0); } }
            if (kind === 'array' && (attr(fe, 'ref') || '').includes(':')) lost.add('Matrixformeln');
            if (f && kind !== 'dataTable') { cell.f = f; if (v !== undefined) cell.cache = v; } else if (v !== undefined) cell.v = v;
          } else if (v !== undefined) cell.v = v;
          if (cell.s || cell.f !== undefined || cell.v !== undefined) sh.put(row, col, cell);
        }
      }
      book.sheets.push(sh); const dr = kid(e, 'drawing'), to = dr && (await Office.relations(z, r.to)).get(attr(dr, 'id')); if (to) await Charts.read(z, to.to, sh, lost);
    }
    if (!book.sheets.length) throw new Error('Die Datei enthält kein Tabellenblatt.');
    return { book, lost: [...lost], own: await Office.isOwn(z) };
  }

  async function write(book) {
    const fonts = ['<font><sz val="11"/><name val="Arial"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], codes = [], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'], known = new Map();
    const index = (list, x) => { const i = list.indexOf(x); return i >= 0 ? i : list.push(x) - 1; }, argb = (c) => 'FF' + c.slice(1).toUpperCase();
    const style = (s) => {
      if (!s) return 0; const k = JSON.stringify(s); if (known.has(k)) return known.get(k);
      const font = index(fonts, `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.u ? '<u/>' : ''}<sz val="11"/>${s.color ? `<color rgb="${argb(s.color)}"/>` : ''}<name val="Arial"/></font>`);
      const fill = s.fill ? index(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fill)}"/></patternFill></fill>`) : 0, fmt = s.fmt ? s.fmt === '@' ? 49 : 164 + index(codes, s.fmt) : 0;
      const side = (n, v) => v ? `<${n} style="${v > 1 ? 'medium' : 'thin'}"><color auto="1"/></${n}>` : `<${n}/>`, border = index(borders, `<border>${side('left', s.bl)}${side('right', s.br)}${side('top', s.bt)}${side('bottom', s.bm)}<diagonal/></border>`);
      const id = xfs.push(`<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" applyBorder="1" applyNumberFormat="1" applyFont="1" applyFill="1"${s.align || s.wrap ? ` applyAlignment="1"><alignment${s.align ? ` horizontal="${s.align}"` : ''}${s.wrap ? ' wrapText="1"' : ''}/></xf>` : '/>'}`) - 1;
      known.set(k, id); return id;
    };
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', strings = new Map(), parts = [], more = [], value = (v) => typeof v === 'number' ? ['', v] : typeof v === 'boolean' ? [' t="b"', +v] : v instanceof Calc.Err ? [' t="e"', v.k === '#CYCLE!' ? '#REF!' : v.k] : null;
    book.sheets.forEach((s, n) => {
      const rows = new Map(); for (const [k, x] of s.cells) { const r = Math.floor(k / Calc.COLS); if (!rows.has(r)) rows.set(r, []); rows.get(r).push([k % Calc.COLS, x]); }
      const out = [];
      for (const r of [...rows.keys()].sort((a, b) => a - b)) {
        out.push(`<row r="${r + 1}">`);
        for (const [c, x] of rows.get(r).sort((a, b) => a[0] - b[0])) {
          const at = `<c r="${Calc.cellName(r, c)}"${x.s ? ` s="${style(x.s)}"` : ''}`, v = x.f !== undefined ? book.value(s, r, c) : x.v;
          if (x.f !== undefined) { const y = value(v); out.push(`${at}${y ? y[0] : ' t="str"'}><f>${esc(x.f)}</f><v>${y ? y[1] : esc(v ?? '')}</v></c>`); }
          else if (v === undefined || v === null) out.push(at + '/>');
          else if (typeof v === 'string') { if (!strings.has(v)) strings.set(v, strings.size); out.push(`${at} t="s"><v>${strings.get(v)}</v></c>`); }
          else { const y = value(v); out.push(`${at}${y[0]}><v>${y[1]}</v></c>`); }
        }
        out.push('</row>');
      }
      const cols = [...s.cols].sort((a, b) => a[0] - b[0]).map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${((w - 5) / PXW).toFixed(2)}" customWidth="1"/>`).join(''), [fr, fc] = s.freeze || [0, 0];
      const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${Calc.cellName(fr, fc)}" activePane="${fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
      parts.push([`xl/worksheets/sheet${n + 1}.xml`, `${Office.HEAD}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${n ? '' : ' tabSelected="1"'}>${pane}</sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${out.join('')}</sheetData>${s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map(([a, b, c, d]) => `<mergeCell ref="${Calc.cellName(a, b)}:${Calc.cellName(c, d)}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${s.charts?.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`]);
      if (s.charts?.length) {
        const first = more.filter(([, t]) => t === 'drawingml.chart').length + 1; parts.push([`xl/worksheets/_rels/sheet${n + 1}.xml.rels`, Office.rels([['rId1', 'drawing', `../drawings/drawing${n + 1}.xml`]])], [`xl/drawings/drawing${n + 1}.xml`, Charts.anchors(s)], [`xl/drawings/_rels/drawing${n + 1}.xml.rels`, Office.rels(s.charts.map((_, i) => [`rId${i + 1}`, 'chart', `../charts/chart${first + i}.xml`]))]);
        more.push([`xl/drawings/drawing${n + 1}.xml`, 'drawing']); s.charts.forEach((ch, i) => { const p = `xl/charts/chart${first + i}.xml`; parts.push([p, Charts.xml(book, s, ch)]); more.push([p, 'drawingml.chart']); });
      }
    });
    const styles = `${Office.HEAD}<styleSheet ${NS}>${codes.length ? `<numFmts count="${codes.length}">${codes.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(c)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const wb = `${Office.HEAD}<workbook ${NS}><sheets>${book.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`, k = book.sheets.length;
    return Office.zip([['[Content_Types].xml', Office.types(['xl/workbook.xml', 'spreadsheetml.sheet.main'], [...book.sheets.map((_, i) => [`xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet']), ['xl/styles.xml', 'spreadsheetml.styles'], ['xl/sharedStrings.xml', 'spreadsheetml.sharedStrings'], ...more])],
      ['_rels/.rels', Office.rels([['rId1', 'officeDocument', 'xl/workbook.xml'], ['rId2', 'extended-properties', 'docProps/app.xml']])], Office.APP, ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', Office.rels([...book.sheets.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), [`rId${k + 1}`, 'styles', 'styles.xml'], [`rId${k + 2}`, 'sharedStrings', 'sharedStrings.xml']])],
      ['xl/styles.xml', styles], ['xl/sharedStrings.xml', `${Office.HEAD}<sst ${NS} uniqueCount="${strings.size}">${[...strings.keys()].map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`], ...parts]);
  }

  function split(s, sep) {
    const rows = [[]]; let i = 0, f = '', open = false;
    for (; i < s.length; i++) {
      const c = s[i];
      if (open) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else open = false; } else f += c; }
      else if (c === '"' && f === '') open = true; else if (c === sep) { rows.at(-1).push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; rows.at(-1).push(f); f = ''; rows.push([]); } else f += c;
    }
    rows.at(-1).push(f); if (rows.at(-1).length === 1 && rows.at(-1)[0] === '') rows.pop();
    return rows;
  }
  function readCsv(bytes) {
    let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) { s = new TextDecoder('windows-1252').decode(bytes); }
    if (bytes[0] === 0xff && bytes[1] === 0xfe) s = new TextDecoder('utf-16le').decode(bytes);
    const line = s.slice(0, 5000).split(/\r?\n/)[0].replace(/"[^"]*"/g, ''), sep = [';', '\t', ','].map((c) => [line.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
    const book = new Calc.Book(), sh = book.sheets[0], rows = split(s, sep);
    // Punkt als Dezimalzeichen gilt nur bei Dateien mit Komma als Trenner. Fuehrende Nullen (Postleitzahlen) bleiben Text.
    const conv = (x) => { if (sep === ',' && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(x)) return { v: +x }; if (/^[-+]?0\d/.test(x)) return { v: x }; const e = Calc.input(x); return x.startsWith('=') ? { v: x } : e; };
    rows.forEach((r, i) => r.forEach((x, j) => { if (x === '' || j >= Calc.COLS) return; const e = conv(x); if (e.v !== null) sh.put(i, j, { v: e.v, ...(e.fmt ? { s: { fmt: e.fmt } } : {}) }); }));
    return { book, lost: [], sep };
  }
  function writeCsv(book, sheet, sep = ';') {
    const out = [];
    for (let r = 0; r < sheet.rows; r++) { const row = []; for (let c = 0; c < sheet.width; c++) { const x = sheet.get(r, c), v = x ? book.value(sheet, r, c) : null; let s = v === null || v === undefined ? '' : typeof v === 'number' ? (x.s && x.s.fmt ? Calc.text(v, x.s.fmt) : sep === ',' ? String(v) : String(v).replace('.', ',')) : Calc.text(v); if (new RegExp(`["\\n\\r${sep}]`).test(s)) s = `"${s.replace(/"/g, '""')}"`; row.push(s); } out.push(row.join(sep)); }
    return new TextEncoder().encode('\ufeff' + out.join('\r\n') + '\r\n');
  }
  return { read, write, readCsv, writeCsv, split };
})();
