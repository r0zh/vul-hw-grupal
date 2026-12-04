// Las cifras medidas que escribe la presentación son las de la memoria y las de
// los datos de la web, como hace web/tests/curves.test.js con la página:
//   data-cifra="macro"          → \newcommand{\macro}{\num{…}} de memoria/capitulos/generado/reales.tex
//   data-dato="fichero:ruta"    → web/data/<fichero> (número igual, o texto que lo contiene)
//   data-memoria="capitulo.tex" → el número aparece en memoria/capitulos/<capitulo>
// Se compara en formato español (coma decimal) y sin espacios de miles.
//   node --test 'presentacion/tests/*.test.js'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SBOX, HW } from '../../web/js/model/aes.js';
import { measures } from '../js/figuras/repeticiones.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../index.html').replace(/<!--[\s\S]*?-->/g, '');
const macros = Object.fromEntries([...read('../../memoria/capitulos/generado/reales.tex')
  .matchAll(/\\newcommand\{\\(\w+)\}\{\\num\{([^}]*)\}\}/g)].map((m) => [m[1], m[2]]));
const json = {};
const data = (file) => (json[file] ??= JSON.parse(read(`../../web/data/${file}`)));
const chapter = (file) => read(`../../memoria/capitulos/${file}`);
// «20 000», «20&#8239;000» y «20000» son el mismo número.
const plain = (text) => text.replace(/&#8239;|&nbsp;|[\s   ]/g, '');
const decode = (text) => text.replace(/&#8239;/g, ' ').replace(/&nbsp;/g, ' ');

// Cada elemento anotado tiene que contener solo texto, sin etiquetas dentro.
function annotated(attr) {
  const found = [...html.matchAll(new RegExp(`<(\\w+)[^>]*\\s${attr}="([^"]+)"[^>]*>([^<]*)</\\1>`, 'g'))]
    .map((m) => ({ source: m[2], text: decode(m[3]).trim() }));
  assert.equal(found.length, (html.match(new RegExp(`\\s${attr}="`, 'g')) ?? []).length,
    `algún ${attr} envuelve etiquetas en lugar de solo el número`);
  return found;
}

test('cada data-cifra es la macro de reales.tex', () => {
  const list = annotated('data-cifra');
  assert.ok(list.length >= 30, `solo hay ${list.length} cifras anotadas`);
  for (const { source, text } of list) {
    assert.ok(source in macros, `no existe la macro \\${source}`);
    assert.equal(plain(text), plain(macros[source]), `\\${source}: la presentación dice «${text}» y la memoria «${macros[source]}»`);
  }
});

test('cada data-dato sale de web/data', () => {
  for (const { source, text } of annotated('data-dato')) {
    const [file, path] = source.split(':');
    const value = path.split('.').reduce((o, k) => o?.[k], data(file));
    assert.notEqual(value, undefined, `${source} no existe`);
    if (typeof value === 'number') assert.equal(Number(plain(text).replace(',', '.')), value, `${source} vale ${value} y la presentación dice «${text}»`);
    else assert.ok(String(value).includes(text), `${source} («${value}») no contiene «${text}»`);
  }
});

test('cada data-memoria aparece en su capítulo', () => {
  for (const { source, text } of annotated('data-memoria')) {
    const tex = plain(chapter(source)).replace(/\{,\}/g, ','); // 0{,}6 es 0,6
    assert.ok(tex.includes(`\\num{${plain(text)}}`) || tex.includes(plain(text)), `${source} no dice «${text}»`);
  }
});

test('ningún decimal de las diapositivas va sin fuente', () => {
  // Fuera de las notas del ponente, todo número con coma decimal tiene que estar anotado.
  const slides = html.replace(/<aside class="notas"[^>]*>[\s\S]*?<\/aside>/g, '');
  const bare = slides.replace(/<(\w+)[^>]*\sdata-(?:cifra|dato|memoria)="[^"]+"[^>]*>[^<]*<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ');
  const loose = bare.match(/\d+,\d+/g) ?? [];
  assert.deepEqual(loose, [], `decimales sin fuente: ${loose.join(', ')}`);
});

test('las cifras derivadas cuadran', () => {
  // «unos 6 s de captura para 112 trazas» (Resultados): 112 trazas a 18,6 trazas por segundo.
  assert.ok(html.includes('unos 6 s de captura para <span data-cifra="realTracesNinety">'));
  assert.equal(Math.round(Number(macros.realTracesNinety) / 18.6), 6);
  // «La clave entera, en unos 7» (notas de la demo): las 132 trazas con las que salen todas las repeticiones.
  assert.equal(Math.round(Number(macros.realTracesAll) / 18.6), 7);
  // El factor del barajado es el cociente de las dos cifras del 90 %.
  const factor = Number(macros.realShuffleTracesNinety) / Number(macros.realBaseTracesNinety);
  assert.equal(factor.toFixed(1).replace('.', ','), macros.realShuffleFactor);
  // La apuesta se resuelve con «unas 100»: la opción más cercana (en escala logarítmica) a n90.
  const n90 = data('nano-curvas.json').series.tinyaes.n90;
  const options = [...html.matchAll(/class="opcion" data-valor="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(options, [10, 100, 1000, 10000, 1000000]);
  const closest = options.reduce((b, o) => (Math.abs(Math.log(o / n90)) < Math.abs(Math.log(b / n90)) ? o : b));
  assert.equal(closest, 100);
  assert.ok(html.includes('La respuesta: unas 100 trazas.'));
});

test('las montañas de las defensas cuentan lo que dice la diapositiva', () => {
  // Cada superficie de nano-defensas.json va en base64, con un byte por valor (255 vale `escala`).
  const { meta, variantes } = data('nano-defensas.json');
  const [from] = meta.muestras, per = meta.muestras_por_columna;
  const row = (name) => {
    const bytes = Buffer.from(variantes[name].rho, 'base64');
    assert.equal(bytes.length, 256 * meta.columnas, `${name}: faltan valores`);
    return [...bytes.subarray(meta.clave * meta.columnas, (meta.clave + 1) * meta.columnas)].map((b) => (b / 255) * meta.escala);
  };
  const peak = (values, [a, b]) => Math.max(...values.slice(Math.floor((a - from) / per), Math.floor((b - from) / per) + 1));
  const base = row('cm-base'), shuffled = row('cm-barajado'), delayed = row('cm-retardos');
  const chance = (name) => variantes[name].mejor_falso;
  // Sin defensa, dos crestas: en la S-box y en las mezclas.
  for (const zone of ['sbox', 'mezclas']) {
    assert.ok(peak(base, variantes['cm-base'].zonas[zone]) > 2 * chance('cm-base'), `sin defensa, falta la cresta de ${zone}`);
  }
  // «La primera, hundida en el azar» y «La segunda sigue ahí», más tarde y a la vez en los 16 bytes (analisis/tests.py).
  const zones = variantes['cm-barajado'].zonas;
  assert.ok(peak(shuffled, zones.sbox) < chance('cm-barajado'), 'con el orden barajado, la primera cresta se sale del azar');
  assert.ok(peak(shuffled, zones.mezclas) > 2 * chance('cm-barajado'), 'con el orden barajado, falta la segunda cresta');
  assert.equal(zones.sbox[1] - variantes['cm-base'].zonas.sbox[1], meta.desfase_barajado);
  // «El correcto, perdido entre los falsos», también con todas las muestras guardadas.
  assert.ok(Math.max(...delayed) < chance('cm-retardos'), 'con las esperas, el correcto se sale del azar');
  assert.ok(variantes['cm-retardos'].puesto_todas_las_muestras > 1);
  // Lo que se dice si preguntan: el byte 0 y 1000 trazas de cada versión.
  assert.equal(meta.byte, 0);
  assert.ok(html.includes(`las tres montañas son del byte 0 con ${meta.trazas} trazas de cada versión`));
  for (const { trazas } of Object.values(variantes)) assert.equal(trazas.length, 6, 'la figura enseña seis trazas');
});

test('los cuadros de las claves son las mismas repeticiones que el recuento', () => {
  const curves = data('nano-curvas.json'), keys = data('nano-claves.json');
  const { total, steps } = measures(curves);
  assert.equal(keys.synthetic, false);
  assert.equal(keys.ordenaciones, total);
  assert.deepEqual(keys.pasos, curves.series.tinyaes.pasos);
  for (const { traces, open } of steps) {
    const column = keys.mascaras.map((row) => row[keys.pasos.indexOf(traces)]);
    assert.equal(column.filter((mask) => mask === 0xffff).length, open, `${traces} trazas: claves enteras`);
  }
  // Lo que dicen las notas de 81 trazas: el 95 % de los bytes y, de las claves sin terminar, 37 a las que les falta uno.
  const at81 = keys.mascaras.map((row) => row[keys.pasos.indexOf(81)]);
  const missing = at81.map((mask) => 16 - [...mask.toString(2)].filter((bit) => bit === '1').length);
  assert.equal(Math.round((100 * missing.reduce((sum, m) => sum + 16 - m, 0)) / (16 * total)), 95);
  assert.equal(missing.filter((m) => m > 0).length, 53);
  assert.equal(missing.filter((m) => m === 1).length, 37);
  assert.ok(html.includes('con 81 trazas ya sale el 95 % de los bytes, pero a 37 de las 53 claves sin terminar les falta un solo byte'));
});

test('el recuento son las repeticiones medidas', () => {
  const curves = data('nano-curvas.json');
  const { total, steps, goal } = measures(curves);
  assert.equal(total, Number(macros.realOrderings));
  // Solo medidas, sin interpolar: cada una está en los datos con su fracción.
  const { pasos, exito } = curves.series.tinyaes;
  for (const { traces, open } of steps) assert.ok(Math.abs(exito[pasos.indexOf(traces)] * total - open) < 1e-9, `${traces} trazas`);
  assert.deepEqual([steps[0].open, steps.at(-1).open], [0, total], 'van de ninguna a todas');
  assert.equal(steps.at(-1).traces, Number(macros.realTracesAll));
  // El contador para en la cifra de la memoria, y la pantalla y las notas dicen lo medido en ella.
  assert.equal(steps[goal].traces, Number(macros.realTracesNinety));
  const open = (n) => steps.find((step) => step.traces === n).open;
  assert.ok(html.includes(`<span class="roll recuento-abiertos">${steps[goal].open}</span> de cada ${total}</b></p>`));
  assert.ok(html.includes(`trazas, ninguna clave entera. Con 81, casi la mitad. Con <span data-cifra="realTracesNinety">${steps[goal].traces}</span>, ${steps[goal].open} de cada ${total}.`));
  assert.equal(open(50), 0);
  assert.ok(open(81) > 0.4 * total && open(81) < 0.5 * total, 'con 81 no es «casi la mitad»');
  assert.ok(html.includes('pasan seis medidas') && goal + 1 === 6);
});

test('el ejemplo de la fuga es el del FIPS-197', () => {
  // Notas de «El consumo depende de los datos»: 0x32 ⊕ 0x2b = 0x19 y SBox(0x19) = 0xd4, con cuatro unos.
  assert.equal(0x32 ^ 0x2b, 0x19);
  assert.equal(SBOX[0x19], 0xd4);
  assert.equal(HW[0xd4], 4);
  assert.ok(html.includes('0x32 ⊕ 0x2b = 0x19 y SBox(0x19) = 0xd4, con cuatro unos'));
});

test('la clave de las placas del cierre es la de laboratorio', () => {
  const key = read('../js/escenas/placas.js').match(/^const KEY = \[([^\]]+)\];/m)[1];
  assert.equal(key.replace(/0x|[,\s]/g, ''), data('nano-tinyaes.json').key);
});

test('el ejemplo del atacante (diapositiva «atacante») sale de las trazas grabadas', async () => {
  // Las 16 casillas: el puesto del byte correcto con las 50 primeras trazas de nano-tinyaes.json, con el mismo CPA de
  // la demo. Las que van primeras enseñan su byte; las demás, «?» y su puesto. Debajo, el producto de los puestos.
  const { createAccumulator, attack, fromCampaignJSON } = await import('../../web/js/model/cpa.js');
  const { encrypt, fromHex, toHex } = await import('../../web/js/model/aes.js');
  const obj = data('nano-tinyaes.json');
  const key = fromHex(obj.key);
  const camp = fromCampaignJSON(obj);
  const acc = createAccumulator(camp.nSamples);
  acc.add(camp, 0, 50);
  const ranks = attack(acc, key).map((b) => b.rank);
  const cells = [...html.matchAll(/<li class="(ok|duda)"><b>([^<]+)<\/b><small>(\d+)\.º<\/small><\/li>/g)];
  assert.equal(cells.length, 16, 'faltan casillas');
  cells.forEach(([, kind, value, rank], j) => {
    assert.equal(Number(rank), ranks[j], `byte ${j}: la diapositiva dice ${rank}.º y con 50 trazas va ${ranks[j]}.º`);
    assert.equal(kind, ranks[j] === 1 ? 'ok' : 'duda');
    assert.equal(value, ranks[j] === 1 ? obj.key.slice(2 * j, 2 * j + 2) : '?');
  });
  const wrong = ranks.filter((r) => r > 1);
  const product = ranks.reduce((a, r) => a * r, 1);
  assert.ok(html.includes(`<b>${wrong.join(' × ')} = ${product}</b>`), `la cuenta tiene que ser ${wrong.join(' × ')} = ${product}`);
  // La comprobación: el primer mensaje grabado, cifrado con la clave, da lo que respondió el chip. Esa respuesta es la
  // medida (datos/20261113-nano-tinyaes-respaldo.npz, c8a6ffa5…) y captura/cw.py ya comprobó que coincide con AES.
  const hex4 = (h) => h.slice(0, 8).match(/../g).join(' ');
  const plain = obj.plaintexts[0];
  const cipher = toHex(encrypt(fromHex(plain), key));
  assert.equal(cipher.slice(0, 8), 'c8a6ffa5');
  assert.ok(html.includes(`<small>Mensaje capturado</small><b class="mono">${hex4(plain)} …</b>`));
  assert.ok(html.includes(`<small>AES con la clave sacada</small><b class="mono">${hex4(obj.key)} …</b>`));
  assert.equal((html.match(new RegExp(`<b class="mono">${hex4(cipher)} …</b>`, 'g')) ?? []).length, 2, 'resultado y respuesta del chip');
});

test('la 15 enseña un momento de la captura de la demo, y si no hay, el ejemplo grabado', async () => {
  const { read, view, MOMENT_KEY } = await import('../js/figuras/momento.js');
  const store = (value) => ({ getItem: (k) => (k === MOMENT_KEY ? JSON.stringify(value) : null) });
  const now = 1_000_000_000;
  const ranks = [1, 1, 3, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1];
  const moment = { n: 11, ranks, guesses: Array.from({ length: 16 }, (_, j) => j * 17), modo: 'nano', at: now - 1000 };
  assert.deepEqual(read(now, store(moment))?.n, 11);
  assert.equal(read(now, store({ ...moment, at: now - 4 * 3600e3 })), null, 'una captura de hace horas no vale');
  assert.equal(read(now, store({ ...moment, ranks: Array(16).fill(1) })), null, 'sin bytes por debajo no hay nada que enseñar');
  assert.equal(read(now, { getItem: () => null }), null);
  const v = view(moment);
  assert.equal(v.sum, '3 × 2 = 6');
  assert.equal(v.first, 14);
  assert.equal((v.cells.match(/class="duda"/g) ?? []).length, 2);
  assert.ok(v.cells.startsWith('<li class="ok"><b>00</b><small>1.º</small></li><li class="ok"><b>11</b>'));
  // Con muchos puestos por multiplicar, solo el resultado, con separador de miles.
  assert.equal(view({ ...moment, ranks: [2, 3, 2, 3, 2, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }).sum, (216).toLocaleString('es-ES'));
});

test('la 15 no enseña un momento con más de 5 bytes por debajo: la cuenta no se leería', async () => {
  const { read, MOMENT_KEY } = await import('../js/figuras/momento.js');
  const now = 1_000_000_000;
  const ranks = [2, 2, 1, 3, 35, 2, 3, 1, 1, 1, 5, 1, 3, 2, 6, 60];   // el de la captura que salió mal: 12 por debajo
  const store = { getItem: (k) => (k === MOMENT_KEY ? JSON.stringify({ n: 14, ranks, guesses: Array(16).fill(0), modo: 'nano', at: now }) : null) };
  assert.equal(read(now, store), null);
});

test('«Qué acaba de pasar» se para con 27 trazas, y el podio dice lo mismo que la montaña', async () => {
  // por-dentro.js importa la escena 3D (Three.js): sus N se leen del fuente.
  const COUNTS = JSON.parse(read('../js/figuras/por-dentro.js').match(/^export const COUNTS = (\[[^\]]*\]);/m)[1]);
  const { podiumsFor } = await import('../js/figuras/marcador.js');
  const { fromCampaignJSON } = await import('../../web/js/model/cpa.js');
  const v3 = JSON.parse(read('../video/v3.json'));
  const slide = html.match(/<section class="diapo por-dentro"[^>]*data-pasos="(\d+)"/);
  // Un trozo del vídeo, un N del respaldo y una foto fija por paso de la diapositiva.
  assert.equal(v3.pasos.length, Number(slide[1]) + 1, 'los trozos de video/v3.json no son los pasos de la diapositiva');
  assert.deepEqual(v3.pasos.map(([, last]) => v3.fotogramas[last].n), COUNTS, 'el respaldo (por-dentro.js) no para en los N del vídeo');
  for (let p = 0; p < v3.pasos.length; p++) assert.ok(existsSync(new URL(`../img/cine/v3-${p}.jpg`, import.meta.url)), `falta img/cine/v3-${p}.jpg`);
  // El paso 2 acaba justo donde el correcto pasa a primero y ya no lo suelta.
  const stop = v3.pasos[2][1], frames = v3.fotogramas;
  assert.equal(frames[stop].n, 27);
  assert.equal(frames[stop].puesto, 1);
  assert.notEqual(frames[stop - 1].puesto, 1);
  assert.ok(frames.slice(stop).every((f) => f.puesto === 1), 'desde 27 trazas, el correcto no debería bajar del primer puesto');
  // El podio, con el mismo CPA que el vídeo: el puesto, los empates, el parecido del correcto y el mejor falso.
  const campaign = fromCampaignJSON(JSON.parse(read('../../web/data/nano-tinyaes.json')));
  const table = new Map();
  for await (const [n, p] of podiumsFor(campaign, v3.byte)) table.set(n, p);
  const key = campaign.key[v3.byte];
  for (const f of frames) {
    const p = table.get(f.n);
    assert.equal(p.puesto, f.puesto, `N = ${f.n}: puesto`);
    assert.equal(p.empates, f.empates, `N = ${f.n}: empates`);
    assert.ok(Math.abs(p.correcto - f.correcto) < 5e-4, `N = ${f.n}: parecido del correcto`);
    const best = Math.max(...p.top.filter(([k]) => k !== key).map(([, v]) => v));
    assert.ok(Math.abs(best - f.mejorFalso) < 5e-4, `N = ${f.n}: mejor falso`);
  }
});
