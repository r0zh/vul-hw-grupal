// Columna de «Qué acaba de pasar» (diapositiva «por-dentro»): el número de trazas y el podio de los candidatos siguen a la
// montaña, que los anuncia con el evento «cine-fotograma» (js/figuras/cine-v3.js en cada fotograma del vídeo y
// js/figuras/por-dentro.js, su respaldo, en cada paso).
//
// El podio son los tres candidatos que más se parecen al consumo con las N primeras trazas (el parecido de cada uno es su
// máximo en el tiempo, la altura de su cresta en la montaña), con el correcto en azul; si no está entre los tres, va
// debajo con su puesto. Se calcula aquí, con el mismo CPA (web/js/model/cpa.js) y las mismas trazas
// (web/data/nano-tinyaes.json) que cine/planos/v3.mjs usó para el vídeo, y con su criterio: los empates (a 1e-9)
// cuentan en contra del correcto. tests/cifras.test.js comprueba que el puesto coincide con el de video/v3.json. Con
// empates (solo con 5 trazas) no hay podio que dar: se dice cuántos empatan.
//
// mount(container) → { steps: 1, start, stop, step, dispose }
import { fromCampaignJSON, createAccumulator, correlate, peaks } from '../../../web/js/model/cpa.js';

export const BYTE = 0, FIRST = 5, LAST = 400, SIZE = 3;
const TIE = 1e-9;
const hex = (k) => `0x${k.toString(16).padStart(2, '0')}`;
const coma = (v) => v.toFixed(2).replace('.', ',');

// Lo que enseña el podio con los máximos `peak` de los 256 candidatos: el puesto del correcto, con cuántos falsos empata
// y los SIZE primeros como [candidato, parecido], con el correcto en su puesto.
export function podium(peak, correct, size = SIZE) {
  let puesto = 1, empates = 0;
  const falsos = [];
  for (let k = 0; k < 256; k++) {
    if (k === correct) continue;
    if (peak[k] > peak[correct] - TIE) puesto++;
    if (Math.abs(peak[k] - peak[correct]) <= TIE) empates++;
    falsos.push(k);
  }
  falsos.sort((a, b) => peak[b] - peak[a]);
  const top = falsos.slice(0, size);
  if (puesto <= size) top.splice(puesto - 1, 0, correct);
  return { puesto, empates, correcto: peak[correct], top: top.slice(0, size).map((k) => [k, peak[k]]) };
}

// El podio con cada N de FIRST a LAST, de `chunk` en `chunk` N (para que el navegador respire entre trozos).
export async function* podiumsFor(campaign, byte = BYTE, chunk = Infinity) {
  const acc = createAccumulator(campaign.nSamples), correct = campaign.key[byte];
  for (let n = FIRST, done = 0; n <= Math.min(LAST, campaign.n); n++) {
    acc.add(campaign, acc.n, n);
    yield [n, podium(peaks(correlate(acc, byte), campaign.nSamples).peak, correct)];
    if (++done % chunk === 0) await new Promise((resolve) => setTimeout(resolve));
  }
}

export function mount(container) {
  const slide = container.closest('.diapo') ?? container;
  const n = container.querySelector('.marcador-n');
  const box = container.querySelector('.podio');
  const rows = [...box.querySelectorAll('.podio-fila')];
  const empate = box.querySelector('.podio-empate');
  const table = new Map();
  let last = null, disposed = false, campaign = null;

  // Una fila: puesto, candidato, barra y parecido; el correcto en azul, y en verde con su marca si va primero.
  function fila(li, puesto, nombre, valor, esCorrecto) {
    li.hidden = false;
    li.dataset.correcto = String(esCorrecto);
    li.dataset.primero = String(esCorrecto && puesto === 1);
    li.querySelector('.podio-puesto').textContent = `${puesto}.º`;
    li.querySelector('.podio-k').textContent = nombre;
    li.querySelector('.podio-barra').style.setProperty('--v', Math.min(1, valor).toFixed(4));
    li.querySelector('.podio-v').textContent = coma(valor);
  }

  function pintar() {
    if (!last || disposed) return;
    n.textContent = last.n;
    const correct = campaign?.key[BYTE];
    const p = table.get(last.n);
    box.dataset.estado = last.empates > 0 ? 'empate' : last.puesto === 1 ? 'primero' : '';
    if (last.empates > 0) {
      empate.querySelector('b').textContent = last.empates + 1;
      empate.querySelector('.podio-empate-v').textContent = coma(last.correcto);
      for (const li of rows) li.hidden = true;
      return;
    }
    if (!p) {
      // Aún sin calcular: solo el correcto, con lo que trae el evento.
      rows.forEach((li, i) => { li.hidden = i !== SIZE; });
      fila(rows[SIZE], last.puesto, correct == null ? 'el correcto' : hex(correct), last.correcto, true);
      return;
    }
    p.top.forEach(([k, v], i) => fila(rows[i], i + 1, hex(k), v, k === correct));
    if (p.puesto > SIZE) fila(rows[SIZE], p.puesto, hex(correct), p.correcto, true);
    else rows[SIZE].hidden = true;
  }

  const onFrame = ({ detail: d }) => { last = d; pintar(); };
  slide.addEventListener('cine-fotograma', onFrame);

  fetch(new URL('../../../web/data/nano-tinyaes.json', import.meta.url))
    .then((r) => { if (!r.ok) throw new Error(`No se pudieron cargar las trazas medidas (${r.status}).`); return r.json(); })
    .then(async (json) => {
      if (disposed) return;
      campaign = fromCampaignJSON(json);
      for await (const [count, p] of podiumsFor(campaign, BYTE, 20)) {
        if (disposed) return;
        table.set(count, p);
        if (last?.n === count) pintar();
      }
      pintar();
      container.dataset.ready = '1';
    })
    .catch((error) => {
      // Sin el podio, la columna se queda con el número de trazas y el puesto del correcto, que trae el evento.
      console.warn('marcador: sin podio.', error?.message ?? error);
      if (!disposed) container.dataset.ready = '1';
    });

  return {
    steps: 1, start() {}, stop() {}, step() {},
    dispose() { disposed = true; slide.removeEventListener('cine-fotograma', onFrame); },
  };
}
