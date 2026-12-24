// Prueft die Tabelle ueber bridge.js, so wie es die App bedient. BROWSER=webkit wie in test.js, OUT=Ordner legt Dateien ab, FREMD=Datei.xlsx liest eine fremde.
const engine = require('playwright')[process.env.BROWSER || 'chromium'], fs = require('fs'), path = require('path'), assert = require('assert');
const web = path.join(__dirname, '..', 'Web');
(async () => {
  const browser = await engine.launch(), page = await browser.newPage({ viewport: { width: 1100, height: 700 } }); page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => { console.log('FAIL Seitenfehler', e.message); process.exitCode = 1; });
  const posts = []; page.on('console', (m) => m.text().startsWith('POST') && posts.push(JSON.parse(m.text().slice(4))));
  await page.addInitScript("window.webkit={messageHandlers:{vd:{postMessage(){}},vdFull:{postMessage(){}},vdOffice:{postMessage:m=>console.log('POST'+JSON.stringify(m))}}}");
  for (const f of ['bridge.js', 'page.js']) await page.addInitScript({ path: path.join(web, f) });
  const call = (f, a) => page.evaluate(([f, a]) => VD[f](a), [f, a]);
  const ptr = (t, x, y, o = {}) => call('pointer', { t, x, y, b: 0, n: 1, m: 0, ...o });
  const click = async (x, y, o = {}) => { await ptr('move', x, y); await ptr('down', x, y, o); return ptr('up', x, y, o); };
  const type = async (s) => { for (const c of s) await call('key', { k: c, c: '', x: c, m: 0 }); }, press = (k, m = 0) => call('key', { k, c: k, m });
  const button = async (title) => { const b = await page.locator(`[title="${title}"]`).boundingBox(); await click(b.x + b.width / 2, b.y + b.height / 2); };
  const item = async (text) => { const b = await page.locator('.pop.open button', { hasText: text }).first().boundingBox(); await click(b.x + 5, b.y + b.height / 2); };
  const spot = (a) => page.evaluate((a) => { const p = Calc.parseCell(a), b = view.getBoundingClientRect(); return [b.left + screenX(p.c) + 12, b.top + screenY(p.r) + 10]; }, a);
  const cell = async (a, o) => click(...await spot(a), o), peek = (a) => page.evaluate((a) => Office.peek(a), a), fx = () => page.evaluate(() => fxText()), at = () => page.evaluate(() => document.getElementById('name').textContent);
  const fillIn = async (rows) => { for (const r of rows) { for (const v of r) { await type(String(v)); await press('Tab'); } await press('Enter'); for (let i = 0; i < r.length; i++) await press('ArrowLeft'); } };
  const drag = async (a, b) => { await ptr('move', ...a); await ptr('down', ...a); await ptr('move', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await ptr('move', ...b); await ptr('up', ...b); };
  let failed = 0, n = 0; const only = process.argv[2];
  const t = async (name, fn) => {
    if (only && !name.includes(only)) return; n++; await page.goto('file://' + path.join(web, 'sheet.html')); await page.evaluate(() => { window.fxText = () => document.getElementById('fx').value; }); posts.length = 0;
    try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n   ', e.message.split('\n').slice(0, 12).join('\n    ')); }
  };
  await t('Tippen, Enter, Tab, Formel', async () => {
    await fillIn([['Miete', '850,50 €'], ['Strom', '72']]); await cell('B3'); await type('=summe(B1:B2'); await press('Enter');
    assert.deepEqual([await peek('B1'), await peek('B3'), await at()], ['850,50 €', '922,50 €', 'B4']); await cell('B3'); assert.equal(await fx(), '=SUMME(B1:B2)');
    assert(posts.some((p) => p.dirty)); await cell('B2'); await type('100'); await press('Enter'); assert.equal(await peek('B3'), '950,50 €');
  });
  await t('Bearbeiten: Doppelklick, Escape, falsche Formel', async () => {
    await type('abc'); await press('Enter'); await cell('A1', { n: 2 }); await type('d'); await press('Enter'); assert.equal(await peek('A1'), 'abcd');
    await cell('A1'); await type('x'); await press('Escape'); assert.equal(await peek('A1'), 'abcd'); await type('=1+*'); await press('Enter'); assert(posts.some((p) => p.say)); await press('Escape'); assert.equal(await peek('A1'), 'abcd');
    const b = await page.locator('#fx').boundingBox(); await click(b.x + b.width - 20, b.y + 10); await type('e'); await press('Enter'); assert.equal(await peek('A1'), 'abcde');
  });
  await t('Bezug per Klick und Ziehen in die Formel', async () => {
    await fillIn([[1], [2], [3]]); await cell('C1'); await type('=SUMME('); await drag(await spot('A1'), await spot('A3')); await type(')'); await press('Enter'); assert.equal(await peek('C1'), '6');
    await cell('C2'); await type('='); await cell('A2'); await type('*10'); await press('Enter'); assert.equal(await peek('C2'), '20');
  });
  await t('Rueckgaengig und Wiederholen', async () => { await type('1'); await press('Enter'); await type('2'); await press('Enter'); await press('z', 8); assert.equal(await peek('A2'), ''); await press('z', 9); assert.equal(await peek('A2'), '2'); await button('Rückgängig'); await button('Rückgängig'); assert.equal(await peek('A1'), ''); });
  await t('Kopieren mit Formeln, Einfuegen aus Excel', async () => {
    await fillIn([[1, '=A1*2'], [5, '']]); await cell('B1'); const c = await call('copy'); assert.equal(c.text, '2'); await cell('B2'); await call('paste', c.text); assert.equal(await peek('B2'), '10'); await cell('B2'); assert.equal(await fx(), '=A2*2');
    await cell('D1'); await call('paste', 'x\t1,5\r\n"a\tb"\t24.12.2026\r\n'); assert.deepEqual([await peek('D1'), await peek('E1'), await peek('D2'), await peek('E2')], ['x', '1,5', 'a\tb', '24.12.2026']);
    await cell('E1'); const x = await call('copy', true); assert.equal(x.text, '1,5'); assert.equal(await peek('E1'), '');
  });
  await t('Ausfuellen durch Ziehen', async () => {
    await fillIn([[1, '=A1*2', 'Q1', '30.01.2026'], [3, '', '', '']]); const corner = async (a) => { const p = await spot(a); return [p[0] - 12 + 91, p[1] - 10 + 21]; };
    await drag(await spot('A1'), await spot('A2')); await drag(await corner('A2'), await spot('A5')); assert.equal(await peek('A5'), '9');
    await cell('B1'); await drag(await corner('B1'), await spot('B5')); assert.equal(await peek('B5'), '18'); await cell('C1'); await drag(await corner('C1'), await spot('C4')); assert.equal(await peek('C4'), 'Q4'); await cell('D1'); await drag(await corner('D1'), await spot('D3')); assert.equal(await peek('D3'), '01.02.2026');
  });
  await t('Zeilen und Spalten, Sortieren, Format', async () => {
    await fillIn([['Name', 'Zahl'], ['b', 2], ['a', 3], ['c', 1]]); await cell('B5'); await type('=SUMME(B2:B4)'); await press('Enter'); await cell('A3'); await button('Zeilen und Spalten'); await item('Zeile darüber'); await cell('B6'); assert.equal(await fx(), '=SUMME(B2:B5)'); assert.equal(await peek('B6'), '6');
    await cell('A3'); await button('Zeilen und Spalten'); await item('Zeilen löschen'); assert.equal(await peek('B5'), '6'); await drag(await spot('A2'), await spot('B4')); await button('Sortieren'); await item('Aufsteigend'); assert.deepEqual([await peek('A2'), await peek('B2'), await peek('A4')], ['a', '3', 'c']); assert.equal(await peek('A1'), 'Name');
    await cell('B2'); await button('Zahlenformat'); await item('1.234,50 €'); assert.equal(await peek('B2'), '3,00 €'); await button('Weniger Nachkommastellen'); assert.equal(await peek('B2'), '3,0 €'); await button('Fett'); assert(await page.evaluate(() => sh.get(1, 1).s.b));
  });
  await t('Blaetter: neu, Bezug, umbenennen, loeschen', async () => {
    await type('7'); await press('Enter'); const b = await page.locator('[title="Neues Blatt"]').boundingBox(); await click(b.x + 8, b.y + 8); await type('=Tabelle1!A1+1'); await press('Enter'); assert.equal(await peek('A1'), '8'); const a = await page.locator('#tabs button').first().boundingBox(); await click(a.x + 8, a.y + 8); assert.equal(await peek('A1'), '7');
    await page.evaluate(() => Office.rename('Mein Blatt')); const c = await page.locator('#tabs button').nth(1).boundingBox(); await click(c.x + 8, c.y + 8); assert.equal(await peek('A1'), '8'); await cell('A1'); assert.equal(await fx(), "='Mein Blatt'!A1+1"); await page.evaluate(() => Office.removeSheet()); assert.equal(await page.evaluate(() => book.sheets.length), 1); await press('z', 8); assert.equal(await page.evaluate(() => book.sheets.length), 2);
  });
  await t('Summe-Knopf, Spaltenbreite, Suchen', async () => {
    await fillIn([[1], [2], [3]]); await cell('A4'); await button('Summe'); await press('Enter'); assert.equal(await peek('A4'), '6'); const p = await spot('B1'); await drag([p[0] - 13, p[1] - 22], [p[0] + 47, p[1] - 22]); assert.equal(await page.evaluate(() => sh.cols.get(0)), 152); await page.evaluate(() => Office.find('3')); assert.equal(await at(), 'A3');
  });
  await t('Excel: sichern und wieder oeffnen', async () => {
    const r = await page.evaluate(async () => { const s = sh; s.put(0, 0, { v: 'Ü & <x> "', s: { b: true, fill: '#ffff00', align: 'center', wrap: true } }); s.put(0, 1, { v: -1234.5, s: { fmt: '#,##0.00 "€"', color: '#c0392b' } }); s.put(1, 1, { f: 'IF(B1<0,"neg","pos")' }); s.put(2, 1, { f: 'SUM(B1:B1)/0' }); s.put(3, 1, { v: true }); s.put(4, 0, { v: 46380, s: { fmt: 'dd.mm.yyyy' } }); s.merges.push([6, 0, 7, 2]); s.cols.set(0, 180); s.freeze = [1, 0]; book.sheets.push(new Calc.Sheet('Blatt & 2')); book.sheets[1].put(9, 30, { v: 'fern' }); book.changed(); const b = await Office.save('x.xlsx'); const l = await Office.load(b, 'x.xlsx'); const s2 = book.sheets[0]; return [b, l.lost, s2.get(0, 0), s2.get(0, 1), Office.peek('B2'), Office.peek('B3'), Office.peek('A5'), s2.merges, Math.round(s2.cols.get(0)), s2.freeze, book.sheets[1].name, book.sheets[1].get(9, 30).v]; });
    if (process.env.OUT) fs.writeFileSync(path.join(process.env.OUT, 'sheet.xlsx'), Buffer.from(r[0], 'base64'));
    assert.deepEqual(r.slice(1), [[], { s: { b: true, fill: '#ffff00', align: 'center', wrap: true }, v: 'Ü & <x> "' }, { s: { fmt: '#,##0.00 "€"', color: '#c0392b' }, v: -1234.5 }, 'neg', '#DIV/0!', '24.12.2026', [[6, 0, 7, 2]], 180, [1, 0], 'Blatt & 2', 'fern']);
  });
  await t('Rahmenlinien: setzen, sichern, rueckgaengig', async () => {
    await fillIn([['a', 'b'], ['c', 'd'], ['e', 'f']]); const st = (a) => page.evaluate((a) => { const p = Calc.parseCell(a), s = sh.get(p.r, p.c)?.s || {}; return [s.bl, s.bt, s.br, s.bm].map((x) => x || 0).join(''); }, a);
    await drag(await spot('A1'), await spot('B3')); await button('Rahmenlinien'); await item('Rahmen außen'); assert.deepEqual([await st('A1'), await st('B2'), await st('B3')], ['1100', '0010', '0011']);
    await button('Rahmenlinien'); await item('Dicke Linie unten'); assert.equal(await st('A3'), '1002'); await button('Rahmenlinien'); await item('Keine Linien'); assert.equal(await st('A3'), '0000'); await press('z', 8); assert.equal(await st('A3'), '1002');
    const px = await page.evaluate(() => { draw(); const c = document.querySelector('canvas'), k = c.width / c.getBoundingClientRect().width; return [...c.getContext('2d').getImageData((screenX(0) + 40) * k, (screenY(3) - 2) * k, 1, 1).data]; }); assert(px[0] < 90, 'Linie nicht gezeichnet: ' + px);
    const r = await page.evaluate(async () => { const l = await Office.load(await Office.save('x.xlsx'), 'x.xlsx'); return [l.lost, sh.get(2, 0).s, sh.get(1, 0).s]; }); assert.deepEqual(r, [[], { bl: 1, bm: 2 }, { bl: 1 }]);
  });
  await t('Diagramme: anlegen, verschieben, Zeile einfuegen, Excel', async () => {
    await fillIn([['Monat', 'Miete', 'Strom'], ['Jan', 850, 72], ['Feb', 860, 65], ['Mär', 870, -20]]); await cell('B3'); await button('Diagramm'); await item('Säulen');
    const ch = () => page.evaluate(() => JSON.parse(JSON.stringify(sh.charts || []))); let c = await ch(); assert.equal(c.length, 1); assert.deepEqual(c[0].series, [{ name: '$B$1', cat: '$A$2:$A$4', val: '$B$2:$B$4' }, { name: '$C$1', cat: '$A$2:$A$4', val: '$C$2:$C$4' }]);
    const mid = () => page.evaluate(() => { const f = sh.charts[0], b = view.getBoundingClientRect(), [x, y] = spotOf(f); return [b.left + x + f.w / 2, b.top + y + f.h / 2]; }), m = await mid(); await drag(m, [m[0] + 30, m[1] + 44]); let d = await ch(); assert.deepEqual([d[0].x - c[0].x, d[0].y - c[0].y], [30, 44]); await press('z', 8); assert.equal((await ch())[0].x, c[0].x);
    await cell('A3'); await button('Zeilen und Spalten'); await item('Zeile darüber'); assert.equal((await ch())[0].series[0].val, '$B$2:$B$5'); await press('z', 8); assert.equal((await ch())[0].series[0].val, '$B$2:$B$4');
    await click(...await mid(), { n: 1 }); await button('Diagramm'); await item('Linien'); assert.equal((await ch())[0].type, 'line'); posts.length = 0; await button('Diagramm'); await item('Titel ändern'); assert(posts.some((p) => p.ask === 'chart')); await page.evaluate(() => Office.chartTitle('Kosten & mehr'));
    await page.evaluate(() => { const o = sh.charts[0]; for (const [i, type] of ['bar', 'hbar', 'pie'].entries()) sh.charts.push({ ...o, type, series: type === 'pie' ? o.series.slice(0, 1) : o.series, x: 20 + (i % 2) * 480, y: 130 + 290 * (i > 1), w: 440, h: 270 }); sh.charts[0].y = 420; sh.charts[0].x = 500; draw(); });
    if (process.env.OUT) await page.screenshot({ path: path.join(process.env.OUT, 'charts.png') });
    c = await ch(); const r = await page.evaluate(async () => { const f = await Office.save('x.xlsx'), l = await Office.load(f, 'x.xlsx'); return [f, l.lost, JSON.parse(JSON.stringify(sh.charts))]; }); if (process.env.OUT) fs.writeFileSync(path.join(process.env.OUT, 'charts.xlsx'), Buffer.from(r[0], 'base64')); assert.deepEqual(r[2], c); assert.deepEqual(r[1], []);
    const q = await mid(); await click(...q); await press('Delete'); assert.equal((await ch()).length, 3); assert.equal(await peek('B2'), '850'); await page.evaluate(() => Office.rename('Neu')); assert.equal((await ch()).length, 3);
    await cell('F2'); posts.length = 0; await button('Diagramm'); await item('Kreis'); assert(posts.some((p) => p.say)); assert.equal((await ch()).length, 3);
  });
  await t('CSV: Trenner, Umlaute, Postleitzahl', async () => {
    const r = await page.evaluate(async () => { const e = (s) => Office.toBase64(new Uint8Array(s)); const w = [...'Stadt;PLZ;Preis\r\nK\u00f6ln;01234;"1.234,50"\r\n'].map((c) => c.charCodeAt(0)); await Office.load(e(w), 'a.csv'); const a = [Office.peek('A2'), Office.peek('B2'), Office.peek('C2'), new TextDecoder().decode(Office.fromBase64(await Office.save('a.csv')))]; await Office.load(e(new TextEncoder().encode('a,b\n1.5,"x ""y"""\n')), 'b.csv'); return [...a, Office.peek('A2'), Office.peek('B2')]; });
    assert.deepEqual(r, ['Köln', '01234', '1.234,50', 'Stadt;PLZ;Preis\r\nKöln;01234;1.234,50\r\n', '1,5', 'x "y"']);
  });
  if (process.env.FREMD) await t('Datei aus anderem Programm', async () => {
    const r = await page.evaluate(async (b) => { const l = await Office.load(b, 'x.xlsx'); return [l.lost, Office.peek('B5'), Office.peek('D2'), Office.peek('C2'), sh.get(0, 0).s, sh.freeze, sh.merges, book.value(book.sheets[1], 0, 0)]; }, fs.readFileSync(process.env.FREMD).toString('base64')); assert.deepEqual(r, [[], '1.232,75 €', 'viel', '2026-01-01', { b: true, color: '#ffffff', fill: '#1f497d' }, [1, 0], [[6, 0, 6, 2]], 2465.5]);
    if (process.env.OUT) { await page.waitForTimeout(100); await page.screenshot({ path: path.join(process.env.OUT, 'sheet.png') }); }
  });
  await t('Tempo: 100.000 Zellen', async () => {
    const r = await page.evaluate(async () => { for (let i = 0; i < 20000; i++) { for (let c = 0; c < 4; c++) sh.put(i, c, { v: i * c }); sh.put(i, 4, { f: `SUM(A${i + 1}:D${i + 1})` }); } sh.put(20001, 4, { f: 'SUM(E1:E20000)' }); const T = [performance.now()], m = () => T.push(performance.now()); book.changed(); book.value(sh, 20001, 4); m(); draw(); m(); const b = await Office.save('x.xlsx'); m(); await Office.load(b, 'x.xlsx'); m(); view.scrollTop = 200000; draw(); m(); return [T.slice(1).map((x, i) => Math.round(x - T[i])), Office.peek('E20002')]; });
    console.log(`  Rechnen, Zeichnen, Sichern, Öffnen, Scrollen: ${r[0].join(', ')} ms`); assert.equal(r[1], '1199940000'); assert(r[0][2] < 8000 && r[0][3] < 8000 && r[0][4] < 60);
    await press('Home', 8); const a = Date.now(); for (let i = 0; i < 5; i++) { await type('1'); await press('Enter'); } console.log(`  Eingabe mit Neuberechnung ${(Date.now() - a) / 10} ms je Taste`);
  });
  await browser.close(); console.log(`${n - failed} von ${n} bestanden`); if (failed) process.exitCode = 1;
})();
