// Updates aus dem eigenen GitHub-Projekt. Geladen wird nur der Programmteil (rund 100 KB), Electron selbst bleibt.
// Hat eine Version ein anderes Electron, fehlt ihr die passende Datei. Dann hilft nur die ganze ZIP-Datei von der Webseite.
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://api.github.com/repos/survivorBB-web/DESKED/releases/latest';
const FILES = 'https://github.com/survivorBB-web/DESKED/releases/download/';
const TAR = path.join(process.env.SystemRoot || '', 'System32', 'tar.exe');
const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;

// Die neueste Version oder null, wenn mine schon die neueste ist
async function latest(fetch, mine, electron) {
  const r = await fetch(API, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('GitHub antwortet mit ' + r.status);
  const { tag_name, body, assets } = await r.json(), version = /^v(\d+\.\d+\.\d+)$/.exec(tag_name)?.[1];
  if (!version) throw new Error('Unbekannte Versionsnummer');
  if (!newer(version, mine)) return null;
  const notes = String(body).split('\n').map((l) => l.trim()).filter((l) => l.startsWith('- ')).slice(0, 20).map((l) => l.slice(2, 300));
  const file = assets.find((a) => a.name === `DESKED-App-${electron}.zip`), sha = /^sha256:([0-9a-f]{64})$/.exec(file?.digest)?.[1];
  return { version, notes, url: sha && file.browser_download_url.startsWith(FILES) ? file.browser_download_url : null, sha };
}

// Ersetzt den Programmordner app. work ist ein Ordner nur für das Update. Der alte Stand liegt danach in app.alt, bis die neue Version einmal gestartet ist.
async function install(fetch, { version, url, sha }, app, work) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('Download: ' + r.status);
  const data = Buffer.from(await r.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== sha) throw new Error('Die Prüfsumme stimmt nicht');
  const fresh = app + '.neu', old = app + '.alt';
  const rename = async (from, to) => { for (let n = 0; ; n++) try { return fs.renameSync(from, to); } catch (e) { if (n === 5) throw e; await new Promise((r) => setTimeout(r, 200)); } }; // ein Virenscanner hält Dateien kurz fest
  if (!fs.existsSync(app) && fs.existsSync(old)) await rename(old, app); // Rest eines abgebrochenen Tauschs
  for (const dir of [work, fresh, old]) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, 'app.zip'), data);
  // tar kennt Sonderzeichen wie Ł in Pfaden nicht, darum nur der Dateiname
  await promisify(execFile)(TAR, ['-xf', 'app.zip'], { cwd: work, windowsHide: true });
  if (JSON.parse(fs.readFileSync(path.join(work, 'app', 'package.json'), 'utf8')).version !== version) throw new Error('Falsche Version im Paket');
  fs.cpSync(path.join(work, 'app'), fresh, { recursive: true }); // erst daneben, dann in einem Schritt tauschen
  await rename(app, old);
  try { await rename(fresh, app); } catch (e) { await rename(old, app); throw e; }
}
module.exports = { latest, install, newer };
