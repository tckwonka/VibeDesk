// Prueft das Schreibprogramm ueber bridge.js, so wie es die App bedient. BROWSER=webkit wie in test.js, OUT=Ordner legt die Dateien ab.
const engine = require('playwright')[process.env.BROWSER || 'chromium'], fs = require('fs'), path = require('path'), assert = require('assert');
const web = path.join(__dirname, '..', 'Web');
(async () => {
  const browser = await engine.launch(), page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  page.on('pageerror', (e) => { console.log('FAIL Seitenfehler', e.message); process.exitCode = 1; });
  page.setDefaultTimeout(5000);
  const posts = []; page.on('console', (m) => m.text().startsWith('POST') && posts.push(JSON.parse(m.text().slice(4))));
  await page.addInitScript("window.webkit={messageHandlers:{vd:{postMessage(){}},vdFull:{postMessage(){}},vdOffice:{postMessage:m=>console.log('POST'+JSON.stringify(m))}}}");
  for (const f of ['bridge.js', 'page.js']) await page.addInitScript({ path: path.join(web, f) });
  const call = (f, a) => page.evaluate(([f, a]) => VD[f](a), [f, a]);
  const click = async (x, y, o = {}) => { await call('pointer', { t: 'move', x, y, m: 0 }); const d = await call('pointer', { t: 'down', x, y, b: 0, n: 1, m: 0, ...o }); return { ...d, ...await call('pointer', { t: 'up', x, y, b: 0, n: 1, m: 0, ...o }) }; };
  const type = async (s) => { for (const c of s) await call('key', { k: c, c: '', x: c, m: 0 }); };
  const press = (k, m = 0) => call('key', { k, c: k, m });
  const button = async (title) => { const b = await page.locator(`[title="${title}"]`).boundingBox(); await click(b.x + b.width / 2, b.y + b.height / 2); };
  const item = async (text) => { const b = await page.locator('.pop.open button', { hasText: text }).first().boundingBox(); await click(b.x + 5, b.y + b.height / 2); };
  const html = () => page.evaluate(() => document.getElementById('doc').innerHTML), text = () => page.evaluate(() => Office.text());
  const save = async (name) => { const b = await page.evaluate(() => Office.save()); if (process.env.OUT) fs.writeFileSync(path.join(process.env.OUT, name), Buffer.from(b, 'base64')); return b; };
  let failed = 0, n = 0; const only = process.argv[2];
  const t = async (name, fn) => {
    if (only && !name.includes(only)) return;
    n++; await page.goto('file://' + path.join(web, 'writer.html')); posts.length = 0;
    try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n   ', e.message.split('\n').slice(0, 12).join('\n    ')); }
  };
  await t('Tippen und Absaetze', async () => {
    await type('Grüße'); await press('Enter'); await type('zwei'); assert.match(await html(), /^<p>Grüße<\/p><p>zwei<\/p>$/);
    assert(posts.some((p) => p.dirty)); const s = await call('state'); assert(s.caret, JSON.stringify(s));
  });
  await t('Leiste behaelt Markierung: Fett, Farbe, Groesse', async () => {
    await type('Hallo Welt'); await press('ArrowLeft', 4 | 1); await button('Fett'); await button('Textfarbe'); { const b = await page.locator('.pop.open button').nth(2).boundingBox(); await click(b.x + 9, b.y + 9); }
    await button('Schriftgröße'); await item('24');
    const r = await page.evaluate(() => { const w = document.createTreeWalker(doc, 4); while (w.nextNode()) if (w.currentNode.data.includes('Welt')) { const c = getComputedStyle(w.currentNode.parentElement); return [+c.fontWeight >= 600, c.color, c.fontSize]; } });
    assert.deepEqual(r, [true, 'rgb(192, 57, 43)', '32px']); assert.equal((await call('copy')).text, 'Welt');
  });
  await t('Kuerzel, Ueberschrift, danach normaler Text', async () => {
    await press('1', 8 | 4); await type('Titel'); await press('Enter'); await press('b', 8); await type('fett'); await press('b', 8); await type(' normal');
    assert.match(await html(), /^<h1>Titel<\/h1><p><(b|strong)>fett<\/(b|strong)>.?(&nbsp;| )?normal<\/p>$/);
  });
  await t('Liste mit Einrueckung', async () => {
    await button('Aufzählung'); await type('eins'); await press('Enter'); await press('Tab'); await type('innen'); await press('Enter'); await press('Tab', 1); await type('zwei');
    const r = await page.evaluate(() => [doc.querySelectorAll('li').length, doc.querySelectorAll('ul ul li').length]); assert.deepEqual(r, [3, 1], await html());
  });
  await t('Tabelle: anlegen, Tab, Zeile und Spalte, rueckgaengig', async () => {
    await button('Tabelle'); await item('Tabelle 2 × 2'); await type('a'); await press('Tab'); await type('b'); await press('Tab'); await type('c'); await press('Tab'); await type('d');
    assert.deepEqual(await page.evaluate(() => Array.from(doc.querySelectorAll('td'), (c) => c.innerText.trim())), ['a', 'b', 'c', 'd']);
    await press('Tab'); await type('e'); assert.equal(await page.evaluate(() => doc.querySelector('table').rows.length), 3, await html());
    await button('Tabelle'); await item('Spalte rechts'); assert.equal(await page.evaluate(() => doc.querySelector('table').rows[0].cells.length), 3);
    await button('Rückgängig'); assert.equal(await page.evaluate(() => doc.querySelector('table').rows[0].cells.length), 2);
    assert.equal(await page.evaluate(() => doc.querySelectorAll('table').length), 1);
  });
  await t('Suchen und alles ersetzen', async () => {
    await type('Auto und auto'); await press('f', 8); await type('auto'); await press('Enter'); assert.match(await page.locator('#found').innerText(), /2 Treffer/);
    const b = await page.locator('#with').boundingBox(); await click(b.x + 20, b.y + 10); await type('Rad'); const a = await page.locator('[data-f=all]').boundingBox(); await click(a.x + 10, a.y + 10);
    assert.equal((await text()).trim(), 'Rad und Rad');
  });
  await t('Eigene Kopie behaelt Format, fremder Text nicht', async () => {
    await press('b', 8); await type('fett'); await press('a', 8); const c = await call('copy'); await press('ArrowRight'); await press('Enter'); await call('paste', c.text);
    assert.equal(await page.evaluate(() => doc.innerText.match(/fett/g).length), 2);
    await press('Enter'); await call('paste', '<img src=x onerror=alert(1)>\nzweite'); assert.equal(await page.evaluate(() => doc.querySelectorAll('img').length), 0); assert.match(await text(), /<img src=x/);
  });
  await t('Bild einfuegen und Link', async () => {
    await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 30, 40); window.pic64 = c.toDataURL().split(',')[1]; });
    await button('Bild einfügen'); assert(posts.some((p) => p.ask === 'image')); await page.evaluate(() => Office.picture('b.png', 'image/png', pic64)); assert.equal(await page.evaluate(() => doc.querySelectorAll('img').length), 1); await press('Enter'); await page.evaluate(() => Office.link('example.org'));
    assert.match(await html(), /href="https:\/\/example.org\/?"/); await page.evaluate(() => Office.link('javascript:alert(1)')); { const h = await page.evaluate(async () => { await Office.load(await Office.save()); return doc.querySelectorAll('img').length; }); assert.equal(h, 1); } assert.doesNotMatch(await html(), /javascript/);
  });
  await t('Word: sichern und wieder oeffnen', async () => {
    await page.evaluate(() => { doc.innerHTML = '<h1>Bericht &amp; "Test"</h1><p>Text <b>fett</b> <i>kursiv</i> <u>unter</u> <s>weg</s> <span style="color:#c0392b;font-size:32px;font-family:Georgia">groß</span> <a href="https://example.org/a?b=1&amp;c=2">Link</a></p><p style="text-align:center">Mitte<br>zweite Zeile</p><ul><li>eins<ul><li>innen</li></ul></li><li>zwei</li></ul><ol><li>erst</li></ol><table><tbody><tr><td colspan="2">oben</td></tr><tr><td style="background-color:#ffff00">l</td><td>r</td></tr></tbody></table><p>x<sup>2</sup></p><hr><p>Seite 2</p><p><br></p>'; });
    const b = await save('writer.docx'), r = await page.evaluate(async (b) => { const r = await Office.load(b); return [r.lost, doc.innerHTML]; }, b);
    assert.deepEqual(r[0], []);
    for (const p of [/^<h1>Bericht &amp; "Test"<\/h1>/, /<b>fett<\/b>/, /<i>kursiv<\/i>/, /<u>unter<\/u>/, /<s>weg<\/s>/, /color: rgb\(192, 57, 43\)[^>]*font-size: 32px[^>]*Georgia[^>]*>groß/, /<a href="https:\/\/example.org\/a\?b=1&amp;c=2">Link<\/a>/, /text-align: center;?">Mitte<br>zweite Zeile/, /<ul><li>eins<ul><li>innen<\/li><\/ul><\/li><li>zwei<\/li><\/ul><ol><li>erst<\/li><\/ol>/, /colspan="2"/, /background-color: rgb\(255, 255, 0\)/, /<sup>2<\/sup>/, /<hr><p>Seite 2<\/p>/]) assert.match(r[1], p);
    // Zweimal sichern darf nichts mehr aendern
    const again = await page.evaluate(async () => { const a = doc.innerHTML; await Office.load(await Office.save()); return [a, doc.innerHTML]; }); assert.equal(again[0], again[1]);
  });
  await t('Kopf- und Fusszeile, Seitenumbruch', async () => {
    await type('Text'); await button('Seite'); await item('Seitenzahl'); assert.deepEqual(await page.evaluate(() => Office.frame().foot), ['', 'Seite [Seite] von [Seiten]', '']); assert(posts.some((p) => p.dirty));
    await page.evaluate(() => Office.setFrame('head', 'Muster & Co | | 24.12.2026')); await page.evaluate(() => Office.setFrame('foot', 'Vertraulich | [Seite]/[Seiten]')); assert.deepEqual(await page.evaluate(() => Office.frame()), { head: ['Muster & Co', '', '24.12.2026'], foot: ['Vertraulich', '[Seite]/[Seiten]', ''] });
    if (process.env.OUT) await page.screenshot({ path: path.join(process.env.OUT, 'frame.png') }); const h = await page.locator('#head').boundingBox(); await click(h.x + 20, h.y + 6); assert(posts.some((p) => p.ask === 'head' && p.text === 'Muster & Co |  | 24.12.2026'));
    await page.evaluate(() => Office.focus()); await press('Enter', 8); await type('zwei'); assert.equal(await page.evaluate(() => doc.querySelectorAll('hr').length), 1, await html());
    const b = await save('frame.docx'), r = await page.evaluate(async (b) => { const l = await Office.load(b); return [l.lost, Office.frame()]; }, b); assert.deepEqual(r, [[], { head: ['Muster & Co', '', '24.12.2026'], foot: ['Vertraulich', '[Seite]/[Seiten]', ''] }]);
    await button('Seite'); await item('Seitenzahl'); assert.deepEqual(await page.evaluate(() => Office.frame().foot), ['Vertraulich', '', '']);
  });
  await t('Rechtschreibung: unterstreichen, vorschlagen, lernen', async () => {
    const answer = async () => { await page.waitForTimeout(600); const p = posts.filter((p) => p.ask === 'spell').at(-1); posts.length = 0; if (p) await page.evaluate((w) => Office.spelled(w, w.filter((x) => /Wlet|Fehhler/.test(x))), p.words); return p?.words; };
    await page.evaluate(() => Office.spelling(true)); await type('Hallo Wlet und noch Fehhler'); assert.deepEqual(await answer(), ['Hallo', 'Wlet', 'und', 'noch', 'Fehhler']);
    assert.deepEqual(await page.evaluate(() => Office.wrong()), ['Wlet']); await type(' A4 USB'); await page.waitForTimeout(600); assert.deepEqual(await page.evaluate(() => Office.wrong()), ['Wlet', 'Fehhler']);
    assert.equal(await html(), '<p>Hallo Wlet und noch Fehhler A4 USB</p>'); if (process.env.OUT) await page.screenshot({ path: path.join(process.env.OUT, 'spell.png'), clip: { x: 150, y: 50, width: 800, height: 160 } });
    const b = await page.evaluate(() => { const r = [...CSS.highlights.get('spell')][0].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await page.evaluate(([x, y]) => doc.dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, cancelable: true })), b);
    assert(posts.some((p) => p.menu && p.text === 'Wlet')); await page.evaluate(() => Office.replaceWord('Welt')); assert.match(await text(), /^Hallo Welt und/); await page.evaluate(() => Office.learned('Fehhler')); assert.deepEqual(await page.evaluate(() => Office.wrong()), []);
    await button('Rückgängig'); assert.match(await text(), /^Hallo Wlet/); await page.evaluate(() => Office.spelling(false)); assert.equal(await page.evaluate(() => CSS.highlights.has('spell')), false);
  });
  await t('Beschaedigte und falsche Dateien', async () => {
    for (const b of ['AAAA', Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'latin1').toString('base64')]) assert(await page.evaluate((b) => Office.load(b).then(() => false, (e) => e.message.length > 5), b));
  });
  if (process.env.FREMD) await t('Datei aus anderem Programm', async () => { const r = await page.evaluate(async (b) => { const r = await Office.load(b); return [r.lost, doc.innerHTML]; }, fs.readFileSync(process.env.FREMD).toString('base64')); console.log(r[0], r[1].slice(0, 2500)); });
  await t('Strg+Pos1 und Strg+Ende springen an die Raender des Dokuments', async () => {
    for (const m of [2, 8]) {
      await page.evaluate(() => { doc.innerHTML = '<h1>Titel</h1><ul><li>eins</li></ul><table><tr><td>a</td><td>b</td></tr></table><p>Schluss</p>'; doc.focus(); getSelection().collapse(doc.firstElementChild.firstChild, 2); });
      await press('End', m); await type('!'); assert.equal(await page.evaluate(() => doc.lastElementChild.textContent), 'Schluss!');
      await press('Home', m); await type('>'); assert.equal(await page.evaluate(() => doc.firstElementChild.textContent), '>Titel');
      await press('End', m | 1); assert.match((await call('copy')).text, /^Titel[^]*Schluss!$/);
    }
  });
  await t('Leiste passt im Fenster in eine Zeile, jeder Knopf zeigt etwas', async () => {
    await page.setViewportSize({ width: 960, height: 746 });
    const r = await page.evaluate(() => ({ h: document.getElementById('bar').offsetHeight, leer: [...document.querySelectorAll('#bar > button, #bar > .has > button')].filter((b) => !b.textContent.trim() && !b.querySelector('path')?.getBBox().width).map((b) => b.title) }));
    await page.setViewportSize({ width: 1100, height: 760 }); assert.deepEqual(r.leer, []); assert(r.h < 45, `Höhe ${r.h}`);
  });
  await t('Schmales Fenster: nichts ragt heraus, beim Drucken bleibt es A4', async () => {
    await page.setViewportSize({ width: 402, height: 560 });
    await type('Ein langer Satz, der im schmalen Fenster umbrechen muss, statt rechts zu verschwinden.');
    const r = await page.evaluate(() => { const g = document.createRange(); g.selectNodeContents(doc); return [document.getElementById('desk').scrollWidth <= innerWidth, g.getBoundingClientRect().right <= innerWidth]; });
    // Ein Bild darf beim Sichern im schmalen Fenster nicht schrumpfen
    const size = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 500; c.height = 250; doc.innerHTML = `<p><img src="${c.toDataURL()}"></p>`; await doc.querySelector('img').decode(); const seen = doc.querySelector('img').offsetWidth; await Office.load(await Office.save()); const i = doc.querySelector('img'); await i.decode(); doc.classList.add('a4'); const w = i.offsetWidth; doc.classList.remove('a4'); return [seen < 400, Math.round(w)]; });
    await page.setViewportSize({ width: 1100, height: 760 }); assert.deepEqual(r, [true, true]); assert.deepEqual(size, [true, 500]);
  });
  await t('Tempo: langes Dokument', async () => {
    await page.evaluate(() => { doc.innerHTML = Array.from({ length: 3000 }, (_, i) => `<p>Absatz ${i} mit etwas <b>fettem</b> Text, damit die Zeile gefüllt ist und umbricht.</p>`).join(''); });
    const t0 = Date.now(), b = await page.evaluate(() => Office.save()), t1 = Date.now(); await page.evaluate((b) => Office.load(b), b); const t2 = Date.now();
    await press('End', 8); const a = Date.now(); await type('abcdefghij'); console.log(`  Sichern ${t1 - t0} ms, Öffnen ${t2 - t1} ms, Taste ${(Date.now() - a) / 10} ms`); assert(t1 - t0 < 8000 && t2 - t1 < 8000);
  });
  if (process.env.OUT) for (const [w, h] of [[960, 746], [402, 560]]) { await page.setViewportSize({ width: w, height: h }); await page.goto('file://' + path.join(web, 'writer.html')); await type('Bild'); await page.screenshot({ path: path.join(process.env.OUT, `writer-${w}.png`) }); }
  await browser.close(); console.log(`${n - failed} von ${n} bestanden`); if (failed) process.exitCode = 1;
})();
