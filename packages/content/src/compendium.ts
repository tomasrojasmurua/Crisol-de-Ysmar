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

/** Un estado en el Grimorio: su nombre, qué hace y si quita vida (ahí sirve curarse). */
export interface StatusGuide {
  readonly name: string;
  readonly text: string;
  readonly hurts?: true;
}

/** El nombre y qué hace cada estado que se puede dejar en un rival. */
export const STATUS_GUIDE: Readonly<Partial<Record<StatusId, StatusGuide>>> = {
  burn: {
    name: 'Quemado',
    text: 'Pierde vida de a poco y se cura la mitad mientras arde. Marea encima apaga el fuego; Umbra lo vuelve maldición.',
    hurts: true,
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
  brambled: {
    name: 'Entre zarzas',
    text: 'Si termina un Gran hechizo mientras siga en la zona, queda enraizado.',
  },
  dazzled: {
    name: 'Deslumbrado',
    text: 'No puede fijar a quien lo deslumbró: lo que le lance sale hacia donde mira.',
  },
  robbed: {
    name: 'Hurtado',
    text: 'Su próximo hechizo no sale: se lo queda quien se lo robó.',
  },
  asleep: {
    name: 'Dormido',
    text: 'No se mueve ni teje hasta que despierta, o hasta que alguien le pega: ese golpe pega 50% más.',
  },
  plague: {
    name: 'Plaga',
    text: 'Pierde vida cada segundo, y la plaga salta a quien se le acerque.',
    hurts: true,
  },
  muted: {
    name: 'Réquiem',
    text: 'Sus hechizos no hacen daño ni queman mientras dura.',
  },
  hexed: {
    name: 'Mal de ojo',
    text: 'El próximo estado que le pongan dura el doble, salvo los que desarman.',
  },
  creeping: {
    name: 'Raíz rastrera',
    text: 'Si salta o se teletransporta, queda enraizado al llegar. Caminar no la gasta.',
  },
  tapped: {
    name: 'Injertado',
    text: 'Lo que se cure también cura a quien le puso el Injerto.',
  },
  curse: {
    name: 'Maldito',
    text: 'Pierde vida de a poco y quien lo maldijo se la roba.',
    hurts: true,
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
      { status: 'dazzled', spells: ['thunderclap'] },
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
      { status: 'creeping', spells: ['track'] },
      { status: 'tapped', spells: ['graft'] },
      { status: 'brambled', spells: ['wither'] },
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

/**
 * Cómo responderle a un hechizo, según lo que deja en el campo. Qué deja cada uno no se escribe
 * a mano: el Grimorio lo prueba con las reglas reales (`probeSpell` en el núcleo) y elige aquí
 * la frase. En `projectile`, {a} y {b} son los dos elementos opuestos al suyo.
 */
export type SpellAnswer =
  | 'projectile'
  | 'charge'
  | 'strike'
  | 'sweeper'
  | 'summon'
  | 'trap'
  | 'tether'
  | 'wall'
  | 'zone'
  | 'mobility'
  | 'close';

export const SPELL_ANSWERS: Readonly<Record<SpellAnswer, string>> = {
  projectile:
    'Viene volando: muévete de lado. Si lo tocas con un hechizo tuyo que empiece con {a} o {b}, se desarma.',
  charge: 'Se lanza contra ti: apártate de lado, no hacia atrás.',
  strike: 'Marca el suelo antes de caer: sal del círculo.',
  sweeper: 'Avanza solo por el campo: apártate de su camino.',
  summon: 'Invoca algo que pelea: tócalo para fijarlo y derribarlo, o aléjate.',
  trap: 'Deja trampas en el suelo: mira dónde pisas.',
  tether: 'Te ata a quien lo lanzó por un rato: no te quedes cerca de él.',
  wall: 'Levanta un muro: rodéalo.',
  zone: 'Deja una zona en el suelo: no te quedes dentro.',
  mobility: 'Es para moverse: fíjate a dónde va y no lo persigas a ciegas.',
  close: 'Golpea al instante, sin nada que esquivar: mantén la distancia.',
};

/**
 * Cómo salir de un estado, según lo que deja hacer. Qué te deja hacer y qué hechizos tuyos te
 * sacan también lo prueba el Grimorio con las reglas reales.
 */
export const ESCAPE_TEXT = {
  /** No deja moverse ni tejer. */
  stuck: 'No te mueves ni tejes mientras dura: lo que sirve es que no te lo pongan.',
  /** No deja tejer, sí caminar. */
  silent: 'No puedes tejer, pero sí caminar: aléjate hasta que pase.',
  /** No deja caminar, sí tejer. */
  rooted: 'No caminas, pero sí tejes.',
  /** Camina más lento. */
  slowed: 'Caminas más lento.',
  /** Algunos hechizos de movimiento no salen. */
  blocked: 'Aquí no te salen {spells}: sal caminando.',
  /** Hechizos tuyos que te sacan. */
  escapes: 'Te sacan:',
  /** Ninguno tuyo te saca. */
  noEscape: 'Ninguno de tus hechizos te saca: busca uno de Movimiento.',
  /** Hechizos tuyos que curan, cuando el estado quita vida. */
  heals: 'Te curan:',
} as const;
