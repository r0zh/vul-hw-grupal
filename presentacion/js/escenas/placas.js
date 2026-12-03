// Escena «placas»: el cierre con nuestra propia placa, sin comparaciones. La CW1101 de la portada, con la corriente de
// la víctima en azul por el camino de la medida (el de la placa, esquemático) y, encima, su clave: un cuadro de 16
// casillas, como los de «¿Cuántas trazas hicieron falta?».
//
// mount(container, { static, step }) → { steps: 4, start, stop, step(n), dispose }
//   0  la placa, con la corriente en marcha y la clave en gris
//   1  las casillas se ponen verdes una a una, con los bytes de la clave de laboratorio
//   2  la cámara se aleja: hay más placas iguales, cada una con su clave, y solo ha caído la nuestra
//   3  con la misma clave en todas, caen las demás
//
// Las demás placas son copias de la misma (clone(): comparten geometrías y materiales). Es una ilustración: lo medido
// es que la clave sale; cuántos aparatos comparten clave depende del fabricante.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, createStudio, lerp, part, smooth, v3 } from './estudio.js';
import { buildBoardModel, signalPath } from './placa.js';
import { PALETA } from '../paleta.js';

const STEPS = 4;
const KEY = [0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6, 0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f, 0x3c];
const BYTES = KEY.length;
// La placa, en mm: 30 de ancho y 61,1 de largo hacia −z, con la esquina en el origen.
const BOARD = { w: 30, l: 61.1 };
const CENTER = v3(BOARD.w / 2, 0, -BOARD.l / 2);
// El cuadro de la clave: 4 × 4 casillas, de pie detrás de la víctima (el extremo −z), como un cartel.
const CELL = 5.4, GAP = 1.1, LIFT = 2.5, BEHIND = 7, TILT = -0.08;
const GRID = 4 * CELL + 3 * GAP;
// Las demás placas, en fila con la nuestra y por orden de distancia a ella.
const SPACING = { x: 46, z: 0 };
const OTHERS = [[-1, 0], [1, 0], [-2, 0], [2, 0], [-3, 0], [3, 0]];

const TEXTOS = { corriente: 'La corriente de la víctima', nuestra: 'La nuestra' };
const LABELS = [
  { id: 'corriente', steps: [0], anchor: 'chip', side: 'derecha', dx: 70, dy: 70, width: 260 },
  { id: 'nuestra', steps: [2, 3], anchor: 'clave', side: 'arriba', dy: -10, tone: 'plano', line: false },
];
const DESCRIPTIONS = [
  'La placa ChipWhisperer-Nano, con la corriente del chip en azul y, encima, un cuadro de 16 casillas grises: su clave.',
  'Las 16 casillas de la clave, en verde y con su byte: la clave ha salido de la corriente, byte a byte.',
  'Nuestra placa entre otras iguales, cada una con su clave en gris: solo ha caído la nuestra.',
  'Todas las placas con la clave en verde: compartían la misma clave.',
];
const CLOSE = v3(-24, 3, -16), FAR = v3(CENTER.x, 22, -40);
const hex = (b) => b.toString(16).padStart(2, '0');

// Los bytes, en blanco sobre la casilla verde: una textura del cuadro entero, que se rehace cuando sale uno.
function drawBytes(canvas, shown) {
  const g = canvas.getContext('2d'), size = canvas.width, cell = size * (CELL / GRID), gap = size * (GAP / GRID);
  g.clearRect(0, 0, size, size);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `650 ${cell * 0.42}px Inter, system-ui, sans-serif`;
  for (let b = 0; b < shown; b++) {
    const col = b % 4, row = Math.floor(b / 4);
    g.fillText(hex(KEY[b]), col * (cell + gap) + cell / 2, row * (cell + gap) + cell / 2 + cell * 0.03);
  }
}

export function mount(container, options = {}) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    fov: 22,
    clip: [10, 2000],
    light: { position: [-60, 160, 90], target: [15, 0, -30], size: 70, radius: 6 },
    labels: LABELS,
    texts: TEXTOS,
    drag: { az: 26, el: [12, 60], steps: [0, 1] },
  });
  const { scene, state, key, floor } = studio;
  floor.material.opacity = 0.2;

  // Nuestra placa y sus copias. Todas dan sombra.
  const mold = buildBoardModel();
  mold.traverse((mesh) => { if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
  const places = [[0, 0], ...OTHERS].map(([i, j]) => v3(i * SPACING.x, 0, j * SPACING.z));
  const boards = places.map((at, i) => {
    const board = i ? mold.clone() : mold;
    board.position.copy(at);
    scene.add(board);
    return board;
  });

  // La corriente: el camino de la medida de la portada (víctima → shunt → ADC), solo en la nuestra.
  const signal = signalPath();
  scene.add(signal.group);
  let travel = 0;

  // Las claves: 16 casillas por placa, con su color en cada instancia.
  const cells = new THREE.InstancedMesh(new RoundedBoxGeometry(CELL, CELL, 0.9, 3, 0.6),
    new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }), places.length * BYTES);
  cells.castShadow = true;
  cells.frustumCulled = false;
  scene.add(cells);
  const frame = new THREE.Object3D(), cell = new THREE.Object3D();
  frame.add(cell);
  const grey = new THREE.Color(0xc9ced8), green = new THREE.Color(PALETA.okVivo), tint = new THREE.Color();

  // Los bytes de la nuestra, en una lámina justo delante de sus casillas.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const bytesMap = new THREE.CanvasTexture(canvas);
  bytesMap.colorSpace = THREE.SRGBColorSpace;
  bytesMap.anisotropy = 8;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(GRID, GRID),
    new THREE.MeshBasicMaterial({ map: bytesMap, transparent: true, depthWrite: false, toneMapped: false }));
  scene.add(sheet);
  let drawn = -1;
  const redraw = (shown) => { if (shown !== drawn) { drawn = shown; drawBytes(canvas, shown); bytesMap.needsUpdate = true; } };
  document.fonts?.load('650 64px Inter').then(() => { drawn = -1; studio.schedule(); }, () => {});

  // Dónde va el cuadro de la placa i: centrado sobre ella, de cara a la cámara de los pasos de cerca.
  function placeFrame(at, scale) {
    frame.position.set(at.x + CENTER.x, LIFT + GRID / 2, at.z - BOARD.l - BEHIND);
    frame.rotation.set(TILT, degToRadians(state.face), 0, 'YXZ');
    frame.scale.setScalar(Math.max(0.001, scale));
    frame.updateMatrixWorld(true);
  }
  const degToRadians = (d) => (d * Math.PI) / 180;

  function apply() {
    const { found, crowd, same } = state;
    places.forEach((at, i) => {
      const main = i === 0;
      const grown = main ? 1 : smooth(part(crowd, (i - 1) * 0.08, (i - 1) * 0.08 + 0.45));
      boards[i].visible = grown > 0.002;
      boards[i].scale.setScalar(Math.max(0.001, grown));
      boards[i].position.set(at.x + CENTER.x * (1 - grown), 0, at.z + CENTER.z * (1 - grown));
      const lit = main ? found : part(same, (i - 1) * 0.08, (i - 1) * 0.08 + 0.3) * BYTES;
      placeFrame(at, grown);
      for (let b = 0; b < BYTES; b++) {
        const col = b % 4, row = Math.floor(b / 4);
        cell.position.set((col - 1.5) * (CELL + GAP), (1.5 - row) * (CELL + GAP), 0);
        cell.updateMatrixWorld(true);
        cells.setMatrixAt(i * BYTES + b, cell.matrixWorld);
        cells.setColorAt(i * BYTES + b, tint.lerpColors(grey, green, clamp(lit - b, 0, 1)));
      }
      if (main) {
        sheet.position.copy(frame.position);
        sheet.quaternion.copy(frame.quaternion);
        sheet.translateZ(0.5);
      }
    });
    cells.instanceMatrix.needsUpdate = true;
    cells.instanceColor.needsUpdate = true;
    redraw(clamp(Math.floor(found + 0.35), 0, BYTES));
    signal.opacity(state.flow);
    signal.material.resolution.set(studio.width || 1, studio.height || 1);
    const cover = state.cover;
    if (key.shadow.camera.right !== cover) {
      Object.assign(key.shadow.camera, { left: -cover, right: cover, top: cover, bottom: -cover });
      key.shadow.camera.updateProjectionMatrix();
    }
  }

  function targets(n) {
    const near = n < 2;
    // De cerca, la placa a la derecha (la frase va a la izquierda); de lejos, la fila entera.
    const poses = [
      studio.view(CLOSE, [160, 74], 30, 36),
      studio.view(CLOSE, [160, 74], 30, 36),
      studio.view(FAR, [440, 120], 0, 30),
      studio.view(FAR, [440, 120], 0, 30),
    ];
    return {
      ...Object.fromEntries(Object.entries(poses[n]).map(([name, value]) => [name, [value, n ? 1.6 : 1.1]])),
      face: [near ? 30 : 0, n ? 1.6 : 1.1],
      found: n ? [BYTES, 2.8, 0.2, 'recta'] : [0, 0.6],
      flow: [Number(n < 2), 0.6, n === 1 ? 3.1 : 0],
      crowd: [Number(!near), near ? 0.5 : 1.5, near ? 0 : 0.3, near ? 'suave' : 'salida'],
      same: [Number(n === 3), n === 3 ? 2.4 : 0.7, n === 3 ? 0.3 : 0, n === 3 ? 'recta' : 'suave'],
      cover: [near ? 70 : 170, 1],
    };
  }

  return studio.run({
    targets,
    apply,
    anchors: { chip: () => v3(16.8, 2.5, -54.2), clave: () => v3(CENTER.x, LIFT + GRID + 1, -BOARD.l - BEHIND) },
    animate(dt) {
      if (state.flow <= 0.01) return false;
      travel += 22 * dt;
      signal.move(travel);
      return true;
    },
    // Al entrar, la clave empieza en gris y la corriente se enciende.
    intro: (n) => (n ? null : { flow: 0 }),
    describe: (n) => DESCRIPTIONS[n],
  });
}
