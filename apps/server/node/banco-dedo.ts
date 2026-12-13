import type { ElementId, Intent } from '@crisol/core';

const ELEMENTS: readonly ElementId[] = ['brasa', 'tormenta', 'marea', 'raiz', 'umbra'];

/** Un número al azar repetible, para comparar una medición del banco con otra. */
export function seeded(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}

/** Lo que manda un dedo en un paso del banco: moverse y, a veces, tejer o lanzar. */
export function fingerIntents(
  step: number,
  random: () => number,
  dir: { x: number; z: number },
): Intent[] {
  if (step % 20 === 0) {
    const angle = random() * Math.PI * 2;
    dir.x = Math.cos(angle);
    dir.z = Math.sin(angle);
  }
  const intents: Intent[] = [{ kind: 'move', x: dir.x, z: dir.z }];
  if (random() < 0.08) {
    intents.push({ kind: 'weave', element: ELEMENTS[Math.floor(random() * 5)] ?? 'brasa' });
  }
  if (random() < 0.04) intents.push({ kind: 'cast', dirX: 0, dirZ: 0 });
  return intents;
}
