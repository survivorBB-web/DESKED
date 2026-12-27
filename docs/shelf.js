// Soundboard mit Kategorien, Bearbeiten und Suche bei MyInstants. PC-Fenster und Gerät zeigen dieselbe Ansicht.
// Eine Kategorie ist { id, name, items }. Die letzte hat die Kennung '' und sammelt alles, was in keiner anderen steht.
const MAX_GROUPS = 40, isGroup = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);
const groupName = (s) => [...String(s ?? '').replace(/\s+/g, ' ').trim()].slice(0, 40).join('');

// Passt die gespeicherte Ordnung an die Dateien an, die es wirklich gibt. Neue Dateien kommen ganz ans Ende.
function tidy(groups, files) {
  const list = Array.isArray(groups) ? groups : [], left = new Set(files), seen = new Set();
  const keep = (g) => (Array.isArray(g?.items) ? g.items : []).filter((f) => left.delete(f));
  const own = list.filter((g) => isGroup(g?.id) && !seen.has(g.id) && seen.add(g.id)).slice(0, MAX_GROUPS)
    .map((g) => ({ id: g.id, name: groupName(g.name) || 'Kategorie', items: keep(g) }));
  const loose = keep(list.find((g) => g?.id === ''));
  return [...own, { id: '', name: '', items: [...loose, ...left] }];
}

// Eine Änderung vom PC-Fenster oder von einem Gerät. Unsinn lässt alles, wie es ist.
function change(groups, op) {
  const at = groups.findIndex((g) => g.id === op.group), name = groupName(op.name), next = groups.map((g) => ({ ...g, items: [...g.items] }));
  if (op.do === 'new') {
    if (at >= 0 || !isGroup(op.group) || !name || groups.length > MAX_GROUPS) return groups;
    next.splice(-1, 0, { id: op.group, name, items: [] });
    return next;
  }
  if (at < 0) return groups;
  if (op.do === 'move') {
    const all = new Set(groups.flatMap((g) => g.items)), ids = [...new Set(Array.isArray(op.ids) ? op.ids : [])].filter((id) => all.has(id));
    for (const g of next) g.items = g.items.filter((id) => !ids.includes(id));
    const to = next[at].items, before = to.indexOf(op.before);
    to.splice(before < 0 ? to.length : before, 0, ...ids);
    return next;
  }
  if (!op.group) return groups; // die letzte bleibt unten und ohne Namen
  if (op.do === 'name' && name) next[at].name = name;
  if (op.do === 'up' && at) next.splice(at - 1, 0, ...next.splice(at, 1));
  if (op.do === 'off') { const { items } = next[at]; next.splice(at, 1); next[next.length - 1].items.push(...items); } // die Sounds bleiben
  return next;
}

// Titel von MyInstants als Dateiname für Windows
function fileName(title) {
  const s = [...String(title).replace(/[<>:"/\\|?*_\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, 60).join('').replace(/[. ]+$/, '') || 'Sound';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? 'Sound ' + s : s;
}

// root: leeres Element. scroller: was beim Ziehen mitrollt, sonst die Liste selbst. send: schickt eine Nachricht an den PC, im PC-Fenster direkt an die eigene Funktion.
function openShelf({ root, scroller, send }) {
  const make = (tag, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  const button = (cls, text, title, onclick) => Object.assign(make('button', cls, text), { type: 'button', title, onclick });
  const mark = (path) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`; return t.content; };
  const PLAY = 'M8 5.5v13l10.5-6.5z', STOP = 'M7 7h10v10H7z', UP = 'M6 15l6-6 6 6', OFF = 'M6 6l12 12M18 6L6 18', AGAIN = 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5';
  const touch = matchMedia('(pointer: coarse)').matches;
  let groups = [], view = 'play', playing = [], picked = new Set(), found = null, asked = null, page = 1, around = false, taking = new Set(), target = '', late = false, hold = null, drag = null, drawn = null;

  // ---- Gerüst ----
  const bar = (name, ...parts) => { const e = make('div', 'shelf-bar'); e.dataset.in = name; e.append(...parts); return e; };
  const stops = button('', 'Tippen stoppt', 'Tippen stoppt: Läuft der Sound schon, beendet ihn der nächste Tipp. Verschiedene Sounds laufen zugleich.', () => send({ t: 'again', on: false }));
  const restarts = button('', 'Tippen startet neu', 'Tippen startet neu: Jeder Tipp beendet, was gerade läuft, und beginnt von vorn. Beenden geht mit „Alle stoppen“.', () => send({ t: 'again', on: true }));
  const tap = make('div', 'shelf-tap'); tap.setAttribute('role', 'group'); tap.setAttribute('aria-label', 'Tippen auf einen laufenden Sound'); tap.append(stops, restarts);
  const edit = button('shelf-btn', 'Bearbeiten', 'Bearbeiten: Sounds verschieben, löschen, hinzufügen und in Kategorien ordnen.', () => go('edit'));
  const text = Object.assign(make('input', 'shelf-line'), { type: 'search', placeholder: 'Sound suchen', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search', maxLength: 200 });
  text.setAttribute('aria-label', 'Sound bei MyInstants suchen');
  const form = make('form', 'shelf-form');
  form.append(text, Object.assign(button('shelf-btn main', 'Suchen', 'Suchen: zeigt passende Sounds von MyInstants.'), { type: 'submit' }));
  form.onsubmit = (e) => { e.preventDefault(); if (touch) text.blur(); search(text.value.trim()); };
  const more = button('shelf-btn shelf-more', '', 'Neue Sounds: zeigt andere Sounds von MyInstants, bei einer Suche weitere Treffer.', () => search(asked, found?.error ? page : page + 1));
  more.append(mark(AGAIN), 'Neue Sounds');
  const into = make('select', 'shelf-line'), intoLabel = make('label', 'shelf-into', 'Kommt in');
  into.onchange = () => { target = into.value; };
  intoLabel.append(into);
  const note = make('p', 'shelf-note'); note.setAttribute('role', 'status');
  const list = make('div', 'shelf-list'), hits = make('ul', 'shelf-hits');
  hits.setAttribute('aria-label', 'Gefundene Sounds');
  const amount = make('b'), move = make('select', 'shelf-line'), bin = button('shelf-btn bad', 'Löschen', 'Löschen: legt die gewählten Sounds in den Papierkorb des PCs.', () => { send({ t: 'drop', ids: order(picked) }); unpick(); });
  move.setAttribute('aria-label', 'Gewählte Sounds in eine Kategorie verschieben'); move.title = 'Kategorie: verschiebt die gewählten Sounds dorthin.';
  move.onchange = () => {
    const ids = order(picked), fresh = move.value === '+', group = fresh ? addGroup() : move.value.slice(1);
    unpick(); act({ do: 'move', ids, group, before: null });
    if (fresh) rename(group);
  };
  const tray = make('div', 'shelf-tray'); tray.append(amount, move, bin);
  root.append(
    bar('play', tap, edit),
    bar('edit', button('shelf-btn main', 'Fertig', 'Fertig: zurück zum Abspielen.', () => go('play')), button('shelf-btn', 'MyInstants', 'MyInstants: neue Sounds suchen, anhören und hinzufügen.', () => go('find')),
      button('shelf-btn', 'Neue Kategorie', 'Neue Kategorie: ein eigener Abschnitt mit Überschrift.', () => rename(addGroup()))),
    bar('find', button('shelf-btn', 'Fertig', 'Fertig: zurück zum Bearbeiten.', () => go('edit')), more, form, intoLabel),
    note, list, hits, tray);

  // ---- Zustand ----
  const order = (set) => groups.flatMap((g) => g.items.map((b) => b.id)).filter((id) => set.has(id));
  const ids = () => groups.map((g) => ({ ...g, items: g.items.map((b) => b.id) }));
  // Sofort zeigen, der PC bestätigt danach mit seinem Stand.
  function act(op, quiet) {
    const names = new Map(groups.flatMap((g) => g.items.map((b) => [b.id, b])));
    groups = change(ids(), op).map((g) => ({ ...g, items: g.items.map((id) => names.get(id)) }));
    if (quiet) menus(); else draw();
    send({ t: 'edit', ...op });
  }
  function addGroup() {
    const group = newKey();
    act({ do: 'new', group, name: 'Neue Kategorie' });
    return group;
  }
  function rename(group) {
    const e = [...list.querySelectorAll('.shelf-group')].find((x) => x.dataset.id === group)?.querySelector('input');
    e?.scrollIntoView({ block: 'center' }); e?.focus(); e?.select();
  }
  const unpick = () => { picked.clear(); show(); };
  function go(to) {
    view = to; picked.clear();
    if (to === 'find') { search(asked ?? ''); if (!touch) text.focus(); }
    draw();
  }
  function search(what, to = 1, wrapped = false) {
    asked = what; page = to; around = wrapped; found = null; taking.clear();
    drawHits(); ask();
  }
  const ask = () => send({ t: 'find', text: asked, page });

  // ---- Zeichnen ----
  function draw() {
    if (hold) { late = true; return; } // nicht unter dem Finger umbauen
    late = false;
    root.dataset.view = view;
    const all = groups.flatMap((g) => g.items);
    for (const id of picked) if (!all.some((b) => b.id === id)) picked.delete(id);
    const typing = document.activeElement?.matches?.('.shelf-group input') && list.contains(document.activeElement) ? document.activeElement : null;
    const kept = typing && { id: typing.closest('.shelf-group').dataset.id, value: typing.value, old: typing.defaultValue, from: typing.selectionStart, to: typing.selectionEnd };
    if (typing) typing.onblur = null;
    const spot = !typing && list.contains(document.activeElement) && focusOf(document.activeElement);
    list.replaceChildren(...groups.filter((g) => g.items.length || view === 'edit' && (g.id || groups.length > 1)).map(section));
    if (kept) {
      const e = [...list.querySelectorAll('.shelf-group')].find((x) => x.dataset.id === kept.id)?.querySelector('input');
      if (e) { e.focus(); if (kept.value !== kept.old) e.value = kept.value; e.setSelectionRange(kept.from, kept.to); }
    }
    if (spot) [...list.querySelectorAll('button')].find((e) => focusOf(e) === spot)?.focus({ preventScroll: true });
    menus(); drawHits(); show();
  }
  const focusOf = (e) => (e.dataset.id !== undefined ? 'snd ' + e.dataset.id : e.closest('.shelf-group')?.dataset.id + ' ' + [...e.parentNode.children].indexOf(e)); // damit die Tastatur nach dem Neuaufbau an ihrer Stelle bleibt
  function menus() {
    const options = () => groups.map((g) => new Option(g.name || 'Ohne Kategorie', '=' + g.id));
    move.replaceChildren(new Option('Kategorie …', ''), ...options(), new Option('Neue Kategorie', '+'));
    into.replaceChildren(...groups.map((g) => new Option(g.name || 'Ohne Kategorie', g.id)));
    if (!groups.some((g) => g.id === target)) target = '';
    into.value = target; intoLabel.hidden = groups.length < 2;
  }
  function section(g) {
    const box = make('section', 'shelf-group'), items = make('div', 'shelf-items');
    box.dataset.id = g.id;
    if (groups.length > 1) {
      const head = make('header'), title = g.name || 'Ohne Kategorie';
      box.setAttribute('aria-label', title);
      if (view === 'edit' && g.id) {
        const name = Object.assign(make('input', 'shelf-line'), { defaultValue: g.name, maxLength: 40, spellcheck: false, title: 'Name der Kategorie. Eingabetaste übernimmt ihn.' });
        name.setAttribute('aria-label', 'Name der Kategorie');
        // Ohne Neuaufbau, sonst verschluckt er den Klick, der das Feld gerade verlässt
        name.onblur = () => { const now = groups.find((x) => x.id === g.id)?.name, next = groupName(name.value); if (next && next !== now) { name.defaultValue = next; label(next); act({ do: 'name', group: g.id, name: next }, true); } else name.value = now ?? g.name; };
        name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); };
        const up = button('shelf-icon', '', 'Nach oben: eine Kategorie früher anzeigen.', () => act({ do: 'up', group: g.id })), off = button('shelf-icon', '', 'Kategorie entfernen: Die Sounds bleiben und stehen dann unter „Ohne Kategorie“.', () => act({ do: 'off', group: g.id }));
        const label = (t) => { box.setAttribute('aria-label', t); up.setAttribute('aria-label', `${t} nach oben`); off.setAttribute('aria-label', `Kategorie ${t} entfernen`); };
        up.append(mark(UP)); up.disabled = groups[0] === g; off.append(mark(OFF)); label(title);
        head.append(name, up, off);
      } else head.append(make('h3', '', title));
      box.append(head);
    }
    items.append(...g.items.map((b) => {
      const e = button('snd', '', '', () => (view === 'edit' ? pick(b.id) : hit(e, b.id)));
      e.dataset.id = b.id; e.append(make('span', '', b.name));
      e.onkeydown = (k) => { // Pfeiltasten statt Ziehen
        const by = view === 'edit' && { ArrowLeft: -1, ArrowRight: 1 }[k.key], at = g.items.indexOf(b);
        if (!by || !g.items[at + by]) return;
        k.preventDefault(); act({ do: 'move', ids: [b.id], group: g.id, before: g.items[by < 0 ? at - 1 : at + 2]?.id ?? null });
      };
      return e;
    }));
    if (!g.items.length) items.append(make('p', 'shelf-empty', 'Zieh Sounds hierher.'));
    box.append(items);
    return box;
  }
  function hit(e, id) {
    send({ t: 'sound', id });
    e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); // kurzes Aufleuchten als Antwort auf den Tipp
  }
  function pick(id) { const on = !picked.delete(id); if (on) picked.add(id); show(); send({ t: 'try', id, on }); }
  // Nur Farben und Texte, ohne neu aufzubauen
  function show() {
    for (const e of list.querySelectorAll('.snd')) {
      const on = view === 'edit' ? picked.has(e.dataset.id) : playing.includes(e.dataset.id);
      e.setAttribute('aria-pressed', on);
      e.title = view === 'edit' ? 'Anklicken wählt aus und spielt ab, nur du hörst es. Noch einmal beendet beides. Ziehen verschiebt. Tastatur: Pfeil links und rechts.' : 'Abspielen';
    }
    for (const e of hits.querySelectorAll('.shelf-try')) {
      const on = playing.includes(e.dataset.id);
      if (e.getAttribute('aria-pressed') !== String(on)) { e.setAttribute('aria-pressed', on); e.querySelector('svg').replaceWith(mark(on ? STOP : PLAY)); }
    }
    tray.hidden = view !== 'edit' || !picked.size;
    amount.textContent = `${picked.size} gewählt`; move.value = '';
    const none = !groups.some((g) => g.items.length);
    note.textContent = view === 'play' ? (none ? edit.hidden ? 'Noch keine Sounds am PC.' : 'Noch keine Sounds. Klick auf „Bearbeiten“, dann auf „MyInstants“.' : '')
      : view === 'edit' ? (none ? 'Noch keine Sounds. „MyInstants“ holt dir welche.' : touch ? 'Gedrückt halten und ziehen verschiebt. Antippen wählt aus und spielt ab.' : 'Ziehen verschiebt. Anklicken wählt aus und spielt ab, nur für dich.')
      : !found ? 'Sucht …' : found.error || (!found.items.length ? 'Nichts gefunden. Versuch ein anderes Wort, am besten auf Englisch.' : page > 1 && !found.page ? 'Weitere Sounds zeigt DESKED erst ab Version 1.8 am PC.' : around ? 'Das waren alle. Es geht wieder von vorn los.' : asked ? '' : 'Gerade beliebt in Deutschland:');
    more.disabled = !found;
  }
  function drawHits() {
    const items = view === 'find' && found?.items || [];
    if (items !== drawn) hits.replaceChildren(...items.map((r) => { // sonst nur beschriften, damit Tastatur und schnelle Tipps an ihrer Stelle bleiben
      const li = make('li'), id = 'mi:' + r.file, listen = button('shelf-try', '', 'Anhören: Nur du hörst den Sound, andere nicht. Noch einmal beendet ihn.', () => send({ t: 'sound', id }));
      listen.dataset.id = id; listen.setAttribute('aria-pressed', 'false'); listen.append(mark(PLAY), make('span', '', r.name));
      const add = button('shelf-btn', '', 'Hinzufügen: speichert den Sound am PC und legt ihn aufs Soundboard.', () => { if (r.have || taking.has(r.file)) return; if (send({ t: 'take', file: r.file, group: target }) !== false) taking.add(r.file); drawHits(); });
      li.append(listen, add);
      return li;
    }));
    drawn = items;
    items.forEach((r, i) => {
      const add = hits.children[i].lastElementChild;
      add.textContent = r.have ? 'Ist drin' : taking.has(r.file) ? 'Lädt …' : 'Hinzufügen';
      add.setAttribute('aria-disabled', !!r.have || taking.has(r.file)); add.setAttribute('aria-label', `${r.name}: ${add.textContent}`);
    });
    show();
  }

  // ---- Ziehen ----
  // Der angefasste Sound schwebt, eine Lücke wandert durch die Liste. Er selbst bleibt an seiner Stelle im Dokument, sonst verliert das iPhone den Finger.
  function lift() {
    const { tile, x, y } = hold, r = tile.getBoundingClientRect(), gap = make('div', 'shelf-gap');
    clearTimeout(hold.timer);
    const moved = picked.has(tile.dataset.id) ? order(picked) : [tile.dataset.id];
    drag = { tile, gap, ids: moved, dx: x - r.left, dy: y - r.top, x, y, still: true };
    gap.style.height = r.height + 'px';
    tile.before(gap);
    Object.assign(tile.style, { width: r.width + 'px', height: r.height + 'px', left: 0, top: 0 });
    tile.classList.add('held'); if (moved.length > 1) tile.dataset.count = moved.length;
    for (const e of list.querySelectorAll('.snd')) if (e !== tile && moved.includes(e.dataset.id)) e.classList.add('goes');
    try { tile.setPointerCapture(hold.id); } catch { /* Finger schon weg */ }
    navigator.vibrate?.(10);
    step();
  }
  const far = (v, a, b) => Math.max(a - v, 0, v - b);
  function step() {
    if (!drag) return;
    const { tile, gap, x, y, dx, dy } = drag, roll = scroller || list, area = roll.getBoundingClientRect(), top = Math.max(area.top, 0), end = Math.min(area.bottom, innerHeight);
    const push = y < top + 56 ? y - top - 56 : y > end - 56 ? y - end + 56 : 0;
    if (push) roll.scrollTop += Math.max(-14, Math.min(14, push / 4));
    tile.style.transform = `translate(${x - dx}px, ${y - dy}px)`;
    const near = (all, by) => all.reduce((best, e) => { const d = by(e.getBoundingClientRect()); return !best || d < best.d ? { e, d } : best; }, null)?.e;
    const box = near([...list.querySelectorAll('.shelf-group')], (r) => far(y, r.top, r.bottom))?.querySelector('.shelf-items');
    const next = box && near([...box.children].filter((e) => e !== tile && !e.classList.contains('shelf-empty')), (r) => Math.hypot(far(x, r.left, r.right), far(y, r.top, r.bottom)));
    if (box && !next) box.append(gap);
    else if (next && next !== gap) {
      const r = next.getBoundingClientRect(), first = x < r.left + r.width / 2;
      if (first ? next.previousElementSibling !== gap : next.nextElementSibling !== gap) next[first ? 'before' : 'after'](gap);
    }
    drag.frame = requestAnimationFrame(step);
  }
  function letGo(drop) {
    clearTimeout(hold?.timer);
    if (!drag) { hold = null; if (late) setTimeout(draw, 50); return; } // der Klick kommt erst noch
    const { gap, tile, ids: moved, frame, still } = drag, group = gap.closest('.shelf-group').dataset.id;
    let after = gap.nextElementSibling;
    while (after && (after === tile || !after.dataset.id || moved.includes(after.dataset.id))) after = after.nextElementSibling;
    cancelAnimationFrame(frame);
    drag = hold = null;
    addEventListener('click', stopClick, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stopClick, true), 60);
    if (drop && still) { draw(); pick(tile.dataset.id); } // langsam getippt, nicht gezogen
    else if (drop) { picked.clear(); act({ do: 'move', ids: moved, group, before: after?.dataset.id ?? null }); } else draw();
  }
  const stopClick = (e) => { e.stopPropagation(); e.preventDefault(); };
  list.addEventListener('pointerdown', (e) => {
    const tile = e.target.closest('.snd');
    if (view !== 'edit' || !tile || e.button || hold) return;
    hold = { tile, id: e.pointerId, x: e.clientX, y: e.clientY, finger: e.pointerType !== 'mouse' };
    if (hold.finger) hold.timer = setTimeout(lift, 220); // kürzer wäre Rollen, darum erst halten
  });
  addEventListener('pointermove', (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    const near = Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < (hold.finger ? 10 : 5);
    if (!drag && near) return;
    if (!drag && hold.finger) return letGo(false);
    if (!drag) lift();
    drag.x = e.clientX; drag.y = e.clientY; drag.still &&= near;
  });
  addEventListener('pointerup', (e) => { if (e.pointerId === hold?.id) letGo(true); });
  addEventListener('pointercancel', (e) => { if (e.pointerId === hold?.id) letGo(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) letGo(false); });
  list.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false }); // sonst rollt die Seite unter dem Sound weg
  list.addEventListener('contextmenu', (e) => { if (view === 'edit') e.preventDefault(); });

  go('play');
  return {
    go,
    // Nachricht vom PC
    show(m) {
      if (m.t === 'sounds') {
        const waiting = taking.size;
        taking.clear(); // brach die Verbindung ab, kommt auf „Lädt …“ keine Antwort mehr
        const next = m.groups || [{ id: '', name: '', items: m.items }];
        edit.hidden = !m.groups; // DESKED 1.6 am PC kann noch nicht bearbeiten
        if (JSON.stringify(next) !== JSON.stringify(groups)) { groups = next; draw(); } else if (waiting) drawHits();
        if (view === 'find' && !found) ask(); // die Antwort ging mit der Verbindung verloren
        // ein Neuaufbau ohne Grund verschluckt den Tipp, der gerade läuft
      }
      if (m.t === 'audio') { playing = m.playing; tap.hidden = m.again === undefined; stops.setAttribute('aria-pressed', !m.again); restarts.setAttribute('aria-pressed', !!m.again); show(); }
      if (m.t === 'found' && m.text === asked && (m.page ?? page) === page) { // PC-Apps vor 1.8 kennen nur die erste Seite
        if (page > 1 && !m.error && !m.items.length) return search(asked, 1, true);
        found = m; drawHits();
        (scroller || list).scrollTop = 0; hits.scrollTop = 0;
      }
      if (m.t === 'taken') {
        taking.delete(m.file);
        const r = found?.items.find((x) => x.file === m.file);
        if (r) r.have = !m.error;
        drawHits();
        if (m.error && view === 'find') note.textContent = m.error;
      }
    },
  };
}
if (typeof module === 'object') module.exports = { tidy, change, fileName, MAX_GROUPS };
