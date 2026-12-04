// Escena «tarjeta» (diapositiva 11, «Ya pasó: una tarjeta de transporte»): el caso real de Oswald y Paar (CHES 2011),
// que sacaron midiendo su consumo la clave de una MIFARE DESFire. Es una ilustración: ni la tarjeta, ni el lector, ni la
// curva de la pantalla son medidas.
//
// mount(container, { static, step }) → { steps: 3, start, stop, step(n), dispose }
//   0  el lector y la tarjeta encima; los anillos suben: el reto y la respuesta
//   1  baja una sonda con su espira sobre la tarjeta, con el cable al osciloscopio; en el portátil, la clave; y sale
//      un clon con su sello
//   2  la cámara se aleja un poco (en la diapositiva sale «Es lo que hace nuestra demo»)
//
// Para no sumar un contexto WebGL más al deck, la escena solo lo tiene mientras su diapositiva es la actual: lo pide en
// start() y lo suelta en stop(). Mientras tanto se ve el póster.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, createStudio, lerp, smooth, v3 } from './estudio.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PALETA, css } from '../paleta.js';

// El osciloscopio de verdad, el mismo de la mesa de laboratorio (modelos/README.md): un Rigol DS1102D, en milímetros.
// Se carga una vez y cada montaje usa una copia.
const MODELS = { scope: new URL('../../modelos/rigol-ds1102d.glb', import.meta.url).href };
const loaded = new Map();
function loadModel(url) {
  if (!loaded.has(url)) loaded.set(url, new GLTFLoader().loadAsync(url));
  return loaded.get(url).then((gltf) => gltf.scene.clone(true));
}

const STEPS = 3;
const CARD = { w: 8.56, d: 5.4, h: 0.16, r: 0.318 };   // ID-1 (ISO/IEC 7810), en cm; algo más gruesa para que se vea
const READER = { x: -3.6, w: 11, h: 1.3, d: 8.6 };
const HOVER = v3(READER.x, 3.3, 0.6);               // dónde flota la tarjeta, sobre el lector
const TILT = [0.36, 0.1, -0.03];                    // inclinada hacia la cámara, para que se lea su cara
const CLONE = v3(8.6, CARD.h / 2, 5.6);            // y dónde queda el clon, en el suelo, delante del cable
// El osciloscopio, un poco más pequeño que de verdad (mm → cm y algo menos) para que quepa junto a la tarjeta: es una
// ilustración. En los ejes del Rigol, la toma CH1 está en (50,5, 31, 59) mm y el frontal mira a +z.
const MM = 0.048;
const SCOPE = { x: 11, z: -7, yaw: -0.3, ch1: v3(50.5, 31, 91) };
const COIL = v3(2.1, 0.55, -0.4);                   // la espira de la sonda, sobre la cara de la tarjeta (en sus ejes)

const TEXTOS = {
  lector: 'El lector',
  tarjeta: 'La tarjeta, con su clave',
  sonda: 'Midieron su corriente',
  clon: 'Un clon, con la misma clave',
};
const LABELS = [
  { id: 'lector', steps: [0], anchor: 'lector', side: 'abajo', dx: -30, dy: 70, tone: 'plano' },
  { id: 'tarjeta', steps: [0], anchor: 'tarjeta', side: 'arriba', dx: -40, dy: -80 },
  { id: 'sonda', steps: [1, 2], anchor: 'sonda', side: 'arriba', dx: -20, dy: -70, tone: 'acento' },
  { id: 'clon', steps: [1, 2], anchor: 'clon', side: 'izquierda', dx: -70, dy: 30 },
];
const DESCRIPTIONS = [
  'Un lector de tarjetas de transporte con una tarjeta encima: el lector le manda un reto y la tarjeta lo devuelve cifrado.',
  'Una sonda con su espira sobre la tarjeta mide su corriente mientras cifra y la lleva a un osciloscopio; en el portátil sale la clave, y delante aparece un clon de la tarjeta, con su sello.',
  'El lector, la tarjeta, la sonda con su osciloscopio y el clon, vistos desde un poco más lejos.',
];

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// La cara de la tarjeta: degradado azul, la espira de la antena insinuada y el símbolo sin contacto.
function drawCard(canvas, stamp = false) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
  g.clearRect(0, 0, W, H);
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#2a8cf0');
  grad.addColorStop(1, '#0a4fb3');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // La antena: unas vueltas finas junto al borde, como se ven a contraluz.
  g.strokeStyle = 'rgba(255,255,255,.16)';
  g.lineWidth = H * 0.006;
  for (let i = 0; i < 4; i++) {
    const m = H * (0.07 + i * 0.022);
    roundRect(g, m, m, W - 2 * m, H - 2 * m, H * 0.05);
    g.stroke();
  }
  // Ondas de «sin contacto», arriba a la derecha.
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  g.lineWidth = H * 0.028;
  const cx = W * 0.8, cy = H * 0.3;
  for (let i = 1; i <= 3; i++) {
    g.beginPath();
    g.arc(cx - H * 0.12, cy, H * 0.07 * i, -0.75, 0.75);
    g.stroke();
  }
  // Una franja clara abajo y el nombre, grande.
  g.fillStyle = 'rgba(255,255,255,.12)';
  g.fillRect(0, H * 0.7, W, H * 0.3);
  g.fillStyle = '#ffffff';
  g.font = `700 ${Math.round(H * 0.17)}px Inter, sans-serif`;
  g.fillText('Transporte', W * 0.07, H * 0.6);
  g.globalAlpha = 0.85;
  g.font = `600 ${Math.round(H * 0.085)}px Inter, sans-serif`;
  g.fillText('MIFARE DESFire', W * 0.07, H * 0.87);
  g.globalAlpha = 1;
  // El clon lleva un sello rojo, torcido, como un tampón.
  if (stamp) {
    g.save();
    g.translate(W * 0.7, H * 0.24);
    g.rotate(-0.18);
    g.strokeStyle = css(PALETA.mal);
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.lineWidth = H * 0.025;
    roundRect(g, -W * 0.2, -H * 0.13, W * 0.4, H * 0.26, H * 0.05);
    g.fill();
    g.stroke();
    g.fillStyle = css(PALETA.mal);
    g.font = `800 ${Math.round(H * 0.17)}px Inter, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CLON', 0, H * 0.01);
    g.restore();
  }
}

// La placa de arriba del lector: el símbolo de acercar la tarjeta.
function drawPlate(canvas) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
  g.fillStyle = '#eef0f4';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#b8bdc7';
  g.lineCap = 'round';
  g.lineWidth = H * 0.03;
  const cx = W * 0.5, cy = H * 0.5;
  for (let i = 1; i <= 3; i++) {
    g.beginPath();
    g.arc(cx - H * 0.18, cy, H * 0.11 * i, -0.8, 0.8);
    g.stroke();
  }
  g.fillStyle = '#b8bdc7';
  g.beginPath();
  g.arc(cx - H * 0.18, cy, H * 0.035, 0, 2 * Math.PI);
  g.fill();
}

// La pantalla del osciloscopio, como la del Rigol de la mesa: fondo negro, rejilla y la traza de CH1 en amarillo. Es una
// curva cualquiera, con picos que se repiten: un dibujo, no una medida.
function drawScreen(canvas) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.lineWidth = 2;
  for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo((W * i) / 10, 0); g.lineTo((W * i) / 10, H); g.stroke(); }
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(0, (H * i) / 8); g.lineTo(W, (H * i) / 8); g.stroke(); }
  g.strokeStyle = '#ffd60a';
  g.lineWidth = H * 0.014;
  g.lineJoin = 'round';
  g.beginPath();
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i <= 300; i++) {
    const x = (i / 300) * W;
    const t = i / 300;
    const burst = Math.exp(-((((t * 6) % 1) - 0.35) ** 2) * 60);
    const y = H * (0.62 - 0.34 * burst - 0.05 * Math.sin(t * 90) + 0.07 * noise());
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  g.fillStyle = '#ffd60a';
  g.font = `600 ${Math.round(H * 0.07)}px Inter, sans-serif`;
  g.fillText('CH1', W * 0.03, H * 0.1);
}

function texture(draw, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas);
  canvas.redraw = () => draw(canvas);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { canvas, map, draw };
}

// La silueta de la tarjeta, como Shape de Three.js (x a lo ancho; y del Shape = −z de la escena).
const cardShape = (w, d, r) => new THREE.Shape(roundedLoop(w, d, r, 0, 12).map((p) => new THREE.Vector2(p.x, -p.z)));

// Un rectángulo de esquinas redondas en el plano de la tarjeta (x a lo ancho, z a lo hondo), como lista de puntos.
function roundedLoop(w, d, r, y = 0, perCorner = 10) {
  const pts = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI], [w / 2 - r, -d / 2 + r, 1.5 * Math.PI]];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= perCorner; i++) {
      const a = a0 + (i / perCorner) * (Math.PI / 2);
      pts.push(v3(cx + r * Math.cos(a), y, cz + r * Math.sin(a)));
    }
  }
  return pts;
}

// La tarjeta, como es por dentro: el cuerpo de PVC (85,6 × 54 mm), la cara impresa y, dentro, la antena de cobre dando
// vueltas junto al borde y el chip, unido a ella. Con `inside`, la antena y el chip existen y el cuerpo se puede volver
// translúcido (setXray) para que se vean: así se entiende dónde se pone la sonda.
function buildCard(faceMap, mat, inside = false) {
  const card = new THREE.Group();
  const bodyMat = mat.cardEdge.clone();
  // El cuerpo: la silueta de la tarjeta, con sus esquinas de 3,18 mm (ID-1), extruida a su grosor y con el canto
  // apenas redondeado. La cara usa la misma silueta, así no asoma ningún borde.
  const shape = cardShape(CARD.w, CARD.d, CARD.r);
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: CARD.h - 0.04, bevelEnabled: true, bevelThickness: 0.02,
    bevelSize: 0.02, bevelSegments: 2, curveSegments: 12 }).rotateX(-Math.PI / 2).translate(0, -(CARD.h - 0.04) / 2, 0);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  // La cara cubre también el canto redondeado de arriba (0,02 cm por lado).
  const faceGeo = new THREE.ShapeGeometry(cardShape(CARD.w + 0.03, CARD.d + 0.03, CARD.r + 0.015), 12).rotateX(-Math.PI / 2);
  const pos = faceGeo.attributes.position, uv = faceGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + CARD.w / 2) / CARD.w, 1 - (pos.getZ(i) + CARD.d / 2) / CARD.d);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceMap, roughness: 0.35, metalness: 0.05 });
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.y = CARD.h / 2 + 0.003;
  card.add(body, face);
  body.castShadow = body.receiveShadow = face.receiveShadow = true;
  let setXray = () => {};
  if (inside) {
    const inlay = new THREE.Group();
    // La antena: cuatro vueltas de hilo de cobre a pocos milímetros del borde.
    for (let i = 0; i < 4; i++) {
      const m = 0.32 + i * 0.13;
      const loop = new THREE.CatmullRomCurve3(roundedLoop(CARD.w - 2 * m, CARD.d - 2 * m, 0.35, 0, 6), true);
      inlay.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 160, 0.025, 6, true), mat.copper));
    }
    // El chip, donde se apoya la sonda, y sus dos patillas hasta la antena.
    const chipAt = v3(COIL.x, 0, COIL.z);
    const chip = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.07, 0.62, 2, 0.02), mat.chip);
    chip.position.copy(chipAt);
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.34), mat.die);
    die.position.set(chipAt.x, 0.045, chipAt.z);
    const inner = CARD.w / 2 - (0.32 + 3 * 0.13);
    for (const dz of [-0.16, 0.16]) {
      const lead = new THREE.LineCurve3(v3(chipAt.x + 0.31, 0, chipAt.z + dz), v3(inner, 0, chipAt.z + dz));
      inlay.add(new THREE.Mesh(new THREE.TubeGeometry(lead, 4, 0.02, 6), mat.copper));
    }
    inlay.add(chip, die);
    card.add(inlay);
    setXray = (t) => {
      const see = t > 0.001;
      for (const [m, low] of [[bodyMat, 0.16], [faceMat, 0.2]]) {
        m.transparent = see;
        m.depthWrite = !see;
        m.opacity = 1 - (1 - low) * t;
      }
      inlay.visible = see;
    };
    setXray(0);
  }
  return { card, setXray };
}

function build(container, options) {
  const studio = createStudio(container, options, {
    steps: STEPS,
    fov: 24,
    clip: [2, 300],
    light: { position: [-10, 26, 20], target: [2, 0, 0], size: 14, radius: 5 },
    labels: LABELS,
    texts: TEXTOS,
    drag: { az: 26, el: [8, 42], steps: [0, 1, 2] },
  });
  const { scene, state, floor } = studio;
  floor.material.opacity = 0.2;

  const face = texture((c) => drawCard(c), 1024, 646);
  const stamped = texture((c) => drawCard(c, true), 1024, 646);
  const plate = texture(drawPlate, 512, 400);
  const scopeTex = texture(drawScreen, 1024, 512);
  // La fuente puede llegar después del primer dibujo.
  document.fonts?.load('700 64px Inter').then(() => {
    for (const t of [face, stamped]) { t.canvas.redraw(); t.map.needsUpdate = true; }
    studio.schedule();
  }, () => {});

  const std = (color, roughness = 0.45, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mat = {
    reader: std(0x3a4250, 0.5), plateEdge: std(0xd9dce3, 0.4), cardEdge: std(0x1c62c4, 0.38),
    led: new THREE.MeshBasicMaterial({ color: PALETA.okVivo, toneMapped: false }),
    probe: std(0x23282f, 0.45), grip: std(0x4a5260, 0.7), copper: std(0xc77b3c, 0.32, 0.85),
    chip: std(0x1d2027, 0.5), die: std(0xd9a441, 0.3, 0.9),
    cable: std(PALETA.acento, 0.4), scope: std(0xe9ebef, 0.5), scopeDark: std(0x3a4250, 0.5),
    knob: std(0x2b313c, 0.4), bnc: std(0xc9cdd5, 0.25, 0.85),
    wave: new THREE.MeshBasicMaterial({ color: PALETA.acento, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    cloneEdge: std(PALETA.mal, 0.5),
  };
  const shade = (object, cast = true, receive = true) => object.traverse((m) => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } });

  // ── El lector ──
  const reader = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(READER.w, READER.h, READER.d, 4, 0.35), mat.reader);
  base.position.y = READER.h / 2;
  const top = new THREE.Mesh(new RoundedBoxGeometry(READER.w - 1.2, 0.12, READER.d - 1.4, 3, 0.05), mat.plateEdge);
  top.position.y = READER.h + 0.02;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(READER.w - 1.5, READER.d - 1.7).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: plate.map, roughness: 0.6 }));
  art.position.y = READER.h + 0.085;
  const led = new THREE.Mesh(new RoundedBoxGeometry(3, 0.16, 0.12, 2, 0.05), mat.led);
  led.position.set(0, READER.h * 0.55, READER.d / 2 + 0.02);
  reader.add(base, top, art, led);
  reader.position.x = READER.x;
  shade(reader);
  scene.add(reader);

  // ── La tarjeta y su clon (con el sello y un borde rojo fino) ──
  const { card, setXray } = buildCard(face.map, mat, true);
  card.position.copy(HOVER);
  card.rotation.set(...TILT);
  scene.add(card);
  const { card: clone } = buildCard(stamped.map, mat);
  const outline = new THREE.Mesh(new THREE.ExtrudeGeometry(cardShape(CARD.w + 0.2, CARD.d + 0.2, CARD.r + 0.1), { depth: CARD.h * 0.6, bevelEnabled: false, curveSegments: 12 })
    .rotateX(-Math.PI / 2).translate(0, -CARD.h / 2, 0), mat.cloneEdge);
  outline.receiveShadow = true;
  clone.add(outline);
  scene.add(clone);

  // ── El reto y la respuesta: anillos finos entre el lector y la tarjeta ──
  const rings = [0, 1, 2].map(() => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.68, 96).rotateX(-Math.PI / 2), mat.wave.clone());
    ring.position.set(HOVER.x, 0, HOVER.z);
    scene.add(ring);
    return ring;
  });
  let beat = 0.2, bob = 0;

  // ── La sonda: una sonda de campo cercano, con su espira de cobre sobre la tarjeta ──
  card.updateMatrixWorld(true);
  const coil = card.localToWorld(COIL.clone());
  const up = v3(1.4, 3.4, -0.7);                       // hacia dónde sube el mango
  const neck = coil.clone().add(v3(0.05, 0.3, 0));
  const handleTop = neck.clone().add(up);
  const probe = new THREE.Group();
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 14, 56), mat.copper);
  loop.position.copy(coil);
  loop.quaternion.copy(card.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
  const stemPath = new THREE.CatmullRomCurve3([coil.clone().add(v3(0.42, 0.02, 0)), coil.clone().add(v3(0.3, 0.25, 0)), neck]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(stemPath, 16, 0.05, 10), mat.copper);
  const body = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(neck, handleTop), 8, 0.26, 24), mat.probe);
  const ringAt = (t) => neck.clone().lerp(handleTop, t);
  const grips = [0.55, 0.65, 0.75].map((t) => {
    const g = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(ringAt(t), ringAt(t + 0.05)), 2, 0.29, 24), mat.grip);
    return g;
  });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), mat.probe);
  cap.position.copy(handleTop);
  probe.add(loop, stem, body, cap, ...grips);

  // ── El osciloscopio de verdad (modelo de Blender), con su pantalla viva ──
  const scope = new THREE.Group();
  scope.position.set(SCOPE.x, 0, SCOPE.z);
  scope.rotation.y = SCOPE.yaw;
  scope.scale.setScalar(MM);
  scene.add(scope);
  const screenOn = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const placeModel = (url, holder, map) => loadModel(url).then((model) => {
    model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = true;
      if (object.name === 'pantalla') {
        map.flipY = false;          // las UV de glTF tienen v hacia abajo
        map.needsUpdate = true;
        object.material = screenOn(map);
      }
    });
    holder.add(model);
  });
  studio.ready = false;
  placeModel(MODELS.scope, scope, scopeTex.map)
    .then(() => { studio.ready = true; studio.schedule(); }, () => { studio.ready = true; });

  // El cable: del mango baja por detrás hasta el suelo y llega por delante a la entrada del osciloscopio.
  scope.updateMatrixWorld(true);
  const input = scope.localToWorld(SCOPE.ch1.clone());
  const cablePath = new THREE.CatmullRomCurve3([
    handleTop, handleTop.clone().add(v3(0.7, 0.6, -0.4)), handleTop.clone().add(v3(1.9, -0.6, -0.4)),
    v3(handleTop.x + 2.6, 0.14, -0.6), v3(input.x - 2.6, 0.14, input.z + 0.6), v3(input.x - 0.6, 0.25, input.z + 0.7), input,
  ], false, 'centripetal');
  const cable = new THREE.Mesh(new THREE.TubeGeometry(cablePath, 160, 0.11, 12), mat.cable);
  probe.add(cable);
  shade(probe, true, false);
  scene.add(probe);

  function apply() {
    const { listen, probeIn, cloneIn, xray } = state;
    setXray(smooth(clamp(xray, 0, 1)));
    card.position.set(HOVER.x, HOVER.y + 0.12 * Math.sin(bob) * listen, HOVER.z);
    // La sonda baja desde arriba a su sitio, sin el cable, que aparece al llegar; el osciloscopio crece en su sitio.
    const p = smooth(clamp(probeIn, 0, 1));
    probe.position.set(0, (1 - p) * 9 + 0.12 * Math.sin(bob) * listen, 0);
    probe.visible = p > 0.001;
    cable.visible = p > 0.98;
    const grow = Math.max(0.001, smooth(clamp(probeIn * 1.4 - 0.4, 0, 1)));
    scope.scale.setScalar(MM * grow);
    // El clon sale de debajo de la tarjeta y se posa en el suelo, delante a la derecha.
    const c = smooth(clamp(cloneIn, 0, 1));
    clone.visible = c > 0.001;
    clone.position.set(lerp(HOVER.x, CLONE.x, c), lerp(HOVER.y - 0.4, CLONE.y, c) + Math.sin(c * Math.PI) * 2.2, lerp(HOVER.z, CLONE.z, c));
    clone.rotation.set(lerp(TILT[0], 0, c), lerp(TILT[1], -0.3, c), lerp(TILT[2], 0, c));
    rings.forEach((ring, i) => {
      const phase = (beat + i / rings.length) % 1;
      ring.visible = listen > 0.01;
      ring.position.y = lerp(READER.h + 0.25, HOVER.y - 0.7, phase);
      ring.scale.setScalar(lerp(1, 2.3, phase));
      ring.material.opacity = 0.7 * listen * Math.sin(phase * Math.PI) ** 1.2;
    });
  }

  function targets(n) {
    const poses = [
      studio.view(v3(-3.2, 2.4, 0.6), [19, 9.4], 12, 26),
      studio.view(v3(4.6, 3.6, 0), [33, 14], 6, 22),
      studio.view(v3(4.6, 3.9, 0), [35.5, 15], 2, 24),
    ];
    return {
      ...Object.fromEntries(Object.entries(poses[n]).map(([name, value]) => [name, [value, 1.3]])),
      listen: [1, 0.6],
      probeIn: [Number(n > 0), n ? 1.1 : 0.5, n ? 0.2 : 0],
      cloneIn: [Number(n > 0), n ? 1.2 : 0.5, n ? 1.2 : 0],
      xray: [Number(n > 0), n ? 0.9 : 0.5, n ? 0.6 : 0],
    };
  }

  return studio.run({
    targets,
    apply,
    anchors: {
      lector: v3(READER.x, READER.h * 0.6, READER.d / 2),
      tarjeta: () => card.localToWorld(v3(-CARD.w / 2 + 0.8, CARD.h, -CARD.d / 2 + 0.8)),
      sonda: () => handleTop.clone().add(v3(0, probe.position.y, 0)),
      clon: () => clone.position.clone().add(v3(-CARD.w / 2 + 0.6, 0, CARD.d / 2 - 0.8)),
    },
    animate(dt) {
      if (state.listen <= 0.01) return false;
      beat = (beat + dt * 0.45) % 1;
      bob = (bob + dt * 1.6) % (2 * Math.PI);
      return true;
    },
    intro: (n) => (n ? null : { listen: 0 }),
    describe: (n) => DESCRIPTIONS[n],
    dispose() { for (const t of [face, stamped, plate, scopeTex]) t.map.dispose(); },
  });
}

export function mount(container, options = {}) {
  if (options.static) return build(container, options);
  // Fuera de su diapositiva, sin contexto WebGL: se monta al entrar y se suelta al salir.
  let inner = null, current = Math.max(0, Math.min(STEPS - 1, Math.trunc(Number(options.step)) || 0));
  return {
    steps: STEPS,
    start() {
      inner ??= build(container, { ...options, step: current });
      inner.start();
    },
    stop() {
      if (!inner) return;
      inner.stop();
      inner.dispose();
      inner = null;
    },
    step(n) {
      current = Math.max(0, Math.min(STEPS - 1, Math.trunc(Number(n)) || 0));
      inner?.step(current);
    },
    dispose() { inner?.dispose(); inner = null; },
  };
}
