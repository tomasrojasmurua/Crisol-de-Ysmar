/**
 * Lo que le cuesta a la Sala la IA cuando juega por alguien (sin señal, fuera de la app). En la
 * prueba con amigos del 8 de diciembre, la IA buscaba en cada paso un camino que no existía y la
 * Sala de Santiago se atrasó 200 ms una y otra vez durante 5 minutos: lag para todos.
 *
 * Se mide en trabajo (celdas que recorren las búsquedas de camino) y no en milisegundos, para que
 * la prueba dé lo mismo en cualquier computador. Son series completas en la jungla, con la IA
 * jugando por todos: el peor caso.
 */
import { navigationWork } from '@crisol/core';
import type { RoomSettings } from '@crisol/protocol';
import { describe, expect, it } from 'vitest';
import { DuelHost } from './duel';

/**
 * Celdas en un solo paso, entre todos los magos. Una búsqueda que no encuentra camino corta en
 * 4000; hoy el peor paso tiene dos (unas 8000). Antes del arreglo había pasos de 50 000 a 96 000.
 */
const MAX_CELLS_PER_TICK = 16_000;
/** Un tramo de 10 pasos (un tercio de segundo): lo que la Sala alcanza a ponerse al día. */
const WINDOW_TICKS = 10;
/** Celdas en el peor tramo de 10 pasos. Hoy: hasta 25 000; antes del arreglo: 52 000 a 280 000. */
const MAX_CELLS_PER_WINDOW = 40_000;
/** Celdas por paso en promedio, a lo largo de la serie. Hoy: menos de 10; antes: 23 a 76. */
const MAX_CELLS_AVERAGE = 20;

function playSeries(seed: number, players: number, maxTicks: number) {
  const host = new DuelHost(seed, () => `s${seed}`);
  const ids: number[] = [];
  for (let i = 0; i < players; i++) {
    const joined = host.join({ name: `A${i}` });
    if (joined) ids.push(joined.playerId);
  }
  const first = ids[0] ?? 1;
  const settings: RoomSettings = {
    mode: { kind: 'ffa', players },
    minutes: 3,
    bestOf: 3,
    glyphs: true,
    omen: true,
    lives: false,
    // La dificultad más alta es la que más piensa.
    botLevel: 'master',
  };
  host.configure(first, settings);
  host.begin(first);
  // Todos "se desconectan": la IA juega por todos.
  for (const id of ids) host.leave(id);
  let worst = 0;
  let worstAt = 0;
  const recent: number[] = [];
  let worstWindow = 0;
  let total = 0;
  let ticks = 0;
  for (let t = 0; t < maxTicks; t++) {
    const before = navigationWork.cells;
    host.tick();
    const cells = navigationWork.cells - before;
    total += cells;
    ticks++;
    recent.push(cells);
    if (recent.length > WINDOW_TICKS) recent.shift();
    worstWindow = Math.max(
      worstWindow,
      recent.reduce((a, b) => a + b, 0),
    );
    if (cells > worst) {
      worst = cells;
      worstAt = t;
    }
    if (host.stageFor(first).kind === 'finished') break;
  }
  return { worst, worstAt, worstWindow, average: total / ticks, ticks };
}

describe('costo de la IA en la Sala', () => {
  it.each([
    [1, 3],
    [6, 3],
    [2, 6],
  ])(
    'serie de libre (semilla %i, %i magos): ningún paso se dispara',
    (seed, players) => {
      const result = playSeries(seed, players, 30 * 60 * 6);
      expect(result.ticks).toBeGreaterThan(30 * 60);
      expect(result.worst, `peor paso (a los ${Math.round(result.worstAt / 30)} s)`).toBeLessThan(
        MAX_CELLS_PER_TICK,
      );
      expect(result.worstWindow, 'peor tercio de segundo').toBeLessThan(MAX_CELLS_PER_WINDOW);
      expect(result.average, 'promedio por paso').toBeLessThan(MAX_CELLS_AVERAGE);
      // Simula hasta 6 minutos de partida: en el CI la de 6 magos tarda unos 8 s, más que los 5
      // que vitest da por defecto. Lo que se mide son celdas por paso, no el tiempo de la prueba.
    },
    30_000,
  );
});
