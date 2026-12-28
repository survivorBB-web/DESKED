// Schaltet den echten zweiten Bildschirm mit einer übervollen Größenliste ein (gemeldet am 2026-12-28: „Windows hat den zweiten Bildschirm nicht eingeschaltet“).
// DESKED vorher mit --remote-debugging-port=9333 starten, dann: electron\electron.exe test\erweitern.js. Der Monitor flackert dabei.
const { app, screen } = require('electron');
const fs = require('node:fs');
const XML = 'C:\\VirtualDisplayDriver\\vdd_settings.xml', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0, n = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'FEHLER', name, info); };
app.setPath('userData', fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'zb-erw-')));

app.whenReady().then(async () => {
  const before = fs.readFileSync(XML, 'utf8');
  const target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result.result.value); };
  const host = (expression) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  const second = () => screen.getAllDisplays().find((d) => /VDD/i.test(d.label));
  const size = () => { const d = second(); return d ? `${Math.round(d.size.width * d.scaleFactor / 8) * 8}x${Math.round(d.size.height * d.scaleFactor / 8) * 8}` : 'kein Bildschirm'; };
  const extend = async (w, h) => { const t = Date.now(), r = await host(`pc.mode('extend', { w: ${w}, h: ${h}, scale: 100 })`); await sleep(500); return { ok: r.mode === 'extend' && size() === `${w}x${h}`, info: `${r.error || size()}, ${Date.now() - t} ms, ${fs.readFileSync(XML, 'utf8').match(/<resolution>/g).length} Größen` }; };
  try {
    if (second()) throw new Error('Der zweite Bildschirm ist schon an.');
    const full = Array.from({ length: 12 }, (_, i) => `<resolution><width>${1008 + 8 * i}</width><height>704</height><refresh_rate>60</refresh_rate></resolution>`).join('');
    fs.writeFileSync(XML, before.replace('</resolutions>', full + '</resolutions>'));
    let r = await extend(1096, 704); check('Volle Liste, Größe steht schon drin', r.ok, r.info);
    for (const [w, h] of [[2360, 1640], [1768, 1184], [1240, 808]]) { r = await extend(w, h); check(`Wechsel auf ${w}x${h}`, r.ok, r.info); }
    r = await extend(1768, 1184); check('Zurück zur vorigen Größe', r.ok, r.info);
  } catch (e) { check('Durchlauf', false, e.stack); }
  await host("pc.mode('mirror')"); await sleep(1000);
  check('Zurück zu Spiegeln, zweiter Bildschirm weg', !second());
  fs.writeFileSync(XML, before);
  console.log(bad ? `${bad} FEHLER` : 'ALLES OK');
  app.exit(bad ? 1 : 0);
});
