import { type Combo, spellName } from '@crisol/content';
import { SPELL_WEAVES, type Weave, type Wizard, weaveKey } from '@crisol/core';
import type { BattlePlans, PlanSlot } from '../game/BattlePlan';
import { comboStepsView } from './comboSteps';
import { el, setHidden } from './dom';
import { weaveGlyphs } from './GrimoireBook';
import { BOOKMARK_ICON } from './icons';

/** Lo que se fue a probar desde el Grimorio: un hechizo o un combo. */
export type Practice =
  | { readonly kind: 'spell'; readonly weave: Weave }
  | { readonly kind: 'combo'; readonly combo: Combo };

/**
 * Tu tríada en partida: debajo de tu vida, lo que llevas en sus tres casillas con la receta de
 * cada hechizo, o los pasos de la seguidilla. Es solo para leer (no se toca: el hechizo se teje
 * con los botones) y se apaga un poco lo que tiene un elemento cansado. Sin nada puesto no
 * aparece.
 */
export class PocketStrip {
  private readonly root: HTMLElement;
  private lastKey: string | undefined;
  private lastTired = '';
  /**
   * En Entrenamiento, lo que viniste a probar desde el Grimorio: ocupa el lugar del bolsillo
   * (sin cambiarlo) hasta volver al menú.
   */
  private practice: Practice | null = null;

  constructor(
    parent: HTMLElement,
    private readonly plans: BattlePlans,
  ) {
    this.root = el('div', 'pocket-strip');
    this.root.hidden = true;
    parent.append(this.root);
  }

  /**
   * En el tutorial, antes de su lección, la tríada no se ve: mostraría recetas con botones que
   * todavía no aparecen.
   */
  set suppressed(value: boolean) {
    if (value === this.isSuppressed) return;
    this.isSuppressed = value;
    this.lastKey = undefined;
    if (value) this.root.hidden = true;
  }

  /** En el tutorial, cuando el maestro la señala: brilla para que la mires. */
  set focused(value: boolean) {
    this.root.classList.toggle('tutorial-focus', value);
  }

  private isSuppressed = false;

  /** Lo que se vino a probar (null vuelve al bolsillo). */
  setPractice(practice: Practice | null): void {
    this.practice = practice;
    this.lastKey = undefined;
  }

  /**
   * Null lo esconde (caíste, o la pantalla está tapada). Con `between` (la pausa entre rondas),
   * "Tríada N" se toca para pasar a la siguiente que tenga algo: un toque, sin salir.
   */
  render(wizard: Wizard | null, between = false): void {
    if (this.isSuppressed) return;
    if (this.practice) {
      this.renderPractice(this.practice, wizard);
      return;
    }
    const filled = this.plans.filled;
    const key = `${between ? 'b' : ''}${this.plans.activeIndex}:${filled.map((f) => `${f.moment}=${slotKey(f.slot)}`).join(',')}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.lastTired = '';
      const others = this.otherPlans();
      const head = el(between && others.length > 0 ? 'button' : 'span', 'pocket-strip-head');
      head.innerHTML = BOOKMARK_ICON;
      head.append(el('span', '', `Tríada ${this.plans.activeIndex + 1}`));
      if (head instanceof HTMLButtonElement) {
        head.type = 'button';
        head.classList.add('switch');
        head.setAttribute('aria-label', `Cambiar a la tríada ${(others[0] ?? 0) + 1}`);
        head.append(el('span', 'pocket-strip-switch', '⇄'));
        head.addEventListener('click', () => {
          const next = this.otherPlans()[0];
          if (next !== undefined) this.plans.choose(next);
        });
      }
      const rows = filled.map(({ slot }) => {
        const row = el('div', 'pocket-strip-row');
        if (slot.kind === 'spell') {
          row.append(
            weaveGlyphs(slot.weave),
            el('span', 'pocket-strip-name', spellName(slot.weave)),
          );
        } else {
          row.classList.add('combo');
          row.append(el('span', 'pocket-strip-name', slot.combo.name), comboStepsView(slot.combo));
        }
        return row;
      });
      this.root.replaceChildren(head, ...rows);
      this.root.classList.remove('practice');
    }
    setHidden(this.root, wizard === null || wizard.hp <= 0 || filled.length === 0);
    if (!wizard || this.root.hidden) return;
    // Un hechizo con un elemento cansado todavía no sale; una seguidilla, por su primer paso.
    const tired = filled
      .map(({ slot }) => {
        const weave = firstWeave(slot);
        return weave?.some((e) => wizard.fatigue[e] > 0) ? '1' : '0';
      })
      .join('');
    if (tired === this.lastTired) return;
    this.lastTired = tired;
    this.root.querySelectorAll('.pocket-strip-row').forEach((row, i) => {
      row.classList.toggle('tired', tired[i] === '1');
    });
  }

  /** Las otras tríadas con algo puesto, empezando por la que sigue a la de ahora. */
  private otherPlans(): number[] {
    const count = this.plans.plans.length;
    const out: number[] = [];
    for (let step = 1; step < count; step++) {
      const i = (this.plans.activeIndex + step) % count;
      const plan = this.plans.plans[i];
      if (plan && (plan.attack || plan.defense || plan.finish)) out.push(i);
    }
    return out;
  }

  /** "Probando" con la receta del hechizo o los pasos del combo, siempre a la vista. */
  private renderPractice(practice: Practice, wizard: Wizard | null): void {
    const key =
      practice.kind === 'spell' ? `h:${weaveKey(practice.weave)}` : `c:${practice.combo.id}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.lastTired = '';
      const head = el('span', 'pocket-strip-head');
      head.innerHTML = BOOKMARK_ICON;
      head.append(el('span', '', 'Probando'));
      const row = el('div', 'pocket-strip-row');
      if (practice.kind === 'spell') {
        row.append(
          weaveGlyphs(practice.weave),
          el('span', 'pocket-strip-name', spellName(practice.weave)),
        );
      } else {
        row.classList.add('combo');
        row.append(
          el('span', 'pocket-strip-name', practice.combo.name),
          comboStepsView(practice.combo),
        );
      }
      this.root.replaceChildren(head, row);
      this.root.classList.toggle('practice', true);
    }
    setHidden(this.root, wizard === null || wizard.hp <= 0);
  }
}

function slotKey(slot: PlanSlot): string {
  return slot.kind === 'spell' ? weaveKey(slot.weave) : `c:${slot.combo.id}`;
}

function firstWeave(slot: PlanSlot): Weave | null {
  if (slot.kind === 'spell') return slot.weave;
  const first = slot.combo.steps[0];
  return first && 'spell' in first ? SPELL_WEAVES[first.spell] : null;
}
