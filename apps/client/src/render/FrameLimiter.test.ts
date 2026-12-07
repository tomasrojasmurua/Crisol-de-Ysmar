import { describe, expect, it } from 'vitest';
import { CALM_FPS, CapGuard, FrameLimiter, PLAY_FPS } from './FrameLimiter';

/** Cuántos cuadros se dibujan en el segundo segundo de una pantalla de `hz` (con algo de vaivén). */
function drawn(hz: number, fps: number): number {
  const limiter = new FrameLimiter();
  let count = 0;
  for (let i = 0; i < hz * 2; i++) {
    const jitter = i % 2 === 0 ? 0.4 : -0.4;
    const ready = limiter.ready((i * 1000) / hz + jitter, fps);
    if (ready && i >= hz) count++;
  }
  return count;
}

describe('FrameLimiter', () => {
  it('en una pantalla de 120 Hz dibuja 60 cuadros en partida', () => {
    expect(drawn(120, PLAY_FPS)).toBe(60);
  });

  it('en una pantalla de 60 Hz no se salta ninguno en partida', () => {
    expect(drawn(60, PLAY_FPS)).toBe(60);
  });

  it('en una pantalla de 90 Hz va parejo a 90 (antes quedaba en 45 disparejos)', () => {
    expect(drawn(90, PLAY_FPS)).toBe(90);
  });

  it('en una pantalla de 144 Hz dibuja uno de cada dos', () => {
    expect(drawn(144, PLAY_FPS)).toBe(72);
  });

  it('en menús dibuja la mitad o menos, siempre parejo', () => {
    expect(drawn(60, CALM_FPS)).toBe(30);
    expect(drawn(90, CALM_FPS)).toBe(30);
    expect(drawn(120, CALM_FPS)).toBe(30);
  });
});

/**
 * Una pantalla de `hz` donde dibujar cada cuadro tarda lo que dice `costs`, en ronda: si pasa de un cuadro de pantalla,
 * la llamada siguiente llega uno o más cuadros después. Devuelve los huecos entre cuadros
 * dibujados durante el segundo segundo.
 */
function drawnGaps(hz: number, fps: number, costs: readonly number[]): number[] {
  const limiter = new FrameLimiter();
  const vsync = 1000 / hz;
  const gaps: number[] = [];
  let now = 0;
  let lastDrawn = Number.NaN;
  let drawnCount = 0;
  while (now < 2000) {
    if (limiter.ready(now, fps)) {
      if (now >= 1000) gaps.push(now - lastDrawn);
      lastDrawn = now;
      const costMs = costs[drawnCount++ % costs.length] ?? 0;
      now += Math.max(1, Math.ceil(costMs / vsync - 1e-9)) * vsync;
    } else {
      now += vsync;
    }
  }
  return gaps;
}

describe('FrameLimiter con cuadros caros', () => {
  it('en 120 Hz, si algunos cuadros tardan más de un cuadro de pantalla, sigue parejo a 60', () => {
    // Antes el promedio de huecos (8 y 17 ms) parecía una pantalla de 80 Hz y se dibujaba en
    // cada llamada: iba a 96 cuadros disparejos, con mucho más trabajo gráfico (Galaxy A35).
    const gaps = drawnGaps(120, PLAY_FPS, [6, 6, 6, 12]);
    expect(gaps.length).toBeGreaterThanOrEqual(59);
    expect(gaps.length).toBeLessThanOrEqual(61);
    for (const gap of gaps) expect(gap).toBeCloseTo(1000 / 60, 0);
  });

  it('en 120 Hz con cuadros baratos también va a 60', () => {
    const gaps = drawnGaps(120, PLAY_FPS, [7, 9]);
    for (const gap of gaps) expect(gap).toBeCloseTo(1000 / 60, 0);
  });

  it('si no alcanza ni a 60, dibuja en cada llamada que llega (no se salta de más)', () => {
    const gaps = drawnGaps(120, PLAY_FPS, [20]);
    for (const gap of gaps) expect(gap).toBeCloseTo(25, 0);
  });

  it('si la pantalla baja de 120 a 60 Hz, sigue dibujando todos los cuadros', () => {
    const limiter = new FrameLimiter();
    for (let i = 1; i <= 240; i++) limiter.ready((i * 1000) / 120, PLAY_FPS);
    let drawnCount = 0;
    for (let i = 1; i <= 60; i++) {
      if (limiter.ready(2000 + (i * 1000) / 60, PLAY_FPS)) drawnCount++;
    }
    expect(drawnCount).toBe(60);
  });
});

describe('FrameLimiter con el vaivén de Safari', () => {
  /** Una pantalla de 60 Hz donde una de cada `every` llamadas llega `lateMs` tarde. */
  function skipped(every: number, lateMs: number): { skipped: number; worstGap: number } {
    const limiter = new FrameLimiter();
    let count = 0;
    let worstGap = 0;
    let last = Number.NaN;
    for (let i = 0; i < 600; i++) {
      const now = i * (1000 / 60) + (i % every === 0 ? lateMs : 0);
      if (limiter.ready(now, PLAY_FPS)) {
        if (i > 60) worstGap = Math.max(worstGap, now - last);
        last = now;
      } else if (i > 60) {
        count++;
      }
    }
    return { skipped: count, worstGap };
  }

  it('una llamada atrasada no hace creer que la pantalla es más rápida', () => {
    // Antes, con una llamada 10 ms tarde cada medio segundo, el iPhone "era de 150 Hz" y se
    // saltaban 18 cuadros en 10 s (cada uno, 33 ms sin dibujar).
    for (const every of [30, 10, 4]) {
      for (const late of [6, 10, 12]) {
        const { skipped: count, worstGap } = skipped(every, late);
        expect(`${every}/${late}: ${count}`).toBe(`${every}/${late}: 0`);
        expect(worstGap).toBeLessThan(1000 / 60 + late + 1);
      }
    }
  });

  it('en 120 Hz con vaivén sigue dibujando parejo a 60', () => {
    const limiter = new FrameLimiter();
    let drawnCount = 0;
    for (let i = 0; i < 480; i++) {
      const now = (i * 1000) / 120 + (i % 7 === 0 ? 3 : 0);
      if (limiter.ready(now, PLAY_FPS) && i >= 360) drawnCount++;
    }
    expect(drawnCount).toBeGreaterThanOrEqual(58);
    expect(drawnCount).toBeLessThanOrEqual(62);
  });
});

describe('CapGuard', () => {
  it('quita el tope si con él hay muchos tirones', () => {
    const guard = new CapGuard();
    let released = false;
    // 20 s a 60 fps con un tirón por segundo (como el Galaxy A35 a 120 Hz).
    for (let i = 0; i < 1200 && !released; i++)
      released = guard.sample(i % 60 === 0 ? 70 : 16.7, true);
    expect(released).toBe(true);
    expect(guard.released).toBe(true);
  });

  it('lo deja si va fluido, o si no se está saltando cuadros', () => {
    const smooth = new CapGuard();
    for (let i = 0; i < 2400; i++) smooth.sample(i % 600 === 0 ? 70 : 16.7, true);
    expect(smooth.released).toBe(false);
    const uncapped = new CapGuard();
    for (let i = 0; i < 2400; i++) uncapped.sample(i % 60 === 0 ? 70 : 16.7, false);
    expect(uncapped.released).toBe(false);
  });

  it('el limitador dice de cuántos cuadros dibuja uno', () => {
    const limiter = new FrameLimiter();
    for (let i = 0; i < 240; i++) limiter.ready(1000 + (i * 1000) / 120, PLAY_FPS);
    expect(limiter.every).toBe(2);
    for (let i = 0; i < 240; i++) limiter.ready(3000 + (i * 1000) / 120, Number.POSITIVE_INFINITY);
    expect(limiter.every).toBe(1);
  });
});
