// Bedient das Soundboard wie ein Mensch: am PC-Fenster mit der Maus, am Gerät mit dem Finger. Lädt einen Sound von MyInstants, braucht also Internet.
// DESKED mit eigenem Datenordner und --remote-debugging-port=9333 starten, dann: electron\electron.exe test\brett.js <Datenordner>
// Am PC-Lautsprecher bleibt es still. Der gelöschte Testsound liegt danach im Papierkorb von Windows.
require('./still.js');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'zb-brett-')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0, n = 0, shots = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'FEHLER', name, ok ? '' : info); };
const [data, pictures = os.tmpdir()] = process.argv.slice(2), dir = path.join(data, 'sounds');
const until = async (test, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await test().catch(() => false)) return true; return false; };

app.on('window-all-closed', () => {}); // das nachgestellte iPhone schließt vor dem Ende
app.whenReady().then(async () => {
  const connect = async () => {
    const target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'), ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
    await new Promise((r) => { ws.onopen = r; });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
    return (method, params = {}) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  };
  const cdp = await connect();
  // Gleiche Handgriffe für beide Seiten. raw: schickt Eingaben an die Seite, finger: tippen statt klicken.
  const hands = (raw, js, finger) => {
    const at = (find) => js(`(() => { const e = ${find}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
    const point = (type, x, y) => (finger ? raw('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
      : raw('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[type], x, y, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1 }));
    const click = async (find) => { const { x, y } = await at(find); await point('down', x, y); await sleep(40); await point('up', x, y); await sleep(200); };
    // side: -1 landet links vom Ziel, 1 rechts davon
    const drag = async (find, to, side = -1, during) => {
      const a = await at(find); await point('down', a.x, a.y); await sleep(finger ? 350 : 40);
      let now = a;
      for (let round = 0, calm = 0; round < 120 && calm < 3; round++) { // wie ein Mensch nachführen: am Rand warten, bis das Ziel hereinrollt, dann darauf zeigen
        const b = await js(`(() => { const r = (${to}).getBoundingClientRect(), l = ${finger ? "$('pads')" : "document.querySelector('.shelf-list')"}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 30), w: r.width, top: Math.max(l.top, 0) + 8, end: Math.min(l.bottom, innerHeight) - 8 }; })()`);
        const seen = b.y > b.top + 50 && b.y < b.end - 50, end = { x: b.x + side * b.w * .3, y: Math.max(b.top, Math.min(b.end, b.y)) };
        if (seen && calm && Math.hypot(end.x - now.x, end.y - now.y) > 40) break; // das Ziel ist der Lücke ausgewichen
        for (let i = 1; i <= 6; i++) { await point('move', now.x + (end.x - now.x) * i / 6, now.y + (end.y - now.y) * i / 6); await sleep(16); }
        now = end; calm = seen || round > 60 ? calm + 1 : 0; await sleep(80);
      }
      if (during) await during();
      await point('up', now.x, now.y); await sleep(250);
    };
    return { click, drag, at, point, type: async (text) => { await raw('Input.insertText', { text }); await sleep(50); } };
  };
  const run = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expression + ' ' + r.exceptionDetails.exception?.description); return r.result.value; };
  const key = async (raw, k, code) => { for (const type of ['keyDown', 'keyUp']) await raw('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, text: k === 'Enter' && type === 'keyDown' ? '\r' : undefined }); await sleep(200); };
  const save = (name, png) => fs.writeFileSync(path.join(pictures, `brett-${String(++shots).padStart(2, '0')}-${name}.png`), png);
  const shot = async (name) => save(name, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
  const by = (cls, text) => `[...document.querySelectorAll('#shelf ${cls}')].find((e) => e.offsetParent && e.textContent.trim() === ${JSON.stringify(text)})`;
  const snd = (name) => by('.snd', name), group = (name) => `[...document.querySelectorAll('.shelf-group')].find((e) => (e.querySelector('input')?.value || e.querySelector('h3')?.textContent) === ${JSON.stringify(name)})`;
  const order = () => run("shelf.map((g) => (g.name || '-') + ':' + g.items.filter((i) => /^zz /.test(i)).map((i) => i[3]).join('')).join(' ')");
  const is = async (name, want, js = order) => check(name, await until(async () => await js() === want), await js().catch(String));

  // Fünf stille Testsounds, nur sie liegen auf dem Brett
  for (const f of fs.readdirSync(dir)) if (/^zz |^vine boom sound/i.test(f)) fs.rmSync(path.join(dir, f));
  const wav = Buffer.alloc(44 + 48000 * 4); wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (const c of 'abcde') fs.writeFileSync(path.join(dir, `zz ${c}.wav`), wav);
  const home = await run("({ ears: board.state.ears, again: board.state.again, on: board.state.on })");
  await run("(async () => { await board.mix(false); board.volume('ears', 0); board.restart(false); await pc.sounds([]); await loadSounds(); show('sound'); })()");
  await is('Neue Dateien stehen ohne Kategorie da', '-:abcde');

  await sleep(800); // DESKED bemerkt die neuen Dateien auch von selbst
  const pc = hands(cdp, run, false);
  await shot('pc-abspielen');
  // ---- Tippen: stoppt oder startet neu ----
  const since = "[...document.querySelectorAll('.snd[aria-pressed=true]')].length";
  await pc.click(snd('zz a'));
  check('PC: Klick spielt', await until(() => run(`${since} === 1`)));
  await pc.click(snd('zz a'));
  check('  „Tippen stoppt“: zweiter Klick beendet', await until(() => run(`${since} === 0 && board.state.playing.length === 0`)));
  await pc.click(by('button', 'Tippen startet neu'));
  await run("window.starts = 0; { const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.starts++; return s.apply(this, a); }; } 0");
  await pc.click(snd('zz a')); await until(() => run('starts === 1')); await pc.click(snd('zz a'));
  check('  „Tippen startet neu“: zweiter Klick beginnt von vorn, läuft nur einmal', await until(() => run(`starts === 2 && ${since} === 1 && board.state.playing.length === 1`)), await run('starts'));
  await pc.click(snd('zz b'));
  check('  ein anderer Sound löst den laufenden ab', await until(() => run("board.state.playing.join() === 'zz b.wav'")), await run('board.state.playing.join()'));
  await pc.click(by('button', 'Tippen stoppt')); await pc.click(snd('zz a'));
  check('  „Tippen stoppt“: verschiedene Sounds laufen weiter zugleich', await until(() => run('board.state.playing.length === 2')));
  await run('board.restart(true); board.hush()');

  // ---- Bearbeiten am PC ----
  await pc.click(by('button', 'Bearbeiten'));
  await pc.click(by('button', 'Neue Kategorie')); await pc.type('Memes'); await key(cdp, 'Enter', 13);
  await is('PC: Neue Kategorie mit Namen', 'Memes: -:abcde');
  check('  Vorleser nennt den neuen Namen', await run(`${group('Memes')}.getAttribute('aria-label') === 'Memes' && !!${group('Memes')}.querySelector('[aria-label="Kategorie Memes entfernen"]')`));
  await pc.drag(snd('zz d'), group('Memes') + ".querySelector('.shelf-items')", -1, () => shot('pc-ziehen'));
  await is('  Ziehen in die leere Kategorie', 'Memes:d -:abce');
  await pc.drag(snd('zz b'), snd('zz d'), -1);
  await is('  Ziehen vor einen anderen Sound', 'Memes:bd -:ace');
  await pc.drag(snd('zz b'), snd('zz d'), 1);
  await is('  Ziehen hinter einen anderen Sound', 'Memes:db -:ace');
  { const a = await pc.at(snd('zz a')), b = await pc.at(snd('zz d')); await pc.point('down', a.x, a.y); for (const t of [.3, .6, 1]) { await pc.point('move', a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); await sleep(60); } await key(cdp, 'Escape', 27); await pc.point('up', b.x, b.y); await sleep(200); }
  await is('  Escape bricht das Ziehen ab', 'Memes:db -:ace');
  await pc.click(snd('zz a')); await pc.click(snd('zz c')); await shot('pc-auswahl');
  check('  Anklicken wählt aus und spielt den letzten ab, nicht beide', await until(() => run("document.querySelector('.shelf-tray b').textContent === '2 gewählt' && board.state.playing.join() === 'zz c.wav'")), await run('board.state.playing.join()'));
  await pc.click(snd('zz c')); check('  Noch einmal klicken: abgewählt und still', await until(() => run("document.querySelector('.shelf-tray b').textContent === '1 gewählt' && !board.state.playing.length")));
  await pc.click(snd('zz c')); await run('board.hush(); 0'); await pc.click(snd('zz c')); await sleep(300);
  check('  Abwählen startet einen beendeten Sound nicht neu', await run('!board.state.playing.length'));
  await run("board.toggle('zz e.wav').then(() => 0)"); await pc.click(snd('zz c'));
  check('  Anhören beendet keinen Sound, den andere gerade hören', await until(() => run("board.state.playing.join() === 'zz e.wav,zz c.wav'")), await run('board.state.playing.join()'));
  await run('board.hush(); 0'); await run("board.toggle('zz c.wav').then(() => 0)"); await pc.click(snd('zz c')); await pc.click(snd('zz c')); await sleep(200);
  check('  auch nicht, wenn es derselbe ist', await run("board.state.playing.join() === 'zz c.wav'"), await run('board.state.playing.join()'));
  await run('board.hush(); 0');
  await pc.drag(snd('zz c'), snd('zz b'), 1);
  await is('  Zwei gewählte zusammen ziehen', 'Memes:dbac -:e');
  const choose = (js, text) => js(`(() => { const s = document.querySelector('.shelf-tray select'); s.value = [...s.options].find((o) => o.text === ${JSON.stringify(text)}).value; s.dispatchEvent(new Event('change')); })()`);
  await pc.click(snd('zz e')); await choose(run, 'Memes');
  await is('  Per Knopf in eine Kategorie', 'Memes:dbace -:');
  check('  Auswahl ist danach leer', await run("document.querySelector('.shelf-tray').hidden"));
  await pc.click(snd('zz e')); await choose(run, 'Neue Kategorie');
  check('  „Neue Kategorie“ im Auswahlfeld öffnet gleich den Namen', await run("document.activeElement.matches('.shelf-group input') && document.activeElement.value === 'Neue Kategorie'"));
  await pc.type('Kurz'); await run('loadSounds({ do: "new", group: "zwischen", name: "Dazwischen" })'); await key(cdp, 'Enter', 13);
  await is('  Getippter Name übersteht eine Änderung vom Gerät', 'Memes:dbac Kurz:e Dazwischen: -:');
  await run(`${snd('zz b')}.focus()`); await key(cdp, 'ArrowRight', 39); await key(cdp, 'ArrowRight', 39);
  await is('  Pfeiltasten verschieben, der Sound behält die Tastatur', 'Memes:dacb Kurz:e Dazwischen: -:');
  await key(cdp, 'ArrowLeft', 37); await key(cdp, 'ArrowLeft', 37);
  fs.chmodSync(path.join(data, 'soundboard.json'), 0o444);
  await pc.drag(snd('zz e'), snd('zz d'), -1);
  check('  Lässt sich die Ordnung nicht speichern, steht das da und die Anzeige geht zurück', await until(() => run(`/nicht speichern/.test($('sound-note').textContent) && !!${group('Kurz')}.querySelector('.snd')`)), await run("$('sound-note').textContent"));
  fs.chmodSync(path.join(data, 'soundboard.json'), 0o666);
  await run('(async () => { await loadSounds({ do: "off", group: "zwischen" }); await loadSounds({ do: "move", ids: ["zz e.wav"], group: shelf[0].id, before: null }); await loadSounds({ do: "off", group: shelf[1].id }); })()');
  await is('  Danach geht alles weiter', 'Memes:dbace -:');

  // ---- MyInstants ----
  await pc.click(by('button', 'MyInstants'));
  check('MyInstants: beliebte Sounds erscheinen', await until(() => run("document.querySelectorAll('.shelf-hits li').length > 10"), 20000), await run("document.querySelector('.shelf-note').textContent"));
  const files = "[...document.querySelectorAll('.shelf-hits .shelf-try')].map((e) => e.dataset.id)", page1 = await run(files);
  await pc.click(by('button', 'Neue Sounds'));
  check('  „Neue Sounds“ zeigt andere', await until(async () => { const now = await run(files); return now.length > 10 && now.filter((f) => page1.includes(f)).length < 3; }, 20000));
  await run("window.netz = find; find = (text, page) => (page > 1 ? Promise.resolve({ t: 'found', text, page, items: [] }) : netz(text, page)); 0");
  await pc.click(by('button', 'Neue Sounds'));
  check('  am Ende geht es von vorn los und das steht da', await until(() => run("document.querySelectorAll('.shelf-hits li').length > 10 && /von vorn/.test(document.querySelector('.shelf-note').textContent)"), 20000), await run("document.querySelector('.shelf-note').textContent"));
  await run('find = netz; 0');
  await run('board.restart(true); 0');
  await pc.click("document.querySelectorAll('.shelf-try')[0]"); await until(() => run('board.state.playing.length === 1'), 15000);
  const before = await run('board.state.playing[0]');
  await pc.click("document.querySelectorAll('.shelf-try')[1]");
  check('  „Tippen startet neu“: auch beim Anhören löst der neue Sound den alten ab', await until(() => run(`board.state.playing.length === 1 && board.state.playing[0] !== ${JSON.stringify(before)}`), 15000));
  await run('board.hush(); board.restart(false); 0');
  await pc.click("document.querySelector('.shelf-form input')"); await pc.type('vine boom'); await key(cdp, 'Enter', 13);
  check('  Suche findet „vine boom“', await until(() => run("/vine boom/i.test(document.querySelector('.shelf-hits li')?.textContent) && !document.querySelector('.shelf-note').textContent"), 20000));
  await pc.click("document.querySelector('.shelf-try')");
  check('  Anhören spielt, ohne etwas zu speichern', await until(() => run('board.state.playing.length === 1'), 15000) && !fs.readdirSync(dir).some((f) => /^vine boom sound/i.test(f)));
  await run("{ const s = document.querySelector('.shelf-into select'); s.value = [...s.options].find((o) => o.text === 'Memes').value; s.dispatchEvent(new Event('change')); }");
  await shot('pc-myinstants');
  const title = await run("document.querySelector('.shelf-try span').textContent");
  await pc.click("document.querySelector('.shelf-hits li .shelf-btn')");
  check('  Hinzufügen speichert und zeigt „Ist drin“', await until(() => run("document.querySelector('.shelf-hits li .shelf-btn').textContent === 'Ist drin'"), 15000) && fs.readdirSync(dir).some((f) => f.startsWith(title)), title);
  check('  Tastatur bleibt auf dem Knopf', await run("document.activeElement.textContent === 'Ist drin'"));
  check('  landet in der gewählten Kategorie', await run(`shelf.find((g) => g.name === 'Memes').items.some((i) => i.startsWith(${JSON.stringify(title)}))`));
  await run('board.hush()');
  const got = () => fs.readdirSync(dir).filter((f) => f.startsWith(title)), first = await run("[...offers].find(([, name]) => name === document.querySelector('.shelf-try span').textContent)[0]");
  await run(`take(${JSON.stringify(first)}, '')`);
  check('  noch einmal hinzufügen macht kein Doppel', got().length === 1, got().join());
  fs.rmSync(path.join(dir, got()[0])); await run('loadSounds()');
  await pc.click(by('button', 'Fertig')); await pc.click(by('button', 'MyInstants'));
  check('  nach dem Löschen steht wieder „Hinzufügen“ da', await until(() => run("document.querySelector('.shelf-hits li .shelf-btn')?.textContent === 'Hinzufügen'"), 20000));
  await run(`(() => { const g = shelf.find((x) => x.name === 'Memes').id, f = ${JSON.stringify(first)}; return Promise.all([take(f, g), take(f, g)]); })()`);
  check('  PC und Gerät zugleich: nur eine Datei', got().length === 1, got().join());
  await pc.click("document.querySelector('.shelf-form input')"); await run("document.querySelector('.shelf-form input').value = ''; 0"); await pc.type('qzxwvkjhqq'); await key(cdp, 'Enter', 13);
  check('  ohne Treffer steht ein Hinweis da', await until(() => run("/^Nichts gefunden/.test(document.querySelector('.shelf-note').textContent)"), 20000));
  await run("window.netz = pc.find; 0");
  const refused = await run("Promise.all(['https://example.com/media/sounds/a.mp3', '/media/sounds/../../x.mp3', '//example.com/media/sounds/a.mp3', '/media/images/a.mp3', '/media/sounds/a.exe'].map((f) => pc.take(f, 'x').then((r) => !!r.error)))");
  check('  fremde Adressen werden abgelehnt', refused.every(Boolean), String(refused));
  await pc.click(by('button', 'Fertig'));
  await shot('pc-kategorie');

  // ---- Löschen und Kategorien ----
  await pc.click(snd('zz e')); await pc.click("document.querySelector('.shelf-tray .bad')");
  check('PC: Löschen nimmt den Sound vom Brett und aus dem Ordner', await until(async () => await order() === 'Memes:dbac -:' && !fs.existsSync(path.join(dir, 'zz e.wav'))), await order());
  await shot('pc-geloescht');
  await pc.click(by('button', 'Neue Kategorie')); await pc.type('Musik'); await key(cdp, 'Enter', 13);
  await pc.click(`${group('Musik')}.querySelector('.shelf-icon')`);
  await is('  Kategorie nach oben', 'Musik: Memes:dbac -:');

  // ---- Gerät ----
  const secret = fs.readFileSync(path.join(data, 'schluessel.txt'), 'utf8');
  await run("localStorage.removeItem('geraete'); Object.keys(known).forEach((k) => delete known[k]); 0");
  const win = new BrowserWindow({ title: 'TEST iPhone', width: 390, height: 760, x: -2400, y: 0, show: false, focusable: false, frame: false, useContentSize: true, webPreferences: { backgroundThrottling: false } });
  win.webContents.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1');
  win.webContents.debugger.attach('1.3');
  const raw = (method, params) => win.webContents.debugger.sendCommand(method, params), js = (c) => win.webContents.executeJavaScript(c, true);
  win.showInactive();
  const page = path.join(__dirname, '..', 'docs', 'index.html');
  await win.loadFile(page); // die Nachbildung des Fingers braucht eine geladene Seite, die Seite liest sie beim Laden
  await raw('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await win.loadFile(page);
  await js(`location.hash = '${secret}'; 0`);
  await win.webContents.insertCSS('#toast { display: none !important; }'); // wer während des Tests am PC kopiert, bekäme sonst den Hinweis über die Knöpfe gelegt
  check('iPhone verbunden', await until(() => js("document.documentElement.classList.contains('live')"), 30000));
  await until(() => run('live().length === 1')); await run("setRole(live()[0], 'sound'); 0");
  const phone = hands(raw, js, true), snap = async (name) => { await sleep(200); save(name, Buffer.from((await raw('Page.captureScreenshot')).data, 'base64')); };
  check('  zeigt dieselben Kategorien', await until(async () => await js("[...document.querySelectorAll('.shelf-group h3')].map((e) => e.textContent).join()") .then((t) => /Memes/.test(t))));
  await snap('iphone-abspielen');
  await phone.click(snd('zz d'));
  check('  Antippen spielt am PC', await until(() => run("board.state.playing.join() === 'zz d.wav'")));
  await phone.click(by('button', 'Tippen stoppt'));
  check('  Schalter wirkt auch am PC', await until(() => run("!board.state.again && document.querySelector('.shelf-tap button').getAttribute('aria-pressed') === 'true'")));
  await phone.click(snd('zz d'));
  check('  jetzt stoppt der zweite Tipp', await until(() => run('board.state.playing.length === 0')));
  await phone.click(by('button', 'Bearbeiten'));
  await js("$('pads').scrollTop = 0; 0"); await js(`${group('Musik')}.scrollIntoView({ block: 'center' }); 0`);
  await phone.drag(snd('zz d'), group('Musik') + ".querySelector('.shelf-items')", -1, () => snap('iphone-ziehen'));
  await is('  Halten und Ziehen verschiebt in die andere Kategorie', 'Musik:d Memes:bac -:');
  { const { x, y } = await phone.at(snd('zz b')); const before = await js("$('pads').scrollTop"); await phone.point('down', x, y); for (let i = 1; i < 10; i++) { await phone.point('move', x, y - i * 14); await sleep(16); } await phone.point('up'); await sleep(300);
    check('  Schnelles Wischen verschiebt nichts', await order() === 'Musik:d Memes:bac -:' && await js("document.querySelectorAll('.held, .shelf-gap').length === 0"), await js("$('pads').scrollTop") + ' vorher ' + before); }
  const slow = async (find, during) => { const { x, y } = await phone.at(find); await phone.point('down', x, y); await sleep(80); if (during) await during(); await sleep(280); await phone.point('up'); await sleep(250); };
  await phone.click(snd('zz b')); check('  Antippen beim Bearbeiten spielt am PC', await until(() => run("board.state.playing.join() === 'zz b.wav'"))); await slow(snd('zz a'));
  check('  Langsames Antippen wählt dazu, statt zu verschieben', await js("document.querySelector('.shelf-tray b').textContent === '2 gewählt'") && await order() === 'Musik:d Memes:bac -:', await order());
  await slow(snd('zz c'), () => run("loadSounds({ do: 'name', group: shelf[1].id, name: 'Memes 2' })"));
  check('  Änderung vom PC während des Haltens stört nicht', await js("document.querySelector('.shelf-tray b').textContent === '3 gewählt' && !document.querySelector('.held, .shelf-gap')") && await until(() => js("[...document.querySelectorAll('.shelf-group input')].some((e) => e.value === 'Memes 2')")));
  await run("loadSounds({ do: 'name', group: shelf[1].id, name: 'Memes' })"); await phone.click(snd('zz c'));
  await snap('iphone-auswahl');
  await choose(js, 'Musik');
  await is('  Zwei Sounds per Knopf in eine Kategorie', 'Musik:dba Memes:c -:');
  await js(`${group('Memes')}.querySelector('input').focus(); 0`);
  await run("loadSounds({ do: 'name', group: shelf[1].id, name: 'Memes 3' })"); await sleep(300); await js('document.activeElement.blur(); 0'); await sleep(300);
  check('  Unberührtes Namensfeld macht den neuen Namen vom PC nicht rückgängig', await run("shelf[1].name === 'Memes 3'"), await order());
  await run("loadSounds({ do: 'name', group: shelf[1].id, name: 'Memes' })");
  await js("window.sendAlt = dc.send.bind(dc); dc.send = (t) => { if (!t.includes('\"find\"')) sendAlt(t); }; 0");
  await phone.click(by('button', 'MyInstants')); await js('dc.send = sendAlt; 0'); await run('loadSounds()'); // die erste Anfrage ging verloren
  check('  MyInstants: beliebte Sounds am iPhone', await until(() => js("document.querySelectorAll('.shelf-hits li').length > 10"), 20000));
  check('  Einfügen geht ins Suchfeld, nicht in die Zwischenablage des PCs', await js("(() => { const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }); document.querySelector('.shelf-form input').dispatchEvent(e); return !e.defaultPrevented; })()"));
  { const files = "[...document.querySelectorAll('.shelf-hits .shelf-try')].map((e) => e.dataset.id)", page1 = await js(files);
    await js("$('pads').scrollTop = 900; 0"); await sleep(200);
    await phone.click(by('button', 'Neue Sounds'));
    check('  „Neue Sounds“ am iPhone zeigt andere und springt nach oben', await until(async () => { const now = await js(files); return now.length > 10 && now.filter((f) => page1.includes(f)).length < 3; }, 20000) && await until(() => js("$('pads').scrollTop < 5")), await js("$('pads').scrollTop"));
    await snap('iphone-neue-sounds');
    await run('window.netz = find; find = (text) => netz(text).then(({ page, ...old }) => old); 0'); // so antwortet DESKED 1.7 am PC
    await phone.click(by('button', 'Neue Sounds'));
    check('  mit älterem DESKED am PC steht da, warum nichts Neues kommt', await until(() => js("document.querySelectorAll('.shelf-hits li').length > 10 && /ab Version 1.8/.test(document.querySelector('.shelf-note').textContent)"), 20000));
    await run('find = netz; 0'); }
  await phone.click("document.querySelector('.shelf-form input')"); await phone.type('bruh'); await key(raw, 'Enter', 13);
  check('  Suche am iPhone', await until(() => js("/bruh/i.test(document.querySelector('.shelf-hits li')?.textContent)"), 20000));
  await snap('iphone-myinstants');
  await js("say({ t: 'take', file: '/media/sounds/nie-gezeigt.mp3', group: '' }); say({ t: 'sound', id: 'mi:/media/sounds/nie-gezeigt.mp3' }); say({ t: 'edit' }); say({ t: 'edit', do: 'move', ids: 5, group: {} }); say({ t: 'drop', ids: ['..\\\\schluessel.txt', 5] }); 0");
  await sleep(800);
  check('  Unbekanntes vom Gerät bewirkt nichts', await order() === 'Musik:dba Memes:c -:' && !await run('board.state.playing.length') && fs.existsSync(path.join(data, 'schluessel.txt')));
  await phone.click(by('button', 'Fertig'));
  await phone.click(`${group('Memes')}.querySelectorAll('.shelf-icon')[1]`);
  await is('  Kategorie entfernen: der Sound bleibt', 'Musik:dba -:c');
  await phone.click(by('button', 'Fertig'));
  check('  Seite läuft nicht seitlich über', await js("$('pads').scrollWidth <= $('pads').clientWidth"));
  await snap('iphone-fertig');

  win.destroy();
  check('Gerät weg: das Soundboard am PC bleibt offen', await until(() => run('live().length === 0'), 40000) && await run("document.body.dataset.view === 'sound'"));
  check('Alte Geräteseite von 1.6 bekommt ihre Liste', await run('shelfNow().items.length === sounds.length && sounds.length > 2'));

  // ---- Bleibt nach dem Neuladen ----
  await cdp('Page.reload'); await sleep(1500);
  await is('Reihenfolge und Kategorien bleiben nach dem Neustart des Fensters', 'Musik:dba -:c');

  // ---- Kaputte oder gesperrte Ordnung ----
  const shelfFile = path.join(data, 'soundboard.json'), good = fs.readFileSync(shelfFile, 'utf8');
  fs.renameSync(shelfFile, shelfFile + '.weg'); fs.mkdirSync(shelfFile); // ein Ordner an dieser Stelle lässt sich nicht lesen, wie eine gesperrte Datei
  check('Nicht lesbare Ordnung wird nicht überschrieben', await run("loadSounds({ do: 'add', name: 'Nein' }).then(() => 'ging', () => 'Fehler')") === 'Fehler' && fs.statSync(shelfFile).isDirectory());
  fs.rmdirSync(shelfFile); fs.renameSync(shelfFile + '.weg', shelfFile);
  await run('loadSounds().then(() => 0)');
  await is('  danach ist alles wieder da', 'Musik:dba -:c');
  fs.writeFileSync(shelfFile, good.slice(0, 40));
  await run('loadSounds().then(() => 0)');
  check('Halbe Datei wird zur Seite gelegt', fs.readFileSync(shelfFile + '.defekt', 'utf8') === good.slice(0, 40) && await run('sounds.length > 2'));
  fs.rmSync(shelfFile + '.defekt'); fs.writeFileSync(shelfFile, good);
  await run('loadSounds().then(() => 0)');
  check('Zu große Nachricht an ein Gerät hält das Fenster nicht auf', await run("(() => { try { send({ dc: { readyState: 'open', send() { throw new Error('Test: zu groß'); } } }, {}); return true; } catch { return false; } })()"));
  await run(`board.volume('ears', ${home.ears}); board.restart(${home.again}); board.mix(${home.on}); 0`);
  for (const f of fs.readdirSync(dir)) if (/^zz /.test(f) || f.startsWith(title)) fs.rmSync(path.join(dir, f));
  console.log(bad ? `${bad} FEHLER` : 'ALLES OK');
  app.exit(bad ? 1 : 0);
}).catch((e) => { console.log('FEHLER', e.stack); app.exit(1); });
