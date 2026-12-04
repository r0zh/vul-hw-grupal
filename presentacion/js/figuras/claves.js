// Las claves de «Resultados»: el ataque repetido 100 veces, cada vez con otras trazas al azar de las grabadas. Cada
// cuadro es una repetición y sus 16 casillas, los 16 bytes de la clave, como las de la demo: una casilla se pone verde
// si con esas trazas su byte sale primero, y el cuadro entero, si sale la clave entera. Todo está medido: qué bytes
// salen en cada repetición viene de web/data/nano-claves.json (analisis/reales.py, con las mismas ordenaciones que
// nano-curvas.json), y el recuento y las barras (recuento.js), de nano-curvas.json. Siguen el horario de
// repeticiones.js, y al pulsar una barra los cuadros van a esa medida.
//
// mount(container, { static, step }) → { steps: 3, start, stop, step(n), dispose }
//   0  ninguna casilla todavía
//   1  pasan las medidas una a una, hasta la del 90 % (`goal`)
//   2  lo mismo; si no han acabado, acaban de golpe
// Sin los datos de las claves se queda vacía la rejilla: el recuento sigue diciendo lo medido.
import { EVENT, at, load } from './repeticiones.js';

const KEYS = new URL('../../../web/data/nano-claves.json', import.meta.url);
const FULL = 0xffff;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

const DESCRIPTIONS = [
  'Cien cuadros de 16 casillas grises: cada cuadro es una repetición del ataque y cada casilla, un byte de la clave.',
  'Las casillas se ponen verdes según salen sus bytes; con estas trazas, casi todos los cuadros tienen la clave entera.',
];

export function mount(container, options = {}) {
  const grid = document.createElement('div');
  grid.className = 'claves-rejilla';
  grid.setAttribute('aria-hidden', 'true');
  container.append(grid);
  container.setAttribute('role', 'img');
  let measures = null, masks = null, keys = [], timers = [], current = 0, entering = true, finished = false, disposed = false;

  // Cada casilla cambia con un pequeño retraso propio, para que una medida no llegue de golpe.
  function build(total) {
    grid.innerHTML = Array.from({ length: total }, () => `<div class="clave">${
      Array.from({ length: 16 }, () => `<i style="--d:${(Math.random() * 0.28).toFixed(2)}s"></i>`).join('')}</div>`).join('');
    keys = [...grid.children].map((key) => ({ key, cells: [...key.children] }));
  }

  // Lleva los cuadros a la medida k (-1: ninguna todavía).
  function show(k) {
    if (!masks) return;
    const row = k < 0 ? null : masks.column(measures.steps[k].traces);
    keys.forEach(({ key, cells }, i) => {
      const mask = row ? row[i] : 0;
      cells.forEach((cell, b) => cell.classList.toggle('sale', ((mask >> b) & 1) === 1));
      key.classList.toggle('entera', mask === FULL);
    });
    finished ||= k >= measures.goal;
    container.setAttribute('aria-label', DESCRIPTIONS[k < 0 ? 0 : 1]);
  }

  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  function sync(instant) {
    clear();
    if (!masks) return;
    if (current === 0) finished = false;
    const runs = current === 1 && !finished && !instant;
    grid.classList.toggle('al-momento', instant || RM);
    show(current === 0 || runs ? -1 : measures.goal);
    if (runs) for (let k = 0; k <= measures.goal; k++) timers.push(setTimeout(() => show(k), at(k) * 1000));
  }

  Promise.all([
    load(),
    fetch(KEYS).then((r) => { if (!r.ok) throw new Error(`${r.status} al pedir ${KEYS.pathname}`); return r.json(); }),
  ]).then(([loaded, json]) => {
    if (disposed || !loaded) return;
    measures = loaded;
    // La columna de una medida: la máscara de cada repetición con esas trazas.
    masks = { column: (traces) => json.mascaras.map((row) => row[json.pasos.indexOf(traces)]) };
    build(json.ordenaciones);
    if (options.static) { grid.classList.add('al-momento'); show(measures.goal); } else sync(true);
  }).catch((error) => console.warn('claves: no se pudieron leer las medidas', error))
    .finally(() => { if (!disposed) container.dataset.ready = '1'; });

  const go = (event) => { clear(); grid.classList.remove('al-momento'); show(event.detail); };
  document.addEventListener(EVENT, go);
  container.setAttribute('aria-label', DESCRIPTIONS[0]);

  return {
    steps: 3,
    start() { entering = true; },
    stop: clear,
    step(n) {
      current = n;
      const instant = entering || options.static;
      entering = false;
      sync(instant);
    },
    dispose() {
      disposed = true;
      clear();
      document.removeEventListener(EVENT, go);
      grid.remove();
    },
  };
}
