const test = require('node:test'), assert = require('node:assert/strict');
const X = require('../logica.js');
const max = {a: 80, s: 121}, maxDe = id => max[id] || null;
const it = (id, exId, lineas, extra) => ({id, tipo: 'halterofilia', exId, refId: exId, name: id, lineas, ...extra});

test('semana de lunes a domingo, también al cambiar de año', () => {
  assert.equal(X.lunes('2026-12-29'), '2026-12-28'); assert.equal(X.lunes('2027-01-03'), '2026-12-28'); assert.equal(X.lunes('2026-12-28'), '2026-12-28');
  assert.equal(X.sumar('2026-12-31', 1), '2027-01-01'); assert.equal(X.diasEntre('2027-03-20', '2027-04-01'), 12);
});
test('kilos por porcentaje redondeados a 0,5', () => {
  assert.equal(X.kilos({pct: '68'}, 80, 0.5), 54.5); assert.equal(X.kilos({pct: '75'}, 80, 0.5), 60);
  assert.equal(X.kilos({pct: '68'}, 80, 2.5), 55); assert.equal(X.kilos({pct: '70', kg: '61,5'}, 80, 0.5), 61.5);
  assert.equal(X.kilos({pct: '70'}, null, 0.5), null); assert.equal(X.num('abc'), null); assert.equal(X.num('82,5 kg'), 82.5);
});
test('máximo vigente = marca más reciente', () => {
  const M = [{atleta: 'e', ej: 'a', kg: 85, fecha: '2026-10-01'}, {atleta: 'e', ej: 'a', kg: 80, fecha: '2026-12-01', creado: '1'}, {atleta: 'e', ej: 'a', kg: 81, fecha: '2026-12-01', creado: '2'}, {atleta: 'o', ej: 'a', kg: 200, fecha: '2026-12-20'}];
  assert.equal(X.maximo(M, 'e', 'a').kg, 81); assert.equal(X.maximo(M, 'e', 'z'), null);
});
test('resumen previsto y realizado', () => {
  const items = [it('x', 'a', [{series: '1', reps: '4', pct: '50'}, {series: '4', reps: '4', pct: '75'}]), {id: 'h', tipo: 'hipertrofia', lineas: [{series: '3', reps: '10', kg: '40'}]}];
  let r = X.resumen(items, null, maxDe, 0.5);
  assert.deepEqual([r.series, r.reps, r.volumen, r.intensidad], [5, 20, 160 + 960, 70]);
  r = X.resumen(items, {done: true, items: [{id: 'x', sets: [{done: true, plan: 40}, {done: false}]}]}, maxDe, 0.5);
  assert.deepEqual([r.series, r.volumen, r.intensidad], [1, 160, 50]);
  assert.equal(X.resumen([it('y', 'nada', [{series: 1, reps: 1, pct: 90}])], null, maxDe, 0.5).parcial, true);
  // Un cambio posterior de máximo no altera lo ya hecho
  r = X.resumen(items, {done: true, items: [{id: 'x', sets: [{done: true, plan: 45}, {done: true, plan: 67.5}]}]}, maxDe, 0.5);
  assert.equal(r.volumen, 4 * 45 + 16 * 67.5);
});
test('detecta máximos superados solo en el propio ejercicio y si está marcado', () => {
  const items = [it('Arrancada', 'a', [{series: 1, reps: 1, pct: 100}]), it('Colgante', 'c', [{series: 1, reps: 1, pct: 100}], {refId: 'a'})];
  const log = d => ({items: [{id: 'Arrancada', sets: [{done: d, kg: '82,5'}]}, {id: 'Colgante', sets: [{done: true, kg: '90'}]}]});
  assert.deepEqual(X.superados(items, log(true), maxDe).map(x => x.kg), [82.5]); assert.equal(X.superados(items, log(false), maxDe).length, 0);
});
test('convierte entrenos antiguos', () => {
  assert.equal(X.normItem({name: 'A', sets: '4', reps: '3', weight: '70%'}, 0).lineas[0].pct, 70);
  const b = X.normItem({name: 'B', sets: '4', reps: '3', weight: 'ligero', notes: 'x'}, 1); assert.equal(b.tipo, 'hipertrofia'); assert.match(b.notes, /ligero/);
});
test('última vez y complejos', () => {
  const i = {id: 'q', name: 'Remo', tipo: 'hipertrofia', lineas: [{}]};
  const W = [{id: '1', athlete: 'e', date: '2026-12-01', items: [i]}, {id: '2', athlete: 'e', date: '2026-12-08', items: [i]}, {id: '3', athlete: 'e', date: '2026-12-15', items: [i]}];
  const L = {1: {items: [{id: 'q', sets: [{kg: '40', reps: '10'}]}]}, 2: {items: [{id: 'q', sets: [{kg: '', reps: ''}]}]}};
  assert.equal(X.ultimaVez(W, L, W[2], i).fecha, '2026-12-01'); assert.equal(X.repsNum('1+1'), 2); assert.equal(X.repsNum('8-10'), 8);
});
test('importa listas con y sin cabecera, de Excel y con comillas', () => {
  let r = X.parseCSV('Arrancada;Halterofilia;Tirón;Desde el suelo\nCurl;Bíceps;Con mancuerna, sentada\nDominadas');
  assert.deepEqual([r[0].tipo, r[0].grupo, r[0].descripcion, r[1].tipo, r[1].grupo, r[2].nombre], ['halterofilia', 'Tirón', 'Desde el suelo', null, 'Bíceps', 'Dominadas']);
  r = X.parseCSV('Ejercicio\tGrupo\tTipo\tMáximo de\nArrancada colgante\tTécnica\tHalterofilia\tArrancada\n');
  assert.deepEqual(r, [{nombre: 'Arrancada colgante', tipo: 'halterofilia', grupo: 'Técnica', descripcion: '', referencia: 'Arrancada'}]);
  assert.equal(X.parseCSV('nombre,descripcion\nA,"uno, ""dos""\ntres"')[0].descripcion, 'uno, "dos"\ntres');
  assert.equal(X.texto(Uint8Array.from([0x45, 0xf1, 0x65])), 'Eñe');
});

test('la lista admite columnas de más, título encima y filas sin cabecera', () => {
  let r = X.parseCSV('Mi lista\nEjercicio\tSeries\tTipo\tGrupo\nRemo\t4\tHipertrofia\tEspalda');
  assert.deepEqual(r, [{nombre: 'Remo', tipo: 'hipertrofia', grupo: 'Espalda', descripcion: '', referencia: ''}]);
  r = X.parseCSV('Arrancada alta\tHalterofilia\tTirón\tDesde tacos\tArrancada');
  assert.equal(r[0].referencia, 'Arrancada'); assert.equal(r[0].descripcion, 'Desde tacos');
});
test('comparar la lista actualiza, añade y nunca vacía', () => {
  const E = [{id: 'a', name: 'Arrancada', tipo: 'halterofilia', group: 'Técnica', desc: 'Del suelo', base: ''}, {id: 'b', name: 'SNATCH BALANCE', tipo: '', group: '', desc: '', base: ''}, {id: 'c', name: 'Tirón', tipo: 'halterofilia', group: 'T', desc: '', base: 'a'}];
  const f = (nombre, o) => ({nombre, tipo: null, grupo: '', descripcion: '', referencia: '', ...o});
  const d = X.compararLista(E, [f('Arrancada'), f('Snatch balance', {tipo: 'halterofilia', referencia: 'Nuevo'}), f('tiron', {grupo: 'Fuerza', referencia: 'Tirón'}), f('Nuevo', {referencia: 'Arrancada'}), f('nuevo'), f('Otro', {referencia: 'Nada'})]);
  assert.equal(d.iguales, 1); assert.deepEqual(d.sinRef, ['Nada']);
  assert.deepEqual(d.cambios.map(x => [x.e.id, x.c]), [['b', {name: 'Snatch balance', tipo: 'halterofilia', base: {nuevo: 'nuevo'}}], ['c', {name: 'tiron', group: 'Fuerza', base: ''}]]);
  assert.deepEqual(d.nuevos.map(n => [n.r.nombre, n.base]), [['Nuevo', 'a'], ['Otro', undefined]]);
});
test('lee un Excel', async () => {
  const b = require('node:fs').readFileSync(require('node:path').join(__dirname, 'lista.xlsx'));
  const r = await X.parseXLSX(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.deepEqual(r, [{nombre: 'Arrancada', tipo: 'halterofilia', grupo: 'Técnica & fuerza', descripcion: 'Descripción cambiada', referencia: ''}, {nombre: 'Zancada', tipo: 'hipertrofia', grupo: 'Pierna', descripcion: '', referencia: ''}]);
});
