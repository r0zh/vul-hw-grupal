// El mapa conceptual: monta la cadena en 3D (js/escenas/cadena.js), le pasa las trazas y la montaña medidas, y la une
// a lo que la diapositiva tiene alrededor. Al pulsar un eslabón (.eslabon) se debilita y sale su defensa; al pulsarlo
// otra vez, vuelve a como estaba. En el paso 1 salen las cuatro y los eslabones ya no se pulsan. Cada vez que el pulso
// llega al final, un destello vuelve por la flecha de arriba.
// Si los datos no cargan, se queda el póster y los eslabones se pueden pulsar igual.
import { mount as mountScene } from '../escenas/cadena.js';
import { framesFor, loadCampaign } from './por-dentro.js';

const COUNT = 6, FROM = 20, SAMPLES = 64;      // las trazas de la miniatura: cuántas y qué muestras
const COLUMNS = 150;                           // columnas de la montaña: con menos, la segunda cresta cae en el borde
const PEAK = 0.7;                              // el parecido que llega arriba del todo

// Seis trazas seguidas, con las alturas entre 0 y 1, y la montaña del byte 0 con las 400. En cada columna de la
// montaña va el mayor parecido de sus muestras, así que no se pierde ningún pico.
export function miniatures(campaign) {
  const { traces, nSamples } = campaign;
  const cut = Array.from({ length: COUNT }, (_, i) => Array.from(traces.slice(i * nSamples + FROM, i * nSamples + FROM + SAMPLES)));
  const low = Math.min(...cut.flat()), high = Math.max(...cut.flat());
  const [frame] = framesFor(campaign, 0, [campaign.n]);
  const per = nSamples / COLUMNS, rho = new Float32Array(256 * COLUMNS);
  for (let k = 0; k < 256; k++) {
    for (let t = 0; t < nSamples; t++) {
      const i = k * COLUMNS + Math.floor(t / per);
      rho[i] = Math.max(rho[i], Math.abs(frame.rho[k * nSamples + t]));
    }
  }
  return {
    traces: cut.map((trace) => trace.map((v) => (v - low) / (high - low))),
    mountain: { rho, columns: COLUMNS, correct: frame.correct, scale: PEAK },
  };
}

export function mount(container, options = {}) {
  const slide = container.closest('.diapo');
  const links = [...slide?.querySelectorAll('.eslabon') ?? []];
  const cards = [...slide?.querySelectorAll('.mapa-defensas > li') ?? []];
  const flash = slide?.querySelector('.destello');
  let disposed = false;

  // El destello va de la última peana a la primera, tan fuerte como ha llegado el pulso.
  function onReturn(strength, seconds) {
    flash?.animate([
      { strokeDashoffset: 8, opacity: strength },
      { strokeDashoffset: -100, opacity: strength },
    ], { duration: seconds * 1000, easing: 'ease-in-out' });
  }
  const scene = mountScene(container, { ...options, onReturn });
  loadCampaign().then((campaign) => {
    if (!disposed) scene.update(miniatures(campaign));
  }).catch((error) => console.warn('mapa: no se pudieron leer las medidas; se queda el póster', error));

  function choose(k, on) {
    links[k].setAttribute('aria-pressed', String(on));
    cards[k].classList.toggle('elegida', on);
  }
  const press = links.map((link, k) => () => {
    const on = link.getAttribute('aria-pressed') !== 'true';
    choose(k, on);
    scene.weaken(k, on);
  });
  links.forEach((link, k) => link.addEventListener('click', press[k]));

  return {
    ...scene,
    step(n) {
      if (n === 0) links.forEach((_, k) => choose(k, false));
      for (const link of links) link.disabled = n > 0;
      scene.step(n);
    },
    dispose() {
      disposed = true;
      links.forEach((link, k) => link.removeEventListener('click', press[k]));
      scene.dispose();
    },
  };
}
