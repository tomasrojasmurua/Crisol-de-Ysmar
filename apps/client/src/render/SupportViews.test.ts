import { DUEL_RULES } from '@crisol/content';
import type { Stream } from '@crisol/core';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paintedStyle } from './paintedMagic';
import { createStream, updateStream } from './SupportViews';

// Sin navegador no hay imágenes: el atlas es una textura vacía.
vi.mock('./particleAtlas', async (original) => ({
  ...(await original<typeof import('./particleAtlas')>()),
  particleAtlas: () => new THREE.Texture(),
}));

describe('Chorro', () => {
  // El estilo pintado viene prendido; esta prueba revisa el de siempre.
  beforeEach(() => {
    paintedStyle.on = false;
  });
  afterEach(() => {
    paintedStyle.on = true;
  });

  it('el de siempre (sin la prueba pintada) avanza sin romperse', () => {
    const view = createStream(DUEL_RULES.spells.splash.range);
    const stream = {
      kind: 'stream',
      id: 1,
      ownerId: 1,
      team: 0,
      dir: { x: 0, z: 1 },
      durationTicks: 27,
      ticksLeft: 20,
      cooldown: 0,
      touched: [],
    } as unknown as Stream;
    const particles = { emit: vi.fn() };
    expect(() =>
      updateStream(view, stream, { x: 0, z: 0 }, DUEL_RULES, particles as never, 0.5),
    ).not.toThrow();
    expect(particles.emit).toHaveBeenCalled();
  });
});
