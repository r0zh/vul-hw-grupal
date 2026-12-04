// Estudio de las escenas 3D del cierre (diapositivas 15 a 18): el renderizador, la luz, el suelo con su sombra, la
// cámara, los rótulos en HTML y el ciclo de vida que pide js/deck.js. Cada escena pone lo suyo: qué se ve y adónde
// tiene que llegar en cada paso.
//
// const studio = createStudio(container, options, config)
//   config.steps      pasos de la escena
//   config.light      { position, target, size }: la luz que da sombra y media anchura de lo que cubre
//   config.labels     rótulos: [{ id, steps, anchor, side, dx, dy, width, tone, line }]
//                       steps   pasos en los que sale
//                       anchor  nombre de lo que señala (lo da scene.anchors)
//                       side    por dónde se engancha: arriba, abajo, izquierda, derecha o centro
//                       dx, dy  cuánto se aparta de lo que señala, en px del escenario
//                       tone    tarjeta (por defecto), acento, ok o plano (solo texto, para ejes y nombres)
//                       line    false: sin línea hasta lo que señala
//   config.texts      { id: html } por defecto; mandan los <template data-etiqueta="id"> del contenedor
//   config.drag       { az, el: [mín, máx], steps }: cuánto se puede girar con el ratón, en grados, y en qué pasos;
//                     null, en ninguno. Al cambiar de paso vuelve a su sitio
// studio.run({ targets, apply, anchors, intro, animate, describe, dispose }) → lo que devuelve mount()
//   targets(n)   adónde llega cada valor del estado en el paso n: { nombre: v } o { nombre: [v, segundos, retraso, curva] }.
//                Con ...studio.view(punto, [ancho, alto], acimut, elevación, campo) va la cámara, a la distancia a
//                la que cabe ese rectángulo; con un campo de visión pequeño, casi sin perspectiva
//   apply()      pasa el estado a los objetos, antes de cada dibujo
//   anchors      { nombre: Vector3 o () => Vector3 } de los rótulos
//   intro(n)     valores de partida al entrar en la diapositiva (si no, entra ya colocada)
//   animate(dt)  para lo que se mueve sin parar: devuelve true si hace falta otro fotograma
//   describe(n)  el aria-label del paso
// Solo dibuja cuando algo cambia, y las sombras, solo cuando se mueve algo que no sea lo de animate(). En modo
// estático (options.static) y con movimiento reducido no hay transiciones.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PALETA, css } from '../paleta.js';

export const { clamp, lerp, degToRad } = THREE.MathUtils;
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const mixColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const part = (value, from, to) => clamp((value - from) / (to - from), 0, 1);
export const smooth = (t) => t * t * (3 - 2 * t);
export const EASES = {
  suave: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  salida: (t) => 1 - (1 - t) ** 4,
  rebote: (t) => 1 + 2.6 * (t - 1) ** 3 + 1.6 * (t - 1) ** 2,
  recta: (t) => t,
};
const FLIGHT = 0.9;       // segundos de un cambio si el paso no dice otra cosa
const CAMERA = ['x', 'y', 'z', 'dist', 'az', 'el', 'fov'];
const SIDES = {
  arriba: 'translate(-50%, -100%)', abajo: 'translate(-50%, 0)', centro: 'translate(-50%, -50%)',
  izquierda: 'translate(-100%, -50%)', derecha: 'translate(0, -50%)',
};

function installStyle() {
  const id = 'estilo-estudio-3d';
  if (document.getElementById(id)) return;
  const sheet = document.createElement('style');
  sheet.id = id;
  const halo = css(PALETA.fondo);
  sheet.textContent = `
    .estudio3d { position:absolute; inset:0; isolation:isolate; }
    .estudio3d > canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
    .estudio3d.girable > canvas { cursor:grab; touch-action:none; }
    .estudio3d.girando > canvas { cursor:grabbing; }
    .estudio3d-rotulos { position:absolute; inset:0; pointer-events:none; }
    .estudio3d-rotulos > svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
    .estudio3d-rotulos g, .estudio3d-rotulo { opacity:0; visibility:hidden; transition:opacity .18s, visibility 0s .18s; }
    .estudio3d-rotulos g.visible, .estudio3d-rotulo.visible { opacity:1; visibility:visible; transition:opacity .3s, visibility 0s; }
    .estudio3d-rotulo { position:absolute; left:0; top:0; box-sizing:border-box; font:inherit; font-size:24px; line-height:1.26;
      letter-spacing:-.012em; font-weight:500; color:${css(PALETA.tinta)}; padding:10px 18px 11px; border-radius:12px;
      background:${css(PALETA.superficie)}; box-shadow:0 0 0 1px ${css(PALETA.tinta)}0d, 0 6px 22px -8px ${css(PALETA.tinta)}40;
      width:max-content; max-width:420px; text-wrap:balance; text-align:center; }
    .estudio3d-rotulo strong { font-weight:650; }
    .estudio3d-rotulo.acento { color:${css(PALETA.acento)}; font-weight:600; }
    .estudio3d-rotulo.ok { color:${css(PALETA.ok)}; font-weight:600; }
    .estudio3d-rotulo.plano { background:none; box-shadow:none; padding:0; color:var(--c-eje, #515154);
      text-shadow:0 0 4px ${halo},0 0 8px ${halo},0 0 14px ${halo}; }
    .estudio3d-rotulo.plano strong { color:${css(PALETA.tinta)}; }
  `;
  document.head.append(sheet);
}

function makeLabels(stage, specs, text) {
  const ns = 'http://www.w3.org/2000/svg';
  const layer = document.createElement('div');
  layer.className = 'estudio3d-rotulos';
  const guides = document.createElementNS(ns, 'svg');
  guides.setAttribute('aria-hidden', 'true');
  layer.append(guides);
  const items = specs.map((spec) => {
    const card = document.createElement('div');
    card.className = `etiqueta-3d estudio3d-rotulo ${spec.tone ?? ''}`;
    card.dataset.rotulo = spec.id;
    card.innerHTML = text(spec.id);
    card.style.transform = SIDES[spec.side ?? 'arriba'];
    if (spec.width) card.style.maxWidth = `${spec.width}px`;
    const guide = document.createElementNS(ns, 'g');
    if (spec.line !== false) {
      guide.innerHTML = `<line stroke="${css(PALETA.superficie)}" stroke-width="3.5" stroke-opacity=".9" stroke-linecap="round"/>`
        + `<line stroke="${css(PALETA.tenue)}" stroke-width="1.25"/>`
        + `<circle r="4" fill="${css(PALETA.superficie)}" stroke="${css(PALETA.tinta)}" stroke-width="1.5"/>`;
    }
    guides.append(guide);
    layer.append(card);
    return { dx: 0, dy: 0, ...spec, card, guide };
  });
  stage.append(layer);
  const projected = new THREE.Vector3();
  let timer = 0;
  return {
    place(camera, width, height, anchors) {
      for (const item of items) {
        const anchor = anchors[item.anchor ?? item.id];
        const point = typeof anchor === 'function' ? anchor() : anchor;
        if (!point) continue;
        projected.copy(point).project(camera);
        const x = (projected.x * 0.5 + 0.5) * width, y = (0.5 - projected.y * 0.5) * height;
        item.card.style.left = `${(x + item.dx).toFixed(1)}px`;
        item.card.style.top = `${(y + item.dy).toFixed(1)}px`;
        for (const line of item.guide.querySelectorAll('line')) {
          line.setAttribute('x1', x); line.setAttribute('y1', y);
          line.setAttribute('x2', x + item.dx); line.setAttribute('y2', y + item.dy);
        }
        const dot = item.guide.querySelector('circle');
        dot?.setAttribute('cx', x);
        dot?.setAttribute('cy', y);
      }
    },
    // Los del paso salen cuando la cámara ya casi ha llegado; los demás se van enseguida.
    show(step, delay) {
      clearTimeout(timer);
      const set = (only) => {
        for (const item of items) {
          const on = item.steps.includes(step);
          if (only && on) continue;
          item.card.classList.toggle('visible', on);
          item.guide.classList.toggle('visible', on);
        }
      };
      if (delay > 0) { set(true); timer = setTimeout(set, delay); } else set(false);
    },
    card: (id) => items.find((item) => item.id === id)?.card,
    dispose() { clearTimeout(timer); layer.remove(); },
  };
}

// `count` copias de un molde que no está en la escena, con una InstancedMesh por pieza. Para cada copia se coloca el
// molde y place(i) apunta dónde queda cada pieza; al final, commit(). of(pieza) da sus copias, para los colores.
export function replicate(scene, mold, count) {
  const pieces = new Map();
  mold.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const copies = new THREE.InstancedMesh(mesh.geometry, mesh.material, count);
    copies.castShadow = mesh.castShadow;
    copies.receiveShadow = true;
    copies.frustumCulled = false;
    pieces.set(mesh, copies);
    scene.add(copies);
  });
  return {
    of: (mesh) => pieces.get(mesh),
    place(i) {
      mold.updateMatrixWorld(true);
      for (const [mesh, copies] of pieces) copies.setMatrixAt(i, mesh.matrixWorld);
    },
    commit() { for (const copies of pieces.values()) copies.instanceMatrix.needsUpdate = true; },
  };
}

function releaseScene(scene) {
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
}

export function createStudio(container, options, config) {
  installStyle();
  const { steps, fov = 24, clip = [1, 400], labels: specs = [], texts = {}, drag = null } = config;
  const isStatic = options.static === true;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stepIndex = (n) => clamp(Math.trunc(Number(n)) || 0, 0, steps - 1);
  const previous = { position: container.style.position, role: container.getAttribute('role'),
    label: container.getAttribute('aria-label'), ready: container.dataset.ready };
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.setAttribute('role', 'img');
  delete container.dataset.ready;

  const stage = document.createElement('div');
  stage.className = 'estudio3d';
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, ...(isStatic ? { preserveDrawingBuffer: true } : {}) });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(PALETA.fondo, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.append(renderer.domElement);
  container.append(stage);

  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.83;
  const camera = new THREE.PerspectiveCamera(fov, 2, clip[0], clip[1]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ color: PALETA.tinta, opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const { position: from, target: to, size, radius = 5 } = config.light;
  const key = new THREE.DirectionalLight(PALETA.superficie, 2.1);
  key.position.set(...from);
  key.target.position.set(...to);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = radius;
  key.shadow.blurSamples = 14;
  key.shadow.bias = -0.0006;
  const reach = key.position.distanceTo(key.target.position);
  Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: Math.max(0.5, reach - 2.5 * size), far: reach + 2.5 * size });
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key, key.target);

  const text = (id) => container.querySelector(`:scope > [data-etiqueta="${id}"]`)?.innerHTML ?? texts[id] ?? '';
  const labels = makeLabels(stage, specs, text);

  // ── Estado ──
  const state = { turnAz: 0, turnEl: 0 }, tweens = new Map();
  let current = stepIndex(options.step ?? (isStatic ? steps - 1 : 0));
  let width = 0, height = 0, environment = null, frameId = null, last = null;
  let running = false, fresh = true, disposed = false, ready = true, hooks = null, shadows = true;
  const still = () => isStatic || motion.matches;

  // Lleva un valor del estado a `to`; un cambio sin duración es inmediato.
  function go(name, target, duration = 0, delay = 0, ease = 'suave') {
    if (!(duration > 0) || state[name] === undefined) { tweens.delete(name); state[name] = target; return; }
    if (state[name] === target && !tweens.has(name)) return;
    tweens.set(name, { from: state[name], to: target, start: null, duration: duration * 1000, delay: delay * 1000, ease: EASES[ease] });
  }

  function advance(now) {
    for (const [name, tween] of tweens) {
      tween.start ??= now;
      const t = clamp((now - tween.start - tween.delay) / tween.duration, 0, 1);
      state[name] = lerp(tween.from, tween.to, tween.ease(t));
      if (t === 1) tweens.delete(name);
    }
    return tweens.size > 0;
  }

  // Cámara que mira a `at` desde ese acimut y esa elevación (grados), a la distancia a la que cabe `fit`.
  function view(at, fit, az, el, angle = fov) {
    const tan = Math.tan(degToRad(angle / 2)), aspect = width / height || 2;
    return { x: at.x, y: at.y, z: at.z, dist: Math.max(fit[1] / (2 * tan), fit[0] / (2 * tan * aspect)), az, el, fov: angle };
  }

  function draw() {
    if (!width || !height || disposed || !hooks) return;
    if (!environment) {
      const generator = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
      environment = generator.fromScene(room, 0.035, 0.1, 100, { size: 128 });
      scene.environment = environment.texture;
      room.traverse((object) => { if (object.isInstancedMesh) object.dispose(); });
      room.dispose();
      generator.dispose();
    }
    hooks.apply();
    const el = degToRad(state.el + state.turnEl), az = degToRad(state.az + state.turnAz), flat = state.dist * Math.cos(el);
    camera.position.set(state.x + flat * Math.sin(az), state.y + state.dist * Math.sin(el), state.z + flat * Math.cos(az));
    camera.lookAt(state.x, state.y, state.z);
    camera.fov = state.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    labels.place(camera, width, height, hooks.anchors ?? {});
    if (ready) container.dataset.ready = '1';
  }

  function tick(now) {
    frameId = null;
    if (disposed || !hooks) return;
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    const changed = tweens.size > 0, moving = advance(now);
    const alive = running && !still() && hooks.animate?.(dt) === true;
    renderer.shadowMap.needsUpdate = changed || shadows;
    shadows = false;
    draw();
    if (moving || alive) request(); else last = null;
  }
  function request() {
    if (frameId === null && !disposed) frameId = requestAnimationFrame(tick);
  }
  // Pide un dibujo con las sombras rehechas: ha cambiado algo que no son las transiciones ni animate().
  function schedule() {
    shadows = true;
    request();
  }

  function step(n) {
    if (disposed || !hooks) return;
    const before = current;
    current = stepIndex(n);
    release();
    const enters = fresh;
    const snap = still() || !running || !width;
    fresh = false;
    const intro = enters && !snap ? hooks.intro?.(current) : null;
    for (const [name, value] of Object.entries(intro ?? {})) go(name, value);
    for (const [name, value] of Object.entries(hooks.targets(current, before))) {
      const [target, duration = FLIGHT, delay = 0, ease = 'suave'] = [value].flat();
      // Al entrar, lo que no sale en la presentación de la escena aparece ya colocado.
      if (snap || (enters && !(intro && name in intro))) go(name, target);
      else go(name, target, duration, delay, ease);
    }
    for (const name of ['turnAz', 'turnEl']) go(name, 0, snap ? 0 : FLIGHT);
    hooks.changed?.(current, before, snap);
    labels.show(current, snap ? 0 : FLIGHT * 700);
    container.setAttribute('aria-label', hooks.describe(current));
    schedule();
  }

  function resize() {
    if (disposed) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // La vista depende de la forma del contenedor: se recoloca sin vuelo.
    if (hooks) {
      const target = hooks.targets(current, current);
      for (const name of CAMERA) if (name in target) go(name, [target[name]].flat()[0]);
    }
    schedule();
  }

  // ── Girar con el ratón ──
  let grab = null;
  const turnable = () => Boolean(drag) && !isStatic && drag.steps.includes(current);
  function press(event) {
    if (!running || event.button !== 0 || !turnable()) return;
    grab = { x: event.clientX, y: event.clientY, az: state.turnAz, el: state.turnEl };
    tweens.delete('turnAz');
    tweens.delete('turnEl');
    renderer.domElement.setPointerCapture(event.pointerId);
    stage.classList.add('girando');
  }
  function move(event) {
    if (!grab) return;
    const [low, high] = drag.el;
    state.turnAz = clamp(grab.az - (event.clientX - grab.x) * 0.22, -drag.az, drag.az);
    state.turnEl = clamp(grab.el + (event.clientY - grab.y) * 0.16, low - state.el, high - state.el);
    request();
  }
  function release() {
    grab = null;
    stage.classList.remove('girando');
    stage.classList.toggle('girable', turnable());
  }
  if (drag && !isStatic) {
    renderer.domElement.addEventListener('pointerdown', press);
    renderer.domElement.addEventListener('pointermove', move);
    for (const name of ['pointerup', 'pointercancel']) renderer.domElement.addEventListener(name, release);
  }

  const observer = new ResizeObserver(resize);
  const studio = {
    THREE, scene, camera, renderer, floor, key, state, isStatic, view, go, schedule,
    get step() { return current; },
    get still() { return still(); },      // sin transiciones: modo estático o movimiento reducido
    get width() { return width; },
    get height() { return height; },
    // Los rótulos del paso n sin cambiar de paso (null: ninguno), y la tarjeta de un rótulo, para cambiar su texto.
    showLabels(n, delay = 0) { labels.show(n, delay); },
    label: (id) => labels.card(id),
    // Falso mientras la escena espera sus datos: data-ready no llega hasta que los dibuja.
    set ready(value) { ready = value; if (value) schedule(); },
    run(given) {
      hooks = given;
      resize();
      for (const [name, value] of Object.entries(hooks.targets(current, current))) state[name] = [value].flat()[0];
      labels.show(current, 0);
      release();
      hooks.changed?.(current, current, true);
      container.setAttribute('aria-label', hooks.describe(current));
      observer.observe(stage);
      schedule();
      return {
        steps,
        // Al entrar en la diapositiva, la escena sale en su paso (con su presentación, si la tiene).
        start() { if (!disposed && !isStatic) { running = true; fresh = true; } },
        stop() { running = false; release(); },
        step,
        dispose() {
          if (disposed) return;
          disposed = true;
          running = false;
          if (frameId !== null) cancelAnimationFrame(frameId);
          observer.disconnect();
          hooks.dispose?.();
          labels.dispose();
          scene.environment = null;
          environment?.dispose();
          releaseScene(scene);
          renderer.dispose();
          renderer.forceContextLoss();
          stage.remove();
          container.style.position = previous.position;
          for (const [attr, value] of [['role', previous.role], ['aria-label', previous.label], ['data-ready', previous.ready]]) {
            if (value == null) container.removeAttribute(attr); else container.setAttribute(attr, value);
          }
        },
      };
    },
  };
  return studio;
}
