import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MatchRead, READ_EXTRAS } from './MatchReading';
import { MentorMemory, mainThreat, REMEMBERED_MATCHES, repeatedThreat } from './MentorMemory';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

const read = (byJob: Record<string, number>): MatchRead => ({
  taken: Object.values(byJob).reduce((a, b) => a + b, 0),
  byJob,
  unseen: 0,
  fromHiding: 0,
  outranged: 0,
  reach: null,
  earlyProjectiles: 0,
  dodgeable: 0,
  saves: 0,
  crowdTicks: 0,
  fightTicks: 0,
  coverTicks: 0,
  tiredTicks: 0,
  outOfReach: 0,
  campsMine: 0,
  campsRival: 0,
  ...READ_EXTRAS,
});

describe('mainThreat', () => {
  it('es la clase de hechizo con más de un tercio del daño', () => {
    expect(mainThreat(read({ summon: 60, projectile: 40 }))?.job).toBe('summon');
    expect(mainThreat(read({ summon: 30, projectile: 30, zone: 30, close: 10 }))).toBeNull();
    // Con poco daño no dice nada.
    expect(mainThreat(read({ summon: 20 }))).toBeNull();
  });
});

describe('repeatedThreat', () => {
  it('lo mismo en dos derrotas es un patrón; ganar no cuenta', () => {
    const summons = read({ summon: 80, projectile: 20 });
    expect(repeatedThreat([{ outcome: 'loss', read: summons }])).toBeNull();
    expect(
      repeatedThreat([
        { outcome: 'loss', read: summons },
        { outcome: 'win', read: summons },
      ]),
    ).toBeNull();
    expect(
      repeatedThreat([
        { outcome: 'loss', read: summons },
        { outcome: 'win', read: read({ projectile: 90 }) },
        { outcome: 'loss', read: summons },
      ]),
    ).toBe('summon');
  });
});

describe('MentorMemory', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('recuerda las últimas partidas y lo guardado sobrevive', () => {
    const memory = new MentorMemory();
    for (let i = 0; i < REMEMBERED_MATCHES + 2; i++) {
      memory.add(i % 2 ? 'win' : 'loss', read({ projectile: 40 + i }));
    }
    const again = new MentorMemory();
    expect(again.recent).toHaveLength(REMEMBERED_MATCHES);
    expect(again.recent.at(-1)?.read.taken).toBe(40 + REMEMBERED_MATCHES + 1);
  });

  it('guarda el último consejo y aún lee el formato viejo (solo la lista)', () => {
    const memory = new MentorMemory();
    const advice = { key: 'use:dodge', line: 'Usa Paso' } as never;
    memory.add('loss', read({ projectile: 50 }), advice);
    expect(new MentorMemory().counsel?.key).toBe('use:dodge');
    localStorage.setItem('crisol.maestro', JSON.stringify([{ outcome: 'win', read: read({}) }]));
    const old = new MentorMemory();
    expect(old.recent).toHaveLength(1);
    expect(old.counsel).toBeNull();
  });

  it('ignora lo guardado que no se entiende', () => {
    localStorage.setItem('crisol.maestro', JSON.stringify([{ outcome: 'x' }, 3, null]));
    expect(new MentorMemory().recent).toHaveLength(0);
  });
});
