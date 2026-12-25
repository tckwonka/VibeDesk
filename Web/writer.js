// VibeDesk, Apache-2.0. Schreibprogramm. Der Browser bearbeitet, hier liegen Leiste, Suche und Tabellen.
'use strict';
const doc = document.getElementById('doc'), $ = (id) => document.getElementById(id), run = (c, v = null) => document.execCommand(c, false, v);
const FONTS = ['Arial', 'Helvetica Neue', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New', 'Avenir Next'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 24, 36, 48];
const COLORS = ['#000000', '#5f6368', '#c0392b', '#e67e22', '#b7950b', '#1e8449', '#0b6e69', '#2471a3', '#6c3483', '#c2185b'], MARKS = ['#fff59d', '#c8e6c9', '#b3e5fc', '#f8bbd0', '#ffe0b2', '#e1bee7'];
for (const f of FONTS) $('fonts').insertAdjacentHTML('beforeend', `<button data-do="fontName" data-v="${f}" style="font-family:'${f}'">${f}</button>`);
for (const s of SIZES) $('sizes').insertAdjacentHTML('beforeend', `<button data-do="fontSize" data-v="${s}">${s}</button>`);
for (const p of document.querySelectorAll('.colors')) {
  const back = p.dataset.kind === 'hiliteColor';
  p.innerHTML = (back ? MARKS : COLORS).map((c) => `<button data-do="${p.dataset.kind}" data-v="${c}" style="background:${c}"></button>`).join('') + (back ? '<button class="wide" data-do="hiliteColor" data-v="transparent">Ohne</button>' : '');
}
run('defaultParagraphSeparator', 'p');

const cellAt = () => { const n = getSelection().anchorNode, e = n && (n.nodeType === 1 ? n : n.parentElement); const c = e && e.closest('td,th'); return c && doc.contains(c) ? c : null; };
const caretIn = (el, end = false) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(!end); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
/// Das letzte Stueck Auswahl im Text, falls ein Suchfeld inzwischen den Fokus hat.
let last = null;
function back() { if (doc.contains(getSelection().anchorNode)) { doc.focus({ preventScroll: true }); return; } doc.focus({ preventScroll: true }); if (last && doc.contains(last.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(last); } else caretIn(doc, true); }

/// Aendert Tabellen am Dokument vorbei am Rueckgaengig-Speicher des Browsers, darum ersetzen wir die ganze Tabelle per Befehl.
function editTable(change) {
  const cell = cellAt();
  if (!cell) { Office.say('Setze die Schreibmarke zuerst in eine Tabelle.'); return; }
  const t = cell.closest('table'), y = cell.parentElement.rowIndex, x = cell.cellIndex, copy = t.cloneNode(true);
  const spot = change(copy, y, x);
  const r = document.createRange(); r.selectNode(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  if (!copy.rows.length || !copy.rows[0].cells.length) { run('insertHTML', '<p><br></p>'); return; }
  copy.dataset.neu = '1'; run('insertHTML', copy.outerHTML);
  const now = doc.querySelector('table[data-neu]');
  if (now) { delete now.dataset.neu; const row = now.rows[Math.min(spot[0], now.rows.length - 1)]; caretIn(row.cells[Math.max(0, Math.min(spot[1], row.cells.length - 1))]); }
}
const emptyCell = (like) => { const c = document.createElement('td'); c.innerHTML = '<br>'; if (like && like.style.backgroundColor) c.style.backgroundColor = like.style.backgroundColor; return c; };
// Kopf- und Fusszeile: je drei Teile links, Mitte, rechts. [Seite] und [Seiten] werden beim Drucken zu Zahlen.
const EMPTY = ['', '', ''], frame = { head: EMPTY, foot: EMPTY };
function setFrame(k, parts) { frame[k] = parts; $(k).replaceChildren(...parts.map((p) => { const s = document.createElement('span'); s.textContent = p; return s; })); }
const frameText = (k) => { const [a, b, c] = frame[k], one = k === 'head' ? a : b; return [a, b, c].filter(Boolean).length <= 1 && one ? one : a || b || c ? [a, b, c].join(' | ') : ''; };
function frameFrom(k, s) { const p = s.split('|').map((x) => x.replace(/\s+/g, ' ').trim()); return p.length === 1 ? (k === 'head' ? [p[0], '', ''] : ['', p[0], '']) : [p[0], p[1], p.slice(2).join(' ').trim()]; }
for (const k of ['head', 'foot']) $(k).addEventListener('click', () => actions[k]());
const actions = {
  head: () => Office.post({ ask: 'head', text: frameText('head') }), foot: () => Office.post({ ask: 'foot', text: frameText('foot') }),
  pageNumber() { const has = frame.foot.some((p) => p.includes('[Seite')) || frame.head.some((p) => p.includes('[Seite')); if (has) { for (const k of ['head', 'foot']) setFrame(k, frame[k].map((p) => p.includes('[Seite') ? '' : p)); } else { const i = [1, 2, 0].find((i) => !frame.foot[i]) ?? 1, f = [...frame.foot]; f[i] = f[i] ? f[i] + ' [Seite]' : 'Seite [Seite] von [Seiten]'; setFrame('foot', f); } Office.touched(); },
  block: (v) => run('formatBlock', v),
  fontSize(v) {
    // Der Befehl kennt nur sieben Stufen. Wir nehmen eine als Marke und setzen danach die echte Groesse.
    run('styleWithCSS', false); run('fontSize', '7');
    for (const f of doc.querySelectorAll('font[size="7"]')) { f.removeAttribute('size'); f.style.fontSize = v * 96 / 72 + 'px'; }
  },
  foreColor: (v) => { run('styleWithCSS', true); run('foreColor', v); run('styleWithCSS', false); },
  hiliteColor: (v) => { run('styleWithCSS', true); run('hiliteColor', v); run('styleWithCSS', false); },
  indent: () => run('indent'), outdent: () => run('outdent'),
  table(v) {
    const [r, c] = v.split('x').map(Number);
    run('insertHTML', `<table data-neu="1"><tbody>${`<tr>${'<td><br></td>'.repeat(c)}</tr>`.repeat(r)}</tbody></table><p><br></p>`);
    const t = doc.querySelector('table[data-neu]'); if (t) { delete t.dataset.neu; caretIn(t.rows[0].cells[0]); }
  },
  row: () => editTable((t, y) => { const row = t.rows[y], n = document.createElement('tr'); for (const c of row.cells) { const e = emptyCell(c); if (c.colSpan > 1) e.colSpan = c.colSpan; n.append(e); } row.after(n); return [y + 1, 0]; }),
  col: () => editTable((t, y, x) => { t.querySelector('colgroup')?.remove(); for (const r of t.rows) (r.cells[Math.min(x, r.cells.length - 1)])?.after(emptyCell()); return [y, x + 1]; }),
  delRow: () => editTable((t, y, x) => { t.rows[y].remove(); return [y, x]; }),
  delCol: () => editTable((t, y, x) => { t.querySelector('colgroup')?.remove(); for (const r of Array.from(t.rows)) r.cells[x]?.remove(); return [y, x]; }),
  delTable: () => editTable((t) => { t.innerHTML = ''; return [0, 0]; }),
  image: () => Office.post({ ask: 'image' }), // Die App oeffnet ihre Dateiauswahl und ruft dann `picture`
  link: () => Office.post({ ask: 'link', text: String(getSelection()) }),
  break: () => run('insertHTML', '<hr><p><br></p>'),
  find: () => search(true),
};
function act(name, v) {
  if (name !== 'find') back();
  if (actions[name]) actions[name](v); else run(name, v);
  refresh();
}
Office.toolbar($('bar'), act);
async function addPicture(f) {
  if (!/^image\/(png|jpeg|gif|webp|heic|heif)$/.test(f.type)) { Office.say('Das ist kein Bild, das hier passt.'); return; }
  const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  const img = new Image(); img.src = url;
  try { await img.decode(); } catch (_) { Office.say('Dieses Bild lässt sich nicht lesen.'); return; }
  // Grosse Fotos verkleinern, sonst werden Datei und Bedienung schwer
  let src = url; const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  if (k < 1 || !/png|jpeg|gif/.test(f.type)) { const c = document.createElement('canvas'); c.width = img.naturalWidth * k; c.height = img.naturalHeight * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); src = c.toDataURL(f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88); }
  back(); run('insertHTML', `<img src="${src}" width="${Math.min(606, Math.round(img.naturalWidth))}" alt="">`);
}
for (const t of ['dragover', 'drop']) doc.addEventListener(t, (e) => { if (e.dataTransfer && (t === 'dragover' || e.dataTransfer.files.length)) { e.preventDefault(); if (t === 'drop') (async () => { for (const f of e.dataTransfer.files) await addPicture(f); })(); } });

// Eigene Kopien behalten ihr Format. Fremdes kommt als reiner Text, so gelangt nichts Unerwartetes ins Dokument.
let clip = null;
for (const t of ['copy', 'cut']) doc.addEventListener(t, (e) => {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
  const d = document.createElement('div'); d.append(s.getRangeAt(0).cloneContents());
  clip = { text: String(s), html: d.innerHTML }; e.preventDefault(); e.clipboardData.setData('text/plain', clip.text);
  if (t === 'cut') run('delete');
});
const same = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
doc.addEventListener('paste', (e) => {
  const file = e.clipboardData && Array.from(e.clipboardData.files || [])[0];
  if (file) { e.preventDefault(); addPicture(file); return; }
  const t = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; if (!t) return;
  e.preventDefault();
  if (clip && same(clip.text, t)) { run('insertHTML', clip.html); return; }
  const lines = t.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length === 1) run('insertText', t);
  else run('insertHTML', lines.map((l) => `<p>${Office.esc(l).replace(/\t/g, '\u2003') || '<br>'}</p>`).join(''));
});

doc.addEventListener('keydown', (e) => {
  const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (cmd && e.key === 'Enter') { e.preventDefault(); act('break'); return; }
  const go = cmd && !e.altKey ? { b: 'bold', i: 'italic', u: 'underline', k: 'link', f: 'find' }[k] : cmd && e.altKey ? { 0: ['block', 'p'], 1: ['block', 'h1'], 2: ['block', 'h2'], 3: ['block', 'h3'] }[k] : null;
  if (go) { e.preventDefault(); act(...[].concat(go)); return; }
  if (e.key === 'Tab') {
    e.preventDefault();
    const cell = cellAt(), n = getSelection().anchorNode, li = n && (n.nodeType === 1 ? n : n.parentElement).closest('li');
    if (cell && !li) {
      const all = Array.from(cell.closest('table').querySelectorAll('td,th')), i = all.indexOf(cell) + (e.shiftKey ? -1 : 1);
      if (i >= all.length) actions.row(); else if (i >= 0) caretIn(all[i], true);
    } else if (li) run(e.shiftKey ? 'outdent' : 'indent'); else run('insertText', '\u2003');
    refresh();
  }
  // Nach einer Ueberschrift geht es mit normalem Text weiter
  if (e.key === 'Enter' && !e.shiftKey && !cmd) {
    const s = getSelection(), n = s.anchorNode, h = n && (n.nodeType === 1 ? n : n.parentElement).closest('h1,h2,h3');
    if (h && s.isCollapsed) { const r = document.createRange(); r.selectNodeContents(h); r.setStart(s.anchorNode, s.anchorOffset); if (!String(r).trim()) { e.preventDefault(); run('insertParagraph'); run('formatBlock', 'p'); } }
  }
});

doc.addEventListener('contextmenu', (e) => {
  e.preventDefault(); const r = wrong.find((r) => [...r.getClientRects()].some((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom));
  if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r.cloneRange()); last = r.cloneRange(); }
  Office.post({ menu: true, text: r ? plain(String(r)) : '' });
});

// Suchen und ersetzen
function search(open) {
  $('find').classList.toggle('open', open);
  if (!open) { back(); return; }
  const s = String(getSelection()); if (s && !s.includes('\n') && doc.contains(getSelection().anchorNode)) $('what').value = s;
  $('what').focus(); $('what').select();
}
/// Ruft `f` fuer jeden Absatz mit seinem Text und einer Funktion auf, die daraus Bereiche macht. Formatgrenzen stoeren dabei nicht.
function eachBlock(f) {
  const w = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT); let group = [], block = null;
  const flush = () => {
    if (!group.length) return; const nodes = group; group = [];
    const at = (i, end) => { for (const n of nodes) { if (i < n.length || (end && i === n.length)) return [n, i]; i -= n.length; } return null; };
    f(nodes.map((n) => n.data).join(''), (i, j) => { const a = at(i), b = at(j, true); if (!a || !b) return null; const r = document.createRange(); r.setStart(...a); r.setEnd(...b); return r; });
  };
  for (let n = w.nextNode(); n; n = w.nextNode()) { const b = n.parentElement.closest('p,div,h1,h2,h3,li,td,th'); if (b !== block) { flush(); block = b; } group.push(n); }
  flush();
}
/// Alle Treffer als Bereiche
function hits(q) {
  const out = [], needle = q.toLowerCase(); if (!needle) return out;
  eachBlock((s, range) => { const text = s.toLowerCase(); for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) { const r = range(i, i + needle.length); if (r) out.push(r); } });
  return out;
}

// Rechtschreibung: Die Seite sammelt Woerter, iOS prueft sie, die Seite unterstreicht. Der Text selbst bleibt unberuehrt.
const known = new Map(); let spelling = false, asked = false, spellTimer = 0, wrong = [];
const WORD = /\p{L}[\p{L}\p{M}'’]*/gu, plain = (w) => w.replace(/’/g, "'").replace(/'+$/, '');
function spell() {
  clearTimeout(spellTimer); wrong = []; if (!spelling || !window.Highlight) { window.CSS?.highlights?.delete('spell'); return; }
  const fresh = new Set(), s = getSelection(), caret = s.isCollapsed && doc.contains(s.anchorNode) && document.hasFocus() ? s : null;
  eachBlock((text, range) => {
    for (const m of text.matchAll(WORD)) {
      const w = plain(m[0]); if (w.length < 2 || w === w.toUpperCase() || /[\d_@/]/.test((text[m.index - 1] || '') + (text[m.index + m[0].length] || ''))) continue;
      const ok = known.get(w); if (ok === undefined) { fresh.add(w); continue; } if (ok) continue;
      const r = range(m.index, m.index + w.length); if (!r) continue;
      if (caret && r.endContainer === caret.anchorNode && r.endOffset === caret.anchorOffset) continue; // hier wird noch getippt
      wrong.push(r);
    }
  });
  CSS.highlights.set('spell', new Highlight(...wrong));
  if (fresh.size && !asked) { asked = true; Office.post({ ask: 'spell', words: [...fresh].slice(0, 200) }); }
}
const planSpell = () => { clearTimeout(spellTimer); if (spelling) spellTimer = setTimeout(spell, 500); };
function next() {
  const all = hits($('what').value), from = last;
  $('found').textContent = all.length ? `${all.length} Treffer` : 'Nichts gefunden';
  if (!all.length) return null;
  const r = all.find((h) => from && doc.contains(from.endContainer) && h.compareBoundaryPoints(Range.END_TO_START, from) >= 0) || all[0];
  const s = getSelection(); s.removeAllRanges(); s.addRange(r); last = r.cloneRange();
  const b = r.getBoundingClientRect(), v = $('desk').getBoundingClientRect(); if (b.top < v.top + 20 || b.bottom > v.bottom - 20) $('desk').scrollTop += b.top - v.top - v.height / 3;
  return r;
}
const put = (t) => t ? run('insertText', t) : run('delete');
$('find').addEventListener('mousedown', (e) => { if (e.target.dataset.f) e.preventDefault(); });
$('find').addEventListener('click', (e) => {
  const f = e.target.dataset.f; if (!f) return;
  if (f === 'close') search(false);
  if (f === 'next') next();
  if (f === 'one') { const sel = last && String(last).toLowerCase() === $('what').value.toLowerCase(); if (sel) { back(); put($('with').value); last = getSelection().getRangeAt(0).cloneRange(); } next(); }
  if (f === 'all') { const n = hits($('what').value).length; doc.focus({ preventScroll: true }); for (const r of hits($('what').value).reverse()) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); put($('with').value); } $('found').textContent = `${n} ersetzt`; }
});
$('find').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } if (e.key === 'Escape') { e.preventDefault(); search(false); } });

// Anzeige
let countTimer = 0, planned = false;
function refresh() {
  if (planned) return; planned = true;
  requestAnimationFrame(() => {
    planned = false;
    const s = getSelection(), n = s.anchorNode; if (!n || !doc.contains(n)) return;
    for (const b of document.querySelectorAll('#bar > button[data-do]')) if (/^(bold|italic|underline|strike|justify|insert(Un)?Ordered)/.test(b.dataset.do)) b.classList.toggle('on', document.queryCommandState(b.dataset.do));
    const e = n.nodeType === 1 ? n : n.parentElement, h = e.closest('h1,h2,h3'), cs = getComputedStyle(e);
    $('style').textContent = (h && doc.contains(h) ? 'Überschrift ' + h.tagName[1] : 'Standard') + ' ▾';
    $('font').textContent = cs.fontFamily.split(',')[0].replace(/["']/g, '') + ' ▾';
    $('size').textContent = Math.round(parseFloat(cs.fontSize) * 7.5) / 10 + ' ▾';
  });
}
function count() { clearTimeout(countTimer); countTimer = setTimeout(() => { const t = doc.innerText; $('count').textContent = `${(t.match(/\S+/g) || []).length} Wörter, ${t.replace(/\n/g, '').length} Zeichen`; }, 400); }
document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && doc.contains(s.anchorNode)) last = s.getRangeAt(0).cloneRange(); refresh(); planSpell(); });
doc.addEventListener('input', () => { if (!doc.firstElementChild) run('formatBlock', 'p'); Office.touched(); count(); planSpell(); });

Object.assign(Office, {
  async load(b64) {
    const { content, lost, own, head, foot } = await Docx.read(Office.fromBase64(b64)); setFrame('head', head || EMPTY); setFrame('foot', foot || EMPTY);
    doc.replaceChildren(content); if (!doc.childNodes.length) doc.innerHTML = '<p><br></p>';
    Office.saved(); caretIn(doc.firstElementChild); count(); planSpell(); return { lost, own };
  },
  async save() { return Office.toBase64(await Docx.write(doc, frame)); },
  spelling(on) { spelling = on; asked = false; spell(); },
  spelled(words, bad) { asked = false; const b = new Set(bad); for (const w of words) known.set(w, !b.has(w)); spell(); },
  learned(w) { known.set(w, true); spell(); },
  wrong: () => wrong.map(String), replaceWord(w) { back(); put(w); spell(); },
  frame: () => frame, setFrame(k, s) { setFrame(k, frameFrom(k, s)); Office.touched(); back(); },
  text: () => doc.innerText,
  link(u) { back(); u = u.trim(); if (!u) { run('unlink'); return; } if (!/^[a-z]+:/i.test(u)) u = (/^[^\s/]+@[^\s/]+$/.test(u) ? 'mailto:' : 'https://') + u; if (!Docx.safeLink(u)) return; if (getSelection().isCollapsed) run('insertHTML', `<a href="${Office.esc(u)}">${Office.esc(u)}</a>`); else run('createLink', u); },
  picture: (name, type, b64) => addPicture(new File([Office.fromBase64(b64)], name, { type })),
  act, focus: () => { back(); },
});
doc.focus(); caretIn(doc.firstElementChild); count();
