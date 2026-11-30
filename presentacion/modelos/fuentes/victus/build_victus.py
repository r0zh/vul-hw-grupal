"""Construye el portátil, exporta el GLB y fotografía tres vistas con Cycles."""

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))
from keyboard_layout import DECK_BOUNDS, KEY_BOUNDS, PITCH, make_layout
from bake_ao import bake_contacts, unwrap_key

WORK = ROOT / ".work"
TEXTURES = WORK / "textures"
W, D = 357.9, 255.0
TOP = 16.65
HINGE = (0, 106.8, 18.0)


def texture_tool(*args):
    cache = WORK / "uv-cache"
    temp = WORK / "tmp"
    temp.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, UV_CACHE_DIR=str(cache), UV_PYTHON_INSTALL_DIR=str(WORK / "python"),
               TMP=str(temp), TEMP=str(temp), TMPDIR=str(temp), PYTHONDONTWRITEBYTECODE="1")
    command = [shutil.which("uv") or "uv", "run", "--no-project", "--python", "3.13",
               "--with", "pillow==13.0.0", "--with", "numpy==2.5.5", "python", "-I", str(ROOT / "make_textures.py")]
    subprocess.run(command+list(map(str,args)), cwd=ROOT, env=env, check=True)


def linear(hex_color):
    rgb = [int(hex_color[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb)+(1.0,)


def material(name, color, roughness=.45, metallic=0.0, texture=None):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = linear(color)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for prop,value in [("Base Color",linear(color)),("Roughness",roughness),("Metallic",metallic)]:
        shader.inputs[prop].default_value = value
    if texture:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(TEXTURES/texture), check_existing=True)
        mat.node_tree.links.new(node.outputs["Color"],shader.inputs["Base Color"])
    return mat


def empty(name, location):
    obj = bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.empty_display_size = 2
    return obj


def mesh(name, vertices, faces, mat, parent=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    obj.parent = parent
    return obj


def round_rect(w, h, r, cx=0, cy=0, steps=6):
    r = min(r,w/2-.0001,h/2-.0001)
    pts = []
    for x,y,start in [(w/2-r,-h/2+r,-90),(w/2-r,h/2-r,0),
                      (-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180)]:
        for j in range(steps+1):
            a=math.radians(start+90*j/steps)
            pts.append((cx+x+r*math.cos(a),cy+y+r*math.sin(a)))
    return pts


def rings(name, contours, mat, parent=None, cap=True):
    n=len(contours[0])
    vertices=[p for contour in contours for p in contour]
    faces=[]
    for i in range(len(contours)-1):
        for j in range(n):
            k=(j+1)%n
            faces.append((i*n+j,i*n+k,(i+1)*n+k,(i+1)*n+j))
    if cap:
        faces.extend([tuple(reversed(range(n))),tuple(range(len(vertices)-n,len(vertices)))])
    obj=mesh(name,vertices,faces,mat,parent)
    for p in obj.data.polygons[:(len(contours)-1)*n]:
        p.use_smooth=True
    return obj


def at_z(points,z):
    return [(x,y,z) for x,y in points]


def prism(name,points,z0,z1,mat,parent=None):
    return rings(name,[at_z(points,z0),at_z(points,z1)],mat,parent)


def apply(obj,modifier):
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def soften(obj, width, segments=3):
    if width>0:
        mod=obj.modifiers.new("Molded edge","BEVEL")
        mod.width=width
        mod.segments=segments
        mod.limit_method='ANGLE'
        mod.angle_limit=.30
        mod.harden_normals=True
        apply(obj,mod)
    normal=obj.modifiers.new("Face normals","WEIGHTED_NORMAL")
    normal.keep_sharp=True
    normal.weight=50
    apply(obj,normal)
    return obj


def plate(name,x,y,w,h,z0,z1,r,mat,edge=.1,parent=None):
    narrow=min(w,h)
    steps=2 if narrow<2 else 4 if narrow<18 else 6
    obj=prism(name,round_rect(w,h,r,x,y,steps),z0,z1,mat,parent)
    return soften(obj,edge,1 if narrow<2 else 2 if narrow<18 else 3)


def difference(obj,cutter):
    mod=obj.modifiers.new("Pocket","BOOLEAN")
    mod.operation='DIFFERENCE'
    mod.solver='EXACT'
    mod.object=cutter
    apply(obj,mod)
    bpy.data.objects.remove(cutter,do_unlink=True)


def project(obj, bounds, mat, select, coords=lambda p:(p.x,p.y)):
    data=obj.data
    uv=data.uv_layers.active or data.uv_layers.new(name="UVMap")
    if mat.name not in data.materials:
        data.materials.append(mat)
    slot=data.materials.find(mat.name)
    x0,y0,x1,y1=bounds
    for p in data.polygons:
        if select(p):
            p.material_index=slot
            for idx in p.loop_indices:
                x,y=coords(data.vertices[data.loops[idx].vertex_index].co)
                uv.data[idx].uv=((x-x0)/(x1-x0),(y-y0)/(y1-y0))


def circle(cx,cy,rx,ry,n=32):
    return [(cx+rx*math.cos(2*math.pi*i/n),cy+ry*math.sin(2*math.pi*i/n)) for i in range(n)]


def section(points, level, axis):
    if axis=="side":
        return [(level,u,v) for u,v in points]
    return [(-u,level,v) for u,v in points]


def socket_cut(shell, points, low, high, axis="side"):
    cutter=rings("tool",[section(points,low,axis),section(points,high,axis)],shell_mat)
    difference(shell,cutter)


def socket_well(name,points,center,surface,direction,axis,depth,liner):
    # Aro, pared interior y fondo; la embocadura exterior queda abierta de verdad.
    cu,cv=center
    inner=[(cu+(u-cu)*.928,cv+(v-cv)*.84) for u,v in points]
    levels=[(points,.19),(inner,.26),(inner,depth)]
    contours=[section(p,surface+direction*d,axis) for p,d in levels]
    obj=rings(name,contours,metal,cap=False)
    obj.data.materials.append(liner)
    for face in obj.data.polygons[len(points):]:
        face.material_index=1
    face=contours[-1]
    mesh(name+"_back",face,[tuple(range(len(face)))],dark)
    return obj


def side_insert(name,x,y,z,depth,w,h,mat,edge=.10):
    return plate(name,x,y,depth,w,z-h/2,z+h/2,min(.35,w/5,depth/5),mat,edge)


def chassis():
    # La panza se recoge hacia los pies. El costado es vertical a la altura de las bocas.
    dimensions=[(346.8,-117.1,123.6,1.85,6.8),(350.0,-118.7,124.8,2.37,7.1),
                (357.9,-120.8,127.5,5.65,6.0),(357.9,-126.4,127.5,11.40,6.0),
                (357.9,-127.5,127.5,14.55,6.0)]
    tub=rings("lower_shell",[at_z(round_rect(w,back-front,r,0,(back+front)/2),z)
                               for w,front,back,z,r in dimensions],shell_mat)
    for y in [54,-14]:
        hole=round_rect(13.65,5.32,.72,y,9.5)
        socket_cut(tub,hole,-181,-167)
        socket_well("usb_housing_"+str(y),hole,(y,9.5),-178.95,1,"side",10.2,metal_dark)
        side_insert("usb_tongue", -173.6,y,10.60,7.8,10.97,1.04,graphite,.19)
        for k in range(4):
            side_insert("usb_contact", -174.3,y+(k-1.5)*2.22,10.05,5.1,.62,.12,gold,.035)
    for y,z,w,h,r,name in [(99,9.6,6.25,6.25,3.12,"dc_input"),(75,9.9,14.0,8.6,1.0,"ethernet"),
                              (27,9.7,15.3,5.6,.45,"hdmi"),(-38,9.6,24.6,2.25,.72,"sd_reader"),
                              (-64,9.65,3.92,3.92,1.95,"headset")]:
        hole=round_rect(w,h,r,y,z)
        if name=="hdmi":
            hole=[(y-5.65,z-2.78),(y+5.65,z-2.78),(y+7.65,z-.7),
                  (y+7.65,z+2.75),(y-7.65,z+2.75),(y-7.65,z-.7)]
        socket_cut(tub,hole,-181,-168)
        socket_well(name,hole,(y,z),-178.95,1,"side",8.2,metal_dark)
        if name=="dc_input":
            pin=circle(y,z,.57,.57,16)
            soften(rings("dc_pin",[section(pin,-176.9,"side"),section(pin,-170.5,"side")],metal),.09)
        if name=="hdmi":
            side_insert("hdmi_tongue",-174.9,y,z+.52,5.65,10.6,.92,graphite)
            for k in range(10):
                side_insert("hdmi_contact",-175.0,y+(k-4.5)*.91,z+.02,3.0,.35,.10,gold,.025)
        if name=="ethernet":
            for k in range(8):
                side_insert("ethernet_contact",-173.4,y+(k-3.5)*1.05,z+2.35,5.1,.42,.36,gold)
            side_insert("ethernet_latch",-177.3,y,z-3.10,3,8.3,.72,graphite)
    hole=round_rect(9.32,3.42,1.65,48,10)
    socket_cut(tub,hole,168,181)
    socket_well("usb_c",hole,(48,10),178.95,-1,"side",7.7,metal_dark)
    side_insert("usb_c_tongue",174.2,48,10,5.6,6.7,.57,graphite)

    for x in (-89,89):
        hole=round_rect(150,6.9,1.45,-x,9.7)
        socket_cut(tub,hole,118,130,"rear")
        socket_well("rear_exhaust",hole,(-x,9.7),127.5,-1,"rear",7.8,graphite)
        for i in range(29):
            plate("exhaust_fin",x+(i-14)*4.98,124.35,1.12,5.7,6.7,12.61,.36,metal_dark,.14)
    soften(tub,.32)
    project(tub,(-127.5,0,127.5,16.7),side_ink,
            lambda p:p.normal.x<-.98 and p.center.x<-178.70, lambda v:(-v.y,v.z))
    # Junta de tapas, de espesor submilimétrico.
    plate("case_seam",0,0,357.37,254.48,14.46,14.95,5.93,seam,.15)
    deck=prism("top_deck",round_rect(W,D,6),14.87,TOP,shell_top)
    keyboard_outline=round_rect(342.1,105.25,2.4,0,22.38)
    pad_outline=round_rect(125.6,77.9,1.74,-26.4,-77.7)
    for outline in [keyboard_outline,pad_outline]:
        difference(deck,prism("tool",outline,14,18,shell_top))
    # Rebaje central para introducir un dedo bajo el canto delantero.
    notch=prism("tool",round_rect(73,5.2,1.7,0,-128.4),15.90,18,shell_top)
    difference(deck,notch)
    soften(deck,.30)
    project(deck,DECK_BOUNDS,deck_ink,lambda p:p.normal.z>.992 and p.center.z>16.60)
    plate("keyboard_well",0,22.38,342.02,105.17,14.92,15.15,2.36,tray_color,.09)
    plate("touchpad_seam",-26.4,-77.7,125.57,77.87,15.01,16.18,1.73,seam,.13)
    plate("touchpad",-26.4,-77.7,124.72,77.02,15.71,16.53,1.53,pad_color,.23)
    for x in (-153,153):
        for y in (-97,94):
            plate("rubber_foot",x,y,16.4,6.0,0,2.47,2.93,rubber,.52)
    vent=plate("bottom_intake",0,61.0,282,68,1.60,2.06,3.0,shell_mat,.13)
    project(vent,(-141,27,141,95),intake,lambda p:p.normal.z<-.99)
    for x,y in [(-155,-110),(155,-110),(-163,8),(163,8),(-151,109),(151,109),(0,111)]:
        plate("screw_well",x,y,4.85,4.85,1.63,1.94,2.42,seam,.10)
        plate("screw_head",x,y,3.64,3.64,1.52,1.80,1.81,metal_dark,.08)
        for a in [0,math.pi/2]:
            pts=round_rect(2.10,.39,.15)
            pts=[(x+u*math.cos(a)-v*math.sin(a),y+u*math.sin(a)+v*math.cos(a)) for u,v in pts]
            prism("screw_drive",pts,1.50,1.54,dark)
    for y,name in [(54,"usb_1"),(-14,"usb_2")]:
        empty(name,(-W/2,y,9.5))


def join(parts,name):
    if len(parts)==1:
        parts[0].name=name
        return parts[0]
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
    parts[0].name=name
    return parts[0]


def fillet_polygon(points,radius):
    result=[]
    for i,point in enumerate(points):
        center=Vector(point)
        a=center+(Vector(points[i-1])-center).normalized()*radius
        b=center+(Vector(points[(i+1)%len(points)])-center).normalized()*radius
        for j in range(5):
            t=j/4
            p=(1-t)**2*a+2*t*(1-t)*center+t*t*b
            result.append(tuple(p))
    return result


def keyboard():
    parts=[]
    for key in make_layout():
        x,y,w,h=(key[k] for k in ("x","y","w","h"))
        if key["shape"]=="iso":
            step=PITCH*.25
            outline=fillet_polygon([(-w/2+step,-h/2),(w/2,-h/2),(w/2,h/2),
                                    (-w/2,h/2),(-w/2,0),(-w/2+step,0)],.85)
        else:
            outline=round_rect(w,h,1.24,steps=4)
        # El faldón sube en dos pendientes; el centro de la superficie baja una décima.
        profile=[(.64,15.13),(.18,15.37),(0,15.75),(.16,16.14),
                 (.48,16.83),(.69,17.03),(.93,17.10)]
        contours=[[(x+u*(1-2*d/w),y+v*(1-2*d/h),z) for u,v in outline]
                  for d,z in profile]
        contours.append([(x+u*.68,y+v*.69,17.01) for u,v in outline])
        cap=rings("key_"+key["name"],contours,key_side)
        n=len(outline)
        cap.data.materials.append(key_shadow)
        for face in cap.data.polygons[:2*n]:
            face.material_index=1
        project(cap,KEY_BOUNDS,key_ink,lambda p:p.center.z>17.025 or p.index==len(cap.data.polygons)-1)
        unwrap_key(cap,outline,x,y,w,h)
        parts.append(cap)
        if key["label"] in ("F","J") or key["name"]=="pad_3_1":
            parts.append(plate("homing_bar",x,y-5.0,3.2,.49,17.02,17.23,.23,key_side,.08))
    join(parts,"keyboard")


def badge(name,y,width,z,parent,mat):
    path=[(-.50,.25),(-.165,.25),(0,.085),(.165,.25),(.50,.25),(0,-.25)]
    pts=[(u*width,y+v*width) for u,v in reversed(path)]
    return soften(prism(name,pts,z,z+.19,mat,parent),.07)


def hinge():
    for x in [-115,115]:
        plate("hinge_mount",x,HINGE[1]+1,28.5,12.35,15.65,20.41,2.6,graphite,.49)
    # Perfil levemente facetado del capuchón largo de la bisagra.
    points=fillet_polygon([(97.05,16.72),(97.72,15.85),(110.45,14.50),
                           (112.22,16.84),(111.77,20.42),(109.49,22.61),
                           (104.50,23.31),(100.02,21.29)],.62)
    soften(rings("hinge_barrel",[section(points,-132.6,"side"),section(points,132.6,"side")],hinge_color),.22)
    for x in [-132.9,132.9]:
        points=circle(106.8,18.17,4.17,4.17)
        soften(rings("hinge_collar",[section(points,x-.30,"side"),section(points,x+.30,"side")],metal_dark),.13)


def lid():
    pivot=empty("tapa",HINGE)
    pivot.empty_display_size=10
    pivot.rotation_euler.x=math.pi/2-.36
    center=118.75
    # Dorso convexo y labio cerámico que aflora alrededor del marco negro.
    contours=[]
    for w,h,r,z in [(350.7,230.6,4.40,-5.34),(354.0,234.1,4.35,-5.13),
                    (355.65,235.75,4.23,-4.39),(355.9,236.0,4.16,-3.91),
                    (355.9,236.0,4.16,-.47),(355.48,235.57,4.03,-.16)]:
        contours.append(at_z(round_rect(w,h-5.1,r,0,center,steps=8),z))
    soften(rings("lid_shell",contours,shell_top,pivot),.15)
    plate("lid_seam",0,center,355.58,230.58,-.25,.08,4.1,dark,.13,pivot)
    active_y=130.0
    outer=round_rect(355.32,230.30,3.85,0,center,steps=8)
    inner=round_rect(344.58,193.98,.38,0,active_y,steps=8)
    bezel=rings("display_bezel",[at_z(outer,-.01),at_z(outer,.88),
                at_z(inner,.88),at_z(inner,.18)],bezel_mat,pivot,False)
    # El marco recorre el perímetro, sin superficie por encima del LCD.
    for p in bezel.data.polygons:
        if p.normal.z>.97:
            p.use_smooth=False
    soften(bezel,.20)
    plate("display_bed",0,active_y,345.3,194.6,.017,.225,.54,dark,.06,pivot)
    display=mesh("pantalla",[(-172.1,active_y-96.8,.255),(172.1,active_y-96.8,.255),
                  (172.1,active_y+96.8,.255),(-172.1,active_y+96.8,.255)],[(0,1,2,3)],screen_mat,pivot)
    uv=display.data.uv_layers.new(name="UVMap")
    for i,co in enumerate([(0,0),(1,0),(1,1),(0,1)]):
        uv.data[i].uv=co
    badge("bezel_badge",17.4,19.8,.89,pivot,face_logo)
    badge("lid_badge",117.5,60.0,-5.50,pivot,back_logo)
    def lens(name,x,y,r,z0,z1,mat):
        return soften(prism(name,circle(x,y,r,r),z0,z1,mat,pivot),.036)
    lens("webcam_ring",0,230.44,2.13,.89,1.02,graphite)
    lens("lens_bezel",0,230.44,1.49,1.015,1.08,metal_dark)
    lens("webcam_lens",0,230.44,1.12,1.07,1.14,optics)
    lens("lens_aperture",0,230.44,.58,1.135,1.16,dark)
    lens("lens_coating",-.42,230.88,.20,1.153,1.176,lens_glint)
    for x in [-32.4,32.4]:
        lens("microphone",x,230.45,.51,.883,.924,dark)
    lens("webcam_indicator",8.75,230.43,.42,.888,.932,metal_dark)
    return display


def configure_materials():
    global shell_top,shell_mat,pad_color,seam,tray_color,graphite,dark,metal,metal_dark
    global gold,rubber,hinge_color,face_logo,back_logo,bezel_mat,optics,lens_glint
    global key_side,key_shadow,deck_ink,key_ink,side_ink,intake,screen_mat
    shell_top=material("satin_ceramic","ecebe8",.45)
    shell_mat=material("lower_ceramic","e4e3df",.47)
    pad_color=material("touchpad_glass","e8e7e4",.37)
    seam=material("seam_shadow","8d8e8b",.55)
    tray_color=material("ceramic_well","b0b0ac",.52)
    graphite=material("graphite_plastic","303236",.44)
    dark=material("black_interior","101115",.58)
    metal=material("nickel_plate","afafb0",.30,.78)
    metal_dark=material("dark_steel","56595d",.34,.67)
    gold=material("gold_contacts","ba9956",.28,.72)
    rubber=material("rubber","646563",.78)
    hinge_color=material("anthracite_hinge","292a2d",.40,.12)
    face_logo=material("graphite_badge","717275",.32,.52)
    back_logo=material("black_chrome","777c87",.19,.91)
    bezel_mat=material("anthracite_bezel","191a1c",.59)
    bezel_mat.node_tree.nodes.get("Principled BSDF").inputs["Specular IOR Level"].default_value=.22
    optics=material("lens_glass","213440",.14,.33)
    lens_glint=material("blue_coating","859bae",.25,.18)
    key_side=material("key_edges","c4c4c1",.49)
    key_shadow=material("key_skirts","969793",.56)
    deck_ink=material("printed_deck","ecebe8",.45,texture="deck.jpg")
    key_ink=material("iso_es_legends","f1f0ed",.48,texture="keys.jpg")
    side_ink=material("port_symbols","e4e3df",.47,texture="side.jpg")
    intake=material("intake_pattern","c9c9c5",.59,texture="intake.jpg")
    screen_mat=material("pantalla","000000",.40)
    screen_mat.use_backface_culling=True


def inspect_glb(path):
    raw=path.read_bytes()
    assert raw[:4]==b"glTF" and struct.unpack_from("<I",raw,8)[0]==len(raw)
    json_length=struct.unpack_from("<I",raw,12)[0]
    doc=json.loads(raw[20:20+json_length])
    assert len(raw)<=8_000_000
    access=doc["accessors"]
    triangles=sum(access[p["indices"]]["count"]//3 for m in doc["meshes"] for p in m["primitives"])
    assert triangles<=80_000
    assert all("bufferView" in img and "uri" not in img for img in doc["images"])
    nodes={o["name"]:o for o in doc["nodes"]}
    for name,position in [("usb_1",[-178.95,9.5,-54]),("usb_2",[-178.95,9.5,14]),("tapa",[0,18,-106.8])]:
        assert np.allclose(nodes[name]["translation"],position)
    screen_node=nodes["pantalla"]
    assert doc["nodes"].index(screen_node) in nodes["tapa"]["children"]
    prim=doc["meshes"][screen_node["mesh"]]["primitives"][0]
    assert access[prim["indices"]]["count"]==6
    assert doc["materials"][prim["material"]]["name"]=="pantalla"
    assert np.allclose(doc["materials"][prim["material"]]["pbrMetallicRoughness"]["baseColorFactor"],[0,0,0,1])
    assert not doc.get("animations") and not doc.get("cameras")
    print(f"GLB verificado: {len(raw):,} bytes, {triangles:,} triángulos, {len(nodes)} nodos, {len(doc['images'])} imágenes.",flush=True)


def export():
    bpy.ops.object.select_all(action='SELECT')
    path=ROOT/"victus.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                              export_yup=True,export_apply=True,export_animations=False,
                              export_image_format="AUTO",export_extras=False,
                              export_cameras=False,export_lights=False)
    inspect_glb(path)


def studio(display):
    scene=bpy.context.scene
    scene.render.engine="CYCLES"
    scene.cycles.device="CPU"
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=3
    scene.cycles.glossy_bounces=3
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.055
    scene.render.film_transparent=True
    scene.render.image_settings.file_format="PNG"
    scene.render.image_settings.color_mode="RGBA"
    scene.view_settings.view_transform="Standard"
    scene.view_settings.look="None"
    scene.view_settings.exposure=0
    world=bpy.data.worlds.new("Studio")
    world.use_nodes=True
    world.node_tree.nodes["Background"].inputs[0].default_value=(.91,.93,.96,1)
    world.node_tree.nodes["Background"].inputs[1].default_value=.73
    scene.world=world
    # Solo la fotografía de producto usa un fondo de pantalla encendido.
    poster=material("studio_graphic","ffffff",.58)
    shader=poster.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value=(.002,.002,.002,1)
    shader.inputs["Specular IOR Level"].default_value=.10
    node=poster.node_tree.nodes.new("ShaderNodeTexImage")
    node.image=bpy.data.images.load(str(TEXTURES/"preview_screen.jpg"))
    poster.node_tree.links.new(node.outputs["Color"],shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value=.97
    display.data.materials[0]=poster

    floor=mesh("studio_floor",[(-1800,-1800,-.035),(1800,-1800,-.035),
               (1800,1800,-.035),(-1800,1800,-.035)],[(0,1,2,3)],material("paper","f5f5f7",.75))
    floor.is_shadow_catcher=True
    def softbox(name,position,target,energy,w,h,color):
        data=bpy.data.lights.new(name,"AREA")
        data.shape="RECTANGLE"
        data.size=w
        data.size_y=h
        data.energy=energy*1.36
        data.color=color
        obj=bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(obj)
        obj.location=position
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
    softbox("left_softbox",(-300,-270,490),(0,0,30),690000,390,325,(1.0,.969,.93))
    softbox("front_fill",(210,-385,220),(0,5,75),245000,350,250,(.93,.966,1.0))
    softbox("rear_rim",(100,325,425),(0,15,85),690000,340,220,(1.0,.986,.96))
    data=bpy.data.cameras.new("camera")
    data.clip_start=1
    data.clip_end=5000
    data.sensor_fit="HORIZONTAL"
    camera=bpy.data.objects.new("camera",data)
    bpy.context.collection.objects.link(camera)
    scene.camera=camera
    return camera


def render_views(display,quick):
    scene=bpy.context.scene
    scene.render.resolution_x=1600
    scene.render.resolution_y=1000
    scene.render.resolution_percentage=45 if quick else 100
    scene.cycles.samples=6 if quick else 32
    scene.cycles.seed=19
    bpy.context.view_layer.update()
    points=[obj.matrix_world @ v.co for obj in scene.objects if obj.type=="MESH" for v in obj.data.vertices]
    camera=studio(display)
    directory=WORK/"pruebas" if quick else ROOT/"previews"
    directory.mkdir(parents=True,exist_ok=True)
    for name,position,target in [
        ("01_tres_cuartos",(-409,-579,345),(0,14,95)),
        ("02_frente",(0,-762,470),(0,16,100)),
        ("03_lateral_izquierdo",(-2100,-30,226),(0,15,103))]:
        camera.location=position
        camera.rotation_euler=(Vector(target)-camera.location).to_track_quat("-Z","Y").to_euler()
        bpy.context.view_layer.update()
        inverse=camera.matrix_world.inverted()
        view=np.asarray([tuple(inverse@p) for p in points])
        xy=view[:,:2]/-view[:,2,None]
        lo,hi=xy.min(axis=0),xy.max(axis=0)
        width=max((hi[0]-lo[0])/.89,(hi[1]-lo[1])*1.6/.88)
        camera.data.lens=camera.data.sensor_width/width
        camera.data.shift_x=(hi[0]+lo[0])*.5/width
        camera.data.shift_y=(hi[1]+lo[1])*.5/width-.006
        scene.render.filepath=str(WORK/(name+"_rgba.png"))
        bpy.ops.render.render(write_still=True)
        # El captador de sombras proporciona alfa incluso fuera de la silueta.
        # La composición se hace en luz lineal antes de convertir de nuevo a sRGB.
        texture_tool("--compose",scene.render.filepath,directory/(name+".png"))
        print("Vista terminada:",name,flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--draft",action="store_true")
    parser.add_argument("--glb-only",action="store_true")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system="METRIC"
    bpy.context.scene.unit_settings.scale_length=.001
    texture_tool()
    configure_materials()
    chassis()
    hinge()
    # Agrupa las pequeñas piezas fijas por función para reducir llamadas de dibujo.
    fixed=list(bpy.context.scene.objects)
    for label,prefixes in [("ports",("usb_","dc_","ethernet","hdmi","sd_reader","headset")),
               ("exhaust",("rear_exhaust","exhaust_fin")),("fasteners",("screw_well","screw_head","screw_drive")),
               ("feet",("rubber_foot",)),("hinge",("hinge_barrel","hinge_collar","hinge_mount"))]:
        join([o for o in fixed if o.type=="MESH" and o.name.startswith(prefixes)],label)
        fixed=list(bpy.context.scene.objects)
    keyboard()
    screen=lid()
    bpy.context.view_layer.update()
    bake_contacts(TEXTURES,texture_tool)
    export()
    if not args.glb_only:
        render_views(screen,args.draft)


if __name__=="__main__":
    main()


