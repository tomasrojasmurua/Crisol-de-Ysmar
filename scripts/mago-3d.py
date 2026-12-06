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

Los accesorios rígidos (báculos, sombreros, máscaras) no llevan esqueleto: el juego los pega a
un hueso. Se dejan con su textura a 512 y la forma tal cual (Meshy los entrega de 1 m de alto).

    python3 scripts/mago-3d.py <baculo.glb> apps/client/src/assets/modelos/baculo.glb --accesorio

La salida queda liviana para el celular:

- Solo la textura de color, a 1024 y en JPEG (sin mapa normal ni de metal: el juego no los usa).
- Solo las animaciones de `CLIPS`, recortadas al tramo que sirve y renombradas en español.
- Rotaciones en enteros de 16 bits (la mitad de peso, sin diferencia a la vista), sin escalas y
  sin traslaciones salvo la cadera. Las pistas quietas quedan con un solo cuadro.

Necesita Pillow y numpy.
"""
import io
import json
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


# Cuántos vértices del Errante se mezclan para darle huesos a cada vértice de otra Ropa.
NEIGHBOURS = 6


def transfer_skin(positions, donor_positions, donor_joints, donor_weights):
    """Huesos y pesos para `positions`, copiados de los vértices del Errante más cercanos."""
    joints = np.zeros((len(positions), 4), np.uint16)
    weights = np.zeros((len(positions), 4), np.float32)
    count = int(donor_joints.max()) + 1
    for start in range(0, len(positions), 512):
        chunk = positions[start : start + 512]
        dist = np.linalg.norm(chunk[:, None, :] - donor_positions[None, :, :], axis=2)
        near = np.argsort(dist, axis=1)[:, :NEIGHBOURS]
        near_dist = np.take_along_axis(dist, near, axis=1)
        trust = 1.0 / np.maximum(near_dist, 1e-4) ** 2
        trust /= trust.sum(axis=1, keepdims=True)
        mix = np.zeros((len(chunk), count), np.float32)
        rows = np.arange(len(chunk))[:, None]
        for k in range(NEIGHBOURS):
            for slot in range(4):
                np.add.at(
                    mix,
                    (rows[:, 0], donor_joints[near[:, k], slot]),
                    trust[:, k] * donor_weights[near[:, k], slot],
                )
        best = np.argsort(-mix, axis=1)[:, :4]
        best_weight = np.take_along_axis(mix, best, axis=1)
        best_weight /= best_weight.sum(axis=1, keepdims=True)
        joints[start : start + len(chunk)] = best
        weights[start : start + len(chunk)] = best_weight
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


def accessory(src, dst):
    """Un accesorio rígido: la malla tal cual y la textura de color a 512."""
    doc, blob = read_glb(src)
    read = reader(doc, blob)
    out = Writer()
    prim = doc["meshes"][0]["primitives"][0]
    attributes = {
        "POSITION": out.accessor(read(prim["attributes"]["POSITION"]).astype(np.float32), "VEC3", bounds=True),
        "NORMAL": out.accessor(read(prim["attributes"]["NORMAL"]).astype(np.float32), "VEC3"),
        "TEXCOORD_0": out.accessor(read(prim["attributes"]["TEXCOORD_0"]).astype(np.float32), "VEC2"),
    }
    indices = read(prim["indices"]).reshape(-1)
    index_acc = out.accessor(indices.astype(np.uint16 if indices.max() < 65535 else np.uint32), "SCALAR")
    jpeg = color_texture(doc, blob, ACCESSORY_TEXTURE_SIZE)
    image_view = out.view(jpeg)
    result = {
        "asset": {"version": "2.0", "generator": "scripts/mago-3d.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "accesorio", "mesh": 0}],
        "meshes": [{"name": "accesorio", "primitives": [{"attributes": attributes, "indices": index_acc, "material": 0}]}],
        "materials": [
            {
                "name": "accesorio",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.8,
                },
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [{"bufferView": image_view, "mimeType": "image/jpeg"}],
    }
    total = write_glb(dst, result, out)
    print(f"{dst}: {total / 1024:.0f} KB (textura {len(jpeg) / 1024:.0f} KB)")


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
        # Meshy entrega las Ropas sin esqueleto de 1 m de alto y centradas: se llevan a la
        # altura del Errante, con los pies en el suelo y el mismo centro.
        positions = read(prim["attributes"]["POSITION"]).astype(np.float32)
        low, high = positions.min(0), positions.max(0)
        donor_low, donor_high = donor_positions.min(0), donor_positions.max(0)
        scale = (donor_high[1] - donor_low[1]) / (high[1] - low[1])
        positions = (positions - (low + high) / 2) * scale
        positions[:, 1] += (donor_high[1] - donor_low[1]) / 2 + donor_low[1]
        positions[:, [0, 2]] += ((donor_low + donor_high) / 2)[[0, 2]]
        joints, weights = transfer_skin(
            positions,
            donor_positions,
            read_donor(donor_prim["JOINTS_0"]).astype(np.int64),
            read_donor(donor_prim["WEIGHTS_0"]).astype(np.float32),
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
    if "--accesorio" in args:
        args.remove("--accesorio")
        accessory(args[0], args[1])
        sys.exit(0)
    if "--esqueleto" in args:
        at = args.index("--esqueleto")
        donor = args[at + 1]
        del args[at : at + 2]
    main(args[0], args[1], donor)
