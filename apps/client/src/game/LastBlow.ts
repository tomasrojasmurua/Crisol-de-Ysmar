import type { EntityId, GameEvent, SpellForm, SpellId } from '@crisol/core';

/** Cuántos hechizos recientes de cada mago se recuerdan. */
const RECENT_MAX = 6;
/** Un hechizo lanzado hace más que esto (en pasos, 12 s) ya no se le atribuye al golpe. */
const RECENT_TICKS = 360;

interface Release {
  readonly spell: SpellId;
  readonly form: SpellForm;
  readonly tick: number;
}

/**
 * El hechizo con que un rival te derribó, para mostrarlo al final ("¿qué fue eso?"). El golpe
 * no dice qué hechizo lo causó, solo su familia, así que se busca entre lo último que lanzó
 * quien te pegó: el más reciente de esa familia o, si no hay, el último que lanzó. La zona y
 * las bestias no cuentan.
 */
export class LastBlow {
  private readonly recent = new Map<EntityId, Release[]>();
  private last: SpellId | null = null;
  /** Cuánto daño te hizo cada hechizo rival en la partida (para la lección del final). */
  private readonly byspell = new Map<SpellId, number>();
  private total = 0;

  constructor(readonly playerId: EntityId) {}

  /** El hechizo de tu última caída por un rival en la partida; null si no caíste así. */
  get spell(): SpellId | null {
    return this.last;
  }

  /** El daño que te hizo cada hechizo de un rival. */
  get hurt(): ReadonlyMap<SpellId, number> {
    return this.byspell;
  }

  /** Todo el daño que recibiste de rivales (sin la zona ni las bestias). */
  get taken(): number {
    return this.total;
  }

  reset(): void {
    this.recent.clear();
    this.last = null;
    this.byspell.clear();
    this.total = 0;
  }

  /** El hechizo que más probablemente causó un golpe: el último de esa familia, o el último. */
  private guess(sourceId: EntityId, form: string, tick: number): SpellId | null {
    const list = (this.recent.get(sourceId) ?? []).filter((r) => tick - r.tick <= RECENT_TICKS);
    const pick = [...list].reverse().find((r) => r.form === form) ?? list[list.length - 1];
    return pick?.spell ?? null;
  }

  /** Lo que pasó en un paso. `rival` dice si un mago es de otro equipo que el tuyo. */
  onStep(events: readonly GameEvent[], tick: number, rival: (id: EntityId) => boolean): void {
    let blow: { readonly sourceId: EntityId; readonly form: string } | null = null;
    for (const event of events) {
      if (event.type === 'release') {
        const list = this.recent.get(event.wizardId) ?? [];
        list.push({ spell: event.spell, form: event.form, tick });
        if (list.length > RECENT_MAX) list.shift();
        this.recent.set(event.wizardId, list);
      } else if (event.type === 'hit' && event.targetId === this.playerId) {
        blow = { sourceId: event.sourceId, form: event.form };
        if (event.form !== 'zone' && event.form !== 'beast' && rival(event.sourceId)) {
          this.total += event.amount;
          const spell = this.guess(event.sourceId, event.form, tick);
          if (spell) this.byspell.set(spell, (this.byspell.get(spell) ?? 0) + event.amount);
        }
      } else if (event.type === 'defeated' && event.wizardId === this.playerId && blow) {
        if (blow.form === 'zone' || blow.form === 'beast' || !rival(blow.sourceId)) continue;
        const spell = this.guess(blow.sourceId, blow.form, tick);
        if (spell) this.last = spell;
      }
    }
  }
}
