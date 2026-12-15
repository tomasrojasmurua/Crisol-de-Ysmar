#!/usr/bin/env python3
"""Chequeo gratis antes de Meshy: la silueta de una imagen de ChatGPT sobre la plantilla del cuerpo.

    python3 scripts/mago-chequeo.py plantilla-cuerpo.png personaje.png salida.png

Las dos imágenes van con fondo blanco. Se igualan por los pies y por el ancho de mano a mano; en la
salida la plantilla queda en azul, el personaje en rojo y lo que coincide en violeta. Si los
hombros, las manos o los pies no coinciden, el cuerpo no calza con el esqueleto del Errante.
También dice el alto que tendrá el personaje en el juego, para `mago-3d.py --alto`.

Necesita Pillow y numpy.
"""
import sys

import numpy as np
from PIL import Image


def silhouette(path):
    return np.asarray(Image.open(path).convert("RGB")).min(axis=2) < 235


# Alto del Errante en el juego, en metros (la plantilla es él).
ERRANTE_HEIGHT = 1.9


def measure(mask):
    """Los pies, el ancho de mano a mano (entre el 40% y el 75% de la altura, desde arriba), su
    centro y el alto total en píxeles."""
    ys, xs = np.nonzero(mask)
    top, bottom = ys.min(), ys.max()
    band = (ys > top + 0.4 * (bottom - top)) & (ys < top + 0.75 * (bottom - top))
    left, right = xs[band].min(), xs[band].max()
    return bottom, right - left, (left + right) / 2, bottom - top


def main(template_path, character_path, out_path):
    template, character = silhouette(template_path), silhouette(character_path)
    t_feet, t_span, t_center, t_height = measure(template)
    c_feet, c_span, c_center, c_height = measure(character)
    scale = t_span / c_span
    size = (int(character.shape[1] * scale), int(character.shape[0] * scale))
    scaled = Image.fromarray(character.astype(np.uint8) * 255).resize(size)
    canvas = Image.new("L", (template.shape[1], template.shape[0]), 0)
    canvas.paste(scaled, (int(t_center - c_center * scale), int(t_feet - c_feet * scale)))
    placed = np.asarray(canvas) > 127
    out = np.full(template.shape + (3,), 255, np.uint8)
    out[template] = (90, 130, 230)
    out[placed] = (235, 120, 100)
    out[template & placed] = (150, 90, 150)
    Image.fromarray(out).save(out_path)
    print(f"{out_path}: personaje escalado a {scale:.2f}")
    # Meshy no respeta el ancho de los brazos (los abre a su propia A-pose): el modelo se lleva al
    # tamaño por el alto, sombrero incluido, que sí respeta. Este número va a mago-3d.py --alto.
    print(f"alto para mago-3d.py: --alto {c_height * scale / t_height * ERRANTE_HEIGHT:.2f}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
