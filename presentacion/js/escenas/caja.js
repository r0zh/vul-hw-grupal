// Escena «caja»: la comparación del cierre. AES es una buena caja fuerte: nadie la revienta, le ponen un estetoscopio
// y la escuchan. Es una ilustración, no una medida.
//
// mount(container, { static, step }) → { steps: 4, start, stop, step(n), dispose }
//   0  la caja cerrada, con el estetoscopio en la puerta
//   1  el dial, de 00 a FF, se para en cada byte de la clave de laboratorio; con cada uno se enciende una luz y, con
//      las 16, la puerta se abre sin un rasguño
//   2  la cámara se aleja: hay más cajas y solo se ha abierto la que se escuchaba
//   3  con la misma clave en todas, se encienden y se abren las demás
//
// Las nueve cajas son copias de un molde (replicate, en estudio.js). El tubo del estetoscopio va en azul, como la
// medida en las demás escenas, y las luces en verde, como los bytes recuperados.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, createStudio, lerp, mixColor, part, replicate, smooth, v3 } from './estudio.js';
import { PALETA } from '../paleta.js';

const STEPS = 4;
const KEY = [0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6, 0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f, 0x3c];
const BYTES = KEY.length;
const TURN = 2 * Math.PI;

// La caja, en sus ejes: el frente en z = 0 y el suelo en y = 0.
const FEET = 0.36;
const BODY = { w: 6.4, h: 6.9, depth: 4.7, bevel: 0.14 };
const HOLE = { w: 5, h: 5.15, y: 0.62 };
const DOOR = { w: 4.62, h: 4.78, thick: 0.4, bevel: 0.07 };
const HINGE = v3(-DOOR.w / 2, FEET + HOLE.y + HOLE.h / 2 - DOOR.h / 2, -0.3);   // el eje, abajo
const DIAL = { x: 1.72, y: 2.3, r: 1.02 };
const WHEEL = { x: 3.72, y: 1.55 };
const LIGHTS = { y: FEET + 6.28, step: 0.302 };
const YAW = -0.3;                                     // con las nueve, todas en escorzo y la fila recta
const OPEN = -1.95;                                   // radianes: la puerta abierta del todo
const LISTEN = v3(HINGE.x + 3.3, HINGE.y + 3.75, 0.32);   // dónde se apoya la campana del estetoscopio

// Las demás cajas, por orden de distancia a la del centro.
const OTHERS = [[-12, 0], [12, 0], [-6, -12], [6, -12], [-18, -12], [18, -12], [-24, 0], [24, 0]];

const TEXTOS = { escucha: 'El estetoscopio: medir la corriente' };
const LABELS = [
  { id: 'escucha', steps: [0], anchor: 'fork', side: 'derecha', dx: 52, dy: 92, width: 270 },
];
const DESCRIPTIONS = [
  'Una caja fuerte cerrada con un estetoscopio apoyado en la puerta: nadie la revienta, la escuchan.',
  'La caja fuerte abierta sin un rasguño, con las 16 luces encendidas, una por cada byte de la clave.',
  'La caja abierta entre otras ocho cajas cerradas: solo se abre la que se escucha.',
  'Las nueve cajas abiertas y con sus luces encendidas: todas compartían la misma clave.',
];

function roundedRect(path, x, y, w, h, r) {
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - r);
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(x + r, y + h);
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + r);
  path.absarc(x + r, y + r, r, Math.PI, 1.5 * Math.PI, false);
  return path;
}

const disc = (r, h, segments = 48) => new THREE.CylinderGeometry(r, r, h, segments).rotateX(Math.PI / 2);

// La cara del dial: 256 posiciones, con una marca larga y su número cada 16.
function drawDial(canvas) {
  const size = canvas.width, c = size / 2, g = canvas.getContext('2d');
  g.fillStyle = '#2b3240';
  g.fillRect(0, 0, size, size);
  g.translate(c, c);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const major = i % 4 === 0;
    g.save();
    // Crece en el sentido del reloj: al girar el dial al revés, cada número pasa por la marca de arriba.
    g.rotate((i / 64) * TURN);
    g.strokeStyle = major ? '#ffffff' : '#9aa3b4';
    g.lineWidth = size * (major ? 0.0125 : 0.006);
    g.beginPath();
    g.moveTo(0, -c * 0.95);
    g.lineTo(0, -c * (major ? 0.83 : 0.88));
    g.stroke();
    if (major) {
      g.fillStyle = '#ffffff';
      g.font = `600 ${size * 0.062}px Inter, system-ui, sans-serif`;
      g.fillText((i * 4).toString(16).toUpperCase().padStart(2, '0'), 0, -c * 0.71);
    }
    g.restore();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// El molde: una caja con su puerta, su dial y su volante. Todo lo que se repite.
function buildSafe(mat) {
  const safe = new THREE.Group(), door = new THREE.Group(), dial = new THREE.Group(), wheel = new THREE.Group();
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = material !== mat.inside;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  // El cuerpo: un marco extruido, con su fondo, un interior claro y una balda.
  const shape = roundedRect(new THREE.Shape(), -BODY.w / 2, 0, BODY.w, BODY.h, 0.55);
  shape.holes.push(roundedRect(new THREE.Path(), -HOLE.w / 2, HOLE.y, HOLE.w, HOLE.h, 0.28));
  const shell = new THREE.ExtrudeGeometry(shape, { depth: BODY.depth, bevelThickness: BODY.bevel, bevelSize: BODY.bevel, bevelSegments: 4, curveSegments: 10 });
  add(safe, shell, mat.paint, 0, FEET, -BODY.depth - BODY.bevel);
  add(safe, new RoundedBoxGeometry(BODY.w - 0.3, BODY.h - 0.3, 0.3, 2, 0.1), mat.paint, 0, FEET + BODY.h / 2, -BODY.depth - 0.1);
  const middle = FEET + HOLE.y + HOLE.h / 2;
  add(safe, new THREE.BoxGeometry(HOLE.w - 0.24, HOLE.h - 0.24, BODY.depth - 0.5), mat.inside, 0, middle, -BODY.depth / 2 - 0.25);
  add(safe, new THREE.BoxGeometry(HOLE.w - 0.3, 0.12, BODY.depth - 0.9), mat.shelf, 0, middle - 0.1, -BODY.depth / 2 - 0.4);
  for (const x of [-2.3, 2.3]) for (const z of [-0.7, -4.1]) add(safe, new THREE.CylinderGeometry(0.34, 0.4, FEET + 0.1, 24), mat.dark, x, FEET / 2, z);
  // Dentro, lo que guarda la clave: unos lingotes, más estrechos por arriba.
  const bar = new THREE.CylinderGeometry(0.56, 0.74, 0.46, 4, 1).rotateY(Math.PI / 4).scale(1.45, 1, 0.72);
  const floorY = FEET + HOLE.y + 0.35, shelfY = middle + 0.19;
  for (const [x, y] of [[-0.95, floorY], [0.75, floorY], [-0.1, floorY + 0.46], [-0.85, shelfY], [0.9, shelfY]]) add(safe, bar, mat.gold, x, y, -1.75);
  // Bisagras, en el marco, y la regleta de las luces.
  for (const y of [0.75, DOOR.h - 0.75]) add(safe, new THREE.CylinderGeometry(0.17, 0.17, 0.86, 24), mat.chrome, HINGE.x - 0.09, HINGE.y + y, 0.13);
  add(safe, new RoundedBoxGeometry(BYTES * LIGHTS.step + 0.24, 0.56, 0.12, 3, 0.05), mat.dark, 0, LIGHTS.y, 0.02);

  // La puerta gira sobre el borde izquierdo.
  door.position.copy(HINGE);
  const leaf = new THREE.ExtrudeGeometry(roundedRect(new THREE.Shape(), 0.04, 0, DOOR.w - 0.08, DOOR.h, 0.24),
    { depth: DOOR.thick, bevelThickness: DOOR.bevel, bevelSize: DOOR.bevel * 0.6, bevelSegments: 3, curveSegments: 8 });
  add(door, leaf, mat.door, 0, 0, 0);
  const front = DOOR.thick + DOOR.bevel;
  add(door, new RoundedBoxGeometry(DOOR.w - 0.62, DOOR.h - 0.62, 0.1, 3, 0.05), mat.panel, DOOR.w / 2, DOOR.h / 2, front);
  add(door, new RoundedBoxGeometry(DOOR.w - 0.7, DOOR.h - 0.7, 0.12, 3, 0.05), mat.shelf, DOOR.w / 2, DOOR.h / 2, -0.08);
  for (const y of [1.15, DOOR.h / 2, DOOR.h - 1.15]) {
    add(door, new THREE.CylinderGeometry(0.15, 0.15, 0.95, 20).rotateZ(Math.PI / 2), mat.chrome, DOOR.w - 0.22, y, 0.2);
  }
  // El dial, con su marca fija arriba.
  dial.position.set(DIAL.x, DIAL.y, front + 0.05);
  const bezel = new THREE.Group();
  bezel.position.copy(dial.position);
  add(bezel, disc(DIAL.r + 0.16, 0.14), mat.chrome, 0, 0, 0.06);
  const mark = new THREE.Shape([new THREE.Vector2(-0.15, 0.24), new THREE.Vector2(0.15, 0.24), new THREE.Vector2(0, 0)]);
  add(bezel, new THREE.ExtrudeGeometry(mark, { depth: 0.06, bevelEnabled: false }), mat.mark, 0, DIAL.r + 0.1, 0.06);
  add(dial, disc(DIAL.r, 0.26), mat.dark, 0, 0, 0.12);
  add(dial, new THREE.CircleGeometry(DIAL.r - 0.02, 64), mat.dialFace, 0, 0, 0.252);
  add(dial, new THREE.CylinderGeometry(0.3, 0.38, 0.4, 28).rotateX(Math.PI / 2), mat.chrome, 0, 0, 0.44);
  add(dial, new RoundedBoxGeometry(0.12, 0.5, 0.16, 2, 0.05), mat.chrome, 0, 0, 0.66);
  // El volante, de tres brazos.
  wheel.position.set(WHEEL.x, WHEEL.y, front);
  add(wheel, disc(0.24, 0.5), mat.chrome, 0, 0, 0.25);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * TURN) / 3;
    add(arm, new THREE.CylinderGeometry(0.06, 0.06, 0.66, 14), mat.chrome, 0, 0.38, 0.42);
    add(arm, new THREE.SphereGeometry(0.13, 20, 14), mat.chrome, 0, 0.76, 0.42);
    wheel.add(arm);
  }
  door.add(bezel, dial, wheel);
  safe.add(door);
  return { safe, door, dial, wheel };
}

// El estetoscopio: la campana en la puerta, el tubo y los auriculares, al aire, como si alguien lo llevara puesto.
function buildStethoscope(mat) {
  const group = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const { x, y, z } = LISTEN;
  add(disc(0.6, 0.16), mat.chrome, x, y, z + 0.08);
  add(new THREE.TorusGeometry(0.6, 0.06, 14, 48), mat.dark, x, y, z + 0.05);
  add(disc(0.34, 0.26), mat.chrome, x, y, z + 0.28);
  const start = v3(x + 0.34, y + 0.05, z + 0.3), fork = v3(5.55, 3.7, 0.9);
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.42, 16).rotateZ(Math.PI / 2), mat.chrome, start.x + 0.1, start.y, start.z);
  const path = new THREE.CatmullRomCurve3([start, v3(x + 0.8, y + 0.02, z + 0.36), v3(x + 1.5, y - 0.75, z + 0.65),
    v3(x + 2.15, y - 2.5, z + 0.95), v3(4.75, 1.35, 1.05), v3(5.42, 2.05, 0.98), fork.clone().add(v3(0, -0.6, 0.02)), fork]);
  add(new THREE.TubeGeometry(path, 120, 0.125, 16), mat.tube);
  add(new RoundedBoxGeometry(0.34, 0.5, 0.34, 4, 0.15), mat.tube, fork.x, fork.y + 0.1, fork.z);
  for (const side of [-1, 1]) {
    const ear = new THREE.CatmullRomCurve3([fork.clone().add(v3(side * 0.1, 0.25, 0)), fork.clone().add(v3(side * 0.42, 0.95, 0)),
      fork.clone().add(v3(side * 0.78, 1.95, 0)), fork.clone().add(v3(side * 0.72, 2.75, 0)), fork.clone().add(v3(side * 0.36, 3.1, 0))]);
    add(new THREE.TubeGeometry(ear, 48, 0.07, 12), mat.chrome);
    const tip = fork.clone().add(v3(side * 0.28, 3.14, 0));
    add(new THREE.SphereGeometry(0.17, 20, 16), mat.dark, tip.x, tip.y, tip.z);
  }
  return { group, fork };
}

export function mount(container, options = {}) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    fov: 22,
    clip: [4, 320],
    light: { position: [-12, 26, 24], target: [0, 0, 0], size: 12, radius: 5 },
    labels: LABELS,
    texts: TEXTOS,
    drag: { az: 24, el: [2, 40], steps: [0, 1] },
  });
  const { scene, state, key, floor } = studio;
  floor.material.opacity = 0.22;

  const dialCanvas = document.createElement('canvas');
  dialCanvas.width = dialCanvas.height = 1024;
  drawDial(dialCanvas);
  const dialMap = new THREE.CanvasTexture(dialCanvas);
  dialMap.colorSpace = THREE.SRGBColorSpace;
  dialMap.anisotropy = 8;
  // La fuente puede llegar después del primer dibujo.
  document.fonts?.load('600 64px Inter').then(() => { drawDial(dialCanvas); dialMap.needsUpdate = true; studio.schedule(); }, () => {});
  const metal = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const mat = {
    paint: metal(0x8791a3, 0.3, 0.42), door: metal(0xa7b0bf, 0.3, 0.38), panel: metal(0xb9c1ce, 0.28, 0.4),
    inside: new THREE.MeshStandardMaterial({ color: 0xe9ebf0, roughness: 0.85, side: THREE.BackSide, emissive: 0xffe2ae, emissiveIntensity: 0.28 }),
    shelf: metal(0xd3d8e0, 0.2, 0.55), dark: metal(0x343c4b, 0.2, 0.5), chrome: metal(0xe2e5ec, 0.82, 0.26),
    gold: new THREE.MeshStandardMaterial({ color: mixColor(PALETA.oro, 0x8f5a00, 0.28), metalness: 0.6, roughness: 0.4, flatShading: true }), mark: metal(PALETA.acento, 0, 0.4), tube: metal(PALETA.acento, 0, 0.36),
    dialFace: new THREE.MeshStandardMaterial({ map: dialMap, roughness: 0.5 }),
    light: new THREE.MeshBasicMaterial({ toneMapped: false }),
    wave: new THREE.MeshBasicMaterial({ color: PALETA.acento, transparent: true, depthWrite: false, toneMapped: false }),
  };

  const places = [[0, 0], ...OTHERS];
  const mold = buildSafe(mat);
  const safes = replicate(scene, mold.safe, places.length);
  const lights = new THREE.InstancedMesh(new RoundedBoxGeometry(0.2, 0.3, 0.08, 2, 0.04), mat.light, places.length * BYTES);
  lights.frustumCulled = false;
  scene.add(lights);
  const lightMold = new THREE.Object3D(), off = new THREE.Color(0x6b7588), on = new THREE.Color(PALETA.okVivo), tint = new THREE.Color();
  lightMold.position.y = LIGHTS.y;
  lightMold.position.z = 0.1;
  mold.safe.add(lightMold);

  const stethoscope = buildStethoscope(mat);
  scene.add(stethoscope.group);
  stethoscope.group.traverse((mesh) => { if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
  const waves = [0, 1, 2].map(() => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 72), mat.wave.clone());
    ring.position.set(LISTEN.x, LISTEN.y, LISTEN.z + 0.03);
    scene.add(ring);
    return ring;
  });
  let beat = 0.35;

  // El ángulo del dial con `found` bytes: llega a cada número, se para y sale hacia el siguiente en el otro sentido.
  const stops = [0];
  KEY.forEach((value, i) => {
    const previous = stops[i], goal = (value / 256) * TURN, way = i % 2 ? -1 : 1;
    let delta = (goal - previous) % TURN;
    if (way > 0 && delta < 0) delta += TURN;
    if (way < 0 && delta > 0) delta -= TURN;
    stops.push(previous + delta);
  });
  const dialAngle = (found) => {
    const i = Math.min(BYTES - 1, Math.floor(found));
    return lerp(stops[i], stops[i + 1], smooth(clamp((found - i) / 0.72, 0, 1)));
  };

  function apply() {
    const { found, crowd, same, opened, spin, away, listen } = state;
    places.forEach(([x, z], i) => {
      const main = i === 0;
      const grown = main ? 1 : part(crowd, (i - 1) * 0.07, (i - 1) * 0.07 + 0.5);
      const lit = main ? found : part(same, (i - 1) * 0.06, (i - 1) * 0.06 + 0.2) * BYTES;
      const open = main ? opened : smooth(part(same, 0.16 + (i - 1) * 0.06, 0.56 + (i - 1) * 0.06));
      mold.safe.position.set(x, 0, z);
      mold.safe.rotation.y = state.yaw;
      mold.safe.scale.setScalar(Math.max(0.001, smooth(grown)));
      mold.door.rotation.y = OPEN * open;
      mold.dial.rotation.z = main ? dialAngle(found) : dialAngle(lit);
      mold.wheel.rotation.z = -TURN * 0.75 * (main ? spin : open);
      safes.place(i);
      for (let b = 0; b < BYTES; b++) {
        lightMold.position.x = (b - (BYTES - 1) / 2) * LIGHTS.step;
        lightMold.updateMatrixWorld(true);
        lights.setMatrixAt(i * BYTES + b, lightMold.matrixWorld);
        lights.setColorAt(i * BYTES + b, tint.lerpColors(off, on, clamp(lit - b, 0, 1)));
      }
    });
    safes.commit();
    lights.instanceMatrix.needsUpdate = true;
    lights.instanceColor.needsUpdate = true;
    // Cuando ya no hace falta, el estetoscopio se aparta para dejar paso a la puerta; entre las demás cajas, menos.
    stethoscope.group.position.set(lerp(2.35, 1.75, state.tight) * away, 0, lerp(0.35, 1.7, state.tight) * away);
    stethoscope.group.rotation.y = state.yaw;
    waves.forEach((ring, i) => {
      const phase = (beat + i / waves.length) % 1;
      ring.visible = listen > 0.01;
      ring.scale.setScalar(0.7 + 1.5 * phase);
      ring.material.opacity = 0.9 * listen * (1 - phase) ** 1.4 * Math.min(1, phase * 8);
    });
    // La sombra cubre lo que se ve.
    const cover = state.cover;
    if (key.shadow.camera.right !== cover) {
      Object.assign(key.shadow.camera, { left: -cover, right: cover, top: 15, bottom: -14 });
      key.shadow.camera.updateProjectionMatrix();
    }
  }

  function targets(n) {
    const near = n < 2;
    const poses = [
      studio.view(v3(-2.5, 3.5, 0), [21, 8.9], 17, 9),
      studio.view(v3(-3, 3.1, 0), [21, 9.6], 23, 11),
      studio.view(v3(-0.9, 6.6, -5), [63, 18], 0, 17, 11),
      studio.view(v3(-0.9, 6.6, -5), [63, 18], 0, 19, 11),
    ];
    return {
      ...Object.fromEntries(Object.entries(poses[n]).map(([name, value]) => [name, [value, n ? 1.5 : 1.1]])),
      found: n ? [BYTES, 2.7, 0.15, 'recta'] : [0, 0.6],
      spin: [Number(n > 0), n ? 0.6 : 0.3, n ? 2.9 : 0],
      away: [Number(n > 0), n ? 0.6 : 0.8, n ? 2.75 : 0.35],
      opened: [Number(n > 0), n ? 1.3 : 0.6, n ? 3.15 : 0],
      listen: [Number(n === 0), n === 1 ? 0.5 : 0.4, [1.05, 2.5, 0, 0][n]],
      tight: [Number(!near), 1],
      yaw: [near ? 0 : YAW, 1.4],
      crowd: [Number(!near), near ? 0.5 : 1.4, near ? 0 : 0.35, near ? 'suave' : 'salida'],
      same: [Number(n === 3), n === 3 ? 2.6 : 0.7, n === 3 ? 0.3 : 0, n === 3 ? 'recta' : 'suave'],
      cover: [near ? 12 : 34, 1],
    };
  }

  return studio.run({
    targets,
    apply,
    anchors: { fork: () => stethoscope.fork.clone().add(stethoscope.group.position) },
    animate(dt) {
      if (state.listen <= 0.01) return false;
      beat = (beat + dt * 0.5) % 1;
      return true;
    },
    // Al entrar, el estetoscopio se posa en la puerta.
    intro: (n) => (n ? null : { away: 1, listen: 0 }),
    describe: (n) => DESCRIPTIONS[n],
  });
}
