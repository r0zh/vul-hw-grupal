// De las diez monedas del juego a 256: los valores posibles de un byte de la clave (diapositiva 4). Es un esquema:
// no hay ninguna medida, y ninguna moneda se marca como la buena, porque no se sabe cuál es.
//
//   paso 0  las diez monedas salen donde estaban en el juego y se reparten en una cuadrícula de 16 × 16; el
//           contador pasa de «10 monedas» a «256 monedas»;
//   paso 1  cada moneda da una vuelta y recibe su valor, de 00 (arriba a la izquierda) a FF, en una ola en diagonal;
//   paso 2  la cuadrícula se va a la izquierda («byte 1») y de ella salen otras quince más pequeñas, «byte 2» a
//           «byte 16», con la frase de <template data-etiqueta="partidas">. El contador se va: son 16 partidas de
//           256, no más monedas en una.
//
// mount(container, options) → { steps: 3, start, stop, step, dispose }
//   options.desde   selector del contenedor del juego: si está montado, las diez monedas salen de donde se ven en él
//                   (coinRow, de js/escenas/monedas.js); si no, de esa misma fila en este contenedor.
//   options.static  dibuja una vez el paso options.step (o el último) y suelta el contexto WebGL (el PDF y el póster).
//
// Contextos WebGL: el renderizador se crea al entrar en la diapositiva (start) y se suelta al salir (stop). La escena,
// las geometrías y las texturas se quedan, y el siguiente renderizador las vuelve a subir. Así esta diapositiva no
// suma un contexto más a los que el deck tiene vivos. Mientras se desvanece al salir, se ve una copia fija en 2D.
import * as THREE from 'three';
import { COIN_WIDTH, REST, coinRow, coinStudio, euroCoins } from './monedas.js';
import { PALETA, css } from '../paleta.js';

const STEPS = 3;
const N = 16, CELLS = N * N, TILES = 15;
const FILL = 0.84;                       // diámetro de la moneda / paso de la cuadrícula
const INTRO = 2.5, FLY = 1.1;            // segundos: el reparto entero y el vuelo de cada moneda
const WAVE = 1.45, STAGGER = 0.03;       // la ola de valores y el retraso por diagonal
const SPLIT = 1.4;                       // la cuadrícula a la izquierda y las otras quince
const TAU = 2 * Math.PI;
const TEXTS = { partidas: 'La clave tiene 16 bytes: 16 partidas como esta.' };
const { clamp, lerp } = THREE.MathUtils;
const part = (t, from, to) => clamp((t - from) / (to - from), 0, 1);
const smooth = (t) => t * t * (3 - 2 * t);
const out = (t) => 1 - (1 - t) ** 3;
const hex = (k) => k.toString(16).toUpperCase().padStart(2, '0');

function installStyle() {
  const id = 'estilo-candidatos';
  if (document.getElementById(id)) return;
  const sheet = document.createElement('style');
  sheet.id = id;
  const halo = css(PALETA.fondo);
  sheet.textContent = `
    .candidatos-stage { position:absolute; inset:0; isolation:isolate; }
    .candidatos-stage > canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
    .candidatos-capa { position:absolute; inset:0; pointer-events:none; font:inherit; color:${css(PALETA.tinta)}; }
    .candidatos-capa > span { position:absolute; left:0; top:0; white-space:nowrap; opacity:0; }
    .candidatos-valor { font-size:24px; font-weight:650; letter-spacing:-.01em; font-variant-numeric:tabular-nums;
      text-shadow:0 0 3px ${halo},0 0 6px ${halo},0 0 10px ${halo}; }
    .candidatos-contador { font-size:48px; font-weight:600; line-height:1.1; letter-spacing:-.045em;
      font-variant-numeric:tabular-nums; }
    .candidatos-byte { font-size:24px; font-weight:500; color:${css(PALETA.tenue)}; }
    .candidatos-frase { font-size:36px; font-weight:600; letter-spacing:-.018em; }
  `;
  document.head.append(sheet);
}

// La moneda pequeña de las otras quince cuadrículas: a unos 9 px, un cilindro con la cara bimetálica pintada basta.
function miniCoin() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  // Un filo más oscuro separa cada moneda de la de al lado, como el canto en las grandes.
  for (const [radius, color] of [[32, '#8f6f36'], [29, '#cfa95c'], [21, '#a9a59d'], [19, '#d4d0c8']]) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(32, 32, radius, 0, TAU); ctx.fill();
  }
  const face = new THREE.CanvasTexture(canvas);
  face.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.CylinderGeometry(COIN_WIDTH / 2, COIN_WIDTH / 2, 0.082, 20).rotateX(Math.PI / 2);
  const metal = (options) => new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.42, ...options });
  return { geometry, materials: [metal({ color: 0xb8954f }), metal({ map: face }), metal({ map: face })] };
}

// Sombra blanda detrás de cada moneda grande, para que no parezca pegada al fondo.
function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, alpha] of [[0, '55'], [0.55, '33'], [0.85, '0c'], [1, '00']]) gradient.addColorStop(at, css(PALETA.tinta) + alpha);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Posición del elemento respecto a su diapositiva, en px del escenario: sin la escala ni el desplazamiento de las transiciones.
function offsetInSlide(element) {
  const slide = element.closest('.diapo');
  const box = element.getBoundingClientRect();
  if (!slide) return { x: box.left, y: box.top, scale: 1 };
  const frame = slide.getBoundingClientRect(), scale = frame.width / slide.offsetWidth || 1;
  return { x: (box.left - frame.left) / scale, y: (box.top - frame.top) / scale };
}

export function mount(container, options = {}) {
  installStyle();
  const isStatic = options.static === true;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => isStatic || motion.matches;
  const stepIndex = (n) => clamp(Math.trunc(Number(n)) || 0, 0, STEPS - 1);
  const previous = { position: container.style.position, role: container.getAttribute('role'),
    label: container.getAttribute('aria-label'), ready: container.dataset.ready };
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.setAttribute('role', 'img');
  delete container.dataset.ready;
  const text = (id) => container.querySelector(`:scope > [data-etiqueta="${id}"]`)?.innerHTML ?? TEXTS[id];

  const stage = document.createElement('div');
  stage.className = 'candidatos-stage';
  const layer = document.createElement('div');
  layer.className = 'candidatos-capa';
  layer.setAttribute('aria-hidden', 'true');
  stage.append(layer);
  container.append(stage);
  const span = (className, content = '') => {
    const el = document.createElement('span');
    el.className = className;
    el.innerHTML = content;
    layer.append(el);
    return el;
  };
  const values = Array.from({ length: CELLS }, (_, k) => span('candidatos-valor', hex(k)));
  const counter = span('candidatos-contador');
  const bytes = Array.from({ length: TILES + 1 }, (_, j) => span('candidatos-byte', `byte ${j + 1}`));
  const sentence = span('candidatos-frase', text('partidas'));

  // ── Escena: un mundo en px del contenedor, con z hacia la cámara ──
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(12, 1, 10, 20000);
  const key = new THREE.DirectionalLight(PALETA.superficie, 1.65);
  key.position.set(-3, 6, 5);
  scene.add(key);
  const pieces = [];
  const coins = euroCoins((geometry, material) => {
    const mesh = new THREE.InstancedMesh(geometry, material, CELLS);
    mesh.frustumCulled = false;
    scene.add(mesh);
    pieces.push(mesh);
    return mesh;
  }, null, 0.25);
  const mini = miniCoin();
  const minis = new THREE.InstancedMesh(mini.geometry, mini.materials, TILES * CELLS);
  minis.frustumCulled = false;
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false }), CELLS);
  shadows.frustumCulled = false;
  shadows.renderOrder = -1;
  scene.add(minis, shadows);

  // ── Estado: tres valores de 0 a 1 que se animan; cada moneda saca de ellos su momento ──
  const state = { intro: 1, wave: 0, split: 0 };
  const tweens = new Map();
  let current = stepIndex(options.step ?? (isStatic ? STEPS - 1 : 0));
  let width = 0, height = 0, layout = null, plan = null, row = null;
  let renderer = null, environment = null, frameId = null, copy = null, copyTimer = null;
  let running = false, fresh = true, disposed = false;
  const targets = (n) => ({ intro: 1, wave: n >= 1 ? 1 : 0, split: n >= 2 ? 1 : 0 });
  const durations = { intro: INTRO, wave: WAVE, split: SPLIT };
  for (const [name, value] of Object.entries(targets(current))) state[name] = value;

  function go(name, to, animate) {
    if (!animate) { tweens.delete(name); state[name] = to; return; }
    if (state[name] === to && !tweens.has(name)) return;
    // Al darse la vuelta a mitad, sigue desde donde está y tarda lo que le queda.
    tweens.set(name, { from: state[name], to, start: null, duration: durations[name] * Math.abs(to - state[name]) });
  }
  function advance(now) {
    for (const [name, tween] of tweens) {
      tween.start ??= now;
      const t = tween.duration > 0 ? clamp((now - tween.start) / (tween.duration * 1000), 0, 1) : 1;
      state[name] = lerp(tween.from, tween.to, t);
      if (t === 1) tweens.delete(name);
    }
    return tweens.size > 0;
  }

  // ── Dónde va cada cosa, en px del contenedor ──
  function computeLayout(w, h) {
    const label = 44;                                  // la fila de «byte n» bajo cada cuadrícula
    const p1 = Math.min(h / N, (w - 640) / N);
    const p2 = Math.min(p1, (h - label) / N);
    const big1 = { x: (w - N * p1) / 2, y: (h - N * p1) / 2, size: N * p1 };
    const big2 = { x: 0, y: (h - label - N * p2) / 2, size: N * p2 };
    const right = big2.size + 96, room = w - right;
    const top = big2.y + 92, gap = 40, rowGap = 16;
    const tile = Math.max(8, Math.min((room - 4 * gap) / 5, (big2.y + big2.size + label - top - 3 * label - 2 * rowGap) / 3));
    const left = right + (room - (5 * tile + 4 * gap)) / 2;
    const tiles = Array.from({ length: TILES }, (_, j) => ({
      x: left + (j % 5) * (tile + gap), y: top + Math.floor(j / 5) * (tile + label + rowGap), size: tile }));
    return { big1, big2, tiles, sentence: { x: left, y: big2.y } };
  }

  // Las diez monedas del juego, en px de este contenedor.
  function sourceRow() {
    const game = options.desde ? document.querySelector(options.desde)?.querySelector('.juego-escena') : null;
    if (game?.clientWidth && game.clientHeight) {
      const a = offsetInSlide(game), b = offsetInSlide(stage);
      return coinRow(game.clientWidth, game.clientHeight).map((c) => ({ x: c.x + a.x - b.x, y: c.y + a.y - b.y, d: c.d }));
    }
    return coinRow(width, height);
  }

  // Cada moneda de la cuadrícula sale de la moneda del juego de su franja de columnas: primero las más cercanas.
  function makePlan() {
    let seed = 20261018;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const cells = Array.from({ length: CELLS }, (_, k) => ({ k, source: Math.min(9, Math.floor(((k % N) + 0.5) * 10 / N)) }));
    const cell = (k, rect) => ({ x: rect.x + ((k % N) + 0.5) * rect.size / N, y: rect.y + (Math.floor(k / N) + 0.5) * rect.size / N });
    const result = new Array(CELLS);
    for (let s = 0; s < 10; s++) {
      const stack = cells.filter((c) => c.source === s)
        .map((c) => ({ ...c, far: Math.hypot(cell(c.k, layout.big1).x - row[s].x, cell(c.k, layout.big1).y - row[s].y) }))
        .sort((a, b) => a.far - b.far);
      stack.forEach((c, order) => {
        result[c.k] = { source: s, order, delay: order ? 0.3 + order / stack.length + 0.06 * random() : 0.15,
          arc: 30 + 40 * random() };
      });
    }
    return result;
  }

  // ── Dibujo ──
  const pose = new THREE.Object3D();
  function put(mesh, i, x, y, z, d, flip = 0) {
    pose.position.set(x - width / 2, height / 2 - y, z);
    pose.rotation.set(REST + flip, 0, 0);
    pose.scale.setScalar(d / COIN_WIDTH);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }
  const place = (el, x, y, opacity, anchor = 'translate(-50%,-50%)') => {
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) ${anchor}`;
    el.style.opacity = opacity.toFixed(3);
  };
  const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), size: lerp(a.size, b.size, t) });

  function compose() {
    const { big1, big2, tiles } = layout;
    const moved = out(smooth(part(state.split, 0, 0.7)));
    const big = mix(big1, big2, moved);
    const pitch = big.size / N;
    const introTime = state.intro * INTRO, waveTime = state.wave * WAVE;
    let arrived = 0;
    for (let k = 0; k < CELLS; k++) {
      const r = Math.floor(k / N), c = k % N;
      let x = big.x + (c + 0.5) * pitch, y = big.y + (r + 0.5) * pitch, d = FILL * pitch, z = 0, flip = 0, shade = 1;
      if (state.intro < 1 && plan && row) {
        const p = plan[k], from = row[p.source];
        const u = out(part(introTime, p.delay, p.delay + FLY));
        if (p.order && u >= 0.5) arrived += 1;
        x = lerp(from.x, x, u);
        y = lerp(from.y, y, u) - Math.sin(Math.PI * u) * p.arc;
        d = lerp(from.d, d, u);
        z = u > 0 ? Math.sin(Math.PI * u) * 120 : -3 * p.order;
        flip = Math.PI * (1 + 3 * smooth(u));    // en el juego, en reposo, enseñan la cruz; aterrizan de cara
        if (p.order) shade = part(u, 0, 0.25);  // las apiladas no suman sombra bajo la de delante
      }
      const diagonal = (r + c) * STAGGER;
      flip += TAU * smooth(part(waveTime, diagonal, diagonal + 0.5));
      put(coins[0], k, x, y, z, d, flip);
      for (let j = 1; j < coins.length; j++) coins[j].setMatrixAt(k, pose.matrix);
      pose.position.set(x - width / 2 + 0.04 * d, height / 2 - y - 0.1 * d, z - 0.3 * d);
      pose.rotation.set(0, 0, 0);
      pose.scale.set(1.25 * d * shade, 1.25 * d * shade, 1);
      pose.updateMatrix();
      shadows.setMatrixAt(k, pose.matrix);
      place(values[k], x, y, part(waveTime, diagonal + 0.3, diagonal + 0.5));
    }
    for (const mesh of [...coins, shadows]) mesh.instanceMatrix.needsUpdate = true;

    // Las otras quince: salen de detrás de la grande, una tras otra.
    for (let j = 0; j < TILES; j++) {
      const t = out(smooth(part(state.split, 0.18 + 0.03 * j, 0.58 + 0.03 * j)));
      const tile = mix(big, tiles[j], t), q = tile.size / N;
      for (let k = 0; k < CELLS; k++) {
        const i = j * CELLS + k;
        if (t <= 0) { pose.scale.setScalar(0); pose.updateMatrix(); minis.setMatrixAt(i, pose.matrix); continue; }
        put(minis, i, tile.x + ((k % N) + 0.5) * q, tile.y + (Math.floor(k / N) + 0.5) * q, -40 * (1 - t), FILL * q);
      }
      place(bytes[j + 1], tiles[j].x + tiles[j].size / 2, tiles[j].y + tiles[j].size + 6,
        part(state.split, 0.46 + 0.03 * j, 0.54 + 0.03 * j), 'translate(-50%,0)');
    }
    minis.instanceMatrix.needsUpdate = true;
    place(bytes[0], big.x + big.size / 2, big.y + big.size + 6, part(state.split, 0.55, 0.75), 'translate(-50%,0)');
    place(sentence, layout.sentence.x, layout.sentence.y, part(state.split, 0.35, 0.6), '');
    const shown = state.intro < 1 && plan ? 10 + arrived : CELLS;
    const label = `${shown} monedas`;
    if (counter.textContent !== label) counter.textContent = label;
    place(counter, big.x + big.size + 48, big.y + big.size / 2, 1 - part(state.split, 0, 0.25), 'translate(0,-50%)');
  }

  function draw() {
    if (!renderer || !width || !height || disposed) return;
    compose();
    renderer.render(scene, camera);
    if (copy) dropCopy();
    container.dataset.ready = '1';
  }
  function tick(now) {
    frameId = null;
    if (disposed || !renderer) return;
    const moving = advance(now);
    draw();
    if (moving && running) request();
  }
  function request() {
    if (frameId === null && !disposed && renderer) frameId = requestAnimationFrame(tick);
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (disposed || (w === width && h === height) || !w || !h) return;
    width = w;
    height = h;
    layout = computeLayout(w, h);
    camera.aspect = w / h;
    camera.position.set(0, 0, h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    if (state.intro < 1) { row = sourceRow(); plan = makePlan(); }
    if (renderer) { renderer.setSize(w, h, false); draw(); }
  }

  // ── El contexto WebGL: solo mientras la diapositiva está en pantalla ──
  function acquire() {
    if (renderer || disposed) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.setClearColor(PALETA.fondo, 0);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.prepend(renderer.domElement);
    const generator = new THREE.PMREMGenerator(renderer), studio = coinStudio();
    environment = generator.fromScene(studio, 0.02);
    studio.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); });
    generator.dispose();
    scene.environment = environment.texture;
    if (width && height) renderer.setSize(width, height, false);
  }
  function release() {
    if (!renderer) return;
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    scene.environment = null;
    environment?.dispose();
    environment = null;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    renderer = null;
  }
  // Se dibuja una vez, se copia a un lienzo 2D y se suelta el contexto: en el PDF y en el póster, para siempre; al salir
  // de la diapositiva, mientras se desvanece.
  function snapshot() {
    if (!renderer || !width || !height) return;
    draw();
    copy = document.createElement('canvas');
    copy.width = renderer.domElement.width;
    copy.height = renderer.domElement.height;
    copy.getContext('2d').drawImage(renderer.domElement, 0, 0);
    copy.setAttribute('aria-hidden', 'true');
    copy.className = 'candidatos-copia';
    stage.prepend(copy);
    release();
    container.dataset.ready = '1';
  }
  function dropCopy() {
    clearTimeout(copyTimer);
    copyTimer = null;
    copy?.remove();
    copy = null;
  }

  function describe(n) {
    return ['Las diez monedas del juego se reparten en 256, en una cuadrícula de 16 por 16.',
      'Las 256 monedas llevan cada una un valor, de 00 a FF: los valores posibles de un byte de la clave. Ninguna está marcada como la buena.',
      'La cuadrícula de 256, a la izquierda, es el byte 1; a la derecha, quince más pequeñas, del byte 2 al 16: la clave tiene 16 bytes, 16 partidas como esta.'][n];
  }

  function step(n) {
    if (disposed) return;
    current = stepIndex(n);
    const animate = running && !still() && Boolean(renderer);
    const enters = fresh;
    fresh = false;
    if (enters && animate && current === 0) {
      // Al llegar desde el juego, las diez monedas salen de donde estaban.
      state.intro = 0;
      row = sourceRow();
      plan = makePlan();
      go('intro', 1, true);
    }
    for (const [name, value] of Object.entries(targets(current))) {
      if (name === 'intro' && tweens.has('intro')) continue;
      go(name, value, animate && !enters);
    }
    container.setAttribute('aria-label', describe(current));
    if (isStatic) snapshot(); else { draw(); request(); }
  }

  function motionChanged() {
    if (!motion.matches) return;
    for (const [name, value] of Object.entries(targets(current))) go(name, value, false);
    draw();
  }

  const observer = new ResizeObserver(() => { resize(); if (isStatic && renderer) snapshot(); });
  observer.observe(stage);
  motion.addEventListener('change', motionChanged);
  container.setAttribute('aria-label', describe(current));
  if (isStatic) { acquire(); resize(); snapshot(); } else resize();

  return {
    steps: STEPS,
    start() {
      if (disposed || isStatic) return;
      running = true;
      fresh = true;
      acquire();
      resize();
    },
    stop() {
      running = false;
      // Al volver, la diapositiva sale ya colocada en su paso: las transiciones a medias se terminan.
      for (const [name, value] of Object.entries(targets(current))) go(name, value, false);
      // La diapositiva tarda .45 s en irse: hasta entonces se ve una copia fija, no un hueco con los rótulos encima.
      if (renderer && width && height) {
        snapshot();
        copyTimer = setTimeout(dropCopy, 1000);
      }
      release();
    },
    step,
    dispose() {
      if (disposed) return;
      release();
      dropCopy();
      disposed = true;
      observer.disconnect();
      motion.removeEventListener('change', motionChanged);
      const seen = new Set();
      scene.traverse((object) => {
        object.geometry?.dispose();
        if (object.isInstancedMesh) object.dispose();
        for (const material of [object.material].flat().filter(Boolean)) {
          if (seen.has(material)) continue;
          seen.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });
      stage.remove();
      container.style.position = previous.position;
      for (const [attr, value] of [['role', previous.role], ['aria-label', previous.label], ['data-ready', previous.ready]]) {
        if (value == null) container.removeAttribute(attr); else container.setAttribute(attr, value);
      }
    },
  };
}
