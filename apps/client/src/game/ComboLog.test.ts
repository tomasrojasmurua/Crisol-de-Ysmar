import { COMBOS } from '@crisol/content';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComboLog } from './ComboLog';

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

const byId = (id: string) => {
  const combo = COMBOS.find((c) => c.id === id);
  if (!combo) throw new Error(id);
  return combo;
};

describe('ComboLog', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('guarda las formas de cada idea que hiciste, aunque ya la conozcas', () => {
    const log = new ComboLog();
    const idea = byId('sueno-tras-el-muro');
    expect(log.isNewForm(idea, ['nightmare', 'fireball'])).toBe(true);
    log.record(idea.id, ['nightmare', 'chainLightning']);
    log.record(idea.id, ['nightmare', 'chainLightning']);
    expect(log.isUnlocked(idea)).toBe(true);
    log.record(idea.id, ['nightmare', 'fireball']);
    const again = new ComboLog();
    expect(again.foundForms(idea)).toEqual([
      ['nightmare', 'chainLightning'],
      ['nightmare', 'fireball'],
    ]);
    expect(again.isNewForm(idea, ['nightmare', 'fireball'])).toBe(false);
  });

  it('una seguidilla que pasó a ser forma de otra idea le deja sus aciertos', () => {
    localStorage.setItem('crisol.combos', JSON.stringify({ 'sueno-guiado': 2 }));
    expect(new ComboLog().isUnlocked(byId('sueno-tras-el-muro'))).toBe(true);
  });

  it('empieza sin combos y el tutorial entrega el de tu linaje', () => {
    const log = new ComboLog();
    expect(log.unlockedCount).toBe(0);
    expect(log.tutorialDone).toBe(false);
    log.gift('hilo-a-ciegas');
    expect(log.unlockedCount).toBe(1);
    const again = new ComboLog();
    expect(again.tutorialDone).toBe(true);
    expect(again.isUnlocked(byId('hilo-a-ciegas'))).toBe(true);
    expect(again.isUnlocked(byId('amarre'))).toBe(false);
  });

  it('quien hizo el tutorial de antes conserva sus 3 combos', () => {
    localStorage.setItem('crisol.tutorial', 'true');
    const log = new ComboLog();
    expect(log.tutorialDone).toBe(true);
    expect(log.isUnlocked(byId('amarre'))).toBe(true);
    expect(log.unlockedCount).toBe(3);
  });

  it('un combo del tutorial también aparece si se acierta 2 veces en partidas', () => {
    const log = new ComboLog();
    log.record('quiebre');
    expect(log.record('quiebre')?.id).toBe('quiebre');
  });

  it('un combo aparece al segundo acierto y queda guardado', () => {
    const log = new ComboLog();
    expect(log.record('lena')).toBeNull();
    expect(log.record('lena')?.name).toBe('Leña');
    expect(new ComboLog().isUnlocked(byId('lena'))).toBe(true);
  });

  it('el primer acierto deja la huella; con el segundo aparece, también los más poderosos', () => {
    const log = new ComboLog();
    const combo = byId('raiz-y-hoguera');
    expect(log.traces).toEqual([]);
    expect(log.record(combo.id)).toBeNull();
    expect(log.traces.map((c) => c.id)).toEqual([combo.id]);
    expect(log.hitsOf(combo)).toBe(1);
    expect(log.record(combo.id)?.id).toBe(combo.id);
    expect(log.traces).toEqual([]);
  });

  it('cada reacción del juego tiene su combo', () => {
    expect(ComboLog.forReaction('kindling')?.id).toBe('lena');
    expect(ComboLog.forReaction('ashenCurse')?.id).toBe('brasa-maldita');
  });

  it('guarda, cambia y borra combos propios de hasta 4 hechizos', () => {
    const log = new ComboLog();
    const saved = log.saveOwn({
      name: '  Mi trampa ',
      steps: ['vine', 'fireball', 'claw', 'spark', 'splash'],
      note: 'Contra Benja',
    });
    expect(saved.name).toBe('Mi trampa');
    expect(saved.steps).toHaveLength(4);
    log.saveOwn({ ...saved, name: 'Otra' });
    expect(new ComboLog().ownCombos.map((c) => c.name)).toEqual(['Otra']);
    log.removeOwn(saved.id);
    expect(new ComboLog().ownCombos).toHaveLength(0);
  });

  it('ignora guardados rotos', () => {
    localStorage.setItem('crisol.combos', '{"lena": "mucho", "nada": 4}');
    localStorage.setItem(
      'crisol.misCombos',
      '[{"id": 1}, {"id": "x", "name": "Y", "steps": ["nope", "spark"]}]',
    );
    const log = new ComboLog();
    expect(log.unlockedCount).toBe(0);
    expect(log.ownCombos).toEqual([{ id: 'x', name: 'Y', steps: ['spark'], note: '' }]);
  });
});
