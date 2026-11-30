// Escena «cadena»: el mapa conceptual del ataque. Cinco peanas con su miniatura (un byte de la clave, el byte
// intermedio, el chip, las trazas y la montaña) y una cadena entre cada dos. Por la cadena corre un pulso. Los nombres
// y las frases van encima, en el <svg> de la diapositiva: la cámara no se mueve, y 100 px del escenario son una unidad.
//
// mount(container, { static, step, onReturn }) → { steps: 2, start, stop, step(n), update(datos), weaken(k, si), dispose }
//   0  la cadena entera. weaken(k, true) debilita el eslabón k, y weaken(k, false) lo deja como estaba
//   1  los cuatro, debilitados
//   update({ traces, mountain })  lo medido: seis trazas (alturas entre 0 y 1) y { rho, columns, correct, scale }
//   onReturn(fuerza, segundos)    se llama cuando el pulso llega al final, con lo que le queda y lo que tarda en volver
//
// Un eslabón debilitado adelgaza, y desde él el pulso va más flojo, pero llega: cuánto baja es un esquema, no una
// medida. Además, cada defensa cambia su miniatura:
//   0  enmascarar: el byte intermedio sale distinto en cada vuelta
//   1  balancear o meter ruido: la barra del consumo ya no dice cuántos unos tiene
//   2  ocultar: las trazas dejan de coincidir
//   3  renovar la clave: no da tiempo a juntar todas las trazas
// Los bytes son los del ejemplo de la diapositiva 7 (FIPS-197). Las trazas y la montaña son medidas.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { clamp, createStudio, EASES, mixColor, part, replicate, smooth, v3 } from './estudio.js';
import { makeBlock } from './defensas.js';
import { PALETA } from '../paleta.js';
import { HW, SBOX } from '../../../web/js/model/aes.js';

const STEPS = 2;
const NODES = 5, CHAINS = 4;
const GAP = 3.72;                                  // entre los centros de dos peanas
const PLINTH = { w: 1.9, h: 1.42, d: 1.2 };
const ROPE = { y: 1.2, sag: 0.4, links: 5 };       // a qué altura se engancha la cadena y cuánto cuelga
const LINK = { r: 0.14, wire: 0.058, thin: 0.02 }; // radio de las puntas y grosor del alambre, entero y debilitado
const MESSAGE = 0x32, KEY = 0x2b, VALUE = SBOX[MESSAGE ^ KEY];
const CUBE = 0.46, PITCH = 0.5;
const TRACES = { count: 6, kept: 3, width: 2.3, height: 0.5, foot: 0.12, rise: 0.17, depth: 0.17 };
const LAP = { stay: 0.35, run: 0.65, back: 1.2 };  // segundos del pulso en una peana, por una cadena y en la vuelta
const LEG = LAP.stay + LAP.run, ARRIVES = CHAINS * LEG + LAP.stay;
const DROP = 0.4;                                  // lo que pierde el pulso en un eslabón debilitado
const REST = 0.45;                                 // color de la cadena cuando no pasa el pulso
const SEED = 15;

const DESCRIPTIONS = [
  'Cinco peanas unidas por una cadena: los bits de un byte de la clave, los del byte intermedio, el chip, seis trazas y la montaña. Un pulso la recorre.',
  'La misma cadena con un eslabón fino en cada tramo: el pulso llega al final más débil.',
];

const nodeX = (i) => (i - (NODES - 1) / 2) * GAP;
const random = () => THREE.MathUtils.seededRandom();

// Un eslabón tumbado sobre el eje x: dos tramos rectos y dos medias vueltas. La abertura no depende del alambre.
class Stadium extends THREE.Curve {
  constructor(opening, wire) {
    super();
    this.half = (opening + 2 * wire - 2 * LINK.r) / 2;
  }

  getPoint(t, target = new THREE.Vector3()) {
    const { half } = this, turn = Math.PI * LINK.r, s = (t % 1) * (4 * half + 2 * turn);
    if (s < 2 * half) return target.set(s - half, -LINK.r, 0);
    if (s < 2 * half + turn) {
      const a = (s - 2 * half) / LINK.r - Math.PI / 2;
      return target.set(half + LINK.r * Math.cos(a), LINK.r * Math.sin(a), 0);
    }
    if (s < 4 * half + turn) return target.set(half - (s - 2 * half - turn), LINK.r, 0);
    const a = (s - 4 * half - turn) / LINK.r + Math.PI / 2;
    return target.set(-half + LINK.r * Math.cos(a), LINK.r * Math.sin(a), 0);
  }
}

// Dónde va cada eslabón de una cadena que cuelga entre x = 0 y x = span: a distancias iguales sobre la parábola.
function hang(span) {
  const height = (x) => -4 * ROPE.sag * (x / span) * (1 - x / span);
  const points = Array.from({ length: 241 }, (_, i) => v3((i * span) / 240, height((i * span) / 240), 0));
  const run = points.map(() => 0);
  for (let i = 1; i < points.length; i++) run[i] = run[i - 1] + points[i].distanceTo(points[i - 1]);
  const pitch = run.at(-1) / ROPE.links;
  return {
    pitch,
    places: Array.from({ length: ROPE.links }, (_, j) => {
      const { x, y } = points[run.findIndex((s) => s >= (j + 0.5) * pitch)];
      return { x, y, angle: Math.atan((-4 * ROPE.sag * (1 - (2 * x) / span)) / span) };
    }),
  };
}

// Un cubo con el 0 delante y el 1 detrás: se le da la vuelta para cambiar el bit.
function buildCube() {
  const cube = new THREE.Group();
  const add = (geometry, material, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = z;
    cube.add(mesh);
    return mesh;
  };
  add(new RoundedBoxGeometry(CUBE, CUBE, CUBE, 3, 0.07), new THREE.MeshStandardMaterial({ color: 0xe4e7ee, roughness: 0.5 })).castShadow = true;
  const plate = new THREE.Shape(), half = CUBE / 2 - 0.035, r = 0.06;
  plate.moveTo(-half + r, -half);
  for (const [x, y, a] of [[1, -1, -1], [1, 1, 0], [-1, 1, 1], [-1, -1, 2]]) {
    plate.absarc(x * (half - r), y * (half - r), r, (a * Math.PI) / 2, ((a + 1) * Math.PI) / 2, false);
  }
  const zero = new THREE.Shape().absellipse(0, 0, 0.095, 0.135, 0, 2 * Math.PI);
  zero.holes.push(new THREE.Path().absellipse(0, 0, 0.05, 0.09, 0, 2 * Math.PI, true));
  const one = new THREE.Shape([[-0.075, 0.075], [0, 0.135], [0.046, 0.135], [0.046, -0.135], [-0.004, -0.135], [-0.004, 0.072], [-0.075, 0.022]]
    .map(([x, y]) => new THREE.Vector2(x, y)));
  const flat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  const geometry = { plate: new THREE.ShapeGeometry(plate, 6), zero: new THREE.ShapeGeometry(zero, 20), one: new THREE.ShapeGeometry(one) };
  const face = CUBE / 2;
  add(geometry.plate, flat(PALETA.superficie), face + 0.002);
  add(geometry.zero, flat(0x8a919e), face + 0.004);
  // La cara de detrás va cabeza abajo: al girar sobre el eje x queda derecha.
  for (const [shape, color, z] of [[geometry.plate, PALETA.acento, -face - 0.002], [geometry.one, PALETA.superficie, -face - 0.004]]) {
    add(shape, flat(color), z).rotation.x = Math.PI;
  }
  return cube;
}

// El chip de la víctima (un TSSOP-20), de pie e inclinado, y al lado la barra del consumo.
function buildChip() {
  const group = new THREE.Group(), chip = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.34, 0.9, 0.22, 4, 0.05), new THREE.MeshStandardMaterial({ color: 0x343c4a, roughness: 0.55 }));
  const pins = new THREE.InstancedMesh(new RoundedBoxGeometry(0.062, 0.26, 0.05, 2, 0.015),
    new THREE.MeshStandardMaterial({ color: 0xd5d9e2, metalness: 0.85, roughness: 0.28 }), 20);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 20; i++) {
    const side = i < 10 ? 1 : -1;
    pins.setMatrixAt(i, matrix.makeRotationX(side * 0.5).setPosition(((i % 10) - 4.5) * 0.128, side * 0.53, -0.07));
  }
  const ink = new THREE.MeshStandardMaterial({ color: 0xaab2c0, roughness: 0.8 });
  const mark = (geometry, x, y) => {
    const mesh = new THREE.Mesh(geometry, ink);
    mesh.position.set(x, y, 0.113);
    chip.add(mesh);
  };
  mark(new THREE.CircleGeometry(0.06, 28), -0.5, -0.28);
  mark(new THREE.PlaneGeometry(0.72, 0.085), 0.06, 0.12);
  mark(new THREE.PlaneGeometry(0.46, 0.085), -0.07, -0.06);
  for (const mesh of [body, pins]) mesh.castShadow = true;
  chip.add(body, pins);
  chip.position.set(-0.3, 0.74, 0);
  chip.rotation.set(-0.32, 0.3, 0);
  const bars = new THREE.InstancedMesh(new RoundedBoxGeometry(0.36, 0.11, 0.3, 3, 0.035), new THREE.MeshStandardMaterial({ roughness: 0.45 }), 8);
  for (let i = 0; i < 8; i++) bars.setMatrixAt(i, matrix.makeTranslation(0.86, 0.08 + i * 0.148, 0));
  bars.castShadow = true;
  group.add(chip, bars);
  return { group, bars };
}

// Una traza: un perfil blanco con el borde de arriba azul.
function buildTrace(heights, face, edge) {
  const trace = new THREE.Group(), { width, height, foot } = TRACES;
  const top = heights.map((h, i) => [(i / (heights.length - 1) - 0.5) * width, foot + h * height]);
  const outline = [[width / 2, 0], [-width / 2, 0], ...top].map(([x, y]) => new THREE.Vector2(x, y));
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.04, bevelEnabled: false }), face);
  const geometry = new LineGeometry();
  geometry.setPositions(top.flatMap(([x, y]) => [x, y, 0.045]));
  trace.add(slab, new Line2(geometry, edge));
  return trace;
}

export function mount(container, options = {}) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    fov: 4,
    clip: [20, 200],
    light: { position: [0, 16, 4.5], target: [0, 0.8, 0], size: 10.6, radius: 9 },
  });
  const { scene, state, key, floor } = studio;
  studio.ready = false;
  floor.material.opacity = 0.16;
  Object.assign(key.shadow.camera, { top: 4, bottom: -4 });
  key.shadow.camera.updateProjectionMatrix();
  THREE.MathUtils.seededRandom(SEED);

  // ── Las peanas, con su aro a la altura de la cadena: el último, sobre la peana azul ──
  const plinth = new RoundedBoxGeometry(PLINTH.w, PLINTH.h, PLINTH.d, 5, 0.09);
  const white = new THREE.MeshStandardMaterial({ color: PALETA.superficie, roughness: 0.6 });
  const blue = new THREE.MeshStandardMaterial({ color: mixColor(PALETA.acento, 0x000000, 0.3), roughness: 0.5 });
  const steel = () => new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.36 });
  const hoops = new THREE.InstancedMesh(new RoundedBoxGeometry(PLINTH.w + 0.08, 0.1, PLINTH.d + 0.08, 3, 0.04), steel(), NODES);
  const matrix = new THREE.Matrix4();
  const minis = Array.from({ length: NODES }, (_, i) => {
    const base = new THREE.Mesh(plinth, i === NODES - 1 ? blue : white);
    base.position.set(nodeX(i), PLINTH.h / 2, 0);
    base.castShadow = base.receiveShadow = true;
    hoops.setMatrixAt(i, matrix.makeTranslation(nodeX(i), ROPE.y, 0));
    const mini = new THREE.Group();
    mini.position.set(nodeX(i), PLINTH.h, 0);
    scene.add(base, mini);
    return mini;
  });
  scene.add(hoops);

  // ── Las cadenas: el eslabón del centro es el que se debilita ──
  const { pitch, places } = hang(GAP - PLINTH.w);
  const ring = (wire) => new THREE.TubeGeometry(new Stadium(pitch - 0.01, wire), 72, wire, 14, true);
  const middle = (ROPE.links - 1) / 2, solid = places.map((_, j) => j).filter((j) => j !== middle);
  const links = new THREE.InstancedMesh(ring(LINK.wire), steel(), CHAINS * solid.length);
  links.frustumCulled = false;
  scene.add(links);
  const slim = ring(LINK.wire);
  slim.morphAttributes.position = [ring(LINK.thin).attributes.position];
  const weakest = Array.from({ length: CHAINS }, () => {
    const mesh = new THREE.Mesh(slim, steel());
    scene.add(mesh);
    return mesh;
  });
  const pose = new THREE.Object3D();
  function placeLink(k, j, scale) {
    const { x, y, angle } = places[j];
    pose.position.set(nodeX(k) + PLINTH.w / 2 + x, ROPE.y + y, 0);
    pose.rotation.set(j % 2 ? 1.25 : -0.3, 0, angle, 'ZYX');
    pose.scale.setScalar(Math.max(0.001, scale));
    pose.updateMatrix();
    return pose.matrix;
  }

  // ── Las miniaturas ──
  const mold = buildCube();
  const cubes = replicate(scene, mold, 16);
  const turns = new Float32Array(16);              // cuánto ha girado cada cubo: 0 enseña el 0 y 1, el 1
  const { group: chip, bars } = buildChip();
  minis[2].add(chip);
  let traces = [], bits = VALUE, level = HW[VALUE], drift = Array(TRACES.count).fill(0), kept = TRACES.count;
  const shown = { level, drift: [...drift], kept: drift.map(() => 1) };

  const chosen = Array(CHAINS).fill(false);
  const active = (k) => studio.step === 1 || chosen[k];
  // Lo que cambia cada defensa en su miniatura. Se sortea otra vez cuando pasa el pulso.
  const effects = [
    () => { bits = active(0) ? VALUE ^ (1 + Math.floor(random() * 255)) : VALUE; },
    () => {
      // Con ruido, cualquier altura (de 1 a 8) menos la que tocaría.
      level = active(1) ? 1 + ((HW[bits] + 7 + Math.ceil(random() * 7)) % 8) : HW[bits];
    },
    () => { drift = drift.map((_, i) => (active(2) ? (i % 2 ? 1 : -1) * (0.12 + 0.26 * random()) : 0)); },
    () => { kept = active(3) ? TRACES.kept : TRACES.count; },
  ];

  // Acerca las miniaturas a lo que toca. Devuelve true si algo se ha movido.
  function settle(amount) {
    let moved = false;
    const toward = (value, target) => {
      const next = Math.abs(target - value) < 0.002 ? target : value + (target - value) * amount;
      moved ||= next !== value;
      return next;
    };
    for (let i = 0; i < 16; i++) turns[i] = toward(turns[i], ((i < 8 ? KEY : bits) >> (7 - (i % 8))) & 1);
    shown.level = toward(shown.level, level);
    for (let i = 0; i < TRACES.count; i++) {
      shown.drift[i] = toward(shown.drift[i], drift[i]);
      shown.kept[i] = toward(shown.kept[i], Number(i < kept));
    }
    return moved;
  }

  // ── El pulso: `clock` cuenta los segundos de la vuelta ──
  let clock = 0;
  const strength = (at) => weakest.reduce((s, _, k) => (at > k + 0.5 ? s * (1 - DROP * state[`weak${k}`]) : s), 1);
  // En qué punto va: 0 es la primera peana y 4, la última. Durante la vuelta no está en la cadena.
  function pulseAt() {
    if (studio.still || state.rise < 1 || clock >= ARRIVES) return null;
    const leg = Math.min(Math.floor(clock / LEG), CHAINS);
    return leg + clamp((clock - leg * LEG - LAP.stay) / LAP.run, 0, 1);
  }

  const grey = new THREE.Color(0xb6bdca), accent = mixColor(PALETA.acento, 0x000000, 0.22), tint = new THREE.Color();
  const healthy = new THREE.Color(), green = mixColor(PALETA.okVivo, PALETA.ok, 0.8);
  const lit = new THREE.Color(PALETA.acento), unlit = new THREE.Color(0xe1e4eb);
  const appears = (at, span) => part(state.rise, (at / CHAINS) * 0.8, (at / CHAINS) * 0.8 + span);

  function apply() {
    if (studio.still) settle(1);
    const pulse = pulseAt();
    const glow = (at) => (pulse === null ? 0 : Math.exp(-(((at - pulse) / 0.19) ** 2)));
    const color = (at, target) => target.lerpColors(grey, accent, strength(at) * (studio.still ? 0.8 : REST + (1 - REST) * glow(at)));

    for (let k = 0; k < CHAINS; k++) {
      solid.forEach((j, i) => {
        const at = k + (j + 0.5) / ROPE.links, n = k * solid.length + i;
        links.setMatrixAt(n, placeLink(k, j, EASES.salida(appears(at, 0.1))));
        links.setColorAt(n, color(at, tint));
      });
      const weak = state[`weak${k}`], mesh = weakest[k];
      placeLink(k, middle, EASES.salida(appears(k + 0.5, 0.1))).decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.morphTargetInfluences[0] = weak;
      mesh.material.color.lerpColors(color(k + 0.5, healthy), green, smooth(weak));
    }
    links.instanceMatrix.needsUpdate = links.instanceColor.needsUpdate = true;

    minis.forEach((mini, i) => {
      hoops.setColorAt(i, color(i, tint));
      // La miniatura entra cayendo sobre su peana y da un brinco cuando llega el pulso.
      const enter = appears(i, 0.2), jump = pulse === null ? 0 : Math.sin(Math.PI * part(clock, i * LEG, i * LEG + 0.6)) * strength(i);
      mini.position.y = PLINTH.h + 0.9 * (1 - EASES.rebote(enter)) + 0.13 * jump;
      mini.scale.setScalar(Math.max(0.001, smooth(Math.min(1, enter * 1.6)) * (1 + 0.05 * jump)));
      mini.visible = enter > 0;
    });
    hoops.instanceColor.needsUpdate = true;

    for (let i = 0; i < 16; i++) {
      const mini = minis[i < 8 ? 0 : 1], size = mini.scale.x, turn = smooth(turns[i]);
      mold.position.set(mini.position.x + ((i % 4) - 1.5) * PITCH * size,
        mini.position.y + ((i % 8 < 4 ? 1.5 : 0.5) * PITCH - 0.02) * size, 0.5 * Math.sin(Math.PI * turn) * size);
      mold.rotation.x = Math.PI * turn;
      mold.scale.setScalar(size);
      cubes.place(i);
    }
    cubes.commit();

    for (let i = 0; i < 8; i++) bars.setColorAt(i, tint.lerpColors(unlit, lit, clamp(shown.level - i, 0, 1)));
    bars.instanceColor.needsUpdate = true;
    traces.forEach((trace, i) => {
      trace.position.x = shown.drift[i];
      trace.scale.y = Math.max(0.001, shown.kept[i]);
      trace.visible = shown.kept[i] > 0.01;
    });
  }

  const view = studio.run({
    targets(n) {
      const weak = chosen.map((_, k) => [`weak${k}`, [Number(n === 1 || chosen[k]), 0.8, n === 1 ? 0.18 * k : 0]]);
      return {
        ...studio.view(v3(0, 1.668, 0), [19.2, 4.4], 0, 14),
        ...Object.fromEntries(weak),
        rise: [1, 2.6, 0.1, 'recta'],
      };
    },
    apply,
    intro: (n) => (n ? null : { rise: 0 }),
    changed() { for (const effect of effects) effect(); },
    animate(dt) {
      if (state.rise === 1) {
        const before = clock;
        clock += dt;
        effects.forEach((effect, k) => {
          const at = Math.min(k + 1, 3) * LEG;
          if (before < at && clock >= at) effect();
        });
        if (before < ARRIVES && clock >= ARRIVES) options.onReturn?.(strength(CHAINS), LAP.back);
        if (clock >= ARRIVES + LAP.back) clock = 0;
      }
      // Los cubos que giran y las trazas que se mueven cambian sus sombras; el pulso, no.
      if (settle(1 - Math.exp(-7 * dt))) studio.schedule();
      return true;
    },
    describe: (n) => DESCRIPTIONS[n],
  });

  return {
    ...view,
    start() { clock = 0; view.start(); },
    step(n) {
      if (n === 0) chosen.fill(false);
      view.step(n);
    },
    weaken(k, on) {
      chosen[k] = on;
      studio.go(`weak${k}`, Number(active(k)), studio.still ? 0 : 0.8);
      for (const effect of effects) effect();
      studio.schedule();
    },
    update({ traces: measured, mountain }) {
      traces = measured.map((heights, i) => {
        const face = new THREE.MeshBasicMaterial({ color: mixColor(PALETA.superficie, PALETA.acento, 0.26 - 0.03 * i), toneMapped: false });
        const edge = new LineMaterial({ color: mixColor(PALETA.acento, PALETA.superficie, 0.09 * i), linewidth: 0.032, worldUnits: true, toneMapped: false });
        const trace = buildTrace(heights, face, edge);
        trace.position.set(0, TRACES.rise * i, 0.45 - TRACES.depth * i);
        minis[3].add(trace);
        return trace;
      });
      const block = makeBlock(mountain.columns, {
        base: white,
        field: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }),
        correct: new THREE.MeshStandardMaterial({ color: PALETA.acento, roughness: 0.4, side: THREE.DoubleSide }),
        cord: new LineMaterial({ color: PALETA.acento, linewidth: 0.036, worldUnits: true, toneMapped: false }),
        // Tan pequeño, el plano de lo que puede hacer el azar no se distingue.
        veil: new THREE.MeshBasicMaterial({ visible: false }),
        rim: new THREE.MeshBasicMaterial({ visible: false }),
        low: new THREE.Color(0x5c5c66),
        high: new THREE.Color(0xd4d4dc),
      });
      block.paint(mountain.rho, mountain.scale, mountain.correct, 0);
      block.group.scale.set(0.17, 0.36, 0.19);
      block.group.position.set(0, 0.11, -0.06);
      block.group.rotation.y = -0.32;
      minis[4].add(block.group);
      studio.ready = true;
    },
  };
}
