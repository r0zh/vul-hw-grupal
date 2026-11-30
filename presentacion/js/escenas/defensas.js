// Escena «defensas»: la montaña de |ρ(k, t)| del byte 0 en las tres versiones del AES propio, medidas con las mismas
// trazas. Un solo bloque pasa de una medida a otra y, al final, salen las tres juntas.
//
// mount(container, { static, step, separacion }) → { steps: 4, start, stop, step(n), update(datos), dispose }
//   0  sin defensa: las dos crestas del correcto se salen de lo que puede hacer el azar
//   1  orden barajado: la primera se hunde (queda su silueta) y la segunda sigue, más tarde: la franja de la S-box
//      se alarga lo que tarda de más
//   2  esperas al azar: no queda ninguna
//   3  las tres, una al lado de otra, con sus centros a options.separacion px (la distancia entre las tarjetas que
//      llevan debajo; por defecto, un tercio del contenedor)
//   update(datos)  lo que prepara js/figuras/defensas.js a partir de web/data/nano-defensas.json:
//                  { columnas, muestras: [a, b], clave, escala, desfase, base, barajado, retardos }, y en cada
//                  variante { rho: Float32Array(256 × columnas), correcto, mejorFalso, zonas }
//
// En los pasos 0, 1 y 2 el bloque es una medida. Entre uno y otro es una transición: de la base al barajado, cada
// instante va al suyo (zonas: la S-box se estira y lo de detrás se desplaza), así que la segunda cresta se desliza en
// vez de desaparecer en un sitio y salir en otro.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { clamp, createStudio, lerp, mixColor, smooth, v3 } from './estudio.js';
import { PALETA } from '../paleta.js';

const STEPS = 4;
const ROWS = 256;
const WIDTH = 11.2, DEPTH = 5.2, HEIGHT = 4.5;   // HEIGHT es la altura de `escala`
const X = WIDTH / 2, Z = DEPTH / 2;
const LIP = 0.85;                                // lo que sobresale la peana por delante, con las franjas del tiempo
const BASE = 0.3;
const GAP = 14.6;                                // entre los centros de los tres bloques del final
const SPIN = -0.3;                               // al final, los tres giran lo mismo para verse en escorzo
const CURTAIN = 0.09;                            // grosor de la fila del correcto
const TRIM = 4;                                  // columnas de los extremos en las que no se resalta esa fila
const RELIEF = 0.42;                             // cuánto pesa la pendiente en la luz: las agujas son casi verticales

const TEXTOS = {
  cresta1: '1.ª cresta: la S-box',
  cresta2: '2.ª cresta: el mismo byte, otra vez',
  azar: 'lo que puede hacer el azar',
  hundida: 'La primera, hundida en el azar',
  sigue: 'La segunda sigue ahí',
  perdido: 'El correcto, perdido entre los falsos',
  sbox: 'S-box',
  mezclas: 'más mezclas',
  tiempo: 'tiempo',
};
const LABELS = [
  { id: 'cresta1', steps: [0], anchor: 'first', side: 'izquierda', dx: -38, dy: 34, tone: 'acento' },
  { id: 'cresta2', steps: [0], anchor: 'second', side: 'derecha', dx: 34, dy: -6, tone: 'acento' },
  { id: 'hundida', steps: [1], anchor: 'ghost', side: 'izquierda', dx: -42, dy: 0, width: 250 },
  { id: 'sigue', steps: [1], anchor: 'second', side: 'derecha', dx: 40, dy: 34, tone: 'acento' },
  { id: 'perdido', steps: [2], anchor: 'lost', side: 'arriba', dx: 172, dy: -118, width: 280 },
  { id: 'azar', steps: [0, 1, 2], anchor: 'veil', side: 'derecha', dx: 14, dy: 0, width: 190, tone: 'plano', line: false },
  { id: 'sbox', steps: [0, 1], anchor: 'sbox', side: 'abajo', dx: 0, dy: 20, tone: 'plano', line: false },
  { id: 'mezclas', steps: [0, 1], anchor: 'mixes', side: 'abajo', dx: 0, dy: 20, tone: 'plano', line: false },
  { id: 'tiempo', steps: [0, 1, 2], anchor: 'time', side: 'abajo', dx: 0, dy: 20, tone: 'plano', line: false },
];
const DESCRIPTIONS = [
  'Montaña de parecidos medida sin defensa: el candidato correcto se sale del azar en dos crestas.',
  'La misma montaña con el orden barajado: la primera cresta se ha hundido en el azar y la segunda sigue, más tarde.',
  'La misma montaña con esperas al azar: ninguna cresta se sale del azar y el correcto se pierde entre los falsos.',
  'Las tres montañas, una al lado de otra: sin defensa hay dos crestas; con el orden barajado, una; con esperas al azar, ninguna.',
];

const rowZ = (k) => -Z + (DEPTH * k) / (ROWS - 1);

// Un bloque: peana, campo de agujas, la fila del correcto y el plano de lo que puede hacer el azar. La escena «cadena»
// lo usa en pequeño.
export function makeBlock(columns, materials) {
  const group = new THREE.Group();
  const xs = Float32Array.from({ length: columns }, (_, j) => -X + (WIDTH * j) / (columns - 1));
  const base = new THREE.Mesh(new RoundedBoxGeometry(WIDTH + 0.6, BASE, DEPTH + LIP + 0.35, 4, 0.1), materials.base);
  base.position.set(0, -BASE / 2, LIP / 2);

  const count = columns * ROWS;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const indices = new Uint32Array((columns - 1) * (ROWS - 1) * 6);
  let n = 0;
  for (let k = 0; k < ROWS; k++) for (let j = 0; j < columns; j++) {
    const i = k * columns + j;
    positions[i * 3] = xs[j];
    positions[i * 3 + 2] = rowZ(k);
    if (j === columns - 1 || k === ROWS - 1) continue;
    indices.set([i, i + columns, i + 1, i + 1, i + columns, i + columns + 1], n);
    n += 6;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  for (const [name, array] of [['position', positions], ['normal', normals], ['color', colors]]) {
    geometry.setAttribute(name, new THREE.BufferAttribute(array, 3).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.boundingSphere = new THREE.Sphere(v3(0, HEIGHT / 2, 0), Math.hypot(X, HEIGHT, Z));
  const field = new THREE.Mesh(geometry, materials.field);

  // La fila del correcto, con cuerpo: caras de delante y de detrás, y un cordón redondo por encima.
  const wall = new Float32Array(columns * 4 * 3), wallNormals = new Float32Array(columns * 4 * 3), wallIndices = [];
  for (let j = 0; j < columns; j++) {
    for (let side = 0; side < 2; side++) for (let top = 0; top < 2; top++) {
      const p = ((side * 2 + top) * columns + j) * 3;
      wall[p] = xs[j];
      wallNormals[p + 2] = side ? -1 : 1;
    }
    if (j === columns - 1) continue;
    for (let side = 0; side < 2; side++) {
      const a = side * 2 * columns + j, b = a + columns;
      wallIndices.push(...(side ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, b, a + 1, b + 1]));
    }
  }
  const wallGeometry = new THREE.BufferGeometry();
  wallGeometry.setIndex(wallIndices);
  wallGeometry.setAttribute('position', new THREE.BufferAttribute(wall, 3).setUsage(THREE.DynamicDrawUsage));
  wallGeometry.setAttribute('normal', new THREE.BufferAttribute(wallNormals, 3));
  const curtain = new THREE.Mesh(wallGeometry, materials.correct);
  const cordGeometry = new LineGeometry();
  cordGeometry.setPositions(new Float32Array(columns * 3));
  const cord = new Line2(cordGeometry, materials.cord);
  for (const object of [field, curtain, cord]) object.frustumCulled = false;

  const veil = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH + 0.3, DEPTH + 0.3), materials.veil);
  veil.rotation.x = -Math.PI / 2;
  const rim = new THREE.Group();
  const rod = (w, d, x, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.032, d), materials.rim);
    mesh.position.set(x, 0, z);
    rim.add(mesh);
  };
  for (const side of [-1, 1]) {
    rod(WIDTH + 0.332, 0.032, 0, side * (Z + 0.15));
    rod(0.032, DEPTH + 0.3, side * (X + 0.15), 0);
  }
  group.add(base, field, curtain, cord, veil, rim);
  for (const mesh of [base, field, curtain]) mesh.castShadow = true;
  base.receiveShadow = true;

  // Pinta las alturas (|ρ| entre 0 y `scale`) y pone el plano a la altura `chance`.
  function paint(heights, scale, key, chance) {
    const unit = HEIGHT / scale, dx = (2 * WIDTH) / (columns - 1), dz = (2 * DEPTH) / (ROWS - 1);
    const { low, high } = materials;
    for (let k = 0; k < ROWS; k++) {
      const row = k * columns, back = k ? row - columns : row, front = k < ROWS - 1 ? row + columns : row;
      for (let j = 0; j < columns; j++) {
        const i = row + j, p = i * 3, h = heights[i];
        positions[p + 1] = h * unit;
        const nx = ((heights[j ? i - 1 : i] - heights[j < columns - 1 ? i + 1 : i]) * unit * RELIEF) / dx;
        const nz = ((heights[back + j] - heights[front + j]) * unit * RELIEF) / dz;
        const length = 1 / Math.sqrt(1 + nx * nx + nz * nz);
        normals[p] = nx * length;
        normals[p + 1] = length;
        normals[p + 2] = nz * length;
        // Más oscuro al pie y más claro en la punta: es la oclusión que tendría un campo de agujas.
        const t = smooth(Math.min(1, h / 0.11));
        colors[p] = low.r + (high.r - low.r) * t;
        colors[p + 1] = low.g + (high.g - low.g) * t;
        colors[p + 2] = low.b + (high.b - low.b) * t;
      }
    }
    for (const name of ['position', 'normal', 'color']) geometry.attributes[name].needsUpdate = true;
    const z = rowZ(key), line = new Float32Array(columns * 3);
    for (let j = 0; j < columns; j++) {
      const at = clamp(j, TRIM, columns - 1 - TRIM), h = heights[key * columns + at] * unit;   // sin asomar por los costados
      for (let side = 0; side < 2; side++) for (let top = 0; top < 2; top++) {
        const p = ((side * 2 + top) * columns + j) * 3;
        wall[p] = xs[at];
        wall[p + 1] = top ? h : 0;
        wall[p + 2] = z + (side ? -CURTAIN : CURTAIN) / 2;
      }
      line.set([xs[at], h, z], j * 3);
    }
    wallGeometry.attributes.position.needsUpdate = true;
    cordGeometry.setPositions(line);
    veil.position.y = chance * unit;
    rim.position.y = chance * unit;
  }
  return { group, paint };
}

// La silueta de una cresta que ya no está: una línea de puntos hasta su altura, con un aro en la punta.
function makeGhost(material, ringMaterial) {
  const group = new THREE.Group();
  const geometry = new LineGeometry();
  geometry.setPositions([0, 0, 0, 0, 1, 0]);
  const line = new Line2(geometry, material);
  line.computeLineDistances();
  line.frustumCulled = false;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 10, 32), ringMaterial);
  group.add(line, ring);
  return {
    group,
    place(x, height, z) {
      geometry.setPositions([0, 0, 0, 0, height - 0.13, 0]);
      line.computeLineDistances();
      ring.position.y = height;
      group.position.set(x, 0, z);
    },
  };
}

export function mount(container, options = {}) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    clip: [4, 260],
    light: { position: [-9, 20, 13], target: [0, 0, 0], size: 11, radius: 3 },
    labels: LABELS,
    texts: TEXTOS,
    drag: { az: 38, el: [4, 62], steps: [0, 1, 2] },
  });
  const { scene, state, key, floor } = studio;
  studio.ready = false;
  floor.position.y = -BASE;
  floor.material.opacity = 0.16;

  const materials = {
    base: new THREE.MeshStandardMaterial({ color: PALETA.superficie, roughness: 0.55 }),
    field: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }),
    correct: new THREE.MeshStandardMaterial({ color: PALETA.acento, roughness: 0.4, side: THREE.DoubleSide }),
    cord: new LineMaterial({ color: PALETA.acento, linewidth: 0.13, worldUnits: true, toneMapped: false }),
    veil: new THREE.MeshBasicMaterial({ color: PALETA.superficie, transparent: true, opacity: 0.42, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false }),
    rim: new THREE.MeshBasicMaterial({ color: PALETA.tenue, toneMapped: false }),
    low: new THREE.Color(0x5c5c66),
    high: new THREE.Color(0xd4d4dc),
  };
  const band = (color) => new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.42),
    new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false }));
  const bands = { sbox: band(mixColor(PALETA.acento, PALETA.superficie, 0.2)), mixes: band(0xa9a9b2) };
  const ghostLine = new LineMaterial({ color: PALETA.acento, linewidth: 0.05, worldUnits: true, dashed: true, dashSize: 0.16,
    gapSize: 0.13, transparent: true, toneMapped: false });
  const ghostRing = new THREE.MeshBasicMaterial({ color: PALETA.acento, transparent: true, toneMapped: false });
  const ghosts = [makeGhost(ghostLine, ghostRing), makeGhost(ghostLine.clone(), ghostRing.clone())];
  scene.add(...Object.values(bands), ...ghosts.map((g) => g.group));

  let data = null, hero = null, others = [], painted = '';
  const current = { first: v3(0, HEIGHT, 0), second: v3(0, HEIGHT, 0), ghost: v3(0, HEIGHT, 0), lost: v3(0, 0, 0),
    veil: v3(X, 1, 0), sbox: v3(0, 0, Z), mixes: v3(0, 0, Z), time: v3(X, 0, Z) };
  const xOf = (sample) => -X + (WIDTH * (sample - data.muestras[0])) / (data.muestras[1] - 1 - data.muestras[0]);

  // Alturas entre la base (warp = 0) y el barajado (warp = 1), y de ahí a los retardos (lost = 1). Con los dos a 0 o
  // a 1 son exactamente las medidas.
  let mixed = null;
  function blend(warp, lost) {
    const { columnas: C, muestras: [from], base, barajado, retardos, desfase } = data;
    const per = (data.muestras[1] - from) / C;
    mixed ??= new Float32Array(ROWS * C);
    const [start, border] = base.zonas.sbox, moved = border + desfase * warp;
    const amount = smooth(warp);
    const columnOf = (sample) => {
      let j = (sample - from) / per;
      if (j > C - 1) j = 2 * (C - 1) - j;      // fuera de la ventana, reflejado: solo se ve a mitad de la transición
      return Math.max(0, Math.min(C - 1, j));
    };
    const a = new Float32Array(C), b = new Float32Array(C);
    for (let j = 0; j < C; j++) {
      const t = from + j * per;
      if (t <= start) { a[j] = b[j] = j; continue; }
      if (t <= moved) {
        const f = (t - start) / (moved - start);
        a[j] = columnOf(start + f * (border - start));
        b[j] = columnOf(start + f * (border + desfase - start));
      } else {
        a[j] = columnOf(border + t - moved);
        b[j] = columnOf(border + desfase + t - moved);
      }
    }
    const read = (rho, row, at) => {
      const j = Math.floor(at), f = at - j;
      return f ? rho[row + j] * (1 - f) + rho[row + Math.min(j + 1, C - 1)] * f : rho[row + j];
    };
    for (let k = 0; k < ROWS; k++) for (let j = 0, row = k * C; j < C; j++) {
      let h = amount < 1 ? read(base.rho, row, a[j]) * (1 - amount) : 0;
      if (amount > 0) h += read(barajado.rho, row, b[j]) * amount;
      mixed[row + j] = lost > 0 ? h * (1 - lost) + retardos.rho[row + j] * lost : h;
    }
    return mixed;
  }

  function apply() {
    if (!data) return;
    const unit = HEIGHT / data.escala, z = rowZ(data.clave), { base, barajado, retardos, desfase } = data;
    const { warp, lost, rise } = state;
    const chance = lerp(lerp(base.mejorFalso, barajado.mejorFalso, smooth(warp)), retardos.mejorFalso, lost);
    const now = `${warp.toFixed(4)}:${lost.toFixed(4)}`;
    if (now !== painted) {
      painted = now;
      hero.paint(blend(warp, lost), data.escala, data.clave, chance);
    }
    hero.group.scale.y = Math.max(0.001, rise);
    hero.group.rotation.y = state.spin;
    others.forEach((block, i) => {
      const shown = state[`block${i}`];
      block.group.visible = shown > 0.005;
      block.group.scale.setScalar(Math.max(0.001, shown));
      block.group.rotation.y = state.spin;
    });
    // Las franjas del tiempo: la de la S-box se alarga con el barajado y empuja a la otra.
    const [start, border] = base.zonas.sbox, end = base.zonas.mezclas[1];
    const spans = { sbox: [start, border + desfase * warp], mixes: [border + desfase * warp, end + desfase * warp] };
    for (const [name, [s, e]] of Object.entries(spans)) {
      const x0 = xOf(s) + 0.03, x1 = xOf(e) - 0.03, band = bands[name];
      band.scale.x = x1 - x0;
      band.position.set((x0 + x1) / 2, 0.02, Z + 0.55);
      band.material.opacity = state.bands;
      band.visible = state.bands > 0.01;
      current[name].set((x0 + x1) / 2, -BASE / 2, Z + LIP);
    }
    current.time.set(X - 0.3, -BASE / 2, Z + LIP);
    // Las crestas de verdad y las siluetas de las que se hunden.
    const [c1, c2] = base.zonas.crestas;
    const second = lerp(base.cresta2, barajado.correcto, smooth(warp));
    current.first.set(xOf(c1), base.correcto * unit, z);
    current.second.set(xOf(c2 + desfase * warp), lerp(second, 0, lost) * unit + 0.05, z);
    current.ghost.set(xOf(c1), base.correcto * unit * 0.66, z);
    current.lost.set(xOf(retardos.muestra), retardos.correcto * unit, z);
    current.veil.set(X + 0.15, chance * unit, Z * 0.2);
    ghosts[0].place(xOf(c1), base.correcto * unit, z);
    ghosts[1].place(xOf(barajado.muestra), barajado.correcto * unit, z);
    ghosts.forEach(({ group }, i) => {
      const shown = state[`ghost${i}`];
      group.visible = shown > 0.01;
      for (const { material } of group.children) material.opacity = shown;
    });
    // La luz sigue a la cámara y su sombra cubre lo que se ve.
    key.target.position.set(state.x, 0, 0);
    key.position.set(state.x - 9, 20, 13);
    const cover = state.cover;
    if (key.shadow.camera.right !== cover) {
      Object.assign(key.shadow.camera, { left: -cover, right: cover, top: 11, bottom: -11 });
      key.shadow.camera.updateProjectionMatrix();
    }
  }

  function targets(n) {
    const solo = n < 3;
    const across = GAP * (studio.width ? studio.width / (Number(options.separacion) || studio.width / 3) : 3);
    const poses = [
      studio.view(v3(0.2, 1.5, 0.4), [14.6, 7.8], 14, 17),
      studio.view(v3(0, 1.55, 0.4), [14.6, 7.4], 6, 14),
      studio.view(v3(-0.2, 1.5, 0.4), [14.6, 7.7], -9, 20),
      studio.view(v3(-GAP, 2.9, 0.4), [across, 10], 0, 27, 9),
    ];
    const flight = [1.2, 0, 'suave'];
    return {
      ...Object.fromEntries(Object.entries(poses[n]).map(([name, value]) => [name, [value, ...flight]])),
      warp: [Number(n >= 1), 1.5, n >= 1 ? 0.1 : 0],
      lost: [Number(n >= 2), 1.1, n >= 2 ? 0.15 : 0],
      bands: [Number(n < 2), 0.5],
      ghost0: [Number(n === 1 || n === 2), 0.5, n === 1 ? 1 : 0],
      ghost1: [Number(n === 2), 0.5, n === 2 ? 0.8 : 0],
      block0: [Number(!solo), 0.7, solo ? 0 : 0.45, solo ? 'suave' : 'rebote'],
      block1: [Number(!solo), 0.7, solo ? 0 : 0.25, solo ? 'suave' : 'rebote'],
      spin: [solo ? 0 : SPIN, 1.2],
      cover: [solo ? 9 : 24, 1.2],
      rise: [1, 1, 0.15, 'salida'],
    };
  }

  const scenes = studio.run({
    targets,
    apply,
    anchors: Object.fromEntries(Object.keys(current).map((name) => [name, () => current[name]])),
    intro: () => ({ rise: 0.02 }),
    describe: (n) => DESCRIPTIONS[n],
  });

  return {
    ...scenes,
    update(next) {
      if (!next) return;
      data = next;
      painted = '';
      mixed = null;
      for (const block of [hero, ...others]) if (block) scene.remove(block.group);
      hero = makeBlock(data.columnas, materials);
      others = [data.base, data.barajado].map((variant, i) => {
        const block = makeBlock(data.columnas, materials);
        block.group.position.x = -GAP * (2 - i);
        block.paint(variant.rho, data.escala, data.clave, variant.mejorFalso);
        return block;
      });
      scene.add(hero.group, ...others.map((block) => block.group));
      studio.ready = true;
    },
  };
}
