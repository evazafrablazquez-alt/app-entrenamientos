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
const COLS = {nombre: 'nombre', ejercicio: 'nombre', name: 'nombre', tipo: 'tipo', grupo: 'grupo', 'grupo muscular': 'grupo', musculo: 'grupo', categoria: 'grupo', descripcion: 'descripcion', notas: 'descripcion', maximo: 'referencia', referencia: 'referencia', 'maximo de': 'referencia', '% de': 'referencia'};
function celdas(text) {
  text = String(text).replace(/^\ufeff/, '');
  const lineas = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 10), primera = lineas.find(l => /[\t;,]/.test(l) && l.split(/[\t;,]/).some(c => COLS[plano(c.replace(/"/g, ''))] === 'nombre')) || lineas[0] || '';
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
const ORDEN = ['nombre', 'tipo', 'grupo', 'descripcion', 'referencia'];
// La cabecera puede no estar en la primera fila y traer columnas de más, que se ignoran.
function cabecera(filas) {
  for (let i = 0; i < Math.min(filas.length, 10); i++) {
    const cab = filas[i].map(c => COLS[plano(c)]), si = cab.filter(Boolean).length;
    if (cab.includes('nombre') && (si >= 2 || si === filas[i].filter(Boolean).length)) return {i, map: cab.map((c, j) => cab.indexOf(c) === j ? c : undefined)};
  }
  return null;
}
function leerFilas(filas) {
  const cab = cabecera(filas), out = [];
  for (const f of cab ? filas.slice(cab.i + 1) : filas) {
    const r = {nombre: '', tipo: null, grupo: '', descripcion: '', referencia: ''};
    // Sin títulos: el orden de la plantilla si encaja; si no, el tipo se reconoce donde esté
    const map = cab ? cab.map : tipoDe(f[1]) || (f.length > 2 && !f[1]) || f.length >= 5 ? ORDEN : null;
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
const parseCSV = text => leerFilas(celdas(text));

// Compara una lista con la biblioteca. Una casilla vacía no borra lo que ya había; nada se elimina.
const clave = s => plano(s).replace(/\s+/g, ' ');
function compararLista(E, rows) {
  const exacto = new Map(E.map(e => [e.name.toLowerCase(), e])), parecido = new Map(E.map(e => [clave(e.name), e]));
  const busca = n => exacto.get(n.toLowerCase()) || parecido.get(clave(n));
  const nuevos = new Map(), cambios = [], vistos = new Set(), sinRef = new Set(); let iguales = 0;
  rows.forEach(r => { if (!busca(r.nombre) && !nuevos.has(clave(r.nombre))) nuevos.set(clave(r.nombre), r); });
  const ref = r => {
    if (!r.referencia) return undefined;
    if (clave(r.referencia) === clave(r.nombre)) return '';
    const e = busca(r.referencia); if (e) return e.id;
    if (nuevos.has(clave(r.referencia))) return {nuevo: clave(r.referencia)};
    sinRef.add(r.referencia); return undefined;
  };
  rows.forEach(r => {
    const e = busca(r.nombre); if (!e || vistos.has(e.id)) return; vistos.add(e.id);
    const c = {}, base = ref(r);
    if (r.nombre !== e.name) c.name = r.nombre;
    if (r.tipo && r.tipo !== e.tipo) c.tipo = r.tipo;
    if (r.grupo && r.grupo !== e.group) c.group = r.grupo;
    if (r.descripcion && r.descripcion !== e.desc) c.desc = r.descripcion;
    if (base !== undefined && base !== (e.base === e.id ? '' : e.base || '')) c.base = base;
    if (Object.keys(c).length) cambios.push({e, c}); else iguales++;
  });
  return {nuevos: [...nuevos].map(([k, r]) => ({k, r, base: ref(r)})), cambios, iguales, sinRef: [...sinRef]};
}

/* ---- Excel (.xlsx): un zip con un XML por hoja ---- */
async function abrirZip(buf) {
  const d = new DataView(buf), u = new Uint8Array(buf), out = {}; let p = buf.byteLength - 22;
  while (p >= 0 && d.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('No es un Excel válido');
  let n = d.getUint16(p + 10, true), c = d.getUint32(p + 16, true);
  for (; n--;) {
    const met = d.getUint16(c + 10, true), tam = d.getUint32(c + 20, true), ln = d.getUint16(c + 28, true), lx = d.getUint16(c + 30, true), lc = d.getUint16(c + 32, true), o = d.getUint32(c + 42, true);
    const nombre = new TextDecoder().decode(u.subarray(c + 46, c + 46 + ln)); c += 46 + ln + lx + lc;
    if (!/^xl\/(sharedStrings|worksheets\/[^/]+)\.xml$/i.test(nombre)) continue;
    const ini = o + 30 + d.getUint16(o + 26, true) + d.getUint16(o + 28, true), datos = u.subarray(ini, ini + tam);
    out[nombre] = await new Response(met ? new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : datos).text();
  }
  return out;
}
const ENT = {lt: '<', gt: '>', amp: '&', quot: '"', apos: "'"};
const deXml = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (t, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? t);
const textoXml = s => [...s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => deXml(m[1])).join('');
async function parseXLSX(buf) {
  const z = await abrirZip(buf), lim = s => s.replace(/<(\/?)[\w-]+:/g, '<$1');
  const com = [...lim(z['xl/sharedStrings.xml'] || '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => textoXml(m[1]));
  const hojas = Object.keys(z).filter(k => /worksheets/.test(k)).sort((a, b) => a.localeCompare(b, 'en', {numeric: true})).map(k => [...lim(z[k]).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, r]) => {
    const f = [];
    for (const [, at, x = ''] of (r || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = /\br="([A-Z]+)/.exec(at), t = /\bt="(\w+)"/.exec(at)?.[1], v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(x)?.[1];
      const i = col ? [...col[1]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : f.length;
      f[i] = (t === 's' ? com[+v] || '' : t === 'inlineStr' ? textoXml(x) : t === 'e' ? '' : deXml(v || '')).trim();
    }
    return Array.from(f, c => c || '');
  }).filter(f => f.some(Boolean)));
  return leerFilas(hojas.find(cabecera) || hojas.find(h => h.length) || []);
}
// Excel en español guarda los CSV en Windows-1252; si no es UTF-8 válido, se lee así para no romper tildes y eñes.
const texto = buf => { try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch (_) { return new TextDecoder('windows-1252').decode(buf); } };

const api = {iso, hoy, fecha, sumar, lunes, diasEntre, num, fmt, repsNum, redondear, normItem, marcasDe, maximo, kilos, registroDe, resumen, ultimaVez, superados, parseCSV, parseXLSX, compararLista, texto};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Logica = api;
})(typeof window !== 'undefined' ? window : globalThis);
