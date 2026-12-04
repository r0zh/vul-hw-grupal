// Estructura de index.html: lo que el motor (js/deck.js), la vista del ponente
// y la guía de estilo dan por hecho. Falla si al editar una diapositiva se
// rompe alguna de esas reglas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { vosotros } from '../js/figuras/recuerdo.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const slides = [...html.matchAll(/<section class="diapo[^"]*"([^>]*)>([\s\S]*?)<\/section>/g)].map((m) => ({
  attrs: Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  body: m[2],
}));
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&[#\w]+;/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => text(s).split(' ').filter(Boolean).length;
const withoutNotes = (s) => s.replace(/<aside class="notas"[^>]*>[\s\S]*?<\/aside>/g, '');

test('cada diapositiva tiene id único, título, sección y notas de 3 a 6 viñetas', () => {
  assert.ok(slides.length >= 15, `solo hay ${slides.length} diapositivas`);
  const ids = slides.map((s) => s.attrs.id);
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  for (const s of slides) {
    assert.ok(s.attrs.id && s.attrs['data-titulo'], `diapositiva sin id o sin data-titulo: ${s.attrs.id}`);
    assert.ok('data-seccion' in s.attrs, `${s.attrs.id}: falta data-seccion`);
    const notes = s.body.match(/<aside class="notas"([^>]*)>([\s\S]*?)<\/aside>/);
    assert.ok(notes, `${s.attrs.id}: sin notas`);
    assert.match(notes[1], /data-quien="[^"]+"/, `${s.attrs.id}: las notas no dicen quién presenta`);
    assert.match(notes[1], /data-tiempo="[^"]+"/, `${s.attrs.id}: las notas no dicen cuánto tiempo`);
    const items = (notes[2].match(/<li\b/g) ?? []).length;
    assert.ok(items >= 3 && items <= 6, `${s.attrs.id}: ${items} viñetas en las notas`);
  }
});

test('data-pasos cubre todos los data-paso y data-solo', () => {
  for (const s of slides) {
    const steps = Number(s.attrs['data-pasos'] ?? 0);
    const used = [...s.body.matchAll(/data-(?:paso|solo)="(\d+)"/g)].map((m) => Number(m[1]));
    for (const k of used) assert.ok(k <= steps, `${s.attrs.id}: usa el paso ${k} y data-pasos es ${steps}`);
    if ('data-paso-pdf' in s.attrs) assert.ok(Number(s.attrs['data-paso-pdf']) <= steps, `${s.attrs.id}: data-paso-pdf fuera de rango`);
  }
});

test('el orden de las diapositivas es el del guion (NARRATIVA.md)', () => {
  // El índice va justo tras la portada; después, el juego de las monedas y sus 256 monedas; el puente juego → ataque,
  // antes de elegir la clave y votar.
  const order = ['portada', 'indice', 'juego', 'candidatos', 'montaje', 'spa', 'punto-de-ataque', 'fuga',
    'dpa-cpa', 'puente', 'caso', 'pregunta', 'apuesta', 'demo', 'atacante', 'por-dentro', 'resultados', 'mapa',
    'contramedidas', 'conclusiones', 'preguntas'];
  assert.deepEqual(slides.slice(0, order.length).map((s) => s.attrs.id), order);
  const script = readFileSync(new URL('../NARRATIVA.md', import.meta.url), 'utf8');
  const schedule = [...script.matchAll(/^\| \d+ \| `([\w-]+)` \|/gm)].map((row) => row[1]);
  assert.deepEqual(schedule, order, 'el guion de los ponentes sigue un orden distinto');
  for (const s of slides.slice(order.length)) assert.equal(s.attrs['data-seccion'], 'Anexos', `${s.attrs.id} va tras las preguntas`);
  assert.equal(slides.at(-1).attrs.id, 'anexo-cuentas', 'la fórmula del CPA va en el último anexo');
  const juego = slides.find((s) => s.attrs.id === 'juego').body;
  assert.match(juego, /data-modulo="js\/figuras\/juego-monedas\.js"/);
  assert.doesNotMatch(withoutNotes(juego), /<p\b/, 'el juego no lleva más texto que el título');
});

test('las diapositivas principales no llevan fórmulas', () => {
  // ρ, |ρ|, HW(…) y √ solo en los anexos; en las principales se dice «parecido» y «número de unos».
  for (const s of slides.filter((x) => x.attrs['data-seccion'] !== 'Anexos')) {
    assert.doesNotMatch(text(withoutNotes(s.body)), /ρ|√|HW\(|SBox\(/, `${s.attrs.id}: fórmula en una diapositiva principal`);
  }
});

test('«Resultados» recuerda la partida del juego', () => {
  assert.equal(vosotros(1, true), 'Vosotros: <b>1 tirada</b>');
  assert.equal(vosotros(888, true), 'Vosotros: <b>888 tiradas</b>');
  assert.equal(vosotros(40, false), 'Vosotros: <b>40 tiradas</b>, sin acertar');
  assert.equal(vosotros(38, true, true), 'Vosotros: <b>38 tiradas</b>, con suerte');
  assert.match(html, /<span class="recuerdo-juego">[^<]*<b>[^<]+<\/b><\/span><br>El ataque: <b>unas 100 trazas<\/b>/);
});

test('poco texto: títulos de 8 palabras y párrafos de 25 como mucho', () => {
  for (const s of slides) {
    const body = withoutNotes(s.body);
    for (const [, h] of body.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)) {
      assert.ok(words(h) <= 8, `${s.attrs.id}: título de ${words(h)} palabras: «${text(h)}»`);
    }
    for (const [, p] of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
      assert.ok(words(p) <= 25, `${s.attrs.id}: párrafo de ${words(p)} palabras: «${text(p)}»`);
    }
    assert.ok(!/—/.test(text(body)), `${s.attrs.id}: raya «—» en la diapositiva`);
  }
});

test('los módulos son rutas relativas a presentacion/ y las escenas 3D llevan póster', () => {
  const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));
  for (const [, tag] of html.matchAll(/(<div class="escena(?:\s[^"]*)?"[^>]*>)/g)) {
    const path = tag.match(/data-modulo="([^"]+)"/)?.[1];
    assert.ok(path && /^js\/[\w/-]+\.js$/.test(path), `módulo mal escrito: ${tag}`);
    assert.ok(exists(path), `no existe el módulo ${path}`);
    const backup = tag.match(/data-respaldo="([^"]+)"/)?.[1];
    if (backup) assert.ok(exists(backup), `no existe el respaldo ${backup}`);
  }
  for (const [, block] of html.matchAll(/(<div class="escena(?:\s[^"]*)?"[^>]*data-3d[^>]*>[\s\S]*?<\/div>)/g)) {
    assert.match(block, /<img class="poster" src="img\/escenas\/[\w-]+-paso\d\.png"/, `escena 3D sin póster: ${block.slice(0, 90)}`);
  }
  for (const [, src] of html.matchAll(/<img class="poster" src="([^"]+)"/g)) assert.ok(exists(src), `no existe el póster ${src}`);
});

test('las 256 monedas son un adelanto: un candidato por moneda, 16 partidas y nada de la equivalencia entera', () => {
  const at = slides.findIndex((s) => s.attrs.id === 'candidatos');
  assert.equal(slides[at - 1]?.attrs.id, 'juego', 'las 256 monedas van justo después del juego');
  const slide = slides[at], body = withoutNotes(slide.body), screen = text(body);
  const scene = readFileSync(new URL('../js/escenas/candidatos.js', import.meta.url), 'utf8');
  assert.match(body, /<div class="escena candidatos" data-modulo="js\/escenas\/candidatos\.js"[^>]*data-3d/);
  assert.equal(Number(slide.attrs['data-pasos']), Number(scene.match(/^const STEPS = (\d+);/m)[1]) - 1,
    'data-pasos no es el número de pasos de js/escenas/candidatos.js');
  // La frase de las 16 partidas es la misma en la diapositiva y en la escena (la escena la usa sin la diapositiva).
  const sentence = body.match(/<template data-etiqueta="partidas">([^<]+)<\/template>/)?.[1];
  assert.ok(sentence && scene.includes(`partidas: '${sentence}'`), 'la frase de las 16 partidas no es la de la escena');
  // «Candidato» una vez como mucho; qué son la tirada, la trampa y la franja se cuenta en el puente.
  assert.ok((screen.match(/candidat/gi) ?? []).length <= 1, '«candidato» sale más de una vez');
  assert.doesNotMatch(screen, /tirada|trampa|franja|traza|azar/i, 'la equivalencia entera es la del puente');
  // 16 partidas de 256, no 256 elevado a 16.
  assert.doesNotMatch(body, /elevad|<sup>|\^|256\s*×|×\s*256/, 'los candidatos no se multiplican');
  const notes = slide.body.match(/<aside class="notas"([^>]*)>([\s\S]*?)<\/aside>/);
  assert.match(notes[1], /data-quien="Juan Diego"/);
  assert.match(notes[2], /esquema/, 'las notas tienen que decir que es un esquema y no una medida');
});

// ── Lo que pide la rúbrica de la exposición (docs/enunciado.md) ──

test('las partes del índice son las de la tira de abajo, y solo las diapositivas de antes del índice quedan sin parte', () => {
  // La tira «en qué parte estamos» (js/deck.js) sale de los data-seccion, en su orden.
  const sections = [...new Set(slides.map((s) => s.attrs['data-seccion']).filter((x) => x && x !== 'Anexos'))];
  const index = slides.find((s) => s.attrs.id === 'indice');
  const listed = [...index.body.matchAll(/<li><span class="n">\d<\/span><b>(.+?)<\/b>/g)].map((m) => m[1].replace(/<wbr>/g, ''));
  assert.deepEqual(listed, sections, 'el índice y los data-seccion no dicen las mismas partes');
  assert.match(html, /<section class="diapo indice"[^>]*\sdata-partes[\s>]/, 'el índice tiene que enseñar la tira (data-partes)');
  const at = slides.indexOf(index);
  slides.forEach((s, i) => { if (i > at) assert.ok(s.attrs['data-seccion'], `${s.attrs.id}: después del índice, toda diapositiva tiene parte`); });
});

test('hay un mapa conceptual y las fuentes principales salen en pantalla', () => {
  const map = withoutNotes(slides.find((s) => s.attrs.id === 'mapa').body);
  assert.match(map, /<svg[^>]*role="img"[^>]*aria-label="Mapa conceptual/, 'el mapa lleva su descripción');
  for (const concept of ['de la clave', 'intermedio', 'El consumo', 'Las trazas', 'correcto', 'Enmascarar', 'Ocultar', 'Renovar la clave']) {
    assert.ok(map.includes(concept), `en el mapa falta «${concept}»`);
  }
  assert.equal((map.match(/medido en nuestra placa/g) ?? []).length, 1, 'en el mapa, solo una defensa está medida');
  const before = slides.slice(0, slides.findIndex((s) => s.attrs.id === 'montaje')).map((s) => withoutNotes(s.body)).join(' ');
  assert.match(before, /Mishra y S\. K\. Sahay/, 'el artículo base se cita antes de empezar el desarrollo');
  const cpa = withoutNotes(slides.find((s) => s.attrs.id === 'dpa-cpa').body);
  assert.match(cpa, /Brier et al\., 2004/);
  assert.match(cpa, /Kocher et al\., 1999/);
});

test('la página del móvil (sala.html) no carga nada de fuera y ofrece las apuestas de la diapositiva', () => {
  const page = readFileSync(new URL('../sala.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(page, /(?:src|href)\s*=\s*["']?(?:https?:)?\/\//, 'la página del público no puede depender de otra web');
  assert.doesNotMatch(page, /<link\b|<script\b[^>]*\bsrc=|@import|url\(/, 'todo va dentro de la página');
  const phone = [...page.matchAll(/data-apuesta="(\d+)"/g)].map((m) => m[1]);
  const slide = [...slides.find((s) => s.attrs.id === 'apuesta').body.matchAll(/data-valor="(\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(phone, slide, 'el móvil y la diapositiva 12 no ofrecen las mismas apuestas');
  const server = readFileSync(new URL('../../captura/sala.py', import.meta.url), 'utf8').match(/^BETS = \(([^)]*)\)/m)[1];
  assert.deepEqual(server.split(',').map((x) => x.trim().replaceAll('_', '')), slide, 'captura/sala.py no acepta las mismas apuestas');
  for (const view of ['conectando', 'elige', 'guardado', 'testigo', 'cerrada', 'fuera', 'leido']) {
    assert.ok(page.includes(`data-vista="${view}"`), `a la página del móvil le falta la vista «${view}»`);
  }
});

test('en el montaje, la mesa de laboratorio va antes que el vídeo, después lo acompaña en un recuadro y al final la CW1101 del vídeo se la traga', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const slide = slides.find((x) => x.attrs.id === 'montaje');
  const steps = Number(slide.attrs['data-pasos']);
  const body = withoutNotes(slide.body);
  // La escena 3D: sus pasos son los de la diapositiva, y desde INSET compone para el recuadro.
  const scene = read('js/escenas/mesa.js');
  const constant = (name) => Number(scene.match(new RegExp(`^const ${name} = (\\d+);`, 'm'))?.[1]);
  assert.equal(steps, constant('STEPS') - 1, 'data-pasos no es el número de pasos de js/escenas/mesa.js');
  const wait = constant('INSET'), gulp = constant('TRAGO');
  assert.equal(gulp, steps, 'el trago es el último paso de la diapositiva');
  // El vídeo espera esos pasos escondido, y su respaldo en 3D lleva los mismos pasos, con los trozos en su orden.
  const video = body.match(/<div class="escena montaje-placa"[^>]*>/)?.[0] ?? '';
  assert.match(video, new RegExp(`data-paso="${wait}"`), 'el vídeo sale cuando la mesa pasa al recuadro');
  const options = JSON.parse(video.match(/data-opciones='([^']+)'/)[1]);
  assert.equal(options.espera, wait, '«espera» son los pasos de la mesa a toda la diapositiva');
  assert.equal(options.orden.length, steps + 1, 'el respaldo necesita un paso de la placa por cada paso de la diapositiva');
  assert.deepEqual(options.orden.slice(wait, gulp), [3, 4, 2, 1, 0], 'el respaldo sigue el orden de los trozos del vídeo');
  for (const id of ['victima', 'shunt', 'adc', 'capturador', 'regalado']) {
    assert.match(body, new RegExp(`<template data-etiqueta="${id}">`), `falta la etiqueta «${id}» del vídeo`);
  }
  // La mesa va después del vídeo en el HTML, en su marco: deck.css la encoge con «.montaje-placa.visible ~ .mesa-marco > .mesa».
  const bench = body.match(/<div class="escena mesa"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? '';
  assert.match(bench, /data-modulo="js\/figuras\/mesa\.js"[^>]*data-3d/);
  assert.match(body, /<\/div>\s*<div class="mesa-marco">\s*<div class="escena mesa"/, 'la mesa va en su marco, que es hermano del vídeo');
  assert.ok(body.indexOf('class="mesa-marco"') > body.indexOf('class="escena montaje-placa"'), 'la mesa tiene que ir después del vídeo');
  const css = read('css/deck.css');
  const shrunk = '\\.montaje-placa\\.visible ~ \\.mesa-marco > \\.mesa \\{';
  assert.match(css, new RegExp(shrunk), 'falta la regla que pasa la mesa al recuadro');
  // La ventana que la escena compone es la que deja ver la máscara del recuadro.
  const size = css.match(/\.montaje \.mesa-marco \{[^}]*?width: (\d+)px;\s*height: (\d+)px;/);
  const mask = css.match(new RegExp(`${shrunk}[^}]*mask-size: (\\d+)px (\\d+)px;`));
  assert.ok(size && mask, 'deck.css no dice el tamaño de la mesa o el de su ventana');
  const [fw, fh] = JSON.parse(bench.match(/data-opciones='([^']+)'/)[1]).ventana;
  assert.ok(Math.abs(fw - mask[1] / size[1]) < 0.001 && Math.abs(fh - mask[2] / size[2]) < 0.001,
    `la ventana de data-opciones (${fw} × ${fh}) no es la de deck.css (${mask[1]} × ${mask[2]} de ${size[1]} × ${size[2]})`);
  // Los rótulos de index.html son de los que la escena sabe colocar.
  const known = new Set([...scene.matchAll(/^  \{ id: '(\w+)', steps:/gm)].map((m) => m[1]));
  const labels = [...bench.matchAll(/<template data-etiqueta="(\w+)">/g)].map((m) => m[1]);
  assert.ok(labels.length >= known.size, 'faltan rótulos de la mesa');
  for (const id of labels) assert.ok(known.has(id), `js/escenas/mesa.js no tiene el rótulo «${id}»`);
  // La pregunta a la sala, con el chip solo; y bajo el recuadro, una frase por paso del vídeo.
  assert.match(body, /<p class="mesa-pregunta" data-solo="0">¿[^<]+\?<\/p>/);
  const side = body.match(/<div class="montaje-lado"[^>]*>[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? '';
  assert.match(side, new RegExp(`^<div class="montaje-lado" data-paso="${wait}">`), 'la columna del recuadro sale con el vídeo');
  for (let k = 0; k <= steps; k++) {
    assert.equal(side.includes(`<p data-solo="${k}">`), k >= wait && k < gulp, `frase bajo el recuadro en el paso ${k}`);
  }
  // El trago: una marca que sale en su paso hace que deck.css quite la tarjeta del vídeo, que se queda.
  assert.match(body, new RegExp(`<i class="mesa-trago" data-paso="${gulp}"`), 'falta la marca del trago');
  assert.match(css, /\.mesa-trago\.visible\) > \.montaje-placa :is\(\.cine-card, \.cine-guias\) \{\s*opacity: 0;/,
    'en el trago se queda la tarjeta del vídeo');
  // La escena sabe dónde está el vídeo y dónde queda encogida: con data-trago, deck.css le quita la transformación y la
  // máscara del recuadro tiene que caer donde caía, en px del contenedor sin transformar.
  const trago = JSON.parse(bench.match(/data-opciones='([^']+)'/)[1]).trago;
  assert.ok(video.includes(`class="escena ${trago.en.slice(1)}"`), 'el trago no apunta al contenedor del vídeo');
  const block = (selector) => css.match(new RegExp(`${selector}[^{]*\\{([^}]*)\\}`))?.[1] ?? '';
  const move = block(shrunk.slice(0, -3)).match(/transform: translate\((-?\d+)px, (-?\d+)px\) scale\(([\d.]+)\);/);
  assert.match(block('\\.montaje \\.mesa '), /transform-origin: 100% 0;/, 'la mesa se encoge hacia su esquina de arriba a la derecha');
  assert.ok(move, 'deck.css no dice cómo se encoge la mesa');
  const [width, height] = [Number(size[1]), Number(size[2])], k = Number(move[3]);
  assert.deepEqual(trago.recuadro, [width - k * width + Number(move[1]), Number(move[2]), k], '«recuadro» no es la transformación de deck.css');
  const open = block('\\.mesa-marco > \\.mesa\\[data-trago\\] ');
  assert.match(open, /transform: none;/);
  assert.match(open, /transition: none;/, 'al entrar en el trago, el contenedor tiene que cambiar de golpe');
  const place = open.match(/mask-position: (\d+)px (\d+)px;/), sized = open.match(/mask-size: (\d+)px (\d+)px;/);
  const [x0, y0] = trago.recuadro;
  assert.deepEqual([place?.[1], place?.[2], sized?.[1], sized?.[2]].map(Number),
    [x0 + (k * (width - mask[1])) / 2, y0 + (k * (height - mask[2])) / 2, k * mask[1], k * mask[2]], 'la máscara del trago no cae en el recuadro');
  assert.match(block('\\.mesa\\[data-trago="suelta"\\] '), /mask-image: none;/, 'cuando vuelan las piezas, la mesa no tiene que tener máscara');
  // La cámara del vídeo que usa la escena para encontrar las piezas de la placa lleva las anclas de video/v2.json a su sitio.
  const cam = scene.match(/^const VIDEO = \{ size: \[(\d+), (\d+)\], eye: \[([^\]]+)\], target: \[([^\]]+)\], fov: ([\d.]+)/m);
  assert.ok(cam, 'js/escenas/mesa.js no dice la cámara del vídeo');
  const [W, H] = [Number(cam[1]), Number(cam[2])], eye = cam[3].split(',').map(Number), aim = cam[4].split(',').map(Number);
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0);
  const unit = (a) => a.map((v) => v / Math.hypot(...a));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ahead = unit(sub(aim, eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
  const half = Math.tan((Number(cam[5]) * Math.PI) / 360);
  const v2 = JSON.parse(read('video/v2.json'));
  assert.deepEqual([v2.width, v2.height], [W, H], 'la imagen del vídeo no es la de js/escenas/mesa.js');
  const anchors = { victima: [1.8, 2.7, -23.65], shunt: [5.7, 3.41, -21.3], adc: [1.6, 2.7, -1.55], capturador: [0.2, 3.1, 11.65] };
  for (const [id, point] of Object.entries(anchors)) {
    const d = sub(point, eye), z = dot(d, ahead);
    const at = [0.5 + dot(d, right) / z / (2 * half * (W / H)), 0.5 - dot(d, up) / z / (2 * half)];
    const json = v2.anchors[id][v2.bucle[0]];
    assert.ok(Math.hypot(at[0] - json[0], at[1] - json[1]) < 0.002, `el ancla «${id}» no cae en su sitio con la cámara de la escena`);
  }
  // El PDF se queda en el recuadro: la foto fija del trago diría menos que la del vídeo con su rótulo.
  assert.equal(Number(slide.attrs['data-paso-pdf']), gulp - 1);
});

// ── Las escenas 3D del cierre (js/escenas/estudio.js) ──

const readFile = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// Pasos de la escena, rótulos que sabe colocar y rótulos y opciones que trae la diapositiva.
function closingScene(slideId, name) {
  const slide = slides.find((s) => s.attrs.id === slideId);
  const body = withoutNotes(slide.body);
  const block = body.match(new RegExp(`<div class="escena ${name}"[^>]*>[\\s\\S]*?</div>`))?.[0] ?? '';
  const scene = readFile(`js/escenas/${name}.js`);
  // El contenedor se llama como la escena: una regla suelta para otra cosa con ese nombre lo descoloca.
  assert.doesNotMatch(readFile('css/deck.css'), new RegExp(`^\\.${name}(?![\\w-])`, 'm'), `en deck.css hay reglas de «.${name}» fuera de «.escena.${name}»`);
  return {
    body,
    steps: Number(slide.attrs['data-pasos'] ?? 0),
    sceneSteps: Number(scene.match(/^const STEPS = (\d+);/m)?.[1]),
    known: [...scene.matchAll(/^  \{ id: '(\w+)', steps:/gm)].map((m) => m[1]).sort(),
    labels: [...block.matchAll(/<template data-etiqueta="(\w+)">/g)].map((m) => m[1]).sort(),
    options: JSON.parse(block.match(/data-opciones='([^']+)'/)?.[1] ?? '{}'),
    block,
  };
}

test('la respuesta de la apuesta y su sonido salen con su panel, y no antes, con el recuento', async (t) => {
  const panel = Number(slides.find((s) => s.attrs.id === 'resultados').body.match(/<div class="panel respuesta" data-paso="(\d+)">/)[1]);
  const curves = JSON.parse(readFileSync(new URL('../../web/data/nano-curvas.json', import.meta.url), 'utf8'));
  const { closestOption, mount } = await import('../js/figuras/apuesta.js');
  const cues = [], answer = { textContent: '' };
  let drawn = 0;
  const icon = { classList: { toggle() {} }, cloneNode: () => icon, replaceWith() { drawn += 1; } };
  const container = { dataset: {}, querySelector: (q) => (q === 'p' ? answer : icon) };
  const fake = (name, value) => {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => { if (before) Object.defineProperty(globalThis, name, before); else delete globalThis[name]; });
  };
  fake('fetch', async () => ({ json: async () => curves }));
  fake('sessionStorage', { getItem: () => String(closestOption(curves.series.tinyaes.n90)) }); // la clase acierta
  fake('window', { deck: { cue: (name) => cues.push(name) } });

  const inst = mount(container, { modo: 'resolver' });
  while (!container.dataset.ready) await new Promise((r) => { setImmediate(r); });
  inst.start();
  // Como js/deck.js: recorta el paso a los que tiene la figura y solo la avisa si cambia.
  let last;
  const go = (n) => { const p = Math.min(n, inst.steps - 1); if (p !== last) inst.step(last = p); };
  for (let n = 0; n < panel; n += 1) {
    go(n);
    assert.deepEqual([drawn, cues], [0, []], `la respuesta sale en el paso ${n}, con el panel aún oculto`);
  }
  go(panel);
  assert.deepEqual([drawn, cues], [1, ['success']], 'al salir el panel no se dibuja el check o no suena el acierto');
  assert.match(answer.textContent, /acertasteis/);
});

test('en los resultados, las claves y el recuento van en el mismo paso, y la respuesta, después', () => {
  const slide = slides.find((s) => s.attrs.id === 'resultados');
  const body = withoutNotes(slide.body), steps = Number(slide.attrs['data-pasos'] ?? 0);
  assert.match(body, /<div class="escena claves" data-modulo="js\/figuras\/claves\.js"><\/div>/);
  // Los dos módulos tienen un paso más que la espera: si no, con → a mitad del recuento sale ya la respuesta.
  assert.equal(steps, 2);
  for (const path of ['js/figuras/recuento.js', 'js/figuras/claves.js']) {
    assert.match(readFile(path), new RegExp(`^    steps: ${steps + 1},`, 'm'), path);
  }
  assert.match(body, /<div class="escena recuento" data-paso="1" data-modulo="js\/figuras\/recuento\.js">/);
  const answer = body.match(/<div class="panel respuesta" data-paso="2">[\s\S]*$/)?.[0] ?? '';
  assert.match(answer, /js\/figuras\/apuesta\.js/);
  assert.match(answer, /js\/figuras\/recuerdo\.js/);
  // El recuento y la escena comparten el horario y las medidas.
  for (const path of ['js/figuras/recuento.js', 'js/figuras/claves.js']) assert.match(readFile(path), /from '\.\/repeticiones\.js'/);
  // La respuesta cambia con la apuesta de la clase: si la fila no tiene alto fijo, mueve la escena.
  assert.match(readFile('css/deck.css'), /\.marcas \{[^}]*height: \d+px/);
});

test('en el mapa, cada eslabón tiene su defensa y los textos van en los píxeles de la escena', () => {
  const { body, steps, sceneSteps, block } = closingScene('mapa', 'cadena');
  assert.match(block, /data-modulo="js\/figuras\/mapa\.js"[^>]*data-3d/);
  assert.equal(steps, sceneSteps - 1, 'data-pasos no es el número de pasos de js/escenas/cadena.js');
  const scene = readFile('js/escenas/cadena.js'), css = readFile('css/deck.css');
  const chains = Number(scene.match(/\bCHAINS = (\d+);/)[1]);
  assert.deepEqual([...body.matchAll(/<button type="button" class="eslabon" style="--k:(\d)"/g)].map((m) => Number(m[1])),
    Array.from({ length: chains }, (_, k) => k), 'un botón por cadena, en su orden');
  // Las tarjetas salen de una en una (mapa.js) en los pasos de cerca, y todas en el último.
  assert.equal((body.match(new RegExp(`<li class="panel" data-paso="${steps}"><h3>`, 'g')) ?? []).length, chains, 'una defensa por cadena');
  assert.equal(steps, chains + 1, 'un paso de cerca por defensa, más el de la cadena entera y el final');
  // 100 px por unidad: la distancia entre dos peanas es la que hay entre dos eslabones.
  const gap = Math.round(100 * Number(scene.match(/^const GAP = ([\d.]+);/m)[1]));
  assert.match(css, new RegExp(`\\.eslabon \\{[^}]*var\\(--k\\) \\* ${gap}px`));
  assert.match(css, /\.mapa-lienzo > \.escena, \.mapa-svg \{[^}]*width: 1920px; height: 440px;/);
  assert.match(body, /<svg class="aes mapa-svg" viewBox="0 0 1920 440"/);
  // Los bytes de las miniaturas son los de la diapositiva 8.
  const [, message, key] = scene.match(/^const MESSAGE = (0x\w\w), KEY = (0x\w\w),/m);
  const example = readFile('js/escenas/byte.js');
  assert.ok(example.includes(`const KEY = ${key};`) && example.includes(`const SEQUENCE = [${message},`));
});

test('en las defensas, cada montaña cae sobre su tarjeta', () => {
  const { body, steps, sceneSteps, known, labels, options, block } = closingScene('contramedidas', 'defensas');
  assert.match(block, /data-modulo="js\/figuras\/defensas\.js"[^>]*data-3d/);
  assert.equal(steps, sceneSteps - 1, 'data-pasos no es el número de pasos de js/escenas/defensas.js');
  assert.deepEqual(labels, known, 'los rótulos de la diapositiva no son los de la escena');
  // La distancia entre montañas es la que hay entre los centros de las tarjetas.
  const css = readFile('css/deck.css');
  const gap = Number(css.match(/\.medidas \{[^}]*repeat\(3, 1fr\); gap: (\d+)px/)?.[1]);
  const card = (1920 - 2 * 120 - 2 * gap) / 3;
  assert.ok(Math.abs(options.separacion - (card + gap)) < 1, `separacion es ${options.separacion} y las tarjetas están a ${card + gap} px`);
  assert.equal((body.match(/<li class="panel" data-paso="\d">/g) ?? []).length, 3, 'una tarjeta por montaña');
});

test('las conclusiones responden a la pregunta del principio y dan lo fuerte y lo débil', () => {
  const { body, steps, sceneSteps, known, labels, block } = closingScene('conclusiones', 'placas');
  assert.match(block, /data-modulo="js\/escenas\/placas\.js"[^>]*data-3d/);
  assert.equal(steps, sceneSteps - 1, 'data-pasos no es el número de pasos de js/escenas/placas.js');
  assert.deepEqual(labels, known, 'los rótulos de la diapositiva no son los de la escena');
  // La pregunta del principio, la que cierra las 256 monedas (4) y da paso al montaje, es la del subtítulo.
  const question = slides.find((s) => s.attrs.id === 'candidatos').body.match(/«(¿Podríamos descubrir[^»]+)»/)?.[1];
  assert.ok(question, 'las 256 monedas ya no acaban con la pregunta');
  assert.ok(text(body.match(/<p class="lede">([\s\S]*?)<\/p>/)[1]).startsWith(question), 'el subtítulo no es la pregunta del principio');
  for (let k = 0; k <= steps; k++) assert.match(body, new RegExp(`<p(?: class="arriba")? data-solo="${k}">`), `falta la frase del paso ${k}`);
  // Tres puntos de cada, uno por paso. Lo de las claves compartidas y lo del acceso físico llevan su fuente.
  const lists = [...body.matchAll(/<h3>.*?<\/i>([^<]+)<\/h3>\s*<ul>([\s\S]*?)<\/ul>/g)];
  assert.deepEqual(lists.map((m) => m[1]), ['Puntos fuertes', 'Puntos débiles']);
  for (const [, name, items] of lists) assert.equal((items.match(/<li\b/g) ?? []).length, 3, `${name}: no son tres`);
  assert.match(lists[0][2], /Clave compartida[^\n]*Ronen et al\., 2017/);
  assert.match(lists[1][2], /Acceso físico[^\n]*Lipp et al\., 2021/);
});
