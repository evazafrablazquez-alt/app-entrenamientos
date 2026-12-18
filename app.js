'use strict';
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const pd = s => { const [y,m,d] = (s || today()).split('-').map(Number); return new Date(y, m-1, d); };
const app = $('#app');
const MAX_VIDEO = 50 * 1024 * 1024;

const cfg = window.APP_CONFIG || {};
let sb = null, session = null, member = null;
let W = [], L = {}, E = [], loaded = false, err = '';
let filter = 'pend', openId = null, editId = null, draft = null, q = '';
const videoUrls = {};

const toast = t => { const m = $('#msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => m.style.display = 'none', 3000); };
const blankItem = () => ({name:'', sets:'', reps:'', weight:'', rest:'', notes:''});
const blankDraft = () => ({title:'', date:today(), notes:'', items:[blankItem()]});
const view = () => (location.hash || '#lista').slice(1);
const fail = (what, e) => toast(what + ': ' + (e?.message || e));

/* ---------- DATOS ---------- */
const fromW = r => ({id:r.id, title:r.titulo, date:r.fecha, notes:r.notas || '', items:r.items || [], createdAt:r.created_at});
const fromL = r => ({done:r.hecho, doneAt:r.hecho_at, rpe:r.esfuerzo || '', comment:r.comentario || '', items:r.items || [], videos:r.videos || []});
const fromE = r => ({id:r.id, name:r.nombre, group:r.grupo || '', desc:r.descripcion || ''});

async function loadAll() {
  const [w, l, e] = await Promise.all([
    sb.from('entrenamientos').select('*'),
    sb.from('registros').select('*'),
    sb.from('ejercicios').select('*')
  ]);
  const bad = w.error || l.error || e.error;
  if (bad) { err = 'No se pudieron cargar los datos: ' + bad.message; render(); return; }
  err = '';
  W = w.data.map(fromW);
  L = {}; l.data.forEach(r => L[r.entrenamiento_id] = fromL(r));
  E = e.data.map(fromE);
  $('#exlist').innerHTML = E.map(x => `<option value="${esc(x.name)}">`).join('');
  loaded = true;
  const v = view(), a = document.activeElement;
  if (v === 'nuevo' || v === 'editar') return;
  if (a && a.matches('input,textarea') && app.contains(a)) return;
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
  const {data, error} = await sb.storage.from('videos').createSignedUrls(need.map(v => v.path), 3600);
  if (error || !data) return;
  data.forEach(d => { if (d.signedUrl) videoUrls[d.path] = d.signedUrl; });
  render();
}

/* ---------- PANTALLAS ---------- */
function render() {
  const v = view();
  const logged = !!(session && member);
  $('#nav').classList.toggle('hidden', !logged);
  $('#out').classList.toggle('hidden', !session);
  for (const k of ['lista','nuevo','ejercicios']) $('#n-' + k).classList.toggle('on', k === v || (v === 'editar' && k === 'nuevo'));
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL === 'PENDIENTE') { app.innerHTML = '<div class="card empty">La app aún no está conectada a la base de datos.</div>'; return; }
  if (!sb) { app.innerHTML = '<div class="card empty">No se pudo cargar la app. Revisa tu conexión y recarga.</div>'; return; }
  if (!session) return renderAuth();
  if (member === false) { app.innerHTML = `<div class="card empty">Tu email (${esc(session.user.email)}) no está autorizado en esta app. Pide a Eva que lo añada.</div>`; return; }
  if (err) { app.innerHTML = '<div class="card empty">' + esc(err) + '</div>'; return; }
  if (!loaded) { app.innerHTML = '<p class="empty">Cargando…</p>'; return; }
  if (v === 'nuevo' || v === 'editar') return renderEditor();
  if (v === 'ejercicios') return renderLib();
  renderList();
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

function renderList() {
  const t = today();
  let ws = [...W].sort((a,b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  if (filter === 'pend') ws = ws.filter(w => !L[w.id]?.done);
  else if (filter === 'hechos') ws = ws.filter(w => L[w.id]?.done).reverse();
  const f = [['pend','Pendientes'],['hechos','Hechos'],['todos','Todos']].map(([k,n]) => `<button class="${filter === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('');
  let h = `<div class="filters">${f}<button data-reload="1">Actualizar</button></div>`;
  if (!ws.length) h += `<div class="card empty">${filter === 'pend' ? 'No hay entrenamientos pendientes. Tu entrenador puede crear uno en <a href="#nuevo">Crear entrenamiento</a>.' : 'Nada por aquí todavía.'}</div>`;
  for (const w of ws) {
    const l = L[w.id] || {}, d = pd(w.date);
    const st = l.done ? '<span class="tag ok">Hecho</span>' : w.date === t ? '<span class="tag hoy">Hoy</span>' : w.date < t ? '<span class="tag">Atrasado</span>' : '';
    h += `<div class="card ${l.done ? 'done' : ''}"><div class="w" data-open="${esc(w.id)}" role="button" tabindex="0">
      <div class="date">${d.getDate()}<small>${d.toLocaleDateString('es-ES',{month:'short'})}</small></div>
      <div><h3>${esc(w.title || 'Entrenamiento')}</h3><div class="mut">${(w.items || []).length} ejercicios · ${d.toLocaleDateString('es-ES',{weekday:'long'})} ${st}</div></div></div>
      ${openId === w.id ? detail(w, l) : ''}</div>`;
  }
  app.innerHTML = h;
  const o = openId && L[openId];
  if (o && o.videos?.length) signVideos(o.videos);
}

function detail(w, l) {
  const its = w.items || [], li = l.items || [];
  let h = '<div style="margin-top:14px">';
  if (w.notes) h += `<p style="white-space:pre-wrap">${esc(w.notes)}</p>`;
  its.forEach((it, i) => {
    const r = li[i] || {};
    const pres = [it.sets && it.sets + ' series', it.reps && it.reps + ' reps', it.weight, it.rest && 'desc. ' + it.rest].filter(Boolean).map(esc).join(' · ');
    const exd = E.find(e => e.name.toLowerCase() === (it.name || '').toLowerCase());
    h += `<div class="ex"><div class="exh"><input type="checkbox" id="c-${i}" ${r.done ? 'checked' : ''} aria-label="Hecho">
      <div style="flex:1"><div class="big">${esc(it.name || 'Ejercicio')}</div><div class="mut">${pres}</div>
      ${it.notes ? `<div class="mut" style="white-space:pre-wrap">${esc(it.notes)}</div>` : ''}
      ${exd && exd.desc ? `<details><summary class="mut">Cómo se hace</summary><p class="mut" style="white-space:pre-wrap">${esc(exd.desc)}</p></details>` : ''}
      <label for="r-${i}">Lo que hice (pesos, reps…)</label><input id="r-${i}" value="${esc(r.result)}" placeholder="Ej. 40 kg x 10, 10, 8"></div></div></div>`;
  });
  h += `<label for="rpe">Esfuerzo percibido (1-10)</label><input id="rpe" type="number" min="1" max="10" inputmode="numeric" value="${esc(l.rpe)}">
  <label for="com">Comentarios para tu entrenador</label><textarea id="com" placeholder="Cómo te has sentido, molestias, dudas…">${esc(l.comment)}</textarea>
  <label>Vídeos</label>${(l.videos || []).map(v => `<div>${videoUrls[v.path] && /^https:/.test(videoUrls[v.path]) ? `<video controls playsinline preload="metadata" src="${esc(videoUrls[v.path])}"></video>` : '<p class="mut">Cargando vídeo…</p>'}<div class="row mut">${esc(v.name)} <button class="sec" data-delvid="${esc(v.path)}" style="min-height:36px">Quitar</button></div></div>`).join('')}
  <div class="row" style="margin-top:8px"><input type="file" id="vid" accept="video/*" style="flex:1"><span class="mut">Máx. 50 MB por vídeo</span></div><div id="upst" class="mut"></div>
  <div class="row" style="margin-top:16px"><button id="save" class="sec">Guardar</button>
  ${l.done ? '<button id="undone" class="sec">Marcar como no hecho</button>' : '<button id="done" class="ok">Guardar y marcar como hecho</button>'}
  <button class="sec" data-edit="${esc(w.id)}">Editar</button></div>
  ${l.done && l.doneAt ? `<p class="mut">Hecho el ${new Date(l.doneAt).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'})}</p>` : ''}</div>`;
  return h;
}

function collectLog(w, base) {
  const l = {...(base || {})};
  l.items = (w.items || []).map((_, i) => ({done:!!$('#c-' + i)?.checked, result:$('#r-' + i)?.value.trim() || ''}));
  l.rpe = $('#rpe')?.value || ''; l.comment = $('#com')?.value || ''; l.videos = [...(base?.videos || [])];
  return l;
}

function renderEditor() {
  if (!draft) {
    const w = editId && W.find(x => x.id === editId);
    draft = w ? JSON.parse(JSON.stringify({title:w.title, date:w.date, notes:w.notes || '', items:w.items.length ? w.items : [blankItem()]})) : blankDraft();
    if (!w) editId = null;
  }
  const d = draft;
  let h = `<div class="card"><h2 style="font-size:28px">${editId ? 'Editar entrenamiento' : 'Nuevo entrenamiento'}</h2>
  <div class="row"><div style="flex:2 1 200px"><label for="e-title">Título</label><input id="e-title" value="${esc(d.title)}" placeholder="Ej. Pierna y glúteo"></div>
  <div style="flex:1 1 150px"><label for="e-date">Fecha</label><input id="e-date" type="date" value="${esc(d.date)}"></div></div>
  <label for="e-notes">Indicaciones generales</label><textarea id="e-notes" placeholder="Calentamiento, objetivo de la sesión…">${esc(d.notes)}</textarea></div>`;
  d.items.forEach((it, i) => {
    h += `<div class="card"><div class="row" style="justify-content:space-between"><span class="big">Ejercicio ${i+1}</span>
    <div class="row">${i > 0 ? `<button class="sec" data-up="${i}" aria-label="Subir">↑</button>` : ''}<button class="sec" data-rm="${i}">Quitar</button></div></div>
    <label for="i-name-${i}">Ejercicio</label><input id="i-name-${i}" data-k="name" data-i="${i}" list="exlist" value="${esc(it.name)}" placeholder="Escribe o elige de la biblioteca">
    <div class="grid">${[['sets','Series','4'],['reps','Reps','10-12'],['weight','Peso','40 kg'],['rest','Descanso','90 s']].map(([k,n,p]) => `<div><label for="i-${k}-${i}">${n}</label><input id="i-${k}-${i}" data-k="${k}" data-i="${i}" value="${esc(it[k])}" placeholder="${p}"></div>`).join('')}</div>
    <label for="i-notes-${i}">Notas</label><input id="i-notes-${i}" data-k="notes" data-i="${i}" value="${esc(it.notes)}" placeholder="Técnica, tempo…"></div>`;
  });
  h += `<div class="row"><button class="sec" id="additem">+ Añadir ejercicio</button></div>
  <div class="row" style="margin-top:16px"><button id="savew">${editId ? 'Guardar cambios' : 'Enviar entrenamiento'}</button>
  ${editId ? '<button class="sec" id="dupw">Duplicar</button><button class="del" id="delw">Borrar</button>' : ''}<button class="sec" id="cancelw">Cancelar</button></div><div id="cf"></div>`;
  app.innerHTML = h;
}
function readDraft() {
  if (!draft) return;
  draft.title = $('#e-title')?.value ?? draft.title; draft.date = $('#e-date')?.value ?? draft.date; draft.notes = $('#e-notes')?.value ?? draft.notes;
  document.querySelectorAll('[data-k]').forEach(el => { const it = draft.items[+el.dataset.i]; if (it) it[el.dataset.k] = el.value; });
  try { localStorage.setItem('entrenos-borrador', JSON.stringify({draft, editId})); } catch (_) {}
}
function leaveEditor() { draft = null; editId = null; try { localStorage.removeItem('entrenos-borrador'); } catch (_) {} location.hash = '#lista'; }

function renderLib() {
  const list = E.filter(e => !q || (e.name + ' ' + e.group).toLowerCase().includes(q.toLowerCase())).sort((a,b) => a.name.localeCompare(b.name, 'es'));
  app.innerHTML = `<div class="card"><h2 style="font-size:28px">Biblioteca de ejercicios</h2><p class="mut">${E.length} ejercicios. Aparecen como sugerencias al crear un entrenamiento.</p>
  <input id="eq" placeholder="Buscar ejercicio o grupo" value="${esc(q)}">
  <div id="libl">${list.map(e => `<div class="libitem"><div><strong>${esc(e.name)}</strong> ${e.group ? `<span class="tag">${esc(e.group)}</span>` : ''}${e.desc ? `<div class="mut">${esc(e.desc)}</div>` : ''}</div><button class="sec" data-delex="${esc(e.id)}" style="flex:none">Borrar</button></div>`).join('') || '<p class="mut">Sin ejercicios todavía.</p>'}</div></div>
  <div class="card"><h3>Añadir uno</h3><div class="row"><div style="flex:2 1 200px"><label for="x-name">Nombre</label><input id="x-name"></div><div style="flex:1 1 140px"><label for="x-group">Grupo muscular</label><input id="x-group" placeholder="Pierna"></div></div>
  <label for="x-desc">Descripción</label><input id="x-desc" placeholder="Cómo se hace, opcional"><div class="row" style="margin-top:10px"><button id="addex">Añadir</button></div></div>
  <div class="card"><h3>Importar muchos a la vez</h3><p class="mut">Pega una lista o sube un archivo CSV (puedes guardarlo desde Excel). Una línea por ejercicio: <code>nombre;grupo;descripción</code>. También vale con comas. Solo el nombre es obligatorio. Los repetidos se saltan.</p>
  <textarea id="imp" placeholder="Sentadilla;Pierna;Barra en la espalda, bajar hasta paralelo&#10;Press banca;Pecho&#10;Dominadas;Espalda"></textarea>
  <div class="row" style="margin-top:8px"><input type="file" id="impf" accept=".csv,.txt,text/csv,text/plain" style="flex:1"><button id="doimp">Importar</button></div><div id="impst" class="mut"></div></div>`;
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
  if (e.target.id !== 'authf') return;
  e.preventDefault();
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
});
app.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-open]'); if (!t) return;
  if (t.id === 'swmode') { authMode = authMode === 'in' ? 'up' : 'in'; return render(); }
  if (t.id === 'forgot') {
    const email = $('#a-email').value.trim(); if (!email) return toast('Escribe primero tu email');
    const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname});
    return toast(error ? error.message : 'Te hemos enviado un email para cambiar la contraseña');
  }
  if (t.dataset.reload) { await loadAll(); return toast('Actualizado'); }
  if (t.dataset.f) { filter = t.dataset.f; openId = null; return render(); }
  if (t.dataset.open) { openId = openId === t.dataset.open ? null : t.dataset.open; return render(); }
  if (t.dataset.edit) { editId = t.dataset.edit; draft = null; location.hash = '#editar'; return; }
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
    const id = editId || uid();
    t.disabled = true;
    const {error} = await sb.from('entrenamientos').upsert({id, titulo:draft.title.trim() || 'Entrenamiento', fecha:draft.date || today(), notas:draft.notes, items, updated_at:new Date().toISOString()});
    t.disabled = false;
    if (error) return fail('No se pudo guardar', error);
    toast(editId ? 'Cambios guardados' : 'Entrenamiento enviado'); filter = 'pend'; openId = id;
    leaveEditor(); await loadAll(); return;
  }
  if (t.id === 'dupw') { readDraft(); editId = null; draft.date = today(); draft.title = draft.title + ' (copia)'; return renderEditor(); }
  if (t.id === 'delw') { $('#cf').innerHTML = '<div class="confirm">¿Borrar este entrenamiento y lo registrado en él? <div class="row" style="margin-top:8px"><button id="delyes">Sí, borrar</button><button id="delno">No</button></div></div>'; return; }
  if (t.id === 'delno') { $('#cf').innerHTML = ''; return; }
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
app.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.open) { e.preventDefault(); e.target.click(); } });
app.addEventListener('input', e => {
  if (e.target.id === 'eq') { q = e.target.value; const p = e.target.selectionStart; renderLib(); const n = $('#eq'); n.focus(); n.setSelectionRange(p, p); }
  else if (draft && (e.target.dataset.k || /^e-/.test(e.target.id))) readDraft();
});
app.addEventListener('change', async e => {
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
addEventListener('hashchange', () => { if (view() === 'nuevo' && editId) { editId = null; draft = null; } render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session && member) loadAll(); });
$('#out').addEventListener('click', async () => { await sb.auth.signOut(); });

/* ---------- INSTALAR ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#install').classList.remove('hidden'); });
$('#install').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install').classList.add('hidden'); });
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- ARRANQUE ---------- */
try { const s = JSON.parse(localStorage.getItem('entrenos-borrador') || 'null'); if (s && s.draft) { draft = s.draft; editId = s.editId || null; } } catch (_) {}

async function onSession(s) {
  session = s;
  if (!s) { member = null; loaded = false; W = []; L = {}; E = []; return render(); }
  const {data, error} = await sb.rpc('es_miembro');
  member = error ? null : !!data;
  if (error) { err = 'No se pudo comprobar tu acceso: ' + error.message; return render(); }
  render();
  if (member) await loadAll();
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
