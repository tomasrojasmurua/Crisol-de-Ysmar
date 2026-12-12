#!/usr/bin/env python3
"""El relieve de la arena multijugador: un solo mapa de alturas para el juego y para Blender.

    pnpm tsx scripts/arena-mapa.ts            # escribe /tmp/arena/mapa.json desde packages/content
    python3 scripts/arena-relieve.py /tmp/arena/mapa.json

El juego calcula todo sobre un plano (choques, hechizos, red): el relieve es solo lo que se
dibuja, así que respeta una regla: donde se camina el suelo casi no se mueve (hasta 6 cm hacia
abajo, para que los magos y las marcas del suelo no se hundan ni floten). El relieve fuerte va donde
nadie pisa: montículos bajo árboles, rocas y ruinas, y cerros detrás del muro.

Sale `apps/client/src/assets/suelos/relieve.png`, que cubre de -EXT a EXT metros en x y z (la fila
de arriba es z = -EXT, como la coordenada de textura del plano del suelo):
- R: altura, de ALTO_MIN a ALTO_MAX metros.
- G: la inclinación del suelo en x (normal x, de -1 a 1); el juego hoy la saca de la malla.
- B: cuánta hojarasca hay (0 a 1): bajo los árboles, fuera de la plaza y los campamentos.

Necesita numpy y Pillow.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

EXT = 56.0
SIZE = 1024
GAME_SIZE = 512
ALTO_MIN, ALTO_MAX = -0.2, 6.0
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../apps/client/src/assets/suelos/relieve.png")

# Montículos: cuánto sube la tierra bajo cada obstáculo (metros) y cuánto se abre más allá de su radio.
MONTICULO = {"tree": (0.45, 0.6), "rock": (0.35, 0.5), "ruin": (0.3, 0.6)}
SENDERO = 0.06  # cuánto se hunde el centro de los senderos
CERROS = (1.5, 5.0)  # alto de los cerros detrás del muro, mínimo y máximo


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def main(src):
    d = json.load(open(src))
    px = EXT * 2 / SIZE
    ys, xs = np.mgrid[0:SIZE, 0:SIZE].astype(np.float64)
    X = -EXT + (xs + 0.5) * px
    Z = -EXT + (ys + 0.5) * px  # fila de arriba = z más chico, como el plano del suelo del juego
    R = np.hypot(X, Z)
    radius = d["radius"]
    dec = d["decor"]
    plaza = dec["plazaRadius"] + 1.2

    # Senderos: la misma distancia que pinta el suelo del juego (`paintGround`).
    dist = np.abs(R - (dec["ringPath"]["from"] + dec["ringPath"]["to"]) / 2) - (
        dec["ringPath"]["to"] - dec["ringPath"]["from"]
    ) / 2
    hw = dec["pathHalfWidth"] * 0.8
    for a in dec["pathAngles"]:
        dx, dz = math.cos(a), math.sin(a)
        along = X * dx + Z * dz
        dd = np.abs(X * dz - Z * dx) - hw
        dist = np.minimum(dist, np.where((along > dec["plazaRadius"]) & (along < radius), dd, 1e3))
    wob = 0.35 * np.sin(X * 0.9 + np.sin(Z * 0.7) * 1.6) + 0.25 * np.sin(Z * 1.3 + X * 0.4) + 0.12 * np.sin((X - Z) * 4.1)
    in_path = 1 - smooth(-0.6, 0.4, dist + wob)

    # Donde se camina: ondas suaves hacia abajo y el sendero hundido.
    swale = 0.5 + 0.5 * np.sin(X * 0.21 + np.sin(Z * 0.17) * 2.0) * np.sin(Z * 0.19 + X * 0.07)
    h = -0.03 * swale - SENDERO * in_path

    # Montículos bajo los obstáculos (donde nadie pisa).
    for o in d["map"]["obstacles"]:
        if o["kind"] not in MONTICULO:
            continue
        up, spread = MONTICULO[o["kind"]]
        r = np.hypot(X - o["x"], Z - o["z"])
        mound = up * (1 - smooth(0, o["radius"] + spread, r)) ** 1.5
        h = np.where(mound > 0, np.maximum(h, mound), h)

    # La plaza y los campamentos, planos.
    h = np.where(R < plaza + 0.3, 0.0, h)
    for c in d["map"]["camps"]:
        h *= smooth(3.0, 4.2, np.hypot(X - c["x"], Z - c["z"]))

    # Cerros detrás del muro.
    hills = CERROS[0] + (CERROS[1] - CERROS[0]) * (
        0.5 + 0.5 * np.sin(np.arctan2(Z, X) * 3 + 1.3) * np.sin(np.arctan2(Z, X) * 7 + R * 0.1)
    )
    h = h + smooth(radius + 2.5, radius + 12, R) * hills

    # La inclinación, para la luz.
    gz, gx = np.gradient(h, px)
    n = np.stack([-gx, np.ones_like(h), -gz], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Hojarasca (kit v2): bajo los árboles, con el borde irregular; nunca en la plaza ni en los
    # campamentos. El suelo la mezcla sobre la tierra antes de pintar senderos y musgo.
    near = np.full(X.shape, 1e3)
    for o in d["map"]["obstacles"]:
        if o["kind"] == "tree":
            near = np.minimum(near, np.hypot(X - o["x"], Z - o["z"]) - o["radius"] * 4)
    edge = 0.8 * np.sin(X * 0.7 + np.sin(Z * 0.5) * 2) + 0.6 * np.sin(Z * 0.9 - X * 0.3)
    leaves = 1 - smooth(-0.75, 0.75, near + edge)
    leaves *= smooth(plaza, plaza + 1.5, R)
    for c in d["map"]["camps"]:
        leaves *= smooth(3.5, 5.0, np.hypot(X - c["x"], Z - c["z"]))
    out = np.stack(
        [
            (h - ALTO_MIN) / (ALTO_MAX - ALTO_MIN),
            n[..., 0] * 0.5 + 0.5,
            leaves,
        ],
        -1,
    )
    # Al juego va a 512 (22 cm por pixel): alcanza para montículos y senderos y pesa poco.
    image = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8))
    image.resize((GAME_SIZE, GAME_SIZE), Image.LANCZOS).save(OUT, optimize=True)
    np.save("/tmp/arena/relieve.npy", h.astype(np.float32))
    print(f"{OUT}: {os.path.getsize(OUT) // 1024} KB, de {h.min():.2f} a {h.max():.2f} m")


if __name__ == "__main__":
    main(sys.argv[1])
