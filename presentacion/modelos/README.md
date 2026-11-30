# Modelos 3D de la mesa de laboratorio

La escena de la mesa (`js/escenas/mesa.js`, diapositiva «Lo que medimos») carga dos modelos hechos en Blender y
exportados a glTF binario. Están en milímetros, con Y arriba, el frente mirando a +Z y el origen centrado en el
aparato y apoyado en Y = 0. Cada uno tiene una malla llamada `pantalla`, con UV de 0 a 1 en la zona activa, sobre
la que la escena pone una textura viva con trazas medidas con el ChipWhisperer-Nano.

| Fichero | Aparato | Medidas (mm) | Tamaño | Triángulos |
|---|---|---|---|---|
| `rigol-ds1102d.glb` | Osciloscopio Rigol DS1102D, el de los laboratorios de la universidad | 303 × 154 × 133 | 1,1 MB | ~30 000 |
| `hp-victus-15.glb` | Portátil HP VICTUS 15-fa1005ns, blanco cerámico | 357,9 × 255 × 23,5 (cerrado) | 7,6 MB | ~77 000 |

Las medidas exteriores salen de las fichas de los fabricantes: la del
[Rigol DS1000E/DS1000D](https://www.hep.phy.cam.ac.uk/~lester/pv/Rigol/Docs/DS1000E%20datasheet.pdf) y la de HP
de la serie [15-fa1000](https://media.flixcar.com/f360cdn/hp-121855889-c08627104.pdf#page=3), consultadas el
2026-11-30. El frontal del Rigol se midió sobre fotos de producto y la disposición del teclado del portátil, sobre
una foto de HP. **Las fotos solo se usaron como referencia y no se incluyen**: todas las texturas se dibujan con
código (Pillow), así que en el repositorio no hay imágenes de terceros. Las marcas y logotipos que aparecen
(RIGOL, VICTUS, B&O) son de sus dueños; salen solo para que se reconozcan los aparatos.

## Cómo se regeneran

Hace falta Blender 5.2 y `uv`. Los scripts dejan el GLB y sus ficheros de trabajo en la carpeta de cada modelo
(ignorados por git); después se copia el GLB aquí con su nombre.

```sh
# Rigol: primero la serigrafía del frontal (front.png) y después el modelo (rigol.glb; --render añade vistas de Cycles)
cd presentacion/modelos/fuentes/rigol
uv run --no-project --with pillow python -I panel.py front.png
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python build_rigol.py -- . [--render]

# Portátil: texturas, geometría, horneado de la oclusión ambiental (Cycles) y exportación (victus.glb)
cd presentacion/modelos/fuentes/victus
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 --python build_victus.py -- --glb-only
```

El portátil lo modeló Codex (`fuentes/victus/NOTAS.md`, que es su informe), y el horneado de la oclusión ambiental
(`bake_ao.py`) se añadió en una segunda vuelta: sin él, Three.js no dibuja la sombra entre las teclas blancas y el
teclado no se lee de lejos. Reconstruido desde cero con Blender 5.2.2, el GLB sale idéntico byte a byte.

Para ver un modelo suelto con la luz de la escena, `scripts/prueba-modelo.html?m=<fichero>&cx=…&cy=…&cz=…&tx=…&ty=…&tz=…&fov=…`
(cámara y objetivo en mm), servida desde la raíz del repositorio.
