# HP Victus 15-fa1005ns · blanco cerámico

El modelo para Three.js r187 pesa **7.559.912 bytes** y contiene **77.264 triángulos**, 31 nodos y siete imágenes JPEG incrustadas. La oclusión ambiental (AO) viene en el GLB y se aplica al cargarlo con `GLTFLoader`. La pantalla tiene material negro propio. En el repositorio es `presentacion/modelos/hp-victus-15.glb`.

Las dos capturas de Three.js muestran el teclado con la iluminación de la mesa a 1600 × 1000 px. La vista lejana permite comparar la separación de las filas con la primera vuelta. Las capturas van a `previews/`, que no se versiona.

Las tres vistas de producto se renderizan en Cycles, a la misma resolución y sobre fondo `#f5f5f7`. Para ellas se enciende la pantalla con un gráfico generado por código.

## Medidas y referencias

| Elemento | Medida del modelo | Procedencia |
| --- | --- | --- |
| Portátil cerrado, ancho × fondo × alto | 357,9 × 255 × 23,5 mm, incluidos los pies | Ficha HP del 15-fa1000ns, misma familia y acabado, pág. 3 |
| Zona activa | 344,2 × 193,6 mm | Diagonal nominal de 15,6 pulgadas y relación 16:9 |
| Apertura | 110,63° respecto a la base | Inclinación de 0,36 rad hacia atrás indicada en el encargo |
| Marco visible | Aproximadamente 5,6 mm por lado, 7,1 mm arriba y 29,6 mm abajo | Ajustado a la referencia frontal |
| Panel táctil | 124,72 × 77,02 mm, con el centro 26,4 mm a la izquierda del eje central | Estimación a partir de la referencia |
| Cubierta del teclado | A 16,65 mm de la mesa. Paso horizontal de 17,75 mm en el bloque principal | Estimación a partir de la referencia |

HP identifica el 15-fa1005ns con la referencia 835U4EA. La ficha del 15-fa1000ns documenta las dimensiones del chasis, el blanco cerámico, el logotipo en cromo negro y los tipos de conexión. El contorno, la bisagra, las proporciones del teclado y la ubicación de los rótulos se ajustaron con una foto de producto de HP, que solo sirvió de referencia y no se incluye. [Identificación de HP España](https://www.hp.com/es-es/shop/products/carepacks/3-a-os-de-soporte-a-domicilio-para-port-tiles-victus-y-omnibook-7-u67u4e) · [Ficha técnica de HP, pág. 3](https://media.flixcar.com/f360cdn/hp-121855889-c08627104.pdf#page=3)

## Integración en Three.js

Las coordenadas están en milímetros. El frente mira a +Z, la mesa está en Y = 0 y la base ocupa de −127,5 a +127,5 en Z. Si la escena trabaja en metros, aplica una escala uniforme de 0,001 al nodo raíz.

| Nodo | Función |
| --- | --- |
| `tapa` | Agrupa la pantalla, el marco, la cámara y el dorso. Su origen está en el eje de la bisagra, en (0, 18, −106,8). |
| `pantalla` | Malla hija de `tapa`, con dos triángulos y UV en todo el rectángulo activo. El material también se llama `pantalla`. |
| `usb_1` | Anclaje vacío en la boca del USB-A trasero izquierdo, en (−178,95, 9,5, −54). |
| `usb_2` | Anclaje vacío en la boca del USB-A delantero izquierdo, en (−178,95, 9,5, +14). |
| `keyboard`, `keyboard_well`, `touchpad` | 101 teclas con geometría y leyendas ISO españolas, cubeta y panel táctil. |
| `top_deck`, `lower_shell`, `ports`, `hinge` | Cubierta serigrafiada, carcasa inferior, interiores de conectores y bisagra fija. |
| `lid_shell`, `lid_badge`, `display_bezel`, `bezel_badge` | Dorso cerámico, V cromada exterior, marco negro y V inferior. |
| `exhaust`, `bottom_intake`, `feet`, `fasteners` | Salida trasera con aletas, toma inferior, pies y tornillos. |

Para mostrar un vídeo o un lienzo, sustituye el material del LCD. Esta configuración conserva los colores del contenido y su orientación.

```js
const display = gltf.scene.getObjectByName('pantalla');
const liveTexture = new THREE.CanvasTexture(canvas);
liveTexture.flipY = false;
liveTexture.colorSpace = THREE.SRGBColorSpace;
display.material = new THREE.MeshBasicMaterial({ map: liveTexture });
// Después de dibujar un fotograma nuevo en el lienzo:
liveTexture.needsUpdate = true;
```

## Oclusión ambiental

Cycles hornea la oclusión en CPU con el portátil abierto a 110,63°. El teclado y su cubeta ocupan dos franjas de un atlas de 1792 × 1152 px, con un radio de oclusión de 8 mm. Los faldones de cada tecla se despliegan en UV para que cada pendiente reciba su propia sombra. El chasis, el borde del panel táctil, la bisagra, los puertos y el pie de la tapa comparten un segundo atlas de 2048 × 2048 px, horneado con un radio de 15 mm. [Script de horneado](bake_ao.py)

| Imagen incrustada | Aplicación en Three.js |
| --- | --- |
| `ao_keyboard.jpg` | `occlusionTexture` en la cara de las teclas. El canal rojo contiene la AO lineal. Las leyendas usan `uv` y la AO usa `uv1`. |
| `key_contact.jpg` | Versión del mismo horneado con contraste ajustado y codificada en sRGB. Multiplica el color base de los bordes, los faldones y la cubeta para que los huecos conserven contraste bajo la luz directa de la mesa. |
| `ao_case.jpg` | `occlusionTexture` del chasis y los herrajes. El material indica el juego de UV. Por ejemplo, los símbolos de los puertos usan `uv` y su AO usa `uv1`. |

## Regeneración

Desde PowerShell, en esta misma carpeta, ejecuta el comando siguiente con Blender 5.2 y `uv` disponibles.

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' -b --factory-startup --python-exit-code 1 --python build_victus.py
```

El comando reconstruye la geometría desde una escena vacía, dibuja las cuatro texturas de serigrafía, hornea los dos atlas, exporta `victus.glb` y renderiza las tres vistas de producto. Añade `-- --glb-only` para generar el GLB con todo el horneado y omitir las fotografías. La primera ejecución descarga las dependencias con `uv`. Los mapas intermedios se vuelven a generar en `.work/textures/`. [Generador](build_victus.py) · [Texturas dibujadas con código](make_textures.py) · [Distribución del teclado](keyboard_layout.py)

Para repetir las capturas web, copia el GLB como `presentacion/modelos/_prueba-victus.glb` y sirve la raíz del repositorio (`cd web && npm run serve`, en http://127.0.0.1:8000/). Usa un plan por vista con `presentacion/scripts/capturas.mjs`, la página `presentacion/scripts/prueba-modelo.html?m=_prueba-victus.glb`, tamaño 1600 × 1000, y espera a `document.body.dataset.ready`. Añade los parámetros de cámara de la tabla a la URL, guarda cada PNG en `previews/` y borra la copia temporal al terminar.

| Salida | Cámara `cx, cy, cz` (mm) | Objetivo `tx, ty, tz` (mm) | `fov` |
| --- | --- | --- | --- |
| `threejs-lejos.png` | −650, 380, 1500 | 0, 60, 0 | 14° |
| `threejs-cerca.png` | −120, 320, 330 | −40, 10, 20 | 35° |

## Verificación y fidelidad

Al repetir la construcción con Blender 5.2.2 y el directorio de texturas vacío, el GLB coincidió byte a byte con la copia guardada antes de reconstruirlo. Ambos dieron el SHA-256 `6463751870c92618f5dcf09e30ce8f8bf48375c64535973965318b5d60842b31`. La comparación en Chrome dio **0 píxeles distintos** en cada una de las dos vistas de Three.js.

El validador glTF de Khronos dio **0 errores y 0 advertencias**. En Three.js r187 se comprobó que cada mapa de color y AO cargaba con el canal UV declarado. También se verificaron los nodos `usb_1`, `usb_2`, `pantalla` y `tapa`, las coordenadas de los anclajes y las medidas exteriores con el portátil cerrado. Una textura de prueba de cuatro colores confirmó la orientación de las cuatro esquinas del LCD.

La posición de ambos USB-A responde al montaje de laboratorio. Las distancias entre los demás conectores, la rejilla inferior y los pies son aproximaciones. Las perforaciones finas de las rejillas se representan con textura y pueden verse planas en un primerísimo plano rasante. La sombra alrededor de la bisagra corresponde a la apertura del horneado y queda fija si se anima la tapa. En la vista lejana se aprecia una trama diagonal sobre el LCD apagado, también visible en el GLB de referencia de esta segunda vuelta.
