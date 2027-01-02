// Envía los avisos al móvil. GET: clave pública para activar los avisos. POST: vacía la cola y envía.
// Es pública a propósito (sin verificación de JWT): quien la llame no puede elegir ni a quién ni qué se envía,
// eso sale siempre de la base de datos. Cifrado según RFC 8291 y firma según RFC 8292 (VAPID).
const URL_BD = Deno.env.get('SUPABASE_URL')!;
const nuevas = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default as string | undefined;
const CLAVE = nuevas || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const WEB = 'https://evazafrablazquez-alt.github.io/app-entrenamientos/';
const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'};

type Bytes = Uint8Array<ArrayBuffer>;
type Movil = {endpoint: string; p256dh: string; auth: string};
type Entreno = {id: string; titulo: string; fecha: string};
type Aviso = {prueba: boolean; entrenos: Entreno[]; moviles: Movil[]};
type Claves = {publica: string; privada: JsonWebKey};

const txt = (s: string) => new TextEncoder().encode(s) as Bytes;
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) as Bytes;
const junta = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o as Bytes; };
const P256 = {name: 'ECDH', namedCurve: 'P-256'}, FIRMA = {name: 'ECDSA', namedCurve: 'P-256'};

async function bd(fn: string, args: Record<string, unknown> = {}) {
  const r = await fetch(`${URL_BD}/rest/v1/rpc/${fn}`, {method: 'POST', body: JSON.stringify(args),
    headers: {apikey: CLAVE, 'Content-Type': 'application/json', ...(nuevas ? {} : {Authorization: `Bearer ${CLAVE}`})}});
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

let guardadas: Claves | null = null;
async function claves(): Promise<Claves> {
  if (guardadas) return guardadas;
  let c = await bd('avisos_leer_claves');
  if (!c) {
    const par = await crypto.subtle.generateKey(FIRMA, true, ['sign', 'verify']) as CryptoKeyPair;
    await bd('avisos_guardar_claves', {p_publica: b64(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))), p_privada: await crypto.subtle.exportKey('jwk', par.privateKey)});
    c = await bd('avisos_leer_claves'); // si dos llamadas coinciden, vale la que se guardó primero
  }
  return guardadas = c;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, n: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, k, n * 8));
}
async function cifrar(m: Movil, cuerpo: string) {
  const suya = deB64(m.p256dh), par = await crypto.subtle.generateKey(P256, true, ['deriveBits']) as CryptoKeyPair;
  const mia = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const comun = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: await crypto.subtle.importKey('raw', suya, P256, false, [])}, par.privateKey, 256));
  const ikm = await hkdf(deB64(m.auth), comun, junta(txt('WebPush: info\0'), suya, mia), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, txt('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, txt('Content-Encoding: nonce\0'), 12);
  const c = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, k, junta(txt(cuerpo), new Uint8Array([2]))));
  return junta(salt, new Uint8Array([0, 0, 16, 0, mia.length]), mia, c);
}
async function firmar(endpoint: string, c: Claves) {
  const k = await crypto.subtle.importKey('jwk', c.privada, FIRMA, false, ['sign']);
  const t = b64(txt('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(txt(JSON.stringify({aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: WEB})));
  return `vapid t=${t}.${b64(new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, k, txt(t))))}, k=${c.publica}`;
}

const dia = (f: string, o: Intl.DateTimeFormatOptions = {weekday: 'long', day: 'numeric', month: 'long'}) => new Date(f + 'T12:00:00Z').toLocaleDateString('es-ES', {...o, timeZone: 'UTC'}).replace(',', '');
function mensaje(a: Aviso) {
  const e = a.entrenos, n = e.length, mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (!n) return {titulo: 'Los avisos funcionan', cuerpo: 'Te avisaremos aquí cuando tengas un entrenamiento nuevo.', url: '#semana'};
  if (n === 1) return {titulo: 'Entrenamiento nuevo', cuerpo: `${e[0].titulo.slice(0, 120)}\n${mayus(dia(e[0].fecha))}`, url: '#entreno-' + e[0].id};
  const a1 = dia(e[0].fecha), a2 = dia(e[n - 1].fecha);
  return {titulo: `${n} entrenamientos nuevos`, cuerpo: a1 === a2 ? mayus(a1) : `Del ${a1} al ${a2}`, url: '#semana'};
}

async function enviar(m: Movil, cuerpo: string, c: Claves) {
  for (let i = 0; i < 2; i++) {
    let estado = 0, detalle = '';
    try {
      const r = await fetch(m.endpoint, {method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000), body: await cifrar(m, cuerpo),
        headers: {Authorization: await firmar(m.endpoint, c), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '172800', Urgency: 'high'}});
      estado = r.status; detalle = (await r.text()).slice(0, 200);
    } catch (e) { detalle = String(e); }
    if (estado >= 200 && estado < 300) return;
    if (estado === 404 || estado === 410) return await bd('avisos_baja', {p_endpoint: m.endpoint}); // ese móvil ya no los quiere
    console.error('Aviso no enviado', new URL(m.endpoint).host, estado, detalle);
    if (estado && estado !== 429 && estado < 500) return;
    await new Promise(r => setTimeout(r, 1500));
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, {headers: CORS});
  try {
    const c = await claves();
    if (req.method === 'GET') return Response.json({clave: c.publica}, {headers: CORS});
    const avisos: Aviso[] = await bd('avisos_recoger');
    await Promise.allSettled(avisos.filter(a => a.prueba || a.entrenos.length).flatMap(a => { const t = JSON.stringify(mensaje(a)); return a.moviles.map(m => enviar(m, t, c)); }));
    return Response.json({ok: true}, {headers: CORS});
  } catch (e) {
    console.error(e); return Response.json({error: 'No disponible'}, {status: 500, headers: CORS});
  }
});
