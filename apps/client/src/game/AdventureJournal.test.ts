import { describe, expect, it } from 'vitest';
import { AdventureJournal } from './AdventureJournal';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('AdventureJournal', () => {
  it('guarda cosas y marcas, y las recuerda en la próxima visita', () => {
    const storage = memoryStorage();
    const journal = new AdventureJournal(storage);
    expect(journal.gain('pan')).toBe(true);
    expect(journal.gain('pan')).toBe(false);
    journal.mark('nino');
    const again = new AdventureJournal(storage);
    expect(again.things).toEqual(['pan']);
    expect(again.has('nino')).toBe(true);
    expect(again.has('trompo')).toBe(false);
  });

  it('empezar de nuevo lo borra todo', () => {
    const journal = new AdventureJournal(memoryStorage());
    journal.gain('cordon');
    journal.mark('hebras');
    journal.clear();
    expect(journal.has('cordon')).toBe(false);
    expect(journal.has('hebras')).toBe(false);
  });

  it('un guardado roto empieza vacío', () => {
    const storage = memoryStorage();
    storage.setItem('crisol.diario', '{no es json');
    expect(new AdventureJournal(storage).things).toEqual([]);
  });
});
