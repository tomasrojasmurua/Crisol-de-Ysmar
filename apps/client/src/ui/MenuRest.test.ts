import { describe, expect, it } from 'vitest';
import { MenuRest, REST_AFTER_MS } from './MenuRest';

describe('MenuRest', () => {
  it('se queda quieto tras un rato sin tocar y despierta con un toque', () => {
    const target = new EventTarget();
    const rest = new MenuRest(target);
    rest.touch(1000);
    expect(rest.resting(1000 + REST_AFTER_MS - 1)).toBe(false);
    expect(rest.resting(1000 + REST_AFTER_MS)).toBe(true);
    target.dispatchEvent(new Event('pointerdown'));
    expect(rest.resting()).toBe(false);
  });
});
