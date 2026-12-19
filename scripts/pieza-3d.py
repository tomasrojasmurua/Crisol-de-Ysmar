#!/usr/bin/env python3
"""Prepara una pieza de la arena hecha en Meshy (pilar, muro, árbol…) para el celular.

    python3 scripts/pieza-3d.py <pieza> <entrada.glb> apps/client/src/assets/arena/<pieza>.glb

Los diseños y los prompts están en los archivos del proyecto (`arena/`). La salida:

- En metros, apoyada en el suelo (y = 0), centrada en x y z y mirando hacia +Z.
- Con pocos triángulos (`PIEZAS`): la pieza se repite decenas de veces en una sola llamada de
  dibujo, así que lo que cuenta es el total de triángulos en pantalla.
- La textura de color a 512 en JPEG; sin mapa normal ni de metal (el juego no los usa).
- Los árboles salen en dos mallas, `tronco` y `copa`: el Incendio forestal quema solo la copa.
  Del modelo de Meshy queda solo el tronco: su copa es una lámina plana y ancha. La copa es
  propia, unas masas redondeadas (`masas`) pintadas con un degradé de verdes que va en una franja
  al pie de la textura.

Necesita Pillow, numpy y fast-simplification (`pip install fast-simplification`).
"""
import importlib.util
import io
import os
import sys

import fast_simplification
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("mago", os.path.join(HERE, "mago-3d.py"))
mago = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mago)

TEXTURE_SIZE = 512
JPEG_QUALITY = 82

# Por pieza: cuánto mide (alto, o ancho de la base si es una pieza que bloquea el paso), cuántos
# triángulos deja y, en los árboles, desde qué altura (0 a 1) empieza la copa.
PIEZAS = {
    "pilar-roto": {"base": 2.0, "tris": 500},
    "arco": {"alto": 4.6, "tris": 900},
    "brasero": {"base": 1.4, "tris": 600},
    "muro": {"largo": 3.6, "tris": 200},
    "muro-b": {"largo": 3.6, "tris": 200},
    "muro-c": {"largo": 3.6, "tris": 200},
    "rocas": {"base": 2.0, "tris": 300},
    "rocas-b": {"base": 1.6, "tris": 300},
    "arbusto": {"base": 1.4, "tris": 120, "dos_caras": True},
    # Kit v2 (arena de noche): el farol de piedra en las ruinas de la plaza.
    "farol": {"alto": 2.6, "tris": 500},
    # El borde y los campamentos: muralla caída entre los tramos del muro, acantilados en los
    # cerros, el altar al centro de cada campamento y las ofrendas a su lado.
    "muralla": {"largo": 3.6, "tris": 260},
    "acantilado": {"largo": 7.0, "tris": 180},
    "altar": {"base": 4.0, "tris": 160},
    "ofrendas": {"base": 1.3, "tris": 250},
    # La mata de helechos reemplaza al arbusto.
    "helechos": {"plano": True, "base": 1.5, "tris": 120, "dos_caras": True},
    # Los árboles usan el tronco de Meshy y una copa propia (`masas`): Meshy hace la copa como
    # una lámina plana y muy ancha que, repetida en la jungla, llenaba la pantalla. Cada masa es
    # (x, y, z, radio horizontal, radio vertical) en metros, ya con el árbol a su alto;
    # `ancho_tronco` angosta las raíces.
    "arbol-jungla": {
        "alto": 5.4,
        "tris": 110,
        "copa": 0.55,
        "ancho_tronco": 0.6,
        "masas": [(0.1, 3.9, -0.15, 1.6, 1.1), (-0.8, 3.35, 0.35, 1.0, 0.75), (0.85, 3.3, 0.45, 0.95, 0.7)],
        "dos_caras": True,
    },
    "arbol-torcido": {
        "alto": 4.8,
        "tris": 110,
        "copa": 0.48,
        "ancho_tronco": 0.75,
        "masas": [(0.45, 2.7, -0.15, 1.35, 0.85), (-0.3, 2.45, 0.25, 0.9, 0.6)],
        "dos_caras": True,
    },
    # Kit v2: árboles con la copa de Meshy (de hojas en racimos, ya no una lámina), un 25% más
    # chica que en el modelo para que entre los árboles se vea el suelo. `tris_copa` es aparte.
    "arbol-jungla-2": {"plano": True, "alto": 5.4, "tris": 100, "tris_copa": 200, "copa": 0.42, "achica_copa": 0.75, "dos_caras": True},
    "arbol-torcido-2": {"plano": True, "alto": 4.6, "tris": 180, "tris_copa": 180, "copa": 0.45, "achica_copa": 0.75, "dos_caras": True},
    # Piezas de los hechizos (piloto de los Grandes, `assets/hechizos/`): la roca del Meteoro mide
    # 1 m de ancho (el juego la escala) y la zarza del Anillo de zarzas 1 m de alto. El anillo
    # usa unas 12 zarzas a la vez, por eso tiene menos triángulos que la roca.
    "meteoro-roca": {"base": 1.0, "tris": 2400},
    "zarza-ardiente": {"alto": 1.0, "tris": 1100},
}

# La franja de abajo de la textura de los árboles: un degradé de verdes para la copa propia
# (oscuro abajo, claro arriba). Tiene que verse como la jungla de antes (`LEAF_TINTS`).
FRANJA = 32
VERDES = [(22, 44, 34), (38, 72, 52), (63, 106, 76), (110, 150, 84)]


def load(src):
    doc, blob = mago.read_glb(src)
    read = mago.reader(doc, blob)
    primitive = doc["meshes"][0]["primitives"][0]
    attributes = primitive["attributes"]
    positions = read(attributes["POSITION"]).astype(np.float64)
    normals = read(attributes["NORMAL"]).astype(np.float32)
    uvs = read(attributes["TEXCOORD_0"]).astype(np.float32)
    triangles = read(primitive["indices"]).reshape(-1, 3).astype(np.int64)
    return doc, blob, positions, normals, uvs, triangles


def simplify(positions, normals, uvs, triangles, target):
    """Deja la malla en unos `target` triángulos.

    Meshy repite cada vértice que cae en una costura de la textura; si se simplifica así, la
    malla se rompe en esas costuras y quedan hoyos. Por eso primero se sueldan los vértices que
    están en el mismo lugar, se simplifica la malla soldada y al final cada esquina de cada
    triángulo nuevo recupera la coordenada de textura (y la normal) de uno de los vértices
    originales que reemplaza: el que más se acerca a las otras dos esquinas en la textura, para
    no saltar de una isla de la textura a otra.
    """
    if len(triangles) <= target:
        return positions, normals, uvs, triangles
    key = np.round(positions / 1e-5).astype(np.int64)
    _, welded_of, = np.unique(key, axis=0, return_inverse=True)[0:2]
    welded_of = welded_of.reshape(-1)
    count = welded_of.max() + 1
    welded = np.zeros((count, 3))
    welded[welded_of] = positions
    faces = welded_of[triangles]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    reduction = 1 - target / len(faces)
    points, new_faces, collapses = fast_simplification.simplify(
        welded.astype(np.float32), faces.astype(np.int32), reduction, return_collapses=True
    )
    _, _, mapping = fast_simplification.replay_simplification(
        welded.astype(np.float32), faces.astype(np.int32), collapses
    )
    # Para cada vértice nuevo, los vértices originales (con su textura) que terminaron en él.
    candidates = [[] for _ in range(len(points))]
    for original, weld in enumerate(welded_of):
        candidates[mapping[weld]].append(original)
    out_index = {}
    out_positions, out_normals, out_uvs, out_triangles = [], [], [], []
    for face in new_faces:
        options = [candidates[v] for v in face]
        # Las tres esquinas que quedan más juntas en la textura (de la misma isla).
        best, chosen = None, None
        for a in options[0][:8]:
            for b in options[1][:8]:
                for c in options[2][:8]:
                    spread = (
                        float(np.sum((uvs[a] - uvs[b]) ** 2))
                        + float(np.sum((uvs[b] - uvs[c]) ** 2))
                        + float(np.sum((uvs[a] - uvs[c]) ** 2))
                    )
                    if best is None or spread < best:
                        best, chosen = spread, (a, b, c)
        corner = []
        for k in range(3):
            pair = (int(face[k]), int(chosen[k]))
            if pair not in out_index:
                out_index[pair] = len(out_positions)
                out_positions.append(points[face[k]])
                out_normals.append(normals[chosen[k]])
                out_uvs.append(uvs[chosen[k]])
            corner.append(out_index[pair])
        out_triangles.append(corner)
    return (
        np.array(out_positions, dtype=np.float64),
        np.array(out_normals, dtype=np.float32),
        np.array(out_uvs, dtype=np.float32),
        np.array(out_triangles, dtype=np.int64),
    )


def subset(positions, normals, uvs, triangles, keep):
    """Los triángulos `keep`, con sus vértices renumerados."""
    chosen = triangles[keep]
    used = np.unique(chosen)
    remap = np.full(len(positions), -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    return positions[used], normals[used], uvs[used], remap[chosen]


def icosphere():
    """Una esfera de 80 caras (icosaedro subdividido una vez), radio 1."""
    t = (1 + 5**0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
         (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4),
         (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8),
         (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    verts = [np.array(x, dtype=np.float64) / np.linalg.norm(x) for x in v]
    cache, faces = {}, []

    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in cache:
            m = verts[a] + verts[b]
            verts.append(m / np.linalg.norm(m))
            cache[key] = len(verts) - 1
        return cache[key]

    for a, b, c in f:
        ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
        faces += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
    return np.array(verts), np.array(faces)


def own_crown(masses, seed):
    """La copa propia: unas masas redondeadas y abolladas, con caras planas como el resto de la
    jungla. Cada cara toma su verde de la franja según la altura y lo que mira hacia arriba."""
    rng = np.random.default_rng(seed)
    unit, faces = icosphere()
    positions, normals, uvs = [], [], []
    top = max(m[1] + m[4] for m in masses)
    bottom = min(m[1] - m[4] for m in masses)
    for x, y, z, rh, rv in masses:
        bumps = 1 + rng.uniform(-0.14, 0.14, len(unit))
        points = unit * bumps[:, None] * np.array([rh, rv, rh]) + np.array([x, y, z])
        points[:, 1] = np.maximum(points[:, 1], y - rv * 0.55)  # base aplanada
        for a, b, c in faces:
            tri = points[[a, b, c]]
            normal = np.cross(tri[1] - tri[0], tri[2] - tri[0])
            normal /= max(np.linalg.norm(normal), 1e-9)
            height = (tri[:, 1].mean() - bottom) / max(top - bottom, 1e-6)
            shade = np.clip(0.55 * height + 0.35 * max(normal[1], 0) + rng.uniform(-0.12, 0.12), 0.02, 0.98)
            v = 1 - (FRANJA / 2) / TEXTURE_SIZE
            positions.append(tri)
            normals.append(np.repeat(normal[None], 3, 0))
            uvs.append(np.array([[shade, v]] * 3))
    positions = np.concatenate(positions)
    return (
        positions,
        np.concatenate(normals).astype(np.float32),
        np.concatenate(uvs).astype(np.float32),
        np.arange(len(positions)).reshape(-1, 3),
    )


CELDA = 16


def flat_colors(p, tri, src_pos, src_uv, picture):
    """Un color por cara, tomado de la textura de Meshy cerca de sus esquinas y su centro.

    Al simplificar mucho (cientos de triángulos), las esquinas de un triángulo nuevo caen en
    islas distintas de la textura y la cara sale con rayas de corteza o de piedra. Con un color
    liso por cara queda como el resto de la jungla: caras planas pintadas.
    """
    tex = np.asarray(picture.convert("RGB")).astype(np.float64)
    h, w, _ = tex.shape
    corners = p[tri]  # (caras, 3, 3)
    samples = np.concatenate([corners, corners.mean(1, keepdims=True)], 1).reshape(-1, 3)
    near = np.empty(len(samples), dtype=np.int64)
    for start in range(0, len(samples), 256):
        chunk = samples[start : start + 256]
        near[start : start + 256] = np.argmin(((chunk[:, None, :] - src_pos[None]) ** 2).sum(-1), 1)
    uv = src_uv[near]
    px = np.clip((uv[:, 0] % 1) * w, 0, w - 1).astype(int)
    py = np.clip((uv[:, 1] % 1) * h, 0, h - 1).astype(int)
    return tex[py, px].reshape(len(tri), 4, 3).mean(1)


def palette(colors):
    """Las caras en celdas de `CELDA` pixeles; devuelve la imagen y la coordenada de cada celda."""
    per_row = TEXTURE_SIZE // CELDA
    if len(colors) > per_row * per_row:
        raise SystemExit(f"demasiadas caras para la paleta: {len(colors)}")
    img = np.zeros((TEXTURE_SIZE, TEXTURE_SIZE, 3), np.uint8)
    centers = np.zeros((len(colors), 2), np.float32)
    for i, c in enumerate(colors):
        row, col = divmod(i, per_row)
        img[row * CELDA : (row + 1) * CELDA, col * CELDA : (col + 1) * CELDA] = np.clip(c, 0, 255)
        centers[i] = ((col + 0.5) * CELDA / TEXTURE_SIZE, (row + 0.5) * CELDA / TEXTURE_SIZE)
    return Image.fromarray(img), centers


def strip():
    """El degradé de verdes de `VERDES`, de izquierda (oscuro) a derecha (claro)."""
    xs = np.linspace(0, len(VERDES) - 1, TEXTURE_SIZE)
    low = np.floor(xs).astype(int).clip(0, len(VERDES) - 2)
    t = (xs - low)[:, None]
    colors = np.array(VERDES, dtype=np.float64)
    row = colors[low] * (1 - t) + colors[low + 1] * t
    return Image.fromarray(np.repeat(row[None], FRANJA, 0).astype(np.uint8))


def meshy_picture(doc, blob):
    material = doc["materials"][0]
    tex = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][tex["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    raw = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
    return Image.open(io.BytesIO(raw)).convert("RGB")


def texture(doc, blob, with_strip=False):
    picture = meshy_picture(doc, blob)
    if with_strip:
        # La de Meshy arriba, un poco aplastada; la franja de verdes abajo.
        full = Image.new("RGB", (TEXTURE_SIZE, TEXTURE_SIZE))
        full.paste(picture.resize((TEXTURE_SIZE, TEXTURE_SIZE - FRANJA), Image.LANCZOS), (0, 0))
        full.paste(strip(), (0, TEXTURE_SIZE - FRANJA))
        picture = full
    else:
        picture = picture.resize((TEXTURE_SIZE, TEXTURE_SIZE), Image.LANCZOS)
    jpeg = io.BytesIO()
    picture.save(jpeg, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return jpeg.getvalue()


def main(name, src, dst):
    spec = PIEZAS[name]
    doc, blob, positions, normals, uvs, triangles = load(src)

    # A metros: por alto, por largo (x) o por el ancho de la base.
    low, high = positions.min(0), positions.max(0)
    size = high - low
    if "alto" in spec:
        scale = spec["alto"] / size[1]
    elif "largo" in spec:
        scale = spec["largo"] / size[0]
    else:
        scale = spec["base"] / max(size[0], size[2])
    positions = (positions - low) * scale
    # Centrada por la base: en los árboles el tronco, no la copa que se inclina.
    foot = positions[:, 1] < positions[:, 1].max() * 0.15
    positions[:, 0] -= (positions[foot, 0].min() + positions[foot, 0].max()) / 2
    positions[:, 2] -= (positions[foot, 2].min() + positions[foot, 2].max()) / 2

    parts = []
    unscaled = {}  # dónde estaba cada parte antes de achicarla (para tomar su color)
    if "plano" in spec:
        source = (positions.copy(), uvs.copy())
    if "tris_copa" in spec:
        height = positions[:, 1].max()
        middle = positions[triangles].mean(axis=1)[:, 1]
        crown = middle > height * spec["copa"]
        trunk = simplify(*subset(positions, normals, uvs, triangles, ~crown), spec["tris"])
        p, n, uv, tri = simplify(*subset(positions, normals, uvs, triangles, crown), spec["tris_copa"])
        # La copa se achica hacia su base, alrededor del tronco.
        base = height * spec["copa"]
        k = spec["achica_copa"]
        unscaled["copa"] = p
        p = p.copy()
        p[:, 0] *= k
        p[:, 2] *= k
        p[:, 1] = base + (p[:, 1] - base) * k
        parts.append(("tronco", trunk))
        parts.append(("copa", (p, n, uv, tri)))
    elif "copa" in spec:
        height = positions[:, 1].max()
        middle = positions[triangles].mean(axis=1)[:, 1]
        crown = middle > height * spec["copa"]
        p, n, uv, tri = simplify(*subset(positions, normals, uvs, triangles, ~crown), spec["tris"])
        # Las raíces de Meshy son muy anchas para una jungla tupida: el tronco se angosta.
        p = p * np.array([spec.get("ancho_tronco", 1.0), 1.0, spec.get("ancho_tronco", 1.0)])
        uv = uv.copy()
        uv[:, 1] *= (TEXTURE_SIZE - FRANJA) / TEXTURE_SIZE  # la textura de Meshy quedó arriba
        parts.append(("tronco", (p, n, uv, tri)))
        parts.append(("copa", own_crown(spec["masas"], seed=len(name))))
    else:
        parts.append((name, simplify(positions, normals, uvs, triangles, spec["tris"])))

    if "plano" in spec:
        # Una celda de color por cara (ver `flat_colors`), con las caras sueltas.
        picture = meshy_picture(doc, blob)
        colors, flat_parts = [], []
        for part_name, (p, n, uv, tri) in parts:
            colors.append(flat_colors(unscaled.get(part_name, p), tri, *source, picture))
        image, centers = palette(np.concatenate(colors))
        offset = 0
        for (part_name, (p, n, uv, tri)), c in zip(parts, colors):
            loose = p[tri].reshape(-1, 3)
            loose_n = n[tri].reshape(-1, 3)
            loose_uv = np.repeat(centers[offset : offset + len(tri)], 3, 0)
            offset += len(tri)
            flat_parts.append((part_name, (loose, loose_n, loose_uv, np.arange(len(loose)).reshape(-1, 3))))
        parts[:] = flat_parts
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=92)
        jpeg = buffer.getvalue()
    else:
        jpeg = texture(doc, blob, with_strip="masas" in spec)

    out = mago.Writer()
    meshes, nodes = [], []
    for part_name, (p, n, uv, tri) in parts:
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        attributes = {
            "POSITION": out.accessor(p.astype(np.float32), "VEC3", bounds=True),
            "NORMAL": out.accessor(n.astype(np.float32), "VEC3"),
            "TEXCOORD_0": out.accessor(uv.astype(np.float32), "VEC2"),
        }
        index_type = np.uint16 if len(p) < 65536 else np.uint32
        indices = out.accessor(tri.reshape(-1).astype(index_type), "SCALAR")
        meshes.append(
            {
                "name": part_name,
                "primitives": [{"attributes": attributes, "indices": indices, "material": 0}],
            }
        )
        nodes.append({"name": part_name, "mesh": len(meshes) - 1})
        print(f"  {part_name}: {len(tri)} triángulos, {len(p)} vértices")

    image_view = out.view(jpeg)
    result = {
        "asset": {"version": "2.0", "generator": "scripts/pieza-3d.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [
            {
                "name": name,
                # Meshy deja hojas y copas de una sola cara: vistas de atrás desaparecían.
                "doubleSided": bool(spec.get("dos_caras")),
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 1.0,
                },
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [{"bufferView": image_view, "mimeType": "image/jpeg"}],
    }
    total = mago.write_glb(dst, result, out)
    height = max(float(p[:, 1].max()) for _, (p, _, _, _) in parts)
    print(f"{dst}: {total / 1024:.0f} KB (textura {len(jpeg) / 1024:.0f} KB), alto {height:.2f} m")


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in PIEZAS:
        print(__doc__)
        print("Piezas:", ", ".join(PIEZAS))
        sys.exit(1)
    main(*sys.argv[1:])
