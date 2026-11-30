// El recuento de «Resultados»: las trazas, en cuántas repeticiones sale la clave entera y una barra por medida. En el
// paso 1 pasan las medidas una a una, a la vez que se abren los candados (el horario es el de repeticiones.js).
// Después se puede pulsar cualquier barra, y los candados van a esa medida. El HTML trae ya el resultado (112 y 96):
// es lo que se ve si no cargan los datos.
//
// mount(container, { static }) → { steps: 3, start, stop, step(n), dispose }. En el paso 2, si no ha acabado, acaba
// de golpe: ya está en pantalla la respuesta.
import { roll } from './kpi.js';
import { EVENT, at, load } from './repeticiones.js';

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mount(container, options = {}) {
  const traces = container.querySelector('.recuento-trazas');
  const open = container.querySelector('.recuento-abiertos');
  const chart = container.querySelector('.recuento-barras');
  let data = null, bars = [], timers = [], current = 0, entering = true, finished = false, disposed = false;

  // Va a la medida k (-1, ninguna todavía). Al llegar al 90 % salen ya todas las barras.
  function show(k, instant = false) {
    const measure = data.steps[k] ?? { traces: 0, open: 0 };
    if (!options.static) {
      roll(traces, measure.traces, { instant });
      roll(open, measure.open, { instant });
    }
    finished ||= k >= data.goal;
    bars.forEach((bar, i) => {
      bar.classList.toggle('visible', finished || i <= k);
      bar.disabled = !finished;
      bar.setAttribute('aria-pressed', String(i === k));
    });
  }

  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  function sync(instant) {
    clear();
    if (!data) return;
    const runs = current === 1 && !finished && !instant;
    if (current === 0) finished = false;
    show(current === 0 || runs ? -1 : data.goal, current === 0 || instant);
    if (runs) for (let k = 0; k <= data.goal; k++) timers.push(setTimeout(() => show(k), at(k) * 1000));
  }

  load().then((loaded) => {
    if (disposed) return;
    if (loaded) {
      data = loaded;
      chart.innerHTML = data.steps.map((step) => `<button type="button" style="--alto:${step.open / data.total}"`
        + ` aria-label="Con ${step.traces} trazas, ${step.open} de ${data.total}"><b>${step.open}</b><i></i><span>${step.traces}</span></button>`).join('');
      bars = [...chart.children];
      bars.forEach((bar, k) => bar.addEventListener('click', () => {
        clear();
        show(k);
        document.dispatchEvent(new CustomEvent(EVENT, { detail: k }));
      }));
      if (options.static) show(data.goal); else sync(true);
    }
    container.dataset.ready = '1';
  });

  return {
    steps: 3,
    start() { entering = true; },
    stop: clear,
    step(n) {
      current = n;
      const instant = entering || RM;
      entering = false;
      sync(instant);
    },
    dispose() { disposed = true; clear(); chart.replaceChildren(); },
  };
}
