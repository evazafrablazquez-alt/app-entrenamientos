'use strict';
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const pd = s => { const [y,m,d] = (s || today()).split('-').map(Number); return new Date(y, m-1, d); };
const fmtDate = s => pd(s).toLocaleDateString('es-ES', {day:'numeric', month:'short'});
const app = $('#app');
const MAX_VIDEO = 50 * 1024 * 1024;
const store = {get(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(_){return null}}, set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}, del(k){try{localStorage.removeItem(k)}catch(_){}}};

const cfg = window.APP_CONFIG || {};
let sb = null, session = null, me = null, trainer = null;
let athletes = [], W = [], L = {}, E = [], loaded = false, err = '';
let filter = 'pend', openId = null, editId = null, draft = null, q = '', selAthlete = store.get('vch-atleta');
const videoUrls = {};

const toast = t => { const m = $('#msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => m.style.display = 'none', 3000); };
const fail = (what, e) => toast(what + ': ' + (e?.message || e));
const blankItem = () => ({name:'', sets:'', reps:'', weight:'', rest:'', notes:''});
const isCoach = () => me?.rol === 'entrenador';
const athName = id => { const a = athletes.find(x => x.id === id); return a ? (a.nombre || a.email) : 'Sin asignar'; };
const tabs = () => isCoach() ? [['atletas','Atletas'],['nuevo','Crear entrenamiento'],['ejercicios','Ejercicios']] : [['lista','Entrenamientos'],['ejercicios','Ejercicios'],['perfil','Perfil']];
const view = () => { const v = (location.hash || '').slice(1); const ok = isCoach() ? ['atletas','atleta','nuevo','editar','ejercicios','perfil'] : ['lista','ejercicios','perfil']; return ok.includes(v) ? v : ok[0]; };

/* ---------- DATOS ---------- */
const fromW = r => ({id:r.id, title:r.titulo, date:r.fecha, notes:r.notas || '', items:r.items || [], athlete:r.atleta_id});
const fromL = r => ({done:r.hecho, doneAt:r.hecho_at, rpe:r.esfuerzo || '', comment:r.comentario || '', items:r.items || [], videos:r.videos || [], updatedAt:r.updated_at});
const fromE = r => ({id:r.id, name:r.nombre, group:r.grupo || '', desc:r.descripcion || ''});

async function loadProfile() {
  const {data, error} = await sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) { err = 'No se pudo cargar tu perfil: ' + error.message; return; }
  me = data;
  if (!me) { err = 'Tu cuenta no tiene perfil todavía. Cierra sesión y vuelve a entrar.'; return; }
  trainer = null;
  if (me.entrenador_id) {
    const r = await sb.from('perfiles').select('id,nombre,email').eq('id', me.entrenador_id).maybeSingle();
    trainer = r.data;
  }
}

async function loadAll() {
  if (!me) return;
  const reqs = [sb.from('entrenamientos').select('*'), sb.from('registros').select('*'), sb.from('ejercicios').select('*')];
  if (isCoach()) reqs.push(sb.from('perfiles').select('id,nombre,email,created_at').eq('entrenador_id', me.id));
  const [w, l, e, a] = await Promise.all(reqs);
  const bad = w.error || l.error || e.error || a?.error;
  if (bad) { err = 'No se pudieron cargar los datos: ' + bad.message; render(); return; }
  err = '';
  W = w.data.map(fromW);
  L = {}; l.data.forEach(r => L[r.entrenamiento_id] = fromL(r));
  E = e.data.map(fromE);
  if (a) athletes = a.data.sort((x, y) => (x.nombre || x.email).localeCompare(y.nombre || y.email, 'es'));
  $('#exlist').innerHTML = E.map(x => `<option value="${esc(x.name)}">`).join('');
  loaded = true;
  const v = view(), act = document.activeElement;
  if (v === 'nuevo' || v === 'editar') return;
  if (act && act.matches('input,textarea') && app.contains(act)) return;
  render();
}

async function saveLog(id, l, okMsg) {
  const row = {entrenamiento_id:id, hecho:!!l.done, hecho_at:l.doneAt || null, esfuerzo:l.rpe || '', comentario:l.comment || '', items:l.items || [], videos:l.videos || [], updated_at:new Date().toISOString()};
  const {error} = await sb.from('registros').upsert(row);
  if (error) return fail('No se pudo guardar', error);
  L[id] = l; toast(okMsg); render();
}

async function signVideos(list) {
  const need = list.filter(v => !videoUrls[v.path]);
  if (!need.length) return;
  const {data} = await sb.storage.from('videos').createSignedUrls(need.map(v => v.path), 3600);
  if (!data) return;
  data.forEach(d => { if (d.signedUrl) videoUrls[d.path] = d.signedUrl; });
  render();
}

/* ---------- PANTALLAS ---------- */
function renderNav() {
  const v = view(), show = !!(me && me.nombre && (isCoach() || me.entrenador_id));
  $('#nav').classList.toggle('hidden', !show);
  $('#out').classList.toggle('hidden', !session);
  if (!show) return;
  const active = v === 'editar' ? 'nuevo' : v === 'atleta' ? 'atletas' : v;
  $('#nav').innerHTML = tabs().map(([k, n]) => `<a href="#${k}" class="${k === active ? 'on' : ''}">${n}</a>`).join('');
  $('#sub').textContent = isCoach() ? 'Tus atletas, sus entrenamientos y cómo les va.' : 'Lo que te manda tu entrenador, lo que haces y cómo te ha ido.';
}

function render() {
  renderNav();
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL === 'PENDIENTE') { app.innerHTML = '<div class="card empty">La app aún no está conectada a la base de datos.</div>'; return; }
  if (!sb) { app.innerHTML = '<div class="card empty">No se pudo cargar la app. Revisa tu conexión y recarga.</div>'; return; }
  if (!session) return renderAuth();
  if (err) { app.innerHTML = '<div class="card empty">' + esc(err) + '</div>'; return; }
  if (!me) { app.innerHTML = '<p class="empty">Cargando…</p>'; return; }
  if (!me.nombre) return renderName();
  if (!isCoach() && !me.entrenador_id) return renderJoin();
  if (!loaded) { app.innerHTML = '<p class="empty">Cargando…</p>'; return; }
  const v = view();
  if (v === 'nuevo' || v === 'editar') return renderEditor();
  if (v === 'ejercicios') return renderLib();
  if (v === 'perfil') return renderProfile();
  if (v === 'atletas') return renderAthletes();
  if (v === 'atleta') return renderList(selAthlete);
  renderList(me.id);
}

let authMode = 'in';
function renderAuth() {
  app.innerHTML = `<div class="card auth"><h2 style="font-size:28px">${authMode === 'in' ? 'Entrar' : 'Crear cuenta'}</h2>
  <form id="authf"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" required>
  <label for="a-pass">Contraseña</label><input id="a-pass" type="password" autocomplete="${authMode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required>
  <div class="row" style="margin-top:14px"><button type="submit">${authMode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
  <button type="button" class="sec" id="swmode">${authMode === 'in' ? 'Es mi primera vez' : 'Ya tengo cuenta'}</button></div>
  ${authMode === 'in' ? '<p><button type="button" class="sec" id="forgot" style="min-height:36px">He olvidado la contraseña</button></p>' : ''}
  <p id="authst" class="mut"></p></form></div>`;
}

function renderName() {
  app.innerHTML = `<div class="card auth"><h2 style="font-size:28px">¿Cómo te llamas?</h2><p class="mut">${isCoach() ? 'Tus atletas verán este nombre.' : 'Tu entrenador verá este nombre.'}</p>
  <form id="namef"><label for="p-name">Nombre</label><input id="p-name" autocomplete="name" required maxlength="60">
  <div class="row" style="margin-top:14px"><button type="submit">Continuar</button></div></form></div>`;
}

function renderJoin() {
  app.innerHTML = `<div class="card auth"><h2 style="font-size:28px">Conéctate con tu entrenador</h2><p class="mut">Pídele su código de 6 caracteres y escríbelo aquí.</p>
  <form id="joinf"><label for="j-code">Código del entrenador</label><input id="j-code" autocomplete="off" autocapitalize="characters" maxlength="6" required style="text-transform:uppercase;letter-spacing:.2em;font-size:22px">
  <div class="row" style="margin-top:14px"><button type="submit">Conectar</button></div><p id="joinst" class="mut"></p></form></div>`;
}

function renderProfile() {
  app.innerHTML = `<div class="card"><h2 style="font-size:28px">Perfil</h2>
  <form id="namef"><label for="p-name">Nombre</label><input id="p-name" value="${esc(me.nombre)}" maxlength="60" required>
  <div class="row" style="margin-top:10px"><button type="submit">Guardar nombre</button></div></form>
  <p class="mut" style="margin-top:16px">Email: ${esc(me.email)}</p>
  ${isCoach() ? `<p>Tu código de entrenador: <strong style="font-size:22px;letter-spacing:.15em">${esc(me.codigo)}</strong></p>` : `<p>Tu entrenador: <strong>${esc(trainer?.nombre || trainer?.email || '—')}</strong></p>`}</div>`;
}

function renderAthletes() {
  const t = today();
  let h = `<div class="card"><div class="row" style="justify-content:space-between"><div><div class="mut">Tu código de entrenador</div>
    <div style="font:800 34px Archivo,sans-serif;letter-spacing:.15em">${esc(me.codigo || '—')}</div></div>
    <div class="row"><button class="sec" id="copycode">Copiar</button><button class="sec" id="newcode">Cambiar código</button></div></div>
    <p class="mut">Tus atletas crean su cuenta en la app y escriben este código para conectarse contigo. Si cambias el código, los ya conectados siguen contigo.</p><div id="cf"></div></div>`;
  if (!athletes.length) h += '<div class="card empty">Aún no tienes atletas conectados. Pásales tu código.</div>';
  for (const a of athletes) {
    const ws = W.filter(w => w.athlete === a.id);
    const pend = ws.filter(w => !L[w.id]?.done), late = pend.filter(w => w.date < t).length;
    const done = ws.filter(w => L[w.id]?.done).sort((x, y) => (L[y.id].doneAt || '').localeCompare(L[x.id].doneAt || ''));
    const last = done[0];
    h += `<div class="card"><div class="w" data-ath="${esc(a.id)}" role="button" tabindex="0">
      <div class="date" style="background:var(--brand)">${esc((a.nombre || a.email).trim().charAt(0).toUpperCase())}</div>
      <div style="flex:1"><h3>${esc(a.nombre || a.email)}</h3>
      <div class="mut">${pend.length} pendientes${late ? ` · <span class="tag hoy">${late} atrasados</span>` : ''} · ${done.length} hechos${last ? ` · último el ${new Date(L[last.id].doneAt).toLocaleDateString('es-ES',{day:'numeric',month:'short'})}` : ''}</div>
      ${last && L[last.id].comment ? `<div class="mut" style="margin-top:4px">“${esc(L[last.id].comment.slice(0, 120))}${L[last.id].comment.length > 120 ? '…' : ''}”</div>` : ''}</div></div></div>`;
  }
  app.innerHTML = h;
}

function renderList(athleteId) {
  const coach = isCoach();
  if (coach && !athletes.some(a => a.id === athleteId)) { location.hash = '#atletas'; return; }
  const t = today();
  let ws = W.filter(w => w.athlete === athleteId).sort((a,b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  if (filter === 'pend') ws = ws.filter(w => !L[w.id]?.done);
  else if (filter === 'hechos') ws = ws.filter(w => L[w.id]?.done).reverse();
  const f = [['pend','Pendientes'],['hechos','Hechos'],['todos','Todos']].map(([k,n]) => `<button class="${filter === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('');
  let h = '';
  if (coach) h += `<div class="card"><div class="row" style="justify-content:space-between"><div><a href="#atletas" class="mut">← Atletas</a><h2 style="font-size:28px;margin-top:4px">${esc(athName(athleteId))}</h2></div>
    <div class="row"><button id="newfor">Nuevo entrenamiento</button><button class="del" id="rmath">Desconectar</button></div></div><div id="cf"></div></div>`;
  h += `<div class="filters">${f}<button data-reload="1">Actualizar</button></div>`;
  if (!ws.length) h += `<div class="card empty">${filter === 'pend' ? (coach ? 'No tiene entrenamientos pendientes.' : 'No tienes entrenamientos pendientes.') : 'Nada por aquí todavía.'}</div>`;
  for (const w of ws) {
    const l = L[w.id] || {}, d = pd(w.date);
    const st = l.done ? '<span class="tag ok">Hecho</span>' : w.date === t ? '<span class="tag hoy">Hoy</span>' : w.date < t ? '<span class="tag">Atrasado</span>' : '';
    h += `<div class="card ${l.done ? 'done' : ''}"><div class="w" data-open="${esc(w.id)}" role="button" tabindex="0">
      <div class="date">${d.getDate()}<small>${d.toLocaleDateString('es-ES',{month:'short'})}</small></div>
      <div><h3>${esc(w.title || 'Entrenamiento')}</h3><div class="mut">${(w.items || []).length} ejercicios · ${d.toLocaleDateString('es-ES',{weekday:'long'})} ${st}${coach && l.videos?.length ? ` · ${l.videos.length} vídeo${l.videos.length > 1 ? 's' : ''}` : ''}</div></div></div>
      ${openId === w.id ? (coach ? coachDetail(w, l) : detail(w, l)) : ''}</div>`;
  }
  app.innerHTML = h;
  const o = openId && L[openId];
  if (o && o.videos?.length) signVideos(o.videos);
}

const prescription = it => [it.sets && it.sets + ' series', it.reps && it.reps + ' reps', it.weight, it.rest && 'desc. ' + it.rest].filter(Boolean).map(esc).join(' · ');
const videoBlock = (l, canDelete) => (l.videos || []).map(v => `<div>${videoUrls[v.path] && /^https:/.test(videoUrls[v.path]) ? `<video controls playsinline preload="metadata" src="${esc(videoUrls[v.path])}"></video>` : '<p class="mut">Cargando vídeo…</p>'}<div class="row mut">${esc(v.name)}${canDelete ? ` <button class="sec" data-delvid="${esc(v.path)}" style="min-height:36px">Quitar</button>` : ''}</div></div>`).join('');

function coachDetail(w, l) {
  const li = l.items || [];
  let h = '<div style="margin-top:14px">';
  if (w.notes) h += `<p style="white-space:pre-wrap">${esc(w.notes)}</p>`;
  (w.items || []).forEach((it, i) => {
    const r = li[i] || {};
    h += `<div class="ex"><div class="exh"><span class="tag ${r.done ? 'ok' : ''}" style="flex:none">${r.done ? 'Hecho' : 'Pendiente'}</span>
      <div style="flex:1"><div class="big">${esc(it.name || 'Ejercicio')}</div><div class="mut">${prescription(it)}</div>
      ${it.notes ? `<div class="mut" style="white-space:pre-wrap">${esc(it.notes)}</div>` : ''}
      ${r.result ? `<p style="margin:6px 0 0"><strong>Hizo:</strong> ${esc(r.result)}</p>` : ''}</div></div></div>`;
  });
  if (l.rpe) h += `<p><strong>Esfuerzo:</strong> ${esc(l.rpe)}/10</p>`;
  if (l.comment) h += `<p style="white-space:pre-wrap"><strong>Comentario:</strong> ${esc(l.comment)}</p>`;
  if (l.videos?.length) h += `<label>Vídeos</label>${videoBlock(l, false)}`;
  if (!l.updatedAt) h += '<p class="mut">Todavía no ha registrado nada.</p>';
  h += `<div class="row" style="margin-top:16px"><button class="sec" data-edit="${esc(w.id)}">Editar</button><button class="sec" data-dup="${esc(w.id)}">Duplicar</button></div>
  ${l.done && l.doneAt ? `<p class="mut">Hecho el ${new Date(l.doneAt).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'})}</p>` : ''}</div>`;
  return h;
}

function detail(w, l) {
  const li = l.items || [];
  let h = '<div style="margin-top:14px">';
  if (w.notes) h += `<p style="white-space:pre-wrap">${esc(w.notes)}</p>`;
  (w.items || []).forEach((it, i) => {
    const r = li[i] || {};
    const exd = E.find(e => e.name.toLowerCase() === (it.name || '').toLowerCase());
    h += `<div class="ex"><div class="exh"><input type="checkbox" id="c-${i}" ${r.done ? 'checked' : ''} aria-label="Hecho">
      <div style="flex:1"><div class="big">${esc(it.name || 'Ejercicio')}</div><div class="mut">${prescription(it)}</div>
      ${it.notes ? `<div class="mut" style="white-space:pre-wrap">${esc(it.notes)}</div>` : ''}
      ${exd && exd.desc ? `<details><summary class="mut">Cómo se hace</summary><p class="mut" style="white-space:pre-wrap">${esc(exd.desc)}</p></details>` : ''}
      <label for="r-${i}">Lo que hice (pesos, reps…)</label><input id="r-${i}" value="${esc(r.result)}" placeholder="Ej. 40 kg x 10, 10, 8"></div></div></div>`;
  });
  h += `<label for="rpe">Esfuerzo percibido (1-10)</label><input id="rpe" type="number" min="1" max="10" inputmode="numeric" value="${esc(l.rpe)}">
  <label for="com">Comentarios para tu entrenador</label><textarea id="com" placeholder="Cómo te has sentido, molestias, dudas…">${esc(l.comment)}</textarea>
  <label>Vídeos</label>${videoBlock(l, true)}
  <div class="row" style="margin-top:8px"><input type="file" id="vid" accept="video/*" style="flex:1"><span class="mut">Máx. 50 MB por vídeo</span></div><div id="upst" class="mut"></div>
  <div class="row" style="margin-top:16px"><button id="save" class="sec">Guardar</button>
  ${l.done ? '<button id="undone" class="sec">Marcar como no hecho</button>' : '<button id="done" class="ok">Guardar y marcar como hecho</button>'}</div>
  ${l.done && l.doneAt ? `<p class="mut">Hecho el ${new Date(l.doneAt).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'})}</p>` : ''}</div>`;
  return h;
}

function collectLog(w, base) {
  const l = {...(base || {})};
  l.items = (w.items || []).map((_, i) => ({done:!!$('#c-' + i)?.checked, result:$('#r-' + i)?.value.trim() || ''}));
  l.rpe = $('#rpe')?.value || ''; l.comment = $('#com')?.value || ''; l.videos = [...(base?.videos || [])];
  return l;
}

/* ---------- EDITOR (entrenador) ---------- */
function newDraft(athleteIds) { return {title:'', date:today(), notes:'', items:[blankItem()], athletes:athleteIds || (selAthlete && athletes.some(a => a.id === selAthlete) ? [selAthlete] : [])}; }
function renderEditor() {
  if (!athletes.length) { app.innerHTML = '<div class="card empty">Primero conecta a algún atleta: pásale tu código desde la pestaña <a href="#atletas">Atletas</a>.</div>'; return; }
  if (!draft) {
    const w = editId && W.find(x => x.id === editId);
    draft = w ? JSON.parse(JSON.stringify({title:w.title, date:w.date, notes:w.notes || '', items:w.items.length ? w.items : [blankItem()], athletes:[w.athlete]})) : newDraft();
    if (!w) editId = null;
  }
  if (!Array.isArray(draft.athletes)) draft.athletes = [];
  const d = draft;
  let h = `<div class="card"><h2 style="font-size:28px">${editId ? 'Editar entrenamiento' : 'Nuevo entrenamiento'}</h2>
  ${editId ? `<p class="mut">Para ${esc(athName(d.athletes[0]))}</p>` : `<label>Para</label><div class="row">${athletes.map(a => `<label style="display:flex;gap:8px;align-items:center;margin:0;padding:8px 12px;border:1px solid var(--line);border-radius:10px;font-weight:400"><input type="checkbox" data-ath-pick="${esc(a.id)}" ${d.athletes.includes(a.id) ? 'checked' : ''} style="width:22px;min-height:0;height:22px">${esc(a.nombre || a.email)}</label>`).join('')}</div>`}
  <div class="row"><div style="flex:2 1 200px"><label for="e-title">Título</label><input id="e-title" value="${esc(d.title)}" placeholder="Ej. Arrancada técnica"></div>
  <div style="flex:1 1 150px"><label for="e-date">Fecha</label><input id="e-date" type="date" value="${esc(d.date)}"></div></div>
  <label for="e-notes">Indicaciones generales</label><textarea id="e-notes" placeholder="Calentamiento, objetivo de la sesión…">${esc(d.notes)}</textarea></div>`;
  d.items.forEach((it, i) => {
    h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="big">Ejercicio ${i+1}</span>
    <div class="row">${i > 0 ? `<button class="sec" data-up="${i}" aria-label="Subir">↑</button>` : ''}<button class="sec" data-rm="${i}">Quitar</button></div></div>
    <label for="i-name-${i}">Ejercicio</label><input id="i-name-${i}" data-k="name" data-i="${i}" list="exlist" value="${esc(it.name)}" placeholder="Escribe o elige de la biblioteca">
    <div class="grid">${[['sets','Series','4'],['reps','Reps','3'],['weight','Peso','70%'],['rest','Descanso','2 min']].map(([k,n,p]) => `<div><label for="i-${k}-${i}">${n}</label><input id="i-${k}-${i}" data-k="${k}" data-i="${i}" value="${esc(it[k])}" placeholder="${p}"></div>`).join('')}</div>
    <label for="i-notes-${i}">Notas</label><input id="i-notes-${i}" data-k="notes" data-i="${i}" value="${esc(it.notes)}" placeholder="Técnica, tempo…"></div>`;
  });
  h += `<div class="row"><button class="sec" id="additem">+ Añadir ejercicio</button></div>
  <div class="row" style="margin-top:16px"><button id="savew">${editId ? 'Guardar cambios' : 'Enviar entrenamiento'}</button>
  ${editId ? '<button class="del" id="delw">Borrar</button>' : ''}<button class="sec" id="cancelw">Cancelar</button></div><div id="cf"></div>`;
  app.innerHTML = h;
}
function readDraft() {
  if (!draft) return;
  draft.title = $('#e-title')?.value ?? draft.title; draft.date = $('#e-date')?.value ?? draft.date; draft.notes = $('#e-notes')?.value ?? draft.notes;
  document.querySelectorAll('[data-k]').forEach(el => { const it = draft.items[+el.dataset.i]; if (it) it[el.dataset.k] = el.value; });
  if (!editId) { const picks = [...document.querySelectorAll('[data-ath-pick]')]; if (picks.length) draft.athletes = picks.filter(p => p.checked).map(p => p.dataset.athPick); }
  store.set('vch-borrador', {draft, editId});
}
function leaveEditor(to) { draft = null; editId = null; store.del('vch-borrador'); location.hash = to || (selAthlete ? '#atleta' : '#atletas'); }

/* ---------- BIBLIOTECA ---------- */
function renderLib() {
  const coach = isCoach();
  const list = E.filter(e => !q || (e.name + ' ' + e.group).toLowerCase().includes(q.toLowerCase())).sort((a,b) => a.name.localeCompare(b.name, 'es'));
  let h = `<div class="card"><h2 style="font-size:28px">Biblioteca de ejercicios</h2><p class="mut">${E.length} ejercicios.${coach ? ' Aparecen como sugerencias al crear un entrenamiento y tus atletas pueden consultarlos.' : ' Los ha preparado tu entrenador.'}</p>
  <input id="eq" placeholder="Buscar ejercicio o grupo" value="${esc(q)}">
  <div id="libl">${list.map(e => `<div class="libitem"><div><strong>${esc(e.name)}</strong> ${e.group ? `<span class="tag">${esc(e.group)}</span>` : ''}${e.desc ? `<div class="mut">${esc(e.desc)}</div>` : ''}</div>${coach ? `<button class="sec" data-delex="${esc(e.id)}" style="flex:none">Borrar</button>` : ''}</div>`).join('') || '<p class="mut">Sin ejercicios todavía.</p>'}</div></div>`;
  if (coach) h += `<div class="card"><h3>Añadir uno</h3><div class="row"><div style="flex:2 1 200px"><label for="x-name">Nombre</label><input id="x-name"></div><div style="flex:1 1 140px"><label for="x-group">Grupo</label><input id="x-group" placeholder="Arrancada"></div></div>
  <label for="x-desc">Descripción</label><input id="x-desc" placeholder="Cómo se hace, opcional"><div class="row" style="margin-top:10px"><button id="addex">Añadir</button></div></div>
  <div class="card"><h3>Importar muchos a la vez</h3><p class="mut">Pega una lista o sube un archivo CSV (puedes guardarlo desde Excel). Una línea por ejercicio: <code>nombre;grupo;descripción</code>. También vale con comas. Solo el nombre es obligatorio. Los repetidos se saltan.</p>
  <textarea id="imp" placeholder="Arrancada;Halterofilia;Desde el suelo hasta encima de la cabeza en un movimiento&#10;Sentadilla frontal;Pierna&#10;Dominadas;Espalda"></textarea>
  <div class="row" style="margin-top:8px"><input type="file" id="impf" accept=".csv,.txt,text/csv,text/plain" style="flex:1"><button id="doimp">Importar</button></div><div id="impst" class="mut"></div></div>`;
  app.innerHTML = h;
}
function parseCSV(t) {
  const out = [];
  for (let line of t.split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    const cells = []; let cur = '', qq = false;
    for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (qq && line[i+1] === '"') { cur += '"'; i++; } else qq = !qq; } else if (c === sep && !qq) { cells.push(cur); cur = ''; } else cur += c; }
    cells.push(cur);
    const [name, group, ...rest] = cells.map(s => s.trim());
    if (name && !/^(nombre|name|ejercicio)$/i.test(name)) out.push({nombre:name, grupo:group || '', descripcion:rest.join(', ').trim()});
  }
  return out;
}
async function importEx(text) {
  const have = new Set(E.map(e => e.name.toLowerCase())), rows = [];
  let skipped = 0;
  for (const r of parseCSV(text)) { const k = r.nombre.toLowerCase(); if (have.has(k)) { skipped++; continue; } have.add(k); rows.push(r); }
  if (!rows.length) return toast(skipped ? 'Todos ya estaban en la biblioteca' : 'No he encontrado ejercicios');
  $('#impst').textContent = `Importando ${rows.length}…`;
  for (let i = 0; i < rows.length; i += 200) {
    const {error} = await sb.from('ejercicios').insert(rows.slice(i, i + 200));
    if (error) { $('#impst').textContent = ''; return fail('Error al importar', error); }
  }
  toast(`${rows.length} ejercicios importados${skipped ? `, ${skipped} repetidos saltados` : ''}`);
  await loadAll(); render();
}

/* ---------- EVENTOS ---------- */
app.addEventListener('submit', async e => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'authf') {
    const email = $('#a-email').value.trim(), password = $('#a-pass').value, st = $('#authst');
    st.textContent = 'Un momento…';
    if (authMode === 'in') {
      const {error} = await sb.auth.signInWithPassword({email, password});
      st.textContent = error ? (/invalid/i.test(error.message) ? 'Email o contraseña incorrectos.' : /confirm/i.test(error.message) ? 'Antes tienes que confirmar tu email con el enlace que te enviamos.' : error.message) : '';
    } else {
      const {data, error} = await sb.auth.signUp({email, password, options:{emailRedirectTo:location.origin + location.pathname}});
      if (error) st.textContent = error.message;
      else if (!data.session) st.textContent = 'Cuenta creada. Revisa tu email y pulsa el enlace de confirmación; después entra aquí.';
    }
  }
  if (id === 'namef') {
    const nombre = $('#p-name').value.trim(); if (!nombre) return;
    const {error} = await sb.from('perfiles').update({nombre}).eq('id', me.id);
    if (error) return fail('No se pudo guardar', error);
    me.nombre = nombre; toast('Guardado'); render(); if (!loaded) loadAll();
  }
  if (id === 'joinf') {
    const code = $('#j-code').value.trim().toUpperCase(), st = $('#joinst');
    st.textContent = 'Comprobando…';
    const {data, error} = await sb.rpc('unirse', {p_codigo:code});
    if (error) { st.textContent = /no válido/i.test(error.message) ? 'Ese código no existe. Revísalo con tu entrenador.' : error.message; return; }
    toast('¡Conectado' + (data ? ' con ' + data : '') + '!');
    await loadProfile(); await loadAll(); location.hash = '#lista'; render();
  }
});

app.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-open],[data-ath]'); if (!t) return;
  if (t.id === 'swmode') { authMode = authMode === 'in' ? 'up' : 'in'; return render(); }
  if (t.id === 'forgot') {
    const email = $('#a-email').value.trim(); if (!email) return toast('Escribe primero tu email');
    const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname});
    return toast(error ? error.message : 'Te hemos enviado un email para cambiar la contraseña');
  }
  if (t.id === 'copycode') { try { await navigator.clipboard.writeText(me.codigo); toast('Código copiado'); } catch (_) { toast('Tu código es ' + me.codigo); } return; }
  if (t.id === 'newcode') { $('#cf').innerHTML = '<div class="confirm">¿Cambiar el código? El anterior dejará de servir para nuevos atletas. <div class="row" style="margin-top:8px"><button id="codeyes">Sí, cambiar</button><button id="cfno">No</button></div></div>'; return; }
  if (t.id === 'codeyes') { const {data, error} = await sb.rpc('cambiar_codigo'); if (error) return fail('No se pudo cambiar', error); me.codigo = data; toast('Código nuevo: ' + data); return render(); }
  if (t.id === 'cfno') { $('#cf').innerHTML = ''; return; }
  if (t.dataset.ath) { selAthlete = t.dataset.ath; store.set('vch-atleta', selAthlete); openId = null; filter = 'pend'; location.hash = '#atleta'; return; }
  if (t.id === 'newfor') { draft = newDraft([selAthlete]); editId = null; location.hash = '#nuevo'; return; }
  if (t.id === 'rmath') { $('#cf').innerHTML = `<div class="confirm">¿Desconectar a ${esc(athName(selAthlete))}? Dejará de recibir tus entrenamientos; los ya enviados se conservan. <div class="row" style="margin-top:8px"><button id="rmyes">Sí, desconectar</button><button id="cfno">No</button></div></div>`; return; }
  if (t.id === 'rmyes') { const {error} = await sb.rpc('quitar_atleta', {p_atleta:selAthlete}); if (error) return fail('No se pudo', error); toast('Desconectado'); selAthlete = null; store.del('vch-atleta'); await loadAll(); location.hash = '#atletas'; return; }
  if (t.dataset.reload) { await loadAll(); return toast('Actualizado'); }
  if (t.dataset.f) { filter = t.dataset.f; openId = null; return render(); }
  if (t.dataset.open) { openId = openId === t.dataset.open ? null : t.dataset.open; return render(); }
  if (t.dataset.edit) { editId = t.dataset.edit; draft = null; location.hash = '#editar'; return; }
  if (t.dataset.dup) { const w = W.find(x => x.id === t.dataset.dup); if (!w) return; editId = null; draft = {title:w.title + ' (copia)', date:today(), notes:w.notes, items:JSON.parse(JSON.stringify(w.items)), athletes:[w.athlete]}; location.hash = '#nuevo'; return; }
  const w = W.find(x => x.id === openId);
  if (t.id === 'save' && w) return saveLog(w.id, collectLog(w, L[w.id]), 'Guardado');
  if (t.id === 'done' && w) { const l = collectLog(w, L[w.id]); l.done = true; l.doneAt = new Date().toISOString(); return saveLog(w.id, l, '¡Entrenamiento hecho!'); }
  if (t.id === 'undone' && w) { const l = collectLog(w, L[w.id]); l.done = false; l.doneAt = null; return saveLog(w.id, l, 'Marcado como pendiente'); }
  if (t.dataset.delvid && w) {
    const path = t.dataset.delvid, l = collectLog(w, L[w.id]);
    l.videos = l.videos.filter(v => v.path !== path);
    await saveLog(w.id, l, 'Vídeo quitado');
    await sb.storage.from('videos').remove([path]);
    return;
  }
  if (t.dataset.rm) { readDraft(); draft.items.splice(+t.dataset.rm, 1); if (!draft.items.length) draft.items.push(blankItem()); return renderEditor(); }
  if (t.dataset.up) { readDraft(); const i = +t.dataset.up; [draft.items[i-1], draft.items[i]] = [draft.items[i], draft.items[i-1]]; return renderEditor(); }
  if (t.id === 'additem') { readDraft(); draft.items.push(blankItem()); renderEditor(); $('#i-name-' + (draft.items.length - 1))?.focus(); return; }
  if (t.id === 'cancelw') return leaveEditor();
  if (t.id === 'savew') {
    readDraft();
    const items = draft.items.filter(i => i.name.trim());
    if (!items.length) return toast('Añade al menos un ejercicio');
    if (!draft.athletes.length) return toast('Elige al menos un atleta');
    const base = {titulo:draft.title.trim() || 'Entrenamiento', fecha:draft.date || today(), notas:draft.notes, items, updated_at:new Date().toISOString()};
    t.disabled = true;
    const {error} = editId
      ? await sb.from('entrenamientos').update(base).eq('id', editId)
      : await sb.from('entrenamientos').insert(draft.athletes.map(a => ({...base, id:uid(), atleta_id:a, entrenador_id:me.id})));
    t.disabled = false;
    if (error) return fail('No se pudo guardar', error);
    const n = draft.athletes.length;
    toast(editId ? 'Cambios guardados' : n > 1 ? `Enviado a ${n} atletas` : 'Entrenamiento enviado');
    if (n === 1) { selAthlete = draft.athletes[0]; store.set('vch-atleta', selAthlete); }
    filter = 'pend'; openId = editId;
    leaveEditor(n === 1 ? '#atleta' : '#atletas'); await loadAll(); return;
  }
  if (t.id === 'delw') { $('#cf').innerHTML = '<div class="confirm">¿Borrar este entrenamiento y lo registrado en él? <div class="row" style="margin-top:8px"><button id="delyes">Sí, borrar</button><button id="cfno">No</button></div></div>'; return; }
  if (t.id === 'delyes') {
    const id = editId, vids = (L[id]?.videos || []).map(v => v.path);
    const {error} = await sb.from('entrenamientos').delete().eq('id', id);
    if (error) return fail('No se pudo borrar', error);
    if (vids.length) await sb.storage.from('videos').remove(vids);
    toast('Borrado'); leaveEditor(); await loadAll(); return;
  }
  if (t.id === 'addex') {
    const name = $('#x-name').value.trim(); if (!name) return toast('Pon un nombre');
    if (E.some(x => x.name.toLowerCase() === name.toLowerCase())) return toast('Ya existe');
    const {error} = await sb.from('ejercicios').insert({nombre:name, grupo:$('#x-group').value.trim(), descripcion:$('#x-desc').value.trim()});
    if (error) return fail('Error', error);
    toast('Añadido'); await loadAll(); render(); return;
  }
  if (t.dataset.delex) { const {error} = await sb.from('ejercicios').delete().eq('id', t.dataset.delex); if (error) return fail('Error', error); await loadAll(); render(); return; }
  if (t.id === 'doimp') { const f = $('#impf').files[0]; const txt = f ? await f.text() : $('#imp').value; if (!txt.trim()) return toast('Pega una lista o elige un archivo'); return importEx(txt); }
});
app.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && (e.target.dataset?.open || e.target.dataset?.ath)) { e.preventDefault(); e.target.click(); } });
app.addEventListener('input', e => {
  if (e.target.id === 'eq') { q = e.target.value; const p = e.target.selectionStart; renderLib(); const n = $('#eq'); n.focus(); n.setSelectionRange(p, p); }
  else if (draft && (e.target.dataset.k || e.target.dataset.athPick || /^e-/.test(e.target.id))) readDraft();
});
app.addEventListener('change', async e => {
  if (e.target.dataset?.athPick) return readDraft();
  if (e.target.id !== 'vid') return;
  const f = e.target.files[0], w = W.find(x => x.id === openId); if (!f || !w) return;
  if (f.size > MAX_VIDEO) { toast('El vídeo pesa más de 50 MB. Recórtalo o grábalo en menor calidad.'); e.target.value = ''; return; }
  const st = $('#upst'); st.textContent = 'Subiendo vídeo… no cierres la app.';
  const ext = (f.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  const path = `${w.id}/${uid()}.${ext}`;
  const {error} = await sb.storage.from('videos').upload(path, f, {contentType:f.type || 'video/mp4'});
  if (error) { st.textContent = 'No se pudo subir: ' + error.message; return; }
  const l = collectLog(w, L[w.id]); l.videos.push({path, name:f.name, at:new Date().toISOString()});
  await saveLog(w.id, l, 'Vídeo subido');
});
addEventListener('hashchange', () => { const h = (location.hash || '').slice(1); if (h === 'nuevo' && editId) { editId = null; draft = null; } if (h !== 'nuevo' && h !== 'editar' && !editId) { /* conservar borrador nuevo */ } render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && me && loaded) loadAll(); });
$('#out').addEventListener('click', async () => { await sb.auth.signOut(); });

/* ---------- INSTALAR ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#install').classList.remove('hidden'); });
$('#install').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install').classList.add('hidden'); });
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- ARRANQUE ---------- */
{ const s = store.get('vch-borrador'); if (s && s.draft) { draft = s.draft; editId = s.editId || null; } }

async function onSession(s) {
  session = s; err = '';
  if (!s) { me = null; trainer = null; loaded = false; W = []; L = {}; E = []; athletes = []; return render(); }
  me = null; render();
  await loadProfile();
  render();
  if (me && me.nombre && (isCoach() || me.entrenador_id)) await loadAll();
}

if (cfg.SUPABASE_URL && cfg.SUPABASE_URL !== 'PENDIENTE' && window.supabase) {
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  let last;
  sb.auth.onAuthStateChange((ev, s) => {
    const id = s?.user?.id || null;
    if (id === last && ev !== 'SIGNED_OUT') { session = s; return; }
    last = id;
    setTimeout(() => onSession(s), 0);
  });
}
render();
}
