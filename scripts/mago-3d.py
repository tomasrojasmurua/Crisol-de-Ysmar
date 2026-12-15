#!/usr/bin/env python3
"""Prepara un hechicero de Meshy para el juego (ver graficos/hechicero-3d en los archivos del proyecto).

    python3 scripts/mago-3d.py <entrada.glb> apps/client/src/assets/modelos/errante.glb

La entrada es el GLB que baja Meshy con "Personaje rigged", esqueleto Mixamo, "Todo agregado" y
"Archivo único".

Las demás Ropas no necesitan el Rig de Meshy: se bajan sin esqueleto y toman el del Errante, que
salió de la misma imagen y la misma pose. Cada vértice copia los huesos de los vértices del
Errante más cercanos. No llevan animaciones: el juego usa las del Errante.

    python3 scripts/mago-3d.py <chaman.glb> apps/client/src/assets/modelos/chaman.glb \
        --esqueleto apps/client/src/assets/modelos/errante.glb

La salida queda liviana para el celular:

- Solo la textura de color, a 1024 y en JPEG (sin mapa normal ni de metal: el juego no los usa).
- Solo las animaciones de `CLIPS`, recortadas al tramo que sirve y renombradas en español.
- Rotaciones en enteros de 16 bits (la mitad de peso, sin diferencia a la vista), sin escalas y
  sin traslaciones salvo la cadera. Las pistas quietas quedan con un solo cuadro.

Necesita Pillow y numpy.
"""
import io
import json
import re
import struct
import sys

import numpy as np
from PIL import Image

TEXTURE_SIZE = 1024
ACCESSORY_TEXTURE_SIZE = 512
JPEG_QUALITY = 85

# Nombre en el juego: (animación de Meshy, desde, hasta) en segundos. `None` es hasta el final.
CLIPS = {
    "quieto": ("Idle_12", 0.0, None),
    "caminar": ("Walking", 0.0, None),
    "correr": ("Running", 0.0, None),
    "golpe": ("Hit_Reaction_1", 0.0, 0.9),
    "caer": ("Dead", 0.0, None),
    # Manos juntas al pecho, cargando: se repite de ida y vuelta mientras dura el tejido.
    "canalizar": ("mage_soell_cast_3", 1.0, 2.5),
    # Empujón al frente: proyectiles y hechizos que se apuntan.
    "soltar": ("mage_soell_cast_4", 0.65, 1.4),
    # Brazos arriba y golpe hacia abajo: hechizos que caen en el suelo.
    "suelo": ("mage_soell_cast_2", 1.05, 1.95),
    # Se agacha y alza los brazos: los Grandes hechizos que no caen en el suelo.
    "alzar": ("Charged_Spell_Cast", 1.5, 2.45),
}

FLOAT, SHORT, USHORT, UINT, UBYTE = 5126, 5122, 5123, 5125, 5121
DTYPES = {FLOAT: np.float32, SHORT: np.int16, USHORT: np.uint16, UINT: np.uint32, UBYTE: np.uint8}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20 : 20 + json_len])
    start = 20 + json_len
    bin_len = struct.unpack("<I", data[start : start + 4])[0]
    return doc, data[start + 8 : start + 8 + bin_len]


class Writer:
    """Arma el buffer binario y los accesores del GLB de salida."""

    def __init__(self):
        self.chunks = []
        self.length = 0
        self.views = []
        self.accessors = []

    def view(self, raw):
        pad = (-self.length) % 4
        if pad:
            self.chunks.append(b"\0" * pad)
            self.length += pad
        self.views.append({"buffer": 0, "byteOffset": self.length, "byteLength": len(raw)})
        self.chunks.append(raw)
        self.length += len(raw)
        return len(self.views) - 1

    def accessor(self, array, kind, normalized=False, bounds=False):
        array = np.ascontiguousarray(array)
        comp = {np.float32: FLOAT, np.int16: SHORT, np.uint16: USHORT, np.uint32: UINT, np.uint8: UBYTE}[
            array.dtype.type
        ]
        acc = {
            "bufferView": self.view(array.tobytes()),
            "componentType": comp,
            "count": int(array.shape[0]),
            "type": kind,
        }
        if normalized:
            acc["normalized"] = True
        if bounds:
            flat = array.reshape(array.shape[0], -1)
            acc["min"] = [float(v) for v in flat.min(0)]
            acc["max"] = [float(v) for v in flat.max(0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1


def reader(doc, blob):
    def read(index):
        acc = doc["accessors"][index]
        view = doc["bufferViews"][acc["bufferView"]]
        offset = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        width = WIDTH[acc["type"]]
        return np.frombuffer(
            blob, DTYPES[acc["componentType"]], acc["count"] * width, offset
        ).reshape(acc["count"], width)

    return read


def hand_span(positions):
    """Ancho de mano a mano en la A-pose: lo más ancho entre el 25% y el 60% de la altura."""
    low, high = positions[:, 1].min(), positions[:, 1].max()
    band = positions[(positions[:, 1] > low + 0.25 * (high - low)) & (positions[:, 1] < low + 0.6 * (high - low))]
    return band[:, 0].max() - band[:, 0].min()


def neck_joints(donor, read_donor):
    """Pecho, cuello y cabeza del Errante: su índice en la piel y la altura de su articulación."""
    skin = donor["skins"][0]
    names = [donor["nodes"][j].get("name") for j in skin["joints"]]
    inverse = read_donor(skin["inverseBindMatrices"]).reshape(-1, 4, 4)
    found = []
    for name in ("mixamorig:Spine2", "mixamorig:Neck", "mixamorig:Head"):
        index = names.index(name)
        found.append((index, float(np.linalg.inv(inverse[index].T)[1, 3])))
    return found


def neck_height(positions):
    """La altura del cuello: la franja más angosta del centro entre el 70% y el 90% de la altura."""
    low, high = positions[:, 1].min(), positions[:, 1].max()
    best, best_width = high, np.inf
    for y in np.linspace(low + 0.7 * (high - low), low + 0.9 * (high - low), 41):
        row = positions[(np.abs(positions[:, 1] - y) < 0.01) & (np.abs(positions[:, 0]) < 0.35)]
        if len(row) >= 3 and np.ptp(row[:, 0]) < best_width:
            best, best_width = y, np.ptp(row[:, 0])
    return best


# Cuántos vértices del Errante se mezclan para darle huesos a cada vértice de otra Ropa.
NEIGHBOURS = 6


def unglue(indices, joints, weights, arm_joints):
    """Quita los triángulos que unen la mano con la túnica (Meshy los funde si se tocan): al
    alzar el brazo se estiraban como una vela. Un triángulo normal pasa del brazo al cuerpo de a
    poco; uno de estos salta de todo brazo a nada de brazo."""
    arm = (weights * arm_joints[joints]).sum(axis=1)
    triangles = indices.reshape(-1, 3)
    span = arm[triangles].max(axis=1) - arm[triangles].min(axis=1)
    keep = span < 0.75
    print(f"  {int((~keep).sum())} triángulos entre la mano y la túnica, quitados")
    return triangles[keep].reshape(-1)


def geodesic(positions, triangles, seeds):
    """Distancia por la superficie (siguiendo las aristas) desde los vértices `seeds`."""
    edges = np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    length = np.linalg.norm(positions[edges[:, 0]] - positions[edges[:, 1]], axis=1)
    dist = np.where(seeds, 0.0, np.inf)
    for _ in range(400):
        reached = dist[edges[:, 0]] + length
        new = dist.copy()
        np.minimum.at(new, edges[:, 1], reached)
        if np.array_equal(new, dist):
            break
        dist = new
    return dist


def transfer_skin(positions, donor_positions, donor_joints, donor_weights, arm_joints, triangles, neck_joints):
    """Huesos y pesos para `positions`, copiados de los vértices del Errante más cercanos.

    Las mangas anchas cuelgan junto a la cadera: copiando del vértice más cercano quedaban
    atadas a la cadera y se estiraban como alas al alzar los brazos. Lo que queda por fuera del
    cuerpo del Errante (a la altura de los brazos) copia solo de los brazos, del mismo lado.
    """
    arm = (donor_weights * arm_joints[donor_joints]).sum(axis=1)
    on_arm = arm > 0.5
    body = arm < 0.2
    band = 0.04
    rows_of = lambda y: np.floor(y / band).astype(np.int64)
    donor_rows = rows_of(donor_positions[:, 1])
    first = donor_rows.min()
    reach = np.zeros(donor_rows.max() - first + 3, np.float32)
    np.maximum.at(reach, donor_rows[body] - first + 1, np.abs(donor_positions[body, 0]))
    # El ancho de una franja sale de los vértices que haya en ella y a veces hay pocos: se toma
    # el mayor de las tres franjas de cada lado (12 cm), o los saquitos del cinturón quedaban
    # "por fuera" del cuerpo y se iban con las manos.
    reach = np.max([np.roll(reach, k) for k in range(-3, 4)], axis=0)
    arm_low = donor_positions[on_arm, 1].min()
    arm_high = donor_positions[on_arm, 1].max()

    target_rows = np.clip(rows_of(positions[:, 1]) - first + 1, 0, len(reach) - 1)
    outside = (np.abs(positions[:, 0]) > reach[target_rows] + 0.02) & (
        (positions[:, 1] > arm_low - 0.1) & (positions[:, 1] < arm_high)
    )
    # Lo que cuelga de una manga ancha puede quedar dentro del ancho del cuerpo: es manga si por
    # la superficie está más cerca de la manga que del centro de la túnica.
    central = np.abs(positions[:, 0]) < reach[target_rows] * 0.5
    to_sleeve = geodesic(positions, triangles, outside)
    outside = outside | ((to_sleeve < geodesic(positions, triangles, central)) & (to_sleeve < 0.3))
    outside &= (positions[:, 1] > arm_low - 0.25) & (positions[:, 1] < arm_high)
    # Sobre los hombros (sombreros, crestas, cuernos) solo se copia de la cabeza y el cuello:
    # el ala ancha de un sombrero quedaba más cerca de los hombros que de la cabeza y se iba
    # con los brazos al alzarlos.
    above = positions[:, 1] > arm_high
    head_pool = np.flatnonzero(body & (donor_positions[:, 1] > arm_high - 0.05))
    outside &= ~above
    groups = [
        (~outside & ~above, np.arange(len(donor_positions))),
        (above, head_pool),
        (outside & (positions[:, 0] > 0), np.flatnonzero(on_arm & (donor_positions[:, 0] > 0))),
        (outside & (positions[:, 0] <= 0), np.flatnonzero(on_arm & (donor_positions[:, 0] <= 0))),
    ]

    joints = np.zeros((len(positions), 4), np.uint16)
    weights = np.zeros((len(positions), 4), np.float32)
    count = int(donor_joints.max()) + 1
    for chosen, pool in groups:
        targets = np.flatnonzero(chosen)
        for start in range(0, len(targets), 512):
            which = targets[start : start + 512]
            chunk = positions[which]
            dist = np.linalg.norm(chunk[:, None, :] - donor_positions[pool][None, :, :], axis=2)
            near = np.argsort(dist, axis=1)[:, :NEIGHBOURS]
            near_dist = np.take_along_axis(dist, near, axis=1)
            near = pool[near]
            trust = 1.0 / np.maximum(near_dist, 1e-4) ** 2
            trust /= trust.sum(axis=1, keepdims=True)
            mix = np.zeros((len(chunk), count), np.float32)
            rows = np.arange(len(chunk))
            for k in range(NEIGHBOURS):
                for slot in range(4):
                    np.add.at(
                        mix,
                        (rows, donor_joints[near[:, k], slot]),
                        trust[:, k] * donor_weights[near[:, k], slot],
                    )
            best = np.argsort(-mix, axis=1)[:, :4]
            best_weight = np.take_along_axis(mix, best, axis=1)
            best_weight /= best_weight.sum(axis=1, keepdims=True)
            joints[which] = best
            weights[which] = best_weight
    # Del cuello para arriba (la cara, un sombrero, cuernos) va rígido con un solo hueso. El
    # cuello es el de la Ropa, no el del Errante: si la Ropa es más baja, su cabeza queda a la
    # altura de los hombros del Errante y copiaba de ellos (el sombrero se doblaba con los
    # brazos). El hueso es el del Errante más cercano a ese cuello (pecho, cuello o cabeza): con
    # la cabeza del Errante muy arriba, el sombrero giraba en torno a un punto en el aire.
    neck = neck_height(positions)
    head_joint = min(neck_joints, key=lambda joint: abs(joint[1] - neck))[0]
    brim = positions[:, 1] > neck
    joints[brim] = [head_joint, 0, 0, 0]
    weights[brim] = [1, 0, 0, 0]
    print(f"  {int(outside.sum())} vértices de manga atados a los brazos, {int(brim.sum())} de la cabeza para arriba, rígidos")
    return joints, weights


def color_texture(doc, blob, size):
    """La textura de color del material, achicada y en JPEG."""
    material = doc["materials"][0]
    texture = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][texture["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    raw = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
    picture = Image.open(io.BytesIO(raw)).convert("RGB").resize((size, size), Image.LANCZOS)
    jpeg = io.BytesIO()
    picture.save(jpeg, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return jpeg.getvalue()


def write_glb(dst, result, out):
    body = b"".join(out.chunks)
    body += b"\0" * ((-len(body)) % 4)
    result["buffers"] = [{"byteLength": len(body)}]
    result["accessors"] = out.accessors
    result["bufferViews"] = out.views
    text = json.dumps(result, separators=(",", ":")).encode()
    text += b" " * ((-len(text)) % 4)
    total = 12 + 8 + len(text) + 8 + len(body)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(body), 0x004E4942) + body)
    return total


def main(src, dst, donor_path=None):
    doc, blob = read_glb(src)
    read = reader(doc, blob)

    out = Writer()
    names = [node.get("name", "") for node in doc["nodes"]]

    # Malla: se copia tal cual (Meshy ya la dejó en el presupuesto de triángulos).
    prim = doc["meshes"][0]["primitives"][0]
    attributes = {}
    if donor_path:
        donor, donor_blob = read_glb(donor_path)
        read_donor = reader(donor, donor_blob)
        donor_prim = donor["meshes"][0]["primitives"][0]["attributes"]
        donor_positions = read_donor(donor_prim["POSITION"]).astype(np.float32)
        # Meshy entrega las Ropas sin esqueleto de 1 m de alto y centradas: se llevan al tamaño
        # del Errante, con los pies en el suelo y el mismo centro. La medida es el ancho de mano a
        # mano en la A-pose, no la altura: un sombrero o una cresta no deben achicar el cuerpo.
        positions = read(prim["attributes"]["POSITION"]).astype(np.float32)
        low, high = positions.min(0), positions.max(0)
        donor_low, donor_high = donor_positions.min(0), donor_positions.max(0)
        scale = hand_span(donor_positions) / hand_span(positions)
        positions = (positions - (low + high) / 2) * scale
        positions[:, 1] += donor_low[1] - positions[:, 1].min()
        positions[:, [0, 2]] += ((donor_low + donor_high) / 2)[[0, 2]]
        arm_joints = np.array(
            [
                bool(re.search(r"Arm|Hand", donor["nodes"][j].get("name", "")))
                for j in donor["skins"][0]["joints"]
            ],
            np.float32,
        )
        joints, weights = transfer_skin(
            positions,
            donor_positions,
            read_donor(donor_prim["JOINTS_0"]).astype(np.int64),
            read_donor(donor_prim["WEIGHTS_0"]).astype(np.float32),
            arm_joints,
            read(prim["indices"]).reshape(-1, 3).astype(np.int64),
            neck_joints(donor, read_donor),
        )
        attributes["POSITION"] = out.accessor(positions, "VEC3", bounds=True)
        attributes["NORMAL"] = out.accessor(read(prim["attributes"]["NORMAL"]), "VEC3")
        attributes["TEXCOORD_0"] = out.accessor(read(prim["attributes"]["TEXCOORD_0"]), "VEC2")
        attributes["JOINTS_0"] = out.accessor(joints, "VEC4")
        attributes["WEIGHTS_0"] = out.accessor(weights, "VEC4")
        skin = donor["skins"][0]
        inverse = out.accessor(read_donor(skin["inverseBindMatrices"]), "MAT4")
        nodes, scenes = donor["nodes"], donor["scenes"]
    else:
        for key in ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"):
            acc = doc["accessors"][prim["attributes"][key]]
            attributes[key] = out.accessor(
                read(prim["attributes"][key]), acc["type"], bounds=key == "POSITION"
            )
        skin = doc["skins"][0]
        inverse = out.accessor(read(skin["inverseBindMatrices"]), "MAT4")
        nodes, scenes = doc["nodes"], doc["scenes"]
    indices = read(prim["indices"]).reshape(-1)
    if donor_path:
        indices = unglue(indices, joints, weights, arm_joints)
    index_acc = out.accessor(indices.astype(np.uint16 if indices.max() < 65535 else np.uint32), "SCALAR")

    # Textura de color: la que usa el material como baseColorTexture.
    material = doc["materials"][0]
    texture = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][texture["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    raw = blob[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
    picture = Image.open(io.BytesIO(raw)).convert("RGB").resize((TEXTURE_SIZE, TEXTURE_SIZE), Image.LANCZOS)
    jpeg = io.BytesIO()
    picture.save(jpeg, "JPEG", quality=JPEG_QUALITY, optimize=True)
    image_view = out.view(jpeg.getvalue())

    # Animaciones.
    by_name = {anim["name"]: anim for anim in doc.get("animations", [])}
    animations = []
    for game_name, (meshy_name, start, end) in ([] if donor_path else CLIPS.items()):
        anim = by_name[meshy_name]
        samplers, channels = [], []
        for channel in anim["channels"]:
            node, path = channel["target"]["node"], channel["target"]["path"]
            if path == "scale" or (path == "translation" and names[node] != "mixamorig:Hips"):
                continue
            sampler = anim["samplers"][channel["sampler"]]
            times = read(sampler["input"]).reshape(-1)
            values = read(sampler["output"]).astype(np.float32)
            stop = times[-1] if end is None else end
            keep = (times >= start - 1e-4) & (times <= stop + 1e-4)
            times, values = times[keep] - start, values[keep]
            if np.abs(values - values[0]).max() < 1e-4:
                times, values = times[:1], values[:1]
            if path == "rotation":
                values = values / np.linalg.norm(values, axis=1, keepdims=True)
                packed = np.round(values * 32767).astype(np.int16)
                output = out.accessor(packed, "VEC4", normalized=True)
            else:
                output = out.accessor(values, "VEC3")
            time_acc = out.accessor(times.astype(np.float32), "SCALAR", bounds=True)
            samplers.append({"input": time_acc, "output": output, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": node, "path": path}})
        animations.append({"name": game_name, "samplers": samplers, "channels": channels})

    result = {
        "asset": {"version": "2.0", "generator": "scripts/mago-3d.py"},
        "scene": 0,
        "scenes": scenes,
        "nodes": nodes,
        "meshes": [
            {
                "name": "mago",
                "primitives": [{"attributes": attributes, "indices": index_acc, "material": 0}],
            }
        ],
        "skins": [{"joints": skin["joints"], "inverseBindMatrices": inverse, **({"skeleton": skin["skeleton"]} if "skeleton" in skin else {})}],
        "materials": [
            {
                "name": "mago",
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.9,
                },
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [{"bufferView": image_view, "mimeType": "image/jpeg"}],
        **({"animations": animations} if animations else {}),
        "accessors": out.accessors,
        "bufferViews": out.views,
        "buffers": [{"byteLength": out.length}],
    }
    body = b"".join(out.chunks)
    body += b"\0" * ((-len(body)) % 4)
    result["buffers"][0]["byteLength"] = len(body)
    text = json.dumps(result, separators=(",", ":")).encode()
    text += b" " * ((-len(text)) % 4)
    total = 12 + 8 + len(text) + 8 + len(body)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(body), 0x004E4942) + body)
    print(f"{dst}: {total / 1024:.0f} KB (textura {len(jpeg.getvalue()) / 1024:.0f} KB)")


if __name__ == "__main__":
    args = sys.argv[1:]
    donor = None
    if "--esqueleto" in args:
        at = args.index("--esqueleto")
        donor = args[at + 1]
        del args[at : at + 2]
    main(args[0], args[1], donor)
