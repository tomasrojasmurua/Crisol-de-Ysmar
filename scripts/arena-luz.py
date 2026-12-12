"""De la luz horneada (EXR) a la imagen del juego: 0,5 = sin cambio; más claro = luz, más oscuro = sombra."""
import bpy, numpy as np, sys
src, dst = sys.argv[1], sys.argv[2]
img = bpy.data.images.load(src)
w, h = img.size
a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]
# El suelo abierto, lejos de todo: el borde de la imagen (por canal, así el cielo no tiñe).
edge = np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3)])
open_ground = np.median(edge, 0)
f = a / open_ground
# Las sombras no llegan a negro: el juego ya pone la luna y su sombra encima.
f = np.where(f < 1, 0.45 + 0.55 * f, f)
print('suelo abierto', open_ground, 'max', f.max(), 'min', f.min())
# Comprime la luz fuerte (braseros) para que quepa en 0..2 sin cortar de golpe.
lumf = np.maximum(f.mean(-1, keepdims=True), 1e-4)
squash = np.where(lumf > 1, 1 + (np.minimum(lumf, 12) - 1) / (1 + (np.minimum(lumf, 12) - 1) / 1.0), lumf)
f = f / np.maximum(lumf, 1e-4) * squash
out = np.clip(f / 2, 0, 1)
o = bpy.data.images.new('o', w, h); o.pixels = np.concatenate([out, np.ones((h, w, 1), np.float32)], -1).ravel()
o.filepath_raw = dst; o.file_format = 'PNG'; o.save()
