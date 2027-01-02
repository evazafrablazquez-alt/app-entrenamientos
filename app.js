'use strict';
{
const X = window.Logica;
const {num, fmt} = X;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
const clone = o => JSON.parse(JSON.stringify(o));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fd = (s, o) => X.fecha(s).toLocaleDateString('es-ES', o);
const corta = s => fd(s, {day:'numeric', month:'short', ...(s.slice(0, 4) !== X.hoy().slice(0, 4) ? {year:'numeric'} : {})});
const larga = s => cap(fd(s, {weekday:'long', day:'numeric', month:'long'}));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const app = $('#app');
const MAX_VIDEO = 50 * 1024 * 1024;
const store = {get(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}}, set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}, del(k){try{localStorage.removeItem(k)}catch(_){}}};
const ICO = {semana:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>', calendario:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9.5h16M9.5 9.5V20M14.7 9.5V20M4 14.8h16"/>', marcas:'<path d="M4 19h16M5 15l5-5 3 3 6-7M15 6h4v4"/>', ejercicios:'<path d="M2 12h20M5 8v8M8 6v12M16 6v12M19 8v8"/>', perfil:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', atletas:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3-5.5 6.500-5.500s5.900 1.900 6.500 5.500M16 4.800a3.500 3.500 0 010 6.400M18 15c2 .8 3.200 2.400 3.500 5"/>', nuevo:'<circle cx="12" cy="12" r="8.500"/><path d="M12 8v8M8 12h8"/>', izq:'<path d="M15 6l-6 6 6 6"/>', der:'<path d="M9 6l6 6-6 6"/>', x:'<path d="M7 7l10 10M17 7L7 17"/>', arriba:'<path d="M12 19V5M6 11l6-6 6 6"/>', video:'<rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3"/>'};
const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;

const cfg = window.APP_CONFIG || {};
let sb = null, session = null, me = null, trainer = null;
let athletes = [], W = [], L = {}, E = [], M = [], V = [], loaded = false, err = '';
let diaVista = null, lunesSel = X.lunes(X.hoy()), mesSel = X.hoy().slice(0, 7), diaSel = X.hoy(), calAtleta = '';
let draft = null, work = null, selAthlete = store.get('vch-atleta'), marcaSel = null, calc = {ej:'', pct:''}, q = '', qTipo = '', exEdit = null, importar = null;
const rechazados = new Set();

const toast = t => { const m = $('#msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => m.style.display = 'none', 3200); };
const fail = (what, e) => toast(/fetch|network|load failed/i.test(e?.message || '') ? what + ': no hay conexión. Prueba otra vez.' : what + ': ' + (e?.message || e));
const isCoach = () => me?.rol === 'entrenador';
// La migración 003 añade perfiles.redondeo: si no está, se ocultan las funciones que dependen de ella.
const mig = () => !!me && 'redondeo' in me;
const conMarcas = () => mig();
const nombreDe = p => p ? (p.nombre || p.email || '') : '';
const atleta = id => id === me.id ? me : athletes.find(a => a.id === id);
const paso = id => Number(atleta(id)?.redondeo) || 0.5;
const maxDe = id => ej => X.maximo(M, id, ej)?.kg || null;
const ejer = id => E.find(e => e.id === id);
const buscaEj = n => E.find(e => e.name.toLowerCase() === String(n || '').trim().toLowerCase());
const puedeBiblioteca = () => isCoach() || !!me?.gestiona_biblioteca;
const duenoBiblioteca = () => isCoach() ? me.id : me.entrenador_id;
const TIPOS = {halterofilia:'Halterofilia', hipertrofia:'Hipertrofia'};

/* ---------- RUTAS ---------- */
const TABS = () => isCoach()
  ? [['atletas','Atletas'],['calendario','Calendario'],['nuevo','Crear'],['ejercicios','Ejercicios'],['perfil','Perfil']]
  : [['semana','Semana'],['calendario','Calendario'],...(mig() ? [['marcas','Marcas']] : []),['ejercicios','Ejercicios'],['perfil','Perfil']];
function ruta() {
  const h = (location.hash || '').slice(1), i = h.indexOf('-');
  const v = i < 0 ? h : h.slice(0, i), id = i < 0 ? null : h.slice(i + 1);
  const ok = isCoach() ? ['atletas','atleta','atletamarcas','atletaajustes','calendario','nuevo','editar','entreno','ejercicios','perfil'] : ['semana','calendario','marcas','entreno','ejercicios','perfil'];
  return ok.includes(v) ? {v, id} : {v:ok[0], id:null};
}
const ir = h => { if (location.hash === '#' + h) render(); else location.hash = h; };
let desde = null; // de dónde se abrió el entreno, para volver ahí

/* ---------- DATOS ---------- */
const fromW = r => ({id:r.id, title:r.titulo, date:r.fecha, notes:r.notas || '', items:(r.items || []).map(X.normItem), athlete:r.atleta_id, orig:r.fecha_original || null});
const fromL = r => ({done:r.hecho, doneAt:r.hecho_at, rpe:r.esfuerzo || '', comment:r.comentario || '', items:r.items || [], videos:r.videos || [], updatedAt:r.updated_at});
const fromE = r => ({id:r.id, name:r.nombre, group:r.grupo || '', desc:r.descripcion || '', tipo:r.tipo || '', base:r.base_id || ''});
const fromM = r => ({id:r.id, atleta:r.atleta_id, ej:r.ejercicio_id, kg:Number(r.kg), fecha:r.fecha, creado:r.created_at, por:r.creado_por});
const fromV = r => ({id:r.id, atleta:r.atleta_id, tipo:r.tipo, titulo:r.titulo, fecha:r.fecha, lugar:r.lugar || '', notas:r.notas || '', por:r.creado_por});

async function loadProfile() {
  const {data, error} = await sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) { err = 'No se pudo cargar tu perfil: ' + error.message; return; }
  me = data;
  if (!me) { err = 'Tu cuenta no tiene perfil todavía. Cierra sesión y vuelve a entrar.'; return; }
  trainer = null;
  if (me.entrenador_id) trainer = (await sb.from('perfiles').select('*').eq('id', me.entrenador_id).maybeSingle()).data;
}

// Supabase devuelve como mucho 1000 filas por consulta: se piden por páginas.
async function todas(tabla, orden = 'id') {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const {data, error} = await sb.from(tabla).select('*').order(orden).range(i, i + 999);
    if (error) return {error};
    out.push(...data);
    if (data.length < 1000) return {data: out};
  }
}

async function loadAll() {
  if (!me) return;
  const vacio = Promise.resolve({data:[]});
  const [w, l, e, m, v, a] = await Promise.all([todas('entrenamientos'), todas('registros', 'entrenamiento_id'), todas('ejercicios'),
    mig() ? todas('maximos') : vacio, mig() ? todas('eventos') : vacio,
    isCoach() ? sb.from('perfiles').select('*').eq('entrenador_id', me.id) : vacio]);
  const bad = [w, l, e, m, v, a].find(r => r.error);
  if (bad) {
    if (loaded) return fail('No se pudo actualizar', bad.error);
    err = 'No se pudieron cargar los datos: ' + bad.error.message; return render();
  }
  err = '';
  W = w.data.map(fromW).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
  L = {}; l.data.forEach(r => L[r.entrenamiento_id] = fromL(r));
  E = e.data.map(fromE).sort((x, y) => x.name.localeCompare(y.name, 'es'));
  M = m.data.map(fromM);
  V = v.data.map(fromV).sort((x, y) => x.fecha < y.fecha ? -1 : 1);
  athletes = a.data.sort((x, y) => nombreDe(x).localeCompare(nombreDe(y), 'es'));
  loaded = true; render(); revisarAvisos();
}

async function saveLog(id, l, okMsg) {
  const row = {entrenamiento_id:id, hecho:!!l.done, hecho_at:l.doneAt || null, esfuerzo:l.rpe || '', comentario:l.comment || '', items:l.items || [], videos:l.videos || [], updated_at:new Date().toISOString()};
  const {error} = await sb.from('registros').upsert(row);
  if (error) { fail('No se pudo guardar', error); return false; }
  L[id] = clone({...l, updatedAt:row.updated_at});
  store.del('vch-reg-' + id); if (work?.id === id) work = {id, log:clone(l), sucio:false};
  toast(okMsg); render(); return true;
}

// Enlaces temporales (1 h) para fotos y vídeos privados
const urls = {}, pidiendo = new Set();
const url = (b, p) => { const u = urls[b + '/' + p]; return u && u.hasta > Date.now() ? u.url : null; };
async function firmar(bucket, paths) {
  const need = [...new Set(paths)].filter(p => p && !url(bucket, p) && !pidiendo.has(bucket + p));
  if (!need.length) return;
  need.forEach(p => pidiendo.add(bucket + p));
  const {data} = await sb.storage.from(bucket).createSignedUrls(need, 3600);
  (data || []).forEach(d => { if (d.signedUrl) { urls[bucket + '/' + d.path] = {url:d.signedUrl, hasta:Date.now() + 50 * 60e3}; pidiendo.delete(bucket + d.path); } });
  if ((data || []).some(d => d.signedUrl)) render();
}
const okUrl = u => u && /^(https:|data:image|blob:)/.test(u) ? u : null;
function avatar(p, cls = '') {
  const u = p?.foto && okUrl(url('fotos', p.foto));
  if (p?.foto && !u) firmar('fotos', [p.foto]);
  return `<span class="av ${cls}">${u ? `<img src="${esc(u)}" alt="">` : esc((nombreDe(p).trim().charAt(0) || '?').toUpperCase())}</span>`;
}

/* ---------- VENTANA DE CONFIRMACIÓN ---------- */
let dlgFin = null;
function preguntar(html, botones) { // botones: [[valor, texto, clase]]
  dlgFin?.(null);
  const antes = document.activeElement;
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<div role="dialog" aria-modal="true" tabindex="-1">${html}<div class="row" style="margin-top:18px">${botones.map(([v, t, c]) => `<button data-dlg="${v}" class="${c || ''}">${t}</button>`).join('')}</div></div>`;
    d.classList.remove('hidden'); d.firstChild.focus();
    dlgFin = v => { d.classList.add('hidden'); d.innerHTML = ''; dlgFin = null; antes?.focus?.(); res(v); };
  });
}
$('#dlg').addEventListener('click', e => { const b = e.target.closest('[data-dlg]'); if (b) dlgFin(b.dataset.dlg); else if (e.target.id === 'dlg') dlgFin(null); });
addEventListener('keydown', e => { if (e.key === 'Escape' && dlgFin) dlgFin(null); });
const seguro = (t, si) => preguntar(`<h2>${t}</h2>`, [['si', si, 'del'], ['no', 'Cancelar', 'sec']]).then(v => v === 'si');

/* ---------- PINTAR ---------- */
// Al repintar se conserva el campo en el que se está escribiendo.
function render() {
  const f = document.activeElement, id = f && app.contains(f) ? f.id : '';
  let sel = null; try { sel = [f.selectionStart, f.selectionEnd]; } catch (_) {}
  const valor = id && f.matches('input:not([type=file]):not([type=checkbox]),textarea,select') ? f.value : null;
  pintar();
  const n = id && document.getElementById(id);
  if (n && n !== document.activeElement) { if (valor != null && n.matches('[data-libre]')) n.value = valor; n.focus({preventScroll:true}); if (sel && sel[0] != null) try { n.setSelectionRange(...sel); } catch (_) {} }
}
function pintar() {
  const listo = !!(me && me.nombre && (isCoach() || me.entrenador_id)), {v, id} = ruta();
  const nav = $('#nav'); nav.classList.toggle('hidden', !session || !listo);
  if (listo) {
    const act = {entreno:isCoach() ? 'atletas' : 'semana', editar:'nuevo', atleta:'atletas', atletamarcas:'atletas', atletaajustes:'atletas'}[v] || v;
    nav.innerHTML = TABS().map(([k, n]) => `<a href="#${k}" ${k === act ? 'class="on" aria-current="page"' : ''}>${ico(k)}${n}</a>`).join('');
  }
  const aviso = t => { app.innerHTML = `<div class="card empty">${t}</div>`; };
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL === 'PENDIENTE') return aviso('La app aún no está conectada a la base de datos.');
  if (!sb) return aviso('No se pudo cargar la app. Revisa tu conexión y recarga.');
  if (!session) return renderAuth();
  if (err) return aviso(esc(err) + '<p><button id="reint">Reintentar</button> <button class="sec" id="salir">Salir</button></p>');
  if (!me) { app.innerHTML = '<p class="empty">Cargando…</p>'; return; }
  if (!me.nombre) return renderName();
  if (!isCoach() && !me.entrenador_id) return renderJoin();
  if (!loaded) { app.innerHTML = '<p class="empty">Cargando…</p>'; return; }
  if (v !== 'entreno') desde = v === 'nuevo' || v === 'editar' ? desde : (location.hash || '#' + v).slice(1);
  const P = {semana:() => renderSemana(me.id), calendario:renderCal, marcas:() => renderMarcas(me.id), entreno:() => renderEntreno(id), ejercicios:renderLib, perfil:renderPerfil, atletas:renderAtletas,
    atleta:() => renderSemana(id), atletamarcas:() => renderMarcas(id), atletaajustes:() => renderAjustes(id), nuevo:() => renderEditor(null), editar:() => renderEditor(id)};
  P[v]();
}

let authMode = 'in';
function renderAuth() {
  app.innerHTML = `<div style="max-width:400px;margin:24px auto"><img src="icons/logo-v3.png" alt="VCH" class="logo"><h1 style="margin-top:22px">${authMode === 'in' ? 'VCH <em>Entrenamientos</em>' : 'Crear cuenta'}</h1>
  <form id="authf"><label for="a-email">Email</label><input data-libre id="a-email" type="email" autocomplete="email" required>
  <label for="a-pass">Contraseña</label><input data-libre id="a-pass" type="password" autocomplete="${authMode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required>
  <button type="submit" class="big" style="margin-top:20px">${authMode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
  <button type="button" class="sec big" id="swmode" style="margin-top:10px">${authMode === 'in' ? 'Es mi primera vez' : 'Ya tengo cuenta'}</button>
  ${authMode === 'in' ? '<button type="button" class="txt big" id="forgot">He olvidado la contraseña</button>' : ''}
  <p id="authst" class="mut" role="status"></p></form></div>`;
}
function renderName() {
  app.innerHTML = `<div style="max-width:400px;margin:40px auto"><h1>¿Cómo te llamas?</h1><p class="mut">${isCoach() ? 'Tus atletas verán este nombre.' : 'Tu entrenador verá este nombre.'}</p>
  <form id="namef"><label for="p-name">Nombre</label><input data-libre id="p-name" autocomplete="name" required maxlength="60"><button type="submit" class="big" style="margin-top:18px">Continuar</button></form></div>`;
}
function renderJoin() {
  app.innerHTML = `<div style="max-width:400px;margin:40px auto"><h1>Conéctate con tu entrenador</h1><p class="mut">Pídele su código de 6 caracteres y escríbelo aquí.</p>
  <form id="joinf"><label for="j-code">Código del entrenador</label><input data-libre id="j-code" autocomplete="off" autocapitalize="characters" maxlength="6" required style="text-transform:uppercase;letter-spacing:.2em;font-size:22px">
  <button type="submit" class="big" style="margin-top:18px">Conectar</button><p id="joinst" class="mut" role="status"></p></form><button class="txt big" id="salir">Salir</button></div>`;
}

/* ---------- SEMANA ---------- */
const hecho = w => !!L[w.id]?.done;
const atrasado = w => !hecho(w) && w.date < X.hoy();
const tiposDe = w => { const n = {halterofilia:0, hipertrofia:0}; w.items.forEach(i => n[i.tipo]++); return Object.keys(n).filter(k => n[k]).map(k => TIPOS[k]).join(' + '); };
const puntos = (ws, ev) => `<span class="pts">${ws.slice(0, 3).map(w => `<i class="pt ${hecho(w) ? 'h' : atrasado(w) ? 'r' : ''}"></i>`).join('')}${ev.some(e => e.tipo === 'competicion') ? '<i class="pt c"></i>' : ev.length ? '<i class="pt v"></i>' : ''}</span>`;
const etiqueta = w => hecho(w) ? '<span class="tag a">Hecho</span>' : w.date === X.hoy() ? '<span class="tag a">Hoy</span>' : atrasado(w) ? '<span class="tag r">Atrasado</span>' : '';
const fila = (w, conNombre) => `<a class="it ${hecho(w) ? 'hecho' : ''}" href="#entreno-${esc(w.id)}"><div class="grow"><h3>${esc(w.title || 'Entrenamiento')}</h3><div class="mut">${conNombre ? esc(nombreDe(atleta(w.athlete))) + ' · ' : ''}${tiposDe(w) || plural(w.items.length, 'ejercicio', 'ejercicios')}${w.orig ? ` · movido desde el ${corta(w.orig)}` : ''}</div></div>${etiqueta(w)}</a>`;
const eventosDe = id => V.filter(e => !e.atleta || e.atleta === id);
const cuenta = f => { const n = X.diasEntre(X.hoy(), f); return n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : n > 0 ? `Faltan ${n} días` : corta(f); };
const evento = (e, borrar) => `<div class="ev"><i class="pt ${e.tipo === 'competicion' ? 'c' : 'v'}"></i><div class="grow"><h3>${esc(e.titulo)}</h3><div class="mut">${larga(e.fecha)}${e.lugar ? ' · ' + esc(e.lugar) : ''}${isCoach() ? ' · ' + esc(e.atleta ? nombreDe(atleta(e.atleta)) : 'Todos') : ''}</div>${e.notas ? `<div class="mut pre">${esc(e.notas)}</div>` : ''}</div>
  <span class="tag ${e.fecha >= X.hoy() ? 'a' : ''}">${cuenta(e.fecha)}</span>${borrar && (isCoach() || e.por === me.id) ? `<button class="ico txt" data-delev="${esc(e.id)}" aria-label="Borrar ${esc(e.titulo)}" style="margin:-10px -8px 0 0">${ico('x')}</button>` : ''}</div>`;

function cabAtleta(id, tab) {
  const a = atleta(id);
  return `<div><a class="back" href="#atletas">${ico('izq')}Atletas</a><div class="row nw" style="gap:14px">${avatar(a)}<h1 class="grow">${esc(nombreDe(a))}</h1></div></div>
  <div class="seg"><a href="#atleta-${esc(id)}" class="${tab === 'semana' ? 'on' : ''}">Entrenos</a>${mig() ? `<a href="#atletamarcas-${esc(id)}" class="${tab === 'marcas' ? 'on' : ''}">Marcas</a>` : ''}<a href="#atletaajustes-${esc(id)}" class="${tab === 'ajustes' ? 'on' : ''}">Ajustes</a></div>`;
}
const existe = id => { if (atleta(id)) return true; ir('atletas'); return false; };

function renderSemana(id) {
  const coach = isCoach(); if (coach) { if (!existe(id)) return; selAthlete = id; store.set('vch-atleta', id); }
  if (diaVista) lunesSel = X.lunes(diaVista);
  const dv = diaVista, t = X.hoy(), ini = lunesSel, dias = [...Array(7)].map((_, i) => X.sumar(ini, i)), fin = dias[6], actual = ini === X.lunes(t);
  const mios = W.filter(w => w.athlete === id), sem = mios.filter(w => w.date >= ini && w.date <= fin), ev = eventosDe(id);
  const n = sem.filter(hecho).length, sig = sem.find(w => !hecho(w) && w.date >= t) || sem.find(w => !hecho(w));
  const tarde = actual ? mios.filter(w => atrasado(w) && w.date < ini).reverse() : [];
  const comp = ev.find(e => e.tipo === 'competicion' && e.fecha >= t), avisos = ev.filter(e => e.tipo === 'aviso' && e.fecha >= t && X.diasEntre(t, e.fecha) <= 14);
  const h = new Date().getHours();
  app.innerHTML = `<div class="stack">
  ${coach ? cabAtleta(id, 'semana') : `<div class="row nw between" style="align-items:flex-start"><div><div class="over">${larga(t)}</div><h1 style="margin-top:6px">${h < 6 || h >= 21 ? 'Buenas noches' : h < 14 ? 'Buenos días' : 'Buenas tardes'}, <em>${esc(me.nombre.split(' ')[0])}</em></h1></div><a href="#perfil" aria-label="Tu perfil">${avatar(me)}</a></div>`}
  ${coach ? '' : avisosHtml(true)}
  <div><div class="seg" style="margin-bottom:16px"><button id="vsemana" class="${dv ? '' : 'on'}" aria-pressed="${!dv}">Semana</button><button id="vdia" class="${dv ? 'on' : ''}" aria-pressed="${!!dv}">Día</button></div>
  <div class="row nw between"><button class="ico sec" id="semant" aria-label="${dv ? 'Día' : 'Semana'} anterior">${ico('izq')}</button><div style="text-align:center"><strong>${dv ? larga(dv) : `${corta(ini)} – ${corta(fin)}`}</strong>${dv === t || (!dv && actual) ? `<div class="mut">${dv ? 'Hoy' : 'Esta semana'}</div>` : `<div><button class="txt" id="semhoy" style="min-height:32px">${dv ? 'Ir a hoy' : 'Ir a esta semana'}</button></div>`}</div><button class="ico sec" id="semsig" aria-label="${dv ? 'Día' : 'Semana'} siguiente">${ico('der')}</button></div>
  <div class="dias" style="margin-top:14px">${dias.map(d => `<a href="#" data-dia="${d}" class="${d === t ? 'hoy' : ''} ${d === dv ? 'sel' : ''}" ${d === dv ? 'aria-current="date"' : ''} aria-label="Ver ${larga(d).toLowerCase()}"><small>${'LMXJVSD'[dias.indexOf(d)]}</small><span class="num">${X.fecha(d).getDate()}</span>${puntos(sem.filter(w => w.date === d), ev.filter(e => e.fecha === d))}</a>`).join('')}</div></div>
  ${dv ? diaHtml(dv, sem.filter(w => w.date === dv), ev.filter(e => e.fecha === dv)) + '</div>' : `${sem.length ? `<div class="card"><div class="row between nw"><span class="mut">${actual ? 'Esta semana' : 'Hechos en la semana'}</span><span class="num" style="font-size:28px">${n}<span class="mut" style="font-size:18px"> / ${sem.length}</span></span></div><div class="barra" style="margin:12px 0">${sem.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div><div class="mut">${n === sem.length ? 'Semana completa.' : `Siguiente: <strong style="color:var(--ink)">${esc(sig.title)}</strong>, ${sig.date === t ? 'hoy' : fd(sig.date, {weekday:'long'})}.`}</div></div>` : ''}
  ${comp ? `<div class="card row nw"><i class="pt c"></i><div class="grow"><h3>${esc(comp.titulo)}</h3><div class="mut">${larga(comp.fecha)}</div></div><div style="text-align:right"><span class="num" style="font-size:28px;color:var(--acc)">${X.diasEntre(t, comp.fecha) || 'Hoy'}</span>${comp.fecha > t ? `<div class="mut">${comp.fecha === X.sumar(t, 1) ? 'día' : 'días'}</div>` : ''}</div></div>` : ''}
  ${avisos.map(e => `<div class="nota"><strong>${esc(e.titulo)}</strong> · ${larga(e.fecha)}${e.notas ? `<div class="pre">${esc(e.notas)}</div>` : ''}</div>`).join('')}
  ${tarde.length ? `<details class="card"><summary style="color:var(--alert)">${plural(tarde.length, 'entreno atrasado', 'entrenos atrasados')} de semanas anteriores</summary>${tarde.map(w => `<div class="mut" style="margin-top:10px">${larga(w.date)}</div>${fila(w)}`).join('')}</details>` : ''}
  <div>${dias.map(d => { const ws = sem.filter(w => w.date === d), es = ev.filter(e => e.fecha === d);
    return `<div class="dia ${d === t ? 'hoy' : ''} ${ws.length || es.length ? '' : 'libre'}" id="d-${d}"><div class="fec"><span class="num">${X.fecha(d).getDate()}</span><small>${fd(d, {weekday:'short'})}</small></div><div class="grow" style="align-self:center">${es.map(e => `<div class="it"><i class="pt ${e.tipo === 'competicion' ? 'c' : 'v'}"></i><div><h3>${esc(e.titulo)}</h3><div class="mut">${e.tipo === 'competicion' ? 'Competición' : 'Aviso'}${e.lugar ? ' · ' + esc(e.lugar) : ''}</div></div></div>`).join('')}${ws.map(w => fila(w)).join('') || (es.length ? '' : '<span class="mut">Sin entreno</span>')}</div>${coach ? `<button class="ico txt" data-crear="${d}" aria-label="Crear entreno el ${larga(d)}" style="align-self:center">${ico('nuevo')}</button>` : ''}</div>`; }).join('')}</div>
  ${coach && sem.length ? `<button class="sec big" id="copsem">Copiar esta semana a otra</button>` : ''}</div>`}`;
}
// Vista de un día: el contenido completo de cada entreno, para leerlo de un vistazo
function diaHtml(d, ws, ev) {
  return `${ev.length ? `<div>${ev.map(e => evento(e)).join('')}</div>` : ''}
  ${ws.map(w => { const l = work?.id === w.id ? work.log : L[w.id] || {}; let tipo = null;
    return `<section class="stack" style="gap:14px"><div><div class="row nw between"><h2>${esc(w.title || 'Entrenamiento')}</h2>${etiqueta(w)}</div>${w.orig ? `<div class="mut" style="margin-top:4px">Movido desde el ${corta(w.orig)}.</div>` : ''}${w.notes ? `<p class="mut pre">${esc(w.notes)}</p>` : ''}</div>
    <a class="btn big" href="#entreno-${esc(w.id)}">${isCoach() ? 'Abrir entreno' : hecho(w) ? 'Ver lo que hice' : 'Entrenar y apuntar'}</a>
    ${resumenHtml(w, l)}${w.items.map((it, i) => { const c = it.tipo !== tipo ? `<div class="tipo over ${it.tipo === 'halterofilia' ? 'on' : ''}">${TIPOS[it.tipo]}</div>` : ''; tipo = it.tipo; return c + ejercicioHtml(w, it, i, l, false); }).join('')}</section>`; }).join('')}
  ${ws.length ? '' : `<div class="card empty">${ev.length ? 'Sin entreno este día.' : 'Día libre: no hay entreno.'}</div>`}
  ${isCoach() ? `<button class="${ws.length ? 'sec ' : ''}big" data-crear="${d}">Crear entreno este día</button>` : ''}`;
}

async function copiarSemana(id) {
  const ini = lunesSel, ws = W.filter(w => w.athlete === id && w.date >= ini && w.date <= X.sumar(ini, 6)), dest = {f:X.sumar(ini, 7), a:[id]};
  const cuantos = () => { const l = X.lunes(dest.f), n = W.filter(w => dest.a.includes(w.athlete) && w.date >= l && w.date <= X.sumar(l, 6)).length; return `Se copiará a la semana del ${corta(l)}.${n ? ` Ojo: ya hay ${plural(n, 'entreno', 'entrenos')} en ella; se sumarán.` : ''}`; };
  const p = preguntar(`<h2>Copiar ${plural(ws.length, 'entreno', 'entrenos')}</h2><p class="mut">Se copian sin lo que haya registrado el atleta. Luego puedes ajustar cada uno.</p><label for="cs-f">Cualquier día de la semana de destino</label><input type="date" id="cs-f" value="${dest.f}"><div class="lab">Para</div>${athletes.map(a => `<label class="chk"><input type="checkbox" data-csa="${esc(a.id)}" ${a.id === id ? 'checked' : ''}>${esc(nombreDe(a))}</label>`).join('')}<p id="cs-n">${cuantos()}</p>`, [['si','Copiar'],['no','Cancelar','sec']]);
  $('#dlg').onchange = () => { dest.f = $('#cs-f').value || dest.f; dest.a = $$('[data-csa]').filter(x => x.checked).map(x => x.dataset.csa); $('#cs-n').textContent = cuantos(); };
  const r = await p; $('#dlg').onchange = null;
  if (r !== 'si') return;
  if (!dest.a.length) return toast('Elige al menos un atleta');
  const dif = X.diasEntre(ini, X.lunes(dest.f));
  if (!dif && dest.a.length === 1 && dest.a[0] === id) return toast('Elige una semana distinta');
  const rows = dest.a.flatMap(a => ws.map(w => ({id:uid(), titulo:w.title, fecha:X.sumar(w.date, dif), notas:w.notes, items:w.items, atleta_id:a, entrenador_id:me.id})));
  const {error} = await sb.from('entrenamientos').insert(rows);
  if (error) return fail('No se pudo copiar', error);
  diaVista = null; lunesSel = X.lunes(dest.f); toast(plural(rows.length, 'entreno copiado', 'entrenos copiados')); await loadAll();
}

/* ---------- UN ENTRENO ---------- */
const reg = (log, it, i) => X.registroDe(log, it, i);
function abrir(w) {
  if (work?.id === w.id) return;
  const d = store.get('vch-reg-' + w.id), l = d || clone(L[w.id] || {done:false, rpe:'', comment:'', items:[], videos:[]});
  l.items = w.items.map((it, i) => ({result:'', sets:[], ...reg(l, it, i), id:it.id}));
  work = {id:w.id, log:l, sucio:!!d};
}
const guardaBorrador = () => { work.sucio = true; store.set('vch-reg-' + work.id, work.log); const s = $('#sucio'); if (s) s.textContent = 'Tienes cambios sin guardar.'; };
const planDe = (w, it, li) => X.kilos(li, maxDe(w.athlete)(it.refId), paso(w.athlete));
const nSeries = it => it.lineas.reduce((a, l) => a + (num(l.series) || 0), 0) || 3;

function resumenHtml(w, log) {
  if (!w.items.some(i => i.tipo === 'halterofilia')) return '';
  const r = X.resumen(w.items, log, maxDe(w.athlete), paso(w.athlete)); if (!r.series) return '';
  return `<div class="card"><div class="row between"><span class="mut">Halterofilia · ${r.real ? 'realizado' : 'previsto'}</span>${r.parcial ? '<span class="mut">Volumen parcial: faltan kilos</span>' : ''}</div><div class="stats" style="margin-top:10px"><div><small>Intensidad</small><span class="num">${r.intensidad == null ? '–' : fmt(Math.round(r.intensidad * 10) / 10) + ' %'}</span></div><div><small>Volumen</small><span class="num">${r.volumen ? fmt(Math.round(r.volumen)) + ' kg' : '–'}</span></div><div><small>Reps</small><span class="num">${r.reps}</span></div><div><small>Series</small><span class="num">${r.series}</span></div></div></div>`;
}

function ejercicioHtml(w, it, i, log, edita) {
  const r = reg(log, it, i), ex = ejer(it.exId) || buscaEj(it.name), sets = r.sets || [], ref = it.refId && ejer(it.refId), mx = maxDe(w.athlete)(it.refId);
  let h = `<div class="card"><div class="row nw between" style="align-items:flex-start"><h3 style="font-size:17px">${esc(it.name || 'Ejercicio')}</h3>${it.rest ? `<span class="mut" style="flex:none">desc. ${esc(it.rest)}</span>` : ''}</div>`;
  if (it.notes) h += `<div class="mut pre">${esc(it.notes)}</div>`;
  if (ex?.desc) h += `<details><summary>Cómo se hace</summary><p class="mut pre">${esc(ex.desc)}</p></details>`;
  if (it.tipo === 'halterofilia') {
    const conPct = it.lineas.some(l => num(l.pct) != null && num(l.kg) == null);
    if (conPct) h += `<div class="mut" style="margin:4px 0 8px">${mx ? `% sobre ${esc(ref?.name || 'el máximo')}: ${fmt(mx)} kg` : ref ? `Falta el máximo de ${esc(ref.name)} para calcular los kilos.${mig() ? ` <a href="#${isCoach() ? 'atletamarcas-' + esc(w.athlete) : 'marcas'}" data-ponmax="${esc(it.refId)}">Añadirlo</a>` : ''}` : 'El entrenador no ha indicado de qué máximo sale el %.'}</div>`;
    it.lineas.forEach((li, j) => {
      const s = sets[j] || {}, plan = (log?.done ? num(s.plan) : null) ?? planDe(w, it, li), pct = num(li.pct);
      const c1 = `<span class="num">${esc(li.series || 1)} × ${esc(li.reps || '–')}</span>`, c2 = `<span class="num">${pct != null ? fmt(pct) + ' <small>%</small>' : ''}</span>`;
      h += edita ? `<div class="lin"><input type="checkbox" class="tick" id="s-${i}-${j}-done" data-s="done" data-i="${i}" data-j="${j}" ${s.done ? 'checked' : ''} aria-label="Línea ${j + 1} hecha">${c1}${c2}<div class="kgi"><input id="s-${i}-${j}-kg" data-s="kg" data-i="${i}" data-j="${j}" inputmode="decimal" autocomplete="off" value="${esc(s.kg)}" placeholder="${plan != null ? fmt(plan) : ''}" aria-label="Kilos de la línea ${j + 1}" class="kgin"><small class="mut">kg</small></div></div>`
        : `<div class="lin ro">${c1}${c2}<div class="kg">${s.done && num(s.kg) != null && num(s.kg) !== plan ? `<span class="num">${fmt(num(s.kg))} <small>kg</small></span><div class="mut">previsto ${plan != null ? fmt(plan) : '–'}</div>` : `<span class="num">${plan != null ? fmt(plan) : '–'} <small>kg</small></span>`}${s.done ? '<div class="mut">Hecho</div>' : ''}</div></div>`;
    });
  } else {
    const obj = it.lineas.map(l => [l.series && plural(l.series, 'serie', 'series'), l.reps && l.reps + ' reps', num(l.kg) != null && fmt(num(l.kg)) + ' kg'].filter(Boolean).map(esc).join(' · ')).filter(Boolean).join(' / ');
    if (obj) h += `<div style="margin-top:4px">${obj}</div>`;
    const ult = X.ultimaVez(W, L, w, it);
    if (ult) h += `<div class="mut">Última vez (${corta(ult.fecha)}): ${ult.sets.map(s => esc(`${s.kg || '–'} × ${s.reps || '–'}`)).join(', ')}</div>`;
    if (edita) {
      const n = Math.min(20, Math.max(sets.length, nSeries(it))), porSerie = it.lineas.flatMap(l => Array(num(l.series) || 1).fill(l));
      h += `<div class="set h"><span></span><span>Kg</span><span>Reps</span><span></span></div>`;
      for (let j = 0; j < n; j++) { const s = sets[j] || {}, o = porSerie[j] || porSerie[0] || {}, u = ult?.sets[j] || ult?.sets.at(-1);
        h += `<div class="set"><span class="mut" style="text-align:center">${j + 1}</span><input id="s-${i}-${j}-kg" data-s="kg" data-i="${i}" data-j="${j}" inputmode="decimal" autocomplete="off" value="${esc(s.kg)}" placeholder="${esc(o.kg || u?.kg || '')}" aria-label="Kilos, serie ${j + 1}"><input id="s-${i}-${j}-reps" data-s="reps" data-i="${i}" data-j="${j}" inputmode="numeric" autocomplete="off" value="${esc(s.reps)}" placeholder="${esc(o.reps || '')}" aria-label="Repeticiones, serie ${j + 1}">${j === 0 ? '<span></span>' : `<button class="ico txt" data-igual="${i}" data-j="${j}" aria-label="Repetir la serie anterior" title="Igual que la anterior">Igual</button>`}</div>`; }
      h += `<div class="row"><button class="txt" data-masserie="${i}">+ Serie</button></div>`;
    } else if (sets.some(s => s?.kg || s?.reps)) h += `<p><strong>Hizo:</strong> ${sets.filter(s => s?.kg || s?.reps).map(s => esc(`${s.kg || '–'} kg × ${s.reps || '–'}`)).join(' · ')}</p>`;
  }
  if (r.result) h += `<p class="mut">${esc(r.result)}</p>`;
  return h + '</div>';
}

function renderEntreno(id) {
  const w = W.find(x => x.id === id);
  if (!w) { app.innerHTML = `<div class="card empty">Este entrenamiento ya no existe.<p><a class="btn" href="#">Volver</a></p></div>`; return; }
  const coach = isCoach(); if (!coach) abrir(w);
  const l = coach ? (L[id] || {}) : work.log, volver = desde && !desde.startsWith('entreno') ? desde : coach ? 'atleta-' + w.athlete : 'semana';
  let tipo = null, cuerpo = '';
  w.items.forEach((it, i) => { if (it.tipo !== tipo) { tipo = it.tipo; cuerpo += `<div class="tipo over ${tipo === 'halterofilia' ? 'on' : ''}">${TIPOS[tipo]}</div>`; } cuerpo += ejercicioHtml(w, it, i, l, !coach); });
  const videos = (l.videos || []).map(v => { const u = okUrl(url('videos', v.path)); return `<div style="margin-top:10px">${u ? `<video controls playsinline preload="metadata" src="${esc(u)}"></video>` : '<p class="mut">Cargando vídeo…</p>'}<div class="row nw between mut"><span style="overflow:hidden;text-overflow:ellipsis">${esc(v.name)}</span>${coach ? '' : `<button class="txt" data-delvid="${esc(v.path)}">Quitar</button>`}</div></div>`; }).join('');
  app.innerHTML = `<div class="stack" style="gap:16px"><div><a class="back" href="#${esc(volver)}">${ico('izq')}Volver</a><div class="row between"><div class="over on">${w.date === X.hoy() ? 'Hoy · ' : ''}${larga(w.date)}</div>${etiqueta(w)}</div><h1 style="margin-top:8px;font-size:30px">${esc(w.title || 'Entrenamiento')}</h1>
    ${coach ? `<div class="mut" style="margin-top:6px">${esc(nombreDe(atleta(w.athlete)) || 'Atleta desconectado')}</div>` : ''}
    ${w.orig ? `<div class="mut" style="margin-top:6px">${coach ? 'El atleta lo ha movido. Estaba' : 'Lo has movido. Estaba'} el ${larga(w.orig).toLowerCase()}.</div>` : ''}
    ${w.notes ? `<p class="mut pre">${esc(w.notes)}</p>` : ''}</div>
  ${resumenHtml(w, l)}${cuerpo}
  ${coach ? `${l.rpe || l.comment || videos ? `<div class="card">${l.rpe ? `<div class="row between"><span class="mut">Esfuerzo</span><span class="num" style="font-size:24px">${esc(l.rpe)}<span class="mut"> / 10</span></span></div>` : ''}${l.comment ? `<p class="pre">${esc(l.comment)}</p>` : ''}${videos}</div>` : ''}
    ${l.updatedAt ? '' : '<p class="mut">Todavía no ha registrado nada.</p>'}
    <div class="row"><a class="btn" href="#editar-${esc(w.id)}">Editar</a><button class="sec" data-dup="${esc(w.id)}">Duplicar</button></div>`
  : `<div><div class="lab">Esfuerzo de la sesión (1-10)</div><div class="esf">${[...Array(10)].map((_, i) => `<button data-rpe="${i + 1}" class="${String(l.rpe) === String(i + 1) ? 'on' : ''}" aria-pressed="${String(l.rpe) === String(i + 1)}">${i + 1}</button>`).join('')}</div>
    <label for="com">Comentario para ${esc(nombreDe(trainer) || 'tu entrenador')}</label><textarea id="com" placeholder="Cómo te has sentido, molestias, dudas…">${esc(l.comment)}</textarea>
    <div class="lab">Vídeos</div>${videos}<label class="btn sec" style="margin:0;width:max-content;font-size:14px;color:var(--ink)" tabindex="0">${ico('video')}Subir vídeo<input type="file" id="vid" accept="video/*" hidden></label><div id="upst" class="mut" style="margin-top:6px">Máximo 50 MB por vídeo.</div></div>
    <div><div id="sucio" class="mut" role="status">${work.sucio ? 'Tienes cambios sin guardar.' : ''}</div>${l.done ? '<button id="save" class="big">Guardar</button><button id="undone" class="txt big">Marcar como no hecho</button>' : '<button id="done" class="big">Guardar y marcar hecho</button><button id="save" class="sec big" style="margin-top:10px">Guardar sin terminar</button>'}
    ${mig() ? '<button id="mover" class="txt big">Cambiar de día</button>' : ''}</div>`}
  ${l.done && l.doneAt ? `<p class="mut">Hecho el ${new Date(l.doneAt).toLocaleString('es-ES', {dateStyle:'medium', timeStyle:'short'})}</p>` : ''}</div>`;
  if (l.videos?.length) firmar('videos', l.videos.map(v => v.path));
}

async function guardar(w, terminar) {
  const l = clone(work.log);
  if (terminar) {
    // Si no ha marcado ninguna línea, se entiende que ha hecho todo lo previsto
    const alguna = l.items.some((r, i) => w.items[i].tipo === 'halterofilia' && r.sets.some(s => s?.done));
    if (!alguna) w.items.forEach((it, i) => { if (it.tipo === 'halterofilia') l.items[i].sets = it.lineas.map((_, j) => ({...(l.items[i].sets[j] || {}), done:true})); });
    l.done = true; l.doneAt = new Date().toISOString();
  }
  // Se guardan los kilos previstos de ese día: si el máximo cambia después, el historial no se mueve
  w.items.forEach((it, i) => { if (it.tipo === 'halterofilia') l.items[i].sets = it.lineas.map((li, j) => { const s = l.items[i].sets[j] || {}; return {...s, plan:(work.log.done ? num(s.plan) : null) ?? planDe(w, it, li)}; }); else l.items[i].sets = l.items[i].sets.map(s => s || {}); });
  if (!await saveLog(w.id, l, terminar ? '¡Entrenamiento hecho!' : 'Guardado')) return;
  if (!conMarcas()) return;
  const sup = X.superados(w.items, l, maxDe(me.id)).filter(s => !rechazados.has(s.ej + s.kg));
  if (!sup.length) return;
  const r = await preguntar(`<h2>${sup.length > 1 ? '¡Nuevos máximos!' : '¡Nuevo máximo!'}</h2>${sup.map(s => `<p><strong>${esc(s.name)}</strong>: de ${fmt(s.antes)} a <strong>${fmt(s.kg)} kg</strong></p>`).join('')}<p class="mut">Si lo actualizas, los próximos porcentajes se calcularán con el nuevo.</p>`, [['si','Actualizar'],['no','Ahora no','sec']]);
  if (r !== 'si') return sup.forEach(s => rechazados.add(s.ej + s.kg));
  const {data, error} = await sb.from('maximos').insert(sup.map(s => ({atleta_id:me.id, ejercicio_id:s.ej, kg:s.kg, fecha:X.hoy()}))).select();
  if (error) return fail('No se pudo actualizar', error);
  M.push(...data.map(fromM)); toast('Máximo actualizado'); render();
}

/* ---------- CALENDARIO ---------- */
function renderCal() {
  const coach = isCoach(), t = X.hoy(), [y, m] = mesSel.split('-').map(Number), ini = X.lunes(mesSel + '-01'), ult = X.iso(new Date(y, m, 0));
  const ids = coach ? athletes.map(a => a.id) : [me.id]; if (calAtleta && !ids.includes(calAtleta)) calAtleta = '';
  const ws = W.filter(w => coach ? (calAtleta ? w.athlete === calAtleta : ids.includes(w.athlete)) : w.athlete === me.id);
  const ev = V.filter(e => !calAtleta || !e.atleta || e.atleta === calAtleta);
  const n = Math.ceil((X.diasEntre(ini, ult) + 1) / 7) * 7, de = (a, k, d) => a.filter(x => x[k] === d);
  const prox = ev.filter(e => e.fecha >= t);
  app.innerHTML = `<div class="stack"><h1>Calendario</h1>
  ${coach && athletes.length > 1 ? `<select id="calat" aria-label="Atleta"><option value="">Todos los atletas</option>${athletes.map(a => `<option value="${esc(a.id)}" ${a.id === calAtleta ? 'selected' : ''}>${esc(nombreDe(a))}</option>`).join('')}</select>` : ''}
  <div><div class="row nw between" style="margin-bottom:12px"><button class="ico sec" id="mesant" aria-label="Mes anterior">${ico('izq')}</button><h2>${cap(fd(mesSel + '-01', {month:'long', year:'numeric'}))}</h2><button class="ico sec" id="messig" aria-label="Mes siguiente">${ico('der')}</button></div>
  <div class="cal">${[...'LMXJVSD'].map(d => `<b>${d}</b>`).join('')}${[...Array(n)].map((_, i) => { const d = X.sumar(ini, i), a = de(ws, 'date', d), e = de(ev, 'fecha', d);
    return `<button data-cal="${d}" class="${d.slice(0, 7) !== mesSel ? 'fuera' : ''} ${d === t ? 'hoy' : ''} ${d === diaSel ? 'sel' : ''}" aria-pressed="${d === diaSel}" aria-label="${larga(d)}, ${plural(a.length, 'entreno', 'entrenos')}${e.length ? ', ' + plural(e.length, 'evento', 'eventos') : ''}">${X.fecha(d).getDate()}${puntos(a, e)}</button>`; }).join('')}</div>
  <div class="leyenda" style="margin-top:12px"><span><i class="pt h"></i>Hecho</span><span><i class="pt"></i>Pendiente</span><span><i class="pt r"></i>Atrasado</span>${mig() ? '<span><i class="pt c"></i>Competición</span><span><i class="pt v"></i>Aviso</span>' : ''}</div></div>
  <div class="card"><h2>${larga(diaSel)}</h2><div style="margin-top:8px">${de(ev, 'fecha', diaSel).map(e => evento(e, true)).join('')}${de(ws, 'date', diaSel).map(w => fila(w, coach)).join('') || (de(ev, 'fecha', diaSel).length ? '' : '<p class="mut">Nada este día.</p>')}</div>
  <div class="row" style="margin-top:10px">${coach ? `<button data-crear="${diaSel}">Crear entreno</button>` : ''}${mig() ? `<button class="sec" id="nuevoev">${coach ? 'Competición o aviso' : 'Añadir competición'}</button>` : ''}</div></div>
  ${mig() ? `<div><h2 style="margin-bottom:10px">Temporada</h2>${prox.map(e => evento(e, true)).join('') || '<p class="mut">No hay competiciones ni avisos próximos.</p>'}</div>` : ''}</div>`;
}
async function crearEvento() {
  const coach = isCoach();
  const v = await formulario(`<h2>${coach ? 'Competición o aviso' : 'Nueva competición'}</h2>${coach ? '<label for="ev-tipo">Tipo</label><select id="ev-tipo"><option value="competicion">Competición</option><option value="aviso">Aviso</option></select>' : ''}
    <label for="ev-tit">Nombre</label><input id="ev-tit" maxlength="120" placeholder="Ej. Campeonato autonómico"><label for="ev-fec">Fecha</label><input id="ev-fec" type="date" value="${diaSel}"><label for="ev-lug">Lugar</label><input id="ev-lug" maxlength="120" placeholder="Opcional">
    ${coach ? `<label for="ev-ath">Para</label><select id="ev-ath"><option value="">Todos los atletas</option>${athletes.map(a => `<option value="${esc(a.id)}">${esc(nombreDe(a))}</option>`).join('')}</select>` : ''}<label for="ev-not">Notas</label><textarea id="ev-not" placeholder="Opcional"></textarea>`, 'Guardar',
    g => !g('ev-tit') ? 'Ponle un nombre' : !g('ev-fec') ? 'Elige la fecha' : '');
  if (!v) return;
  const {error} = await sb.from('eventos').insert({entrenador_id:coach ? me.id : me.entrenador_id, atleta_id:coach ? v('ev-ath') || null : me.id, tipo:coach ? v('ev-tipo') : 'competicion', titulo:v('ev-tit'), fecha:v('ev-fec'), lugar:v('ev-lug'), notas:v('ev-not')});
  if (error) return fail('No se pudo guardar', error);
  diaSel = v('ev-fec'); mesSel = diaSel.slice(0, 7); toast('Añadido al calendario'); await loadAll();
}
// Formulario en ventana: devuelve una función para leer los campos, o null si se cancela
async function formulario(html, ok, valida) {
  const p = preguntar(html + '<p id="f-err" style="color:var(--alert)" role="alert"></p>', [['si', ok], ['no', 'Cancelar', 'sec']]);
  const cerrar = dlgFin, vals = {};
  dlgFin = v => {
    if (v === 'si') { $$('#dlg input,#dlg select,#dlg textarea').forEach(x => vals[x.id] = x.value.trim()); const m = valida(k => vals[k]); if (m) { $('#f-err').textContent = m; return; } }
    cerrar(v);
  };
  return await p === 'si' ? k => vals[k] : null;
}

/* ---------- MARCAS ---------- */
function grafica(ms) { // ms de más antigua a más nueva
  if (ms.length < 2) return '';
  const wd = 340, hg = 170, l = 34, r = 26, tp = 26, b = 24, ks = ms.map(m => m.kg), lo = Math.min(...ks), hi = Math.max(...ks), mg = Math.max((hi - lo) * .15, 1);
  const paso = [1, 2, 5, 10, 20, 50, 100].find(p => (hi - lo + 2 * mg) / p <= 4) || 200, y0 = Math.floor((lo - mg) / paso) * paso, y1 = Math.ceil((hi + mg) / paso) * paso;
  const d0 = ms[0].fecha, dt = X.diasEntre(d0, ms.at(-1).fecha), px = (m, i) => l + (wd - l - r) * (dt ? X.diasEntre(d0, m.fecha) / dt : i / (ms.length - 1)), py = k => tp + (hg - tp - b) * (1 - (k - y0) / (y1 - y0));
  let g = ''; for (let y = y0; y <= y1; y += paso) g += `<line x1="${l}" x2="${wd - r}" y1="${py(y)}" y2="${py(y)}" stroke="var(--line)"/><text x="${l - 8}" y="${py(y) + 4}" text-anchor="end">${y}</text>`;
  const f = ms.at(-1), fx = px(f, ms.length - 1);
  return `<svg class="graf" viewBox="0 0 ${wd} ${hg}" role="img" aria-label="Evolución de ${fmt(ms[0].kg)} a ${fmt(f.kg)} kg">${g}
  <polyline points="${ms.map((m, i) => px(m, i) + ',' + py(m.kg)).join(' ')}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round"/>
  ${ms.map((m, i) => `<circle cx="${px(m, i)}" cy="${py(m.kg)}" r="4.5" fill="var(--acc)" stroke="var(--surface)" stroke-width="2"/><circle data-pt="${fmt(m.kg)} kg · ${corta(m.fecha)}" cx="${px(m, i)}" cy="${py(m.kg)}" r="15" fill="transparent"/>`).join('')}
  <text class="v" x="${fx}" y="${py(f.kg) - 12}" text-anchor="middle">${fmt(f.kg)}</text><text x="${l}" y="${hg - 4}">${corta(d0)}</text>${dt ? `<text x="${wd - r}" y="${hg - 4}" text-anchor="end">${corta(f.fecha)}</text>` : ''}</svg><div id="pt" class="mut" style="text-align:center;min-height:20px" role="status">Toca un punto para ver la marca</div>`;
}
const opcionesEj = (sel, vacio) => { const g = {halterofilia:[], hipertrofia:[], '':[]}; E.forEach(e => (g[e.tipo] || g['']).push(e)); return `<option value="">${vacio}</option>` + Object.entries(g).filter(([, l]) => l.length).map(([k, l]) => `<optgroup label="${TIPOS[k] || 'Sin tipo'}">${l.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`).join(''); };
const calcTxt = id => { const mx = maxDe(id)(calc.ej), p = num(calc.pct); return !mx ? '–' : p == null || p <= 0 || p > 200 ? '–' : fmt(X.redondear(mx * p / 100, paso(id))); };
function renderMarcas(id) {
  const coach = isCoach(); if (coach && !existe(id)) return;
  if (!mig()) return ir(coach ? 'atleta-' + id : 'semana');
  const cab = coach ? cabAtleta(id, 'marcas') : '<h1>Marcas</h1>';
  if (marcaSel && ejer(marcaSel)) {
    const ms = X.marcasDe(M, id, marcaSel);
    app.innerHTML = `<div class="stack">${coach ? cab : ''}<div><button class="back txt" id="marcavolver" style="padding:0">${ico('izq')}Todas las marcas</button><h1>${esc(ejer(marcaSel).name)}</h1></div>
    <div class="card">${ms.length ? `<div class="row between"><div><span class="mut">Máximo actual</span><div class="num" style="font-size:40px;color:var(--acc)">${fmt(ms[0].kg)} <span class="mut" style="font-size:18px">kg</span></div></div><span class="mut">${corta(ms[0].fecha)}</span></div>${grafica([...ms].reverse())}` : '<p class="mut">Todavía no hay ninguna marca.</p>'}<button class="big" id="nuevamarca" style="margin-top:14px">Añadir marca</button></div>
    ${ms.length ? `<table><thead><tr><th>Fecha</th><th>Anterior</th><th>Máximo</th><th></th></tr></thead><tbody>${ms.map((m, i) => `<tr><td>${corta(m.fecha)}</td><td class="mut">${ms[i + 1] ? fmt(ms[i + 1].kg) + ' kg' : 'Sin marca'}</td><td><strong>${fmt(m.kg)} kg</strong></td><td><button class="ico txt" data-delmarca="${esc(m.id)}" aria-label="Borrar la marca de ${fmt(m.kg)} kg">${ico('x')}</button></td></tr>`).join('')}</tbody></table>` : ''}</div>`;
    return;
  }
  const con = E.map(e => ({e, m:X.maximo(M, id, e.id), n:X.marcasDe(M, id, e.id)})).filter(x => x.m);
  if (!con.some(x => x.e.id === calc.ej)) calc.ej = con[0]?.e.id || '';
  app.innerHTML = `<div class="stack">${cab}
  ${con.length ? `<div class="card"><h2>Calcula el %</h2><label for="c-ej">Movimiento</label><select id="c-ej">${con.map(x => `<option value="${esc(x.e.id)}" ${x.e.id === calc.ej ? 'selected' : ''}>${esc(x.e.name)} · ${fmt(x.m.kg)} kg</option>`).join('')}</select>
    <div class="two" style="align-items:end"><div><label for="c-pct">Porcentaje</label><input id="c-pct" inputmode="decimal" autocomplete="off" placeholder="75" value="${esc(calc.pct)}"></div><div class="kg" style="min-height:46px;display:flex;align-items:center;justify-content:center"><span class="num" aria-live="polite"><span id="c-res">${calcTxt(id)}</span> <small class="mut">kg</small></span></div></div><p class="mut" style="margin-bottom:0">Redondeado a ${fmt(paso(id))} kg.</p></div>
  <div class="lista">${con.map(({e, m, n}) => `<button class="marca" data-marca="${esc(e.id)}"><span class="grow"><h3>${esc(e.name)}</h3><span class="mut">${corta(m.fecha)}${n[1] ? ` · ${m.kg >= n[1].kg ? '+' : '−'}${fmt(Math.abs(m.kg - n[1].kg))} kg` : ''}</span></span><span class="num">${fmt(m.kg)} <small class="mut">kg</small></span></button>`).join('')}</div>`
  : `<div class="card empty">${E.length ? 'Todavía no hay máximos. Añade el primero y los porcentajes se convertirán en kilos.' : `Primero hay que cargar los ejercicios en la <a href="#ejercicios">biblioteca</a>. Después podrás poner el máximo de los que quieras.`}</div>`}
  ${E.length ? '<button class="big" id="nuevamarca">Añadir máximo</button>' : ''}</div>`;
}
async function crearMarca(id) {
  const v = await formulario(`<h2>Añadir máximo</h2><label for="m-ej">Ejercicio</label><select id="m-ej">${opcionesEj(marcaSel, 'Elige…')}</select><div class="two"><div><label for="m-kg">Kilos</label><input id="m-kg" inputmode="decimal" autocomplete="off"></div><div><label for="m-f">Fecha</label><input id="m-f" type="date" value="${X.hoy()}" max="${X.hoy()}"></div></div>`, 'Guardar',
    g => !g('m-ej') ? 'Elige el ejercicio' : !(num(g('m-kg')) > 0 && num(g('m-kg')) < 1000) ? 'Escribe los kilos, por ejemplo 82,5' : !g('m-f') || g('m-f') > X.hoy() ? 'Revisa la fecha' : '');
  if (!v) return;
  const {data, error} = await sb.from('maximos').insert({atleta_id:id, ejercicio_id:v('m-ej'), kg:num(v('m-kg')), fecha:v('m-f')}).select();
  if (error) return fail('No se pudo guardar', error);
  M.push(...data.map(fromM)); toast('Máximo guardado'); render();
}

/* ---------- ATLETAS (entrenador) ---------- */
function renderAtletas() {
  const t = X.hoy(), ini = X.lunes(t), fin = X.sumar(ini, 6);
  app.innerHTML = `<div class="stack"><div><div class="over">${larga(t)}</div><h1 style="margin-top:6px">Tus <em>atletas</em></h1></div>
  ${athletes.map(a => {
    const ws = W.filter(w => w.athlete === a.id), sem = ws.filter(w => w.date >= ini && w.date <= fin), n = sem.filter(hecho).length, tarde = ws.filter(atrasado).length, mov = sem.filter(w => w.orig).length;
    const last = ws.filter(hecho).sort((x, y) => (L[y.id].doneAt || '').localeCompare(L[x.id].doneAt || ''))[0];
    return `<a class="card" href="#atleta-${esc(a.id)}" style="text-decoration:none;color:inherit;display:block"><div class="row nw" style="gap:14px">${avatar(a)}<div class="grow"><h3>${esc(nombreDe(a))}</h3><div class="mut">${sem.length ? `${n} de ${sem.length} esta semana` : 'Sin entrenos esta semana'}${mov ? ` · ${plural(mov, 'movido', 'movidos')} de día` : ''}</div></div>${tarde ? `<span class="tag r">${plural(tarde, 'atrasado', 'atrasados')}</span>` : ''}</div>
    ${sem.length ? `<div class="barra" style="margin-top:14px">${sem.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>` : ''}
    ${last ? `<div class="mut" style="margin-top:12px">Último: ${esc(last.title)}, ${corta(X.iso(new Date(L[last.id].doneAt)))}${L[last.id].comment ? `<div class="pre">“${esc(L[last.id].comment.slice(0, 140))}${L[last.id].comment.length > 140 ? '…' : ''}”</div>` : ''}</div>` : ''}</a>`;
  }).join('') || '<div class="card empty">Aún no tienes atletas conectados. Pásales tu código.</div>'}
  <div class="card"><div class="mut">Tu código de entrenador</div><div class="row between"><span class="num" style="font-size:30px;letter-spacing:.12em">${esc(me.codigo || '—')}</span><div class="row"><button class="sec" id="copycode">Copiar</button><button class="txt" id="newcode">Cambiar</button></div></div><p class="mut">Cada atleta crea su cuenta y escribe este código para conectarse contigo.</p></div></div>`;
}
function renderAjustes(id) {
  if (!existe(id)) return; const a = atleta(id);
  app.innerHTML = `<div class="stack">${cabAtleta(id, 'ajustes')}
  ${mig() ? `<div class="card"><label class="chk"><input type="checkbox" id="permbib" ${a.gestiona_biblioteca ? 'checked' : ''}>Puede cargar y editar la biblioteca de ejercicios</label></div>` : ''}
  <div class="card"><h3>Desconectar</h3><p class="mut">Dejará de recibir tus entrenamientos. Los ya enviados se conservan.</p><button class="del" id="rmath" data-id="${esc(id)}">Desconectar a ${esc(nombreDe(a))}</button></div></div>`;
}

/* ---------- PERFIL ---------- */
function renderPerfil() {
  const tema = store.get('vch-tema') || 'auto';
  app.innerHTML = `<div class="stack"><h1>Perfil</h1>
  <div class="row nw" style="gap:18px">${avatar(me, 'xl')}<div>${mig() ? `<label class="btn sec" style="margin:0;font-size:14px;color:var(--ink)" tabindex="0">${me.foto ? 'Cambiar foto' : 'Subir foto'}<input type="file" id="foto" accept="image/*" hidden></label>${me.foto ? '<button class="txt" id="quitafoto">Quitar</button>' : ''}<div class="mut" id="fotost" style="margin-top:6px">${isCoach() ? 'La ven tus atletas.' : 'Solo la veis tú y tu entrenador.'}</div>` : `<h3>${esc(me.nombre)}</h3>`}</div></div>
  <form id="namef"><label for="p-name" style="margin-top:0">Nombre</label><div class="row nw"><input data-libre id="p-name" value="${esc(me.nombre)}" maxlength="60" required><button type="submit">Guardar</button></div></form>
  <div><div class="lab" style="margin-top:0">Apariencia</div><div class="seg">${[['auto','Auto'],['dia','Día'],['noche','Noche']].map(([k, n]) => `<button data-tema="${k}" class="${k === tema ? 'on' : ''}" aria-pressed="${k === tema}">${n}</button>`).join('')}</div></div>
  ${mig() && !isCoach() ? `<div><div class="lab" style="margin-top:0">Redondeo de los kilos</div><div class="seg">${[0.5, 1, 2.5, 5].map(k => `<button data-redondeo="${k}" class="${k === paso(me.id) ? 'on' : ''}" aria-pressed="${k === paso(me.id)}">${fmt(k)} kg</button>`).join('')}</div></div>` : ''}
  ${avisosHtml()}
  <div class="card"><div class="mut">Email</div><div style="overflow-wrap:anywhere">${esc(me.email)}</div>${isCoach() ? '' : `<div class="mut" style="margin-top:12px">Entrenador</div><div class="row nw">${avatar(trainer)}${esc(nombreDe(trainer) || '—')}</div>`}</div>
  <div class="row"><button id="install" class="${installEvt ? '' : 'hidden'}">Instalar app</button><button class="sec" id="salir">Salir</button></div></div>`;
}
async function subirFoto(f) {
  $('#fotost').textContent = 'Subiendo…';
  try {
    const img = new Image(), o = URL.createObjectURL(f); img.src = o;
    await img.decode().catch(() => { throw new Error('no se puede leer esa imagen'); });
    const c = document.createElement('canvas'), n = c.width = c.height = 512, m = Math.min(img.naturalWidth, img.naturalHeight), cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, n, n); cx.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, n, n); URL.revokeObjectURL(o);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)), path = `${me.id}/${uid()}.jpg`;
    const up = await sb.storage.from('fotos').upload(path, blob, {contentType:'image/jpeg'}); if (up.error) throw up.error;
    await ponerFoto(path);
  } catch (e) { fail('No se pudo subir la foto', e); render(); }
}
async function ponerFoto(path) {
  const vieja = me.foto, {error} = await sb.from('perfiles').update({foto:path}).eq('id', me.id);
  if (error) { if (path) sb.storage.from('fotos').remove([path]); throw error; }
  me.foto = path; if (vieja) await sb.storage.from('fotos').remove([vieja]);
  toast(path ? 'Foto guardada' : 'Foto quitada'); render();
}
/* ---------- AVISOS EN EL MÓVIL ---------- */
// avi.estado: '' (no disponible o sin comprobar), 'instalar' (iPhone sin la app en la pantalla de inicio), 'bloqueado', 'no', 'si'
let avi = {estado:'', ocupado:false};
const enIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const instalada = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const hayPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registro = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('la app no ha terminado de cargar; ciérrala y vuelve a abrirla')), 8000))]);
const suscripcion = async () => hayPush() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null; // sin esperar: si aún no hay registro, no hay suscripción
function avisosHtml(portada) {
  if (isCoach() || !avi.estado || (portada && (store.get('vch-avisos-luego') || !['no', 'instalar'].includes(avi.estado)))) return '';
  const b = (id, t, c = '') => `<button id="${id}" class="${c}" ${avi.ocupado ? 'disabled' : ''}>${t}</button>`;
  const [t, x] = {
    si:['Este móvil te avisa cuando tienes un entrenamiento nuevo.', b('avistest', 'Enviar una prueba', 'sec') + b('avisoff', 'Desactivar', 'txt')],
    no:['Recibe una notificación cuando te publiquen un entrenamiento, aunque la app esté cerrada.', b('avison', avi.ocupado ? 'Activando…' : 'Activar avisos')],
    bloqueado:['Las notificaciones de esta app están bloqueadas. Permítelas en los ajustes del móvil y vuelve aquí.', ''],
    instalar:['En iPhone solo funcionan con la app en la pantalla de inicio. En Safari, pulsa Compartir, elige «Añadir a pantalla de inicio» y ábrela desde ese icono.', '']}[avi.estado];
  return `<div class="card" id="avisos"><h3>Avisos de entrenos nuevos</h3><p class="mut">${t}</p>${x || portada ? `<div class="row">${x}${portada ? b('avisluego', 'Ahora no', 'txt') : ''}</div>` : ''}</div>`;
}
const ponAvisos = (estado, ocupado = false) => { const k = avi.estado + avi.ocupado; avi = {estado, ocupado}; if (k !== estado + ocupado && loaded && ['perfil', 'semana'].includes(ruta().v)) render(); };
async function revisarAvisos() {
  if (!me || isCoach() || avi.ocupado) return;
  const yo = me.id;
  try {
    const s = await suscripcion(), {data, error} = await sb.from('avisos_dispositivos').select('endpoint').eq('endpoint', s?.endpoint || '').maybeSingle();
    if (me?.id !== yo || avi.ocupado) return;
    if (error) return ponAvisos(''); // falta la migración 004 o no hay conexión
    if (!hayPush()) return ponAvisos(enIOS && !instalada() ? 'instalar' : '');
    if (Notification.permission === 'denied') return ponAvisos('bloqueado');
    if (data) return ponAvisos('si');
    // El móvil puede renovar su dirección por su cuenta: si estaban activados, se vuelve a apuntar solo
    if (store.get('vch-avisos') === yo && Notification.permission === 'granted') { await apuntarMovil(); return ponAvisos('si'); }
    ponAvisos('no');
  } catch (_) { if (me?.id === yo && !avi.ocupado) ponAvisos(hayPush() && Notification.permission !== 'denied' ? 'no' : ''); }
}
async function apuntarMovil() {
  const r = await fetch(cfg.SUPABASE_URL + '/functions/v1/avisos'); if (!r.ok) throw new Error('el servidor de avisos no responde');
  const {clave} = await r.json(), pm = (await registro()).pushManager, opc = {userVisibleOnly:true, applicationServerKey:Uint8Array.from(atob(clave.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))};
  const s = await pm.subscribe(opc).catch(async e => { const v = await pm.getSubscription(); if (!v) throw e; await v.unsubscribe(); return pm.subscribe(opc); });
  const {endpoint, keys} = s.toJSON(), {error} = await sb.rpc('avisos_activar', {p_endpoint:endpoint, p_p256dh:keys.p256dh, p_auth:keys.auth});
  if (error) throw error;
  store.set('vch-avisos', me.id);
}
async function activarAvisos() {
  const permiso = await Notification.requestPermission(); // lo primero: el móvil solo lo permite justo al pulsar
  if (permiso !== 'granted') { toast('No has dado permiso para las notificaciones'); return ponAvisos(permiso === 'denied' ? 'bloqueado' : 'no'); }
  ponAvisos('no', true);
  try { await apuntarMovil(); } catch (e) { ponAvisos('no'); return fail('No se pudieron activar', e); }
  ponAvisos('si'); return probarAvisos();
}
async function probarAvisos() { const {error} = await sb.rpc('avisos_probar'); if (error) return fail('No se pudo enviar la prueba', error); toast('Te llegará un aviso de prueba en unos segundos'); }
async function soltarMovil() { // al salir o desactivar, este móvil deja de recibir los avisos de esta persona
  store.del('vch-avisos'); avi = {estado:'', ocupado:false};
  const s = await suscripcion().catch(() => null); if (!s) return;
  await Promise.race([Promise.allSettled([sb.rpc('avisos_desactivar', {p_endpoint:s.endpoint}), s.unsubscribe()]), new Promise(r => setTimeout(r, 4000))]); // sin conexión no se queda esperando
}
async function quitarAvisos() { await soltarMovil(); store.set('vch-avisos-luego', 1); toast('Avisos desactivados'); await revisarAvisos(); }

const claro = matchMedia('(prefers-color-scheme: light)');
function aplicarTema() { const t = store.get('vch-tema'), dia = t === 'dia' || (t !== 'noche' && claro.matches); document.documentElement.dataset.tema = dia ? 'dia' : 'noche'; $('meta[name=theme-color]').content = dia ? '#F4F1EA' : '#111114'; }
claro.addEventListener('change', aplicarTema);

/* ---------- EDITOR (entrenador) ---------- */
const linea = () => ({series:'', reps:'', pct:'', kg:''});
const nuevoItem = tipo => ({id:uid(), tipo, exId:null, refId:null, name:'', rest:'', notes:'', lineas:[linea()]});
const nuevoDraft = (f, a) => ({edit:null, title:'', date:f || X.hoy(), notes:'', items:[nuevoItem('halterofilia')], athletes:a ? [a] : athletes.length === 1 ? [athletes[0].id] : athletes.some(x => x.id === selAthlete) ? [selAthlete] : []});
const nuevoEnBib = it => !!it.name.trim() && !buscaEj(it.name);
const guardaDraft = () => store.set('vch-borrador2', draft);
const previa = (it, li) => { const as = draft.athletes; if (num(li.kg) != null || num(li.pct) == null || !it.refId || !as.length) return '';
  const k = a => { const mx = maxDe(a)(it.refId); return mx ? fmt(X.kilos(li, mx, paso(a))) + ' kg' : ''; };
  if (as.length === 1) return k(as[0]) && `${fmt(num(li.pct))} % = ${k(as[0])} para ${nombreDe(atleta(as[0]))}`;
  return as.some(k) ? as.map(a => `${nombreDe(atleta(a))}: ${k(a) || 'sin máximo'}`).join(' · ') : ''; };
function renderEditor(id) {
  if (!athletes.length) { app.innerHTML = '<div class="card empty">Primero conecta a algún atleta: pásale tu código desde <a href="#atletas">Atletas</a>.</div>'; return; }
  if (id && draft?.edit !== id) { const w = W.find(x => x.id === id); if (!w) return ir('atletas'); draft = {edit:id, title:w.title, date:w.date, fechaAntes:w.date, notes:w.notes, items:w.items.length ? clone(w.items) : [nuevoItem('halterofilia')], athletes:[w.athlete]}; }
  if (!id && (!draft || draft.edit)) draft = nuevoDraft();
  const d = draft;
  app.innerHTML = `<div class="stack"><h1>${id ? 'Editar entreno' : 'Nuevo <em>entreno</em>'}</h1>
  <div>${id ? `<p class="mut">Para ${esc(nombreDe(atleta(d.athletes[0])))}</p>` : athletes.length > 1 ? `<div class="lab">Para</div><div class="row"><label class="chk" style="margin-right:12px"><input type="checkbox" id="picktodos" ${d.athletes.length === athletes.length ? 'checked' : ''}>Todos</label>${athletes.map(a => `<label class="chk" style="margin-right:12px"><input type="checkbox" data-pick="${esc(a.id)}" ${d.athletes.includes(a.id) ? 'checked' : ''}>${esc(nombreDe(a))}</label>`).join('')}</div><p class="mut" style="margin-bottom:0">Cada atleta recibe su copia, con los kilos según sus máximos.</p>` : `<p class="mut">Para ${esc(nombreDe(athletes[0]))}</p>`}
  <label for="e-title">Título</label><input id="e-title" value="${esc(d.title)}" placeholder="Ej. Arrancada y espalda"><label for="e-date">Fecha</label><input id="e-date" type="date" value="${esc(d.date)}"><label for="e-notes">Indicaciones generales</label><textarea id="e-notes" placeholder="Calentamiento, objetivo de la sesión…">${esc(d.notes)}</textarea></div>
  ${d.items.map((it, i) => { const h = it.tipo === 'halterofilia';
    return `<div class="card"><div class="row nw between"><span class="over ${h ? 'on' : ''}">Ejercicio ${i + 1}</span><div class="row nw" style="gap:0">${i ? `<button class="ico txt" data-up="${i}" aria-label="Subir">${ico('arriba')}</button>` : ''}<button class="ico txt" data-rm="${i}" aria-label="Quitar ejercicio ${i + 1}">${ico('x')}</button></div></div>
    <div class="seg">${Object.entries(TIPOS).map(([k, n]) => `<button data-tipo="${k}" data-i="${i}" class="${it.tipo === k ? 'on' : ''}" aria-pressed="${it.tipo === k}">${n}</button>`).join('')}</div>
    <label for="i-name-${i}">Ejercicio</label><div class="busca"><input id="i-name-${i}" data-k="name" data-i="${i}" role="combobox" aria-expanded="false" aria-controls="sug-${i}" aria-autocomplete="list" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(it.name)}" placeholder="Escribe las primeras letras"><div class="sug hidden" id="sug-${i}" role="listbox" aria-label="Ejercicios de la biblioteca"></div></div><button class="txt ${nuevoEnBib(it) ? '' : 'hidden'}" id="nb-${i}" data-bib="${i}">+ Guardar en la biblioteca</button>
    ${h && mig() ? `<label for="i-refId-${i}">Porcentaje sobre el máximo de</label><select id="i-refId-${i}" data-k="refId" data-i="${i}">${opcionesEj(it.refId, E.length ? 'Elige…' : 'Aún no hay ejercicios en la biblioteca')}</select>` : ''}
    <div class="eg ${h ? '' : 't'}" style="margin-top:14px">${h ? '<span>%</span>' : ''}<span>Series</span><span>Reps</span><span>${h ? 'o kg fijos' : 'Kg (opcional)'}</span><span></span></div>
    ${it.lineas.map((li, j) => `<div class="linea"><div class="eg ${h ? '' : 't'}">${(h ? ['pct','series','reps','kg'] : ['series','reps','kg']).map(k => `<input id="l-${i}-${j}-${k}" data-l="${k}" data-i="${i}" data-j="${j}" enterkeyhint="next" inputmode="${k === 'reps' ? 'text' : k === 'series' ? 'numeric' : 'decimal'}" autocomplete="off" value="${esc(li[k])}" aria-label="${{series:'Series', reps:'Repeticiones', pct:'Porcentaje', kg:'Kilos'}[k]}, línea ${j + 1}">`).join('')}${it.lineas.length > 1 ? `<button data-rml="${j}" data-i="${i}" aria-label="Quitar línea ${j + 1}">${ico('x')}</button>` : '<span></span>'}</div><div class="pie">${h ? `<div class="pv" id="pv-${i}-${j}">${esc(previa(it, li))}</div>` : ''}<button class="sec sig" data-sig="${i}-${j}"><span>Siguiente</span>${ico('der')}</button></div></div>`).join('')}
    <button class="txt" data-addl="${i}">+ Línea</button>
    <div class="two"><div><label for="i-rest-${i}">Descanso</label><input id="i-rest-${i}" data-k="rest" data-i="${i}" value="${esc(it.rest)}" placeholder="2 min"></div><div><label for="i-notes-${i}">Notas</label><input id="i-notes-${i}" data-k="notes" data-i="${i}" value="${esc(it.notes)}" placeholder="Técnica, tempo…"></div></div></div>`; }).join('')}
  <div class="row"><button class="sec grow" data-additem="halterofilia">+ Halterofilia</button><button class="sec grow" data-additem="hipertrofia">+ Hipertrofia</button></div>
  <div><button id="savew" class="big">${id ? 'Guardar cambios' : 'Enviar entreno'}</button><div class="row" style="margin-top:10px"><button class="sec grow" id="cancelw">Cancelar</button>${id ? '<button class="del grow" id="delw">Borrar</button>' : ''}</div></div></div>`;
}
// Flecha del editor: %, series, repeticiones y a la línea siguiente. Los kilos fijos son la alternativa al %, así que no se pasa por ellos.
function siguiente(t) {
  const {i, j, l} = t.dataset, it = draft.items[i], h = it.tipo === 'halterofilia', orden = h ? ['pct','series','reps'] : ['series','reps','kg'];
  const k = h && l === 'kg' ? 'series' : orden[orden.indexOf(l) + 1];
  if (k) return {id:`l-${i}-${j}-${k}`, txt:{series:'Series', reps:'Reps', kg:'Kg'}[k]};
  return {id:`l-${i}-${+j + 1}-${orden[0]}`, txt:it.lineas[+j + 1] ? 'Línea siguiente' : 'Nueva línea', nueva:!it.lineas[+j + 1]};
}
const irCasilla = id => { const n = document.getElementById(id); if (n) { n.focus(); n.select(); } };
function otraLinea(i) { const l = draft.items[i].lineas, u = l.at(-1); l.push({...linea(), series:u.series, reps:u.reps}); guardaDraft(); render(); }
function elegirEj(it) { // enlaza el texto escrito con la biblioteca
  const e = buscaEj(it.name); it.exId = e?.id || null;
  if (!e) return false;
  if (e.tipo) it.tipo = e.tipo;
  it.refId = e.base || (it.tipo === 'halterofilia' ? e.id : null);
  return true;
}
function salirEditor(a) { const id = draft?.edit; draft = null; store.del('vch-borrador2'); ir(id && W.some(w => w.id === id) ? 'entreno-' + id : a ? 'atleta-' + a : 'atletas'); }
async function guardarEntreno(btn) {
  const d = draft, items = d.items.filter(i => i.name.trim()).map(i => ({...i, name:i.name.trim(), lineas:i.lineas.filter((l, j) => !j || Object.values(l).some(v => String(v).trim())), refId:i.tipo === 'halterofilia' ? i.refId : null}));
  if (!items.length) return toast('Añade al menos un ejercicio');
  if (!d.athletes.length) return toast('Elige al menos un atleta');
  for (const i of items) for (const l of i.lineas) {
    if (['pct','kg','series'].some(k => String(l[k] ?? '').trim() && num(l[k]) == null)) return toast(`Revisa los números de ${i.name}`);
    if (num(l.pct) > 150) return toast(`¿${fmt(num(l.pct))} % en ${i.name}? Si son kilos, ponlos en la otra casilla`);
    if (mig() && E.length && i.tipo === 'halterofilia' && num(l.pct) != null && num(l.kg) == null && !i.refId) return toast(`En ${i.name}, elige de qué máximo sale el %`);
  }
  const base = {titulo:d.title.trim() || 'Entrenamiento', fecha:d.date || X.hoy(), notas:d.notes, items, updated_at:new Date().toISOString()};
  if (d.edit && mig() && base.fecha !== d.fechaAntes) base.fecha_original = null;
  btn.disabled = true;
  const {error} = d.edit ? await sb.from('entrenamientos').update(base).eq('id', d.edit) : await sb.from('entrenamientos').insert(d.athletes.map(a => ({...base, id:uid(), atleta_id:a, entrenador_id:me.id})));
  btn.disabled = false;
  if (error) return fail('No se pudo guardar', error);
  const n = d.athletes.length; toast(d.edit ? 'Cambios guardados' : n > 1 ? `Enviado a ${n} atletas` : 'Entreno enviado');
  if (diaVista) diaVista = base.fecha; lunesSel = X.lunes(base.fecha); await loadAll(); salirEditor(n === 1 ? d.athletes[0] : null);
}

/* ---------- BIBLIOTECA ---------- */
function renderLib() {
  const puede = puedeBiblioteca(), qq = q.trim().toLowerCase();
  const list = E.filter(e => (!qTipo || e.tipo === qTipo) && (!qq || (e.name + ' ' + e.group).toLowerCase().includes(qq)));
  app.innerHTML = `<div class="stack"><div><h1>Ejercicios</h1><p class="mut">${plural(E.length, 'ejercicio', 'ejercicios')} en la biblioteca.</p></div>
  ${puede ? `<div class="row"><button class="grow" id="nuevoej">Añadir ejercicio</button><button class="sec grow" id="verimp">Importar lista</button></div>` : ''}
  ${puede && importar ? `<div class="card"><h2>Importar lista</h2><p class="mut">Copia las filas desde Excel o Google Sheets y pégalas aquí, o sube un archivo CSV. Con esta primera fila de títulos se reconoce cada columna; solo el nombre es obligatorio:</p><p class="nota" style="overflow-wrap:anywhere">Ejercicio · Tipo · Grupo · Descripción · Máximo de</p><p class="mut">“Tipo” es Halterofilia o Hipertrofia. “Máximo de” es el ejercicio del que sale el porcentaje: por ejemplo, Arrancada para la arrancada colgante. Los repetidos se saltan.</p>
    <textarea id="imp" aria-label="Lista de ejercicios" placeholder="Pega aquí la lista">${esc(importar.txt)}</textarea><label for="impf">O un archivo CSV</label><input type="file" id="impf" accept=".csv,.txt,.tsv,text/csv,text/plain">
    ${importar.rows ? `<p><strong>${plural(importar.rows.length, 'ejercicio nuevo', 'ejercicios nuevos')}</strong>${importar.rep ? `, ${importar.rep} ya estaban` : ''}.</p>${importar.rows.slice(0, 5).map(r => `<div class="lib"><div><strong>${esc(r.nombre)}</strong><div class="mut">${[TIPOS[r.tipo] || 'Sin tipo', r.grupo, r.descripcion, r.referencia && '% de ' + r.referencia].filter(Boolean).map(esc).join(' · ')}</div></div></div>`).join('')}${importar.rows.length > 5 ? `<p class="mut">Y ${importar.rows.length - 5} más.</p>` : ''}` : ''}
    <div class="row" style="margin-top:12px">${importar.rows?.length ? `<button id="doimp">Importar ${importar.rows.length}</button>` : '<button id="revimp">Revisar</button>'}<button class="sec" id="cierraimp">Cerrar</button></div></div>` : ''}
  <div><input id="eq" type="search" placeholder="Buscar ejercicio o grupo" aria-label="Buscar" value="${esc(q)}"><div class="seg" style="margin-top:10px">${[['','Todos'],...Object.entries(TIPOS)].map(([k, n]) => `<button data-qtipo="${k}" class="${k === qTipo ? 'on' : ''}" aria-pressed="${k === qTipo}">${n}</button>`).join('')}</div></div>
  <div>${list.map(e => `<div class="lib"><div class="grow"><h3>${esc(e.name)}</h3><div class="mut">${[TIPOS[e.tipo], e.group, e.base && ejer(e.base) && '% de ' + ejer(e.base).name].filter(Boolean).map(esc).join(' · ')}</div>${e.desc ? `<div class="mut pre">${esc(e.desc)}</div>` : ''}</div>${puede ? `<button class="txt" data-editex="${esc(e.id)}">Editar</button>` : ''}</div>`).join('') || `<p class="empty">${E.length ? 'Ningún ejercicio coincide.' : puede ? 'La biblioteca está vacía. Importa tu lista o añade ejercicios uno a uno.' : 'Tu entrenador todavía no ha cargado ejercicios.'}</p>`}</div></div>`;
}
async function editarEj(e, ini) { // ini: nombre y tipo ya escritos en un entreno
  const otros = E.filter(x => x.id !== e?.id);
  const p = formulario(`<h2>${e ? 'Editar ejercicio' : 'Nuevo ejercicio'}</h2><label for="x-n">Nombre</label><input id="x-n" maxlength="120" value="${esc((e || ini)?.name)}">
    ${mig() ? `<label for="x-t">Tipo</label><select id="x-t"><option value="">Sin tipo</option>${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${(e || ini)?.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}
    <label for="x-g">Grupo</label><input id="x-g" maxlength="80" value="${esc(e?.group)}" placeholder="Opcional"><label for="x-d">Descripción</label><textarea id="x-d" placeholder="Cómo se hace. Opcional">${esc(e?.desc)}</textarea>
    ${mig() ? `<label for="x-b">El porcentaje sale del máximo de</label><select id="x-b"><option value="">Este mismo ejercicio</option>${otros.map(o => `<option value="${esc(o.id)}" ${e?.base === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>` : ''}
    ${e ? '<p><button class="del" data-dlg="borrar">Borrar ejercicio</button></p>' : ''}`, 'Guardar', g => !g('x-n') ? 'Ponle un nombre' : otros.some(o => o.name.toLowerCase() === g('x-n').toLowerCase()) ? 'Ya hay uno con ese nombre' : '');
  let borrar = false; if (e) $('#dlg [data-dlg=borrar]').addEventListener('click', () => borrar = true);
  const v = await p;
  if (borrar) {
    if (!await seguro(`¿Borrar ${esc(e.name)}?`, 'Borrar')) return;
    const {error} = await sb.from('ejercicios').delete().eq('id', e.id);
    if (error) return error.code === '23503' ? toast('No se puede borrar: tiene máximos registrados') : fail('No se pudo borrar', error);
    toast('Borrado'); return loadAll();
  }
  if (!v) return;
  const row = {nombre:v('x-n'), grupo:v('x-g'), descripcion:v('x-d'), ...(mig() ? {tipo:v('x-t') || null, base_id:v('x-b') || null} : {})};
  const {error} = e ? await sb.from('ejercicios').update(row).eq('id', e.id) : await sb.from('ejercicios').insert({...row, entrenador_id:duenoBiblioteca()});
  if (error) return fail('No se pudo guardar', error);
  toast('Guardado en la biblioteca'); await loadAll(); return row.nombre;
}
function revisarImp(txt) {
  const vistos = new Set(E.map(e => e.name.toLowerCase())); importar = {txt, rows:[], rep:0};
  X.parseCSV(txt).forEach(r => { const k = r.nombre.toLowerCase(); if (vistos.has(k)) importar.rep++; else { vistos.add(k); importar.rows.push(r); } });
  if (!importar.rows.length) toast(importar.rep ? 'Todos ya estaban en la biblioteca' : 'No he encontrado ejercicios');
  render();
}
async function importarEj(btn) {
  btn.disabled = true; btn.textContent = 'Importando…';
  const rows = importar.rows, ids = new Map(E.map(e => [e.name.toLowerCase(), e.id])), dueno = duenoBiblioteca();
  const filas = rows.map(r => { const id = uid(); ids.set(r.nombre.toLowerCase(), id); return {id, r}; });
  for (let i = 0; i < filas.length; i += 200) {
    const {error} = await sb.from('ejercicios').insert(filas.slice(i, i + 200).map(({id, r}) => ({id, nombre:r.nombre, grupo:r.grupo, descripcion:r.descripcion, entrenador_id:dueno, ...(mig() ? {tipo:r.tipo} : {})})));
    if (error) { fail(i ? `Solo se importaron ${i}` : 'Error al importar', error); await loadAll(); return revisarImp(importar.txt); }
  }
  // Segunda pasada: enlazar cada ejercicio con el máximo del que sale su porcentaje
  const porBase = {}, sinRef = [];
  if (mig()) filas.forEach(({id, r}) => { if (!r.referencia || r.referencia.toLowerCase() === r.nombre.toLowerCase()) return; const b = ids.get(r.referencia.toLowerCase()); if (b) (porBase[b] ||= []).push(id); else sinRef.push(r.referencia); });
  let mal = 0;
  for (const [b, l] of Object.entries(porBase)) for (let i = 0; i < l.length; i += 100) if ((await sb.from('ejercicios').update({base_id:b}).in('id', l.slice(i, i + 100))).error) mal++;
  importar = null; await loadAll();
  toast(mal ? 'Importados, pero faltó enlazar algunos máximos' : sinRef.length ? `Importados. No encuentro: ${[...new Set(sinRef)].slice(0, 3).join(', ')}` : plural(rows.length, 'ejercicio importado', 'ejercicios importados'));
}

/* ---------- EVENTOS ---------- */
app.addEventListener('submit', async e => {
  e.preventDefault(); const id = e.target.id;
  if (id === 'authf') {
    const email = $('#a-email').value.trim(), password = $('#a-pass').value, st = $('#authst'); st.textContent = 'Un momento…';
    if (authMode === 'in') {
      const {error} = await sb.auth.signInWithPassword({email, password});
      st.textContent = error ? (/invalid/i.test(error.message) ? 'Email o contraseña incorrectos.' : /confirm/i.test(error.message) ? 'Antes tienes que confirmar tu email con el enlace que te enviamos.' : error.message) : '';
    } else {
      const {data, error} = await sb.auth.signUp({email, password, options:{emailRedirectTo:location.origin + location.pathname}});
      if (error) st.textContent = error.message; else if (!data.session) st.textContent = 'Cuenta creada. Revisa tu email y pulsa el enlace de confirmación; después entra aquí.';
    }
  }
  if (id === 'namef') {
    const nombre = $('#p-name').value.trim(); if (!nombre) return;
    const {error} = await sb.from('perfiles').update({nombre}).eq('id', me.id); if (error) return fail('No se pudo guardar', error);
    me.nombre = nombre; toast('Guardado'); render(); if (!loaded && (isCoach() || me.entrenador_id)) loadAll();
  }
  if (id === 'joinf') {
    const st = $('#joinst'); st.textContent = 'Comprobando…';
    const {data, error} = await sb.rpc('unirse', {p_codigo:$('#j-code').value.trim().toUpperCase()});
    if (error) { st.textContent = /no válido/i.test(error.message) ? 'Ese código no existe. Revísalo con tu entrenador.' : error.message; return; }
    toast('¡Conectado' + (data ? ' con ' + data : '') + '!'); await loadProfile(); await loadAll(); ir('semana');
  }
});

const moverSemana = n => { if (diaVista) diaVista = X.sumar(diaVista, n); else lunesSel = X.sumar(lunesSel, 7 * n); render(); };
const verDia = d => { diaVista = d; render(); };
const moverMes = n => { const [y, m] = mesSel.split('-').map(Number); mesSel = X.iso(new Date(y, m - 1 + n, 1)).slice(0, 7); diaSel = mesSel === X.hoy().slice(0, 7) ? X.hoy() : mesSel + '-01'; render(); };
const CLIC = {
  salir:async () => { await soltarMovil(); sb.auth.signOut(); }, avison:activarAvisos, avisoff:quitarAvisos, avistest:probarAvisos, avisluego:() => { store.set('vch-avisos-luego', 1); render(); }, reint:() => onSession(session), swmode:() => { authMode = authMode === 'in' ? 'up' : 'in'; render(); },
  async forgot() { const email = $('#a-email').value.trim(); if (!email) return toast('Escribe primero tu email'); const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname}); toast(error ? error.message : 'Te hemos enviado un email para volver a entrar'); },
  async copycode() { try { await navigator.clipboard.writeText(me.codigo); toast('Código copiado'); } catch (_) { toast('Tu código es ' + me.codigo); } },
  async newcode() { if (!await seguro('¿Cambiar el código? El anterior dejará de servir; los atletas ya conectados siguen contigo.', 'Cambiar')) return; const {data, error} = await sb.rpc('cambiar_codigo'); if (error) return fail('No se pudo cambiar', error); me.codigo = data; render(); },
  async rmath(t) { const id = t.dataset.id; if (!await seguro(`¿Desconectar a ${esc(nombreDe(atleta(id)))}?`, 'Desconectar')) return; const {error} = await sb.rpc('quitar_atleta', {p_atleta:id}); if (error) return fail('No se pudo', error); toast('Desconectado'); selAthlete = null; store.del('vch-atleta'); await loadAll(); ir('atletas'); },
  semant:() => moverSemana(-1), semsig:() => moverSemana(1), semhoy:() => { lunesSel = X.lunes(X.hoy()); if (diaVista) diaVista = X.hoy(); render(); }, vsemana:() => verDia(null), vdia:() => verDia(X.lunes(X.hoy()) === lunesSel ? X.hoy() : lunesSel), mesant:() => moverMes(-1), messig:() => moverMes(1),
  copsem:() => copiarSemana(ruta().id), nuevoev:crearEvento, nuevamarca:() => crearMarca(isCoach() ? ruta().id : me.id), marcavolver:() => { marcaSel = null; render(); },
  save:(t, w) => guardar(w, false), done:(t, w) => guardar(w, true), undone:(t, w) => { const l = clone(work.log); l.done = false; l.doneAt = null; return saveLog(w.id, l, 'Marcado como pendiente'); },
  async mover(t, w) {
    const v = await formulario(`<h2>Cambiar de día</h2><p class="mut">${esc(nombreDe(trainer) || 'Tu entrenador')} verá el cambio.</p><label for="mv-f">Nuevo día</label><input type="date" id="mv-f" value="${w.date}">`, 'Mover', g => g('mv-f') ? '' : 'Elige el día'); if (!v || v('mv-f') === w.date) return;
    const {error} = await sb.rpc('mover_entreno', {p_id:w.id, p_fecha:v('mv-f')}); if (error) return fail('No se pudo mover', error);
    if (diaVista) diaVista = v('mv-f'); lunesSel = X.lunes(v('mv-f')); toast('Movido al ' + larga(v('mv-f')).toLowerCase()); await loadAll();
  },
  savew:t => guardarEntreno(t), cancelw:() => salirEditor(draft?.athletes.length === 1 && draft.athletes[0]),
  async delw() {
    const id = draft.edit, a = draft.athletes[0], vids = (L[id]?.videos || []).map(v => v.path);
    if (!await seguro('¿Borrar este entreno y lo registrado en él?', 'Borrar')) return;
    if (vids.length) await sb.storage.from('videos').remove(vids); // antes que el entreno: el permiso depende de que exista
    const {error} = await sb.from('entrenamientos').delete().eq('id', id); if (error) return fail('No se pudo borrar', error);
    toast('Borrado'); await loadAll(); salirEditor(a);
  },
  nuevoej:() => editarEj(null), verimp:() => { importar = importar ? null : {txt:''}; render(); }, cierraimp:() => { importar = null; render(); },
  revimp:() => { const x = $('#imp').value; if (!x.trim()) return toast('Pega una lista o elige un archivo'); revisarImp(x); }, doimp:importarEj,
  quitafoto:() => ponerFoto(null).catch(e => fail('No se pudo quitar', e)),
  async install() { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); }
};
app.addEventListener('click', async e => {
  const p = e.target.closest('[data-pt]'); if (p) { $('#pt').textContent = p.dataset.pt; return; }
  const t = e.target.closest('button,[data-dia],[data-ponmax]'); if (!t) return;
  const D = t.dataset, w = ruta().v === 'entreno' ? W.find(x => x.id === ruta().id) : null;
  if (CLIC[t.id]) { if (t.disabled) return; return CLIC[t.id](t, w); }
  if (D.dia) { e.preventDefault(); return verDia(D.dia); }
  if (D.ponmax) { marcaSel = D.ponmax; return; }
  if (D.cal) { diaSel = D.cal; mesSel = diaSel.slice(0, 7); return render(); }
  if (D.crear) { const a = ruta().v === 'atleta' ? ruta().id : calAtleta; draft = nuevoDraft(D.crear, a); guardaDraft(); return ir('nuevo'); }
  if (D.delev) { const x = V.find(v => v.id === D.delev); if (!await seguro(`¿Borrar ${esc(x.titulo)}?`, 'Borrar')) return; const {error} = await sb.from('eventos').delete().eq('id', x.id); if (error) return fail('No se pudo borrar', error); toast('Borrado'); return loadAll(); }
  if (D.marca) { marcaSel = D.marca; scrollTo(0, 0); return render(); }
  if (D.delmarca) { if (!await seguro('¿Borrar esta marca?', 'Borrar')) return; const {error} = await sb.from('maximos').delete().eq('id', D.delmarca); if (error) return fail('No se pudo borrar', error); M = M.filter(m => m.id !== D.delmarca); return render(); }
  if (D.tema) { store.set('vch-tema', D.tema); aplicarTema(); return render(); }
  if (D.redondeo) { const {error} = await sb.from('perfiles').update({redondeo:Number(D.redondeo)}).eq('id', me.id); if (error) return fail('No se pudo guardar', error); me.redondeo = Number(D.redondeo); return render(); }
  if (D.qtipo != null) { qTipo = D.qtipo; return render(); }
  if (D.editex) return editarEj(ejer(D.editex));
  if (D.dup) { const x = W.find(y => y.id === D.dup); draft = {...nuevoDraft(X.hoy(), x.athlete), title:x.title, notes:x.notes, items:clone(x.items)}; guardaDraft(); return ir('nuevo'); }
  // registro del atleta
  if (w && work) {
    if (D.rpe) { work.log.rpe = String(work.log.rpe) === D.rpe ? '' : D.rpe; guardaBorrador(); return render(); }
    if (D.masserie) { const it = w.items[D.masserie], s = work.log.items[D.masserie].sets, n = Math.max(s.length, nSeries(it)); while (s.length <= n && s.length < 20) s.push({}); guardaBorrador(); return render(); }
    if (D.igual) { const s = work.log.items[D.igual].sets, j = +D.j, a = $(`#s-${D.igual}-${j - 1}-kg`), b = $(`#s-${D.igual}-${j - 1}-reps`); for (let k = 0; k <= j; k++) s[k] ||= {}; s[j] = {kg:a.value || a.placeholder, reps:b.value || b.placeholder}; guardaBorrador(); return render(); }
    if (D.delvid) { if (!await seguro('¿Quitar este vídeo?', 'Quitar')) return; const l = clone(work.log); l.videos = l.videos.filter(v => v.path !== D.delvid); if (await saveLog(w.id, l, 'Vídeo quitado')) await sb.storage.from('videos').remove([D.delvid]); return; }
  }
  // editor
  if (draft) {
    const i = +D.i;
    if (D.bib) { const it = draft.items[+D.bib], n = await editarEj(null, it); if (n && draft) { it.name = n; elegirEj(it); guardaDraft(); render(); } return; }
    if (D.additem) { draft.items.push(nuevoItem(D.additem)); guardaDraft(); render(); return $('#i-name-' + (draft.items.length - 1))?.focus(); }
    if (D.rm) { draft.items.splice(+D.rm, 1); if (!draft.items.length) draft.items.push(nuevoItem('halterofilia')); }
    else if (D.up) { const k = +D.up; [draft.items[k - 1], draft.items[k]] = [draft.items[k], draft.items[k - 1]]; }
    else if (D.tipo) { const it = draft.items[i]; it.tipo = D.tipo; if (D.tipo === 'halterofilia' && !it.refId) it.refId = ejer(it.exId)?.base || it.exId; }
    else if (D.addl) return otraLinea(+D.addl);
    else if (D.rml) draft.items[i].lineas.splice(+D.rml, 1);
    else return;
    guardaDraft(); render();
  }
});
app.addEventListener('input', e => {
  const t = e.target, D = t.dataset;
  if (t.id === 'eq') { q = t.value; return render(); }
  if (t.id === 'imp') { importar.txt = t.value; if (importar.rows) { importar.rows = null; render(); } return; }
  if (t.id === 'c-pct') { calc.pct = t.value; $('#c-res').textContent = calcTxt(isCoach() ? ruta().id : me.id); return; }
  if (ruta().v === 'entreno' && work) {
    if (t.id === 'com') { work.log.comment = t.value; return guardaBorrador(); }
    if (D.s) { const s = work.log.items[D.i].sets; for (let k = 0; k <= +D.j; k++) s[k] ||= {}; s[D.j][D.s] = D.s === 'done' ? t.checked : t.value; return guardaBorrador(); }
  }
  if (!draft) return;
  if (t.id === 'e-title') draft.title = t.value; else if (t.id === 'e-notes') draft.notes = t.value; else if (t.id === 'e-date') draft.date = t.value;
  else if (D.pick || t.id === 'picktodos') { const ps = $$('[data-pick]'); if (!D.pick) ps.forEach(x => x.checked = t.checked); draft.athletes = ps.filter(x => x.checked).map(x => x.dataset.pick); $('#picktodos').checked = ps.every(x => x.checked); }
  else if (D.k) { const it = draft.items[D.i], antes = it.tipo; it[D.k] = t.value || (D.k === 'refId' ? null : '');
    if (D.k === 'name') { if (elegirEj(it)) { if (it.tipo !== antes) render(); else { const s = $('#i-refId-' + D.i); if (s) s.value = it.refId || ''; } } } }
  else if (D.l) draft.items[D.i].lineas[D.j][D.l] = t.value;
  else return;
  guardaDraft();
  draft.items.forEach((it, i) => $('#nb-' + i)?.classList.toggle('hidden', !nuevoEnBib(it)));
  draft.items.forEach((it, i) => it.lineas.forEach((li, j) => { const s = $(`#pv-${i}-${j}`); if (s) s.textContent = previa(it, li); }));
});
app.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'calat') { calAtleta = t.value; return render(); }
  if (t.id === 'c-ej') { calc.ej = t.value; $('#c-res').textContent = calcTxt(isCoach() ? ruta().id : me.id); return; }
  if (t.id === 'impf' && t.files[0]) { if (/\.xlsx?$/i.test(t.files[0].name)) return toast('Es un Excel: copia las filas y pégalas, o guárdalo como CSV'); return revisarImp(X.texto(await t.files[0].arrayBuffer())); }
  if (t.id === 'foto' && t.files[0]) return subirFoto(t.files[0]);
  if (t.id === 'permbib') { const id = ruta().id, {error} = await sb.rpc('permitir_biblioteca', {p_atleta:id, p_permitir:t.checked}); if (error) { t.checked = !t.checked; return fail('No se pudo cambiar', error); } atleta(id).gestiona_biblioteca = t.checked; return toast('Guardado'); }
  if (t.id !== 'vid') return;
  const f = t.files[0], w = W.find(x => x.id === ruta().id); if (!f || !w) return;
  if (f.size > MAX_VIDEO) { toast('El vídeo pesa más de 50 MB. Recórtalo o grábalo en menor calidad.'); t.value = ''; return; }
  $('#upst').textContent = 'Subiendo vídeo… no cierres la app.';
  const ext = (f.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4', path = `${w.id}/${uid()}.${ext}`;
  const {error} = await sb.storage.from('videos').upload(path, f, {contentType:f.type || 'video/mp4'});
  if (error) { const s = $('#upst'); if (s) s.textContent = 'No se pudo subir: ' + error.message; return; }
  abrir(w); const l = clone(work.log); l.videos = [...(l.videos || []), {path, name:f.name, at:new Date().toISOString()}];
  await saveLog(w.id, l, 'Vídeo subido');
});
app.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('label.btn')) { e.preventDefault(); e.target.click(); } });
// La flecha sale en la línea que se está rellenando y sigue ahí al salir de la casilla: si desapareciera, movería los botones de debajo justo al pulsarlos
let casilla = null;
app.addEventListener('focusin', e => { const t = e.target; if (!draft || !t.matches('[data-l]')) return; casilla = t; $$('.linea.activa').forEach(x => x.classList.remove('activa')); const n = t.closest('.linea'); n.classList.add('activa'); n.querySelector('.sig span').textContent = siguiente(t).txt; });
app.addEventListener('mousedown', e => { if (e.target.closest('[data-sig]')) e.preventDefault(); }); // no quitar el foco: así el teclado del móvil no se cierra
app.addEventListener('click', e => { if (!e.target.closest('[data-sig]') || !draft || !casilla?.isConnected) return; const i = +casilla.dataset.i, s = siguiente(casilla); if (s.nueva) otraLinea(i); irCasilla(s.id); });
app.addEventListener('keydown', e => { if (e.key !== 'Enter' || !draft || !e.target.matches('[data-l]')) return; e.preventDefault(); const s = siguiente(e.target); if (!s.nueva) irCasilla(s.id); });
// Desplegable de ejercicios bajo la casilla: sale al escribir y se elige tocando, o con las flechas e Intro
const cierraSug = () => $$('.sug:not(.hidden)').forEach(s => { s.classList.add('hidden'); s.innerHTML = ''; const n = s.parentNode.querySelector('input'); n.setAttribute('aria-expanded', 'false'); n.removeAttribute('aria-activedescendant'); });
function abreSug(n) {
  const i = n.dataset.i, l = X.sugerir(E, n.value, draft.items[i].tipo), s = $('#sug-' + i); cierraSug(); if (!l.length) return;
  s.innerHTML = l.map((e, j) => `<button type="button" role="option" aria-selected="false" tabindex="-1" id="sug-${i}-${j}" data-sug="${esc(e.id)}"><strong>${esc(e.name)}</strong><span class="mut">${[TIPOS[e.tipo], e.group].filter(Boolean).map(esc).join(' · ')}</span></button>`).join('');
  s.classList.remove('hidden'); s.scrollTop = 0; n.setAttribute('aria-expanded', 'true');
  // que no quede tapado por el teclado o el menú: sube la casilla si falta sitio debajo
  const v = visualViewport, r = n.getBoundingClientRect(); if (v && v.offsetTop + v.height - r.bottom < 300) scrollBy(0, r.top - v.offsetTop - 60);
}
function eligeSug(b) { const i = b.closest('.sug').id.slice(4), it = draft.items[i]; it.name = ejer(b.dataset.sug).name; elegirEj(it); cierraSug(); guardaDraft(); render(); irCasilla(`l-${i}-0-${it.tipo === 'halterofilia' ? 'pct' : 'series'}`); }
app.addEventListener('input', e => { if (draft && e.target.dataset.k === 'name') abreSug(document.getElementById(e.target.id)); });
app.addEventListener('mousedown', e => { if (e.target.closest('.sug')) e.preventDefault(); });
app.addEventListener('click', e => { const b = e.target.closest('[data-sug]'); if (b && draft) eligeSug(b); });
app.addEventListener('focusout', e => { if (e.target.dataset?.k === 'name' && e.target.isConnected) cierraSug(); });
app.addEventListener('keydown', e => {
  const n = e.target; if (!draft || n.dataset.k !== 'name') return;
  const ops = [...$('#sug-' + n.dataset.i).children], k = ops.findIndex(o => o.getAttribute('aria-selected') === 'true');
  if (e.key === 'Escape') return cierraSug();
  if (e.key === 'Enter') { e.preventDefault(); if (ops[k]) eligeSug(ops[k]); else cierraSug(); return; }
  if (!ops.length || !/^Arrow(Down|Up)$/.test(e.key)) return;
  e.preventDefault(); const j = (k + (e.key === 'ArrowDown' ? 1 : k < 0 ? 0 : -1) + ops.length) % ops.length;
  ops.forEach((o, x) => o.setAttribute('aria-selected', x === j)); ops[j].scrollIntoView({block:'nearest'}); n.setAttribute('aria-activedescendant', ops[j].id);
});
let rutaAnt = location.hash;
addEventListener('hashchange', () => { dlgFin?.(null); if (!/marcas/.test(location.hash)) marcaSel = null; else if (/marcas/.test(rutaAnt)) marcaSel = null; 
  // La vista de día se mantiene al volver de un entreno; desde otra sección se empieza por la semana
  if (/^#?(semana|atleta-.*)?$/.test(location.hash) && !/^#(entreno|editar|nuevo)/.test(rutaAnt)) diaVista = null;
  rutaAnt = location.hash; render(); scrollTo(0, 0); });
$('#nav').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.hash === '#semana' && ruta().v === 'semana') { e.preventDefault(); verDia(null); scrollTo(0, 0); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && me && loaded) loadAll(); });

/* ---------- INSTALAR Y ARRANCAR ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (loaded && ruta().v === 'perfil') render(); });
if ('serviceWorker' in navigator && !window.VCH_DEMO) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
// Al tocar un aviso con la app ya abierta: se cargan los datos nuevos y se va al entreno
navigator.serviceWorker?.addEventListener('message', async e => { if (!/^#(semana|entreno-[\w-]+)$/.test(e.data?.abrir || '') || !me) return; await loadAll(); ir(e.data.abrir.slice(1)); });
draft = store.get('vch-borrador2'); store.del('vch-borrador');

async function onSession(s) {
  session = s; err = ''; me = null; loaded = false;
  if (!s) { trainer = null; W = []; L = {}; E = []; M = []; V = []; athletes = []; work = null; draft = null; store.del('vch-borrador2'); return render(); }
  render(); await loadProfile(); render();
  if (me && me.nombre && (isCoach() || me.entrenador_id)) await loadAll();
}
if (cfg.SUPABASE_URL && cfg.SUPABASE_URL !== 'PENDIENTE' && window.supabase) {
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  let last;
  sb.auth.onAuthStateChange((ev, s) => { const id = s?.user?.id || null; if (id === last && ev !== 'SIGNED_OUT') { session = s; return; } last = id; setTimeout(() => onSession(s), 0); });
}
render();
}
