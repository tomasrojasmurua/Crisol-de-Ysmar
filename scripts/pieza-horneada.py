"""Hornea una pieza de Meshy sobre una versión liviana, para el celular.

    python pieza-horneada.py <pieza> <entrada.glb> <salida.glb>

Necesita Blender como módulo de Python (`pip install bpy`). Es el camino profesional para las
piezas del kit v2: en vez de simplificar el modelo y quedarse con las coordenadas de textura que
sobreviven (salen rayas) o con un color por cara (facetas), se arma una malla liviana nueva, con
sus propias coordenadas de textura, y se le hornea encima lo que tiene el modelo de Meshy:

- el color (la textura pintada de Meshy, con su detalle);
- la sombra de contacto (oclusión ambiental: huecos oscuros entre hojas, raíces y piedras),
  multiplicada en el color;
- un mapa normal: el relieve fino del modelo original, que la luz de la luna dibuja en la malla
  liviana.

La salida va en metros, apoyada en el suelo (y = 0) y centrada por la base. Los árboles salen en
dos mallas, `tronco` y `copa` (el Incendio forestal quema solo la copa), y la copa se achica un
poco (`achica_copa`) para que se vea el suelo entre los árboles.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

TEXTURE_SIZE = 512

PIEZAS = {
    "arbol-jungla-2": {"alto": 5.4, "tris": 120, "tris_copa": 260, "copa": 0.42, "achica_copa": 0.75, "voxel_copa": 0.12},
    "arbol-torcido-2": {"alto": 4.6, "tris": 180, "tris_copa": 200, "copa": 0.45, "achica_copa": 0.75, "voxel_copa": 0.1},
    "farol": {"alto": 2.6, "tris": 400},
    "muralla": {"largo": 3.6, "tris": 260},
    "acantilado": {"largo": 7.0, "tris": 180},
    "altar": {"base": 4.0, "tris": 300},
    "ofrendas": {"base": 1.3, "tris": 250},
}


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_meshy(path, spec):
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    high.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # A metros, apoyada en el suelo y centrada por la base (Blender: z arriba).
    pts = [v.co for v in high.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    if "alto" in spec:
        k = spec["alto"] / (hi.z - lo.z)
    elif "largo" in spec:
        k = spec["largo"] / (hi.x - lo.x)
    else:
        k = spec["base"] / max(hi.x - lo.x, hi.y - lo.y)
    foot = [p for p in pts if p.z < lo.z + (hi.z - lo.z) * 0.15]
    cx = (min(p.x for p in foot) + max(p.x for p in foot)) / 2
    cy = (min(p.y for p in foot) + max(p.y for p in foot)) / 2
    high.data.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo.z)))
    high.name = "alto"
    return high


def high_size(obj):
    pts = [v.co for v in obj.data.vertices]
    return max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3))


def split(high, cut):
    """Separa la copa (caras por encima de `cut` metros) del tronco."""
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    bpy.context.view_layer.objects.active = high
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(high.data)
    for f in bm.faces:
        f.select = f.calc_center_median().z > cut
    bmesh.update_edit_mesh(high.data)
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    crown = [o for o in bpy.context.selected_objects if o != high][0]
    crown.name = "alto-copa"
    high.name = "alto-tronco"
    return high, crown


def low_copy(high, tris, name, voxel=None):
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    bpy.context.view_layer.objects.active = high
    bpy.ops.object.duplicate()
    low = bpy.context.view_layer.objects.active
    low.name = name
    if voxel:
        # La copa de Meshy son cientos de hojas sueltas: simplificarlas deja astillas. Primero se
        # funde en una sola masa cerrada (remallado por vóxeles) y después se simplifica; las
        # hojas vuelven en el color y el mapa normal horneados.
        thick = low.modifiers.new("engrosa", "SOLIDIFY")
        thick.thickness = voxel * 2.5
        thick.offset = 0
        bpy.ops.object.modifier_apply(modifier=thick.name)
        mod = low.modifiers.new("funde", "REMESH")
        mod.mode = "VOXEL"
        mod.voxel_size = voxel
        mod.adaptivity = 0
        bpy.ops.object.modifier_apply(modifier=mod.name)
        smooth = low.modifiers.new("suaviza", "SMOOTH")
        smooth.iterations = 4
        bpy.ops.object.modifier_apply(modifier=smooth.name)
    # Meshy repite los vértices en cada costura de su textura: sin soldarlos, la malla se
    # simplifica a pedazos y quedan rendijas.
    bm = bmesh.new()
    bm.from_mesh(low.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bm.to_mesh(low.data)
    bm.free()
    faces = sum(len(p.vertices) - 2 for p in low.data.polygons)
    mod = low.modifiers.new("simplifica", "DECIMATE")
    mod.use_collapse_triangulate = True
    mod.ratio = min(1.0, tris / max(faces, 1))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # Coordenadas de textura propias, en islas, sin superponerse.
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in low.data.polygons:
        p.use_smooth = True
    return low


def bake(high, low, image, kind, extrusion):
    """Hornea de `high` a `low` (seleccionado a activo) en `image`."""
    for m in low.data.materials:
        pass
    if not low.data.materials:
        mat = bpy.data.materials.new(low.name)
        mat.use_nodes = True
        low.data.materials.append(mat)
    mat = low.data.materials[0]
    nodes = mat.node_tree.nodes
    node = nodes.get("destino") or nodes.new("ShaderNodeTexImage")
    node.name = "destino"
    node.image = image
    nodes.active = node
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = extrusion
    scene.render.bake.max_ray_distance = extrusion * 2
    scene.render.bake.margin = 6
    # Cada parte ocupa su franja del atlas: no borrar lo que ya hornearon las otras.
    scene.render.bake.use_clear = False
    if kind == "DIFFUSE":
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = False
        scene.render.bake.use_pass_color = True
        bpy.ops.object.bake(type="DIFFUSE")
    elif kind == "NORMAL":
        scene.render.bake.normal_space = "TANGENT"
        bpy.ops.object.bake(type="NORMAL")
    else:
        bpy.ops.object.bake(type=kind)


def main(name, src, dst):
    spec = PIEZAS[name]
    clear()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.device = "CPU"
    high = import_meshy(src, spec)
    parts = []
    if "tris_copa" in spec:
        trunk_high, crown_high = split(high, spec["alto"] * spec["copa"])
        parts.append(("tronco", trunk_high, spec["tris"], None))
        parts.append(("copa", crown_high, spec["tris_copa"], spec.get("voxel_copa")))
    else:
        parts.append((name, high, spec["tris"], None))

    # Cada parte con su propia textura de color y su mapa normal (luego se juntan en un atlas
    # de dos mitades: tronco arriba, copa abajo).
    count = len(parts)
    color = bpy.data.images.new("color", TEXTURE_SIZE, TEXTURE_SIZE)
    normal = bpy.data.images.new("normal", TEXTURE_SIZE, TEXTURE_SIZE, float_buffer=False)
    normal.colorspace_settings.name = "Non-Color"
    ao = bpy.data.images.new("ao", TEXTURE_SIZE, TEXTURE_SIZE)
    lows = []
    for i, (part, part_high, tris, voxel) in enumerate(parts):
        low = low_copy(part_high, tris, part, voxel)
        # El atlas: cada parte en su franja horizontal.
        uv = low.data.uv_layers[0].data
        for loop in uv:
            loop.uv = Vector((loop.uv.x, (loop.uv.y + i) / count))
        lows.append((part, part_high, low))
    size = max(high_size(p[1]) for p in parts)
    # Donde un rayo no encuentra el modelo queda este verde oscuro (y relieve plano), no negro.
    color.generated_color = (0.05, 0.08, 0.035, 1) if "tris_copa" in spec else (0.09, 0.08, 0.07, 1)
    normal.generated_color = (0.5, 0.5, 1.0, 1)
    for part, part_high, low in lows:
        # La copa fundida queda por fuera de las hojas: los rayos tienen que ir más lejos.
        reach = size * (0.12 if part == "copa" else 0.02 if "tris_copa" in spec else 0.05)
        bake(part_high, low, color, "DIFFUSE", reach)
        bake(part_high, low, normal, "NORMAL", reach)
    # Sombra de contacto: se hornea en la malla liviana contra todo el modelo junto.
    for part, part_high, low in lows:
        bpy.ops.object.select_all(action="DESELECT")
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        scene.render.bake.use_selected_to_active = False
        mat = low.data.materials[0]
        mat.node_tree.nodes["destino"].image = ao
        mat.node_tree.nodes.active = mat.node_tree.nodes["destino"]
        bpy.ops.object.bake(type="AO")

    # Color × (0,6 + 0,4 × sombra de contacto), un 10% más claro: oscurece los huecos sin
    # ennegrecerlos ni apagar la pieza (de noche la escena ya es oscura).
    import numpy as np

    c = np.array(color.pixels[:], dtype=np.float32).reshape(-1, 4)
    a = np.array(ao.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :1]
    c[:, :3] = np.minimum(c[:, :3] * (0.6 + 0.4 * a) * 1.1, 1.0)
    color.pixels.foreach_set(c.ravel())

    # La copa, más chica hacia su base.
    for part, part_high, low in lows:
        if part == "copa":
            base = spec["alto"] * spec["copa"]
            k = spec["achica_copa"]
            low.data.transform(
                Matrix.Translation((0, 0, base)) @ Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((0, 0, -base))
            )

    # Material final con las dos texturas y exportación (solo las mallas livianas).
    tmp = os.path.splitext(dst)[0]
    color.filepath_raw = tmp + "-color.png"
    color.file_format = "PNG"
    color.save()
    normal.filepath_raw = tmp + "-normal.png"
    normal.file_format = "PNG"
    normal.save()
    final = bpy.data.materials.new(name)
    final.use_nodes = True
    nt = final.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexImage")
    tc.image = color
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = normal
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 1.0
    bpy.ops.object.select_all(action="DESELECT")
    for part, part_high, low in lows:
        low.data.materials.clear()
        low.data.materials.append(final)
        low.select_set(True)
        print(f"  {part}: {sum(len(p.vertices) - 2 for p in low.data.polygons)} triángulos")
    bpy.ops.export_scene.gltf(
        filepath=dst,
        use_selection=True,
        export_format="GLB",
        export_image_format="JPEG",
        export_jpeg_quality=85,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"{dst}: {os.path.getsize(dst) // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in PIEZAS:
        print(__doc__)
        sys.exit(1)
    main(*sys.argv[1:])
