// Recorre la presentación entera, paso a paso, de ida y vuelta, en Chromium sin ventana y cuenta los contextos
// WebGL: cuántos hay vivos a la vez y si Chrome ha tirado alguno. Chrome admite unos 16 por página y, al pasarse,
// pierde el más viejo, que es una escena que se queda en blanco al volver a ella.
//
//   CHROME=/ruta/a/chrome node presentacion/scripts/contextos.mjs [--pausa 700]
//
// Sirve la raíz del repositorio, como scripts/exportar.mjs. En cada paso espera a que las escenas de la diapositiva
// estén montadas (data-ready o data-montaje="fallo", 15 s como mucho) y deja --pausa ms para las transiciones.
// Un contexto que suelta el código (WEBGL_lose_context, lo que hacen dispose() y las escenas que lo liberan al salir)
// no cuenta como perdido; uno que se pierde sin que nadie lo pida, sí. Sale con código 1 si se pierde alguno, si la
// página da errores o si una escena no llega a montarse.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../web/scripts/cdp.mjs';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};
const args = process.argv.slice(2);
const opcion = (nombre, defecto) => { const i = args.indexOf(nombre); return i >= 0 ? args[i + 1] : defecto; };
const PAUSA = Number(opcion('--pausa', 700));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const servidor = createServer(async (req, res) => {
  try {
    const fichero = normalize(join(RAIZ, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!fichero.startsWith(RAIZ)) throw new Error('fuera de la raíz');
    const datos = await readFile(fichero);
    res.writeHead(200, { 'content-type': TIPOS[extname(fichero).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(datos);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${servidor.address().port}`;

// Cada contexto WebGL que se crea, cuántos siguen vivos y quién los pierde. Se instala antes que la página.
const CONTADOR = `
window.__gl = { creados: 0, vivos: 0, max: 0, soltados: 0, perdidos: [], errores: [] };
addEventListener('error', (e) => __gl.errores.push('error: ' + (e.message || e.target?.src || e.type)), true);
addEventListener('unhandledrejection', (e) => __gl.errores.push('promesa: ' + (e.reason?.stack || e.reason)));
const _error = console.error.bind(console);
console.error = (...a) => { __gl.errores.push('console.error: ' + a.map(String).join(' ')); _error(...a); };
const soltado = new WeakSet();
for (const Clase of [WebGLRenderingContext, WebGL2RenderingContext]) {
  const extension = Clase.prototype.getExtension;
  Clase.prototype.getExtension = function (nombre) {
    const ext = extension.call(this, nombre);
    if (ext && /lose_context/i.test(nombre) && !ext.__envuelta) {
      const perder = ext.loseContext.bind(ext), lienzo = this.canvas;
      ext.loseContext = () => { soltado.add(lienzo); return perder(); };
      ext.__envuelta = true;
    }
    return ext;
  };
}
const contexto = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
  const ctx = contexto.call(this, tipo, ...resto);
  if (ctx && /webgl/.test(tipo) && !this.__gl) {
    this.__gl = true;
    __gl.creados++; __gl.vivos++; __gl.max = Math.max(__gl.max, __gl.vivos);
    this.addEventListener('webglcontextlost', () => {
      __gl.vivos--;
      if (soltado.has(this)) { __gl.soltados++; return; }
      const escena = this.closest('.escena'), diapo = this.closest('.diapo');
      __gl.perdidos.push((diapo?.id ?? '¿?') + ' · ' + (escena?.dataset.modulo ?? 'sin escena'));
    });
  }
  return ctx;
};`;

const page = await launch({ url: 'about:blank', width: 1920, height: 1080 });
const filas = [], fallos = [];
let resumen = null;
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: CONTADOR });
  await page.setViewport(1920, 1080);
  await page.send('Page.navigate', { url: `${base}/presentacion/index.html#1` });
  await page.waitFor('window.deck && document.readyState === "complete"', 30000);
  const total = await page.evalJs('deck.total');

  const posicion = () => page.evalJs('JSON.stringify([deck.indice, deck.paso, deck.pasos(deck.indice), deck.diapositivas[deck.indice].id])').then(JSON.parse);
  // Las escenas de la diapositiva actual, montadas o caídas a su póster.
  const montadas = `[...deck.diapositivas[deck.indice].querySelectorAll('.escena[data-modulo]')]
    .every((el) => el.dataset.montaje === 'fallo' || el.dataset.ready === '1' || el.dataset.montaje === 'lista' && !el.hasAttribute('data-3d'))`;
  async function anotar(sentido) {
    try { await page.waitFor(montadas, 15000); } catch {
      const [i, , , id] = await posicion();
      fallos.push(`${sentido}: la diapositiva ${i + 1} (${id}) no acabó de montar sus escenas`);
    }
    await sleep(PAUSA);
    const [i, p, , id] = await posicion();
    const { vivos } = JSON.parse(await page.evalJs('JSON.stringify(__gl)'));
    filas.push({ sentido, diapositiva: i + 1, id, paso: p, vivos });
  }

  await anotar('ida');
  for (let guarda = 0; guarda < 400; guarda++) {
    const [i, p, max] = await posicion();
    if (i === total - 1 && p === max) break;
    await page.evalJs('deck.siguiente()');
    await anotar('ida');
  }
  for (let guarda = 0; guarda < 400; guarda++) {
    const [i, p] = await posicion();
    if (i === 0 && p === 0) break;
    await page.evalJs('deck.anterior()');
    await anotar('vuelta');
  }
  resumen = JSON.parse(await page.evalJs('JSON.stringify(__gl)'));
} finally {
  await page.close();
  servidor.close();
}

// Una línea por diapositiva y sentido: el máximo de contextos vivos en sus pasos.
const porDiapositiva = new Map();
for (const f of filas) {
  const clave = `${f.sentido} ${String(f.diapositiva).padStart(2)} ${f.id}`;
  porDiapositiva.set(clave, Math.max(porDiapositiva.get(clave) ?? 0, f.vivos));
}
for (const [clave, vivos] of porDiapositiva) console.log(`${clave.padEnd(40)} ${vivos} vivos`);
console.log(`\nPasos recorridos: ${filas.length}. Contextos creados: ${resumen.creados}; soltados por el código: ${resumen.soltados};`
  + ` vivos al final: ${resumen.vivos}; máximo a la vez: ${resumen.max}.`);
if (resumen.perdidos.length) console.log(`PERDIDOS sin pedirlo (${resumen.perdidos.length}):\n  ${resumen.perdidos.join('\n  ')}`);
else console.log('Ningún contexto perdido sin pedirlo.');
if (fallos.length) console.log(`FALLOS (${fallos.length}):\n  ${fallos.join('\n  ')}`);
if (resumen.errores.length) console.log(`ERRORES (${resumen.errores.length}):\n  ${resumen.errores.join('\n  ')}`);
process.exit(resumen.perdidos.length || fallos.length || resumen.errores.length ? 1 : 0);
