import { describe, expect, it } from 'vitest';
import { playStyle } from './playStyle';

describe('tu estilo de juego', () => {
  it('sin lanzamientos no hay estilo', () => {
    expect(playStyle({})).toBeNull();
  });

  it('reparte los lanzamientos por uso y les pone nombre', () => {
    const style = playStyle({ spark: 6, blinding: 4 });
    expect(style?.shares.damage).toBeCloseTo(0.6);
    expect(style?.shares.control).toBeCloseTo(0.4);
    expect(style?.phrase).toBe('Atar y castigar');
    expect(playStyle({ spark: 10 })?.phrase).toBe('Pegar primero y fuerte');
    expect(playStyle({ spark: 5, step: 5 })?.phrase).toBe('Golpear y moverse');
    expect(playStyle({ sap: 5, spark: 5 })?.phrase).toBe('Aguantar y responder');
  });
});
