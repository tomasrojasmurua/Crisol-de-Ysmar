"""Convierte un video de efecto (Kling) en una hoja de cuadros para el juego.

Uso:
  python3 prueba/flipbook.py <video> <salida.webp> --fondo negro|verde [--cuadros 36]
      [--columnas 6] [--celda 224] [--desde 0] [--hasta 5] [--loop]

- fondo negro: el color queda tal cual (sobre negro ya es luz que suma) y el alfa sale del
  brillo: lo claro tapa, lo oscuro se vuelve transparente.
- fondo verde: se quita el verde (chroma) y se limpia el reflejo verde del borde.
La hoja sale con el color multiplicado por el alfa (ver `src/render/flipbook.ts`) y recortada al
área que el efecto ocupa en todo el clip. Imprime la entrada para `FLIPBOOKS`.
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image


def frames_from(video: str, count: int, start: float, end: float | None) -> list[np.ndarray]:
    with tempfile.TemporaryDirectory() as tmp:
        duration = end - start if end is not None else None
        args = ["ffmpeg", "-loglevel", "error", "-ss", str(start), "-i", video]
        if duration is not None:
            args += ["-t", str(duration)]
        args += ["-vsync", "0", os.path.join(tmp, "%05d.png")]
        subprocess.run(args, check=True)
        names = sorted(os.listdir(tmp))
        if not names:
            sys.exit("El video no trae cuadros.")
        picks = np.linspace(0, len(names) - 1, count).round().astype(int)
        return [np.asarray(Image.open(os.path.join(tmp, names[i])).convert("RGB")) for i in picks]


def key_black(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(np.float32) / 255
    bright = c.max(axis=2)
    # Lo casi negro es fondo (y el ruido de compresión del video, que forma cuadritos); desde
    # ahí el alfa sube rápido para que el humo y el borde tapen.
    alpha = np.clip((bright - 0.15) / 0.3, 0, 1)
    alpha = alpha * alpha * (3 - 2 * alpha)
    # Sobre negro el color ya está "multiplicado": se queda igual (el fuego suma luz).
    # El color también se apaga bajo el umbral: el ruido no suma luz.
    return np.dstack([c * np.minimum(1, alpha * 4)[..., None], alpha])


def key_green(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(np.float32) / 255
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    spill = g - np.maximum(r, b)
    alpha = 1 - np.clip((spill - 0.06) / 0.25, 0, 1)
    # Sin reflejo verde en el borde del efecto.
    g2 = np.minimum(g, np.maximum(r, b) + 0.02)
    clean = np.dstack([r, g2, b])
    return np.dstack([clean * alpha[..., None], alpha])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("salida")
    parser.add_argument("--fondo", choices=["negro", "verde"], required=True)
    parser.add_argument("--cuadros", type=int, default=36)
    parser.add_argument("--columnas", type=int, default=6)
    parser.add_argument("--celda", type=int, default=224)
    parser.add_argument("--desde", type=float, default=0)
    parser.add_argument("--hasta", type=float, default=None)
    parser.add_argument("--loop", action="store_true")
    opts = parser.parse_args()

    raw = frames_from(opts.video, opts.cuadros, opts.desde, opts.hasta)
    keyed = [key_black(f) if opts.fondo == "negro" else key_green(f) for f in raw]

    # Recorte común: lo que el efecto ocupa en todo el clip, con un margen chico.
    cover = np.zeros(keyed[0].shape[:2], dtype=bool)
    for f in keyed:
        cover |= f[..., 3] > 0.02
    ys, xs = np.nonzero(cover)
    if len(xs) == 0:
        sys.exit("No quedó nada después de quitar el fondo: revisa --fondo.")
    pad = 8
    x0, x1 = max(0, xs.min() - pad), min(cover.shape[1], xs.max() + pad)
    y0, y1 = max(0, ys.min() - pad), min(cover.shape[0], ys.max() + pad)
    width, height = x1 - x0, y1 - y0
    aspect = width / height
    cell_w = opts.celda if aspect >= 1 else round(opts.celda * aspect)
    cell_h = opts.celda if aspect < 1 else round(opts.celda / aspect)

    cols = opts.columnas
    rows = -(-len(keyed) // cols)
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    for i, f in enumerate(keyed):
        crop = (np.clip(f[y0:y1, x0:x1], 0, 1) * 255).round().astype(np.uint8)
        cell = Image.fromarray(crop, "RGBA").resize((cell_w, cell_h), Image.LANCZOS)
        sheet.paste(cell, ((i % cols) * cell_w, (i // cols) * cell_h))
    # exact: la webp no inventa color bajo lo transparente (con alfa premultiplicado sumaría luz).
    sheet.save(opts.salida, "WEBP", quality=88, method=6, exact=True)

    clip_seconds = (opts.hasta or float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", opts.video,
    ]).strip())) - opts.desde
    entry = {
        "cols": cols,
        "rows": rows,
        "frames": len(keyed),
        "fps": round(len(keyed) / clip_seconds, 2),
        "loop": opts.loop,
        "aspect": round(aspect, 3),
    }
    print(json.dumps(entry))


if __name__ == "__main__":
    main()
