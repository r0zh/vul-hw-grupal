# Narrativa de la presentación

Guion del equipo con el orden aprobado el 2026-11-30. Sigue la [rúbrica de la exposición](../docs/enunciado.md): la clave la pone el público con el móvil,
hay un mapa conceptual y se ve siempre en qué parte estamos. Aquí va el hilo, el orden con tiempos, el
vocabulario común, los momentos de participación y la prueba de comprensión. Lo que se dice en cada
diapositiva está en sus notas del ponente (`aside.notas` de [`index.html`](index.html), tecla **N**), y
el manejo del juego y de la demo, en el [`README.md`](README.md).

Reglas que no cambian:

- **Abrimos con un juego**, justo tras el índice y antes de explicar nada técnico: diez monedas, una trucada, y se tira
  hasta que alguien de la sala sepa decir cuál es. Después se explica el ataque de verdad y qué es cada
  pieza del juego en él.
- **Lo mínimo de matemáticas.** Las diapositivas principales no llevan fórmulas (lo comprueba
  `tests/diapositivas.test.js`): se dice «parecido» y «número de unos». La fórmula del CPA está en el
  anexo 27.
- **Lo medido va con su fuente:** cada cifra de `memoria/capitulos/generado/reales.tex` o de
  `web/data/` lleva su `data-cifra`, `data-dato` o `data-memoria`. Las tiradas del juego son simuladas
  y se dice.
- **Ninguna defensa se presenta como garantía.**

## 1. El hilo

**En una frase.** En cada cifrado, el chip se delata un poco por la corriente que gasta. Con una
medida no se nota nada, pero con unas cien la clave correcta destaca sobre el azar, igual que la
moneda trucada destaca tras muchas tiradas.

### La analogía

| En el juego | En el ataque | Dónde se ve |
|---|---|---|
| Diez monedas, una trucada | 256 candidatos por byte de la clave, uno correcto; y 16 bytes a la vez con las mismas trazas | 3, 4, 10 y 16 |
| Una tirada | Una traza: la corriente mientras el chip cifra un mensaje nuevo (**no** una ronda ni un ciclo). Se mide el principio del cifrado, donde está la fuga | 3, 5, 6 y 10 |
| El % de caras; 50 % si la moneda es normal | El parecido entre lo que predice un candidato y el consumo, de 0 a 1 (no es un porcentaje); cerca de 0 si es falso | 9, 10 y 16 |
| La trampa: sale cara el 60 % | La fuga: el consumo se parece a lo que predice la clave correcta | 8, 9 y 10 |
| Lo que puede hacer el azar (la franja azul), que se estrecha con más tiradas | El azar de los 255 falsos (el plano de la montaña, la línea gris de la demo), que baja con más trazas | 10, 15 y 16 |
| La trucada se sale de la franja | El correcto se sale del azar: su cresta en la montaña | 10, 15 y 16 |
| La trampa solo actúa en una de cada 16 tiradas, sin saber en cuáles | Barajar el orden en que pasan los 16 bytes por la S-box | 19 |
| No saber cuándo mirar | Esperas al azar (retardos aleatorios) | 19 |
| Darle la vuelta a la moneda sin avisar | Enmascarar (no medido) | Solo si preguntan: en la 18 las defensas se cuentan con la cadena, sin monedas |
| (El juego no tiene «cuándo») | El instante en que mirar: la ronda 1, y la segunda cresta, cuando las mezclas siguientes vuelven a cargar el byte | 6, 10, 16 y 19 |

El cierre (20) no usa ninguna comparación nueva: es nuestra placa, la de la portada, con la corriente de la
víctima en azul y su clave detrás, en un cuadro de 16 casillas como los de la 17. La clave sale byte a byte
sin tocar el cifrado; después salen más placas iguales: con claves distintas solo cae la nuestra, y con la
misma clave caen todas. AES sigue en pie; cae una implementación.

### Del montaje a la apuesta

Juan Diego enseña la placa y cómo se mide con ella. Brian enseña la traza: al reconocer las rondas en la
señal, la clase ya tiene un motivo para mirar la primera y seguir un byte. Brian retoma el ejemplo,
muestra la comparación con las medidas y vuelve al juego de las monedas. Después, con Alberto, la clase
elige la clave, vota con el móvil y ve el resultado en la demo. Roberto explica qué acaba de pasar.

## 2. Orden, tiempos y qué se pulsa

| Nº | id | Título | Qué se pulsa | Participación | Quién | Tiempo | Empieza |
|---|---|---|---|---|---|---|---|
| 1 | `portada` | Leer una clave AES en el consumo | Opcional: arrastrar la placa 3D, que gira sola, para darle la vuelta, también por debajo (la rueda la acerca), y decir «la placa es nuestro modelo 3D: la podemos girar y ver por debajo» | — | Juan Diego | 30 s | 0:00 |
| 2 | `indice` | De la fuga a la clave | — | — | Juan Diego | 20 s | 0:30 |
| 3 | `juego` | Una de estas monedas está trucada | «Tirar», «Seguir tirando» y «Parar», tocar la moneda que dice la sala y «Comprobar»; ↻ para otra partida | La sala dice la letra | Juan Diego | 2 min 5 s | 0:50 |
| 4 | `candidatos` | De 10 monedas a 256 | → 2 veces: las monedas enseñan su valor (00 a FF) y salen las 16 partidas | Al cerrar, Juan Diego pregunta si el consumo de un chip puede delatar su clave | Juan Diego | 30 s | 2:55 |
| 5 | `montaje` | Lo que medimos | → 8 veces: la mesa de laboratorio en 3D (el chip solo, la mesa entera y la placa delante), después el vídeo V2, con la mesa en un recuadro, y al final la placa del vídeo se traga la mesa | «¿Con qué aparato la veríais?»; la placa de verdad, en la mano | Juan Diego | 1 min 40 s | 3:25 |
| 6 | `spa` | Ver las rondas sin saber nada | → 3 veces | — | Brian | 50 s | 5:05 |
| 7 | `punto-de-ataque` | El punto débil: la primera ronda | → 1 vez | — | Brian | 50 s | 5:55 |
| 8 | `fuga` | El consumo depende de los datos | → 4 veces | «¿Qué gasta más, ceros o unos?» | Brian | 1 min 15 s | 6:45 |
| 9 | `dpa-cpa` | Así se nota el candidato correcto | → 1 vez | «¿Cambian las medidas?» | Brian | 1 min | 8:00 |
| 10 | `puente` | En el juego → en el ataque | Una fila por pulsación y, al final, las 16 partidas | — | Brian | 50 s | 9:00 |
| 11 | `caso` | Ya pasó: una tarjeta de transporte | → 2 veces: la escucha de la corriente y el enlace con la demo | — | Alberto | 1 min | 9:50 |
| 12 | `pregunta` | La clave la elegís vosotros | «Guardar en el chip» cuando se llenen las casillas (sin red: «Sin móviles: una palabra») | Cada móvil elige un byte; mientras esperan, Alberto plantea la apuesta | Alberto | 1 min 20 s | 10:50 |
| 13 | `apuesta` | ¿Cuántas trazas harán falta? | La opción más votada | Los móviles apuestan (o manos): ¿más o menos que vuestras tiradas? | Alberto | 40 s | 12:10 |
| 14 | `demo` | En directo | «Capturar» | «Avisad del primer verde»; al acabar, las trazas de cada casilla (el más lento, resaltado) y los móviles en verde | Alberto | 2 min 30 s | 12:50 |
| 15 | `atacante` | ¿Y un atacante de verdad? | → 2 veces: comprobar la clave y la enumeración | — | Alberto | 1 min 30 s | 15:20 |
| 16 | `por-dentro` | Qué acaba de pasar | → 4 veces (vídeo V3): 20 trazas, se para en 27 (el correcto pasa a primero en el podio), 100 y 400 | «¿Subirá la cresta?» | Roberto | 1 min 15 s | 16:50 |
| 17 | `resultados` | ¿Cuántas trazas hicieron falta? | → 2 veces: se abren los candados y la respuesta (opcional: pulsar una barra) | Se resuelve la apuesta y vuelven las tiradas del juego | Roberto | 1 min 15 s | 18:05 |
| 18 | `mapa` | El ataque es una cadena | → 5 veces: cada defensa de cerca, con su tarjeta en grande, que baja a su hueco al pasar a la siguiente; al final, las cuatro | «Si fuerais el fabricante, hay cuatro sitios donde frenarlo» | Roberto | 1 min 20 s | 19:20 |
| 19 | `contramedidas` | ¿Cuánto frenan barajar y esperar? | → 3 veces: barajar, esperas y las tres montañas juntas (opcional: girarla con el ratón) | — | Roberto | 1 min 10 s | 20:40 |
| 20 | `conclusiones` | No rompe AES: rompe una implementación | → 3 veces: la clave de la placa sale byte a byte, salen más placas (solo cae la nuestra) y, con la misma clave, caen todas (opcional: girar la placa con el ratón) | Vuelta a la pregunta del principio, con nuestra placa | Roberto | 1 min | 21:50 |
| 21 | `preguntas` | ¿Preguntas? | Número + Intro para un anexo | Preguntas | Los cuatro: cada uno, las de su parte | lo que quede | 22:50 |
| 22 a 27 | `anexo-*` | Hamming, captura, enmascaramiento, dispositivo real, AES por hardware y qué es el «parecido» | — | — | quien responda | solo si preguntan | — |

Son unos 22 min 50 s con la demo, para un hueco por grupo acorde con los 30 a 40 min que indicó el
profesor por WhatsApp el 2026-12-03 (sin confirmar por escrito; `AGENTS.md` y el enunciado siguen con los
15 a 20 min anteriores). Reparto: Juan Diego habla 5 min 5 s (1 a 5), Brian 4 min 45 s (6 a 10),
Alberto 7 min con la demo y el caso de la tarjeta (11 a 15) y Roberto 6 min (16 a 20). La parte de
Alberto se amplió el 2026-12-03 con la tarjeta (11) y el atacante de verdad (15). Las preguntas, cada
uno las de su parte.

**Si hay que recortar** (algo más de un minuto), por este orden:

1. El juego en una sola partida: parar en cuanto la trucada se salga de la franja.
2. SPA solo con los pasos 0 y 3.
3. Montaje: del vídeo, la resistencia y el medidor (pasos 4 y 5) con una sola frase. La mesa del principio no
   se recorta: es lo que la sala reconoce.
4. El mapa leído de un tirón, sin la pregunta a la sala.

Lo último que se toca es el juego, la apuesta y la montaña.

## 3. Vocabulario y qué no decir

Los cuatro dicen lo mismo con las mismas palabras, que son las de la pantalla.

| Técnico | En pantalla y en voz alta |
|---|---|
| texto claro | mensaje («el texto claro» solo la primera vez, en la 8) |
| traza | traza: la corriente del chip durante un cifrado; en el juego, una tirada (se define en la 5) |
| candidato k | candidato: cada uno de los 256 valores posibles de un byte de la clave (la palabra sale en la 4, con las 256 monedas) |
| peso de Hamming | número de unos (el nombre técnico, una vez en voz alta en la 8) |
| correlación, \|ρ\| | parecido: 0 es nada y 1, idéntico (correlación solo en los anexos 20 y 25) |
| ruido, mejor falso, 4/√N | lo que puede hacer el azar; su techo es «el falso con más suerte» |
| rango | puesto (1.º gana) |
| ordenaciones al azar | repeticiones: el ataque con trazas escogidas al azar de las 1000 grabadas; se hicieron 100, como 100 partidas. En la 17, cada una es un candado (no una moneda: la moneda es el candidato) |
| AddRoundKey, SubBytes; ShiftRows y MixColumns | el XOR con la clave, la S-box; «más mezclas» (los nombres, solo si alguien pregunta) |
| disparo (trigger) | señal de inicio |
| shunt | resistencia (shunt) |
| ADC | medidor (ADC) |
| ADC y capturador juntos | lo que en una mesa de laboratorio haría un osciloscopio (se dice en la 5) |
| retardos aleatorios | esperas al azar |
| SPA, DPA y CPA | se nombran una vez, en la 6 y en la 9 |

No se dice:

- Cuál es la moneda trucada antes de comprobar: no la sabe nadie, tampoco el ponente.
- «Hemos roto AES». AES sigue siendo seguro: lo que falla es una implementación que filtra.
- En la 4, cuántas claves hay en total (256 elevado a 16): cada byte se juega por su cuenta, y eso es lo
  que se enseña. Tampoco qué son la tirada y la trampa: eso es la 10.
- «Una ronda» o «un ciclo» por una tirada. La tirada es una traza: la corriente mientras el chip cifra
  un mensaje. Tampoco «un cifrado medido entero»: las 5000 muestras cubren su principio.
- Que una tirada vale lo mismo que una traza, ni cuentas entre las dos. La comparación de
  «Resultados» es cualitativa: «el chip se delata más que nuestra moneda, por eso bastan menos».
- «La cresta crece con más trazas». Lo que baja es el azar.
- «Siempre sale». Se dice «en las 100 repeticiones».
- Que el plano de la montaña es una fórmula: es el falso con más suerte, medido. La franja del juego
  sí es una cuenta (± 1,5/√N, tres desviaciones típicas), y está en el anexo 27.
- «Barajar no sirve» o «las esperas lo hacen imposible». Medimos ×3,6 y 7 de 16 mirando un tramo de 300 muestras en vez de un instante.
- «Barajar es cambiar las monedas de sitio»: las monedas son candidatos, hipótesis del atacante, y el chip
  no las mueve. Lo que se baraja es el orden de los bytes: la trampa de cada uno solo asoma en una de cada
  16 tiradas.
- Que la segunda cresta sigue «en su sitio»: con el orden barajado sale 192 muestras más tarde, porque
  barajar lleva su tiempo. Sigue ahí porque cae en el mismo instante en todas las trazas.
- Que el pulso del mapa (18) mide algo. Es un esquema: lo que se debilita en cada eslabón no está medido.
- Que una defensa corta la cadena: la debilita.
- Que lo que se ve entre dos montañas de la 19 es una medida. Las tres montañas sí lo son (byte 0, 1000
  trazas de cada versión); al pasar de una a otra, la animación es solo una transición.
- En la 17, medidas que no están en sus barras (50, 58, 69, 81, 95, 112 y 132 trazas), ni «con 95, la
  mitad»: con 95 salen 85 de 100. Con 112 salen 96, y 112 es una cota del 90 %: se alcanza entre 96 y 112.
  Cuántos candados se abren está medido; cuáles, no.
- Por qué en directo sale con menos trazas (entre 25 y 35 el 28 de noviembre) que en las repeticiones con
  las grabadas (con 50, ninguna). No lo hemos medido: se dice que son otras trazas, y que la apuesta se
  resuelve con las 100 repeticiones.
- Que las medidas prueban «más unos, más corriente». Prueban que la corriente cambia con el número de
  unos; hacia qué lado se mueve la lectura depende del montaje.
- Que estos ataques siempre necesitan tener el aparato delante. El nuestro, sí; PLATYPUS mide por software.
- «No es el fin del mundo» sin su condición: vale si cada aparato tiene su clave. Si la comparten, basta con
  uno. Y el ataque a las bombillas no es el nuestro: es otro CPA, contra un AES por hardware.
- Que las siete placas del cierre son una medida. Lo medido es que la clave de la nuestra sale; las demás
  ilustran qué pasa si varios aparatos comparten clave, y eso depende del fabricante.
- «Tiempo constante» sin explicarlo. No sale en la charla.
- «Hemos adivinado vuestra clave» sin decir cómo llegó al chip: el portátil se la pasa a la placa, como
  haría quien la configura. Lo que hace el ataque es leerla del consumo sin mirarla, y eso sí se dice.
- La palabra de la clase en voz alta (si no hay móviles), o callarse el modo de la demo.

## 4. Ganchos de atención

Los imprescindibles son el juego, la clave del público y la apuesta. Los demás duran menos de 15 s
y se saltan si va justo de tiempo.

| Gancho | Dónde | Qué se hace | Cómo se cierra |
|---|---|---|---|
| El juego de las monedas | 3 | Se tira hasta que alguien dice la letra con seguridad; se toca esa moneda y «Comprobar» | «¡Acertado con N tiradas!», «Acertado, pero con suerte» (la barra aún estaba dentro de la franja) o «No era esa» y otra partida. La N vuelve en la 17 |
| Pregunta oral antes del montaje | 4 | «¿Podríamos descubrir la clave de un chip mirando cuánta corriente consume?» y 5 s para escuchar a la clase | En la 20 está en el subtítulo, con la respuesta: «La del nuestro, sí» |
| ¿Con qué aparato? | 5, paso 0 | Con el chip solo en pantalla: «¿Con qué aparato veríais su corriente?» (la pregunta está escrita) | En el paso 1: la mesa de laboratorio entera, con el osciloscopio y una traza nuestra en su pantalla. En el paso 2, «todo eso, en esta placa», y se enseña la placa de verdad |
| ¿Ceros o unos? | 8, antes del paso 3 | Pregunta rápida | En el paso 3: más unos, más corriente |
| ¿Cambian las medidas? | 9, paso 0 | Pregunta rápida | En el paso 1: no, solo se recolocan |
| La clave del público | 12 → 14 | Un QR: cada móvil recibe uno de los 16 bytes de la clave y elige su valor. En pantalla solo se ve cuántos han elegido. Al guardar, el azar pone los que falten | En la 14, cada byte que sale pone verde el móvil de su dueño: «¿quién lo tiene en verde?». Sin red, la palabra de la clase, dictada y guardada sin leerla |
| La apuesta de trazas | 13 | «¿Más o menos que vuestras tiradas?»: los móviles votan (o manos) y se pulsa la más votada | En la 17, paso 2: «unas 100» y, debajo, las tiradas de la clase |
| El primer verde | 14 | «Avisad cuando veáis el primer byte en verde» | En la propia demo |
| ¿Sube la cresta? | 16, antes del paso 4 | Predicción a mano alzada | En el paso 4: no sube, baja el azar |

**Humor.** La rúbrica lo valora y va en las notas, marcado como opcional: el QR «que se puede escanear
sin miedo» (12) y quien eligió 00 «para ponérnoslo difícil» (14). Una frase, sin forzarla.

## 5. Si algo falla

- **Sin red, sin túnel o sin móviles**, no hay QR: en la 12 se pulsa «Sin móviles: una palabra» (o sale
  ya el formulario) y la clase dicta una palabra. La apuesta se hace a mano alzada. Nada más cambia.

- **Sin WebGL**, el juego no se puede jugar: se queda su póster. Se cuenta con la página del PDF
  (1000 tiradas, la G trucada y fuera de la franja) y se sigue igual.
- **La demo, los vídeos o la placa:** plan B en el [`README.md`](README.md#plan-b).

## 6. Prueba de comprensión

Para quien haga de público en un ensayo:

- **Qué se le da:** la presentación tal como se va a dar (o, si no puede estar en el ensayo,
  `build/presentacion.pdf` y, aparte, las notas del ponente, que no van en el PDF) y la tabla de preguntas de abajo. **No** se le da
  la §7, que tiene las respuestas.
- **Cuándo aprueba:** si acierta 6 de las 8 preguntas y, entre ellas, las 3, 4 y 5, que son el núcleo
  de la analogía.

| Nº | Pregunta | Dónde se aprende |
|---|---|---|
| 1 | ¿Por qué el consumo del chip puede delatar la clave? | 8 |
| 2 | ¿Por qué el ataque va byte a byte? | 7 |
| 3 | En la analogía, ¿qué es cada moneda, cada tirada y la trampa? | 3, 4 y 10 |
| 4 | ¿Por qué no basta con una traza, ni con diez? | 3, 10 y 16 |
| 5 | En la montaña, ¿qué es la altura y qué es el plano? ¿Qué cambia al meter más trazas? | 16 |
| 6 | ¿Cuántas trazas hicieron falta en nuestra placa y cuánto se tarda en capturarlas? | 17 |
| 7 | Con monedas, ¿por qué frenan el ataque barajar y las esperas al azar? ¿Por qué barajar solo multiplicó las trazas por 3,6? | 16, 18 y 19 |
| 8 | ¿Este ataque rompe AES? ¿Qué hace falta para hacerlo? ¿Cuándo basta con atacar un solo aparato para que caigan los demás? | 20 |

## 7. Respuestas esperadas (solo para quien corrige)

| Nº | Respuesta esperada, en llano | Señal de que no se entendió |
|---|---|---|
| 1 | Porque la corriente cambia con el número de unos del byte que maneja, y ese byte sale de mezclar un byte del mensaje con uno de la clave y pasarlo por la S-box | «Porque la clave se lee de la memoria» o «porque la corriente la transmite» |
| 2 | Porque al principio cada byte de la clave solo se mezcla con su byte del mensaje, que conocemos, y se puede comprobar por separado: 16 veces 256 pruebas, como un PIN cifra a cifra, en vez de todas las claves posibles | Creer que se prueban las 2¹²⁸ claves |
| 3 | Moneda: un candidato a byte de la clave. Tirada: una traza, la corriente mientras el chip cifra un mensaje. Trampa: el consumo se parece un poco a lo que predice el candidato correcto | Decir que la tirada es una ronda o un ciclo, o que la moneda es la clave entera o el chip |
| 4 | Porque con pocas medidas la suerte hace que cualquier candidato parezca bueno, como cualquier moneda puede parecer trucada con pocas tiradas. Solo al repetir mucho, la trampa sale de lo que puede hacer el azar | «Porque la placa mide mal» o «porque una traza no contiene la clave» |
| 5 | La altura es cuánto se parece cada candidato al consumo en cada instante. El plano es lo que puede hacer el azar, hasta donde llega el falso con más suerte. Con más trazas baja el plano y la cresta del correcto no crece (hasta baja un poco: la suerte también la inflaba) | «La cresta del correcto crece con más trazas» |
| 6 | Unas 100: con 112, la clave entera sale en 96 de cada 100 repeticiones. Son unos segundos de captura (unos 6 s para 112) | Dar el número de tiradas del juego como si fuera el del chip, creer que hicieron falta 100 × 112 trazas o que cada candado es un byte |
| 7 | Barajar cambia el orden de los bytes: la trampa de cada uno solo asoma en una de cada 16 tiradas, y cuesta más verla. Las esperas impiden saber cuándo mirar. Barajar solo multiplicó por 3,6 porque solo se barajó la S-box, y las mezclas siguientes vuelven a cargar cada byte en el mismo instante de todas las trazas: la segunda cresta. Con esperas, 0 de 16 incluso con 20 000 trazas, pero mirando un tramo de 300 muestras en vez de un instante (sumándolas) el atacante recupera 7 | «Barajar no sirve» o «las esperas hacen el chip invulnerable» |
| 8 | No: ataca una implementación que filtra por la corriente. Hace falta conocer los mensajes, tener el aparato delante para medirlo y muchos cifrados con la misma clave, del orden de cien. Basta con uno cuando todos comparten la clave, como en las bombillas | «AES ya no es seguro», «como hay que tener el aparato delante, da igual» o «todos los ataques de consumo necesitan el aparato» |
