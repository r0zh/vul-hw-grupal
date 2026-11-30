// Escena «candados»: cada candado es una repetición del ataque, y se abre si con esas trazas sale la clave entera.
// Cuántos se abren con cada número de trazas está medido. Cuál se abre, no: el orden es al azar, siempre el mismo.
//
// mount(container, { static, step }) → { steps: 3, start, stop, step(n), update(datos), show(k), dispose }
//   0  los 100 cerrados
//   1  se abren por tandas, una por medida, hasta la medida `goal`
//   2  lo mismo; si las tandas no han acabado, acaban de golpe
//   update({ open, goal, at })  open[k], cuántos hay abiertos en la medida k; at(k), el segundo en que llega su tanda
//   show(k)                     lleva los candados a la medida k
//
// Están tumbados sobre la mesa, en 5 filas de 20, y son copias de un molde (replicate, en estudio.js). El verde es el
// de los bytes recuperados.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStudio, EASES, mixColor, part, replicate, smooth, v3 } from './estudio.js';
import { PALETA } from '../paleta.js';

const STEPS = 3;
const COLUMNS = 20, ROWS = 5, COUNT = COLUMNS * ROWS;
const GAP = { x: 2.34, z: 2.74 };
const BURST = 0.28;       // segundos entre el primer candado de una tanda y el último
const OPENING = 0.52;     // segundos que tarda en abrirse uno
const NEVER = 1e6;
const SEED = 14;

// El candado, de pie y de frente: luego se tumba.
const BODY = { w: 1.5, h: 1.26, depth: 0.66, y: -0.25 };
const LEG = 0.43;                                       // del centro del cuerpo a cada pata del arco
const ARCH = { y: 0.74, left: 1.08, right: 0.6, r: 0.125 };   // dónde empieza la curva y cuánto miden las patas

const DESCRIPTIONS = [
  'Cien candados cerrados sobre una mesa: cada uno es una repetición del ataque.',
  'Casi todos los candados, abiertos y en verde: las repeticiones en las que sale la clave entera.',
];

function generator(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// El arco: pata izquierda (la larga, que no sale del cuerpo), media vuelta y pata derecha. La izquierda va en x = 0.
class Arch extends THREE.Curve {
  getPoint(t, target = new THREE.Vector3()) {
    const turn = Math.PI * LEG, s = t * (ARCH.left + turn + ARCH.right);
    if (s < ARCH.left) return target.set(0, ARCH.y - ARCH.left + s, 0);
    if (s > ARCH.left + turn) return target.set(2 * LEG, ARCH.y - (s - ARCH.left - turn), 0);
    const angle = Math.PI - (s - ARCH.left) / LEG;
    return target.set(LEG + LEG * Math.cos(angle), ARCH.y + LEG * Math.sin(angle), 0);
  }
}

function buildLock() {
  const lock = new THREE.Group(), arch = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xd5d9e2, metalness: 0.8, roughness: 0.28 });
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  // El color del cuerpo lo pone cada copia.
  const body = add(lock, new RoundedBoxGeometry(BODY.w, BODY.h, BODY.depth, 4, 0.18),
    new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.42 }), 0, BODY.y, 0);
  const hole = new THREE.Shape();
  hole.moveTo(-0.09, -0.36);
  hole.lineTo(0.09, -0.36);
  hole.lineTo(0.065, -0.1);
  hole.absarc(0, 0.03, 0.16, -1.15, Math.PI + 1.15, false);
  hole.closePath();
  add(lock, new THREE.ShapeGeometry(hole, 10), new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.7 }), 0, BODY.y, BODY.depth / 2 + 0.006);
  arch.position.x = -LEG;
  add(arch, new THREE.TubeGeometry(new Arch(), 44, ARCH.r, 12), metal);
  add(arch, new THREE.SphereGeometry(ARCH.r, 14, 10), metal, 2 * LEG, ARCH.y - ARCH.right, 0);
  lock.add(arch);
  lock.rotation.x = -Math.PI / 2;
  return { lock, arch, body };
}

export function mount(container, options = {}) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    fov: 9,
    clip: [20, 600],
    light: { position: [-9, 40, 20], target: [0, 0, 0], size: 24, radius: 4 },
  });
  const { scene, state, key, floor } = studio;
  floor.material.opacity = 0.24;
  Object.assign(key.shadow.camera, { top: 15, bottom: -15 });
  key.shadow.camera.updateProjectionMatrix();

  const mold = buildLock();
  const locks = replicate(scene, mold.lock, COUNT);
  const colors = locks.of(mold.body);
  const closed = new THREE.Color(0x8f99ab), opened = mixColor(PALETA.okVivo, PALETA.ok, 0.5), tint = new THREE.Color();

  // El puesto de cada candado en el orden de apertura y cuánto espera dentro de su tanda.
  const random = generator(SEED);
  const turns = [...Array(COUNT).keys()];
  for (let i = COUNT - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [turns[i], turns[j]] = [turns[j], turns[i]];
  }
  const waits = turns.map(() => random() * BURST);
  let starts = turns.map(() => NEVER), data = null;
  studio.ready = false;

  // El segundo en el que acaba la tanda k.
  const after = (k) => data.at(k) + BURST + OPENING;

  function apply() {
    for (let i = 0; i < COUNT; i++) {
      const p = part(state.time, starts[i], starts[i] + OPENING);
      mold.lock.position.set((i % COLUMNS - (COLUMNS - 1) / 2) * GAP.x,
        BODY.depth / 2 + 0.02 + 0.85 * Math.sin(Math.PI * smooth(p)),
        (Math.floor(i / COLUMNS) - (ROWS - 1) / 2) * GAP.z);
      // El arco salta, saca la pata corta y se gira un poco.
      mold.arch.position.y = 0.42 * EASES.rebote(part(p, 0.2, 0.85));
      mold.arch.rotation.y = -0.5 * smooth(part(p, 0.4, 1));
      locks.place(i);
      colors.setColorAt(i, tint.lerpColors(closed, opened, smooth(part(p, 0.1, 0.65))));
    }
    locks.commit();
    colors.instanceColor.needsUpdate = true;
  }

  const view = studio.run({
    targets(n, before) {
      const end = n && data ? after(data.goal) : 0;
      return {
        ...studio.view(v3(0, 0, -0.15), [COLUMNS * GAP.x + 1.2, 13], 0, 56),
        // Las tandas van a su ritmo solo al pasar del primer paso al segundo.
        time: [end, before === 0 && n === 1 ? end : 0.5, 0, 'recta'],
      };
    },
    apply,
    describe: (n) => DESCRIPTIONS[Math.min(n, 1)],
  });

  return {
    ...view,
    update(next) {
      data = next;
      starts = turns.map((turn, i) => {
        const k = data.open.findIndex((open) => open > turn);
        return k < 0 ? NEVER : data.at(k) + waits[i];
      });
      if (studio.step) studio.go('time', after(data.goal));
      studio.ready = true;
    },
    show(k) {
      if (!data || !studio.step) return;
      studio.go('time', after(k), 0.7, 0, 'recta');
      studio.schedule();
    },
  };
}
