// Actualiza datos.json con lo último de YouTube y Twitch. Lo ejecuta GitHub solo, varias veces por hora.
import { readFile, writeFile } from 'node:fs/promises';

const YOUTUBE_CANAL = 'UCXdLWpOPjcUzV7dXkhrQQXw';
const TWITCH_USUARIO = 'igothorvm';
// Lo que contenga alguna de estas palabras en el título no sale en la web.
const OCULTAR = ['paracetamol', 'leche', 'iosep twrkea', 'sterling prime'];

const { TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET } = process.env;
const YT = process.env.YT_BASE || 'https://www.youtube.com';
const YT_IMG = process.env.YT_IMG_BASE || 'https://i.ytimg.com';
const TW = process.env.TW_BASE || 'https://api.twitch.tv/helix';
const TW_ID = process.env.TW_ID_BASE || 'https://id.twitch.tv';
const ARCHIVO = process.env.DATOS || new URL('./datos.json', import.meta.url);

const visible = t => !OCULTAR.some(p => t.toLowerCase().includes(p));
const pedir = async (url, opciones = {}) => {
  const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} en ${new URL(url).pathname}`);
  return r;
};
const texto = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const limpiar = t => t.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();

async function youtube() {
  const xml = await (await pedir(`${YT}/feeds/videos.xml?channel_id=${YOUTUBE_CANAL}`)).text();
  const dato = (e, re) => texto(e.match(re)?.[1] ?? '');
  const lista = xml.split('<entry>').slice(1).map(e => ({
    id: dato(e, /<yt:videoId>([\w-]+)</),
    original: dato(e, /<title>([\s\S]*?)<\/title>/),
    url: dato(e, /<link rel="alternate" href="([^"]+)"/),
    fecha: dato(e, /<published>([^<]+)</),
  })).filter(v => v.id && visible(v.original)).slice(0, 10);
  if (!lista.length) throw new Error('la lista de vídeos ha llegado vacía');
  return Promise.all(lista.map(async ({ original, ...v }) => {
    const corto = v.url.includes('/shorts/');
    let img = `${YT_IMG}/vi/${v.id}/hqdefault.jpg`;
    if (corto) {
      const vertical = `${YT_IMG}/vi/${v.id}/oar2.jpg`;
      if (await pedir(vertical, { method: 'HEAD' }).then(() => true, () => false)) img = vertical;
    }
    return { ...v, titulo: limpiar(original) || 'Nuevo vídeo', corto, img };
  }));
}

async function twitch(datos, ahora = Date.now()) {
  const { access_token } = await (await pedir(`${TW_ID}/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: TWITCH_CLIENT_ID, client_secret: TWITCH_CLIENT_SECRET, grant_type: 'client_credentials' }),
  })).json();
  const api = async ruta => (await (await pedir(`${TW}/${ruta}`, {
    headers: { 'Client-Id': TWITCH_CLIENT_ID, Authorization: `Bearer ${access_token}` },
  })).json()).data;

  const [usuario] = await api(`users?login=${TWITCH_USUARIO}`);
  if (!usuario) throw new Error(`no existe el canal ${TWITCH_USUARIO}`);
  const [[directo], clips] = await Promise.all([
    api(`streams?user_id=${usuario.id}`), api(`clips?broadcaster_id=${usuario.id}&first=100`),
  ]);

  // Juegos: mientras está en directo, suma el tiempo al juego que esté jugando.
  if (directo?.game_id) {
    const desde = datos.directo?.id === directo.id ? datos.directo.visto : directo.started_at;
    const minutos = Math.min(120, Math.max(0, Math.round((ahora - Date.parse(desde)) / 60000)));
    let juego = datos.juegos.find(j => j.id === directo.game_id);
    // «Charlando» y similares no son juegos.
    if (!juego && !['509658', '26936', '509660'].includes(directo.game_id)) {
      juego = { id: directo.game_id, nombre: directo.game_name, img: `https://static-cdn.jtvnw.net/ttv-boxart/${directo.game_id}-600x800.jpg`, minutos: 0 };
      const [ficha] = await api(`games?id=${directo.game_id}`);
      if (ficha) juego.img = ficha.box_art_url.replace('{width}', '600').replace('{height}', '800');
      datos.juegos.push(juego);
    }
    if (juego) { juego.minutos += minutos; juego.visto = new Date(ahora).toISOString(); }
  }
  // La web avisa del directo mientras esto exista.
  datos.directo = directo ? { id: directo.id, visto: new Date(ahora).toISOString() } : null;

  // Clips: el más visto en grande y los dos más nuevos al lado.
  const buenos = clips.filter(c => visible(c.title));
  if (buenos.length) {
    const [masVisto, ...resto] = buenos.toSorted((a, b) => b.view_count - a.view_count);
    const elegidos = [masVisto, ...resto.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 2)];
    const ids = [...new Set(elegidos.map(c => c.game_id).filter(Boolean))];
    const nombres = Object.fromEntries((ids.length ? await api(`games?${ids.map(i => `id=${i}`).join('&')}`) : []).map(g => [g.id, g.name]));
    datos.clips = elegidos.map(c => ({ id: c.id, titulo: c.title, juego: nombres[c.game_id] ?? '', url: c.url, img: c.thumbnail_url }));
  }
}

const antes = await readFile(ARCHIVO, 'utf8');
const datos = JSON.parse(antes);
let fallos = 0;
try { datos.videos = await youtube(); console.log('YouTube: al día'); }
catch (e) { fallos++; console.error('YouTube ha fallado, se quedan los vídeos anteriores:', e.message); }
if (TWITCH_CLIENT_ID && TWITCH_CLIENT_SECRET) {
  const copia = structuredClone(datos);
  try { await twitch(datos); console.log('Twitch: al día'); }
  catch (e) { fallos++; Object.assign(datos, copia); console.error('Twitch ha fallado, se queda lo anterior:', e.message); }
} else console.log('Twitch: faltan TWITCH_CLIENT_ID y TWITCH_CLIENT_SECRET, no se actualiza');
const despues = JSON.stringify(datos, null, 1) + '\n';
if (despues !== antes) await writeFile(ARCHIVO, despues);
console.log(despues !== antes ? 'Hay novedades' : 'Sin novedades');
if (fallos === 2) process.exitCode = 1;
