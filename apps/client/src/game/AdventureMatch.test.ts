import { type AdventureZone, GAME_RULES, umbraPrologue } from '@crisol/content';
import type { Controller, Intent } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { AdventureJournal } from './AdventureJournal';
import { type AdventureHappening, AdventureMatch } from './AdventureMatch';

/** Un dedo que camina hacia donde se le diga. */
class Walker implements Controller {
  to: { x: number; z: number } | null = null;
  intentsFor(_state: unknown, self: { pos: { x: number; z: number } }): readonly Intent[] {
    if (!this.to) return [{ kind: 'move', x: 0, z: 0 }];
    const dx = this.to.x - self.pos.x;
    const dz = this.to.z - self.pos.z;
    const d = Math.hypot(dx, dz);
    return [d < 0.2 ? { kind: 'move', x: 0, z: 0 } : { kind: 'move', x: dx / d, z: dz / d }];
  }
}

function zone(id: string): AdventureZone {
  const beat = umbraPrologue().find((b) => b.id === id);
  if (beat?.kind !== 'zone') throw new Error(`No hay zona ${id}`);
  return beat;
}

function memory(): AdventureJournal {
  return new AdventureJournal(null);
}

/** Camina hasta que pase algo de ese tipo (o se acabe el tiempo); las conversaciones se cierran solas. */
function walkUntil(
  match: AdventureMatch,
  kind: AdventureHappening['kind'],
  steps = 30 * 40,
): AdventureHappening[] {
  const seen: AdventureHappening[] = [];
  for (let i = 0; i < steps; i++) {
    match.step();
    const now = match.takeHappenings();
    seen.push(...now);
    match.paused = false;
    if (now.some((h) => h.kind === kind)) break;
  }
  return seen;
}

describe('AdventureMatch', () => {
  it('cada paso de la aventura tiene su propio id (el avance se guarda por id)', () => {
    const ids = umbraPrologue().map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('en Ossel el pan entra al diario al salir de casa', () => {
    const journal = memory();
    const match = new AdventureMatch(zone('ossel'), GAME_RULES, new Walker(), journal, null, 1);
    const first = match.takeHappenings();
    expect(first).toContainEqual({ kind: 'gain', item: 'pan' });
    expect(journal.has('pan')).toBe(true);
  });

  it('el niño habla una sola vez y deja su marca', () => {
    const journal = memory();
    const walker = new Walker();
    const match = new AdventureMatch(zone('ossel'), GAME_RULES, walker, journal, null, 2);
    match.takeHappenings();
    // Se teletransporta junto al niño: lo que importa es lo que dice.
    match.player.pos = { x: 9.5, z: 3.6 };
    const talk = walkUntil(match, 'lines', 2);
    expect(talk.some((h) => h.kind === 'lines')).toBe(true);
    expect(journal.has('nino')).toBe(true);
    expect(walkUntil(match, 'lines', 30).some((h) => h.kind === 'lines')).toBe(false);
  });

  it('la salida de la calle rota no deja pasar hasta vencer a las hebras', () => {
    const journal = memory();
    const walker = new Walker();
    const match = new AdventureMatch(zone('calle-rota'), GAME_RULES, walker, journal, null, 3);
    expect(match.exitOpen).toBe(false);
    for (const id of match.foes.keys()) {
      const foe = match.state.wizards.find((w) => w.id === id);
      if (foe) foe.hp = 0;
      if (foe) foe.fallen = { respawnTicks: null, reviveProgress: 0 };
    }
    const after = walkUntil(match, 'gain', 5);
    expect(journal.has('hebras')).toBe(true);
    expect(after).toContainEqual({ kind: 'gain', item: 'cordon' });
    expect(match.exitOpen).toBe(true);
  });

  it('en la galería, los que duermen no se ven hasta que un ojo te ve', () => {
    const match = new AdventureMatch(zone('galeria'), GAME_RULES, new Walker(), memory(), null, 4);
    const ids = [...match.foes.keys()];
    expect(ids.every((id) => match.isHidden(id))).toBe(true);
    match.player.pos = { x: -6, z: 0 };
    match.step();
    expect(ids.every((id) => !match.isHidden(id))).toBe(true);
  });

  it('solo teje lo que sabe: fuera de Umbra, nada', () => {
    const match = new AdventureMatch(zone('ossel'), GAME_RULES, new Walker(), memory(), null, 5);
    expect(match.player.knows?.elements).toEqual(['umbra']);
  });
});
