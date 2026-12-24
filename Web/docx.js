// VibeDesk, Apache-2.0. Word-Dateien (.docx) lesen und schreiben.
'use strict';
const Docx = (() => {
  const { kids, kid, attr, esc } = Office;
  const PX = 96 / 72, EMU = 9525; // 914400 EMU je Zoll, 96 Pixel je Zoll
  const on = (e) => !!e && !['0', 'false', 'none', 'off'].includes(attr(e, 'val'));
  const safeLink = (u) => /^(https?:|mailto:|tel:)/i.test(u) ? u : null;
  const HIGHLIGHT = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' };
  const PICTURES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

  /// Liefert ein Fragment und eine Liste dessen, was beim Sichern verloren ginge.
  async function read(bytes) {
    const z = Office.unzip(bytes), main = [...(await Office.relations(z, ''))].map(([, r]) => r).find((r) => r.type === 'officeDocument');
    const part = main ? main.to : 'word/document.xml', doc = await z.xml(part);
    if (!doc) throw new Error('In der Datei steckt kein Word-Dokument.');
    const rel = await Office.relations(z, part), of = async (t) => { const r = [...rel.values()].find((x) => x.type === t); return r ? z.xml(r.to) : null; };
    const lost = new Set(), body = kid(doc.documentElement, 'body');
    const styles = new Map(), stylesXml = await of('styles');
    for (const s of stylesXml ? kids(stylesXml.documentElement, 'style') : []) styles.set(attr(s, 'styleId'), { name: (attr(kid(s, 'name'), 'val') || '').toLowerCase(), base: attr(kid(s, 'basedOn'), 'val'), rPr: kid(s, 'rPr'), pPr: kid(s, 'pPr'), normal: attr(s, 'default') === '1' && attr(s, 'type') === 'paragraph' });
    const defaults = stylesXml && kid(stylesXml.documentElement, 'docDefaults', 'rPrDefault', 'rPr');
    const normal = [...styles].find(([, s]) => s.normal);
    const chain = (id) => { const c = []; for (let s = styles.get(id), n = 0; s && n < 20; s = styles.get(s.base), n++) c.unshift(s); return c; };
    const abstract = new Map(), nums = new Map(), numbering = await of('numbering');
    if (numbering) {
      for (const a of kids(numbering.documentElement, 'abstractNum')) abstract.set(attr(a, 'abstractNumId'), kids(a, 'lvl').reduce((m, l) => m.set(attr(l, 'ilvl'), attr(kid(l, 'numFmt'), 'val')), new Map()));
      for (const n of kids(numbering.documentElement, 'num')) nums.set(attr(n, 'numId'), abstract.get(attr(kid(n, 'abstractNumId'), 'val')));
    }
    const pictures = new Map();
    for (const [id, r] of rel) if (r.type === 'image' && !r.ext) {
      const type = PICTURES[r.to.split('.').pop().toLowerCase()], b = type && await z.bytes(r.to);
      if (b) pictures.set(id, `data:${type};base64,${Office.toBase64(b)}`); else lost.add('Bilder in einem Sonderformat');
    }
    for (const r of rel.values()) { const t = { comments: 'Kommentare', chart: 'Diagramme', vbaProject: 'Makros' }[r.type]; if (t) lost.add(t); }

    const props = (rPr, f) => {
      for (const e of rPr ? rPr.children : []) switch (e.localName) {
        case 'b': f.b = on(e); break;
        case 'i': f.i = on(e); break;
        case 'u': f.u = on(e); break;
        case 'strike': f.s = on(e); break;
        case 'vertAlign': f.v = { superscript: 'sup', subscript: 'sub' }[attr(e, 'val')] || null; break;
        case 'color': { const v = attr(e, 'val'); f.color = /^[0-9a-f]{6}$/i.test(v || '') && v !== '000000' ? '#' + v.toLowerCase() : null; break; }
        case 'highlight': f.back = HIGHLIGHT[attr(e, 'val')] || null; break;
        case 'shd': { const v = attr(e, 'fill'); if (/^[0-9a-f]{6}$/i.test(v || '') && !/^ffffff$/i.test(v)) f.back = '#' + v.toLowerCase(); break; }
        case 'sz': f.size = +attr(e, 'val') / 2 || null; break;
        case 'rFonts': f.font = attr(e, 'ascii') || attr(e, 'hAnsi') || f.font; break;
        case 'rStyle': for (const s of chain(attr(e, 'val'))) props(s.rPr, f); break;
      }
      return f;
    };
    const wrap = (node, f, base) => {
      let n = node;
      const tag = (t) => { const e = document.createElement(t); e.append(n); n = e; return e; };
      const css = {};
      if (f.color) css.color = f.color;
      if (f.back) css.backgroundColor = f.back;
      if (f.size && f.size !== base.size) css.fontSize = f.size * PX + 'px';
      if (f.font && f.font !== base.font) css.fontFamily = `"${f.font.replace(/["\\]/g, '')}"`;
      if (base.heading && f.b === false) css.fontWeight = '400';
      if (Object.keys(css).length) Object.assign(tag('span').style, css);
      if (f.v) tag(f.v); if (f.s) tag('s'); if (f.u) tag('u'); if (f.i) tag('i'); if (f.b && !base.heading) tag('b');
      return n;
    };
    const runs = (p, out, base, link) => {
      for (const e of p.children) switch (e.localName) {
        case 'r': {
          const f = props(kid(e, 'rPr'), { ...base.run }), text = [];
          if (base.link) f.color = f.u = null;
          const flush = () => { if (text.length) out.append(wrap(document.createTextNode(text.splice(0).join('')), f, base)); };
          for (const c of e.children) switch (c.localName) {
            case 't': text.push(c.textContent); break;
            case 'tab': text.push('\u2003'); break;
            case 'noBreakHyphen': text.push('\u2011'); break;
            case 'br': case 'cr': flush(); if (attr(c, 'type') === 'page') { base.breaks = true; out.append(document.createComment('seite')); } else out.append(document.createElement('br')); break;
            case 'sym': text.push('•'); break;
            case 'footnoteReference': case 'endnoteReference': lost.add('Fußnoten'); break;
            case 'drawing': case 'pict': case 'AlternateContent': case 'object': {
              flush();
              const blip = c.getElementsByTagNameNS('*', 'blip')[0] || c.getElementsByTagNameNS('*', 'imagedata')[0], src = blip && pictures.get(attr(blip, 'embed') || attr(blip, 'id'));
              if (!src) { lost.add('Formen und Textfelder'); break; }
              const img = document.createElement('img'), ext = c.getElementsByTagNameNS('*', 'extent')[0];
              img.src = src; if (ext) img.width = Math.min(606, Math.round(+attr(ext, 'cx') / EMU));
              const alt = c.getElementsByTagNameNS('*', 'docPr')[0]; img.alt = attr(alt, 'descr') || '';
              out.append(img); break;
            }
          }
          flush(); break;
        }
        case 'hyperlink': {
          const r = rel.get(attr(e, 'id')), u = r && safeLink(r.to), a = u ? document.createElement('a') : document.createDocumentFragment();
          if (u) a.href = u;
          // Farbe und Strich der Vorlage "Hyperlink" liefert schon das a-Element
          runs(e, a, { ...base, link: true }); out.append(a); break;
        }
        case 'ins': case 'smartTag': runs(e, out, base); if (e.localName === 'ins') lost.add('Änderungsverfolgung'); break;
        case 'del': lost.add('Änderungsverfolgung'); break;
        case 'sdt': runs(kid(e, 'sdtContent') || e, out, base); break;
        case 'fldSimple': runs(e, out, base); lost.add('Felder'); break;
        case 'oMath': case 'oMathPara': lost.add('Formeln'); break;
      }
    };
    const root0 = props(defaults, { size: 10 }); if (normal) props(normal[1].rPr, root0);
    const blocks = (parent, out) => {
      let lists = []; // offene Listen: [{el, level}]
      for (const e of parent.children) {
        if (e.localName === 'sdt') { lists = []; blocks(kid(e, 'sdtContent') || e, out); continue; }
        if (e.localName === 'tbl') { lists = []; out.append(table(e)); continue; }
        if (e.localName !== 'p') continue;
        const pPr = kid(e, 'pPr'), id = attr(kid(pPr, 'pStyle'), 'val'), ch = id ? chain(id) : normal ? [normal[1]] : [];
        const run = props(null, { ...root0 }); let level = 0, num = null, align = null;
        for (const s of ch) {
          props(s.rPr, run);
          const h = /^(heading|überschrift) ([1-9])$/.exec(s.name); if (h) level = Math.min(3, +h[2]);
          if (s.name === 'title' || s.name === 'titel') level = 1;
          num = kid(s.pPr, 'numPr') || num; align = attr(kid(s.pPr, 'jc'), 'val') || align;
        }
        num = kid(pPr, 'numPr') || num; align = attr(kid(pPr, 'jc'), 'val') || align;
        const base = { run: level ? { ...run, color: null } : run, size: level ? run.size : 11, font: level ? run.font : 'Arial', heading: level > 0, breaks: false };
        const fmt = num && attr(kid(num, 'numId'), 'val') !== '0' ? (nums.get(attr(kid(num, 'numId'), 'val')) || new Map()).get(attr(kid(num, 'ilvl'), 'val') || '0') || 'bullet' : null;
        const el = document.createElement(fmt && !level ? 'li' : level ? 'h' + level : 'p');
        if (on(kid(pPr, 'pageBreakBefore'))) out.append(document.createElement('hr'));
        runs(e, el, base);
        const a = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[align]; if (a) el.style.textAlign = a;
        if (el.localName === 'li') {
          const lv = +(attr(kid(num, 'ilvl'), 'val') || 0), tag = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol', key = attr(kid(num, 'numId'), 'val');
          while (lists.length && (lists.at(-1).lv > lv || (lists.at(-1).lv === lv && lists.at(-1).key !== key))) lists.pop();
          if (!lists.length || lists.at(-1).lv < lv) {
            const l = document.createElement(tag), host = lists.length ? lists.at(-1).el.lastElementChild : out;
            host.append(l); lists.push({ el: l, lv, key });
          }
          lists.at(-1).el.append(el);
        } else { lists = []; out.append(el); }
        if (base.breaks) splitAtBreaks(el);
        if (!el.childNodes.length && el.parentNode) el.append(document.createElement('br'));
      }
    };
    const splitAtBreaks = (el) => {
      for (const c of Array.from(el.childNodes).filter((n) => n.nodeType === 8)) {
        const hr = document.createElement('hr'), rest = el.cloneNode(false);
        while (c.nextSibling) rest.append(c.nextSibling);
        c.remove(); el.after(hr); hr.after(rest);
        if (!el.childNodes.length) el.remove();
        // Steht nach dem Umbruch nichts mehr, beginnt die Seite mit dem naechsten Absatz
        if (!rest.childNodes.length) { rest.remove(); return; }
        el = rest;
      }
    };
    const table = (t) => {
      const out = document.createElement('table'), tb = document.createElement('tbody'), open = new Map();
      const cols = kids(kid(t, 'tblGrid'), 'gridCol').map((g) => +attr(g, 'w') || 0), sum = cols.reduce((a, b) => a + b, 0);
      if (sum && cols.every(Boolean)) { const g = document.createElement('colgroup'); for (const w of cols) { const c = document.createElement('col'); c.style.width = (w / sum * 100).toFixed(2) + '%'; g.append(c); } out.append(g); }
      out.append(tb);
      for (const r of kids(t, 'tr')) {
        const tr = document.createElement('tr'); let col = 0;
        for (const c of kids(r, 'tc')) {
          const pr = kid(c, 'tcPr'), span = +(attr(kid(pr, 'gridSpan'), 'val') || 1), m = kid(pr, 'vMerge');
          if (m && attr(m, 'val') !== 'restart' && open.get(col)) { open.get(col).rowSpan++; col += span; continue; }
          const td = document.createElement('td'); if (span > 1) td.colSpan = span;
          const fill = attr(kid(pr, 'shd'), 'fill'); if (/^[0-9a-f]{6}$/i.test(fill || '') && !/^ffffff$/i.test(fill)) td.style.backgroundColor = '#' + fill;
          if (m) open.set(col, td); else open.delete(col);
          blocks(c, td); if (!td.childNodes.length) td.append(document.createElement('br'));
          tr.append(td); col += span;
        }
        tb.append(tr);
      }
      return out;
    };
    // Kopf- und Fusszeile: eine Zeile Text mit Seitenzahlen, links, Mitte und rechts durch Tabulatoren getrennt
    const own = await Office.isOwn(z), sects = Array.from(body.getElementsByTagNameNS('*', 'sectPr'));
    const frame = async (tag, name) => {
      const all = sects.flatMap((s) => kids(s, tag)), ref = all.filter((r) => (attr(r, 'type') || 'default') === 'default'), r = ref.length && rel.get(attr(ref.at(-1), 'id')), x = r && await z.xml(r.to);
      if (all.length > ref.length || ref.length > 1) lost.add('Abweichende Kopf- und Fußzeilen'); if (!x) return null;
      const lines = Array.from(x.getElementsByTagNameNS('*', 'p')).map((p) => {
        let s = '', code = '', state = 0; // 1: Feldname, 2: Ergebnis des Feldes
        const field = (c) => { const f = c.trim().split(/\s+/)[0].toUpperCase(); if (f === 'PAGE') s += '[Seite]'; else if (f === 'NUMPAGES' || f === 'SECTIONPAGES') s += '[Seiten]'; else return false; return true; };
        const walk = (e) => { for (const c of e.children) switch (c.localName) {
          case 'fldChar': { const t = attr(c, 'fldCharType'); if (t === 'begin') { state = 1; code = ''; } else if (t === 'separate') state = field(code) ? 2 : 0; else { if (state === 1) field(code); state = 0; } break; }
          case 'instrText': code += c.textContent; break;
          case 'fldSimple': if (!field(attr(c, 'instr') || '')) walk(c); break;
          case 't': if (!state) s += c.textContent; break;
          case 'tab': case 'ptab': if (c.parentElement.localName === 'r' && !state) s += '\t'; break;
          case 'drawing': case 'pict': case 'object': lost.add('Bilder in Kopf- und Fußzeilen'); break;
          case 'pPr': break; case 'rPr': if (!own && c.children.length) lost.add('Gestaltung der Kopf- und Fußzeilen'); break;
          default: walk(c);
        } }; walk(p);
        const pPr = kid(p, 'pPr'), id = attr(kid(pPr, 'pStyle'), 'val'); let jc = null; for (const c of id ? chain(id) : []) jc = attr(kid(c.pPr, 'jc'), 'val') || jc; return [s, attr(kid(pPr, 'jc'), 'val') || jc];
      }).filter(([s]) => s.trim());
      if (!lines.length) return null; if (lines.length > 1) lost.add(`Mehrzeilige ${name}`);
      const [s, jc] = lines[0], t = s.split('\t').map((x) => x.trim()); if (t.length === 1) return jc === 'center' ? ['', t[0], ''] : jc === 'right' || jc === 'end' ? ['', '', t[0]] : [t[0], '', '']; return [t[0], t[1], t.slice(2).join(' ').trim()];
    };
    const head = await frame('headerReference', 'Kopfzeilen'), foot = await frame('footerReference', 'Fußzeilen'), out = document.createDocumentFragment();
    blocks(body, out);
    return { head, foot, content: out, lost: [...lost], own };
  }

  const hex = (c) => { const m = /rgba?\((\d+), ?(\d+), ?(\d+)(?:, ?([\d.]+))?/.exec(c); return !m || m[4] === '0' ? null : [1, 2, 3].map((i) => (+m[i]).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|TBODY|THEAD|TR|TD|TH|HR|BLOCKQUOTE)$/;

  /// `root` muss angezeigt werden: Das Format jedes Textstuecks kommt aus dem, was der Browser wirklich zeichnet.
  async function write(root, frame = {}) {
    const media = [], rel = [['rId1', 'styles', 'styles.xml'], ['rId2', 'numbering', 'numbering.xml']], lists = [], parts = [];
    const link = (u) => { const id = 'rId' + (rel.length + 1); rel.push([id, 'hyperlink', u, true]); return id; };
    // Im schmalen Fenster sind Bilder kleiner zu sehen. In die Datei gehoert die Groesse auf der A4-Seite
    root.classList.add('a4'); const k = root.getBoundingClientRect().width / root.offsetWidth || 1, boxes = new Map([...root.querySelectorAll('img')].map((i) => [i, i.getBoundingClientRect()])); root.classList.remove('a4');
    const picture = async (img) => {
      const box = boxes.get(img) || img.getBoundingClientRect();
      let m = /^data:image\/(png|jpeg|gif);base64,(.*)$/.exec(img.src);
      if (!m) { // Word kennt nicht jedes Format, darum als PNG
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        try { await img.decode(); c.getContext('2d').drawImage(img, 0, 0); m = /^data:image\/(png);base64,(.*)$/.exec(c.toDataURL('image/png')); } catch (_) { return ''; }
      }
      const n = media.length + 1, name = `media/image${n}.${m[1]}`, id = 'rId' + (rel.length + 1);
      media.push(['word/' + name, Office.fromBase64(m[2])]); rel.push([id, 'image', name]);
      const cx = Math.max(1, Math.round((box.width / k || 100) * EMU)), cy = Math.max(1, Math.round((box.height / k || 100) * EMU)), alt = esc(img.alt || '');
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Bild ${n}" descr="${alt}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Bild ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const format = (node, block) => {
      const e = node.parentElement, cs = getComputedStyle(e), h = /^H/.test(block.tagName), bs = getComputedStyle(block);
      let u = false, s = false, back = null, v = null, a = null;
      for (let x = e; x && x !== root; x = x.parentElement) {
        const c = getComputedStyle(x), d = c.textDecorationLine || c.textDecoration;
        if (x.tagName === 'A') a = x; else { u ||= d.includes('underline'); } s ||= d.includes('line-through');
        if (x.tagName === 'SUP') v = 'superscript'; if (x.tagName === 'SUB') v = 'subscript';
        if (BLOCK.test(x.tagName)) break;
        back ||= hex(c.backgroundColor);
      }
      const bold = +cs.fontWeight >= 600, color = hex(cs.color), size = Math.round(parseFloat(cs.fontSize) / PX * 2), font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      // Reihenfolge wie im Schema, Word ist da streng
      return { a, xml: (a ? '<w:rStyle w:val="Hyperlink"/>' : '') + (font && font !== 'Arial' ? `<w:rFonts w:ascii="${esc(font)}" w:hAnsi="${esc(font)}" w:cs="${esc(font)}"/>` : '')
        + (bold && !h ? '<w:b/>' : !bold && h ? '<w:b w:val="0"/>' : '') + (cs.fontStyle === 'italic' ? '<w:i/>' : '') + (s ? '<w:strike/>' : '') + (color && color !== '000000' && !a ? `<w:color w:val="${color}"/>` : '')
        + (v ? '' : (h ? Math.abs(size - Math.round(parseFloat(bs.fontSize) / PX * 2)) > 0 : size !== 22) ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : '') + (u ? '<w:u w:val="single"/>' : '') + (back ? `<w:shd w:val="clear" w:color="auto" w:fill="${back}"/>` : '') + (v ? `<w:vertAlign w:val="${v}"/>` : '') };
    };
    const inline = async (nodes, block) => {
      let out = '';
      for (const n of nodes) {
        if (n.nodeType === 3) {
          const t = n.data.replace(/\u200b/g, '').replace(/[\n\t ]+/g, ' ');
          if (!t) continue;
          const f = format(n, block), pr = f.xml ? `<w:rPr>${f.xml}</w:rPr>` : '';
          const r = t.split('\u2003').map((s) => s ? `<w:r>${pr}<w:t xml:space="preserve">${esc(s)}</w:t></w:r>` : '').join(`<w:r>${pr}<w:tab/></w:r>`);
          out += f.a && safeLink(f.a.href) ? `<w:hyperlink r:id="${link(f.a.href)}">${r}</w:hyperlink>` : r;
        } else if (n.nodeType !== 1) continue;
        else if (n.tagName === 'BR') { if (n.nextSibling || (n.parentElement !== block && !n.parentElement.contains(block.lastChild))) out += '<w:r><w:br/></w:r>'; }
        else if (n.tagName === 'IMG') out += await picture(n);
        else out += await inline(n.childNodes, block);
      }
      return out;
    };
    const STYLE = { H1: 'Heading1', H2: 'Heading2', H3: 'Heading3', H4: 'Heading3', H5: 'Heading3', H6: 'Heading3' };
    const para = async (nodes, block, extra = '') => {
      const cs = getComputedStyle(block), jc = { center: 'center', right: 'right', end: 'right', '-webkit-center': 'center', '-webkit-right': 'right', justify: 'both' }[cs.textAlign], st = STYLE[block.tagName];
      const pr = (st ? `<w:pStyle w:val="${st}"/>` : '') + extra + (jc ? `<w:jc w:val="${jc}"/>` : '');
      return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${await inline(nodes, block)}</w:p>`;
    };
    /// Mischt ein Element Text und Bloecke, wird jedes Textstueck ein eigener Absatz.
    const flow = async (el, extra = '') => {
      let out = '', run = [], first = true;
      const flush = async () => { if (run.length && run.some((n) => n.nodeType !== 3 || n.data.trim())) { out += await para(run, el, first ? extra : ''); first = false; } run = []; };
      for (const n of el.childNodes) if (n.nodeType === 1 && BLOCK.test(n.tagName)) { await flush(); out += await block(n, extra && first ? extra : ''); first = false; } else run.push(n);
      await flush();
      return out;
    };
    const list = async (el, lv, num) => {
      let out = '';
      for (const li of el.children) {
        if (/^(UL|OL)$/.test(li.tagName)) { out += await list(li, Math.min(8, lv + 1), newList(li)); continue; }
        const mark = `<w:numPr><w:ilvl w:val="${lv}"/><w:numId w:val="${num}"/></w:numPr>`, nested = Array.from(li.children).filter((c) => /^(UL|OL)$/.test(c.tagName));
        const own = Array.from(li.childNodes).filter((n) => !nested.includes(n)), inner = own.find((n) => n.nodeType === 1 && BLOCK.test(n.tagName));
        if (inner) { let f = true; for (const n of own) if (n.nodeType === 1) { out += await block(n, f ? mark : ''); f = false; } } else out += await para(own, li, mark);
        for (const n of nested) out += await list(n, Math.min(8, lv + 1), newList(n));
      }
      return out;
    };
    const newList = (el) => { lists.push(el.tagName === 'OL' ? 1 : 0); return lists.length; };
    const table = async (el) => {
      const rows = Array.from(el.rows), grid = []; let cols = 0;
      rows.forEach((r, y) => { let x = 0; for (const c of r.cells) { while (grid[y] && grid[y][x]) x++; for (let i = 0; i < c.rowSpan && y + i < rows.length; i++) for (let j = 0; j < c.colSpan; j++) ((grid[y + i] ||= [])[x + j] = { c, top: i === 0, left: j === 0 }); x += c.colSpan; cols = Math.max(cols, x); } });
      if (!cols) return '';
      const k = 9070 / (el.offsetWidth || 1), width = Array(cols).fill(0);
      grid.forEach((r) => r && r.forEach((g, x) => { if (g.left && g.c.colSpan === 1) width[x] = Math.round(g.c.offsetWidth * k); }));
      let out = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="888888"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${width.map((w) => `<w:gridCol w:w="${w || Math.round(9070 / cols)}"/>`).join('')}</w:tblGrid>`;
      for (let y = 0; y < rows.length; y++) {
        out += '<w:tr>';
        for (let x = 0; x < cols; x++) {
          const g = (grid[y] || [])[x];
          if (!g) { out += '<w:tc><w:p/></w:tc>'; continue; }
          if (!g.left) continue;
          const fill = hex(getComputedStyle(g.c).backgroundColor), pr = (g.c.colSpan > 1 ? `<w:gridSpan w:val="${g.c.colSpan}"/>` : '') + (g.c.rowSpan > 1 ? `<w:vMerge${g.top ? ' w:val="restart"' : ''}/>` : '') + (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '');
          const inner = g.top ? await flow(g.c) : '';
          out += `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ''}${inner && !inner.endsWith('</w:tbl>') ? inner : inner + '<w:p/>'}</w:tc>`;
        }
        out += '</w:tr>';
      }
      return out + '</w:tbl>';
    };
    const block = async (el, extra = '') => {
      if (/^(UL|OL)$/.test(el.tagName)) return list(el, 0, newList(el));
      if (el.tagName === 'TABLE') { const n = el.nextElementSibling; return await table(el) + (!n || n.tagName === 'TABLE' ? '<w:p/>' : ''); }
      if (el.tagName === 'HR') return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (Array.from(el.children).some((c) => BLOCK.test(c.tagName))) return flow(el, extra);
      return para(el.childNodes, el, extra);
    };
    parts.push(await flow(root));
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const frames = ['head', 'foot'].filter((k) => frame[k]?.some(Boolean)).map((k) => {
      const tag = k === 'head' ? 'hdr' : 'ftr', word = k === 'head' ? 'header' : 'footer', id = 'rId' + (rel.length + 1); rel.push([id, word, `${word}1.xml`]);
      const pr = '<w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>', run = (s) => s.split(/(\[Seiten?\])/).map((x) => /^\[Seiten?\]$/.test(x) ? `<w:fldSimple w:instr=" ${x === '[Seite]' ? 'PAGE' : 'NUMPAGES'} "><w:r>${pr}<w:t>1</w:t></w:r></w:fldSimple>` : x ? `<w:r>${pr}<w:t xml:space="preserve">${esc(x)}</w:t></w:r>` : '').join('');
      const parts = [...frame[k]]; while (!parts.at(-1)) parts.pop();
      return { ref: `<w:${word}Reference w:type="default" r:id="${id}"/>`, name: `word/${word}1.xml`, type: `wordprocessingml.${word}`, xml: `${Office.HEAD}<w:${tag} ${NS}><w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs></w:pPr>${parts.map(run).join('<w:r><w:tab/></w:r>')}</w:p></w:${tag}>` };
    });
    const doc = `${Office.HEAD}<w:document ${NS}><w:body>${parts.join('') || '<w:p/>'}<w:sectPr>${frames.map((f) => f.ref).join('')}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const head = (n, size) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="270" w:after="120" w:line="240" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
    const styles = `${Office.HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${head(1, 40)}${head(2, 32)}${head(3, 26)}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
    const lvl = (kind) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${kind ? 'decimal' : 'bullet'}"/><w:lvlText w:val="${kind ? `%${i + 1}.` : '•'}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(i + 1) * 480}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
    // Jede Liste bekommt eine eigene Nummer, damit die Zaehlung jeweils bei 1 beginnt
    const numbering = `${Office.HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${lvl(0)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>${lvl(1)}</w:abstractNum>${lists.map((k, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${k}"/>${k ? Array.from({ length: 9 }, (_, l) => `<w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('') : ''}</w:num>`).join('')}</w:numbering>`;
    return Office.zip([['[Content_Types].xml', Office.types(['word/document.xml', 'wordprocessingml.document.main'], [['word/styles.xml', 'wordprocessingml.styles'], ['word/numbering.xml', 'wordprocessingml.numbering'], ...frames.map((f) => [f.name, f.type])])],
      ['_rels/.rels', Office.rels([['rId1', 'officeDocument', 'word/document.xml'], ['rId2', 'extended-properties', 'docProps/app.xml']])], Office.APP, ['word/document.xml', doc], ['word/styles.xml', styles], ['word/numbering.xml', numbering], ['word/_rels/document.xml.rels', Office.rels(rel)], ...frames.map((f) => [f.name, f.xml]), ...media]);
  }
  return { read, write, safeLink };
})();
