# Construye en Blender un Rigol DS1102D a escala (1 unidad = 1 mm) y lo exporta a GLB.
#   blender -b --factory-startup --python build_rigol.py -- <carpeta>
# En la carpeta tiene que estar front.png (panel.py). Deja rigol.glb y, si se pide, previews/*.png.
# Ejes de Blender: X a la derecha, −Y hacia quien mira (el frontal), Z arriba; el exportador glTF lo deja con Y
# arriba y el frontal mirando a +Z. Origen: centrado en X, Z = 0 bajo los pies y la caja centrada en Y.
# Medidas: 303 × 154 × 133 mm (ficha de Rigol); el frontal, medido en fotos de referencia (coordenadas del panel en
# mm desde su esquina de arriba a la izquierda, sin los pies: 303 × 143).
import bpy, bmesh, math, os, sys
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['.']
DIR = os.path.abspath(ARGS[0])
RENDER = '--render' in ARGS

W, H_FRAME, FEET = 303.0, 143.0, 11.0
FRONT = -59.0            # cara delantera del frontal
FRAME_D = 22.0           # fondo del frontal (la pieza clara)
BACK = 59.0              # trasera de la caja gris

def bx(x_mm): return x_mm - W / 2
def bz(y_mm): return FEET + H_FRAME - y_mm

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ── Materiales ──
def material(name, color, rough=0.5, metal=0.0, image=None, emission=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if image:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(image)
        tex.interpolation = 'Linear'
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

M = {
    'front': material('frontal', srgb('#ffffff'), 0.52, image=os.path.join(DIR, 'front.png')),
    'frame': material('carcasa_clara', srgb('#dcdad2'), 0.52),
    'recess': material('marco_pantalla', srgb('#bcbbb5'), 0.6),
    'housing': material('carcasa_gris', srgb('#a8a9a4'), 0.62),
    'knob': material('mandos', srgb('#e8e7e3'), 0.42),
    'metal': material('metal', srgb('#cfd0d2'), 0.28, 1.0),
    'dark': material('negro', srgb('#1c1d1f'), 0.55),
    'lcd_frame': material('borde_lcd', srgb('#141517'), 0.4),
    'white': material('aislante', srgb('#f1f0ea'), 0.4),
    'vent': material('rejilla', srgb('#3a3b3c'), 0.7),
    'screen': material('pantalla', srgb('#000000'), 0.3),
}

def new_object(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    for m in mats:
        me.materials.append(M[m])
    return ob

# ── Perfiles ──
def rounded_rect(x0, y0, x1, y1, r, seg=10):
    """Rectángulo redondeado del panel (mm) → lista de puntos (bx, bz) en sentido antihorario visto de frente."""
    pts = []
    corners = ((x1 - r, y1 - r, 270), (x1 - r, y0 + r, 0), (x0 + r, y0 + r, 90), (x0 + r, y1 - r, 180))
    for cx, cy, a0 in corners:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            # ángulo medido con y del panel hacia abajo: se pasa a (bx, bz)
            p = (bx(cx + r * math.cos(a)), bz(cy - r * math.sin(a)))
            if not pts or (abs(p[0] - pts[-1][0]) + abs(p[1] - pts[-1][1])) > 0.05:
                pts.append(p)
    if (abs(pts[0][0] - pts[-1][0]) + abs(pts[0][1] - pts[-1][1])) <= 0.05:
        pts.pop()
    return pts

def prism_y(pts, y0, y1, grow_front=0.0):
    """Prisma a lo largo de Y con el contorno pts (bx, bz); y0 es la cara de delante. grow_front ensancha la cara de
    delante (embudos)."""
    bm = bmesh.new()
    if grow_front:
        cx = sum(p[0] for p in pts) / len(pts); cz = sum(p[1] for p in pts) / len(pts)
    front, back = [], []
    for (x, z) in pts:
        if grow_front:
            d = Vector((x - cx, z - cz))
            # se aleja del centro una distancia fija, no un factor
            n = d.normalized() if d.length else Vector((0, 0))
            fx, fz = x + n.x * grow_front, z + n.y * grow_front
        else:
            fx, fz = x, z
        front.append(bm.verts.new((fx, y0, fz)))
        back.append(bm.verts.new((x, y1, z)))
    bm.faces.new(list(reversed(front)))
    bm.faces.new(back)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def prism_x(pts_yz, x0, x1):
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in pts_yz]
    b = [bm.verts.new((x1, y, z)) for y, z in pts_yz]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    n = len(pts_yz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def apply_modifiers(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects: o.select_set(o == ob)
    for mod in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)

def bevel(ob, width, segments=3, angle=30):
    mod = ob.modifiers.new('bisel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(angle)
    mod.harden_normals = False
    apply_modifiers(ob)

def boolean(ob, cutter, op='DIFFERENCE'):
    mod = ob.modifiers.new('bool', 'BOOLEAN')
    mod.operation = op
    mod.object = cutter
    mod.solver = 'EXACT'
    apply_modifiers(ob)
    bpy.data.objects.remove(cutter, do_unlink=True)

def project_front(ob, only_mat=None):
    """UV plana del frontal: u, v a partir de (x, z), como si la textura se proyectara desde delante."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    for poly in me.polygons:
        if only_mat is not None and poly.material_index != only_mat:
            continue
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = ((co.x + W / 2) / W, (co.z - FEET) / H_FRAME)

def smooth(ob, angle=35):
    me = ob.data
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(angle))

parts = []

# ── El frontal: la pieza clara, con el hueco de la pantalla ──
frame = new_object('frontal', prism_y(rounded_rect(0, 0, W, H_FRAME, 7.5), FRONT, FRONT + FRAME_D), ['front', 'frame', 'recess'])
# el hueco entra en embudo: en la cara de delante mide 22–165 × 16,6–117 y en el fondo, 2,6 mm menos por lado
cut = new_object('corte', prism_y(rounded_rect(24.6, 19.2, 162.4, 114.4, 4.0), FRONT - 5, FRONT + 7.0, grow_front=4.5), ['recess'])
boolean(frame, cut)
bevel(frame, 1.6, 3, 30)
# Materiales: la cara de delante lleva la serigrafía; dentro del hueco, el gris del marco
for p in frame.data.polygons:
    c, n = p.center, p.normal
    inside = (bx(22.5) < c.x < bx(164.5)) and (bz(116.5) < c.z < bz(17.1)) and c.y > FRONT + 0.4
    if inside:
        p.material_index = 2
    elif n.y < -0.5:
        p.material_index = 0
    else:
        p.material_index = 1
project_front(frame)
smooth(frame)
parts.append(frame)

# La pantalla: borde negro y la zona activa (plano con UV de 0 a 1)
LCD = (37.5, 24.3, 151.4, 111.0)
lf = new_object('borde_lcd', prism_y(rounded_rect(LCD[0] - 2.2, LCD[1] - 2.2, LCD[2] + 2.2, LCD[3] + 2.2, 1.2), FRONT + 6.8, FRONT + 7.6), ['lcd_frame'])
smooth(lf); parts.append(lf)
bm = bmesh.new()
x0, x1, z0, z1, y = bx(LCD[0]), bx(LCD[2]), bz(LCD[3]), bz(LCD[1]), FRONT + 6.75
vs = [bm.verts.new(v) for v in ((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1))]
bm.faces.new(vs)
screen = new_object('pantalla', bm, ['screen'])
screen.data.uv_layers.new(name='UVMap')
for li, lp in enumerate(screen.data.loops):
    co = screen.data.vertices[lp.vertex_index].co
    screen.data.uv_layers.active.data[li].uv = ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
for p in screen.data.polygons:
    if p.normal.y > 0: p.flip()

# ── La caja gris de detrás, con la parte de arriba que cae hacia atrás ──
prof = [(FRONT + FRAME_D - 2, FEET + 3)]
prof.append((FRONT + FRAME_D - 2, FEET + H_FRAME - 3))
for i in range(13):
    a = math.radians(90 - 90 * i / 12)          # de arriba a la trasera, con un radio grande
    cy, cz, r = BACK - 34, 140 - 34, 34      # la parte de arriba baja de 151 a 140 mm hacia atrás
    prof.append((cy + r * math.cos(a), cz + r * math.sin(a)))
prof.append((BACK, FEET + 3))
housing = new_object('caja', prism_x(prof, -W / 2 + 3, W / 2 - 3), ['housing'])
bevel(housing, 4.0, 4, 30)
smooth(housing); parts.append(housing)

# Pies: delanteros y traseros
for (xa, xb) in ((18.0, 61.0), (243.0, 280.0)):
    f = new_object('pie', prism_y(rounded_rect(xa, H_FRAME - 1, xb, H_FRAME + FEET, 2.5), FRONT + 4, FRONT + 26), ['housing'])
    bevel(f, 1.2, 2); smooth(f); parts.append(f)
    r = new_object('pie_trasero', prism_y(rounded_rect(xa, H_FRAME - 6, xb, H_FRAME + FEET, 6.0), BACK - 26, BACK + 3), ['housing'])
    bevel(r, 2.0, 3); smooth(r); parts.append(r)

# Rejillas de los lados: ranuras oscuras un pelo por fuera de la caja
for side in (-1, 1):
    xs = side * (W / 2 - 3 + 0.08)
    for col in range(3):
        ya = -31 + col * 21.6
        for row in range(8):
            za = 66 + row * 5.3
            bm = bmesh.new()
            pts = [(xs, ya, za), (xs, ya + 19.4, za), (xs, ya + 19.4, za + 3.3), (xs, ya, za + 3.3)]
            vs = [bm.verts.new(p) for p in pts]
            f = bm.faces.new(vs if side > 0 else list(reversed(vs)))
            o = new_object('ranura', bm, ['vent'])
            parts.append(o)

# ── Teclas de goma: su cara de delante y sus lados toman la serigrafía (color y leyenda) ──
def key(cx, cy, w, h, depth=2.6, r=None):
    r = h / 2 - 0.01 if r is None else r
    o = new_object('tecla', prism_y(rounded_rect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, r, 8), FRONT - depth, FRONT + 0.5), ['front'])
    bevel(o, 0.7, 3, 30)
    project_front(o); smooth(o, 40)
    parts.append(o)

for y in (18.0, 30.8):
    for x in (212.2, 229.1, 246.0):
        key(x, y, 12.6, 5.6)
key(265.6, 23.2, 11.6, 6.0); key(288.0, 23.2, 15.0, 6.0)
for y in (48.25, 60.75, 73.25, 86.1, 98.5):
    key(195.6, y, 12.6, 6.0)
key(223.2, 73.25, 11.6, 5.6); key(254.4, 73.25, 11.6, 5.6)
for y in (73.25, 86.0, 98.6):
    key(284.2, y, 11.0, 5.6)
for y in (41.0, 55.5, 69.4, 84.0, 98.6):
    key(172.8, y, 11.8, 6.2, 2.8, 2.5)
# El botón redondo de MENU ON/OFF
key(172.8, 26.4, 7.0, 7.0, 2.4, 3.49)

# ── Mandos moleteados ──
def knob(cx, cy, r, depth, ribs=36):
    bm = bmesh.new()
    x, z = bx(cx), bz(cy)
    n = ribs * 2
    rings = []
    for (yy, rr, k) in ((FRONT + 0.5, r * 1.02, 1.0), (FRONT - depth + 1.2, r, 1.0), (FRONT - depth, r * 0.9, 0.0)):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            rad = rr * (1.0 if (i % 2 == 0 or k == 0.0) else 0.955)
            ring.append(bm.verts.new((x + rad * math.cos(a), yy, z + rad * math.sin(a))))
        rings.append(ring)
    for ra, rb in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
    top = bm.verts.new((x, FRONT - depth - 0.6, z))
    for i in range(n):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % n], top))
    bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object('mando', bm, ['knob'])
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(50))
    parts.append(o)
    # el aro de la base, algo más oscuro, como el de los Rigol
    ring = new_object('aro', prism_y(rounded_rect(cx - r - 1.2, cy - r - 1.2, cx + r + 1.2, cy + r + 1.2, r + 1.19, 12), FRONT - 1.2, FRONT + 0.3), ['knob'])
    smooth(ring); parts.append(ring)

knob(194.0, 30.0, 6.3, 11)
knob(223.7, 57.0, 6.8, 12); knob(223.7, 93.0, 9.6, 14)
knob(255.0, 57.0, 6.8, 12); knob(255.0, 93.0, 9.6, 14)
knob(284.9, 57.0, 6.8, 12)

# ── BNC: el plato, la tuerca, el cuerpo hueco, los tetones, el aislante y la aguja ──
def cyl(name, mat, cx, cy, r, y0, y1, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=abs(y1 - y0), location=(bx(cx), (y0 + y1) / 2, bz(cy)), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(M[mat])
    return o

for cx in (202.0, 234.0, 266.5):
    cy = 123.0
    plate = new_object('plato_bnc', prism_y(rounded_rect(cx - 10.0, cy - 10.0, cx + 10.0, cy + 10.0, 9.99, 14), FRONT - 0.9, FRONT + 0.4), ['front'])
    bevel(plate, 0.5, 2); project_front(plate); smooth(plate); parts.append(plate)
    nut = cyl('tuerca', 'metal', cx, cy, 6.9, FRONT - 3.2, FRONT - 0.9, 6); nut.rotation_euler.y = math.radians(30)
    bevel(nut, 0.4, 2, 40); smooth(nut); parts.append(nut)
    body = cyl('cuerpo_bnc', 'metal', cx, cy, 4.9, FRONT - 12.0, FRONT - 3.2, 32)
    hole = cyl('hueco', 'dark', cx, cy, 3.7, FRONT - 13.0, FRONT - 9.5, 32)
    boolean(body, hole)
    bevel(body, 0.35, 2, 40); smooth(body); parts.append(body)
    ins = cyl('aislante', 'white', cx, cy, 3.7, FRONT - 9.6, FRONT - 9.4, 32); parts.append(ins)
    pin = cyl('aguja', 'metal', cx, cy, 0.6, FRONT - 10.6, FRONT - 9.5, 12); parts.append(pin)
    for s in (-1, 1):
        stud = cyl('teton', 'metal', cx + s * 5.6, cy, 0.85, FRONT - 6.0, FRONT - 5.0, 12)
        stud.rotation_euler = (math.pi / 2, 0, math.pi / 2)
        stud.location.x = bx(cx) + s * 5.3
        stud.location.y = FRONT - 6.0
        parts.append(stud)

# ── USB, conector del analizador lógico y compensación de la sonda ──
def box(name, mat, x0, y0, x1, y1, ya, yb, bev=0.0):
    o = new_object(name, prism_y(rounded_rect(x0, y0, x1, y1, max(0.05, min(bev * 2, (x1 - x0) / 2 - 0.01, (y1 - y0) / 2 - 0.01)), 4), ya, yb), [mat])
    if bev: bevel(o, bev, 2)
    smooth(o); parts.append(o)
    return o

box('usb_marco', 'metal', 50.6, 131.7, 64.6, 138.9, FRONT - 0.6, FRONT + 1, 0.3)
box('usb_dentro', 'dark', 51.4, 132.4, 63.8, 138.2, FRONT - 0.62, FRONT + 1)
box('usb_lengua', 'white', 52.3, 133.3, 62.9, 135.1, FRONT - 0.66, FRONT + 1)
box('la_placa', 'metal', 88.6, 124.3, 154.4, 136.4, FRONT - 0.8, FRONT + 1, 0.4)
box('la_cuerpo', 'metal', 95.4, 126.2, 147.6, 134.6, FRONT - 4.2, FRONT, 0.8)
box('la_dentro', 'dark', 96.6, 127.4, 146.4, 133.4, FRONT - 4.25, FRONT)
for i in range(34):
    box('la_pin', 'metal', 98.6 + i * 1.38, 129.1, 99.2 + i * 1.38, 131.7, FRONT - 3.0, FRONT)
for sx in (91.6, 151.4):
    s = cyl('tornillo', 'metal', sx, 130.3, 1.9, FRONT - 2.4, FRONT - 0.8, 16); bevel(s, 0.4, 2, 40); smooth(s); parts.append(s)
for cy in (118.6, 129.8):
    box('terminal', 'metal', 284.6, cy - 2.4, 288.0, cy + 2.4, FRONT - 5.0, FRONT + 0.5, 0.4)

# ── Empties en las bocas de las tomas: la escena engancha ahí los cables ──
for name, cx in (('bnc_ch1', 202.0), ('bnc_ch2', 234.0), ('bnc_ext', 266.5)):
    e = bpy.data.objects.new(name, None)
    e.location = (bx(cx), FRONT - 12.0, bz(123.0))
    scene.collection.objects.link(e)

# Se juntan todas las piezas en una malla con varios materiales (la pantalla va aparte)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = frame
bpy.ops.object.join()
frame.name = 'rigol_ds1102d'

out = os.path.join(DIR, 'rigol.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True,
                          export_image_format='JPEG', export_jpeg_quality=90, export_cameras=False, export_lights=False)
tris = sum(len(p.vertices) - 2 for p in frame.data.polygons) + 2
print('GLB', out, os.path.getsize(out), 'tris', tris)

if RENDER:
    # Vistas de comprobación con Cycles: fondo como el de la diapositiva, una luz de ambiente y un sol
    os.makedirs(os.path.join(DIR, 'previews'), exist_ok=True)
    world = bpy.data.worlds.new('mundo'); scene.world = world; world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*srgb('#f5f5f7'), 1); bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN')); sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30)); scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, 0))
    floor = bpy.context.active_object; floor.data.materials.append(material('suelo', srgb('#f5f5f7'), 0.8))
    scene.render.engine = 'CYCLES'; scene.cycles.samples = int(os.environ.get('MUESTRAS', '48')); scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    scene.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 60
    def shoot(name, loc, target=(0, 0, 80)):
        cam.location = loc
        d = Vector(target) - Vector(loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(DIR, 'previews', name)
        bpy.ops.render.render(write_still=True)
    shoot('frente.png', (0, -900, 90))
    shoot('tres-cuartos.png', (-520, -720, 330))
    shoot('lado.png', (-900, 30, 90), (0, 0, 75))
