// Spielt ein ganzes Update am gepackten Programm durch, mit einem nachgestellten GitHub auf diesem PC. Vorher build.ps1 ausführen, dann:
// node test/updaten.js <Ordner mit DESKED.exe> [Bilderordner]    Verändert den Ordner, danach ist er nur noch zum Testen gut. Die Fenster bleiben außerhalb des Bildschirms.
const { execFileSync, spawn } = require('node:child_process'), { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const [dir, pics] = process.argv.slice(2).map((p) => path.resolve(p)), app = path.join(dir, 'resources', 'app'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desked-updaten-')), data = path.join(tmp, 'daten');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const edit = (file, ...pairs) => { let s = fs.readFileSync(file, 'utf8'); for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${file}: ${a} fehlt`); s = s.replaceAll(a, b); } fs.writeFileSync(file, s); };
const VERSION = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version, news = JSON.parse(fs.readFileSync(path.join(app, 'docs', 'version.json'), 'utf8')).notes;
let bad = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'FEHLER', name, info); };
const until = async (fn, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn().catch(() => false)) return true; return false; };

let ws, id = 0;
const waiting = new Map();
async function join() {
  const t = (await (await fetch('http://127.0.0.1:9334/json')).json()).find((x) => x.type === 'page');
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
  return true;
}
const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const click = async (find) => {
  const { x, y } = await run(`(() => { const r = ${find}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const shot = async (name) => { if (pics) { await run("document.getElementById('pin').textContent = '··· ···'; document.getElementById('qr').style.visibility = 'hidden'; 0"); await sleep(250); fs.writeFileSync(path.join(pics, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64')); } };
const note = () => run("document.getElementById('update-note').textContent");

(async () => {
  edit(path.join(app, 'main.js'), ["title: 'DESKED', icon", "title: 'DESKED TEST', x: -3000, y: 0, skipTaskbar: true, focusable: false, icon"]);
  const zip = path.join(tmp, 'app.zip');
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', path.dirname(app), 'app']);
  const bytes = fs.readFileSync(zip), sha = createHash('sha256').update(bytes).digest('hex');
  let digest = '0'.repeat(64), broken = true;
  const server = http.createServer((q, a) => {
    if (q.url !== '/latest') return a.end(bytes);
    if (broken) { a.statusCode = 500; return a.end(); }
    a.end(JSON.stringify({ tag_name: 'v' + VERSION, body: news.map((n) => '- ' + n).join('\r\n') + '\r\n\r\nAnleitung', assets: [{ name: 'DESKED-App-41.3.0.zip', digest: 'sha256:' + digest, browser_download_url: `http://127.0.0.1:${server.address().port}/files/app.zip` }] }));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const here = `http://127.0.0.1:${server.address().port}/`;
  edit(path.join(app, 'package.json'), [VERSION, '1.0.0']);
  edit(path.join(app, 'update.js'), ['https://api.github.com/repos/survivorBB-web/DESKED/releases/latest', here + 'latest'], ['https://github.com/survivorBB-web/DESKED/releases/download/', here + 'files/']);
  fs.writeFileSync(path.join(app, 'alt.txt'), 'nur in der alten Version');
  fs.mkdirSync(path.join(data, 'sounds'), { recursive: true });
  fs.writeFileSync(path.join(data, 'schluessel.txt'), randomBytes(16).toString('base64url')); // sonst legt der erste Start ein Symbol auf den Desktop
  fs.writeFileSync(path.join(data, 'sounds', 'bleibt.mp3'), 'x');
  spawn(path.join(dir, 'DESKED.exe'), ['--user-data-dir=' + data, '--remote-debugging-port=9334', '--disable-backgrounding-occluded-windows'], { detached: true, stdio: 'ignore' }).unref();
  try {
    check('Alte Version startet', await until(join) && await until(() => run("version === '1.0.0'")));
    check('  beim ersten Start keine Meldung über ein Update', await run("document.body.dataset.view === ''"));
    await click("document.getElementById('updates')");
    check('Ohne Antwort von GitHub steht das da', await until(async () => /nicht geklappt/.test(await note())), await note());
    broken = false;
    await run("document.getElementById('back').click(); 0"); await run('lookForUpdate()');
    check('Neue Version: rote 1 am Knopf', await run("document.querySelector('#updates b')?.textContent === '1'"));
    await shot('update-1-rote-1');
    await click("document.getElementById('updates')");
    check('  Neuerungen stehen da', await run("document.querySelectorAll('#news li').length") === news.length && (await note()).includes(VERSION), await note());
    await shot('update-2-neuerungen');
    await click("document.getElementById('update-go')");
    check('Falsche Prüfsumme: nichts ändert sich', await until(async () => /läuft unverändert weiter/.test(await note())) && fs.existsSync(path.join(app, 'alt.txt')), await note());
    digest = sha; await run('lookForUpdate()');
    await click("document.getElementById('update-go')");
    const t = Date.now();
    await sleep(1500);
    check('Ein Klick aktualisiert und startet neu', await until(async () => { await join(); return run(`version === '${VERSION}'`); }, 40000), `nach ${((Date.now() - t) / 1000).toFixed(1)} s`);
    check('  meldet den Erfolg mit Neuerungen', await until(async () => /^Update erfolgreich/.test(await note()) && await run("document.body.dataset.view === 'update'")), await note());
    await shot('update-3-erfolgreich');
    check('  alte Dateien und Reste sind weg', await until(async () => !['alt.txt', '../app.alt', '../app.neu'].some((f) => fs.existsSync(path.join(app, f))) && !fs.existsSync(path.join(data, 'update'))));
    check('  Schlüssel und Sounds sind noch da', fs.existsSync(path.join(data, 'schluessel.txt')) && await until(() => run("sounds.includes('bleibt.mp3')")));
    await cdp('Page.reload'); await sleep(1500);
    check('  beim nächsten Start ist alles wie immer', await run("document.body.dataset.view === ''"));
  } finally {
    if (await join().catch(() => false)) { cdp('Browser.close'); await sleep(1500); }
    server.close();
    await sleep(500); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  console.log(bad ? `${bad} FEHLER` : 'ALLES OK');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FEHLER', e.stack); process.exit(1); });
