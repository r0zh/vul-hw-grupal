// Diapositiva «atacante» (15): las 16 casillas de la clave en un momento de la captura que la sala acaba de ver en la
// demo (lo guarda js/demo.js), cuando aún faltaban bytes. En verde, los que ya iban primeros, con su byte; en naranja,
// los demás, con el puesto del correcto. Debajo, cuántas claves quedan por probar: el producto de esos puestos.
//
// Si no hay captura reciente (no se ha hecho la demo, o se recarga otro día), se queda lo que trae el HTML: el mismo
// cálculo con las 50 primeras trazas grabadas el 13 de noviembre (tests/cifras.test.js lo comprueba).
//
// mount(container, { static }) → { steps: 1, start, stop, step, dispose }
// Dónde deja js/demo.js el momento de la captura.
export const MOMENT_KEY = 'presentacion:momento';

const MAX_AGE = 3 * 60 * 60 * 1000;      // una captura de hace más de 3 horas ya no es «la de hoy»
const hex2 = (v) => v.toString(16).padStart(2, '0');
const fmt = (n) => n.toLocaleString('es-ES');

export function read(now = Date.now(), storage = globalThis.localStorage) {
  try {
    const m = JSON.parse(storage?.getItem(MOMENT_KEY) ?? 'null');
    if (!m || !(now - m.at < MAX_AGE) || m.ranks?.length !== 16 || m.guesses?.length !== 16 || !(m.n > 0)) return null;
    // Sin bytes por debajo no hay nada que enseñar, y con más de 5 la cuenta no se lee: mejor el ejemplo grabado.
    const missing = m.ranks.filter((r) => r !== 1).length;
    if (missing === 0 || missing > 5) return null;
    return m;
  } catch { return null; }
}

// Lo que se pinta: las casillas y la cuenta. Con más de 5 puestos por multiplicar, solo el resultado.
export function view(m) {
  const cells = m.ranks.map((r, j) => (r === 1
    ? `<li class="ok"><b>${hex2(m.guesses[j])}</b><small>1.º</small></li>`
    : `<li class="duda"><b>?</b><small>${r}.º</small></li>`)).join('');
  const wrong = m.ranks.filter((r) => r > 1);
  const product = wrong.reduce((a, r) => a * r, 1);
  const sum = wrong.length > 1 && wrong.length <= 5 ? `${wrong.join(' × ')} = ${fmt(product)}` : fmt(product);
  return { cells, sum, product, first: 16 - wrong.length };
}

export function mount(container, options = {}) {
  const list = container.querySelector('.enumera-bytes');
  const label = container.querySelector('.enumera-cuenta span');
  const sum = container.querySelector('.enumera-cuenta b');
  const original = { cells: list.innerHTML, label: label.textContent, sum: sum.textContent, aria: list.getAttribute('aria-label') };

  function paint() {
    const m = options.static ? null : read();
    if (!m) {
      Object.assign(container.dataset, { origen: 'grabado' });
      list.innerHTML = original.cells;
      label.textContent = original.label;
      sum.textContent = original.sum;
      list.setAttribute('aria-label', original.aria);
      return;
    }
    const v = view(m);
    container.dataset.origen = 'directo';
    list.innerHTML = v.cells;
    const de = { nano: 'de vuestra captura', simulado: 'simuladas', grabado: 'grabadas' }[m.modo] ?? 'de la demo';
    label.textContent = `Con ${m.n} trazas ${de}:`;
    sum.textContent = v.sum;
    list.setAttribute('aria-label', `Con ${m.n} trazas de la captura de hoy, ${v.first} bytes de la clave ya iban primeros; los demás, entre sus mejores candidatos.`);
  }

  paint();
  return {
    steps: 1,
    start() { paint(); },
    stop() {},
    step() {},
    dispose() {
      list.innerHTML = original.cells;
      label.textContent = original.label;
      sum.textContent = original.sum;
    },
  };
}
