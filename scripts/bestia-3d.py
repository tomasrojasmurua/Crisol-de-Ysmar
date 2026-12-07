#!/usr/bin/env python3
"""Prepara una bestia de Meshy para el juego (ver graficos/bestias-3d en los archivos del proyecto).

    python3 scripts/bestia-3d.py <brasa> <entrada.glb> apps/client/src/assets/bestias/brasa.glb

La entrada es el GLB que baja Meshy sin Rig ni Pose. Las bestias no llevan esqueleto: cada
vértice guarda de qué miembro es (pata, ala o cola) y desde dónde gira, y el juego las mueve en
la tarjeta gráfica (ver `BeastModel.ts`). Así cada bestia es una sola malla y una sola llamada de
dibujo, de cerca y de lejos.

La salida queda liviana para el celular:

- Mirando hacia +Z, con las patas en el suelo y del tamaño de `BEASTS`.
- La textura de color a 512 en JPEG y un mapa de brillo a 256: lo que en la textura es del color
  del elemento (grietas de lava, crin de rayo, ojos) brilla en el juego.
- Sin mapa normal ni de metal (el juego no los usa).

`--ver` agrega colores por miembro, para revisar en un visor qué se mueve con qué.

Necesita Pillow y numpy.
"""
import importlib.util
import io
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("mago", os.path.join(HERE, "mago-3d.py"))
mago = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mago)

TEXTURE_SIZE = 512
GLOW_SIZE = 256

# Tipos de miembro (deben coincidir con `BeastModel.ts`).
STILL, LEG_A, LEG_B, WING_LEFT, WING_RIGHT, SWAY = 0, 1, 2, 3, 4, 5


class Beast:
    def __init__(self, turn, length, hip=0.0, blend=0.08, wing=None, glow=(0, 0, 1, 1)):
        # Grados que se gira para que mire hacia +Z (Meshy no siempre la deja de frente).
        self.turn = turn
        # Medida más larga en metros (alto, ancho o largo): el anillo del suelo mide 1,7.
        self.length = length
        # Altura de la cadera, como fracción del alto: lo de abajo son patas.
        self.hip = hip
        # Cuánto (fracción del alto) tarda la pata en pasar de quieta a moverse del todo.
        self.blend = blend
        # Alas: (desde qué distancia al centro, en fracción del ancho; alto mínimo; alto máximo).
        self.wing = wing
        # Qué brilla: (tono en grados, margen de tono, saturación mínima, valor mínimo).
        self.glow = glow


BEASTS = {
    "brasa": Beast(0, 1.8, hip=0.3, wing=(0.3, 0.25, 0.85), glow=(28, 22, 0.55, 0.55)),
    "tormenta": Beast(90, 1.9, hip=0.42, blend=0.1, glow=(210, 30, 0.2, 0.75)),
    "marea": Beast(0, 1.8, hip=0.3, blend=0.1, glow=(155, 30, 0.5, 0.12)),
    "raiz": Beast(0, 1.9, hip=0.3, blend=0.1, glow=(62, 14, 0.33, 0.72)),
    "umbra": Beast(0, 1.7, glow=(275, 30, 0.35, 0.45)),
}


def clusters(points, eps):
    """Agrupa los puntos que quedan a menos de `eps` entre sí (en el suelo, por patas)."""
    label = np.full(len(points), -1)
    current = 0
    for start in range(len(points)):
        if label[start] >= 0:
            continue
        label[start] = current
        frontier = [start]
        while frontier:
            near = np.linalg.norm(points[None, :, :] - points[frontier][:, None, :], axis=2)
            reached = np.flatnonzero((near < eps).any(axis=0) & (label < 0))
            label[reached] = current
            frontier = list(reached)
        current += 1
    return label


def limbs(positions, beast):
    """De qué miembro es cada vértice, cuánto lo sigue (0 a 1) y desde dónde gira."""
    height = positions[:, 1].max()
    kind = np.zeros(len(positions), np.float32)
    weight = np.zeros(len(positions), np.float32)
    pivot = np.zeros((len(positions), 3), np.float32)

    if beast.hip > 0:
        hip = beast.hip * height
        low = np.flatnonzero(positions[:, 1] < hip)
        label = clusters(positions[low][:, [0, 2]], 0.035 * beast.length)
        legs = []
        for which in range(label.max() + 1):
            members = low[label == which]
            # Lo que no llega al suelo (una cola baja, un colgajo) no es pata.
            if positions[members, 1].min() > 0.08 * height or len(members) < 12:
                continue
            legs.append(members)
        # Paso cruzado: adelante izquierda con atrás derecha, y así. Con muchas patas (la de la
        # fosa) se alternan de adelante hacia atrás en cada lado.
        sides = {}
        for members in legs:
            center = positions[members].mean(axis=0)
            sides.setdefault(center[0] > 0, []).append((center[2], members))
        for right, row in sides.items():
            row.sort(key=lambda item: -item[0])
            for rank, (_, members) in enumerate(row):
                center = positions[members].mean(axis=0)
                kind[members] = LEG_A if (rank % 2 == 0) == right else LEG_B
                pivot[members] = (center[0], hip, center[2])
                weight[members] = np.clip((hip - positions[members, 1]) / (beast.blend * height), 0, 1)
        print(f"  {len(legs)} patas: " + ", ".join(f"{len(m)}" for m in legs))

    if beast.wing:
        start, bottom, top = beast.wing
        half = np.abs(positions[:, 0]).max()
        inner = start * half
        span = np.abs(positions[:, 0])
        wing = (span > inner) & (positions[:, 1] > bottom * height) & (positions[:, 1] < top * height)
        for right in (False, True):
            chosen = wing & ((positions[:, 0] > 0) == right)
            kind[chosen] = WING_RIGHT if right else WING_LEFT
            shoulder = positions[chosen].mean(axis=0)
            pivot[chosen] = ((1 if right else -1) * inner, shoulder[1], shoulder[2])
            weight[chosen] = np.clip((span[chosen] - inner) / (0.25 * half), 0, 1)
        print(f"  alas: {int(wing.sum())} vértices")
    return kind, weight, pivot


def glow_texture(picture, rule):
    """Lo del color del elemento, oscuro todo lo demás: el mapa de brillo."""
    hue_center, hue_margin, min_sat, min_value = rule
    small = picture.resize((GLOW_SIZE * 2, GLOW_SIZE * 2), Image.LANCZOS)
    hsv = np.asarray(small.convert("HSV")).astype(np.float32) / 255
    hue = hsv[..., 0] * 360
    off = np.abs((hue - hue_center + 180) % 360 - 180)
    mask = (
        np.clip(1 - off / hue_margin, 0, 1)
        * np.clip((hsv[..., 1] - min_sat) / 0.15, 0, 1)
        * np.clip((hsv[..., 2] - min_value) / 0.15, 0, 1)
    )
    color = np.asarray(small).astype(np.float32) * mask[..., None]
    glow = Image.fromarray(color.astype(np.uint8))
    # Las grietas finas se perderían al achicar: se engrosan un poco antes.
    glow = glow.filter(ImageFilter.MaxFilter(3)).resize((GLOW_SIZE, GLOW_SIZE), Image.LANCZOS)
    jpeg = io.BytesIO()
    glow.save(jpeg, "JPEG", quality=85, optimize=True)
    print(f"  brilla el {mask.mean() * 100:.1f} % de la textura")
    return jpeg.getvalue()


def main(element, src, dst, debug=False):
    beast = BEASTS[element]
    doc, blob = mago.read_glb(src)
    read = mago.reader(doc, blob)
    prim = doc["meshes"][0]["primitives"][0]
    positions = read(prim["attributes"]["POSITION"]).astype(np.float32)
    normals = read(prim["attributes"]["NORMAL"]).astype(np.float32)

    turn = np.radians(beast.turn)
    cos, sin = np.cos(turn), np.sin(turn)
    rotate = np.array([[cos, 0, sin], [0, 1, 0], [-sin, 0, cos]], np.float32).T
    positions = positions @ rotate
    normals = normals @ rotate
    low, high = positions.min(0), positions.max(0)
    positions -= ((low + high) / 2) * np.array([1, 0, 1]) + np.array([0, low[1], 0])
    positions *= beast.length / (high - low).max()
    kind, weight, pivot = limbs(positions, beast)

    out = mago.Writer()
    attributes = {
        "POSITION": out.accessor(positions, "VEC3", bounds=True),
        "NORMAL": out.accessor(normals, "VEC3"),
        "TEXCOORD_0": out.accessor(read(prim["attributes"]["TEXCOORD_0"]).astype(np.float32), "VEC2"),
        # El miembro va como tipo + peso en un solo número (el peso nunca llega a 1 entero).
        "_LIMB": out.accessor(
            np.concatenate([pivot, (kind + np.minimum(weight, 0.999))[:, None]], axis=1).astype(
                np.float32
            ),
            "VEC4",
        ),
    }
    if debug:
        palette = np.array(
            [[0.5, 0.5, 0.5], [1, 0.2, 0.2], [0.2, 0.4, 1], [1, 1, 0.2], [0.2, 1, 0.3], [1, 0.3, 1]],
            np.float32,
        )
        colors = palette[kind.astype(int)] * (0.3 + 0.7 * weight[:, None])
        colors[kind == STILL] = 0.5
        attributes["COLOR_0"] = out.accessor(colors, "VEC3")
    indices = read(prim["indices"]).reshape(-1)
    index_acc = out.accessor(indices.astype(np.uint16 if indices.max() < 65535 else np.uint32), "SCALAR")

    material = doc["materials"][0]
    texture = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][texture["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    raw = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
    picture = Image.open(io.BytesIO(raw)).convert("RGB")
    color = io.BytesIO()
    picture.resize((TEXTURE_SIZE, TEXTURE_SIZE), Image.LANCZOS).save(
        color, "JPEG", quality=mago.JPEG_QUALITY, optimize=True
    )
    color_view = out.view(color.getvalue())
    glow_view = out.view(glow_texture(picture, beast.glow))

    result = {
        "asset": {"version": "2.0", "generator": "crisol bestia-3d.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": element, "mesh": 0}],
        "meshes": [{"primitives": [{"attributes": attributes, "indices": index_acc, "material": 0}]}],
        "materials": [
            {
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0,
                    "roughnessFactor": 0.85,
                },
                "emissiveTexture": {"index": 1},
                "emissiveFactor": [1, 1, 1],
            }
        ],
        "textures": [{"source": 0, "sampler": 0}, {"source": 1, "sampler": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [
            {"bufferView": color_view, "mimeType": "image/jpeg"},
            {"bufferView": glow_view, "mimeType": "image/jpeg"},
        ],
    }
    size = mago.write_glb(dst, result, out)
    print(f"{dst}: {size / 1024:.0f} kB, {len(indices) // 3} triángulos")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 3 or args[0] not in BEASTS:
        sys.exit(__doc__)
    main(*args, debug="--ver" in sys.argv)
