// La montaña de las defensas de la diapositiva «contramedidas»: monta la escena 3D (js/escenas/defensas.js) y le pasa
// las tres superficies medidas de web/data/nano-defensas.json (las calcula analisis/reales.py con las primeras 1000
// trazas de cada campaña cm-*). Encima, seis trazas seguidas de la misma versión, superpuestas: con las esperas al
// azar dejan de coincidir, y por eso el ataque, que compara instante a instante, no ve nada.
// Si los datos no cargan, se queda el póster y las cifras de las tarjetas siguen valiendo.
import { mount as mountScene } from '../escenas/defensas.js';

const URL_DATOS = new URL('../../../web/data/nano-defensas.json', import.meta.url);
const VARIANTES = ['cm-base', 'cm-barajado', 'cm-retardos'];   // la de cada paso; en el 3 salen las tres montañas
const TRAMO = 66;                                              // muestras que se ven de las seis trazas
const CAJA = { w: 380, h: 112 };
const ESTADOS = ['coinciden', 'siguen coincidiendo', 'cada una va a su aire'];

// Cada superficie va en base64 con un byte por valor: 255 vale `escala`.
export function decode(payload) {
  const { meta, variantes } = payload;
  const { columnas, escala, clave, muestras } = meta;
  const variant = (name) => {
    const { rho, correcto, mejor_falso: mejorFalso, muestra, zonas } = variantes[name];
    const bytes = Uint8Array.from(atob(rho), (c) => c.charCodeAt(0));
    if (bytes.length !== 256 * columnas) throw new Error(`${name}: la superficie no tiene 256 × ${columnas} valores`);
    const surface = Float32Array.from(bytes, (b) => (b / 255) * escala);
    // La altura de la segunda cresta (la primera es `correcto`): se lee en su columna.
    const at = zonas?.crestas?.[1];
    const cresta2 = at === undefined ? null
      : surface[clave * columnas + Math.floor((at - muestras[0]) / meta.muestras_por_columna)];
    return { rho: surface, correcto, mejorFalso, muestra, zonas, cresta2 };
  };
  return {
    columnas, escala, clave, muestras, desfase: meta.desfase_barajado,
    base: variant('cm-base'), barajado: variant('cm-barajado'), retardos: variant('cm-retardos'),
    trazas: VARIANTES.map((name) => variantes[name].trazas),
  };
}

// Las seis trazas de cada versión, una encima de otra. Todas con la misma escala vertical.
function sixTraces({ trazas }) {
  const figure = document.createElement('figure');
  figure.className = 'seis-trazas panel';
  const all = trazas.flat(2), low = Math.min(...all), high = Math.max(...all);
  const path = (trace) => trace.slice(0, TRAMO).map((v, i) => {
    const x = (i * CAJA.w) / (TRAMO - 1), y = 4 + (CAJA.h - 8) * (1 - (v - low) / (high - low));
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join('');
  figure.innerHTML = '<figcaption>Seis trazas seguidas, superpuestas</figcaption>'
    + `<svg viewBox="0 0 ${CAJA.w} ${CAJA.h}" aria-hidden="true">`
    + trazas.map((group, k) => `<g data-version="${k}">${group.map((t) => `<path d="${path(t)}"/>`).join('')}</g>`).join('')
    + '</svg>'
    + `<p>${ESTADOS.map((estado, k) => `<span data-version="${k}">${estado}</span>`).join('')}</p>`;
  return {
    figure,
    show(n) {
      figure.classList.toggle('visible', n < VARIANTES.length);
      if (n >= VARIANTES.length) return;      // se apaga con la versión que enseñaba
      for (const item of figure.querySelectorAll('[data-version]')) item.classList.toggle('visible', Number(item.dataset.version) === n);
    },
  };
}

let loading;
function load() {
  loading ??= fetch(URL_DATOS).then((response) => {
    if (!response.ok) throw new Error(`${response.status} al pedir ${URL_DATOS.pathname}`);
    return response.json();
  }).then(decode).catch((error) => {
    console.warn('defensas: no se pudo leer la montaña medida; se queda el póster', error);
    loading = undefined;
    return null;
  });
  return loading;
}

export function mount(container, options = {}) {
  const scene = mountScene(container, options);
  let current = Math.trunc(Number(options.step ?? (options.static ? scene.steps - 1 : 0))) || 0;
  let disposed = false, traces = null;
  load().then((data) => {
    if (disposed || !data) return;
    // En una imagen fija de las tres montañas (el PDF y el póster) las seis trazas no salen.
    if (!options.static || current < VARIANTES.length) {
      traces = sixTraces(data);
      container.append(traces.figure);
      traces.show(current);
    }
    scene.update(data);
  });
  return {
    steps: scene.steps,
    start: scene.start,
    stop: scene.stop,
    step(n) { current = n; traces?.show(n); scene.step(n); },
    dispose() { disposed = true; traces?.figure.remove(); scene.dispose(); },
  };
}
