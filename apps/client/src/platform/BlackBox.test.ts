import { describe, expect, it } from 'vitest';
import { BlackBox, type BoxStorage } from './BlackBox';

function memoryStorage(): BoxStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const LINES = ['Ping típico 30 ms · peor 5% 80 ms · máx 120 ms', 'Duración 1:20 · típico 59 fps'];

describe('BlackBox', () => {
  it('una partida que murió a la vista sale como caída al abrir de nuevo', () => {
    const storage = memoryStorage();
    let now = 1_000_000;
    const box = new BlackBox(storage, () => now);
    box.save('K7QF', 'red #1 · libre4 · ronda 2', LINES, false);
    now += 3 * 60_000;
    const report = new BlackBox(storage, () => now).takeLeftover();
    expect(report?.message).toBe(`Partida caída a la vista · ${LINES[0]}`);
    expect(report?.detail.split('\n')[0]).toContain('se cayó a la vista');
    expect(report?.detail.split('\n')[0]).toContain('3 min después');
    expect(report?.detail).toContain(LINES[1]);
    expect(report?.room).toBe('K7QF');
    expect(report?.match).toBe('red #1 · libre4 · ronda 2');
    // Una sola vez.
    expect(new BlackBox(storage, () => now).takeLeftover()).toBeNull();
  });

  it('si la página se escondió o cerró, no se cuenta como caída', () => {
    const storage = memoryStorage();
    const box = new BlackBox(storage, () => 0);
    box.save('K7QF', 'red #1', LINES, false);
    box.markHidden(true);
    const report = box.takeLeftover();
    expect(report?.message.startsWith('Partida cortada ·')).toBe(true);
    expect(report?.detail).toContain('se cerró o recargó');
  });

  it('al terminar bien se vacía y salir a la mitad la manda al tiro', () => {
    const storage = memoryStorage();
    const box = new BlackBox(storage, () => 0);
    box.save('K7QF', 'red #1', LINES, false);
    box.clear();
    expect(box.takeLeftover()).toBeNull();
    box.save('K7QF', 'red #1', LINES, false);
    expect(box.takeLeft()?.detail.split('\n')[0]).toBe('Corte: salió a mitad de partida');
    expect(storage.data.size).toBe(0);
  });

  it('descarta lo de hace más de un día y lo ilegible', () => {
    const storage = memoryStorage();
    let now = 0;
    const box = new BlackBox(storage, () => now);
    box.save('K7QF', 'red #1', LINES, false);
    now = 25 * 60 * 60 * 1000;
    expect(box.takeLeftover()).toBeNull();
    storage.setItem('crisol.cajaNegra', '{roto');
    expect(box.takeLeftover()).toBeNull();
  });

  it('sin almacenamiento no falla', () => {
    const box = new BlackBox(undefined);
    box.save('K7QF', 'red #1', LINES, false);
    box.markHidden(true);
    expect(box.takeLeftover()).toBeNull();
  });
});
