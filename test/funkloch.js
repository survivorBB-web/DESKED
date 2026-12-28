// Ein kurzes Funkloch darf das Bild nicht lange stocken lassen. Der Weg zum Gerät wird für 3 s auf 0,5 Mbit/s verengt und dann wieder freigegeben.
// DESKED vorher mit --remote-debugging-port=9333 starten, dann: electron\electron.exe test\funkloch.js <Datenordner> [Läufe]
require('./still.js');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'zb-funk-')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0, id = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'OK    ' : 'FEHLER', name, info); };
app.whenReady().then(async () => {
  const net = { mbit: 30, queue: 200000 };
  const own = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).address;
  const turn = await require('./turn.js')(own, 'u', 'p', net);
  const target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'), ws = new WebSocket(target.webSocketDebuggerUrl), open = new Map();
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); open.get(m.id)?.(m.result?.result?.value); open.delete(m.id); };
  const host = (expression) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  await host('location.reload(); 0');
  await sleep(2500);
  // Statt des Bildschirms ein rollender Text, damit jeder Lauf gleich viel Bild zu schicken hat.
  await host(`viaHotspot = async () => {}; checkPicture = async () => {}; relayServers = async () => [];
    capture = async (kind) => {
      release(kind);
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1768; c.height = 1184;
      let y = 0; const lines = Array.from({ length: 140 }, (_, i) => ('Zeile ' + i + ' Das ist ein Probetext, er rollt wie eine lange Webseite. ' + Math.sin(i) + ' ').repeat(3));
      clearInterval(window.painter);
      window.painter = setInterval(() => {
        y = (y + 9) % 3600; g.fillStyle = '#fff'; g.fillRect(0, 0, 1768, 1184); g.font = '20px Segoe UI';
        lines.forEach((t, i) => { const at = 40 + i * 36 - y; if (at > 0 && at < 1184) { g.fillStyle = 'hsl(' + i * 47 % 360 + ' 60% 40%)'; g.fillText(t, 40, at); g.fillRect(1400 + i * 53 % 200, at - 18, 90, 26); } });
      }, 1000 / 60);
      streams[kind] = c.captureStream(60); streams[kind].getVideoTracks()[0].contentHint = 'motion'; await feed();
    }; 0`);
  const win = new BrowserWindow({ show: false, width: 1180, height: 820, webPreferences: { backgroundThrottling: false } });
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const key = fs.readFileSync(path.join(process.argv[2], 'schluessel.txt'), 'utf8');
  const frames = () => js("(async () => ({ at: performance.now(), n: [...(await pc.getStats()).values()].find((r) => r.type === 'inbound-rtp')?.framesDecoded || 0 }))()");
  const watch = async (seconds) => { const out = []; let a = await frames(); for (let i = 0; i < seconds; i++) { await sleep(1000); const b = await frames(); out.push(Math.round((b.n - a.n) / (b.at - a.at) * 1000)); a = b; } return out; };
  const near = () => host('!![...peers].at(-1)?.near');

  // Der enge Weg läuft über den kleinen TURN-Server. Mit far = false nennt das Gerät ihn als gewöhnliche Adresse, wie im eigenen Netz.
  async function connect(far) {
    await host('peers.forEach(drop); 0');
    await win.loadFile(path.join(__dirname, '..', 'docs', 'index.html'));
    await js(`{ const R = RTCPeerConnection; RTCPeerConnection = function () { return new R({ iceServers: [{ urls: 'turn:${own}:${turn.port}?transport=udp', username: 'u', credential: 'p' }], iceTransportPolicy: 'relay' }); }; RTCPeerConnection.prototype = R.prototype;
      const open = openLink; openLink = async (...a) => { const l = await open(...a); return { ...l, send: (m) => l.send({ ...m, sdp: ${far} ? m.sdp : m.sdp?.replace(/ typ relay raddr \\S+ rport \\d+/g, ' typ host') }) }; };
      localStorage.clear(); location.hash = '${key}'; } 0`);
    for (let i = 0; i < 80; i++) { await sleep(250); if (await js("document.documentElement.classList.contains('live')")) return true; }
    return false;
  }

  check('Über die Umleitung verbunden', await connect(true));
  await sleep(1500); await host('countRelay()');
  check('Über die Umleitung gilt keine Untergrenze', await near() === false);
  for (let run = 1; run <= (+process.argv[3] || 2); run++) {
    if (!await connect(false)) { check(`Lauf ${run}: verbunden`, false); continue; }
    await sleep(1500);
    const before = await js('pc.connectionState');
    for (let i = 0; i < 5 && !await near(); i++) { await host('countRelay()'); await sleep(300); }
    check(`Lauf ${run}: eigenes Netz erkannt, Verbindung besteht weiter`, await near() && before === 'connected' && await js('pc.connectionState') === 'connected');
    await watch(6);
    net.mbit = .5; await sleep(3000); net.mbit = 30;
    const after = await watch(15), slow = after.slice(3).filter((n) => n < 30).length;
    check(`Lauf ${run}: nach dem Funkloch wieder flüssig`, slow <= 2, `${slow} von 12 s unter 30 Bildern/s: ${after.join(' ')}`);
  }
  await host("capture('mirror')");
  check('Neue Aufnahme kommt nach der Umstellung an', (await watch(4)).slice(-2).every((n) => n > 30));
  // Bleibt die Leitung schmaler als die Untergrenze, muss diese wieder verschwinden, sonst staut sich alles.
  net.mbit = 2;
  for (let i = 0; i < 8 && await near(); i++) { await sleep(3000); await host('countRelay()'); }
  check('Dauerhaft schmale Leitung: Untergrenze fällt weg', await near() === false);
  const narrow = await watch(10); await host('countRelay()'); narrow.push(...await watch(12));
  check('Dauerhaft schmale Leitung: Bild läuft weiter', await near() === false && narrow.slice(-10).every((n) => n > 0), narrow.join(' '));
  await host('location.reload(); 0');
  console.log(bad ? `${bad} FEHLER` : 'ALLES OK');
  app.exit(bad ? 1 : 0);
}).catch((e) => { console.log('FEHLER', e.stack); app.exit(1); });
