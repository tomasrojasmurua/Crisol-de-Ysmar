#!/usr/bin/env python3
"""Prepara un suelo pintado (ChatGPT) para el juego: sin costuras, a 1024, en WebP.

    python3 scripts/suelo.py <jungla|musgo|piedra-detalle> <entrada.png>

Los prompts están en los archivos del proyecto (`arena/prompts-arena.md`, "Los suelos").

- Sin costuras: se mezcla con una copia corrida media baldosa, que no tiene corte en los bordes;
  la original manda al centro y la corrida en los bordes.
- `brillo` aclara u oscurece el suelo para la luz de noche de la escena.
- `piedra-detalle` se multiplica (×2) sobre las losas dibujadas en código: su promedio queda en
  gris medio (128) y conserva solo una parte de su tono (`tono`).

Necesita Pillow y numpy.
"""
import os
import sys

import numpy as np
from PIL import Image

SIZE = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../apps/client/src/assets/suelos")

SUELOS = {
    "jungla": {"brillo": 1.2},
    "musgo": {"brillo": 0.8},
    "piedra-detalle": {"gris": 128, "tono": 0.7},
    # Ya viene sin costuras: mezclarla dejaría losas fantasma.
    "sendero": {"brillo": 0.85, "ya_repite": True},
    # Kit v2: hojas, ramas y piedritas bajo los árboles. También viene sin costuras.
    "hojarasca": {"brillo": 0.95, "ya_repite": True},
    # La plaza: una sola imagen redonda (no se repite ni se le quitan costuras).
    "plaza": {"brillo": 1.0, "ya_repite": True},
}


def seamless(img):
    h, w, _ = img.shape
    shifted = np.roll(img, (h // 2, w // 2), axis=(0, 1))
    y = 1 - np.abs(np.linspace(-1, 1, h))
    x = 1 - np.abs(np.linspace(-1, 1, w))
    weight = np.clip(np.minimum.outer(y, x) * 3, 0, 1)[:, :, None]
    return img * weight + shifted * (1 - weight)


def main(name, src):
    spec = SUELOS[name]
    img = np.asarray(Image.open(src).convert("RGB")).astype(np.float64)
    side = min(img.shape[:2])
    img = img[:side, :side]
    if not spec.get("ya_repite"):
        img = seamless(img)
    if "gris" in spec:
        mean = img.mean((0, 1))
        target = spec["gris"] * (1 - spec["tono"]) + mean / mean.mean() * spec["gris"] * spec["tono"]
        img = img / mean * target
    else:
        img = img * spec["brillo"]
    out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((SIZE, SIZE), Image.LANCZOS)
    dst = os.path.join(OUT, f"{name}.webp")
    out.save(dst, "WEBP", quality=85, method=6)
    print(f"{dst}: {os.path.getsize(dst) // 1024} KB, promedio {np.asarray(out).mean((0, 1)).round(1)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
