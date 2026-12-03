// El mapa conceptual: monta la cadena en 3D (js/escenas/cadena.js), le pasa las trazas y la montaña medidas, y la une
// a lo que la diapositiva tiene alrededor. En el paso 0, al pulsar un eslabón (.eslabon) se debilita y sale su defensa;
// al pulsarlo otra vez, vuelve a como estaba. En los pasos 1 a 4, cada defensa de cerca: la escena se acerca a su
// eslabón y su tarjeta sale en grande a la derecha (.grande); al pasar al siguiente, la escena se aleja, la tarjeta
// baja a su hueco bajo la cadena (.puesta) y, después, la escena se acerca a la defensa siguiente. En el paso 5, las
// cuatro en su sitio. Mientras una defensa está de cerca, el lienzo lleva .enfoque y se esconden los textos de la
// cadena, que solo casan con la vista entera. Cada vez que el pulso llega al final, un destello vuelve por la flecha
// de arriba.
// Si los datos no cargan, se queda el póster y los eslabones se pueden pulsar igual.
import { mount as mountScene } from '../escenas/cadena.js';
import { framesFor, loadCampaign } from './por-dentro.js';

const COUNT = 6, FROM = 20, SAMPLES = 64;      // las trazas de la miniatura: cuántas y qué muestras
const COLUMNS = 150;                           // columnas de la montaña: con menos, la segunda cresta cae en el borde
const PEAK = 0.7;                              // el parecido que llega arriba del todo
const LAST = 5;                                // el paso con las cuatro defensas en su sitio
const BIG = { x: 1480, y: 560, scale: 1.5 };   // la tarjeta de cerca: su centro en la diapositiva y su tamaño
const LANDING = 1500;                          // ms entre que la escena se aleja y se acerca a la defensa siguiente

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
  const canvas = container.closest('.mapa-lienzo');
  const flash = slide?.querySelector('.destello');
  let disposed = false, current = 0, timer = 0;
  // El escenario sube hasta arriba de la diapositiva (ver la CSS de .mapa-lienzo): lo que la separa del lienzo.
  if (canvas?.offsetTop > 0) container.style.setProperty('--arriba', `${canvas.offsetTop}px`);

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

  // La tarjeta k, en grande a la derecha: se traslada desde su hueco (las medidas, sin escalar, en px de la diapositiva).
  function enlarge(card, on) {
    card.classList.toggle('grande', on);
    if (!on) { card.style.transform = ''; return; }
    let x = card.offsetWidth / 2, y = card.offsetHeight / 2;
    for (let el = card; el && el !== slide; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
    card.style.transform = `translate(${BIG.x - x}px, ${BIG.y - y}px) scale(${BIG.scale})`;
  }
  // Las tarjetas y los textos del paso n: de la 0 a la k − 1 en su hueco, la k en grande y el resto escondidas.
  function arrange(n, landing = false) {
    const k = n > 0 && n < LAST ? n - 1 : null;
    canvas?.classList.toggle('enfoque', k !== null && !landing);
    cards.forEach((card, j) => {
      const big = j === k && !landing;
      card.classList.toggle('puesta', n === LAST || (k !== null && (j < k || (landing && j === k))));
      enlarge(card, big);
    });
  }
  const press = links.map((link, k) => () => {
    const on = link.getAttribute('aria-pressed') !== 'true';
    choose(k, on);
    scene.weaken(k, on);
  });
  links.forEach((link, k) => link.addEventListener('click', press[k]));

  // Hacia delante desde una defensa de cerca, primero se aleja y la tarjeta baja a su hueco; luego, el paso nuevo.
  function go(n) {
    const before = current;
    current = n;
    clearTimeout(timer);
    links.forEach((link, k) => { link.disabled = n > 0; if (n > 0) choose(k, false); });
    if (n === 0) links.forEach((_, k) => choose(k, false));
    if (n === before + 1 && before > 0 && before < LAST && !scene.still) {
      arrange(before, true);
      scene.overview();
      timer = setTimeout(() => { if (!disposed && current === n) { arrange(n); scene.step(n); } }, LANDING);
      return;
    }
    arrange(n);
    scene.step(n);
  }
  if (options.step != null) arrange(Math.trunc(Number(options.step)) || 0);

  return {
    ...scene,
    step: go,
    stop() { clearTimeout(timer); scene.stop(); },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      arrange(0);
      links.forEach((link, k) => link.removeEventListener('click', press[k]));
      scene.dispose();
    },
  };
}
