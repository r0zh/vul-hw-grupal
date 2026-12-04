// Escena «cadena»: el mapa conceptual del ataque. Cinco peanas con su miniatura (un byte de la clave, el byte
// intermedio, el chip, las trazas y la montaña) y una cadena entre cada dos. Por la cadena corre un pulso. Los nombres
// y las frases van encima, en el <svg> de la diapositiva: la cámara no se mueve, y 100 px del escenario son una unidad.
//
// mount(container, { static, step, onReturn }) → { steps: 6, start, stop, step(n), overview(), update(datos), weaken(k, si), dispose }
//   0      la cadena entera. weaken(k, true) debilita el eslabón k, y weaken(k, false) lo deja como estaba
//   1 a 4  la defensa k = n − 1 de cerca: la cámara se acerca a sus dos peanas, con su eslabón ya debilitado (y los
//          de antes), y su miniatura cambia cada segundo. overview() vuelve a la vista de toda la cadena sin cambiar
//          de paso, para que la tarjeta de la diapositiva baje a su hueco antes de la defensa siguiente
//   5      los cuatro, debilitados
// El escenario ocupa toda la diapositiva (lo coloca la CSS de .mapa-lienzo): en la vista de toda la cadena, la franja
// de 1920 × 440 del contenedor queda donde estaba, a 100 px por unidad, para que casen los textos del <svg>.
//   update({ traces, mountain })  lo medido: seis trazas (alturas entre 0 y 1) y { rho, columns, correct, scale }
//   onReturn(fuerza, segundos)    se llama cuando el pulso llega al final, con lo que le queda y lo que tarda en volver
//
// Un eslabón debilitado adelgaza, y desde él el pulso va más flojo, pero llega: cuánto baja es un esquema, no una
// medida. Además, cada defensa cambia su miniatura, y de cerca lo dicen unos rótulos en la cara de las dos peanas:
//   0  enmascarar: el byte intermedio sale distinto en cada vuelta («predecís 0xd4 y el chip usa 0x7c»)
//   1  balancear: la barra del consumo se queda quieta, cambien como cambien los bits. De cerca, una raya roja junto a
//      la barra marca adónde llegaría sin la defensa, y esa sí sube y baja con los unos
//   2  ocultar: las trazas dejan de coincidir (se retrasan: esperar no adelanta nada). De cerca, un punto rojo marca la
//      fuga en cada traza y una línea fija, el instante que mira el ataque: sin la defensa, los puntos caen en la línea;
//      con ella, cada uno en un sitio. En la cara de la peana del chip, la causa: una flecha de tiempo con la operación
//      que fuga en rojo, su sombra donde le tocaba y, entre las dos, una espera al azar que la retrasa como a la traza
//      de delante
//   3  renovar la clave: no da tiempo a juntar todas las trazas. De cerca, un contador de trazas con la misma clave y la
//      cresta del correcto hundida entre las demás
// De cerca, la defensa tarda HOLD segundos en actuar: primero se ve cómo es sin ella. Balancear, no: lo enseña la raya.
// Los bytes son los del ejemplo de la diapositiva 8 (FIPS-197). Las trazas y la montaña son medidas; los puntos de la
// fuga, la línea y la cresta hundida son un esquema.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { clamp, createStudio, EASES, mixColor, part, replicate, smooth, v3 } from './estudio.js';
import { makeBlock } from './defensas.js';
import { PALETA } from '../paleta.js';
import { HW, SBOX } from '../../../web/js/model/aes.js';

const STEPS = 6;
const LAST = STEPS - 1;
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
// De cerca: píxeles por unidad, cuánto se corre el par de peanas a la izquierda (deja sitio a la tarjeta grande de la
// derecha) y cada cuánto cambia la miniatura de la defensa.
const CLOSE = { ppu: 195, left: 300, up: 25, height: 1.45, every: 1.1 };
const BAND = { height: 440, top: 269 };             // la franja de la cadena en el escenario, si aún no se puede medir
const BALANCED = 4;                                 // a qué altura se queda la barra del consumo balanceado
const HOLD = 1.6;
const LOOK = { top: 1.68, z: 0.52 };                // la línea de «aquí mira el ataque», sobre las trazas
// La línea de tiempo en la cara de la peana del chip: de dónde a dónde va la flecha, dónde le toca a la operación que
// fuga, lo que mide su bloque, a qué altura va, y cuánto se retrasa el bloque por cada unidad que se retrasa la traza
// de delante (más que ella, para que se vea: es un esquema).
const ROW = { left: -0.84, right: 0.86, due: -0.55, block: 0.2, y: 0.86, z: PLINTH.d / 2 + 0.065, k: 2.4 };
const hex = (v) => `0x${v.toString(16).padStart(2, '0')}`;

// Los rótulos de cerca: en la cara de las peanas (face0 a face4) y, en «ocultar», encima de la línea.
const LABELS = [
  { id: 'clave', steps: [1], anchor: 'face0', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'mascara', steps: [1], anchor: 'face1', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'unos', steps: [2], anchor: 'face1', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'barra', steps: [2], anchor: 'face2', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'espera', steps: [3], anchor: 'low2', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'tocaba', steps: [3], anchor: 'due', side: 'arriba', dy: -2, tone: 'plano chico', line: false },
  { id: 'desfase', steps: [3], anchor: 'low3', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'mira', steps: [3], anchor: 'look', side: 'arriba', dy: -6, tone: 'plano', line: false },
  { id: 'cuenta', steps: [4], anchor: 'face3', side: 'centro', tone: 'plano', width: 340, line: false },
  { id: 'llano', steps: [4], anchor: 'face4', side: 'centro', width: 320, line: false },
];
const TEXTS = {
  clave: `<strong>Un byte de la clave</strong><br>${hex(KEY)}, siempre el mismo`,
  mira: 'aquí mira el ataque',
  llano: '<strong>Con tan pocas trazas,</strong> el correcto no destaca',
};

const DESCRIPTIONS = [
  'Cinco peanas unidas por una cadena: los bits de un byte de la clave, los del byte intermedio, el chip, seis trazas y la montaña. Un pulso la recorre.',
  'De cerca, el byte de la clave y el intermedio: la clave no cambia, pero con la máscara el chip usa en cada cifrado un byte distinto del que predice el ataque, y su eslabón adelgaza.',
  'De cerca, el byte intermedio y el chip: cambie el número de unos, la barra del consumo se queda a la misma altura, y su eslabón adelgaza.',
  'De cerca, el chip y las trazas: un punto rojo marca la fuga en cada traza y, con esperas al azar, cada uno cae en un instante distinto, lejos de la línea que mira el ataque; su eslabón adelgaza.',
  'De cerca, las trazas y la montaña: con la clave renovada, las trazas con la misma clave se pierden a la tercera, la cresta del correcto se hunde entre las demás y su eslabón adelgaza.',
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

// La serigrafía del chip: lo que pone en el STM32F042F6P6 de la placa (figuras/nano-victima.jpg), en gris de láser.
function chipMarking() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = () => {
    const g = canvas.getContext('2d'), family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#b9bfca';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [text, size, y, weight] of [['ST', 170, 190, 700], ['32F042F6P6', 116, 360, 600], ['GK5RT', 84, 490, 500]]) {
      g.font = `${weight} ${size}px ${family}`;
      g.fillText(text, canvas.width / 2 + 40, y);
    }
    texture.needsUpdate = true;
  };
  paint();
  document.fonts?.ready.then(paint);
  return texture;
}

// Una pata de ala de gaviota, de perfil: sale del costado del cuerpo, baja y apoya el pie en su pad. Va a lo largo de
// y (hacia fuera), z es la altura sobre la placa y x, el ancho de la pata.
function gullWing(width) {
  const profile = new THREE.Shape([[0, 0.118], [0.05, 0.118], [0.115, 0.024], [0.2, 0.024], [0.2, 0], [0.104, 0], [0.039, 0.094], [0, 0.094]]
    .map(([y, z]) => new THREE.Vector2(y, z)));
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false });
  // (forma x, forma y, extrusión) → (y, z, x): una permutación cíclica, que no da la vuelta a las caras.
  geometry.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, -width / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  return geometry;
}

// El chip de la víctima (un TSSOP-20 a escala: 6,5 × 4,4 mm y 0,65 mm entre patas) soldado en una plaquita que se
// apoya inclinada en la peana, y al lado la barra del consumo.
function buildChip() {
  const group = new THREE.Group(), chip = new THREE.Group();
  const MM = 1.34 / 6.5, PINS = 10, PITCH = 0.65 * MM, HALF = (4.4 * MM) / 2, THICK = 1 * MM;
  const board = new THREE.Mesh(new RoundedBoxGeometry(1.56, 1.4, 0.07, 3, 0.03), new THREE.MeshStandardMaterial({ color: PALETA.pcb, roughness: 0.7 }));
  board.position.z = -0.035;
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.34, 2 * HALF, THICK, 4, 0.025), new THREE.MeshStandardMaterial({ color: 0x2d323b, roughness: 0.62 }));
  body.position.z = THICK / 2 + 0.006;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.75), new THREE.MeshStandardMaterial({ map: chipMarking(), transparent: true, roughness: 0.8 }));
  top.position.z = THICK + 0.0075;
  // El hoyuelo del pin 1: un círculo apenas más oscuro, no una pegatina.
  const dimple = new THREE.Mesh(new THREE.CircleGeometry(0.055, 28), new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.9 }));
  dimple.position.set(-0.5, -0.27, THICK + 0.007);
  const leads = new THREE.InstancedMesh(gullWing(0.25 * MM * 1.3), new THREE.MeshStandardMaterial({ color: 0xd5d9e2, metalness: 0.85, roughness: 0.3 }), 2 * PINS);
  const pads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4 * MM * 1.3, 0.13, 0.012), new THREE.MeshStandardMaterial({ color: PALETA.oro, metalness: 0.7, roughness: 0.35 }), 2 * PINS);
  const matrix = new THREE.Matrix4(), turn = new THREE.Matrix4();
  for (let i = 0; i < 2 * PINS; i++) {
    const side = i < PINS ? 1 : -1, x = ((i % PINS) - (PINS - 1) / 2) * PITCH;
    // Las de abajo, giradas media vuelta sobre la normal de la placa.
    turn.makeRotationZ(side > 0 ? 0 : Math.PI);
    leads.setMatrixAt(i, matrix.makeTranslation(x, side * HALF, 0).multiply(turn));
    pads.setMatrixAt(i, matrix.makeTranslation(x, side * (HALF + 0.15), 0.006));
  }
  for (const mesh of [board, body, leads]) mesh.castShadow = true;
  board.receiveShadow = true;
  chip.add(board, pads, body, top, dimple, leads);
  chip.position.set(-0.3, 0.74, 0);
  chip.rotation.set(-0.32, 0.3, 0);
  const bars = new THREE.InstancedMesh(new RoundedBoxGeometry(0.36, 0.11, 0.3, 3, 0.035), new THREE.MeshStandardMaterial({ roughness: 0.45 }), 8);
  for (let i = 0; i < 8; i++) bars.setMatrixAt(i, matrix.makeTranslation(0.86, 0.08 + i * 0.148, 0));
  bars.castShadow = true;
  // Adónde llegaría la barra sin balancear: una raya roja que solo sale de cerca.
  const tick = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.04, 0.4, 2, 0.015), new THREE.MeshStandardMaterial({ color: PALETA.mal, roughness: 0.4 }));
  tick.position.x = 0.86;
  tick.visible = false;
  group.add(chip, bars, tick);
  return { group, bars, tick };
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
    labels: LABELS,
    texts: TEXTS,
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
  const bases = [];
  const minis = Array.from({ length: NODES }, (_, i) => {
    const base = new THREE.Mesh(plinth, i === NODES - 1 ? blue : white);
    bases.push(base);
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
  const { group: chip, bars, tick } = buildChip();
  const barTop = (l) => (l > 0 ? 0.08 + (l - 1) * 0.148 + 0.074 : 0.02);
  minis[2].add(chip);
  let traces = [], bits = VALUE, level = HW[VALUE], drift = Array(TRACES.count).fill(0), kept = TRACES.count;
  // «Ocultar», de cerca: un punto rojo en el instante de la fuga de cada traza (va con ella) y una línea fija donde mira
  // el ataque. «Renovar», de cerca: la fila del correcto se hunde hasta la de un falso cualquiera.
  const dot = new THREE.SphereGeometry(0.07, 20, 14);
  const red = new THREE.MeshStandardMaterial({ color: PALETA.mal, roughness: 0.4 });
  const marks = [];
  let leakX = 0, look = null, ridge = null;
  // La línea de tiempo del chip: la flecha, la sombra de la operación que fuga donde le tocaba, la espera y la operación.
  let wait = 0, shownWait = 0;
  const timeline = new THREE.Group();
  timeline.position.set(nodeX(2), ROW.y, ROW.z);
  timeline.visible = false;
  const axisGrey = new THREE.MeshStandardMaterial({ color: 0xaab1bd, roughness: 0.6 });
  const axis = new THREE.Mesh(new THREE.BoxGeometry(ROW.right - ROW.left - 0.08, 0.018, 0.02), axisGrey);
  axis.position.set((ROW.left + ROW.right - 0.08) / 2, -ROW.block / 2 - 0.04, 0);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 18), axisGrey);
  head.rotation.z = -Math.PI / 2;
  head.position.set(ROW.right - 0.05, axis.position.y, 0);
  const blockGeometry = new RoundedBoxGeometry(ROW.block, ROW.block, 0.1, 3, 0.035);
  const ghost = new THREE.Mesh(blockGeometry, new THREE.MeshBasicMaterial({ color: PALETA.mal, transparent: true, opacity: 0.18, depthWrite: false }));
  ghost.position.x = ROW.due;
  const operation = new THREE.Mesh(blockGeometry, new THREE.MeshStandardMaterial({ color: PALETA.mal, roughness: 0.4 }));
  operation.position.z = 0.01;
  // La espera: una barra gris entre la sombra y la operación, tan larga como el retraso.
  const pause = new THREE.Mesh(new RoundedBoxGeometry(1, 0.07, 0.06, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x8a919e, roughness: 0.6 }));
  const dueGeometry = new LineGeometry();
  dueGeometry.setPositions([ROW.due, -ROW.block / 2 - 0.07, 0.07, ROW.due, ROW.block / 2 + 0.02, 0.07]);
  const dueLine = new Line2(dueGeometry, new LineMaterial({ color: PALETA.tinta, linewidth: 0.016, worldUnits: true, dashed: true,
    dashSize: 0.05, gapSize: 0.035, toneMapped: false }));
  dueLine.computeLineDistances();
  timeline.add(axis, head, ghost, pause, operation, dueLine);
  scene.add(timeline);
  const shown = { level, ghost: level, drift: [...drift], kept: drift.map(() => 1) };

  const chosen = Array(CHAINS).fill(false);
  // La defensa k actúa en el paso final, en su paso de cerca y en los siguientes, o en el 0 si se ha pulsado su eslabón.
  const weakIn = (n, k) => n === LAST || (n > 0 ? k < n : chosen[k]);
  let hold = 0;                                     // lo que falta para que actúe la defensa que se ve de cerca
  const active = (k) => weakIn(studio.step, k) && !(hold > 0 && k === focus(studio.step));
  const close = (n) => (n > 0 && n < LAST ? n - 1 : null);
  let wide = false, beat = 0;                      // wide: overview() ha alejado la cámara sin cambiar de paso
  // De cerca, las peanas y las cadenas que no son de la defensa se hunden en el suelo (state.solo de 0 a 1).
  let solo = null;
  const keepNode = (i) => (solo === null || i === solo || i === solo + 1 ? 1 : 1 - smooth(state.solo ?? 0));
  const keepChain = (c) => (solo === null || c === solo ? 1 : 1 - smooth(state.solo ?? 0));
  const focus = (n) => (wide ? null : close(n));
  // Lo que cambia cada defensa en su miniatura. Se sortea otra vez cuando pasa el pulso.
  const effects = [
    // De cerca de «balancear», nunca con los unos de la barra balanceada: la raya roja se confundiría con ella.
    () => {
      do bits = active(0) ? VALUE ^ (1 + Math.floor(random() * 255)) : VALUE;
      while (focus(studio.step) === 1 && HW[bits] === BALANCED);
    },
    // Balanceado, el chip gasta lo mismo con cualquier byte: la barra se queda a media altura.
    () => { level = active(1) ? BALANCED : HW[bits]; },
    // Ocultar: cada traza se retrasa al azar, y la operación de la línea de tiempo, como la de delante.
    () => {
      drift = drift.map(() => (active(2) ? 0.15 + 0.35 * random() : 0));
      wait = drift[0] * ROW.k;
    },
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
    shown.ghost = toward(shown.ghost, HW[bits]);
    for (let i = 0; i < TRACES.count; i++) {
      shown.drift[i] = toward(shown.drift[i], drift[i]);
      shown.kept[i] = toward(shown.kept[i], Number(i < kept));
    }
    shownWait = toward(shownWait, wait);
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
        links.setMatrixAt(n, placeLink(k, j, EASES.salida(appears(at, 0.1)) * keepChain(k)));
        links.setColorAt(n, color(at, tint));
      });
      const weak = state[`weak${k}`], mesh = weakest[k];
      placeLink(k, middle, EASES.salida(appears(k + 0.5, 0.1)) * keepChain(k)).decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.morphTargetInfluences[0] = weak;
      mesh.material.color.lerpColors(color(k + 0.5, healthy), green, smooth(weak));
    }
    links.instanceMatrix.needsUpdate = links.instanceColor.needsUpdate = true;

    minis.forEach((mini, i) => {
      hoops.setColorAt(i, color(i, tint));
      // La miniatura entra cayendo sobre su peana y da un brinco cuando llega el pulso. De cerca, las demás se hunden.
      const enter = appears(i, 0.2), jump = pulse === null ? 0 : Math.sin(Math.PI * part(clock, i * LEG, i * LEG + 0.6)) * strength(i);
      const keep = keepNode(i), base = bases[i];
      base.scale.y = Math.max(0.001, keep);
      base.position.y = (PLINTH.h / 2) * keep;
      base.visible = keep > 0.002;
      hoops.setMatrixAt(i, matrix.makeScale(keep, Math.max(0.001, keep), keep).setPosition(nodeX(i), ROPE.y * keep, 0));
      mini.position.y = PLINTH.h * keep + 0.9 * (1 - EASES.rebote(enter)) + 0.13 * jump;
      mini.scale.setScalar(Math.max(0.001, smooth(Math.min(1, enter * 1.6)) * (1 + 0.05 * jump) * keep));
      mini.visible = enter > 0 && keep > 0.002;
    });
    hoops.instanceColor.needsUpdate = hoops.instanceMatrix.needsUpdate = true;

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
    const ruler = smooth(state.ruler ?? 0);
    tick.position.y = barTop(shown.ghost);
    tick.scale.setScalar(Math.max(0.001, ruler));
    tick.visible = ruler > 0.01;
    bars.instanceColor.needsUpdate = true;
    traces.forEach((trace, i) => {
      trace.position.x = shown.drift[i];
      trace.scale.y = Math.max(0.001, shown.kept[i]);
      trace.visible = shown.kept[i] > 0.12;           // aplastada del todo, se quedaría una raya
    });
    const peek = smooth(state.peek ?? 0);
    for (const mark of marks) { mark.scale.set(peek, peek / Math.max(0.001, mark.parent.scale.y), peek); mark.visible = peek > 0.01; }
    if (look) { look.material.opacity = peek; look.visible = peek > 0.01; }
    timeline.visible = peek > 0.01;
    timeline.scale.setScalar(Math.max(0.001, peek));
    operation.position.x = ROW.due + shownWait;
    pause.scale.x = Math.max(0.001, shownWait - ROW.block - 0.04);
    pause.visible = shownWait > ROW.block + 0.06;
    pause.position.x = ROW.due + shownWait / 2;
    ridge?.sink(smooth(state.sink ?? 0));
    write();
  }

  // Los rótulos que cambian: solo se tocan cuando cambia su texto.
  const written = {};
  function write() {
    const k = focus(studio.step);
    if (k === null) return;
    const ones = HW[bits];
    const texts = {
      mascara: bits === VALUE
        ? `<strong>Lo que usa el chip</strong><br>predecís ${hex(VALUE)}<br>y usa <b>${hex(bits)}</b>: acertáis`
        : `<strong>Lo que usa el chip</strong><br>predecís ${hex(VALUE)}<br>y usa <b class="mal">${hex(bits)}</b>`,
      unos: `<strong>Lo que usa el chip</strong><br><b>${ones}</b> ${ones === 1 ? 'uno' : 'unos'}`,
      barra: `<strong>El consumo</strong><br>sin defensa, a la raya: <b class="mal">${ones}</b><br>con ella, siempre a ${BALANCED}`,
      espera: hold > 0 ? '<strong>El chip</strong><br>la operación que fuga (<b class="mal">■</b>) llega a su hora'
        : '<strong>El chip</strong><br>espera al azar (<b class="gris">▬</b>) antes de la operación que fuga (<b class="mal">■</b>)',
      tocaba: 'le tocaba aquí',
      desfase: hold > 0 ? '<strong>Las trazas</strong><br>la fuga (<b class="mal">●</b>), siempre en el mismo instante'
        : '<strong>Las trazas</strong><br>la fuga (<b class="mal">●</b>) cae cada vez en otro instante',
      llano: hold > 0 ? '<strong>Con muchas trazas,</strong> el correcto destaca' : TEXTS.llano,
      cuenta: hold > 0 ? '<strong>Siempre la misma clave:</strong><br>las trazas se van juntando'
        : kept > 0
        ? `<strong>Trazas con esta clave: <b>${kept}</b></strong><br>hacen falta unas 100`
        : '<strong>Clave nueva:</strong><br>las de antes ya no sirven',
    };
    for (const [id, html] of Object.entries(texts)) {
      if (written[id] === html) continue;
      const card = studio.label(id);
      if (card) card.innerHTML = written[id] = html;
    }
  }

  // La vista de toda la cadena: 100 px por unidad y la franja del contenedor en su sitio del escenario, que es más alto.
  // El punto que mira la cámara baja lo que la franja queda por encima del centro (la elevación lo acorta).
  function band() {
    const stage = studio.renderer.domElement.parentElement, a = stage.getBoundingClientRect(), b = container.getBoundingClientRect();
    const k = a.height ? studio.height / a.height : 0;
    return k ? (b.top - a.top) * k + BAND.height / 2 : BAND.top + BAND.height / 2;
  }
  const EL = 14;
  function camera(n) {
    const k = wide ? null : close(n);
    if (k === null) {
      const ppu = (studio.width || 1920) / 19.2, above = ((studio.height || 1080) / 2 - band()) / ppu;
      return studio.view(v3(0, 1.668 - above / Math.cos((EL * Math.PI) / 180), 0), [19.2, 4.4], 0, EL);
    }
    const x = (nodeX(k) + nodeX(k + 1)) / 2 + CLOSE.left / CLOSE.ppu, y = CLOSE.height + CLOSE.up / CLOSE.ppu / Math.cos((EL * Math.PI) / 180);
    return studio.view(v3(x, y, 0), [(studio.width || 1920) / CLOSE.ppu, (studio.height || 1080) / CLOSE.ppu], 0, EL);
  }

  const view = studio.run({
    targets(n, before) {
      const all = n === LAST && before !== LAST;
      const weak = chosen.map((_, k) => [`weak${k}`, [Number(weakIn(n, k)), 0.8, all ? 0.18 * k : close(n) === k ? 0.5 : 0]]);
      if (close(n) !== null) solo = close(n);
      return {
        ...camera(n),
        solo: [close(n) !== null && !wide ? 1 : 0, 0.7],
        peek: [focus(n) === 2 ? 1 : 0, 0.5, focus(n) === 2 ? 0.6 : 0],
        ruler: [focus(n) === 1 ? 1 : 0, 0.5, focus(n) === 1 ? 0.6 : 0],
        sink: [focus(n) === 3 ? 1 : 0, 1.2, focus(n) === 3 && !studio.still ? HOLD + 0.3 : 0],
        ...Object.fromEntries(weak),
        rise: [1, 2.6, 0.1, 'recta'],
      };
    },
    apply,
    anchors: {
      ...Object.fromEntries(Array.from({ length: NODES }, (_, i) => [`face${i}`, v3(nodeX(i), 0.56, PLINTH.d / 2 + 0.01)])),
      ...Object.fromEntries(Array.from({ length: NODES }, (_, i) => [`low${i}`, v3(nodeX(i), 0.34, PLINTH.d / 2 + 0.01)])),
      look: () => v3(nodeX(3) + leakX, PLINTH.h + LOOK.top, LOOK.z),
      due: v3(nodeX(2) + ROW.due, ROW.y + ROW.block / 2 + 0.03, ROW.z),
    },
    intro: (n) => (n ? null : { rise: 0 }),
    changed(n, before, snap) {
      beat = 0;
      // Balancear no espera: la raya roja ya enseña cómo sería sin la defensa, y la barra subiendo a 4 parecería que gasta más.
      hold = focus(n) !== null && focus(n) !== 1 && !snap && !studio.still ? HOLD : 0;
      for (const effect of effects) effect();
    },
    animate(dt) {
      // De cerca, la miniatura de la defensa cambia cada poco, sin esperar al pulso. Renovar la clave: las trazas
      // salen de una en una y, a la tercera, la clave cambia y se pierden todas.
      const k = wide ? null : close(studio.step);
      if (k !== null && hold > 0) {
        hold -= dt;
        if (hold <= 0) { hold = 0; beat = 0; for (const effect of effects) effect(); }
      } else if (k !== null && state.rise === 1) {
        beat += dt;
        if (beat >= CLOSE.every) {
          beat = 0;
          if (k === 3) kept = kept >= TRACES.kept ? 0 : kept + 1;
          else for (let j = 0; j <= k; j++) effects[j]();
        }
      }
      if (state.rise === 1) {
        const before = clock;
        clock += dt;
        effects.forEach((effect, j) => {
          const at = Math.min(j + 1, 3) * LEG;
          if (before < at && clock >= at && !(k === 3 && j === 3)) effect();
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
      if (n !== 0) chosen.fill(false);
      wide = false;
      view.step(n);
    },
    get still() { return studio.still; },
    // Toda la cadena a la vista, sin cambiar de paso: el siguiente step() vuelve a acercarse.
    overview(duration = 0.9) {
      wide = true;
      studio.showLabels(null);
      studio.go('solo', 0, studio.still ? 0 : 0.7);
      studio.go('peek', 0, studio.still ? 0 : 0.4);
      studio.go('ruler', 0, studio.still ? 0 : 0.4);
      hold = 0;
      studio.go('sink', 0, studio.still ? 0 : 0.7);
      for (const effect of effects) effect();
      const target = camera(studio.step);
      for (const [name, value] of Object.entries(target)) studio.go(name, value, studio.still ? 0 : duration);
      studio.schedule();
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
      // El instante de la fuga: el pico más alto de la primera traza en su mitad central.
      const first = measured[0], from = Math.floor(first.length * 0.3), to = Math.ceil(first.length * 0.7);
      let at = from;
      for (let j = from; j < to; j++) if (first[j] > first[at]) at = j;
      leakX = (at / (first.length - 1) - 0.5) * TRACES.width;
      traces.forEach((trace, i) => {
        const mark = new THREE.Mesh(dot, red);
        mark.position.set(leakX, TRACES.foot + measured[i][at] * TRACES.height + 0.02, 0.07);
        mark.visible = false;
        trace.add(mark);
        marks.push(mark);
      });
      const guide = new LineGeometry();
      guide.setPositions([leakX, 0.02, LOOK.z, leakX, LOOK.top, LOOK.z]);
      look = new Line2(guide, new LineMaterial({ color: PALETA.tinta, linewidth: 0.022, worldUnits: true, dashed: true,
        dashSize: 0.09, gapSize: 0.07, transparent: true, opacity: 0, toneMapped: false }));
      look.computeLineDistances();
      look.visible = false;
      minis[3].add(look);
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
      // La cresta hundida: la fila del correcto va hacia la de un falso de en medio (el de máximo mediano).
      const { rho, columns, correct } = mountain, top = (k) => Math.max(...rho.subarray(k * columns, (k + 1) * columns));
      const falsos = Array.from({ length: 256 }, (_, k) => k).filter((k) => k !== correct).sort((a, b) => top(a) - top(b));
      const twin = falsos[falsos.length >> 1], mixed = rho.slice();
      let sunk = 0;
      ridge = {
        sink(f) {
          if (Math.abs(f - sunk) < 1e-4) return;
          sunk = f;
          for (let j = 0; j < columns; j++) {
            mixed[correct * columns + j] = rho[correct * columns + j] * (1 - f) + rho[twin * columns + j] * f;
          }
          block.paint(mixed, mountain.scale, correct, 0);
        },
      };
      block.group.scale.set(0.17, 0.36, 0.19);
      block.group.position.set(0, 0.11, -0.06);
      block.group.rotation.y = -0.32;
      minis[4].add(block.group);
      studio.ready = true;
    },
  };
}
