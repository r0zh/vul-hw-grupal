"""Hornea sombras de contacto locales con Cycles y las incorpora al material glTF."""

import math

import bpy
import numpy as np


AO_UV = "ContactAO"
KEY_ATLAS = (1792, 1152)


def keyboard_uv(x, y, tray=False):
    # Dos franjas independientes a 5 texeles/mm, con espacio libre en los bordes.
    return ((x * 5 + 896) / KEY_ATLAS[0],
            ((y + 32) * 5 + (584 if tray else 8)) / KEY_ATLAS[1])


def unwrap_key(obj, outline, x, y, w, h):
    data = obj.data
    uv = data.uv_layers.new(name=AO_UV, do_init=False)
    n = len(outline)
    # Despliega los anillos del faldón hacia fuera. Así cada pendiente conserva
    # sus propios texeles aunque en la malla quede debajo de otra pendiente.
    inset = (0, .28, .64, .99, 1.34, 1.65, 1.95)
    for face in data.polygons:
        if face.index == len(data.polygons) - 2:
            continue  # La base de la tecla queda enterrada en la cubeta.
        for loop in face.loop_indices:
            ring, i = divmod(data.loops[loop].vertex_index, n)
            u, v = outline[i]
            if ring < len(inset):
                u *= 1 - 2 * inset[ring] / w
                v *= 1 - 2 * inset[ring] / h
            else:
                u *= .53
                v *= .48
            uv.data[loop].uv = keyboard_uv(x + u, y + v)
    data.uv_layers["UVMap"].active_render = True
    data.uv_layers.active = data.uv_layers["UVMap"]


def select_objects(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def unwrap_case(objects):
    for obj in objects:
        layers = obj.data.uv_layers
        layers.active = layers.new(name=AO_UV, do_init=False)
    select_objects(objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.002,
                             margin_method="FRACTION", correct_aspect=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for obj in objects:
        layers = obj.data.uv_layers
        layers.active = layers.get("UVMap") or layers[AO_UV]
        layers.active.active_render = True


def bake(objects, name, size, distance, directory):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 3
    scene.cycles.seed = 19
    target = bpy.data.images.new(name, *size, alpha=False, is_data=True)
    target.generated_color = (1, 1, 1, 1)
    shader = bpy.data.materials.new("AO_bake")
    shader.use_nodes = True
    nodes, links = shader.node_tree.nodes, shader.node_tree.links
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = distance
    ao.samples = 40
    emission = nodes.new("ShaderNodeEmission")
    links.new(ao.outputs["AO"], emission.inputs["Color"])
    links.new(emission.outputs[0], nodes["Material Output"].inputs["Surface"])
    image_node = nodes.new("ShaderNodeTexImage")
    image_node.image = target
    nodes.active = image_node

    # Un solo receptor evita que la dilatación de una pieza pise islas vecinas.
    # El resto del portátil sigue en la escena y también proyecta oclusión.
    copies = []
    for obj in objects:
        receiver = bpy.data.objects.new("AO_receiver", obj.data.copy())
        scene.collection.objects.link(receiver)
        receiver.matrix_world = obj.matrix_world.copy()
        receiver.data.materials.clear()
        receiver.data.materials.append(shader)
        for face in receiver.data.polygons:
            face.material_index = 0
        copies.append(receiver)
        obj.hide_render = True
    select_objects(copies)
    bpy.ops.object.join()
    receiver = bpy.context.view_layer.objects.active
    print(f"Horneando {name} con Cycles: {size}, radio {distance} mm", flush=True)
    bpy.ops.object.bake(type="EMIT", uv_layer=AO_UV, use_clear=False, margin=3,
                        margin_type="EXTEND")
    pixels = np.empty(size[0] * size[1] * 4, dtype=np.float32)
    target.pixels.foreach_get(pixels)
    gray = pixels.reshape(size[1], size[0], 4)[::-1, :, 0]
    assert gray.min() < .4 and gray.max() > .95, f"Horneado vacío: {name}"
    np.save(directory / (name + ".npy"), np.rint(gray * 255).astype(np.uint8))
    bpy.data.objects.remove(receiver, do_unlink=True)
    for obj in objects:
        obj.hide_render = False
    bpy.data.materials.remove(shader)
    bpy.data.images.remove(target)


def contact_node(mat, image):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new("ShaderNodeUVMap")
    coord.uv_map = AO_UV
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    links.new(coord.outputs["UV"], texture.inputs["Vector"])
    return texture.outputs["Color"]


def apply_occlusion(materials, image, settings):
    for mat in materials:
        output = mat.node_tree.nodes.new("ShaderNodeGroup")
        output.node_tree = settings
        red = mat.node_tree.nodes.new("ShaderNodeSeparateColor")
        mat.node_tree.links.new(contact_node(mat, image), red.inputs["Color"])
        mat.node_tree.links.new(red.outputs["Red"], output.inputs["Occlusion"])


def apply_base_contact(mat, image):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    base = nodes["Principled BSDF"].inputs["Base Color"]
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    mix.inputs[6].default_value = base.default_value[:]
    links.new(contact_node(mat, image), mix.inputs[7])
    links.new(mix.outputs[2], base)


def bake_contacts(directory, texture_tool):
    scene = bpy.context.scene
    keys, tray = scene.objects["keyboard"], scene.objects["keyboard_well"]
    uv = tray.data.uv_layers.new(name=AO_UV, do_init=False)
    for face in tray.data.polygons:
        if face.normal.z > 0:
            for i in face.loop_indices:
                p = tray.data.vertices[tray.data.loops[i].vertex_index].co
                uv.data[i].uv = keyboard_uv(p.x, p.y, tray=True)
    case = [o for o in scene.objects if o.type == "MESH"
            and o.name not in {"keyboard", "keyboard_well", "pantalla"}]
    unwrap_case(case)
    bake([keys, tray], "ao_keyboard", KEY_ATLAS, 8.0, directory)
    bake(case, "ao_case", (2048, 2048), 15.0, directory)
    texture_tool("--ao")

    settings = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    settings.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    def mask(name):
        image = bpy.data.images.load(str(directory / name))
        image.colorspace_settings.name = "Non-Color"
        return image
    apply_occlusion({mat for obj in case for mat in obj.data.materials},
                    mask("ao_case.jpg"), settings)
    apply_occlusion([bpy.data.materials["iso_es_legends"]], mask("ao_keyboard.jpg"), settings)
    base_contact = bpy.data.images.load(str(directory / "key_contact.jpg"))
    for name in ("key_edges", "key_skirts", "ceramic_well"):
        apply_base_contact(bpy.data.materials[name], base_contact)
