import { describe, expect, it } from 'vitest';
import { correctedHeight } from './installedViewport';

// iPhone 14: pantalla de 390 × 844 (siempre medida en vertical).
const screen = { screenWidth: 390, screenHeight: 844 };

describe('alto de la página abierta desde el ícono de inicio', () => {
  it('corrige la franja negra de abajo al abrir en horizontal', () => {
    expect(correctedHeight({ width: 844, height: 343, ...screen })).toBe(390);
  });

  it('no toca una página que ya ocupa la pantalla', () => {
    expect(correctedHeight({ width: 844, height: 390, ...screen })).toBeNull();
    expect(correctedHeight({ width: 390, height: 844, ...screen })).toBeNull();
  });

  it('no toca un iPad en pantalla dividida ni diferencias grandes', () => {
    expect(correctedHeight({ width: 500, height: 343, ...screen })).toBeNull();
    expect(correctedHeight({ width: 844, height: 200, ...screen })).toBeNull();
  });

  it('también sirve en vertical', () => {
    expect(correctedHeight({ width: 390, height: 797, ...screen })).toBe(844);
  });
});
