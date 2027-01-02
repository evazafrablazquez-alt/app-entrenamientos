'use strict';
// Cálculos puros de la app (fechas, porcentajes, resumen, importación). Sin pantalla ni red: se prueban con `node --test tests/*.test.js`.
(function (root) {
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoy = () => iso(new Date());
const fecha = s => { const [y, m, d] = (s || hoy()).split('-').map(Number); return new Date(y, m - 1, d); };
const sumar = (s, n) => { const d = fecha(s); d.setDate(d.getDate() + n); return iso(d); };
const lunes = s => { const d = fecha(s); return sumar(s, -((d.getDay() + 6) % 7)); };
const diasEntre = (a, b) => Math.round((fecha(b) - fecha(a)) / 864e5);

// Acepta "82,5", "82.5", "82,5 kg" o "75 %". Devuelve null si no es un número.
const num = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v ?? '').trim().replace(',', '.').match(/^(\d+(?:\.\d+)?|\.\d+)\s*(kg|%)?$/i);
  return m ? Number(m[1]) : null;
};
const fmt = n => n == null ? '' : (Math.round(n * 100) / 100).toLocaleString('es-ES', {maximumFractionDigits: 2, useGrouping: false});
// "1+1" (complejo) son 2 repeticiones; "8-10" cuenta como 8.
const repsNum = v => {
  const s = String(v ?? '').trim();
  if (/^\d+(\s*\+\s*\d+)+$/.test(s)) return s.split('+').reduce((a, x) => a + Number(x), 0);
  const m = s.match(/^\d+/); return m ? Number(m[0]) : 0;
};
const redondear = (kg, paso) => { const p = Number(paso) || 0.5; return Math.round(Math.round(kg / p * 1e6) / 1e6) * p; };

/* Un ejercicio dentro de un entreno:
   {id, tipo, exId, refId, name, rest, notes, lineas:[{series, reps, pct, kg}]}
   Los entrenos antiguos ({name, sets, reps, weight, rest, notes}) se convierten al leerlos. */
function normItem(it, i) {
  if (Array.isArray(it.lineas)) return {rest: '', notes: '', exId: null, refId: null, ...it, tipo: it.tipo === 'hipertrofia' ? 'hipertrofia' : 'halterofilia', id: it.id || 'i' + i};
  const w = String(it.weight ?? '').trim(), n = num(w), esPct = /%/.test(w);
  return {id: it.id || 'i' + i, tipo: esPct ? 'halterofilia' : 'hipertrofia', exId: null, refId: null, name: it.name || '', rest: it.rest || '',
    notes: [w && n == null ? 'Peso: ' + w : '', it.notes || ''].filter(Boolean).join('\n'),
    lineas: [{series: it.sets || '', reps: it.reps || '', pct: n != null && esPct ? n : '', kg: n != null && !esPct ? n : ''}]};
}

// El máximo vigente es la marca con fecha más reciente (no la más alta: tras un parón puede bajar).
const orden = (a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.creado || '') < (b.creado || '') ? 1 : -1;
const marcasDe = (M, atleta, ej) => M.filter(m => m.atleta === atleta && m.ej === ej).sort(orden);
const maximo = (M, atleta, ej) => ej ? marcasDe(M, atleta, ej)[0] || null : null;

// Kilos que tocan en una línea: los fijos si los hay; si no, el porcentaje del máximo.
function kilos(linea, max, paso) {
  const fijo = num(linea.kg); if (fijo != null) return fijo;
  const pct = num(linea.pct); return pct != null && max ? redondear(max * pct / 100, paso) : null;
}

const registroDe = (log, it, i) => {
  const l = log?.items || [];
  return l.find(x => x && x.id && x.id === it.id) || (l[i] && !l[i].id ? l[i] : null) || {};
};

// Resumen de la parte de halterofilia. Si el entreno está hecho cuenta lo realizado; si no, lo previsto.
function resumen(items, log, maxDe, paso) {
  const r = {series: 0, reps: 0, volumen: 0, intensidad: null, parcial: false, real: !!log?.done};
  const marcadas = items.some((it, i) => it.tipo === 'halterofilia' && (registroDe(log, it, i).sets || []).some(s => s?.done));
  let sp = 0, rp = 0;
  items.forEach((it, i) => {
    if (it.tipo !== 'halterofilia') return;
    const sets = registroDe(log, it, i).sets || [];
    it.lineas.forEach((li, j) => {
      const s = sets[j] || {};
      if (r.real && marcadas && !s.done) return;
      const n = Number(num(li.series)) || 1, reps = n * repsNum(li.reps);
      const plan = (r.real ? num(s.plan) : null) ?? kilos(li, maxDe(it.refId), paso);
      const kg = (r.real ? num(s.kg) : null) ?? plan;
      let pct = num(li.pct);
      if (pct != null && plan && kg) pct = pct * kg / plan;
      r.series += n; r.reps += reps;
      if (kg == null) r.parcial = true; else r.volumen += reps * kg;
      if (pct != null) { sp += pct * reps; rp += reps; }
    });
  });
  if (rp) r.intensidad = sp / rp;
  return r;
}

const mismo = (a, b) => (a.exId && a.exId === b.exId) || (a.name || '').trim().toLowerCase() === (b.name || '').trim().toLowerCase();
// Lo que hizo la última vez en ese ejercicio, antes de este entreno.
function ultimaVez(W, L, w, it) {
  const antes = W.filter(x => x.athlete === w.athlete && x.id !== w.id && x.date <= w.date && L[x.id]).sort((a, b) => a.date < b.date ? 1 : -1);
  for (const x of antes) for (let i = 0; i < x.items.length; i++) {
    if (!mismo(x.items[i], it)) continue;
    const sets = (registroDe(L[x.id], x.items[i], i).sets || []).filter(s => s && (num(s.kg) != null || repsNum(s.reps)));
    if (sets.length) return {fecha: x.date, sets};
  }
  return null;
}

// Ejercicios en los que se ha levantado más que el máximo vigente.
function superados(items, log, maxDe) {
  const out = {};
  items.forEach((it, i) => {
    if (it.tipo !== 'halterofilia' || !it.exId) return;
    const max = maxDe(it.exId); if (!max) return;
    (registroDe(log, it, i).sets || []).forEach(s => {
      const kg = s?.done ? num(s.kg) ?? num(s.plan) : null;
      if (kg > max && kg > (out[it.exId]?.kg || 0)) out[it.exId] = {ej: it.exId, name: it.name, antes: max, kg};
    });
  });
  return Object.values(out);
}

/* ---- Importar ejercicios ---- */
const plano = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const tipoDe = s => { const p = plano(s); return /^halterofilia$|^weightlifting$/.test(p) ? 'halterofilia' : /^hipertrofia$|^musculacion$/.test(p) ? 'hipertrofia' : null; };
// Ejercicios cuyas palabras empiezan por lo escrito ("arr col" encuentra Arrancada colgante); primero los que empiezan igual y los del mismo tipo.
function sugerir(E, texto, tipo) {
  const q = plano(texto).replace(/\s+/g, ' '), ps = q.split(' ');
  if (!q) return [];
  const rango = e => (plano(e.name).startsWith(q) ? 0 : 2) + (e.tipo === tipo ? 0 : 1);
  return E.filter(e => { const w = plano(e.name).split(/[^\p{L}\p{N}]+/u); return ps.every(p => w.some(x => x.startsWith(p))); }).sort((a, b) => rango(a) - rango(b));
}
const COLS = {nombre: 'nombre', ejercicio: 'nombre', name: 'nombre', tipo: 'tipo', grupo: 'grupo', 'grupo muscular': 'grupo', musculo: 'grupo', categoria: 'grupo', descripcion: 'descripcion', notas: 'descripcion', maximo: 'referencia', referencia: 'referencia', 'maximo de': 'referencia', '% de': 'referencia'};
function celdas(text) {
  text = String(text).replace(/^\ufeff/, '');
  const primera = text.split(/\r?\n/).find(l => l.trim()) || '';
  const sep = primera.includes('\t') ? '\t' : primera.includes(';') ? ';' : ',';
  const filas = []; let fila = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && !cur.trim()) { q = true; cur = ''; }
    else if (c === sep) { fila.push(cur); cur = ''; }
    else if (c === '\n') { fila.push(cur); filas.push(fila); fila = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  fila.push(cur); filas.push(fila);
  return filas.map(f => f.map(x => x.trim())).filter(f => f.some(Boolean));
}
function parseCSV(text) {
  const filas = celdas(text); if (!filas.length) return [];
  const cab = filas[0].map(c => COLS[plano(c)]);
  // Es cabecera si la primera celda es el título de una columna
  const map = cab.includes('nombre') && cab.filter(Boolean).length === filas[0].filter(Boolean).length ? cab : null;
  const out = [];
  for (const f of map ? filas.slice(1) : filas) {
    const r = {nombre: '', tipo: null, grupo: '', descripcion: '', referencia: ''};
    if (map) f.forEach((c, i) => { if (map[i]) r[map[i]] = map[i] === 'tipo' ? tipoDe(c) : c; });
    else {
      const resto = f.slice(1), t = resto.findIndex(tipoDe);
      if (t >= 0) r.tipo = tipoDe(resto.splice(t, 1)[0]);
      r.nombre = f[0]; r.grupo = resto[0] || ''; r.descripcion = resto.slice(1).filter(Boolean).join(', ');
    }
    if (r.nombre) out.push(r);
  }
  return out;
}
// Excel en español guarda los CSV en Windows-1252; si no es UTF-8 válido, se lee así para no romper tildes y eñes.
const texto = buf => { try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch (_) { return new TextDecoder('windows-1252').decode(buf); } };

const api = {iso, hoy, fecha, sumar, lunes, diasEntre, num, fmt, repsNum, redondear, normItem, marcasDe, maximo, kilos, registroDe, resumen, ultimaVez, superados, parseCSV, sugerir, texto};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Logica = api;
})(typeof window !== 'undefined' ? window : globalThis);
