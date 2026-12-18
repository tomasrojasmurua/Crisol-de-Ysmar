import { COMBOS, type Combo, SPELL_INTENTS, spellName, weaveKey } from '@crisol/content';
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
import { GUARD_SPELLS, type MatchRead } from './MatchReading';
import type { RememberedMatch } from './MentorMemory';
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
  /**
   * Si esta vez el maestro te enseña una seguidilla que todavía no está en tu libro (lo decide
   * la partida a la suerte, `TEACH_CHANCE`): va antes que todo lo demás.
   */
  readonly teach?: boolean;
  /** Tus partidas anteriores (sin esta), para ver si repites la misma seguidilla siempre. */
  readonly recent?: readonly RememberedMatch[];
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
/** De vez en cuando (esta parte de las partidas) el consejo te enseña una seguidilla nueva. */
export const TEACH_CHANCE = 1 / 3;
/** Desde cuántos hechizos lanzados vale mirar cómo los repartiste (daño, escudos, variedad). */
export const MIN_CASTS = 8;
/** Hiciste menos que esta parte del daño que recibiste: te faltó pegar. */
export const DAMAGE_SHORT = 0.6;
/** Desde cuántos escudos vale mirar si se gastaron al aire, y desde qué parte de ellos. */
export const GUARD_MIN = 4;
export const GUARD_WASTED_SHARE = 0.6;
/** Escudos en esta parte de lo que lanzaste, o más, sin ganar el intercambio: defiendes de más. */
export const GUARD_HEAVY_SHARE = 0.35;
/** Un hechizo en esta parte de lo que lanzaste, o más (desde `PREDICTABLE_CASTS`), te delata. */
export const PREDICTABLE_SHARE = 0.5;
export const PREDICTABLE_CASTS = 12;
/** Desde cuántas seguidillas, y qué parte de ellas fue siempre la misma. */
export const COMBO_MIN = 4;
export const COMBO_SAME_SHARE = 0.75;
/** En cuántas de tus partidas anteriores también fue tu seguidilla de siempre. */
export const COMBO_HABIT_MATCHES = 2;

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
function useWhatYouCarry(input: CounselInput): Advice[] {
  const { read, triad, rules } = input;
  const out: Advice[] = [];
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
        ? `Tu Tríada sirve, pero no la aprovechaste. ${name} te saca del camino: el proyectil que no te toca no te baja vida, y el rival queda cansado.`
        : `Tu Tríada sirve: no hay que cambiarla. ${name} se teje aunque no esté en ella, y el proyectil que no te toca no te baja vida.`,
      todo: knows
        ? `Cuando veas salir uno, teje ${how} hacia un costado, no hacia atrás.`
        : `Cuando veas salir uno, muévete hacia un costado. Para eso existe ${name}: búscalo en tu Grimorio.`,
      spell: weaveKey(move.weave),
    });
  }
  const guards = guardAdvice(input);
  if (guards.none) out.push(guards.none);
  const damage = damageAdvice(input);
  if (damage) out.push(damage);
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
  if (guards.wasted) out.push(guards.wasted);
  if (guards.heavy) out.push(guards.heavy);
  if (fight >= TIRED_MIN_FIGHT_SECONDS * TICK_RATE && read.tiredTicks >= fight * TIRED_SHARE) {
    const shared = sharedElement(spells.map((s) => s.weave));
    out.push({
      key: 'use:tired',
      kind: 'use',
      line: 'No canses tu Tríada entera',
      saw: `Pasaste ${seconds(read.tiredTicks)} s peleando con todo lo tuyo esperando a descansar.`,
      why: shared
        ? `${named(shared.a)} y ${named(shared.b)} piden [[${shared.element}]]: tras uno, el otro espera.`
        : 'Cada elemento descansa después de tejerlo: si gastas todo junto, te quedas sin nada.',
      todo: 'Alterna: lanza lo de otro elemento mientras el primero descansa, y guarda algo para escapar.',
    });
  }
  const habit = predictableAdvice(input);
  if (habit) out.push(habit);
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

type Advice = Omit<Counsel, 'master' | 'opener'>;

/** Lo de tu tríada (o lo que sabes) que hace un trabajo: el primero que llevas, si no, el que sabes. */
function pickSpell(
  input: CounselInput,
  fits: (id: SpellId) => boolean,
  fallback: SpellId,
): Weave | null {
  const carried = triadSpells(input.triad).find((s) => fits(s.id));
  if (carried) return carried.weave;
  const known = input.known.filter((w) => {
    const id = spellOf(w);
    return id !== null && fits(id);
  });
  const preferred = known.find((w) => weaveKey(w) === weaveKey(SPELL_WEAVES[fallback]));
  return preferred ?? known[0] ?? null;
}

/**
 * Cuántas veces lanzaste cada hechizo. Las claves de `casts` pueden venir con `>` (el núcleo,
 * como las cuenta la partida) o con `-` (el contenido): se leen las dos.
 */
function spellCasts(input: CounselInput): Map<SpellId, number> {
  const out = new Map<SpellId, number>();
  for (const [key, times] of input.casts) {
    const id = spellOf(key.split(/[>-]/) as Weave);
    if (id) out.set(id, (out.get(id) ?? 0) + times);
  }
  return out;
}

/** Cuántos hechizos lanzaste en total, o de una clase. */
function castCount(input: CounselInput, fits: (id: SpellId) => boolean = () => true): number {
  let n = 0;
  for (const [id, times] of spellCasts(input)) if (fits(id)) n += times;
  return n;
}

const isGuard = (id: SpellId): boolean => GUARD_SPELLS.has(id);
const isDamage = (id: SpellId): boolean => SPELL_INTENTS[id] === 'damage';

/**
 * Los escudos: no te pusiste ninguno y perdiste el intercambio, se te gastan al aire, o
 * defiendes tanto que no alcanzas a pegar.
 */
function guardAdvice(input: CounselInput): {
  none: Advice | null;
  wasted: Advice | null;
  heavy: Advice | null;
} {
  const { read } = input;
  const total = castCount(input);
  const guard = pickSpell(input, isGuard, 'obsidian');
  let none: Advice | null = null;
  if (
    input.outcome !== 'win' &&
    read.guards === 0 &&
    read.taken >= COUNSEL_MIN_TAKEN &&
    read.taken > read.dealt &&
    guard
  ) {
    const name = named(guard);
    none = {
      key: `use:guard:none:${weaveKey(guard)}`,
      kind: 'use',
      line: `Ponte ${name} cuando te apunten`,
      saw: `Recibiste ${read.taken} de daño e hiciste ${read.dealt}, sin ponerte escudo ni una vez.`,
      why: `${name} ataja el golpe que viene: cada uno que no entra es vida que te queda para devolverlo.`,
      todo: `Cuando veas que el rival termina de tejer, teje ${name} (${recipe(guard)}) y responde apenas se rompa.`,
      spell: weaveKey(guard),
    };
  }
  let wasted: Advice | null = null;
  if (read.guards >= GUARD_MIN && read.guardsWasted >= read.guards * GUARD_WASTED_SHARE) {
    wasted = {
      key: 'use:guard:wasted',
      kind: 'use',
      line: 'Tu escudo se gasta al aire',
      saw: `Te protegiste ${read.guards} veces y ${read.guardsWasted} no atajaron ningún golpe.`,
      why: 'Un escudo dura unos segundos y cansa su elemento: puesto antes de tiempo, cuando llega el golpe ya no está.',
      todo: 'Guárdalo para cuando el rival termine de tejer o veas salir el proyectil, no antes.',
      ...(guard ? { spell: weaveKey(guard) } : {}),
    };
  }
  let heavy: Advice | null = null;
  if (
    total >= MIN_CASTS &&
    read.guards >= total * GUARD_HEAVY_SHARE &&
    read.dealt < read.taken &&
    !wasted
  ) {
    heavy = {
      key: 'use:guard:heavy',
      kind: 'use',
      line: 'Defiendes mucho y pegas poco',
      saw: `${read.guards} de tus ${total} hechizos fueron escudos, e hiciste ${read.dealt} de daño contra ${read.taken} que recibiste.`,
      why: 'El escudo te da tiempo, pero no gana la ronda: mientras te cubres, el rival descansa.',
      todo: 'Después de cada escudo, devuelve un golpe antes de poner el siguiente.',
    };
  }
  return { none, wasted, heavy };
}

/** Te faltó daño: perdiste el intercambio y pegaste poco de lo que lanzaste. */
function damageAdvice(input: CounselInput): Advice | null {
  const { read } = input;
  const total = castCount(input);
  if (
    input.outcome === 'win' ||
    read.taken < COUNSEL_MIN_TAKEN ||
    total < MIN_CASTS ||
    read.dealt >= read.taken * DAMAGE_SHORT
  )
    return null;
  const hits = castCount(input, isDamage);
  const weapon = pickSpell(input, isDamage, 'fireball');
  const name = weapon ? named(weapon) : null;
  return {
    key: 'use:damage',
    kind: 'use',
    line: 'Te faltó meter daño',
    saw:
      hits < total / 2
        ? `Hiciste ${read.dealt} de daño y recibiste ${read.taken}. Solo ${hits} de tus ${total} hechizos fueron para pegar.`
        : `Hiciste ${read.dealt} de daño y recibiste ${read.taken}: de tus ${hits} hechizos para pegar, pocos entraron.`,
    why: 'Gana quien deja al otro sin vida, no quien aguanta más: cada intercambio que no devuelves lo pierdes.',
    todo: name
      ? `Cuando el rival se canse o falle, castígalo con ${name} (${recipe(weapon as Weave)}): ahí no puede responder.`
      : 'Suma algo que pegue a tu Tríada y úsalo cuando el rival se canse o falle.',
    ...(weapon ? { spell: weaveKey(weapon) } : {}),
  };
}

/** Siempre lo mismo: un hechizo que es la mitad de lo que lanzas, y el rival ya lo espera. */
function predictableAdvice(input: CounselInput): Advice | null {
  const total = castCount(input);
  if (total < PREDICTABLE_CASTS) return null;
  const [id, times] = [...spellCasts(input)].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  if (!id || times < total * PREDICTABLE_SHARE) return null;
  const weave = SPELL_WEAVES[id];
  const key = weaveKey(weave);
  const other = triadSpells(input.triad).find((s) => weaveKey(s.weave) !== key);
  const name = named(weave);
  return {
    key: `use:predictable:${key}`,
    kind: 'use',
    line: `Siempre ${name}: ya te leen`,
    saw: `${name} fue ${times} de tus ${total} hechizos.`,
    why: 'Lo que repites se esquiva: el rival aprende tu ritmo y se mueve antes de que lances.',
    todo: other
      ? `Intercala ${named(other.weave)} (${recipe(other.weave)}) entre uno y otro, y cambia el momento en que lanzas.`
      : 'Intercala otro hechizo entre uno y otro, y cambia el momento en que lanzas.',
    spell: key,
  };
}

/** La seguidilla de siempre: en esta partida casi solo esa, o la misma que en las anteriores. */
function comboAdvice(input: CounselInput, pair: Advice | null): Advice | null {
  const combos = input.read.combos;
  const total = Object.values(combos).reduce((s, n) => s + n, 0);
  const [id, times] = Object.entries(combos).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const combo = COMBOS.find((c) => c.id === id);
  if (!combo || total === 0) return null;
  const favoriteOf = (m: RememberedMatch): string | null => {
    const entries = Object.entries(m.read.combos ?? {}).sort((a, b) => b[1] - a[1]);
    return entries[0]?.[0] ?? null;
  };
  const before = (input.recent ?? []).filter((m) => favoriteOf(m) === id).length;
  const alone = total >= COMBO_MIN && times >= total * COMBO_SAME_SHARE;
  if (!alone && before < COMBO_HABIT_MATCHES) return null;
  const name = quoted(combo.name);
  return {
    key: `use:combo:${id}`,
    kind: 'use',
    line: 'Innova tus seguidillas',
    saw:
      before >= COMBO_HABIT_MATCHES
        ? `${name} fue tu seguidilla de siempre en esta partida y en ${before} de las anteriores.`
        : `${times} de tus ${total} seguidillas fueron ${name}.`,
    why: 'Una seguidilla que se repite se ve venir: el rival sale del primer golpe antes de que llegue el segundo.',
    todo: pair
      ? `Para variar: ${pair.todo}`
      : 'Abre tu Grimorio en Combos y arma otra con lo que llevas; guarda la de siempre para cuando no la esperen.',
    combo: combo.id,
    ...(pair?.trial ? { trial: pair.trial, spell: pair.spell } : {}),
  };
}

/**
 * Una sinergia para tu tríada: un hechizo que conoces y, junto a uno que llevas, hace una
 * seguidilla o una reacción. Va en lugar del hechizo que menos usaste en la partida (nunca del
 * que forma el par), y nunca te devuelve lo que acabas de sacar.
 */
function synergy(input: CounselInput, onlyNew = false): Advice | null {
  const spells = triadSpells(input.triad);
  if (spells.length === 0) return null;
  const inTriad = new Set(spells.map((s) => weaveKey(s.weave)));
  const pool = input.known.filter(
    (w) => spellOf(w) !== null && !inTriad.has(weaveKey(w)) && !input.takenOut(w),
  );
  const casts = spellCasts(input);
  const used = (w: Weave): number => {
    const id = spellOf(w);
    return id ? (casts.get(id) ?? 0) : 0;
  };
  const free = PLAN_MOMENTS.find((m) => !input.triad[m]);
  for (const mine of spells) {
    for (const other of pool) {
      const otherId = spellOf(other);
      if (!otherId) continue;
      const combo = pairCombo(mine.id, otherId) ?? pairCombo(otherId, mine.id);
      if (!combo || combo.team || (onlyNew && input.discovered(combo))) continue;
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
  const combo = comboAdvice(input, pair);
  // De vez en cuando, primero una seguidilla que no conoces: seguir jugando también es descubrir.
  const lesson = input.teach ? synergy(input, true) : null;
  // Ganando, lo primero es crecer: cambiar la seguidilla de siempre o probar una sinergia.
  const ordered =
    input.outcome === 'win' ? [lesson, combo, pair, ...uses] : [lesson, ...uses, combo, pair];
  const options = ordered.filter((c): c is NonNullable<typeof c> => c !== null);
  const pick = options.find((c) => c.key !== input.previous) ?? options[0];
  if (!pick) return null;
  return { ...pick, master: input.master, opener: OPENERS[input.outcome] };
}
