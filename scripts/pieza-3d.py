#!/usr/bin/env python3
"""Prepara una pieza de la arena hecha en Meshy (pilar, muro, árbol…) para el celular.

    python3 scripts/pieza-3d.py <pieza> <entrada.glb> apps/client/src/assets/arena/<pieza>.glb

Los diseños y los prompts están en los archivos del proyecto (`arena/`). La salida:

- En metros, apoyada en el suelo (y = 0), centrada en x y z y mirando hacia +Z.
- Con pocos triángulos (`PIEZAS`): la pieza se repite decenas de veces en una sola llamada de
  dibujo, así que lo que cuenta es el total de triángulos en pantalla.
- La textura de color a 512 en JPEG; sin mapa normal ni de metal (el juego no los usa).
- Los árboles salen en dos mallas, `tronco` y `copa`: el Incendio forestal quema solo la copa.
  Meshy arma el árbol desde una sola imagen y la copa le sale como una lámina plana; aquí se le
  suma una copia girada 90° alrededor de su propio eje, un poco más chica, para que se vea llena
  desde cualquier lado.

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
    "arbol-jungla": {"alto": 5.4, "tris": 110, "copa": 0.55, "tris_copa": 110, "dos_caras": True},
    "arbol-torcido": {"alto": 4.8, "tris": 110, "copa": 0.6, "tris_copa": 110, "dos_caras": True},
}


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


def turned(positions, normals, center, angle, shrink):
    """Copia girada `angle` alrededor del eje vertical que pasa por `center` (x, z)."""
    c, s = np.cos(angle), np.sin(angle)
    rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    pivot = np.array([center[0], 0.0, center[1]])
    moved = (positions - pivot) @ rot.T
    moved[:, [0, 2]] *= shrink
    return moved + pivot, (normals @ rot.T).astype(np.float32)


def fill_crown(positions, normals, uvs, triangles):
    """La copa plana más una copia girada 90° y un poco más chica, en la misma malla."""
    center = (positions[:, 0].mean(), positions[:, 2].mean())
    copy_positions, copy_normals = turned(positions, normals, center, np.pi / 2, 0.9)
    count = len(positions)
    return (
        np.concatenate([positions, copy_positions]),
        np.concatenate([normals, copy_normals]),
        np.concatenate([uvs, uvs]),
        np.concatenate([triangles, triangles + count]),
    )


def texture(doc, blob):
    material = doc["materials"][0]
    tex = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][tex["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    raw = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
    picture = Image.open(io.BytesIO(raw)).convert("RGB")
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
    if "copa" in spec:
        height = positions[:, 1].max()
        middle = positions[triangles].mean(axis=1)[:, 1]
        crown = middle > height * spec["copa"]
        trunk = subset(positions, normals, uvs, triangles, ~crown)
        top = subset(positions, normals, uvs, triangles, crown)
        parts.append(("tronco", simplify(*trunk, spec["tris"])))
        parts.append(("copa", fill_crown(*simplify(*top, spec["tris_copa"]))))
    else:
        parts.append((name, simplify(positions, normals, uvs, triangles, spec["tris"])))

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

    jpeg = texture(doc, blob)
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
