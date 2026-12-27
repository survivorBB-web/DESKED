// node test/update.test.js
const assert = require('node:assert'), { createHash } = require('node:crypto'), { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { latest, install, newer } = require('../update.js');
const mine = require('../package.json').version, told = require('../docs/version.json');
assert.equal(told.version, mine, 'docs/version.json und package.json nennen dieselbe Version');
assert.ok(told.notes.length && told.notes.every((n) => n && !n.includes('\n')), 'Neuerungen sind eingetragen');
assert.ok(newer('1.10.0', '1.9.3') && newer('2.0.0', '1.99.9') && !newer('1.8.0', '1.8.0') && !newer('1.7.9', '1.8.0'));

assert.ok(require('node:fs').readFileSync(path.join(__dirname, '../docs/app.js'), 'utf8').includes(`const VERSION = '${mine}'`), 'docs/app.js nennt dieselbe Version');

const digest = 'sha256:' + 'a'.repeat(64), url = 'https://github.com/survivorBB-web/DESKED/releases/download/v1.9.0/DESKED-App-41.3.0.zip';
const release = (over = {}, asset = {}) => async () => Response.json({ tag_name: 'v1.9.0', body: '\ufeff- Null\r\n- Eins\r\n- Zwei\n', assets: [{ name: 'DESKED-PC.zip' }, { name: 'DESKED-App-41.3.0.zip', digest, browser_download_url: url, ...asset }], ...over });
(async () => {
  assert.deepEqual(await latest(release(), '1.8.0', '41.3.0'), { version: '1.9.0', notes: ['Null', 'Eins', 'Zwei'], url, sha: 'a'.repeat(64) });
  assert.equal(await latest(release(), '1.9.0', '41.3.0'), null);
  assert.equal(await latest(release(), '1.10.0', '41.3.0'), null, 'nie auf eine ältere Version');
  assert.equal((await latest(release(), '1.8.0', '42.0.0')).url, null, 'anderes Electron: nur die ganze ZIP-Datei');
  assert.equal((await latest(release({}, { digest: null }), '1.8.0', '41.3.0')).url, null, 'ohne Prüfsumme wird nichts geladen');
  assert.equal((await latest(release({}, { browser_download_url: 'https://github.com/fremd/DESKED/releases/download/x.zip' }), '1.8.0', '41.3.0')).url, null, 'nur aus dem eigenen Projekt');
  await assert.rejects(latest(release({ tag_name: 'v1.9.0/../x' }), '1.8.0', '41.3.0'));
  await assert.rejects(latest(async () => new Response('', { status: 403 }), '1.8.0', '41.3.0'));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desked-Łukasz-')), app = path.join(dir, 'resources', 'app'), work = path.join(dir, 'daten', 'update'), src = path.join(dir, 'quelle', 'app');
  const put = (to, version) => { fs.mkdirSync(path.join(to, 'docs'), { recursive: true }); fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify({ version })); fs.writeFileSync(path.join(to, 'docs', 'ü ' + version + '.txt'), version); };
  try {
    put(app, '1.8.0'); put(src, '1.9.0');
    const zip = path.join(dir, 'a.zip');
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', 'a.zip', '-C', 'quelle', 'app'], { cwd: dir });
    const data = fs.readFileSync(zip), sha = createHash('sha256').update(data).digest('hex'), get = async () => new Response(data);
    const now = () => JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version;
    await assert.rejects(install(get, { version: '1.9.0', url, sha: 'b'.repeat(64) }, app, work), /Prüfsumme/);
    await assert.rejects(install(get, { version: '1.9.1', url, sha }, app, work), /Falsche Version/);
    await assert.rejects(install(async () => { throw new Error('kein Netz'); }, { version: '1.9.0', url, sha }, app, work));
    const rename = fs.renameSync;
    fs.renameSync = (a, b) => { if (a.endsWith('.neu')) throw new Error('gesperrt'); rename(a, b); };
    await assert.rejects(install(get, { version: '1.9.0', url, sha }, app, work), /gesperrt/);
    fs.renameSync = rename;
    fs.renameSync = (a, b) => { if (!a.endsWith('app') || fs.existsSync(app + '.alt')) throw new Error('alles gesperrt'); rename(a, b); };
    await assert.rejects(install(get, { version: '1.9.0', url, sha }, app, work), /gesperrt/);
    fs.renameSync = rename;
    assert.ok(!fs.existsSync(app) && fs.existsSync(app + '.alt'));
    await assert.rejects(install(get, { version: '1.9.1', url, sha }, app, work), /Falsche Version/, 'der nächste Versuch holt zuerst den alten Stand zurück');
    assert.equal(now(), '1.8.0', 'nach jedem Fehler läuft die alte Version weiter');
    assert.deepEqual(fs.readdirSync(path.join(app, 'docs')), ['ü 1.8.0.txt']);
    await install(get, { version: '1.9.0', url, sha }, app, work);
    assert.equal(now(), '1.9.0');
    assert.deepEqual(fs.readdirSync(path.join(app, 'docs')), ['ü 1.9.0.txt'], 'alte Dateien bleiben nicht liegen');
    assert.ok(fs.existsSync(app + '.alt'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('update.test.js: alles in Ordnung');
})().catch((e) => { console.error(e); process.exit(1); });
