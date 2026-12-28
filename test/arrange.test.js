// node test/arrange.test.js
const assert = require('node:assert');
const { place, edge, withSize } = require('../arrange.js');
const pc = { x: 0, y: 0, w: 1920, h: 1080, primary: true }, pad = { w: 2360, h: 1640 };
const at = (cx, cy, mon = [pc], box = pad) => place(box, { cx, cy }, mon);

assert.deepEqual(place(pad, null, [pc]), { x: 1920, y: 0, ...pad }); // ohne Vorgabe rechts daneben
assert.equal(at(-1500, 540).x, -2360);
assert.equal(at(960, -900).y, -1640);
assert.equal(at(960, 2000).y, 1080);
assert.equal(at(3300, 545).y, -280);  // Mitte rastet ein
assert.equal(at(-1200, 540, [pc], { w: 1768, h: 1232 }).x, -1768); // andere Größe, gleiche Seite
// Zwei Monitore: nie überlappend, immer mit gemeinsamer Kante
const two = [pc, { x: 1920, y: 0, w: 1920, h: 1080 }];
for (let cx = -4000; cx < 8000; cx += 333) for (let cy = -4000; cy < 5000; cy += 333) for (const mon of [[pc], two]) {
  const b = at(cx, cy, mon);
  assert(mon.some((m) => edge(b, m)), `keine Kante bei ${cx}/${cy}`);
  assert(!mon.some((m) => b.x < m.x + m.w && m.x < b.x + b.w && b.y < m.y + m.h && m.y < b.y + b.h), `überlappt bei ${cx}/${cy}`);
}
assert.equal(edge(at(-1500, 540), pc).side, 'left');
assert.equal(edge(at(960, -900), pc).side, 'top');
assert.equal(edge({ x: 5000, y: 0, w: 10, h: 10 }, pc), null);
// Treibereinstellungen: Die Liste darf nicht wachsen, sonst schaltet Windows den zweiten Bildschirm nicht mehr ein (2026-12-28).
{
  const base = '<g_refresh_rate>60</g_refresh_rate><resolutions>\n  <resolution>\n    <width>1920</width>\n    <height>1080</height>\n    <refresh_rate>30</refresh_rate>\n  </resolution>\n</resolutions><options/>';
  const count = (x) => x.match(/<resolution>/g).length, has = (x, w, h) => x.replace(/\s/g, '').includes(`<width>${w}</width><height>${h}</height>`);
  let x = base;
  for (let i = 0; i < 40; i++) { x = withSize(x, 800 + 8 * i, 600); assert(has(x, 800 + 8 * i, 600)); assert(count(x) <= 5, `${count(x)} Größen`); assert(has(x, 1920, 1080)); }
  assert(has(x, 800 + 8 * 38, 600)); // Vollbild an und aus: die vorige Größe bleibt, der Treiber muss nicht jedes Mal neu starten
  assert.equal(withSize(x, 1920, 1080), x); // schon vorhanden
  assert.equal(withSize(withSize(x, 808, 600), 808, 600), withSize(x, 808, 600));
  const long = base.replace('</resolutions>', Array.from({ length: 14 }, (_, i) => `<resolution><width>${900 + i}</width><height>700</height><refresh_rate>60</refresh_rate></resolution>`).join('') + '</resolutions>');
  assert.equal(count(withSize(long, 902, 700)), 5); // eine zu lange Liste wird auch dann gekürzt, wenn die Größe schon drinsteht
  assert(has(withSize(long, 902, 700), 902, 700));
  assert(withSize(x, 1000, 1000).endsWith('</resolutions><options/>'));
}
console.log('OK');
