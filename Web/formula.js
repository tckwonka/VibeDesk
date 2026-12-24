// VibeDesk, Apache-2.0. Rechenkern der Tabelle: Formeln, Zahlenformate, Eingaben. Ohne Oberflaeche, laeuft auch in Node.
//
// Formeln liegen intern wie in Excel-Dateien vor (englische Namen, Komma als Trenner). Angezeigt und eingegeben werden sie deutsch.
'use strict';
const Calc = (() => {
  const COLS = 16384, ROWS = 1048576, key = (r, c) => r * COLS + c;
  class Err { constructor(k) { this.k = k; } toString() { return DE_ERR[this.k] || this.k; } }
  const DE_ERR = { '#VALUE!': '#WERT!', '#REF!': '#BEZUG!', '#N/A': '#NV', '#NUM!': '#ZAHL!', '#CYCLE!': '#ZIRKEL!' };
  const E = Object.fromEntries(['#VALUE!', '#REF!', '#N/A', '#NUM!', '#DIV/0!', '#NAME?', '#NULL!', '#CYCLE!'].map((k) => [k, new Err(k)]));
  const EN = { dec: '.', sep: ',' }, DE = { dec: ',', sep: ';', de: true };
  const NAMES = { SUMME: 'SUM', MITTELWERT: 'AVERAGE', ANZAHL: 'COUNT', ANZAHL2: 'COUNTA', ANZAHLLEEREZELLEN: 'COUNTBLANK', WENN: 'IF', WENNFEHLER: 'IFERROR', WENNS: 'IFS', UND: 'AND', ODER: 'OR', NICHT: 'NOT', RUNDEN: 'ROUND', AUFRUNDEN: 'ROUNDUP', ABRUNDEN: 'ROUNDDOWN',
    GANZZAHL: 'INT', REST: 'MOD', WURZEL: 'SQRT', POTENZ: 'POWER', PRODUKT: 'PRODUCT', SUMMEWENN: 'SUMIF', SUMMEWENNS: 'SUMIFS', 'ZÄHLENWENN': 'COUNTIF', 'ZÄHLENWENNS': 'COUNTIFS', MITTELWERTWENN: 'AVERAGEIF', SUMMENPRODUKT: 'SUMPRODUCT', SVERWEIS: 'VLOOKUP', WVERWEIS: 'HLOOKUP', XVERWEIS: 'XLOOKUP', VERGLEICH: 'MATCH',
    VERKETTEN: 'CONCATENATE', TEXTKETTE: 'CONCAT', TEXTVERKETTEN: 'TEXTJOIN', LINKS: 'LEFT', RECHTS: 'RIGHT', TEIL: 'MID', 'LÄNGE': 'LEN', GROSS: 'UPPER', KLEIN: 'LOWER', 'GLÄTTEN': 'TRIM', WECHSELN: 'SUBSTITUTE', FINDEN: 'FIND', SUCHEN: 'SEARCH', WERT: 'VALUE', WIEDERHOLEN: 'REPT', HEUTE: 'TODAY', JETZT: 'NOW', DATUM: 'DATE',
    JAHR: 'YEAR', MONAT: 'MONTH', TAG: 'DAY', WOCHENTAG: 'WEEKDAY', KALENDERWOCHE: 'WEEKNUM', TAGE: 'DAYS', MONATSENDE: 'EOMONTH', EDATUM: 'EDATE', STUNDE: 'HOUR', MINUTE: 'MINUTE', STABW: 'STDEV', VARIANZ: 'VAR', KGRÖSSTE: 'LARGE', KKLEINSTE: 'SMALL', RANG: 'RANK', ISTLEER: 'ISBLANK', ISTZAHL: 'ISNUMBER', ISTTEXT: 'ISTEXT', ISTFEHLER: 'ISERROR',
    ZUFALLSZAHL: 'RAND', ZUFALLSBEREICH: 'RANDBETWEEN', RMZ: 'PMT', ZEILE: 'ROW', SPALTE: 'COLUMN', ZEILEN: 'ROWS', SPALTEN: 'COLUMNS', KÜRZEN: 'TRUNC', VORZEICHEN: 'SIGN', WAHR: 'TRUE', FALSCH: 'FALSE', NV: 'NA', IDENTISCH: 'EXACT', WAHL: 'CHOOSE' };
  const GERMAN = Object.fromEntries(Object.entries(NAMES).map(([d, e]) => [e, d]));

  const colName = (c) => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
  const colIndex = (s) => { let n = 0; for (const x of s.toUpperCase()) n = n * 26 + x.charCodeAt(0) - 64; return n - 1; };
  const cellName = (r, c) => colName(c) + (r + 1);
  const parseCell = (s) => { const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})$/.exec(s); if (!m) return null; const p = { r: +m[4] - 1, c: colIndex(m[2]), ar: !!m[3], ac: !!m[1] }; return p.r >= 0 && p.r < ROWS && p.c < COLS ? p : null; };

  // MARK: Zerlegen
  const SHEET = String.raw`(?:'((?:[^']|'')+)'|([A-Za-zÀ-ž_][\wÀ-ž.]*))!`, A1 = String.raw`\$?[A-Za-z]{1,3}\$?\d{1,7}`;
  const REF = new RegExp(`(?:${SHEET})?(?:(${A1})(?::(${A1}))?|(\\$?[A-Za-z]{1,3}):(\\$?[A-Za-z]{1,3})|(\\$?\\d{1,7}):(\\$?\\d{1,7}))(?![\\wÀ-ž(.!])`, 'y');
  function tokens(s, loc) {
    const out = [], dec = loc.dec === ',' ? ',' : '\\.';
    const NUM = new RegExp(`\\d+(?:${dec}\\d*)?(?:[eE][+-]?\\d+)?|${dec}\\d+`, 'y');
    const at = (re, i) => { re.lastIndex = i; return re.exec(s); };
    for (let i = 0; i < s.length;) {
      let m; const c = s[i];
      if ((m = at(/\s+/y, i))) out.push({ t: 'ws', s: m[0] });
      else if (c === '"') { m = at(/"((?:[^"]|"")*)"/y, i); if (!m) throw E['#NAME?']; out.push({ t: 'str', v: m[1].replace(/""/g, '"') }); }
      else if ((m = at(/#(?:[A-Z]+\/?[A-Z0]*[!?]?)/y, i))) { const k = Object.keys(DE_ERR).find((x) => DE_ERR[x] === m[0]) || m[0]; out.push({ t: 'err', v: E[k] || E['#NAME?'] }); }
      else if ((m = at(REF, i)) && m[0]) {
        const sheet = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]; let a, b = null;
        if (m[3]) { a = parseCell(m[3]); b = m[4] ? parseCell(m[4]) : null; if (!a || (m[4] && !b)) throw E['#REF!']; }
        else if (m[5]) { const p = (x) => ({ r: null, c: colIndex(x.replace('$', '')), ac: x[0] === '$' }); a = p(m[5]); b = p(m[6]); if (a.c >= COLS || b.c >= COLS) throw E['#REF!']; }
        else { const p = (x) => ({ c: null, r: +x.replace('$', '') - 1, ar: x[0] === '$' }); a = p(m[7]); b = p(m[8]); }
        out.push({ t: 'ref', sheet, a, b });
      } else if ((m = at(NUM, i))) out.push({ t: 'num', v: +m[0].replace(',', '.') });
      else if ((m = at(/[A-Za-zÀ-ž_][\wÀ-ž.]*/y, i))) {
        const up = m[0].toUpperCase(), call = /^\s*\(/.test(s.slice(i + m[0].length)), n = (loc.de && NAMES[up]) || up.replace(/^_XLFN\./, '');
        if (!call && (n === 'TRUE' || n === 'FALSE')) out.push({ t: 'bool', v: n === 'TRUE' }); else out.push({ t: call ? 'fn' : 'name', v: call ? n : m[0] });
      } else if ((m = at(/<=|>=|<>|[-+*/^&=<>%(){}:!]/y, i))) out.push({ t: 'op', v: m[0] });
      else if (c === loc.sep) { m = [c]; out.push({ t: 'op', v: ',' }); }
      else throw E['#NAME?'];
      i += m[0].length;
    }
    return out;
  }
  const point = (p) => (p.c === null ? '' : (p.ac ? '$' : '') + colName(p.c)) + (p.r === null ? '' : (p.ar ? '$' : '') + (p.r + 1));
  const sheetPrefix = (n) => n === undefined ? '' : (/^[A-Za-zÀ-ž_][\wÀ-ž.]*$/.test(n) && !parseCell(n) ? n : `'${n.replace(/'/g, "''")}'`) + '!';
  function render(ts, loc) {
    return ts.map((t) => {
      switch (t.t) {
        case 'ws': return t.s;
        case 'str': return `"${t.v.replace(/"/g, '""')}"`;
        case 'num': return String(t.v).replace('.', loc.dec);
        case 'bool': return loc.de ? (t.v ? 'WAHR' : 'FALSCH') : t.v ? 'TRUE' : 'FALSE';
        case 'err': return loc.de ? String(t.v) : t.v.k;
        case 'ref': return t.gone ? (loc.de ? '#BEZUG!' : '#REF!') : sheetPrefix(t.sheet) + point(t.a) + (t.b ? ':' + point(t.b) : '');
        case 'fn': return loc.de ? GERMAN[t.v] || t.v : t.v;
        case 'op': return t.v === ',' ? loc.sep : t.v;
        default: return t.v;
      }
    }).join('');
  }
  const toGerman = (f) => { try { return render(tokens(f, EN), DE); } catch (_) { return f; } };
  /// Beim Kopieren wandern Bezuege ohne $ mit.
  function shifted(f, dr, dc) {
    if (!dr && !dc) return f;
    let ts; try { ts = tokens(f, EN); } catch (_) { return f; }
    for (const t of ts) if (t.t === 'ref') for (const p of [t.a, t.b]) if (p) {
      if (p.r !== null && !p.ar) p.r += dr; if (p.c !== null && !p.ac) p.c += dc;
      if ((p.r !== null && (p.r < 0 || p.r >= ROWS)) || (p.c !== null && (p.c < 0 || p.c >= COLS))) t.gone = true;
    }
    return render(ts, EN);
  }
  /// Zeilen oder Spalten eingefuegt (n > 0) oder geloescht (n < 0). `axis` ist 'r' oder 'c', `here`: Formel ohne Blattname meint dieses Blatt.
  function adjusted(f, axis, at, n, sheet, here) {
    let ts, hit = false; try { ts = tokens(f, EN); } catch (_) { return f; }
    for (const t of ts) {
      if (t.t !== 'ref' || (t.sheet === undefined ? !here : t.sheet.toLowerCase() !== sheet.toLowerCase()) || t.a[axis] === null) continue;
      const a = t.a, b = t.b || t.a, end = at - n; let [x, y] = [a[axis], b[axis]]; if (x > y) [x, y] = [y, x];
      if (n > 0) { if (x >= at) x += n; if (y >= at) y += n; }
      else if (x >= at && y < end) { t.gone = true; hit = true; continue; }
      else { x = x >= end ? x + n : Math.min(x, at); y = y >= end ? y + n : y >= at ? at - 1 : y; }
      if (x !== a[axis] || y !== b[axis]) { a[axis] = x; if (t.b) t.b[axis] = y; hit = true; }
    }
    return hit ? render(ts, EN) : f;
  }

  // MARK: Baum
  function parse(f) {
    const ts = tokens(f, EN).filter((t) => t.t !== 'ws'), refs = []; let i = 0, volatile = false;
    const is = (v) => ts[i] && ts[i].t === 'op' && ts[i].v === v, take = (v) => is(v) && ++i, need = (v) => { if (!take(v)) throw E['#NAME?']; };
    const left = (next, ops) => () => { let a = next(); while (ts[i] && ts[i].t === 'op' && ops.includes(ts[i].v)) { const o = ts[i++].v; a = { o, a, b: next() }; } return a; };
    const prim = () => {
      const t = ts[i++]; if (!t) throw E['#NAME?'];
      if (t.t === 'num' || t.t === 'str' || t.t === 'bool' || t.t === 'err') return { v: t.v };
      if (t.t === 'ref') { refs.push(t); return { ref: t }; }
      if (t.t === 'fn') {
        need('('); const args = [];
        if (!take(')')) { do { args.push(is(',') || is(')') ? { v: null } : expr()); } while (take(',')); need(')'); }
        if (/^(TODAY|NOW|RAND|RANDBETWEEN)$/.test(t.v)) volatile = true;
        return { fn: t.v, args };
      }
      if (t.t === 'op' && t.v === '(') { const e = expr(); need(')'); return e; }
      throw E['#NAME?'];
    };
    const post = () => { let a = prim(); while (take('%')) a = { o: '%', a }; return a; };
    const unary = () => take('-') ? { o: 'neg', a: unary() } : take('+') ? unary() : post();
    const pow = left(unary, ['^']), mul = left(pow, ['*', '/']), add = left(mul, ['+', '-']), cat = left(add, ['&']), expr = left(cat, ['=', '<>', '<', '>', '<=', '>=']);
    const root = expr(); if (i < ts.length) throw E['#NAME?'];
    return { root, refs, volatile };
  }

  // MARK: Werte
  const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
  const serial = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY), dateOf = (n) => new Date(EPOCH + Math.round(n * 86400) * 1000);
  const nowSerial = () => { const d = new Date(); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - EPOCH) / DAY; };
  const general = (n) => { if (!isFinite(n)) return '#ZAHL!'; const a = Math.abs(n); return (a !== 0 && (a >= 1e15 || a < 1e-9) ? n.toExponential(5).replace(/\.?0+e/, 'e').replace('e', 'E') : String(+n.toPrecision(11))).replace('.', ','); };
  const num = (v) => { if (typeof v === 'number') return v; if (v === null || v === undefined) return 0; if (typeof v === 'boolean') return +v; if (v instanceof Err) throw v; const p = input(v); if (typeof p.v === 'number') return p.v; throw E['#VALUE!']; };
  const str = (v) => { if (v instanceof Err) throw v; return v === null || v === undefined ? '' : typeof v === 'number' ? general(v) : typeof v === 'boolean' ? (v ? 'WAHR' : 'FALSCH') : v; };
  const bool = (v) => { if (v instanceof Err) throw v; if (typeof v === 'string') { if (/^(wahr|true)$/i.test(v)) return true; if (/^(falsch|false)$/i.test(v)) return false; throw E['#VALUE!']; } return !!v; };
  const rank = (v) => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
  const collate = new Intl.Collator('de', { sensitivity: 'base' });
  const compare = (a, b) => {
    if (a instanceof Err) throw a; if (b instanceof Err) throw b;
    if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
    const d = rank(a) - rank(b); return d || (typeof a === 'string' ? collate.compare(a, b) : a - b);
  };

  /// Deutet eine Eingabe wie "1.234,5", "12 %", "3,50 €" oder "24.12.2026". Liefert Wert und passendes Format.
  function input(s) {
    const t = String(s).trim();
    if (!t) return { v: null };
    const m = /^([-+]?)(?:€ ?)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d*)?|,\d+)(?:[eE]([-+]?\d{1,3}))?\s*(%|€|EUR)?$/.exec(t);
    if (m) {
      const n = +(m[1] + m[2].replace(/\./g, '').replace(',', '.') + (m[3] ? 'e' + m[3] : '')), euro = /€|EUR/.test(t);
      if (!isFinite(n)) return { v: t };
      return { v: m[4] === '%' ? +(n / 100).toPrecision(15) : n, fmt: m[4] === '%' ? (m[2].includes(',') ? '0.00%' : '0%') : euro ? '#,##0.00 "€"' : m[2].includes('.') ? (m[2].includes(',') ? '#,##0.00' : '#,##0') : undefined };
    }
    const d = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?(?: +(\d{1,2}):(\d{2}))?$/.exec(t) || ((x) => x && [x[0], x[3], x[2], x[1]])(/^(\d{4})-(\d{2})-(\d{2})$/.exec(t));
    if (d) {
      const y = d[3] ? (d[3].length === 2 ? 2000 + +d[3] - (+d[3] > 49 ? 100 : 0) : +d[3]) : new Date().getFullYear(), n = serial(y, +d[2], +d[1]), x = dateOf(n);
      if (x.getUTCDate() === +d[1] && x.getUTCMonth() === d[2] - 1 && y >= 1900) return { v: n + (d[4] ? (+d[4] * 60 + +d[5]) / 1440 : 0), fmt: d[4] ? 'dd.mm.yyyy hh:mm' : 'dd.mm.yyyy' };
    }
    const h = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t); if (h && +h[2] < 60 && +(h[3] || 0) < 60) return { v: (+h[1] * 3600 + +h[2] * 60 + +(h[3] || 0)) / 86400, fmt: h[3] ? 'hh:mm:ss' : 'hh:mm' };
    if (/^(wahr|falsch)$/i.test(t)) return { v: /^w/i.test(t) };
    return { v: String(s) };
  }

  const isDate = (code) => /[ymdhs]/i.test(code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')) && !/general/i.test(code);
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'], DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const formats = new Map();
  /// Zahlenformat nach Excel-Art, die gaengigen Faelle.
  function text(v, code) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'number') return v instanceof Err ? String(v) : typeof v === 'boolean' ? (v ? 'WAHR' : 'FALSCH') : v;
    if (!code || /^general$/i.test(code) || code === '@') return general(v);
    let f = formats.get(code);
    if (!f) {
      const parts = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
      f = parts.map((p) => {
        const plain = p.replace(/\[\$([^\]-]*)[^\]]*\]/g, '"$1"').replace(/\[[^\]]*\]/g, '').replace(/_./g, ' ').replace(/\*./g, '');
        if (isDate(p)) return { date: plain };
        const m = /[#0?][#0?.,]*/.exec(plain.replace(/"[^"]*"/g, (x) => '\u0001'.repeat(x.length)));
        if (!m) return { lit: plain };
        const [w, d = ''] = m[0].split('.'), tidy = (x) => x.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');
        return { pre: tidy(plain.slice(0, m.index)), post: tidy(plain.slice(m.index + m[0].length)), min: (d.match(/0/g) || []).length, max: d.replace(/[^#0?]/g, '').length, group: /,(?=[#0?])/.test(w), int: (w.match(/0/g) || []).length, pct: plain.includes('%'), k: /,+$/.test(w) ? /,+$/.exec(w)[0].length : 0 };
      });
      formats.set(code, f);
    }
    const p = v < 0 && f[1] ? f[1] : v === 0 && f[2] ? f[2] : f[0], n = v < 0 && f[1] ? -v : v;
    if (p.date !== undefined) return dateText(v, p.date);
    if (p.lit !== undefined) return p.lit.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1').replace(/@/g, general(v));
    if (!isFinite(n)) return '#ZAHL!';
    const s = Math.abs(n * (p.pct ? 100 : 1) / 1000 ** p.k);
    let [w, d = ''] = (s < 1e21 ? round(s, p.max).toFixed(p.max) : String(s)).split('.');
    while (d.length > p.min && d.endsWith('0')) d = d.slice(0, -1);
    w = w.padStart(p.int, '0'); if (!p.int && w === '0' && d) w = ''; if (p.group) w = w.replace(/\B(?=(\d{3})+$)/g, '.');
    const zero = !/[1-9]/.test(w + d);
    return (n < 0 && !zero ? '-' : '') + p.pre + w + (d ? ',' + d : '') + p.post;
  }
  function dateText(v, code) {
    if (v < 0) return '########';
    const d = dateOf(v), pm = /am\/pm/i.test(code), z = (n, l) => String(n).padStart(l, '0'), h = d.getUTCHours();
    let minutes = false;
    return code.replace(/"([^"]*)"|\\(.)|am\/pm|y+|m+|d+|h+|s+/gi, (x, q, e, at) => {
      if (q !== undefined) return q; if (e !== undefined) return e;
      const l = x.length, k = x[0].toLowerCase();
      if (k === 'a') return h < 12 ? 'AM' : 'PM';
      if (k === 'y') return l > 2 ? d.getUTCFullYear() : z(d.getUTCFullYear() % 100, 2);
      if (k === 'd') { minutes = false; return l === 1 ? d.getUTCDate() : l === 2 ? z(d.getUTCDate(), 2) : l === 3 ? DAYS[d.getUTCDay()].slice(0, 2) : DAYS[d.getUTCDay()]; }
      if (k === 'h') { minutes = true; return z(pm ? h % 12 || 12 : h, Math.min(l, 2)); }
      if (k === 's') return z(d.getUTCSeconds(), Math.min(l, 2));
      if (minutes || /^[^a-z]*s/i.test(code.slice(at + l))) { minutes = false; return z(d.getUTCMinutes(), Math.min(l, 2)); }
      return l === 1 ? d.getUTCMonth() + 1 : l === 2 ? z(d.getUTCMonth() + 1, 2) : l === 3 ? MONTHS[d.getUTCMonth()].slice(0, 3) : MONTHS[d.getUTCMonth()];
    });
  }
  /// Rundet kaufmaennisch wie Excel, auch bei 1,005.
  function round(n, d) { const k = 10 ** Math.abs(d), up = (x) => Math.sign(x) * Math.round(+Math.abs(x).toPrecision(15)); return d >= 0 ? (Math.abs(n) * k > 1e15 ? n : up(n * k) / k) : up(n / k) * k; }

  // MARK: Mappe
  class Sheet {
    constructor(name) { this.name = name; this.cells = new Map(); this.cols = new Map(); this.merges = []; this.rows = 0; this.width = 0; }
    get(r, c) { return this.cells.get(key(r, c)); }
    put(r, c, cell) {
      if (!cell) { this.cells.delete(key(r, c)); return; }
      this.cells.set(key(r, c), cell); if (r >= this.rows) this.rows = r + 1; if (c >= this.width) this.width = c + 1;
    }
    /// Belegte Zellen eines Bereichs, zeilenweise
    *area(r1, c1, r2, c2) {
      r2 = Math.min(r2, this.rows - 1); c2 = Math.min(c2, this.width - 1); if (r2 < r1 || c2 < c1) return;
      if ((r2 - r1 + 1) * (c2 - c1 + 1) <= this.cells.size * 4) { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) { const x = this.cells.get(key(r, c)); if (x) yield [r, c, x]; } return; }
      const hit = []; for (const [k, x] of this.cells) { const r = Math.floor(k / COLS), c = k % COLS; if (r >= r1 && r <= r2 && c >= c1 && c <= c2) hit.push([r, c, x]); }
      yield* hit.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
  }
  const blank = (x) => x.v === undefined && x.f === undefined;
  class Area {
    constructor(sheet, t) {
      const a = t.a, b = t.b || t.a, lo = (x, y) => Math.min(x, y), hi = (x, y) => Math.max(x, y);
      this.sheet = sheet; this.single = !t.b;
      [this.r1, this.r2] = a.r === null ? [0, ROWS - 1] : [lo(a.r, b.r), hi(a.r, b.r)]; [this.c1, this.c2] = a.c === null ? [0, COLS - 1] : [lo(a.c, b.c), hi(a.c, b.c)];
    }
    get h() { return this.r2 - this.r1 + 1; } get w() { return this.c2 - this.c1 + 1; }
    at(i, j) { if (i < 0 || j < 0 || i >= this.h || j >= this.w) throw E['#REF!']; const x = this.sheet.get(this.r1 + i, this.c1 + j); return x ? valueOf(x) : null; }
    *values() { for (const [, , x] of this.sheet.area(this.r1, this.c1, this.r2, this.c2)) if (!blank(x)) yield valueOf(x); }
    *entries() { for (const [r, c, x] of this.sheet.area(this.r1, this.c1, this.r2, this.c2)) if (!blank(x)) yield [r - this.r1, c - this.c1, valueOf(x)]; }
    /// Letzte belegte Zeile und Spalte, damit A:A nicht eine Million Zeilen durchlaeuft
    get uh() { return Math.max(0, Math.min(this.h, this.sheet.rows - this.r1)); } get uw() { return Math.max(0, Math.min(this.w, this.sheet.width - this.c1)); }
  }
  const valueOf = (x) => x.f === undefined ? (x.v === undefined ? null : x.v) : x.val === undefined ? null : x.val;

  class Book {
    constructor() { this.sheets = [new Sheet('Tabelle1')]; this.gen = 1; }
    sheet(name) { const n = name.toLowerCase(); return this.sheets.find((s) => s.name.toLowerCase() === n); }
    changed() { this.gen++; }
    tree(x) { if (x.src !== x.f) { x.src = x.f; try { x.tree = parse(x.f); } catch (e) { x.tree = { bad: e instanceof Err ? e : E['#NAME?'], refs: [] }; } } return x.tree; }
    areas(x, home) { return this.tree(x).refs.map((t) => { const s = t.sheet === undefined ? home : this.sheet(t.sheet); return s ? new Area(s, t) : null; }).filter(Boolean); }
    /// Rechnet eine Zelle samt allem, wovon sie abhaengt. Ohne Rekursion, damit auch lange Ketten gehen.
    value(sheet, r, c) {
      const x = sheet.get(r, c); if (!x) return null; if (x.f === undefined) return x.v === undefined ? null : x.v;
      if (x.gen === this.gen) return x.val;
      const stack = [[x, sheet, r, c]];
      while (stack.length) {
        const [y, home, yr, yc] = stack[stack.length - 1];
        if (y.gen === this.gen) { stack.pop(); continue; }
        if (y.busy === this.gen) { stack.pop(); y.val = this.compute(y, home, yr, yc); y.gen = this.gen; continue; }
        y.busy = this.gen; let loop = false;
        for (const a of this.areas(y, home)) { for (const [dr, dc, d] of a.sheet.area(a.r1, a.c1, a.r2, a.c2)) if (d.f !== undefined && d.gen !== this.gen) { if (d.busy === this.gen) { loop = true; break; } stack.push([d, a.sheet, dr, dc]); } if (loop) break; }
        if (loop) { y.val = E['#CYCLE!']; y.gen = this.gen; }
      }
      return x.val;
    }
    compute(x, home, r, c) {
      const t = this.tree(x); if (t.bad) return x.cache !== undefined ? x.cache : t.bad;
      try {
        let v = this.eval(t.root, home, r, c); if (v instanceof Area) v = v.single ? v.at(0, 0) : v.w === 1 && r >= v.r1 && r <= v.r2 ? v.at(r - v.r1, 0) : v.h === 1 && c >= v.c1 && c <= v.c2 ? v.at(0, c - v.c1) : E['#VALUE!'];
        return v === null ? 0 : typeof v === 'number' && !isFinite(v) ? E['#NUM!'] : v;
      } catch (e) {
        if (!(e instanceof Err)) { if (e instanceof RangeError) return E['#NUM!']; throw e; }
        // Kennen wir eine Funktion nicht, gilt der Wert, den Excel in der Datei hinterlassen hat
        return e === E['#NAME?'] && x.cache !== undefined ? x.cache : e;
      }
    }
    eval(n, home, r, c) {
      const ev = (m) => this.eval(m, home, r, c), one = (m) => { const v = ev(m); if (v instanceof Area) { if (v.h === 1 && v.w === 1) return v.at(0, 0); throw E['#VALUE!']; } return v; };
      if (n.ref) { if (n.ref.gone) throw E['#REF!']; const s = n.ref.sheet === undefined ? home : this.sheet(n.ref.sheet); if (!s) throw E['#REF!']; return new Area(s, n.ref); }
      if (n.fn) { const f = F[n.fn]; if (!f) throw E['#NAME?']; return f({ n: n.args.length, raw: n.args, ev, one, num: (i, d) => i < n.args.length && !(n.args[i].v === null) ? num(one(n.args[i])) : d === undefined ? fail('#VALUE!') : d, str: (i, d) => i < n.args.length ? str(one(n.args[i])) : d, val: (i) => i < n.args.length ? one(n.args[i]) : null, area: (i) => { const a = i < n.args.length ? ev(n.args[i]) : null; return a instanceof Area ? a : fail('#VALUE!'); }, r, c }); }
      if (!n.o) { if (n.v instanceof Err) throw n.v; return n.v === undefined ? null : n.v; }
      if (n.o === 'neg') return -num(one(n.a)); if (n.o === '%') return num(one(n.a)) / 100;
      const a = one(n.a), b = one(n.b);
      switch (n.o) {
        case '+': return tidy(num(a) + num(b), a, b); case '-': return tidy(num(a) - num(b), a, b); case '*': return num(a) * num(b);
        case '/': { const x = num(a), d = num(b); return d === 0 ? fail('#DIV/0!') : x / d; }
        case '^': return num(a) ** num(b); case '&': return str(a) + str(b);
        case '=': return compare(a, b) === 0; case '<>': return compare(a, b) !== 0; case '<': return compare(a, b) < 0; case '>': return compare(a, b) > 0; case '<=': return compare(a, b) <= 0; case '>=': return compare(a, b) >= 0;
      }
      throw E['#NAME?'];
    }
  }
  const fail = (k) => { throw E[k]; };
  // Wie Excel: 0,1 + 0,2 - 0,3 ist null und kein Rest aus der Binaerdarstellung
  const tidy = (x, a, b) => Math.abs(x) < 1e-15 * Math.max(Math.abs(num(a)), Math.abs(num(b))) * 4 ? 0 : x;

  // MARK: Funktionen
  function* numbers(q, from = 0) { for (let i = from; i < q.n; i++) { const v = q.ev(q.raw[i]); if (v instanceof Area) { for (const x of v.values()) { if (x instanceof Err) throw x; if (typeof x === 'number') yield x; } } else if (v !== null) yield num(v); } }
  function* anything(q, from = 0) { for (let i = from; i < q.n; i++) { const v = q.ev(q.raw[i]); if (v instanceof Area) yield* v.values(); else yield v; } }
  const wild = (s) => new RegExp('^' + s.replace(/~([*?~])|([*?])|[.+^${}()|[\]\\]/g, (x, e, w) => e ? '\\' + e : w ? (w === '*' ? '[^]*' : '[^]') : '\\' + x) + '$', 'i');
  function criterion(v) {
    if (typeof v !== 'string') return (x) => x === v || (v === null && x === 0);
    const m = /^(<=|>=|<>|<|>|=)?([^]*)$/.exec(v), p = input(m[2]).v, op = m[1] || '=';
    if (typeof p === 'number') { const f = { '=': (x) => x === p, '<>': (x) => x !== p, '<': (x) => x < p, '>': (x) => x > p, '<=': (x) => x <= p, '>=': (x) => x >= p }[op]; return (x) => op === '<>' ? f(x) : typeof x === 'number' && f(x); }
    if (op === '=' || op === '<>') { const re = wild(m[2]), empty = m[2] === ''; return (x) => ((empty ? x === null || x === '' : typeof x === 'string' && re.test(x))) === (op === '='); }
    return (x) => typeof x === 'string' && { '<': collate.compare(x, m[2]) < 0, '>': collate.compare(x, m[2]) > 0, '<=': collate.compare(x, m[2]) <= 0, '>=': collate.compare(x, m[2]) >= 0 }[op];
  }
  const total = (it) => { let s = 0; for (const x of it) s += x; return s; };
  const spread = (q) => { const a = [...numbers(q)]; if (a.length < 2) fail('#DIV/0!'); const m = total(a) / a.length; return total(a.map((x) => (x - m) ** 2)) / (a.length - 1); };
  /// Zeilen, die alle Paare aus Bereich und Bedingung erfuellen
  function* matching(q, from, first) {
    const pairs = []; for (let i = from; i + 1 < q.n; i += 2) pairs.push([q.area(i), criterion(q.val(i + 1))]);
    const [a] = pairs[0]; const h = first ? Math.max(first.uh, a.uh) : Math.max(...pairs.map(([p]) => p.uh)), w = Math.min(a.w, Math.max(a.uw, first ? first.uw : 0));
    for (const [p] of pairs) if (p.h !== a.h || p.w !== a.w) fail('#VALUE!');
    for (let i = 0; i < Math.min(h, a.h); i++) for (let j = 0; j < w; j++) if (pairs.every(([p, t]) => t(p.at(i, j)))) yield [i, j];
  }
  const cut = (n, d, how) => { const k = 10 ** d, x = +(Math.abs(n) * k).toPrecision(15); return Math.sign(n) * how(x) / k; };
  const lookup = (get, n, v, mode) => {
    if (mode === 0) { const re = typeof v === 'string' && /[*?~]/.test(v) ? wild(v) : null; for (let i = 0; i < n; i++) { const x = get(i); if (x !== null && !(x instanceof Err) && (re ? typeof x === 'string' && re.test(x) : rank(x) === rank(v) && compare(x, v) === 0)) return i; } return -1; }
    let best = -1; for (let i = 0; i < n; i++) { const x = get(i); if (x === null || x instanceof Err || rank(x) !== rank(v)) continue; const d = compare(x, v) * mode; if (d <= 0) best = i; else break; } return best;
  };
  const months = (n, m, end) => { const d = dateOf(n), y = d.getUTCFullYear(), k = d.getUTCMonth() + Math.trunc(m), last = new Date(Date.UTC(y, k + 1, 0)); return serial(last.getUTCFullYear(), last.getUTCMonth() + 1, end ? last.getUTCDate() : Math.min(d.getUTCDate(), last.getUTCDate())); };
  const pick = (big) => (q) => { const a = q.area(0), k = q.num(1), v = [...a.values()].filter((x) => typeof x === 'number').sort((x, y) => big ? y - x : x - y); return k >= 1 && k <= v.length ? v[Math.ceil(k) - 1] : fail('#NUM!'); };
  const search = (q, a, b) => { const from = q.num(2, 1) - 1, i = b.indexOf(a, from); return from < 0 || i < 0 ? fail('#VALUE!') : i + 1; };
  const F = {
    SUM: (q) => { let s = 0, big = 0; for (const x of numbers(q)) { s += x; big = Math.max(big, Math.abs(x)); } return Math.abs(s) < big * 1e-15 ? 0 : +s.toPrecision(15); }, PRODUCT: (q) => { let p = 1, any = false; for (const x of numbers(q)) { p *= x; any = true; } return any ? p : 0; },
    AVERAGE: (q) => { let s = 0, n = 0; for (const x of numbers(q)) { s += x; n++; } return n ? s / n : fail('#DIV/0!'); },
    MIN: (q) => { let m = Infinity; for (const x of numbers(q)) if (x < m) m = x; return m === Infinity ? 0 : m; }, MAX: (q) => { let m = -Infinity; for (const x of numbers(q)) if (x > m) m = x; return m === -Infinity ? 0 : m; },
    COUNT: (q) => { let n = 0; for (const x of anything(q)) if (typeof x === 'number') n++; return n; }, COUNTA: (q) => { let n = 0; for (const x of anything(q)) if (x !== null) n++; return n; },
    COUNTBLANK: (q) => { const a = q.area(0); let n = a.h * a.w; for (const x of a.values()) if (x !== null && x !== '') n--; return n; },
    MEDIAN: (q) => { const a = [...numbers(q)].sort((x, y) => x - y), h = a.length >> 1; return !a.length ? fail('#NUM!') : a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; }, STDEV: (q) => Math.sqrt(spread(q)), 'STDEV.S': (q) => Math.sqrt(spread(q)), VAR: spread, 'VAR.S': spread, LARGE: pick(true), SMALL: pick(false),
    RANK: (q) => { const v = q.num(0), up = q.num(2, 0) !== 0; let n = 1, hit = false; for (const x of q.area(1).values()) if (typeof x === 'number') { if (x === v) hit = true; else if (up ? x < v : x > v) n++; } return hit ? n : fail('#N/A'); },
    IF: (q) => bool(q.val(0)) ? q.n > 1 ? q.val(1) ?? 0 : true : q.n > 2 ? q.val(2) ?? 0 : false, IFS: (q) => { for (let i = 0; i + 1 < q.n; i += 2) if (bool(q.val(i))) return q.val(i + 1); return fail('#N/A'); },
    IFERROR: (q) => { try { const v = q.val(0); return v instanceof Err ? q.val(1) : v; } catch (e) { if (e instanceof Err) return q.val(1); throw e; } }, IFNA: (q) => { try { const v = q.val(0); return v === E['#N/A'] ? q.val(1) : v; } catch (e) { if (e === E['#N/A']) return q.val(1); throw e; } },
    AND: (q) => { let r = true; for (const x of anything(q)) if (x !== null && !(typeof x === 'string')) r = bool(x) && r; return r; }, OR: (q) => { let r = false; for (const x of anything(q)) if (x !== null && !(typeof x === 'string')) r = bool(x) || r; return r; }, NOT: (q) => !bool(q.val(0)), TRUE: () => true, FALSE: () => false, NA: () => fail('#N/A'),
    ROUND: (q) => round(q.num(0), q.num(1, 0)), ROUNDUP: (q) => cut(q.num(0), q.num(1, 0), Math.ceil), ROUNDDOWN: (q) => cut(q.num(0), q.num(1, 0), Math.floor), TRUNC: (q) => cut(q.num(0), q.num(1, 0), Math.floor), INT: (q) => Math.floor(q.num(0)), ABS: (q) => Math.abs(q.num(0)), SIGN: (q) => Math.sign(q.num(0)),
    MOD: (q) => { const a = q.num(0), b = q.num(1); return b === 0 ? fail('#DIV/0!') : a - b * Math.floor(a / b); }, SQRT: (q) => { const a = q.num(0); return a < 0 ? fail('#NUM!') : Math.sqrt(a); }, POWER: (q) => q.num(0) ** q.num(1), EXP: (q) => Math.exp(q.num(0)), LN: (q) => q.num(0) > 0 ? Math.log(q.num(0)) : fail('#NUM!'), LOG10: (q) => q.num(0) > 0 ? Math.log10(q.num(0)) : fail('#NUM!'), LOG: (q) => q.num(0) > 0 ? Math.log(q.num(0)) / Math.log(q.num(1, 10)) : fail('#NUM!'),
    PI: () => Math.PI, SIN: (q) => Math.sin(q.num(0)), COS: (q) => Math.cos(q.num(0)), TAN: (q) => Math.tan(q.num(0)), RAND: () => Math.random(), RANDBETWEEN: (q) => { const a = Math.ceil(q.num(0)), b = Math.floor(q.num(1)); return a + Math.floor(Math.random() * (b - a + 1)); },
    SUMIF: (q) => { const a = q.area(0), t = criterion(q.val(1)), s = q.n > 2 ? q.area(2) : a; let x = 0; for (let i = 0; i < a.uh; i++) for (let j = 0; j < a.uw; j++) if (t(a.at(i, j))) { const c = s.sheet.get(s.r1 + i, s.c1 + j), v = c ? valueOf(c) : null; if (v instanceof Err) throw v; if (typeof v === 'number') x += v; } return x; },
    COUNTIF: (q) => { const a = q.area(0), t = criterion(q.val(1)); let n = 0; for (const x of a.values()) if (t(x)) n++; if (t(null)) n += a.h * a.w - [...a.values()].length; return n; },
    AVERAGEIF: (q) => { const a = q.area(0), t = criterion(q.val(1)), s = q.n > 2 ? q.area(2) : a; let x = 0, n = 0; for (let i = 0; i < a.uh; i++) for (let j = 0; j < a.uw; j++) if (t(a.at(i, j))) { const c = s.sheet.get(s.r1 + i, s.c1 + j), v = c ? valueOf(c) : null; if (typeof v === 'number') { x += v; n++; } } return n ? x / n : fail('#DIV/0!'); },
    SUMIFS: (q) => { const s = q.area(0); let x = 0; for (const [i, j] of matching(q, 1, s)) { const v = s.at(i, j); if (v instanceof Err) throw v; if (typeof v === 'number') x += v; } return x; }, COUNTIFS: (q) => { let n = 0; for (const _ of matching(q, 0)) n++; return n; },
    SUMPRODUCT: (q) => { const a = q.raw.map((_, i) => q.area(i)); if (a.some((x) => x.h !== a[0].h || x.w !== a[0].w)) fail('#VALUE!'); let s = 0; for (const [i, j] of a[0].entries()) s += a.reduce((p, x) => { const v = x.at(i, j); if (v instanceof Err) throw v; return p * (typeof v === 'number' ? v : 0); }, 1); return s; },
    VLOOKUP: (q) => { const a = q.area(1), k = q.num(2) - 1, v = q.val(0), i = lookup((x) => a.at(x, 0), a.uh, v, q.n > 3 && !bool(q.val(3)) ? 0 : 1); return i < 0 ? fail('#N/A') : a.at(i, k); },
    HLOOKUP: (q) => { const a = q.area(1), k = q.num(2) - 1, v = q.val(0), i = lookup((x) => a.at(0, x), a.uw, v, q.n > 3 && !bool(q.val(3)) ? 0 : 1); return i < 0 ? fail('#N/A') : a.at(k, i); },
    XLOOKUP: (q) => { const a = q.area(1), b = q.area(2), row = a.h === 1 && a.w > 1, i = lookup((x) => row ? a.at(0, x) : a.at(x, 0), row ? a.uw : a.uh, q.val(0), 0); return i < 0 ? q.n > 3 ? q.val(3) : fail('#N/A') : row ? b.at(0, i) : b.at(i, 0); },
    MATCH: (q) => { const a = q.area(1), row = a.h === 1, i = lookup((x) => row ? a.at(0, x) : a.at(x, 0), row ? a.uw : a.uh, q.val(0), Math.sign(q.num(2, 1))); return i < 0 ? fail('#N/A') : i + 1; },
    INDEX: (q) => { const a = q.area(0), i = q.num(1, 1), j = q.num(2, 1); return a.h === 1 && q.n < 3 ? a.at(0, i - 1) : a.at(i - 1, j - 1); }, CHOOSE: (q) => { const i = Math.floor(q.num(0)); return i >= 1 && i < q.n ? q.val(i) : fail('#VALUE!'); },
    ROW: (q) => q.n ? q.area(0).r1 + 1 : q.r + 1, COLUMN: (q) => q.n ? q.area(0).c1 + 1 : q.c + 1, ROWS: (q) => q.area(0).h, COLUMNS: (q) => q.area(0).w,
    CONCATENATE: (q) => q.raw.map((_, i) => q.str(i)).join(''), CONCAT: (q) => [...anything(q)].map(str).join(''), TEXTJOIN: (q) => { const skip = bool(q.val(1)); return [...anything(q, 2)].map(str).filter((s) => !skip || s).join(q.str(0)); },
    LEFT: (q) => q.str(0).slice(0, Math.max(0, q.num(1, 1))), RIGHT: (q) => { const s = q.str(0), n = q.num(1, 1); return n <= 0 ? '' : s.slice(-n); }, MID: (q) => { const a = q.num(1), n = q.num(2); return a < 1 || n < 0 ? fail('#VALUE!') : q.str(0).substr(a - 1, n); }, LEN: (q) => q.str(0).length, UPPER: (q) => q.str(0).toUpperCase(), LOWER: (q) => q.str(0).toLowerCase(), TRIM: (q) => q.str(0).trim().replace(/ +/g, ' '),
    SUBSTITUTE: (q) => { const s = q.str(0), a = q.str(1), b = q.str(2); if (!a) return s; if (q.n < 4) return s.split(a).join(b); let k = q.num(3), i = -1; while (k-- > 0) { i = s.indexOf(a, i + 1); if (i < 0) return s; } return s.slice(0, i) + b + s.slice(i + a.length); },
    FIND: (q) => search(q, q.str(0), q.str(1)), SEARCH: (q) => search(q, q.str(0).toLowerCase(), q.str(1).toLowerCase()), VALUE: (q) => num(q.val(0)), REPT: (q) => { const s = q.str(0), n = q.num(1); return n < 0 || s.length * n > 32767 ? fail('#VALUE!') : s.repeat(n); }, EXACT: (q) => q.str(0) === q.str(1),
    TEXT: (q) => { const v = q.val(0); return typeof v === 'number' ? text(v, q.str(1).replace(/T/g, 'd').replace(/J/g, 'y').replace(/(\d|#|0)[.,](?=[\d#0])/g, (x) => x[0] + (x[1] === ',' ? '.' : ','))) : str(v); },
    TODAY: () => Math.floor(nowSerial()), NOW: nowSerial, DATE: (q) => { const y = q.num(0); return serial(y < 1900 ? y + 1900 : y, q.num(1), q.num(2)); }, YEAR: (q) => dateOf(q.num(0)).getUTCFullYear(), MONTH: (q) => dateOf(q.num(0)).getUTCMonth() + 1, DAY: (q) => dateOf(q.num(0)).getUTCDate(), HOUR: (q) => dateOf(q.num(0)).getUTCHours(), MINUTE: (q) => dateOf(q.num(0)).getUTCMinutes(),
    WEEKDAY: (q) => { const d = dateOf(q.num(0)).getUTCDay(), k = q.num(1, 1); return k === 2 ? d || 7 : k === 3 ? (d + 6) % 7 : d + 1; }, WEEKNUM: (q) => { const n = Math.floor(q.num(0)); if (q.num(1, 1) === 21) return F.ISOWEEKNUM(q); const y = dateOf(n).getUTCFullYear(), a = serial(y, 1, 1), off = q.num(1, 1) === 2 ? (dateOf(a).getUTCDay() + 6) % 7 : dateOf(a).getUTCDay(); return Math.floor((n - a + off) / 7) + 1; },
    ISOWEEKNUM: (q) => { const n = Math.floor(q.num(0)), th = n - (dateOf(n).getUTCDay() + 6) % 7 + 3; return Math.floor((th - serial(dateOf(th).getUTCFullYear(), 1, 1)) / 7) + 1; }, DAYS: (q) => Math.floor(q.num(0)) - Math.floor(q.num(1)), EDATE: (q) => months(q.num(0), q.num(1), false), EOMONTH: (q) => months(q.num(0), q.num(1), true),
    ISBLANK: (q) => q.val(0) === null, ISNUMBER: (q) => typeof q.val(0) === 'number', ISTEXT: (q) => typeof q.val(0) === 'string', ISERROR: (q) => { try { return q.val(0) instanceof Err; } catch (e) { return e instanceof Err || fail('#VALUE!'); } },
    PMT: (q) => { const i = q.num(0), n = q.num(1), pv = q.num(2), fv = q.num(3, 0), t = q.num(4, 0); if (!n) fail('#NUM!'); if (!i) return -(pv + fv) / n; const k = (1 + i) ** n; return -(i * (pv * k + fv)) / ((k - 1) * (1 + i * t)); },
  };
  /// Eingabe einer Zelle: Formel, Zahl, Datum oder Text. Ein ' davor erzwingt Text.
  function entry(s) {
    if (s.startsWith("'")) return { v: s.slice(1), fmt: '@' };
    if (s.length > 1 && s[0] === '=') { const f = render(tokens(s.slice(1), DE), EN); parse(f); return { f }; }
    return input(s);
  }
  const editText = (x) => !x ? '' : x.f !== undefined ? '=' + toGerman(x.f) : x.v === undefined || x.v === null ? '' : typeof x.v === 'number' ? (x.s && x.s.fmt && isDate(x.s.fmt) ? dateText(x.v, x.v % 1 ? (x.v < 1 ? 'hh:mm:ss' : 'dd.mm.yyyy hh:mm') : 'dd.mm.yyyy') : x.s && /%/.test(x.s.fmt || '') ? general(x.v * 100) + '%' : String(x.v).replace('.', ',')) : typeof x.v === 'boolean' ? (x.v ? 'WAHR' : 'FALSCH') : x.v instanceof Err ? String(x.v) : typeof input(x.v).v !== 'string' || /^[=']/.test(x.v) ? "'" + x.v : x.v;
  return { Book, Sheet, Err, E, key, COLS, ROWS, colName, colIndex, cellName, parseCell, tokens, render, DE, EN, toGerman, shifted, adjusted, entry, input, text, editText, isDate, compare, rank, functions: Object.keys(F), german: (n) => GERMAN[n] || n };
})();
if (typeof module !== 'undefined') module.exports = Calc;
