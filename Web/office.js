// VibeDesk, Apache-2.0. Gemeinsames fuer Schreibprogramm und Tabelle: ZIP, XML, Verbindung zur App.
'use strict';
const Office = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const pipe = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());

  /// Liest ein ZIP. Liefert ein Objekt, das Teile erst beim Zugriff entpackt.
  function unzip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), files = new Map();
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Das ist keine gültige Office-Datei. Alte Formate wie .doc und .xls gehen nicht.');
    let p = v.getUint32(e + 16, true), total = 0;
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Die Datei ist beschädigt.');
      const [name, extra, note] = [28, 30, 32].map((o) => v.getUint16(p + o, true)), size = v.getUint32(p + 24, true);
      // Schutz vor Dateien, die sich zu riesigen Mengen entpacken
      if ((total += size) > 400e6) throw new Error('Die Datei ist zu groß.');
      files.set(dec.decode(b.subarray(p + 46, p + 46 + name)).replace(/^\//, ''), { method: v.getUint16(p + 10, true), sum: v.getUint32(p + 16, true), packed: v.getUint32(p + 20, true), size, at: v.getUint32(p + 42, true) });
      p += 46 + name + extra + note;
    }
    const bytes = async (name) => {
      const f = files.get(name);
      if (!f) return null;
      const at = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = b.subarray(at, at + f.packed);
      const out = f.method === 8 ? await pipe(raw, new DecompressionStream('deflate-raw')) : raw;
      if (out.length !== f.size || crc(out) !== f.sum) throw new Error('Die Datei ist beschädigt.');
      return out;
    };
    const xml = async (name) => {
      const d = await bytes(name);
      if (!d) return null;
      const doc = new DOMParser().parseFromString(dec.decode(d), 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('Die Datei ist beschädigt.');
      return doc;
    };
    return { names: [...files.keys()], bytes, xml };
  }

  /// parts: [[Name, Text oder Uint8Array]]
  async function zip(parts) {
    const out = [], dir = [];
    let at = 0;
    for (const [name, data] of parts) {
      const n = enc.encode(name), raw = typeof data === 'string' ? enc.encode(data) : data;
      const small = typeof data === 'string' ? await pipe(raw, new CompressionStream('deflate-raw')) : raw, method = typeof data === 'string' ? 8 : 0;
      const head = new DataView(new ArrayBuffer(26));
      [[0, 20], [2, 0x800], [4, method], [6, 0], [8, 0x5c21]].forEach(([o, x]) => head.setUint16(o, x, true));
      head.setUint32(10, crc(raw), true); head.setUint32(14, small.length, true); head.setUint32(18, raw.length, true); head.setUint16(22, n.length, true);
      const h = new Uint8Array(head.buffer), tail = new DataView(new ArrayBuffer(14));
      tail.setUint32(10, at, true);
      out.push(new Uint8Array([0x50, 0x4b, 3, 4]), h, n, small);
      dir.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), h, new Uint8Array(tail.buffer).subarray(0, 14), n);
      at += 30 + n.length + small.length;
    }
    const size = dir.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, parts.length, true); end.setUint16(10, parts.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Uint8Array(await new Blob([...out, ...dir, end.buffer]).arrayBuffer());
  }

  const fromBase64 = (s) => { const r = atob(s), b = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b; };
  const toBase64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  // Steuerzeichen sind in XML verboten und machen die Datei fuer Word unlesbar
  const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const rels = (list) => HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(([id, type, to, ext]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${esc(to)}"${ext ? ' TargetMode="External"' : ''}/>`).join('') + '</Relationships>';
  const types = (main, more) => HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + ['png', 'jpeg', 'gif', 'webp'].map((x) => `<Default Extension="${x}" ContentType="image/${x}"/>`).join('') + [main, ...more, ['docProps/app.xml', 'extended-properties']].map(([p, t]) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('') + '</Types>';
  // Daran erkennen wir unsere eigenen Dateien wieder
  const APP = ['docProps/app.xml', HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>VibeDesk</Application></Properties>'];
  const isOwn = async (z) => { const d = await z.xml('docProps/app.xml'); return !!d && d.documentElement.textContent.trim() === 'VibeDesk'; };
  /// Kinder und Attribute ohne Ruecksicht auf das Praefix des Namensraums
  const kids = (e, name) => e ? Array.from(e.children).filter((c) => !name || c.localName === name) : [];
  const kid = (e, ...path) => { for (const n of path) e = e && Array.from(e.children).find((c) => c.localName === n); return e || null; };
  const attr = (e, name) => { if (!e) return null; for (const a of e.attributes) if (a.localName === name) return a.value; return null; };
  async function relations(z, part) {
    const i = part.lastIndexOf('/'), base = part.slice(0, i + 1), d = await z.xml(`${base}_rels/${part.slice(i + 1)}.rels`), m = new Map();
    for (const r of d ? d.documentElement.children : []) {
      const to = r.getAttribute('Target') || '', ext = r.getAttribute('TargetMode') === 'External';
      m.set(r.getAttribute('Id'), { type: (r.getAttribute('Type') || '').split('/').pop(), ext, to: ext ? to : to.startsWith('/') ? to.slice(1) : new URL(to, 'x:/' + base).pathname.slice(1) });
    }
    return m;
  }

  const post = (m) => { try { webkit.messageHandlers.vdOffice.postMessage(m); } catch (_) {} };
  let dirty = false;
  const touched = () => { dirty = true; post({ dirty: true }); };
  const say = (s) => post({ say: s });
  // Symbole als Striche in einem Feld von 16 x 16. Zeichen aus der Schrift sehen je nach Geraet anders aus oder werden zu bunten Emojis.
  const lines = (...l) => l.map(([x, y, w]) => `M${x} ${y}h${w}`).join('');
  const ICONS = {
    undo: 'M5.5 2.5 2.5 5.5l3 3M2.5 5.5H9a4 4 0 0 1 0 8H5', redo: 'M10.5 2.5l3 3-3 3M13.5 5.5H7a4 4 0 0 0 0 8h4',
    left: lines([2, 3, 12], [2, 6.3, 8], [2, 9.7, 12], [2, 13, 8]), center: lines([2, 3, 12], [4, 6.3, 8], [2, 9.7, 12], [4, 13, 8]),
    right: lines([2, 3, 12], [6, 6.3, 8], [2, 9.7, 12], [6, 13, 8]), justify: lines([2, 3, 12], [2, 6.3, 12], [2, 9.7, 12], [2, 13, 12]),
    bullets: lines([6, 3.5, 8], [6, 8, 8], [6, 12.5, 8], [2, 3.5, 1], [2, 8, 1], [2, 12.5, 1]), numbers: lines([7, 3.5, 7], [7, 8, 7], [7, 12.5, 7]) + 'M2 2.5l1.2-.7v4M1.8 10.6c.3-1 2.2-1 2.2.2 0 .9-2.2 1.6-2.2 2.9h2.3',
    outdent: lines([2, 3, 12], [8, 6.3, 6], [8, 9.7, 6], [2, 13, 12]) + 'M5 5.8 2.6 8 5 10.2', indent: lines([2, 3, 12], [8, 6.3, 6], [8, 9.7, 6], [2, 13, 12]) + 'M2.6 5.8 5 8l-2.4 2.2',
    table: 'M2 3h12v10H2zM2 6.4h12M2 9.7h12M6 3v10M10 3v10', image: 'M2 3h12v10H2zM2 11l3.4-3.4L9 11l2-2 3 3M10.8 6.1v.1',
    link: 'M6.8 9.2a2.7 2.7 0 0 0 3.8 0l2.2-2.2a2.7 2.7 0 0 0-3.8-3.8l-.9.9M9.2 6.8a2.7 2.7 0 0 0-3.8 0L3.2 9A2.7 2.7 0 0 0 7 12.8l.9-.9',
    break: 'M3 6V2h10v4M3 10v4h10v-4M1.5 8h2M5 8h2M8.7 8h2M12.4 8h2', search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3 14 14',
    chart: 'M2 2v12h12M5 11.5V8M8.2 11.5V4.5M11.4 11.5V6.5', border: 'M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8h11',
    marker: 'M9.6 2.6l3.8 3.8-5.6 5H5L4.6 8.4zM2 14.2h12', clear: 'M3 3h8M7 3 5.6 10M9.5 9.5l4 4M13.5 9.5l-4 4', wrap: 'M2 3h12M2 7.5h9.5a2.4 2.4 0 0 1 0 4.8H8M9.8 10.4 8 12.3l1.8 1.9M2 12.3h3',
    more: 'M2 5v.1M5 2.5h2v4H5zM10 2.5h2v4h-2zM3 11.5h10M10.5 9l2.5 2.5-2.5 2.5', less: 'M2 5v.1M5 2.5h2v4H5zM13 11.5H3M5.5 9 3 11.5 5.5 14', sum: 'M12.5 4V2.5h-9L8.5 8l-5 5.5h9V12', sort: 'M4.5 2.5v11M2 11l2.5 2.5L7 11M9 3h5M9 6.5h4M9 10h3M9 13.5h2',
  };
  const icon = (n) => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n]}"/></svg>`;
  /// Knoepfe duerfen dem Text weder Fokus noch Markierung nehmen.
  function toolbar(el, run) {
    for (const b of el.querySelectorAll('[data-i]')) { b.innerHTML = icon(b.dataset.i) + (b.dataset.do === 'pop' ? '<svg class="down" width="7" height="7" viewBox="0 0 8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 2.5l3 3 3-3"/></svg>' : ''); b.setAttribute('aria-label', b.title); }
    el.addEventListener('mousedown', (e) => { if (!e.target.closest('input,select')) e.preventDefault(); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]');
      for (const p of document.querySelectorAll('.pop.open')) if (!p.parentElement.contains(e.target)) p.classList.remove('open');
      if (!b) return;
      if (b.dataset.do === 'pop') { b.nextElementSibling.classList.toggle('open'); return; }
      const pop = b.closest('.pop'); if (pop) pop.classList.remove('open');
      run(b.dataset.do, b.dataset.v);
    });
    document.addEventListener('mousedown', (e) => { if (!el.contains(e.target)) for (const p of document.querySelectorAll('.pop.open')) p.classList.remove('open'); });
  }
  return { APP, isOwn, zip, unzip, fromBase64, toBase64, esc, HEAD, rels, types, kids, kid, attr, relations, post, touched, say, toolbar, crc, get isDirty() { return dirty; }, saved() { dirty = false; } };
})();
