// Los candados de «Resultados»: monta la escena 3D (js/escenas/candados.js) y le pasa las medidas. Si se pulsa la barra
// de una medida (recuento.js), los candados van a ella.
import { mount as mountScene } from '../escenas/candados.js';
import { EVENT, at, load } from './repeticiones.js';

export function mount(container, options = {}) {
  const scene = mountScene(container, options);
  let disposed = false;
  load().then((data) => {
    if (data && !disposed) scene.update({ open: data.steps.map((step) => step.open), goal: data.goal, at });
  });
  const go = (event) => scene.show(event.detail);
  document.addEventListener(EVENT, go);
  return {
    ...scene,
    dispose() { disposed = true; document.removeEventListener(EVENT, go); scene.dispose(); },
  };
}
