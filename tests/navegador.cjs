// Recorre la app con datos inventados. Uso: node tests/navegador.cjs [carpeta-para-capturas]
const {chromium} = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '..'), out = process.argv[2];
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.webmanifest':'application/json'};
const srv = http.createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p === '/') p = '/index.html'; const f = path.join(root, p);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } let b = fs.readFileSync(f);
  if (p === '/index.html') b = String(b).replace('<script src="config.js"></script>', '').replace('<script src="vendor/supabase.js"></script>', '').replace(/(<script src="logica[^>]*><\/script>)/, '$1<script src="tests/demo.js"></script>');
  r.writeHead(200, {'content-type':mime[path.extname(p)] || 'text/plain'}); r.end(b); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/`, br = await chromium.launch(), errs = [];
  const abrir = async (init, esquema = 'dark') => { const c = await br.newContext({viewport:{width:390, height:844}, colorScheme:esquema, deviceScaleFactor:1, serviceWorkers:'block', locale:'es-ES', timezoneId:'Europe/Madrid'}); const p = await c.newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errs.push(m.text())); await p.addInitScript(init || ''); await p.goto(base); await p.waitForSelector('h1'); const clic = p.click.bind(p); p.click = async (...a) => { await clic(...a); await p.waitForTimeout(50); }; return p; }; // hashchange y guardados llegan un instante después del clic
  const foto = async (p, n) => { const an = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(an <= 0, `${n}: desborda ${an}px`); if (out) await p.screenshot({path:path.join(out, n + '.png'), fullPage:true}); };
  const ir = (p, h) => p.evaluate(x => { location.hash = x; }, h).then(() => p.waitForTimeout(60)), txt = p => p.innerText('#app');
  const db = (p, f) => p.evaluate(f);

  // Los recorridos no comparten datos: van en paralelo
  const atleta = async () => {
  let p = await abrir(); await p.waitForSelector('.dias'); await foto(p, '01-semana');
  assert.match(await txt(p), /Campeonato autonómico[\s\S]*46/); assert.match(await txt(p), /1 entreno atrasado/);
  // vista de día: se abre al pulsar un día, enseña los kilos y se conserva al volver de un entreno
  await p.click('.dias a.hoy'); await foto(p, '01b-dia'); assert.match(await txt(p), /4 × 4\s*75 %\s*60 kg/); assert.match(await txt(p), /Entrenar y apuntar/); await p.click('a:has-text("Entrenar y apuntar")'); await p.click('a.back'); assert.equal(await p.locator('.dias a.sel').count(), 1);
  const dt = await p.innerText('.dias a.sel .num'); await p.click('#semsig'); assert.notEqual(await p.innerText('.dias a.sel .num'), dt); await p.click('#semhoy'); assert.equal(await p.innerText('.dias a.sel .num'), dt); await p.click('#nav a[href="#semana"]'); assert.equal(await p.locator('.dias a.sel').count(), 0);
  await p.click('.dia.hoy a.it >> nth=-1'); await foto(p, '02-entreno');
  let t = await txt(p); assert.match(t, /% sobre Arrancada: 80 kg/); assert.equal(await p.getAttribute('.lin .kgin', 'placeholder'), '40'); assert.match(t, /Última vez.*20 × 10, 20 × 10, 22,5 × 8/); assert.match(t, /Intensidad/);
  await p.click('.lin >> nth=0 >> .tick'); await p.fill('.lin >> nth=3 >> .kgin', '82,5'); await p.click('.lin >> nth=3 >> .tick');
  await p.fill('.set:not(.h) input >> nth=0', '24'); await p.fill('.set:not(.h) input >> nth=1', '10'); await p.click('[data-igual] >> nth=0'); await p.click('[data-masserie] >> nth=0'); await p.click('[data-rpe="8"]'); await p.fill('#com', 'Bien <b>todo</b>');
  // lo escrito sobrevive a cerrar la pantalla sin guardar y a un fallo de red
  await ir(p, 'semana'); await p.click('.dia.hoy a.it >> nth=-1'); assert.equal(await p.inputValue('#com'), 'Bien <b>todo</b>'); assert.equal(await p.inputValue('.set:not(.h) input >> nth=2'), '24');
  await db(p, () => { window.DEMO_FALLO = true; }); await p.click('#done'); await p.waitForTimeout(80); assert.match(await p.innerText('#msg'), /no hay conexión/); assert.equal(await p.inputValue('#com'), 'Bien <b>todo</b>'); await db(p, () => { window.DEMO_FALLO = false; });
  await p.click('#done'); await p.waitForSelector('[role=dialog]'); assert.match(await p.innerText('#dlg'), /de 80 a 82,5 kg/); await p.click('[data-dlg=si]'); await p.waitForTimeout(80);
  assert.equal(await db(p, () => DEMO_DB.maximos.filter(m => m.ejercicio_id === 'arr').at(-1).kg), 82.5);
  const g = await db(p, () => DEMO_DB.registros.at(-1)); assert.equal(g.hecho, true); assert.deepEqual(g.items[0].sets.map(s => [!!s.done, s.plan]), [[true, 40], [false, 48], [false, 54.5], [true, 60]]); assert.equal(g.items[2].sets[1].kg, '24');
  t = await txt(p); assert.match(t, /realizado/); assert.match(t, /Hecho el/);
  await p.click('#mover'); const man = await db(p, () => Logica.sumar(Logica.hoy(), 1)); await p.fill('#mv-f', man); await p.click('[data-dlg=si]'); await p.waitForTimeout(80); assert.match(await txt(p), /Lo has movido/);
  await ir(p, 'calendario'); await foto(p, '03-calendario'); await p.click('#nuevoev'); await p.click('[data-dlg=si]'); assert.match(await p.innerText('#dlg'), /Ponle un nombre/); await p.fill('#ev-tit', 'Copa del club'); await p.click('[data-dlg=si]'); await p.waitForTimeout(80); assert.match(await txt(p), /Copa del club/);
  assert.equal(await p.locator('[data-delev]').count(), 2, 'solo puede borrar la suya (día y temporada)');
  await p.click('#messig'); await p.click('#mesant');
  await ir(p, 'marcas'); await p.selectOption('#c-ej', 'dt'); await p.fill('#c-pct', '72,5'); assert.equal(await p.innerText('#c-res'), '72,5'); await foto(p, '04-marcas'); await p.click('[data-marca=arr]'); await foto(p, '05-marca'); await p.locator('[data-pt]').nth(1).click(); assert.match(await p.innerText('#pt'), /73 kg/);
  await p.click('#nuevamarca'); await p.fill('#m-kg', '81'); await p.click('[data-dlg=si]'); await p.waitForTimeout(80); assert.match(await txt(p), /81 kg/);
  await ir(p, 'ejercicios'); await p.click('#verimp'); await p.fill('#imp', 'Ejercicio\tTipo\tGrupo\tDescripción\tMáximo de\nArrancada de potencia\tHalterofilia\tTécnica\tSin sentadilla\tArrancada\nDominadas\tHipertrofia\tEspalda\nArrancada\tHalterofilia'); await p.click('#revimp'); assert.match(await txt(p), /2 ejercicios nuevos, 1 ya estaban/); await foto(p, '06-importar'); await p.click('#doimp'); await p.waitForTimeout(120);
  assert.equal(await db(p, () => DEMO_DB.ejercicios.find(e => e.nombre === 'Arrancada de potencia').base_id), 'arr'); await p.type('#eq', 'domin'); assert.equal(await p.locator('.lib').count(), 1); assert.equal(await p.inputValue('#eq'), 'domin');
  await p.click('[data-editex]'); await p.fill('#x-g', 'Dorsal'); await p.click('[data-dlg=si]'); await p.waitForTimeout(80); assert.match(await txt(p), /Dorsal/);
  await ir(p, 'perfil'); await p.setInputFiles('#foto', path.join(root, 'icons/icon-512-v3.png')); await p.waitForSelector('.av.xl img'); await p.click('[data-tema=dia]'); await p.click('[data-redondeo="2.5"]'); await p.waitForTimeout(80); await foto(p, '07-perfil-dia'); await ir(p, 'semana'); await foto(p, '08-semana-dia'); await p.context().close(); };

  const entrenador = async () => {
  let p = await abrir('window.DEMO_USER="coach"', 'light'); await p.waitForSelector('a.card'); await foto(p, '10-atletas'); await p.click('a.card >> nth=0'); await foto(p, '11-atleta');
  await p.click('#copsem'); await p.check('[data-csa=pablo]'); assert.match(await p.innerText('#cs-n'), /semana del/); const antes = await db(p, () => DEMO_DB.entrenamientos.length); await p.click('[data-dlg=si]'); await p.waitForTimeout(100); assert.ok(await db(p, () => DEMO_DB.entrenamientos.length) >= antes + 4); assert.ok(await p.locator('#semhoy').count());
  await p.click('#semhoy'); await p.click('.dia.hoy [data-crear]'); await p.fill('#e-title', 'Prueba'); 
  // desplegable: sale con las primeras letras; se elige tocando o con el teclado y el cursor pasa al %
  await p.click('#i-name-0'); await p.keyboard.type('arr'); assert.deepEqual(await p.$$eval('#sug-0 strong', l => l.map(x => x.textContent)), ['Arrancada', 'Arrancada colgante']); assert.ok(await p.evaluate(() => document.querySelector('#sug-0').getBoundingClientRect().bottom <= document.querySelector('#nav').getBoundingClientRect().top), 'el desplegable se ve entero'); await foto(p, '12a-desplegable');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); assert.equal(await p.inputValue('#i-name-0'), 'Arrancada'); assert.equal(await p.evaluate(() => document.activeElement.id), 'l-0-0-pct');
  await p.fill('#i-name-0', 'col'); await p.click('#sug-0 button'); assert.equal(await p.inputValue('#i-name-0'), 'Arrancada colgante'); assert.equal(await p.locator('.sug:visible').count(), 0); assert.equal(await p.inputValue('#i-refId-0'), 'arr');
  await p.fill('#i-name-0', 'remo'); await p.click('#sug-0 button'); assert.equal(await p.locator('#l-0-0-pct').count(), 0, 'pasa a hipertrofia'); await p.fill('#i-name-0', 'Arrancada colgante'); await p.press('#i-name-0', 'Escape'); assert.equal(await p.locator('.sug:visible').count(), 0); 
  // la flecha lleva de % a series, a repeticiones y a una línea nueva, sin soltar el foco
  const foco = () => p.evaluate(() => document.activeElement.id), flecha = '.linea.activa .sig'; assert.deepEqual(await p.$$eval('[id^=l-0-0-]', l => l.map(x => x.dataset.l)), ['pct', 'series', 'reps', 'kg']);
  await p.click('#l-0-0-pct'); await p.keyboard.type('71'); assert.match(await p.innerText(flecha), /Series/); await p.click(flecha); assert.equal(await foco(), 'l-0-0-series'); await p.keyboard.type('4'); await foto(p, '12b-flecha'); await p.click(flecha); assert.equal(await foco(), 'l-0-0-reps'); await p.keyboard.type('3');
  await p.keyboard.press('Enter'); assert.equal(await p.locator('#l-0-1-pct').count(), 0, 'Intro no crea líneas'); assert.match(await p.innerText(flecha), /Nueva línea/); await p.click(flecha); assert.equal(await foco(), 'l-0-1-pct'); assert.equal(await p.inputValue('#l-0-1-series'), '4'); assert.match(await p.innerText(flecha), /Series/); await p.click('[data-rml="1"]'); assert.deepEqual(await p.$$eval('[id^=l-0-]', l => l.map(x => x.value)), ['71', '4', '3', '']);
  await p.check('[data-pick=lucia]'); assert.match(await p.innerText('#pv-0-0'), /71 % = 57 kg para Lucía/); await p.check('#picktodos'); assert.match(await p.innerText('#pv-0-0'), /Lucía: 57 kg · Pablo: sin máximo/); await foto(p, '12c-varios'); await p.click('[data-addl="0"]'); await p.fill('#l-0-1-kg', '60'); await p.click('[data-additem=hipertrofia]'); await p.fill('#i-name-1', 'Remo con mancuerna'); await p.fill('#l-1-0-series', '3'); await foto(p, '12-editor');
  await p.click('[data-additem=hipertrofia]'); await p.fill('#i-name-2', 'Remo raro'); await p.click('#nb-2'); assert.equal(await p.inputValue('#x-n'), 'Remo raro'); assert.equal(await p.inputValue('#x-t'), 'hipertrofia'); await p.click('[data-dlg=si]'); await p.waitForTimeout(100); assert.equal(await db(p, () => DEMO_DB.ejercicios.at(-1).nombre), 'Remo raro'); assert.equal(await p.isVisible('#nb-2'), false); assert.equal(await p.inputValue('#e-title'), 'Prueba');
  await p.reload(); await ir(p, 'nuevo'); assert.equal(await p.inputValue('#e-title'), 'Prueba', 'el borrador sobrevive a recargar');
  assert.ok(await p.isChecked('#picktodos')); await p.click('#savew'); await p.waitForTimeout(100); assert.deepEqual(await db(p, () => DEMO_DB.entrenamientos.filter(w => w.titulo === 'Prueba').map(w => w.atleta_id).sort()), ['lucia', 'pablo']); await ir(p, 'atleta-lucia'); assert.match(await txt(p), /Prueba/); await p.click('a.it:has-text("Prueba")'); await foto(p, '13-entreno-entrenador'); await p.click('a:has-text("Editar")'); await p.fill('#e-title', 'Prueba 2'); await p.click('#savew'); await p.waitForTimeout(100); assert.match(await txt(p), /Prueba 2/);
  await p.click('a:has-text("Editar")'); await p.click('#delw'); await p.click('[data-dlg=si]'); await p.waitForTimeout(100); assert.doesNotMatch(await txt(p), /Prueba 2/);
  await ir(p, 'atletas'); await p.click('a.card >> nth=0'); await p.click('#vdia'); await foto(p, '11b-dia-entrenador'); assert.match(await txt(p), /Crear entreno este día/);
  await ir(p, 'calendario'); await p.selectOption('#calat', 'pablo'); await foto(p, '14-calendario-entrenador'); await ir(p, 'atletamarcas-lucia'); await foto(p, '15-marcas-entrenador'); await ir(p, 'atletaajustes-pablo'); await p.check('#permbib'); await p.waitForTimeout(60); assert.equal(await db(p, () => DEMO_DB.perfiles[2].gestiona_biblioteca), true); await p.context().close(); };

  /* Antes de pegar el SQL 003: lo básico funciona y lo nuevo no aparece */
  const sinMigrar = async u => { const p = await abrir(`window.DEMO_SIN_MIGRAR=true;window.DEMO_USER="${u}"`); await p.waitForSelector(u === 'coach' ? 'a.card' : '.dias'); for (const h of ['calendario', 'ejercicios', 'perfil', 'nuevo']) { await ir(p, h); assert.equal(await p.locator('#nuevoev,#foto,#nuevamarca').count(), 0); }
    if (u === 'lucia') { await ir(p, 'semana'); await p.click('.dia.hoy a.it >> nth=-1'); await p.click('#done'); await p.waitForTimeout(80); assert.match(await txt(p), /Hecho el/); } await p.context().close(); }
  /* Pantalla estrecha y sesión cerrada */
  const editorEstrecho = async () => { const p = await abrir('window.DEMO_USER="coach"'); await p.setViewportSize({width:320, height:640}); await ir(p, 'nuevo'); await p.click('#l-0-0-reps'); await foto(p, '22-320-editor'); await p.context().close(); };
  const estrecha = async () => { const p = await abrir(); await p.setViewportSize({width:320, height:640}); for (const h of ['semana', 'calendario', 'marcas', 'perfil']) { await ir(p, h); await foto(p, '20-320-' + h); } await ir(p, 'semana'); await p.click('.dia.hoy a.it >> nth=-1'); await foto(p, '20-320-entreno'); await ir(p, 'perfil'); await p.click('#salir'); await p.waitForSelector('#authf'); await foto(p, '21-login'); };
  /* Avisos en el móvil, con las notificaciones del navegador simuladas */
  const avisos = async () => {
  const push = permiso => `window.DEMO_AVISOS=true;{let sub=null;const reg={pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub={endpoint:'https://push/1',toJSON:()=>({endpoint:'https://push/1',keys:{p256dh:'a',auth:'b'}}),unsubscribe:async()=>{sub=null}}}};
    Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve(reg),getRegistration:async()=>reg,addEventListener:(_,f)=>{window.llegaMensaje=f}}});window.Notification={permission:'default',requestPermission:async()=>Notification.permission='${permiso}'};}`;
  let p = await abrir(push('granted')); await p.route('https://demo/**', r => r.fulfill({json:{clave:'BAAA'}}));
  await p.waitForSelector('#avison'); await foto(p, '30-avisos-semana'); await p.click('#avison'); await p.waitForTimeout(80); assert.equal(await p.locator('#avisos').count(), 0); assert.deepEqual(await db(p, () => [DEMO_DB.avisos_dispositivos.length, DEMO_PRUEBAS]), [1, 1]);
  await ir(p, 'perfil'); await foto(p, '31-avisos-perfil'); assert.match(await p.innerText('#avisos'), /Este móvil te avisa/); await p.click('#avistest'); assert.equal(await db(p, () => DEMO_PRUEBAS), 2);
  // si el móvil pierde la suscripción, se vuelve a apuntar solo al abrir la app
  await db(p, () => { DEMO_DB.avisos_dispositivos = []; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(150); assert.equal(await db(p, () => DEMO_DB.avisos_dispositivos.length), 1);
  await p.click('#avisoff'); await p.waitForSelector('#avison'); assert.equal(await db(p, () => DEMO_DB.avisos_dispositivos.length), 0);
  // tocar un aviso con la app abierta lleva al entreno recién publicado
  await db(p, () => { DEMO_DB.entrenamientos.push({...DEMO_DB.entrenamientos[2], id:'recien', titulo:'Recién publicado'}); llegaMensaje({data:{abrir:'#entreno-recien'}}); }); await p.waitForTimeout(150); assert.match(await txt(p), /Recién publicado/);
  await ir(p, 'perfil'); await p.click('#avison'); await p.waitForSelector('#avisoff'); await p.click('#salir'); await p.waitForSelector('#authf'); assert.equal(await db(p, () => DEMO_DB.avisos_dispositivos.length), 0, 'al salir, el móvil deja de recibir avisos'); await p.context().close();
  p = await abrir(push('denied')); await p.waitForSelector('#avison'); await p.click('#avison'); await ir(p, 'perfil'); assert.match(await p.innerText('#avisos'), /bloqueadas/); await p.context().close();
  p = await abrir('window.DEMO_AVISOS=true;delete window.PushManager;Object.defineProperty(navigator,"userAgent",{value:"iPhone"})'); await p.waitForSelector('#avisos'); assert.match(await p.innerText('#avisos'), /pantalla de inicio/); await foto(p, '32-avisos-iphone'); await p.click('#avisluego'); assert.equal(await p.locator('#avisos').count(), 0); await p.context().close();
  p = await abrir(push('granted') + 'window.DEMO_USER="coach"'); await p.waitForSelector('a.card'); await ir(p, 'perfil'); assert.equal(await p.locator('#avisos').count(), 0); await p.context().close(); };
  await Promise.all([avisos(), atleta(), entrenador(), sinMigrar('lucia'), sinMigrar('coach'), estrecha(), editorEstrecho()]);
  assert.deepEqual(errs, []); console.log('Recorrido completo sin errores'); await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
