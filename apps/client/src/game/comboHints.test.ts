import { COMBOS } from '@crisol/content';
import { describe, expect, it } from 'vitest';
import { hintSteps } from './comboHints';

const combo = COMBOS.find((c) => c.id === 'blanco-quieto');
if (!combo) throw new Error('sin Blanco quieto');

describe('hintSteps', () => {
  it('abre la huella de a poco: elementos, un hechizo, todo', () => {
    expect(hintSteps(combo, 0).map((h) => h.kind)).toEqual(['element', 'element']);
    expect(hintSteps(combo, 0)[0]).toEqual({ kind: 'element', element: 'brasa' });
    expect(hintSteps(combo, 1).map((h) => h.kind)).toEqual(['step', 'element']);
    expect(hintSteps(combo, 2).map((h) => h.kind)).toEqual(['step', 'step']);
  });
});
