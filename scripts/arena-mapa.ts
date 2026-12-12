/**
 * Escribe el mapa de la jungla (obstáculos, campamentos, senderos) en JSON para los scripts de
 * arte: `arena-relieve.py` y la maqueta en Blender. `pnpm tsx scripts/arena-mapa.ts [salida]`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MAP, MAP_DECOR, MAP_RADIUS } from '../packages/content/src/index.ts';

const out = process.argv[2] ?? '/tmp/arena/mapa.json';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ radius: MAP_RADIUS, map: MAP, decor: MAP_DECOR }));
console.log(out);
