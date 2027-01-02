'use strict';
// Supabase simulado en memoria con datos inventados. Lo usan las pruebas y la demo; la app publicada no lo carga.
(function () {
const X = window.Logica, T = X.hoy(), L0 = X.lunes(T), d = n => X.sumar(L0, n), now = () => new Date().toISOString();
const at = f => X.fecha(f).toISOString(); let n = 0; const id = p => p + (++n);
const mig = !window.DEMO_SIN_MIGRAR;
const ej = (id, nombre, tipo, grupo, base, descripcion) => ({id, nombre, tipo, grupo, base_id:base || null, descripcion:descripcion || '', entrenador_id:'coach'});
const hl = (exId, name, refId, lineas, notes) => ({id:id('i'), tipo:'halterofilia', exId, refId, name, rest:'2 min', notes:notes || '', lineas:lineas.map(([series, reps, pct]) => ({series, reps, pct, kg:''}))});
const hp = (exId, name, series, reps, kg) => ({id:id('i'), tipo:'hipertrofia', exId, refId:null, name, rest:'90 s', notes:'', lineas:[{series, reps, pct:'', kg:kg || ''}]});
const w = (titulo, fecha, items, a, extra) => ({id:id('w'), titulo, fecha, notas:'', items, atleta_id:a || 'lucia', entrenador_id:'coach', fecha_original:null, ...extra});
const arr = () => hl('arr', 'Arrancada', 'arr', [['1','4','50'],['1','4','60'],['1','4','68'],['4','4','75']]);
const DB = window.DEMO_DB = {
  perfiles:[
    {id:'coach', email:'entrenador@ejemplo.es', nombre:'Marcos', rol:'entrenador', entrenador_id:null, codigo:'7F3A9C', foto:null, redondeo:.5, gestiona_biblioteca:false},
    {id:'lucia', email:'lucia@ejemplo.es', nombre:'Lucía', rol:'atleta', entrenador_id:'coach', codigo:null, foto:null, redondeo:.5, gestiona_biblioteca:true},
    {id:'pablo', email:'pablo@ejemplo.es', nombre:'Pablo', rol:'atleta', entrenador_id:'coach', codigo:null, foto:null, redondeo:1, gestiona_biblioteca:false}],
  ejercicios:[ej('arr','Arrancada','halterofilia','Competición',null,'Del suelo a por encima de la cabeza en un solo movimiento.'), ej('dt','Dos tiempos','halterofilia','Competición'), ej('col','Arrancada colgante','halterofilia','Técnica','arr','Desde encima de la rodilla.'), ej('st','Sentadilla trasera','halterofilia','Fuerza'), ej('sf','Sentadilla frontal','halterofilia','Fuerza'), ej('rem','Remo con mancuerna','hipertrofia','Espalda'), ej('pm','Press militar','hipertrofia','Hombro'), ej('cf','Curl femoral','hipertrofia','Pierna')],
  maximos:[['arr',70,-105],['arr',73,-77],['arr',76,-49],['arr',80,-14],['dt',95,-60],['dt',100,-21],['st',125,-30]].map(([e, kg, f]) => ({id:id('m'), atleta_id:'lucia', ejercicio_id:e, kg, fecha:X.sumar(T, f), creado_por:'lucia', created_at:now()})),
  eventos:[{id:'e1', entrenador_id:'coach', atleta_id:null, tipo:'competicion', titulo:'Campeonato autonómico', fecha:X.sumar(T, 46), lugar:'Valencia', notas:'Pesaje a las 9:00', creado_por:'coach'}, {id:'e2', entrenador_id:'coach', atleta_id:null, tipo:'aviso', titulo:'El gimnasio cierra', fecha:X.sumar(T, 3), lugar:'', notas:'', creado_por:'coach'}],
  entrenamientos:[
    w('Arrancada y espalda', d(-7), [arr(), hp('rem','Remo con mancuerna','3','10')]),
    w('Dos tiempos', d(-5), [hl('dt','Dos tiempos','dt',[['5','1+1','75']])]),
    w('Fuerza de pierna', d(0), [hl('st','Sentadilla trasera','st',[['1','5','60'],['4','4','72']]), hp('cf','Curl femoral','3','12','30')]),
    w('Arrancada y espalda', T, [arr(), hl('col','Arrancada colgante','arr',[['3','2','65']],'Pausa de un segundo en la rodilla'), hp('rem','Remo con mancuerna','3','10'), hp('pm','Press militar','4','8','25')], 'lucia', {notas:'Calienta bien los hombros.'}),
    w('Técnica de dos tiempos', X.sumar(T, 2), [hl('dt','Dos tiempos','dt',[['1','2','50'],['5','2','70']])]),
    w('Fuerza de pierna', d(0), [hl('st','Sentadilla trasera','st',[['4','4','72']])], 'pablo')],
  registros:[], miembros:[]
};
if (window.DEMO_AVISOS) DB.avisos_dispositivos = [];
const E = DB.entrenamientos;
DB.registros.push({entrenamiento_id:E[0].id, hecho:true, hecho_at:at(E[0].fecha), esfuerzo:'7', comentario:'Muy cómoda hasta el 75.', videos:[], updated_at:now(), items:[{id:E[0].items[0].id, sets:[40,48,54.5,60].map(plan => ({done:true, plan}))}, {id:E[0].items[1].id, sets:[['20','10'],['20','10'],['22,5','8']].map(([kg, reps]) => ({kg, reps}))}]});
if (!mig) { DB.perfiles.forEach(p => { delete p.foto; delete p.redondeo; delete p.gestiona_biblioteca; }); delete DB.maximos; delete DB.eventos; DB.ejercicios.forEach(e => { delete e.tipo; delete e.base_id; }); E.forEach(e => delete e.fecha_original); }
const files = {}; let user = window.DEMO_USER || 'lucia', cb = null; const cp = o => JSON.parse(JSON.stringify(o));
const pk = t => t === 'registros' ? 'entrenamiento_id' : 'id';
// Mismas reglas de lectura que la base de datos real
const ve = (t, r) => { const c = user === 'coach'; const mia = a => a === user || (c && DB.perfiles.find(p => p.id === a)?.entrenador_id === 'coach');
  return t === 'perfiles' ? mia(r.id) || (!c && r.id === 'coach') : t === 'entrenamientos' ? c || r.atleta_id === user : t === 'registros' ? c || E.find(x => x.id === r.entrenamiento_id)?.atleta_id === user : t === 'maximos' ? mia(r.atleta_id) : t === 'eventos' ? c || !r.atleta_id || r.atleta_id === user : true; };
function from(t) {
  const q = {op:'select', f:[], one:false, ret:false};
  const b = {select() { q.ret = true; return b; }, eq(k, v) { q.f.push(r => r[k] === v); return b; }, in(k, v) { q.f.push(r => v.includes(r[k])); return b; }, order() { return b; }, range(a, z) { q.r = [a, z]; return b; }, maybeSingle() { q.one = true; return b; },
    insert(v) { q.op = 'insert'; q.v = v; return b; }, upsert(v) { q.op = 'upsert'; q.v = v; return b; }, update(v) { q.op = 'update'; q.v = v; return b; }, delete() { q.op = 'delete'; return b; },
    then(ok, no) { return Promise.resolve().then(run).then(ok, no); }};
  function run() {
    const tb = DB[t]; if (!tb) return {data:null, error:{message:`no existe la tabla ${t}`}};
    if (window.DEMO_FALLO && q.op !== 'select') return {data:null, error:{message:'Failed to fetch'}};
    if (q.op === 'insert' || q.op === 'upsert') {
      const rows = [].concat(q.v).map(v => ({...(pk(t) === 'id' ? {id:id('n')} : {}), created_at:now(), creado_por:user, ...cp(v)}));
      for (const r of rows) { const i = tb.findIndex(x => x[pk(t)] === r[pk(t)]); if (i >= 0) tb[i] = {...tb[i], ...r}; else tb.push(r); }
      return {data:rows, error:null};
    }
    const hit = tb.filter(r => ve(t, r) && q.f.every(f => f(r)));
    if (q.op === 'update') { hit.forEach(r => Object.assign(r, cp(q.v))); return {data:cp(hit), error:null}; }
    if (q.op === 'delete') { if (t === 'ejercicios' && DB.maximos?.some(m => hit.some(h => h.id === m.ejercicio_id))) return {error:{code:'23503', message:'fk'}}; hit.forEach(r => tb.splice(tb.indexOf(r), 1)); return {error:null}; }
    return {data:cp(q.one ? hit[0] || null : q.r ? hit.slice(q.r[0], q.r[1] + 1) : hit), error:null};
  }
  return b;
}
const RPC = {
  avisos_activar({p_endpoint}) { DB.avisos_dispositivos.push({endpoint:p_endpoint, persona_id:user}); }, avisos_probar() { window.DEMO_PRUEBAS = (window.DEMO_PRUEBAS || 0) + 1; },
  avisos_desactivar({p_endpoint}) { DB.avisos_dispositivos = DB.avisos_dispositivos.filter(d => d.endpoint !== p_endpoint); },
  mover_entreno({p_id, p_fecha}) { const x = E.find(e => e.id === p_id), o = x.fecha_original || x.fecha; x.fecha_original = o === p_fecha ? null : o; x.fecha = p_fecha; },
  permitir_biblioteca({p_atleta, p_permitir}) { DB.perfiles.find(p => p.id === p_atleta).gestiona_biblioteca = p_permitir; },
  quitar_atleta({p_atleta}) { DB.perfiles.find(p => p.id === p_atleta).entrenador_id = null; },
  cambiar_codigo() { return DB.perfiles[0].codigo = 'B4D21E'; }, unirse() { DB.perfiles.find(p => p.id === user).entrenador_id = 'coach'; return 'Marcos'; }
};
const ses = () => user ? {user:{id:user}} : null;
window.demoUsuario = u => { user = u; cb?.('SIGNED_IN', ses()); };
window.supabase = {createClient:() => ({from, rpc:async (f, a) => ({data:RPC[f](a) ?? null, error:null}),
  storage:{from:() => ({upload:async (p, f) => { files[p] = URL.createObjectURL(f); return {error:null}; }, remove:async () => ({error:null}), createSignedUrls:async ps => ({data:ps.map(path => ({path, signedUrl:files[path]}))})})},
  auth:{onAuthStateChange(f) { cb = f; setTimeout(() => f('INITIAL_SESSION', ses()), 0); }, signOut:async () => { user = null; cb('SIGNED_OUT', null); }, signInWithPassword:async () => { demoUsuario('lucia'); return {error:null}; }}})};
window.APP_CONFIG = {SUPABASE_URL:'https://demo', SUPABASE_ANON_KEY:'demo'}; window.VCH_DEMO = true;
})();
