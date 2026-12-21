/**
 * Vitrina de los hechizos (no entra al juego publicado): arma la escena de verdad con el muñeco
 * del entrenamiento, teje y lanza el hechizo que se pida y deja sacar capturas a 844×390 en el
 * cuadro que se quiera, con la cámara de la partida o de lado. Sirve para revisar cómo se ven
 * los hechizos sin jugar (lo maneja `prueba/hechizos.mjs`).
 *
 * Se usa con `window.crisolHechizos.shot({ spell, frames, view, quality })`: devuelve una
 * imagen JPEG por cada cuadro pedido (contado desde que se suelta el hechizo).
 */
import { DUEL_RULES, OUTFITS, ROBE_COLORS } from '@crisol/content';
import {
  type Controller,
  type ElementId,
  type Intent,
  SPELL_WEAVES,
  type SpellId,
} from '@crisol/core';
import type { QualityName } from '../game/MatchPerfLog';
import { DUMMY_ID, TrainingMatch } from '../game/TrainingMatch';
import { FLIPBOOKS, type FlipbookSheet, flipbookTexture } from '../render/flipbook';
import { GameScene } from '../render/GameScene';
import { paintedStyle } from '../render/paintedMagic';
import { WizardView } from '../render/WizardView';

export interface SpellShot {
  readonly spell: SpellId;
  /** Cuadros (a 30 por segundo) desde que sale el hechizo en los que se saca una captura. */
  readonly frames: readonly number[];
  /**
   * jugador: la cámara de la partida; lado: de costado y cerca, para ver el hechizo en vuelo;
   * amplio: de costado y lejos, para ver entero lo que cruza el campo (el Maremoto); rival: lo
   * que ve quien lo recibe, desde atrás del muñeco.
   */
  readonly view: 'jugador' | 'lado' | 'amplio' | 'rival';
  readonly quality: QualityName;
  /**
   * antes: como está hoy; pintado: la prueba de `render/paintedMagic.ts`, con la luz de Marea
   * y Raíz (`paintedStyle.glow`); mate: la pintada sin esa luz, para comparar.
   */
  readonly style?: 'antes' | 'pintado' | 'mate';
  /** Animaciones cuadro a cuadro de prueba (ver `render/flipbook.ts`), por nombre. */
  readonly flipbooks?: Record<string, FlipbookSheet>;
}

const STEP_SECONDS = 1 / 30;
/** Hechizos que no llegan a 9 m: la vitrina acerca al rival. */
const SHORT_RANGE: ReadonlySet<string> = new Set(['drown', 'steamJet', 'claw', 'ancientTree']);
const PLAYER_ID = 1;

/** El dedo de la vitrina: fija al muñeco, teje los elementos de a uno y suelta. */
class ScriptedHand implements Controller {
  private queue: Intent[][] = [];

  load(weave: readonly ElementId[]): void {
    const steps: Intent[][] = [[{ kind: 'lockTarget', targetId: DUMMY_ID }]];
    for (const element of weave) steps.push([{ kind: 'weave', element }], [], []);
    // Nada sale en menos de 0,17 s: se espera un poco antes de soltar.
    for (let i = 0; i < 6; i++) steps.push([]);
    steps.push([{ kind: 'cast', dirX: 0, dirZ: 0 }]);
    this.queue = steps;
  }

  get pending(): number {
    return this.queue.length;
  }

  intentsFor(): readonly Intent[] {
    return this.queue.shift() ?? [];
  }
}

async function setup(): Promise<void> {
  const rules = DUEL_RULES;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const view = new GameScene(canvas, rules, PLAYER_ID);
  view.useRules(rules);
  const hand = new ScriptedHand();
  let match = new TrainingMatch(rules, hand, null);
  const wizards = new Map<number, WizardView>();
  for (const wizard of match.state.wizards) {
    const look = {
      teamColor: wizard.id === PLAYER_ID ? '#f2c14e' : '#e85d75',
      isPlayer: wizard.id === PLAYER_ID,
      robe: ROBE_COLORS[wizard.id % ROBE_COLORS.length]?.color ?? '#808080',
      outfit: OUTFITS[wizard.id % OUTFITS.length]?.id ?? '',
    };
    view.wizardLooks.set(wizard.id, look);
    const wizardView = new WizardView(look, rules);
    view.scene.add(wizardView.group);
    wizards.set(wizard.id, wizardView);
  }
  let time = 0;

  const frame = (camera: SpellShot['view']): void => {
    const events = match.step();
    time += STEP_SECONDS;
    const state = match.state;
    view.effects.onEvents(events, state, (id) => view.creatures.positionOf(id));
    for (const wizard of state.wizards) {
      const hidden = match.isHidden(wizard.id);
      wizards
        .get(wizard.id)
        ?.update(wizard, wizard.pos.x, wizard.pos.z, time, STEP_SECONDS, rules, hidden);
      if (!hidden) view.effects.aura(wizard, wizard.pos.x, wizard.pos.z, STEP_SECONDS);
    }
    view.spells.sync(state.spells, {
      positionOf: (spell) => ('pos' in spell ? spell.pos : { x: 0, z: 0 }),
      viewerTeam: match.player.team,
      time,
      delta: STEP_SECONDS,
      wizard: (id) => state.wizards.find((w) => w.id === id),
      wizardPos: (id) => state.wizards.find((w) => w.id === id)?.pos,
    });
    view.zone.update(rules.arenaRadius, time);
    view.arena.setPhase('hunt');
    view.creatures.sync(
      state,
      () => '#ffffff',
      time,
      STEP_SECONDS,
      view.camera.position,
      (_, pos) => pos,
    );
    const me = match.player;
    const dummy = state.wizards.find((w) => w.id === DUMMY_ID);
    const focus = dummy ? { id: dummy.id, pos: dummy.pos, kind: 'duel' as const } : null;
    view.rig.update(me.pos, focus, STEP_SECONDS, view.effects.shake);
    if (camera === 'rival' && dummy) {
      // Detrás del muñeco y alto, como la cámara de la partida, mirando hacia quien lanza.
      const dx = me.pos.x - dummy.pos.x;
      const dz = me.pos.z - dummy.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      view.camera.position.set(dummy.pos.x - (dx / d) * 8, 7, dummy.pos.z - (dz / d) * 8);
      view.camera.lookAt(dummy.pos.x + (dx / d) * 4, 0.8, dummy.pos.z + (dz / d) * 4);
    } else if (camera !== 'jugador' && dummy) {
      // De costado, a media distancia entre los dos magos, un poco alto (amplio: más lejos y
      // corrido hacia el rival, para ver todo el camino).
      const wide = camera === 'amplio';
      const dx = dummy.pos.x - me.pos.x;
      const dz = dummy.pos.z - me.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const ahead = wide ? 0.75 : 0.5;
      const mx = me.pos.x + dx * ahead;
      const mz = me.pos.z + dz * ahead;
      const away = wide ? 15 : 7;
      view.camera.position.set(mx - (dz / d) * away, wide ? 6.5 : 3.2, mz + (dx / d) * away);
      view.camera.lookAt(mx, wide ? 0.5 : 1, mz);
    }
    view.follow(me.pos);
    view.render(time, STEP_SECONDS, STEP_SECONDS, me.pos);
  };

  const shot = async (options: SpellShot): Promise<string[]> => {
    paintedStyle.on = options.style === 'pintado' || options.style === 'mate';
    paintedStyle.glow = options.style !== 'mate';
    for (const [name, sheet] of Object.entries(options.flipbooks ?? {})) {
      FLIPBOOKS[name] = sheet;
      flipbookTexture(sheet);
    }
    // Que bajen las hojas antes de grabar (la vitrina no espera al reloj real).
    if (options.flipbooks) await new Promise((resolve) => setTimeout(resolve, 1500));
    view.applyQuality(options.quality);
    await view.warmUp(true);
    // Cada hechizo en una arena limpia: un entrenamiento nuevo, sin lo que quedó del anterior.
    view.clearSpells();
    match = new TrainingMatch(rules, hand, null);
    // Más cerca que en la partida, para verlo bien: a 9 m, cruzando el centro de la plaza (las
    // ruinas quedan a los lados).
    match.player.pos = { x: 0, z: 5 };
    const dummy = match.state.wizards.find((w) => w.id === DUMMY_ID);
    // Los de corto alcance (el Ahogo, el Chorro de vapor) necesitan al rival a 5 m.
    if (dummy) dummy.pos = { x: 0, z: SHORT_RANGE.has(options.spell) ? 0 : -4 };
    for (let i = 0; i < 30; i++) frame(options.view);
    hand.load(SPELL_WEAVES[options.spell]);
    while (hand.pending > 0) frame(options.view);
    const images: string[] = [];
    const last = Math.max(0, ...options.frames);
    for (let i = 0; i <= last; i++) {
      frame(options.view);
      if (options.frames.includes(i)) images.push(canvas.toDataURL('image/jpeg', 0.9));
    }
    return images;
  };

  // Que bajen las piezas de Meshy (ver `render/arena/props.ts`) antes de la primera captura.
  await new Promise((resolve) => setTimeout(resolve, 8000));
  (window as Window & { crisolHechizos?: unknown }).crisolHechizos = { shot, ready: true };
}

setup().catch((error: unknown) => {
  console.error(error);
});
