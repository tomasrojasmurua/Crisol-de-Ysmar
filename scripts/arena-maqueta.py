"""Maqueta de la arena multijugador en Blender: mapa real, piezas de hoy, luz de luna y braseros.

Necesita Blender como módulo de Python (`pip install bpy`) y, en /tmp/arena, lo que dejan
`arena-mapa.ts` (mapa.json), `arena-relieve.py` (relieve.npy) y `arena-suelo-maqueta.py`
(suelo-albedo.png).

    python arena-maqueta.py <salida> [vistas...]     # fotos: sendero, anillo, plaza, alto
    python arena-maqueta.py <salida> bake 1024       # hornea la luz del suelo en <salida>.exr
    python arena-luz.py <salida>.exr luz.png         # la normaliza (gris medio = sin cambio)
"""
import bpy, json, math, os, sys
from mathutils import Vector
OUT = sys.argv[1]
ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'apps', 'client', 'src', 'assets', 'arena') + '/'
d = json.load(open('/tmp/arena/mapa.json'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def P(x, z, y=0.0): return Vector((x, -z, y))
def h(x, z, salt):
    v = math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453
    return v - math.floor(v)
def emit_mat(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = strength
    return m
# Suelo con relieve (scripts/arena-relieve.py): una grilla de 0,25 m.
import numpy as np
H = np.load('/tmp/arena/relieve.npy')
STEP = 2
Hs = H[::STEP, ::STEP]; n = Hs.shape[0]; EXT = 56.0
def height(x, z):
    i = int((z + EXT) / (2 * EXT) * H.shape[0]); j = int((x + EXT) / (2 * EXT) * H.shape[1])
    return float(H[min(max(i, 0), H.shape[0] - 1), min(max(j, 0), H.shape[1] - 1)])
cs = (np.arange(n) + 0.5) / n
gx, gz = np.meshgrid(-EXT + cs * 2 * EXT, -EXT + cs * 2 * EXT)
verts = np.stack([gx, -gz, Hs], -1).reshape(-1, 3)
idx = np.arange(n * n).reshape(n, n)
quads = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
me = bpy.data.meshes.new('suelo')
me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.ravel().astype(np.float32))
me.loops.add(len(quads) * 4); me.loops.foreach_set('vertex_index', quads.ravel().astype(np.int32))
me.polygons.add(len(quads)); me.polygons.foreach_set('loop_start', np.arange(0, len(quads) * 4, 4, dtype=np.int32))
me.polygons.foreach_set('loop_total', np.full(len(quads), 4, np.int32))
uv = me.uv_layers.new(name='UVMap')
lv = verts[quads.ravel()]
uv.data.foreach_set('uv', np.stack([(lv[:, 0] + EXT) / (2 * EXT), (lv[:, 1] + EXT) / (2 * EXT)], -1).ravel().astype(np.float32))
me.update(); me.validate()
for p in me.polygons: p.use_smooth = True
ground = bpy.data.objects.new('suelo', me); scene.collection.objects.link(ground)
gm = bpy.data.materials.new('suelo'); gm.use_nodes = True
nt = gm.node_tree; tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = bpy.data.images.load('/tmp/arena/suelo-albedo.png')
nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
nt.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.95
ground.data.materials.append(gm)
# Piezas.
kit = {}
# Kit v2 en crudo (de Meshy, 1 m de lado): se lleva a su tamaño en metros. Medida: (eje, metros),
# con eje 'alto' o 'largo' (lo más ancho en planta).
KIT2 = os.environ.get('KIT2')
CRUDAS = {
    'arbol-jungla-2': ('alto', 5.4), 'arbol-torcido-2': ('alto', 4.6), 'helechos': ('largo', 1.5),
    'altar': ('largo', 4.2), 'farol': ('alto', 2.6), 'raiz-a': ('largo', 3.2), 'raiz-b': ('largo', 3.0),
    'acantilado': ('largo', 7.0), 'muralla': ('largo', 3.8), 'ofrendas': ('largo', 1.3),
}
def piece(name):
    if name in kit: return kit[name]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=(KIT2 + '/' + name + '.glb') if name in CRUDAS else ASSETS + name + '.glb')
    objs = [o for o in bpy.data.objects if o not in before]
    if name in CRUDAS:
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
        lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
        axis, meters = CRUDAS[name]
        k = meters / ((hi.z - lo.z) if axis == 'alto' else max(hi.x - lo.x, hi.y - lo.y))
        from mathutils import Matrix
        m = Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
        for o in objs:
            if o.parent is None: o.matrix_world = m @ o.matrix_world
        if name.startswith('arbol'):
            # Copa un 25% más chica (se veía como un techo continuo); el tronco igual.
            bpy.context.view_layer.update()
            top = meters
            for o in objs:
                if o.type != 'MESH': continue
                mw = o.matrix_world; inv = mw.inverted()
                for v in o.data.vertices:
                    w = mw @ v.co
                    t = min(max((w.z / top - 0.4) / 0.2, 0), 1); t = t * t * (3 - 2 * t)
                    f = 1 - 0.25 * t
                    w2 = Vector((w.x * f, w.y * f, top * 0.4 + (w.z - top * 0.4) * f if w.z > top * 0.4 else w.z))
                    v.co = inv @ w2
    col = bpy.data.collections.new(name)
    for o in objs:
        for c in o.users_collection: c.objects.unlink(o)
        col.objects.link(o)
    kit[name] = col
    return col
def put(name, x, z, rot=0.0, s=1.0, sy=None):
    o = bpy.data.objects.new(name, None)
    o.instance_type = 'COLLECTION'; o.instance_collection = piece(name)
    o.location = P(x, z, height(x, z) - 0.05); o.rotation_euler[2] = rot
    o.scale = (s, s, sy if sy else s)
    scene.collection.objects.link(o)
obs = d['map']['obstacles']
for o in obs:
    x, z, r = o['x'], o['z'], o['radius']
    if o['kind'] == 'tree' and KIT2:
        # El retorcido (con su losa) solo cerca de la plaza; en la jungla, el grande.
        kind = 'arbol-torcido-2' if math.hypot(x, z) < d['decor']['plazaRadius'] + 7 and h(x, z, 3) < 0.6 else 'arbol-jungla-2'
        s = r / 0.7 * (0.85 + h(x, z, 4) * 0.3)
        put(kind, x, z, h(x, z, 5) * math.tau, s, s * (0.92 + h(x, z, 7) * 0.16))
        # Una raíz de cada tres árboles, tendida hacia afuera del tronco.
        if h(x, z, 21) < 0.33:
            a = h(x, z, 22) * math.tau
            put('raiz-a' if h(x, z, 23) < 0.5 else 'raiz-b', x + math.cos(a) * 1.4, z + math.sin(a) * 1.4, -a, 0.8)
    elif o['kind'] == 'tree':
        kind = 'arbol-jungla' if h(x, z, 3) < 0.5 else 'arbol-torcido'
        s = r / 0.6 * (0.85 + h(x, z, 4) * 0.3)
        put(kind, x, z, h(x, z, 5) * math.tau, s, s * (0.92 + h(x, z, 7) * 0.16))
    elif o['kind'] == 'rock':
        k = int(h(x, z, 6) * 2)
        put(['rocas', 'rocas-b'][k], x, z, h(x, z, 7) * math.tau, r * (1 if k == 0 else 1.2))
    elif o['kind'] == 'ruin' and KIT2 and r < 1:
        put('farol', x, z, math.atan2(-x, z), 1)
    elif o['kind'] == 'ruin':
        put('pilar-roto', x, z, h(x, z, 8) * math.tau, r * 1.05)
    elif o['kind'] == 'brazier':
        put('brasero', x, z, 0, 1)
# Muro bajo, arcos y pilares rotos del borde.
R = d['radius']; wr = R + 0.9; n = math.ceil(2 * math.pi * wr / 3.6)
for i in range(n):
    a = (i + 0.5) / n * math.tau
    kind = ['muro', 'muro', 'muro-b', 'muro-c'][int(h(i, 1, 11) * 4)]
    if KIT2 and h(i, 3, 13) < 0.3: kind = 'muralla'
    put(kind, math.cos(a) * wr, math.sin(a) * wr, -a + math.pi / 2 + (math.pi if h(i, 2, 12) < 0.5 else 0), 2 * math.pi * wr / n / 3.6)
for i in range(10):
    a = -math.pi / 2 + i / 10 * math.tau; r = R + 3.2
    x, z = math.cos(a) * r, math.sin(a) * r
    if i % 2 == 0: put('arco', x, z, a + math.pi / 2)
    else: put('pilar-roto', x, z, h(x, z, 32) * math.tau, 1.1 + h(x, z, 31) * 0.3)
if KIT2:
    # Acantilados en los cerros detrás del muro, mirando al centro.
    for i in range(30):
        a = (i + h(i, 4, 14) * 0.4) / 30 * math.tau; r = R + 5.5 + h(i, 5, 15) * 2.5
        put('acantilado', math.cos(a) * r, math.sin(a) * r, -a + math.pi / 2, 1.1 + h(i, 6, 16) * 0.5)
    # Helechos: en la jungla, lejos de senderos, plaza y campamentos.
    import random
    rnd = random.Random(7); dec = d['decor']; placed = 0
    camps = d['map']['camps']
    while placed < 160:
        x, z = rnd.uniform(-R, R), rnd.uniform(-R, R); rr = math.hypot(x, z)
        if rr < dec['plazaRadius'] + 2 or rr > R - 1: continue
        if abs(rr - 28.75) < 3.5: continue
        if any(abs(x * math.sin(a) - z * math.cos(a)) < 3.5 and x * math.cos(a) + z * math.sin(a) > 0 for a in dec['pathAngles']): continue
        if any(math.hypot(x - c['x'], z - c['z']) < 5 for c in camps): continue
        put('helechos', x, z, rnd.random() * math.tau, 0.8 + rnd.random() * 0.5); placed += 1
    # Campamentos: el altar al centro y ofrendas al borde.
    for c in camps:
        put('altar', c['x'], c['z'], h(c['x'], c['z'], 17) * math.tau, 1)
        a = h(c['x'], c['z'], 18) * math.tau
        put('ofrendas', c['x'] + math.cos(a) * 3.4, c['z'] + math.sin(a) * 3.4, -a, 1)
# Arbustos (aprox.): en anillos fuera de senderos.
# Campamentos: disco de luz del color del elemento.
COLORS = {'brasa': (1, .35, .1), 'marea': (.2, .55, 1), 'raiz': (.35, .9, .3), 'tormenta': (.75, .85, 1), 'umbra': (.6, .35, 1)}
for c in d['map']['camps']:
    col = COLORS.get(c['element'], (1, 1, 1))
    if 'bake' in sys.argv[2:]: continue
    bpy.ops.mesh.primitive_torus_add(major_radius=3.0, minor_radius=0.06, location=P(c['x'], c['z'], 0.05))
    bpy.context.object.data.materials.append(emit_mat('camp', col, 6))
    l = bpy.data.lights.new('camp', 'POINT'); l.energy = 0 if 'bake' in sys.argv[2:] else 250; l.color = col; l.shadow_soft_size = 1
    lo = bpy.data.objects.new('camp', l); lo.location = P(c['x'], c['z'], 2); scene.collection.objects.link(lo)
# Braseros: fuego.
ember = emit_mat('brasas', (1, .45, .12), 4)
for o in obs:
    if o['kind'] != 'brazier': continue
    if 'bake' not in sys.argv[2:]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.3, location=P(o['x'], o['z'], 1.15)); bpy.context.object.data.materials.append(ember)
    l = bpy.data.lights.new('fuego', 'POINT'); l.energy = 140 if 'bake' in sys.argv[2:] else 600; l.color = (1, .6, .3); l.shadow_soft_size = 0.4
    lo = bpy.data.objects.new('fuego', l); lo.location = P(o['x'], o['z'], 1.8); scene.collection.objects.link(lo)
BAKE = 'bake' in sys.argv[2:]
# Luna y cielo.
sun = bpy.data.lights.new('luna', 'SUN'); sun.energy = 1.6; sun.color = (0.62, 0.69, 0.85); sun.angle = math.radians(6)
so = bpy.data.objects.new('luna', sun); so.rotation_euler = (math.radians(50), 0, math.radians(35))
if not BAKE: scene.collection.objects.link(so)
world = bpy.data.worlds.new('mundo'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.08, 0.08, 0.08, 1) if 'bake' in sys.argv[2:] else (0.05, 0.055, 0.11, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
# Render.
scene.render.engine = 'CYCLES'; scene.cycles.samples = 48; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1688, 780
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(55)
co = bpy.data.objects.new('cam', cam); scene.collection.objects.link(co); scene.camera = co
def shoot(name, px, pz, hx, hz, back=7.2, up=7.2, ahead=4):
    """Cámara del juego: detrás del mago (px, pz) mirando hacia (hx, hz)."""
    l = math.hypot(hx, hz); hx, hz = hx / l, hz / l
    co.location = P(px - hx * back, pz - hz * back, up)
    target = P(px + hx * ahead, pz + hz * ahead, 0)
    co.rotation_euler = (target - co.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{OUT}-{name}.png'; bpy.ops.render.render(write_still=True)
if BAKE:
    # Luz horneada del suelo: solo la luz (sin color), cielo + braseros + campamentos, sin la luna
    # (la luna y sus sombras las pone el juego en vivo).
    size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
    nt.nodes.remove(tex)
    img = bpy.data.images.new('luz', size, size, float_buffer=True)
    node = nt.nodes.new('ShaderNodeTexImage'); node.image = img; nt.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT'); ground.select_set(True); bpy.context.view_layer.objects.active = ground
    scene.cycles.samples = 64
    scene.render.bake.use_pass_color = False
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0)
    img.filepath_raw = OUT + '.exr'; img.file_format = 'OPEN_EXR'; img.save()
    sys.exit(0)
views = sys.argv[2:] or ['sendero', 'anillo', 'plaza', 'alto']
if 'sendero' in views: shoot('sendero', 0, 24, 0, -1)
if 'anillo' in views: shoot('anillo', 20.4, 20.4, -1, 1)
if 'plaza' in views: shoot('plaza', 0, 9, 0.3, -1)
if 'alto' in views: shoot('alto', 0, 40, 0, -1, back=30, up=40, ahead=30)
