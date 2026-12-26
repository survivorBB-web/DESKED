// Stream Deck und Soundboard auf dem Gerät. Was eine Taste tut, weiß nur der PC; von hier geht nur ihre Kennung los. Das Soundboard selbst steht in shelf.js.
// 24er Raster. Klasse b ist der zweite Ton, l steht für Linien. Die Scheibe dahinter färbt nach Art: Musik, Ton, Windows.
const BOX = 'M3 9.8c0-.7.5-1.2 1.2-1.2h2.6l4.1-3.4c.8-.7 2-.1 2 .9v11.8c0 1-1.2 1.6-2 .9l-4.1-3.4H4.2c-.7 0-1.2-.5-1.2-1.2z', RIGHT = 'v11.4c0 .9 1 1.4 1.7.9l7.9-5.7c.6-.4.6-1.3 0-1.8L';
const GLYPHS = {
  play: ['music', `<path d="M3.4 6.3${RIGHT}5.1 5.4c-.7-.5-1.7 0-1.7.9z"/><rect class="b" x="15.6" y="5.2" width="2.5" height="13.6" rx="1.25"/><rect class="b" x="19.4" y="5.2" width="2.5" height="13.6" rx="1.25"/>`],
  prev: ['music', '<path d="M19.4 6.3v11.4c0 .9-1 1.4-1.7.9l-7.9-5.7c-.6-.4-.6-1.3 0-1.8l7.9-5.7c.7-.5 1.7 0 1.7.9z"/><rect class="b" x="4.6" y="5.2" width="2.7" height="13.6" rx="1.35"/>'],
  next: ['music', `<path d="M4.6 6.3${RIGHT}6.3 5.4c-.7-.5-1.7 0-1.7.9z"/><rect class="b" x="16.7" y="5.2" width="2.7" height="13.6" rx="1.35"/>`],
  down: ['tone', `<path d="${BOX}"/><path class="b l" d="M16.2 12h5"/>`],
  up: ['tone', `<path d="${BOX}"/><path class="b l" d="M16.2 12h5M18.7 9.5v5"/>`],
  silent: ['tone', `<path d="${BOX}"/><path class="b l" d="M16.6 9.8l4.4 4.4M21 9.8l-4.4 4.4"/>`],
  mic: ['tone', '<rect x="8.6" y="2.6" width="6.8" height="11.4" rx="3.4"/><path class="b l" d="M5.6 11.4a6.4 6.4 0 0 0 12.8 0M12 17.8V21M8.9 21h6.2"/><path class="slash l" d="M4.5 3.5l15 17"/>'],
  hush: ['tone', '<rect x="8" y="8" width="8" height="8" rx="2"/><path class="b l" d="M5 7.6a8 8 0 0 0 0 8.8M19 7.6a8 8 0 0 1 0 8.8M2.2 9.8a7 7 0 0 0 0 4.4M21.8 9.8a7 7 0 0 1 0 4.4"/>'],
  shot: ['system', '<path fill-rule="evenodd" d="M4.6 7.4h2.6l1.2-1.9c.3-.5.8-.8 1.4-.8h4.4c.6 0 1.1.3 1.4.8l1.2 1.9h2.6c1 0 1.8.8 1.8 1.8v8.3c0 1-.8 1.8-1.8 1.8H4.6c-1 0-1.8-.8-1.8-1.8V9.2c0-1 .8-1.8 1.8-1.8zM12 9a4.1 4.1 0 1 0 0 8.2A4.1 4.1 0 0 0 12 9z"/><circle class="b" cx="12" cy="13.1" r="2.3"/>'],
  desktop: ['system', '<path fill-rule="evenodd" d="M4.7 3.8h14.6c1.2 0 2.2 1 2.2 2.2v8.6c0 1.2-1 2.2-2.2 2.2H4.7c-1.2 0-2.2-1-2.2-2.2V6c0-1.2 1-2.2 2.2-2.2zM5.6 6.9v2.6h2.6V6.9zM9.7 6.9v2.6h2.6V6.9zM5.6 11v2.6h2.6V11z"/><rect class="b" x="7.4" y="18.6" width="9.2" height="2.3" rx="1.15"/>'],
  swap: ['system', '<path class="b" d="M10.4 3h8.4c1.2 0 2.2 1 2.2 2.2v5.6c0 1.2-1 2.2-2.2 2.2h-.6V10c0-1.7-1.3-3-3-3h-7V5.2C8.2 4 9.2 3 10.4 3z"/><path fill-rule="evenodd" d="M5.2 8.8h8.9c1.2 0 2.2 1 2.2 2.2v7.8c0 1.2-1 2.2-2.2 2.2H5.2C4 21 3 20 3 18.8V11c0-1.2 1-2.2 2.2-2.2zM5.4 11.4v1.9h8.5v-1.9z"/>'],
  tasks: ['system', '<rect class="b" x="3" y="11.5" width="3.6" height="9" rx="1.4"/><rect x="7.8" y="4" width="3.6" height="16.5" rx="1.4"/><rect class="b" x="12.6" y="14" width="3.6" height="6.5" rx="1.4"/><rect x="17.4" y="8" width="3.6" height="12.5" rx="1.4"/>'],
  lock: ['system', '<path class="b l" d="M8 10V7.4a4 4 0 0 1 8 0V10"/><path fill-rule="evenodd" d="M7.4 10h9.2c1.4 0 2.4 1 2.4 2.4v6.2c0 1.4-1 2.4-2.4 2.4H7.4C6 21 5 20 5 18.6v-6.2C5 11 6 10 7.4 10zM12 13.2a1.7 1.7 0 0 0-.9 3.1v1.5a.9.9 0 0 0 1.8 0v-1.5a1.7 1.7 0 0 0-.9-3.1z"/>'],
  open: ['system', '<path fill-rule="evenodd" d="M5 4h14c1.2 0 2.2 1 2.2 2.2v11.6c0 1.2-1 2.2-2.2 2.2H5c-1.2 0-2.2-1-2.2-2.2V6.2C2.8 5 3.8 4 5 4zM5.4 9.4v8h13.2v-8z"/><rect class="b" x="7.4" y="11.4" width="9.2" height="4" rx="1"/>'],
  web: ['system', '<circle cx="12" cy="12" r="9.2"/><path class="cut l" d="M3.4 9.4h17.2M3.4 14.6h17.2M12 3c-4.4 5-4.4 13 0 18M12 3c4.4 5 4.4 13 0 18"/>'],
};
function drawing(b) {
  const e = document.createElement('i');
  if (b.type === 'keys' && b.keys?.length) { // eigene Kürzel zeigen ihre Tasten
    e.className = 'caps';
    e.append(...b.keys.map((k) => { const cap = document.createElement('kbd'); cap.textContent = k === 'Umschalt' ? 'Shift' : k; /* passt sonst nicht nebeneinander */ return cap; }));
    return e;
  }
  const [kind, shape] = GLYPHS[Object.hasOwn(GLYPHS, b.what) ? b.what : b.type === 'web' ? 'web' : 'open'];
  e.className = 'disc ' + kind;
  e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
  return e;
}
let padItems = [], padIcons = {}, tone = { on: false, muted: false, playing: [] }, padRole = '';

const isApp = (b) => b.type === 'open' || b.type === 'web';
function drawPads() {
  const grid = document.getElementById('grid');
  // Zwei Bereiche, die sich aus der Art der Taste ergeben
  const parts = [['Shortkey', padItems.filter((b) => !isApp(b))], ['Apps', padItems.filter(isApp)]].filter(([, list]) => list.length);
  grid.replaceChildren(...parts.map(([title, list]) => {
    const part = document.createElement('section'), head = document.createElement('h3'), keys = document.createElement('div');
    head.textContent = title; part.setAttribute('aria-label', title); keys.className = 'keys'; keys.append(...list.map(padKey));
    part.append(head, keys);
    return part;
  }));
  document.getElementById('none').textContent = padItems.length ? '' : 'Noch keine Tasten. Klick am PC in DESKED auf „Stream Deck“.';
  drawTone();
}
function padKey(b) {
  const e = document.createElement('button'), name = document.createElement('span');
  e.dataset.id = b.id; name.textContent = b.name; e.setAttribute('aria-label', b.name);
  const image = /^data:image\/png;base64,[\w+/=]+$/.test(padIcons[b.id] || '') && new Image();
  if (image) { image.src = padIcons[b.id]; image.alt = ''; }
  e.append(image || drawing(b));
  e.dataset.what = b.what;
  if (b.keys?.join('+') !== b.name) e.append(name); // heißt die Taste wie ihr Kürzel, reichen die Tasten
  e.onclick = () => {
    say({ t: 'press', id: b.id });
    e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); // kurzes Aufleuchten als Antwort auf den Tipp
  };
  return e;
}
function drawTone() {
  document.getElementById('mute').textContent = tone.muted ? 'Mikro stumm' : 'Mikro an';
  document.getElementById('mute').setAttribute('aria-pressed', tone.muted);
  document.getElementById('mute').hidden = !tone.on;
  document.getElementById('hush').disabled = !tone.playing.length;
  for (const e of document.querySelectorAll('#grid button')) {
    e.classList.toggle('on', e.dataset.what === 'mic' && tone.muted);
  }
}
// true = die Nachricht war für die Tasten
function padMessage(m) {
  if (m.t === 'deck') { if (padRole === 'deck') { padItems = m.items; drawPads(); } }
  else if (m.t === 'sounds' || m.t === 'found' || m.t === 'taken') { if (padRole === 'sound') padShelf.show(m); }
  else if (m.t === 'icon') { padIcons[m.id] = m.image; if (padRole === 'deck') drawPads(); }
  else if (m.t === 'audio') { tone = m; drawTone(); padShelf.show(m); }
  else if (m.t === 'note') toast(m.text);
  else return false;
  return true;
}
function setPads(role) {
  if (role !== 'deck' && role !== 'sound') role = '';
  if (role === padRole) return;
  padRole = role; padItems = [];
  document.getElementById('pads').hidden = !role;
  document.getElementById('grid').hidden = role !== 'deck';
  document.getElementById('shelf').hidden = role !== 'sound';
  padShelf.go('play');
  document.getElementById('none').textContent = '';
  document.getElementById('grid').replaceChildren();
  document.documentElement.classList.toggle('padding', !!role);
}
const padShelf = openShelf({ root: document.getElementById('shelf'), scroller: document.getElementById('pads'), send: (m) => { const sent = say(m); if (!sent) toast('Nicht verbunden'); return sent; } });
document.getElementById('hush').onclick = () => say({ t: 'hush' });
document.getElementById('mute').onclick = () => say({ t: 'mute', on: !tone.muted });
