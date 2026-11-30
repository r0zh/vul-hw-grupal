// Las repeticiones medidas del ataque, para «Resultados»: en cuántas sale la clave entera con cada número de trazas
// (web/data/nano-curvas.json, de analisis/reales.py) y cuándo se enseña cada medida. Los candados (candados.js) y el
// recuento (recuento.js) siguen este mismo horario.
const DATA = new URL('../../../web/data/nano-curvas.json', import.meta.url);
const START = 0.4, PACE = 0.85;

// Segundos, desde que empieza el paso, a los que llega la medida k.
export const at = (k) => START + PACE * k;

// Al pulsar la barra de una medida, los candados van a ella: sale de document, con la medida en detail.
export const EVENT = 'repeticiones:medida';

// { total, steps: [{ traces, open }], goal }: de la última medida en la que no sale ninguna a la primera en la que
// salen todas. goal es la primera en la que salen al menos 9 de cada 10.
export function measures({ ordenaciones: total, series: { tinyaes: { pasos, exito, n90 } } }) {
  const first = exito.findIndex((f) => f > 0) - 1, last = exito.indexOf(1);
  return {
    total,
    steps: pasos.slice(first, last + 1).map((traces, k) => ({ traces, open: Math.round(exito[first + k] * total) })),
    goal: pasos.indexOf(n90) - first,
  };
}

let loading;
export function load() {
  loading ??= fetch(DATA).then((response) => {
    if (!response.ok) throw new Error(`${response.status} al pedir ${DATA.pathname}`);
    return response.json();
  }).then(measures).catch((error) => {
    console.warn('repeticiones: no se pudieron leer las medidas', error);
    loading = undefined;
    return null;
  });
  return loading;
}
