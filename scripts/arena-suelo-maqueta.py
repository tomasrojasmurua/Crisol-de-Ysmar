"""Albedo del suelo de la arena (maqueta): tierra, musgo, senderos y plaza, como el juego."""
import json, math, numpy as np
from PIL import Image
import os
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'apps', 'client', 'src', 'assets', 'suelos') + '/'
d = json.load(open('/tmp/arena/mapa.json'))
EXT, N = 56.0, 4096
px = EXT * 2 / N
ys, xs = np.mgrid[0:N, 0:N].astype(np.float32)
X = -EXT + (xs + 0.5) * px          # x del juego
Z = -EXT + (ys + 0.5) * px          # z del juego (fila = z)
KIT2 = os.environ.get('KIT2')  # carpeta con hojarasca.png y plaza.png (kit v2)
def tile(name, meters, mul=1.0):
    t = np.asarray(Image.open(name if name.startswith('/') else A + name).convert('RGB')).astype(np.float32) / 255
    h, w, _ = t.shape
    u = ((X / meters) % 1 * w).astype(int) % w
    v = ((Z / meters) % 1 * h).astype(int) % h
    return t[v, u] * mul
dirt = tile('jungla.webp', 7)
if KIT2:
    # Hojarasca bajo los árboles, con borde irregular.
    leaves = tile(KIT2 + '/hojarasca.png', 6)
    near = np.full(X.shape, 1e3, np.float32)
    for o in d['map']['obstacles']:
        if o['kind'] == 'tree':
            near = np.minimum(near, np.hypot(X - o['x'], Z - o['z']) - o['radius'] * 4)
    edge = 0.8 * np.sin(X * 0.7 + np.sin(Z * 0.5) * 2) + 0.6 * np.sin(Z * 0.9 - X * 0.3)
    under = 1 - np.clip((near + edge) / 1.5 + 0.5, 0, 1)
    dirt = dirt * (1 - under[..., None]) + leaves * under[..., None]
moss = tile('musgo.webp', 7 / 1.3, 0.85)
pu, pv = X / 7 * 1.2, Z / 7 * 1.2
waves = np.sin(pu * 1.7 + np.sin(pv * 0.9) * 2.1) + np.sin(pv * 1.3 + np.sin(pu * 1.1) * 1.7) + 0.5 * np.sin((pu + pv) * 2.9)
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
mossy = smooth(0.6, 1.5, waves)
dec = d['decor']; R = np.hypot(X, Z)
dist = np.abs(R - (dec['ringPath']['from'] + dec['ringPath']['to']) / 2) - (dec['ringPath']['to'] - dec['ringPath']['from']) / 2
hw = dec['pathHalfWidth'] * 0.8
for a in dec['pathAngles']:
    dx, dz = math.cos(a), math.sin(a)
    along = X * dx + Z * dz
    dd = np.abs(X * dz - Z * dx) - hw
    dd = np.where((along > dec['plazaRadius']) & (along < d['radius']), dd, 1e3)
    dist = np.minimum(dist, dd)
wob = 0.35 * np.sin(X * 0.9 + np.sin(Z * 0.7) * 1.6) + 0.25 * np.sin(Z * 1.3 + X * 0.4) + 0.12 * np.sin((X - Z) * 4.1)
dd = dist + wob
inside = 1 - smooth(-0.12, 0.12, dd)
lip = smooth(0, 0.15, dd) * (1 - smooth(0.5, 1.6, dd))
path = tile('sendero.webp', 4.5)
mossy = np.maximum(mossy * (1 - inside), lip * 0.9)
col = dirt * (1 - inside[..., None]) + path * inside[..., None]
col *= (1 - 0.35 * (1 - smooth(0, 0.2, np.abs(dd))))[..., None]
mc = moss * (1 - 0.4 * lip)[..., None]
col = col * (1 - mossy[..., None]) + mc * mossy[..., None]
# Plaza: losas en anillos de 1,6 m sobre la piedra pintada.
plaza = dec['plazaRadius'] + 1.2
stone = tile('piedra-detalle.webp', 3) * 2 * np.array([0.30, 0.27, 0.24])
ring = np.floor((R - 1.2) / 1.6)
ang = np.arctan2(Z, X)
count = np.maximum(6, np.round(2 * np.pi * (1.2 + (ring + 0.5) * 1.6) / 2.2))
seg = np.floor((ang + np.pi) / (2 * np.pi) * count + ring * 0.37)
rnd = np.sin(ring * 12.9898 + seg * 78.233) * 43758.5453; rnd -= np.floor(rnd)
slab = stone * (0.85 + 0.3 * rnd)[..., None]
fr = ((R - 1.2) / 1.6) % 1; fa = ((ang + np.pi) / (2 * np.pi) * count + ring * 0.37) % 1
joint = (np.minimum(fr, 1 - fr) * 1.6 < 0.04) | (np.minimum(fa, 1 - fa) * (2 * np.pi * R / count) < 0.04)
slab = np.where(joint[..., None], slab * 0.35, slab)
inp = R < plaza
if KIT2:
    # La plaza pintada: una sola imagen del ancho del disco.
    t = np.asarray(Image.open(KIT2 + '/plaza.png').convert('RGB')).astype(np.float32) / 255
    h, w, _ = t.shape
    # La imagen en el centro (9 m de radio, losas de ~1,5 m); afuera, las losas en anillos.
    inner = 9.0
    u = np.clip(((X / inner) * 0.5 + 0.5) * w, 0, w - 1).astype(int)
    v = np.clip(((Z / inner) * 0.5 + 0.5) * h, 0, h - 1).astype(int)
    slab = np.where((R < inner)[..., None], t[v, u] * 0.8, slab)
    # Afuera, dos bandas que repiten el anillo exterior de la misma imagen (de 0,62 a 0,98 de su
    # radio) alrededor del centro: 1 vuelta en la primera y 2 en la segunda, así las losas quedan
    # de un tamaño parejo y del mismo dibujo.
    band = (plaza - inner) / 2
    for k, (r0, turns) in enumerate([(inner, 1), (inner + band, 2)]):
        m = (R >= r0) & (R < r0 + band + (1 if k else 0))
        ri = 0.62 + np.clip((R - r0) / band, 0, 1) * 0.36
        ai = ang * turns + k * 0.9
        u = np.clip((np.cos(ai) * ri * 0.5 + 0.5) * w, 0, w - 1).astype(int)
        v = np.clip((np.sin(ai) * ri * 0.5 + 0.5) * h, 0, h - 1).astype(int)
        slab = np.where(m[..., None], t[v, u] * 0.8, slab)
col = np.where(inp[..., None], slab, col)
Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save('/tmp/arena/suelo-albedo.png')
print('ok')
