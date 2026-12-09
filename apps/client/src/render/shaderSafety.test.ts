/**
 * Los sombreadores no pueden dar NaN. En la prueba del 8 de diciembre, `pow(1.0 - vUv.y, 2.2)`
 * recibió un número apenas negativo en un iPhone y el resplandor dejó la pantalla negra. En la
 * tarjeta gráfica del computador eso no pasa, así que se revisa el código: toda cuenta que no
 * acepta negativos (`pow`, `sqrt`, `log`, `acos`…) tiene que recibir algo acotado a la vista.
 */
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['../**/*.ts', '!../**/*.test.ts', '!../prueba/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Cuentas de GLSL que dan NaN con un número negativo (o fuera de -1 a 1, para acos y asin). */
const RISKY = /(?<![.\w])(pow|sqrt|inversesqrt|log|log2|acos|asin)\(\s*/g;
/** Lo que deja el número a salvo: acotado, en valor absoluto o un número fijo. */
const GUARDED = /^(clamp|max|abs|saturate)\(|^[0-9.]+\s*[,)]/;

describe('sombreadores sin NaN', () => {
  it('hay código para revisar', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it('toda cuenta que no acepta negativos recibe un número acotado', () => {
    const risky: string[] = [];
    for (const [path, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, index) => {
        const code = line.trim();
        if (code.startsWith('//') || code.startsWith('*')) return;
        for (const match of line.matchAll(RISKY)) {
          const rest = line.slice((match.index ?? 0) + match[0].length);
          if (!GUARDED.test(rest)) risky.push(`${path}:${index + 1}: ${code}`);
        }
      });
    }
    expect(risky, 'usa clamp(), max() o abs() en el primer argumento').toEqual([]);
  });
});
