import type { ElementId, SpellId, StatusId } from '@crisol/core';

/**
 * El compendio de cada elemento en el Grimorio: la idea del elemento (qué es y cómo se juega),
 * los estados que sus hechizos dejan en los rivales y cuáles. Lo lee el Grimorio, en la cinta de
 * cada elemento, junto a sus hechizos y sus reacciones.
 *
 * Sin números: los números viven en las reglas y en la descripción de cada hechizo, que ya los
 * dice. Los textos son cortos: caben en una hoja del libro a 844×390.
 */

/** Un estado que un elemento deja en los rivales, y los hechizos suyos que lo dejan. */
export interface ElementStatus {
  readonly status: StatusId;
  /** Los hechizos de este elemento (el primero del tejido) que lo dejan. */
  readonly spells: readonly SpellId[];
}

export interface ElementGuide {
  /** Qué es el elemento, en dos frases. */
  readonly idea: string;
  /** Cómo se juega, en pocas palabras. */
  readonly play: readonly string[];
  /** Cómo se le gana a quien lo usa. */
  readonly counter: string;
  readonly statuses: readonly ElementStatus[];
}

/** El nombre y qué hace cada estado que se puede dejar en un rival. */
export const STATUS_GUIDE: Readonly<
  Partial<Record<StatusId, { readonly name: string; readonly text: string }>>
> = {
  burn: {
    name: 'Quemado',
    text: 'Pierde vida de a poco mientras arde. Marea encima apaga el fuego; Umbra lo vuelve maldición.',
  },
  combusting: {
    name: 'Combustión',
    text: 'Cada hechizo que teje le hace daño a él mismo. Conviene dejar de tejer un rato.',
  },
  scalded: {
    name: 'Escaldado',
    text: 'No puede tener escudos: Burbuja, Obsidiana y los demás se rompen o no salen.',
  },
  silenced: {
    name: 'Silenciado',
    text: 'No puede tejer. Sí puede moverse: aprovecha para pegarle o para alejarte.',
  },
  slow: {
    name: 'Lento',
    text: 'Camina más lento. Es más fácil acertarle los hechizos lentos y alcanzarlo.',
  },
  airborne: {
    name: 'Por los aires',
    text: 'Queda en el aire sin moverse ni tejer hasta caer: el momento para lo que tarda en llegar.',
  },
  stunned: {
    name: 'Aturdido',
    text: 'No se mueve ni teje. Es corto: tenlo listo para pegar justo ahí.',
  },
  halted: {
    name: 'Detenido',
    text: 'Queda quieto en el tiempo: no se mueve, no actúa y tampoco recibe daño mientras dura.',
  },
  soaked: {
    name: 'Empapado',
    text: 'Muy lento mientras está mojado. Tormenta encima lo aturde; Raíz encima lo enraíza.',
  },
  frozen: {
    name: 'Congelado',
    text: 'No se mueve ni teje. Tormenta encima rompe el hielo con más daño.',
  },
  exposed: {
    name: 'Expuesto',
    text: 'Recibe más daño de todo, venga de quien venga.',
  },
  sluggish: {
    name: 'Torpe',
    text: 'Teje más lento mientras siga en la nube: sus hechizos tardan más en salir.',
  },
  forgetful: {
    name: 'Olvido',
    text: 'Pierde el tejido que llevaba y no puede repetir su último hechizo por un rato.',
  },
  grounded: {
    name: 'Sin saltos',
    text: 'Mientras siga en la zona no puede saltar ni teletransportarse.',
  },
  root: {
    name: 'Enraizado',
    text: 'No se mueve, pero sí teje. Brasa encima prende la madera y lo quema.',
  },
  weak: {
    name: 'Débil',
    text: 'Sus hechizos hacen menos daño mientras dura.',
  },
  blind: {
    name: 'Ciego',
    text: 'Solo ve muy cerca de él y se le apaga el minimapa.',
  },
  rotting: {
    name: 'Podredumbre',
    text: 'Cada curación que recibe le hace daño en vez de curarlo.',
  },
  withered: {
    name: 'Marchito',
    text: 'Sus elementos no descansan mientras siga en la zona.',
  },
  robbed: {
    name: 'Hurtado',
    text: 'Su próximo hechizo no sale: se lo queda quien se lo robó.',
  },
  asleep: {
    name: 'Dormido',
    text: 'No se mueve ni teje hasta que despierta, o hasta que alguien le pega.',
  },
  plague: {
    name: 'Plaga',
    text: 'Pierde vida cada segundo, y la plaga salta a quien se le acerque.',
  },
  muted: {
    name: 'Réquiem',
    text: 'Sus hechizos no hacen daño ni queman mientras dura.',
  },
  hexed: {
    name: 'Mal de ojo',
    text: 'Se le cambian de lugar los botones de los elementos.',
  },
  curse: {
    name: 'Maldito',
    text: 'Pierde vida de a poco y quien lo maldijo se la roba.',
  },
};

export const ELEMENT_GUIDES: Readonly<Record<ElementId, ElementGuide>> = {
  brasa: {
    idea: 'El fuego: golpes fuertes, quemaduras que siguen pegando y explosiones. Gana quien pega primero y más fuerte.',
    play: [
      'Quema primero: el fuego sigue pegando mientras te mueves.',
      'Guarda la Bola ígnea para cuando el rival no pueda esquivar.',
    ],
    counter: 'Marea apaga el fuego. Muévete de lado: sus golpes grandes son lentos.',
    statuses: [
      {
        status: 'burn',
        spells: ['spark', 'fireball', 'comet', 'eruption', 'ashBird', 'immolation'],
      },
      { status: 'combusting', spells: ['combustion'] },
      { status: 'scalded', spells: ['scald'] },
      { status: 'silenced', spells: ['darkComet'] },
    ],
  },
  tormenta: {
    idea: 'El rayo y el viento: moverse más que nadie y golpear de lejos. Gana quien nunca está donde lo buscan.',
    play: [
      'Paso y Destello te sacan de cualquier golpe: no los gastes por gastar.',
      'Sobre un rival empapado o congelado, Tormenta reacciona.',
    ],
    counter: 'Enraízalo o cánsale el movimiento: quieto, es frágil.',
    statuses: [
      { status: 'stunned', spells: ['shortCircuit', 'totemCircle', 'linkBolt'] },
      { status: 'silenced', spells: ['shadowStep'] },
      { status: 'slow', spells: ['blizzard', 'speedTheft'] },
      { status: 'airborne', spells: ['hurricane'] },
      { status: 'halted', spells: ['instant'] },
    ],
  },
  marea: {
    idea: 'El agua y el hielo: frenar, mojar, congelar y proteger. Gana quien decide dónde y cuándo se pelea.',
    play: [
      'Moja o enfría primero: un rival lento es un rival fácil.',
      'Sobre quien arde, Marea apaga el fuego y le quita los escudos.',
    ],
    counter: 'No te quedes en su agua ni en su niebla: sal rápido de las zonas.',
    statuses: [
      { status: 'slow', spells: ['splash'] },
      { status: 'soaked', spells: ['current', 'tidalWave'] },
      { status: 'frozen', spells: ['iceAge', 'glacier'] },
      { status: 'airborne', spells: ['geyser'] },
      { status: 'exposed', spells: ['acid'] },
      { status: 'sluggish', spells: ['mist'] },
      { status: 'silenced', spells: ['drown'] },
      { status: 'forgetful', spells: ['oblivionMist'] },
      { status: 'grounded', spells: ['deluge'] },
    ],
  },
  raiz: {
    idea: 'La naturaleza: curar, atrapar y llenar el campo de trampas y bestias. Gana quien aguanta más.',
    play: [
      'Enraíza y castiga: un rival quieto no esquiva.',
      'Tus invocaciones pelean por ti: cúbrete detrás de ellas.',
    ],
    counter: 'Brasa quema la madera. Apunta a quien cura antes que a sus bestias.',
    statuses: [
      { status: 'root', spells: ['vine', 'rootCatapult', 'rootPack', 'ancientTree'] },
      { status: 'weak', spells: ['spores', 'cursedGrove'] },
      { status: 'slow', spells: ['giantMushroom', 'swarm'] },
      { status: 'blind', spells: ['swarm'] },
      { status: 'rotting', spells: ['rot'] },
      { status: 'withered', spells: ['wither'] },
      { status: 'robbed', spells: ['pickpocket'] },
    ],
  },
  umbra: {
    idea: 'La sombra: robar vida, esconderse y maldecir. Gana quien hace que el rival dude.',
    play: [
      'Roba vida en cada golpe: Umbra se cura peleando.',
      'Ciega o duerme antes de lo grande: un rival que no ve no esquiva.',
    ],
    counter: 'Revela y presiona: sin sombra donde esconderse, aguanta poco.',
    statuses: [
      { status: 'blind', spells: ['blinding', 'eclipse'] },
      { status: 'root', spells: ['shackle'] },
      { status: 'asleep', spells: ['nightmare'] },
      { status: 'silenced', spells: ['abyss', 'mandrake'] },
      { status: 'plague', spells: ['plague'] },
      { status: 'muted', spells: ['lament'] },
      { status: 'hexed', spells: ['evilEye'] },
    ],
  },
};
