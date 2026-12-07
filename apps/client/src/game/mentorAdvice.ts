import { type Combo, SPELL_INTENTS, spellName, weaveKey } from '@crisol/content';
import {
  type ElementId,
  type GameRules,
  SPELL_WEAVES,
  type SpellId,
  spellOf,
  TICK_RATE,
  type Weave,
} from '@crisol/core';
import type { Outcome } from '../ui/ResultScreen';
import { PLAN_MOMENTS, type Plan, type PlanMoment } from './BattlePlan';
import type { MatchRead } from './MatchReading';
import { pairCombo } from './planNotes';

/**
 * El consejo de tu maestro tras una partida: uno solo, con lo que vio, por qué te conviene y qué
 * hacer. Se guarda tal cual (texto y claves), para que el Grimorio diga lo mismo que el
 * resultado hasta la próxima partida.
 */
export interface Counsel {
  /** Distingue el consejo (para no repetir el mismo dos veces seguidas). */
  readonly key: string;
  /** Usa lo que llevas, o una sinergia nueva para tu tríada. */
  readonly kind: 'use' | 'synergy';
  /** El maestro que lo da (el de tu Linaje). */
  readonly master: ElementId;
  /** Una línea para la tarjeta del resultado. */
  readonly line: string;
  /** Cómo empieza a hablar, según cómo te fue. */
  readonly opener: string;
  readonly saw: string;
  readonly why: string;
  readonly todo: string;
  /** El hechizo del que habla (su clave de tejido), para leerlo en el libro. */
  readonly spell?: string;
  /** La seguidilla de la que habla, por su id. */
  readonly combo?: string;
  /** Para una sinergia: qué probar en tu tríada y en lugar de qué (claves de tejido). */
  readonly trial?: { readonly weave: string; readonly moment: PlanMoment };
}

/** Lo que el maestro necesita para elegir, sin tocar el almacenamiento ni el DOM. */
export interface CounselInput {
  readonly master: ElementId;
  readonly outcome: Outcome;
  readonly read: MatchRead;
  readonly triad: Plan;
  /** Los hechizos que conoces. */
  readonly known: readonly Weave[];
  /** Si una seguidilla ya está en tu libro. */
  readonly discovered: (combo: Combo) => boolean;
  /** Si sacaste este hechizo de tu tríada hace poco: no te lo devuelve. */
  readonly takenOut: (weave: Weave) => boolean;
  /** Cuántas veces lanzaste cada tejido en esta partida (por su clave). */
  readonly casts: ReadonlyMap<string, number>;
  /** El consejo de la partida anterior: el mismo no se repite enseguida. */
  readonly previous: string | null;
  readonly rules: GameRules;
}

/** Menos daño que esto en una partida no alcanza para aconsejar sobre él. */
export const COUNSEL_MIN_TAKEN = 60;
/**
 * Desde qué parte del daño un problema merece el consejo (bajas: en una partida real el daño
 * viene de muchos lados, y 85 de 361 que pudiste esquivar ya es mucho).
 */
export const DODGE_SHARE = 0.2;
export const EARLY_SHARE = 0.2;
export const UNSEEN_SHARE = 0.2;
export const HIDING_SHARE = 0.15;
export const OUTRANGED_SHARE = 0.3;
/** Y nunca por menos daño que esto. */
export const COUNSEL_MIN_AMOUNT = 40;
/** Pegado a algo sólido menos que esta parte del tiempo en pelea es "a campo abierto". */
export const COVER_LOW = 0.2;
/** Con la tríada entera cansada esta parte del tiempo en pelea, o más. */
export const TIRED_SHARE = 0.25;
/** Desde cuántos segundos en pelea vale mirar el cansancio. */
const TIRED_MIN_FIGHT_SECONDS = 10;
/** Desde cuántos hechizos lanzados fuera de alcance. */
export const OUT_OF_REACH = 4;
/** Desde cuántos campamentos del rival (y ninguno tuyo). */
export const CAMPS_RIVAL = 2;

const OPENERS: Readonly<Record<Outcome, string>> = {
  loss: 'No está mal para un aprendiz, pero te están destrozando allá afuera. Mira esto.',
  draw: 'Ni tú ni él. Lo que inclina la próxima está aquí.',
  win: 'Ganaste. Ahora, a ganar mejor.',
};

/**
 * El nombre de un hechizo o seguidilla entre comillas: así, en una primera lectura, se ve que el
 * maestro habla de un hechizo y no de una palabra cualquiera ("Usa “Paso” cuando…").
 */
const quoted = (name: string): string => `“${name}”`;
const named = (weave: Weave): string => quoted(spellName(weave));

/**
 * La receta como marca `[[brasa-tormenta]]`: el libro la pinta con los mismos signos de los botones
 * de la partida, para que el jugador la asocie con lo que toca (nunca con el nombre escrito).
 */
export function recipe(weave: Weave): string {
  return `[[${weave.join('-')}]]`;
}

const seconds = (ticks: number): number => Math.round(ticks / TICK_RATE);

/** Los hechizos de tu tríada (sin las seguidillas), con su casilla. */
function triadSpells(plan: Plan): { moment: PlanMoment; weave: Weave; id: SpellId }[] {
  return PLAN_MOMENTS.flatMap((moment) => {
    const slot = plan[moment];
    const id = slot?.kind === 'spell' ? spellOf(slot.weave) : null;
    return slot?.kind === 'spell' && id ? [{ moment, weave: slot.weave, id }] : [];
  });
}

function sharedElement(weaves: readonly Weave[]): {
  element: ElementId;
  a: Weave;
  b: Weave;
} | null {
  for (const [i, a] of weaves.entries()) {
    for (const b of weaves.slice(i + 1)) {
      const element = a.find((e) => b.includes(e));
      if (element) return { element, a, b };
    }
  }
  return null;
}

/**
 * "Usa lo que llevas": lo que tu tríada ya permite y no hiciste, o cómo pelear mejor con ella
 * (esquivar, cubrirte, ver antes de que te vean, no cansarla entera, acercarte antes de lanzar,
 * los campamentos). En orden de lo que más daño te costó a lo que menos.
 */
function useWhatYouCarry(input: CounselInput): Omit<Counsel, 'master' | 'opener'>[] {
  const { read, triad, rules } = input;
  const out: Omit<Counsel, 'master' | 'opener'>[] = [];
  const taken = read.taken;
  const spells = triadSpells(triad);
  const hurt = taken >= COUNSEL_MIN_TAKEN;
  const worth = (amount: number, share: number) =>
    hurt && amount >= COUNSEL_MIN_AMOUNT && amount >= taken * share;
  // Lo que te mueve: de tu tríada si llevas algo; si no, Paso, que se teje igual. La tríada no
  // se toca: el problema no es lo que llevas sino que no esquivaste.
  const carried = spells.find((s) => SPELL_INTENTS[s.id] === 'movement');
  const move = carried ?? { id: 'step' as SpellId, weave: SPELL_WEAVES.step };
  if (worth(read.dodgeable, DODGE_SHARE)) {
    const name = named(move.weave);
    const knows = input.known.some((w) => weaveKey(w) === weaveKey(move.weave));
    const how = knows ? `${name} (${recipe(move.weave)})` : name;
    out.push({
      key: `use:dodge:${weaveKey(move.weave)}`,
      kind: 'use',
      line: `Usa ${name} cuando veas venir el proyectil`,
      saw: `Te comiste ${read.dodgeable} de daño de proyectiles teniendo ${name} listo.`,
      why: carried
        ? `Tu tríada sirve, pero no la aprovechaste. ${name} te saca del camino: el proyectil que no te toca no te baja vida, y el rival queda cansado.`
        : `Tu tríada sirve: no hay que cambiarla. ${name} se teje aunque no esté en ella, y el proyectil que no te toca no te baja vida.`,
      todo: knows
        ? `Cuando veas salir uno, teje ${how} hacia un costado, no hacia atrás.`
        : `Cuando veas salir uno, muévete hacia un costado. Para eso existe ${name}: búscalo en tu Grimorio.`,
      spell: weaveKey(move.weave),
    });
  }
  const fight = read.fightTicks;
  const cover = fight > 0 ? read.coverTicks / fight : 0;
  if (worth(read.earlyProjectiles, EARLY_SHARE) && cover < COVER_LOW) {
    out.push({
      key: 'use:cover',
      kind: 'use',
      line: 'Cúbrete tras los árboles al empezar',
      saw: `En los primeros segundos de cada ronda recibiste ${read.earlyProjectiles} de proyectiles, casi siempre a campo abierto.`,
      why: 'Los árboles, las rocas y las ruinas detienen los proyectiles. Al empezar nadie sabe bien dónde estás: aprovéchalo.',
      todo: 'Abre la ronda pegado a algo sólido y asómate solo para lanzar.',
    });
  }
  if (worth(read.fromHiding, HIDING_SHARE)) {
    out.push({
      key: 'use:hiding',
      kind: 'use',
      line: 'Ojo con quien se esconde',
      saw: `${read.fromHiding} del daño te lo hicieron saliendo de “Velo” o de un escondite.`,
      why: 'El primer golpe desde el escondite pega más fuerte, y llega cuando bajaste la guardia.',
      todo: 'Si un rival desaparece, muévete: no te quedes donde te vio por última vez.',
    });
  } else if (worth(read.unseen, UNSEEN_SHARE)) {
    out.push({
      key: 'use:unseen',
      kind: 'use',
      line: 'Pelea donde puedas ver',
      saw: `${read.unseen} del daño vino de rivales que no veías.`,
      why: 'Tras los árboles y en la niebla, te ven antes de que los veas.',
      todo: 'No avances a ciegas: espéralo donde tú ves lejos, o entra por un costado.',
    });
  }
  if (
    read.reach !== null &&
    worth(read.outranged, OUTRANGED_SHARE) &&
    read.outOfReach < OUT_OF_REACH
  ) {
    out.push({
      key: 'use:outranged',
      kind: 'use',
      line: 'Te pegan desde más lejos',
      saw: `${read.outranged} del daño te lo hicieron desde más lejos de lo que llega lo tuyo (${read.reach} m).`,
      why: 'A esa distancia él te pega y tú no.',
      todo: 'Acorta distancia de árbol en árbol, o llévalo a pelear de cerca.',
    });
  }
  if (read.outOfReach >= OUT_OF_REACH && read.reach !== null) {
    out.push({
      key: 'use:reach',
      kind: 'use',
      line: 'Acércate antes de lanzar',
      saw: `Lanzaste ${read.outOfReach} hechizos con el rival fuera de su alcance.`,
      why: 'Lo que no llega se pierde, y además cansa su elemento.',
      todo: `Lo tuyo llega hasta ${read.reach} m: acércate cubierto, o espera a que él entre.`,
    });
  }
  if (fight >= TIRED_MIN_FIGHT_SECONDS * TICK_RATE && read.tiredTicks >= fight * TIRED_SHARE) {
    const shared = sharedElement(spells.map((s) => s.weave));
    out.push({
      key: 'use:tired',
      kind: 'use',
      line: 'No canses tu tríada entera',
      saw: `Pasaste ${seconds(read.tiredTicks)} s peleando con todo lo tuyo esperando a descansar.`,
      why: shared
        ? `${named(shared.a)} y ${named(shared.b)} piden [[${shared.element}]]: tras uno, el otro espera.`
        : 'Cada elemento descansa después de tejerlo: si gastas todo junto, te quedas sin nada.',
      todo: 'Alterna: lanza lo de otro elemento mientras el primero descansa, y guarda algo para escapar.',
    });
  }
  if (read.campsRival >= CAMPS_RIVAL && read.campsMine === 0) {
    const bonus = Math.round(rules.beasts.essenceDamagePerStack * 100);
    out.push({
      key: 'use:camps',
      kind: 'use',
      line: 'Gánale los campamentos',
      saw: `El rival se llevó ${read.campsRival} campamentos y tú ninguno.`,
      why: `Cada uno le da +${bonus}% de daño con su elemento esa ronda.`,
      todo: 'Entre peleas, limpia un campamento cerca tuyo: es daño gratis para la próxima.',
    });
  }
  return out;
}

/**
 * Una sinergia para tu tríada: un hechizo que conoces y, junto a uno que llevas, hace una
 * seguidilla o una reacción. Va en lugar del hechizo que menos usaste en la partida (nunca del
 * que forma el par), y nunca te devuelve lo que acabas de sacar.
 */
function synergy(input: CounselInput): Omit<Counsel, 'master' | 'opener'> | null {
  const spells = triadSpells(input.triad);
  if (spells.length === 0) return null;
  const inTriad = new Set(spells.map((s) => weaveKey(s.weave)));
  const pool = input.known.filter(
    (w) => spellOf(w) !== null && !inTriad.has(weaveKey(w)) && !input.takenOut(w),
  );
  const used = (w: Weave): number => input.casts.get(weaveKey(w)) ?? 0;
  const free = PLAN_MOMENTS.find((m) => !input.triad[m]);
  for (const mine of spells) {
    for (const other of pool) {
      const otherId = spellOf(other);
      if (!otherId) continue;
      const combo = pairCombo(mine.id, otherId) ?? pairCombo(otherId, mine.id);
      if (!combo || combo.team) continue;
      const moment =
        free ??
        spells
          .filter((s) => s.moment !== mine.moment)
          .sort((a, b) => used(a.weave) - used(b.weave))[0]?.moment;
      if (!moment) continue;
      const replaced = input.triad[moment];
      const instead =
        replaced?.kind === 'spell'
          ? named(replaced.weave)
          : replaced?.kind === 'combo'
            ? quoted(replaced.combo.name)
            : null;
      const a = named(mine.weave);
      const b = named(other);
      const known = input.discovered(combo);
      const where = instead ? `en lugar de ${instead}` : 'en tu casilla libre';
      return {
        key: `synergy:${weaveKey(mine.weave)}:${weaveKey(other)}`,
        kind: 'synergy',
        line: known ? `${a} y ${b} hacen ${quoted(combo.name)}` : `${a} esconde algo con ${b}`,
        saw: `Llevas ${a}${used(mine.weave) > 0 ? ` y lo lanzaste ${used(mine.weave)} veces` : ''}.`,
        why: known
          ? `Juntos son ${quoted(combo.name)}: ${combo.detail}`
          : `${a} y ${b}, uno tras otro, hacen algo que todavía no está en tu libro.`,
        todo: `Prueba ${b} (${recipe(other)}) ${where} y lánzalos seguidos.`,
        spell: weaveKey(other),
        ...(known ? { combo: combo.id } : {}),
        trial: { weave: weaveKey(other), moment },
      };
    }
  }
  return null;
}

/**
 * El consejo de la partida, uno solo. Si perdiste o empataste, primero lo que tu tríada ya
 * permite y no aprovechaste; si ganaste, primero una sinergia para crecer. Nunca el mismo
 * consejo dos partidas seguidas, salvo que no haya otro. Sin nada que decir, null.
 */
export function counsel(input: CounselInput): Counsel | null {
  const uses = useWhatYouCarry(input);
  const pair = synergy(input);
  const ordered = input.outcome === 'win' ? [pair, ...uses] : [...uses, pair];
  const options = ordered.filter((c): c is NonNullable<typeof c> => c !== null);
  const pick = options.find((c) => c.key !== input.previous) ?? options[0];
  if (!pick) return null;
  return { ...pick, master: input.master, opener: OPENERS[input.outcome] };
}
