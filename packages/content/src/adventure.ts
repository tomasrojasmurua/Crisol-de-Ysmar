import type { Knowledge, MapLayout, MechanismSpec, Obstacle, Vec2 } from '@crisol/core';
import type { StoryFight, StoryLine, StoryScene } from './story';
import { mechanism, wall } from './world';

/**
 * La Historia como aventura: escenas (ilustraciones, videos y diálogo), zonas que se recorren y
 * duelos. El guion es el del documento «Guion · Prólogo de Umbra»; aquí se arma en orden.
 *
 * Una zona es un lugar chico que se camina con tu mago: gente con quien hablar, cosas que
 * recoger para el diario, momentos que se disparan al llegar a un sitio y una salida. Lo que
 * sabes tejer (`knows`) crece de zona en zona: es el progreso del mago.
 *
 * Por ahora solo existe el prólogo de Umbra. Se juega con el interruptor de la aventura (ver
 * `apps/client`); la Historia de antes sigue igual para todos.
 */

/** Alguien de la zona: se le habla al acercarse. */
export interface AdventureNpc {
  readonly id: string;
  readonly name: string;
  /** El retrato junto a su diálogo (`public/historia/retratos/<retrato>.webp`). */
  readonly portrait?: string;
  readonly pos: Vec2;
  /** Hacia dónde mira, en radianes desde +z (0: hacia +z). */
  readonly facing?: number;
  /** Cómo se dibuja mientras no llega su modelo: un adulto, una persona mayor, un niño o El Velado. */
  readonly figure: 'adult' | 'old' | 'child' | 'veiled';
  /** Lo que dice la primera vez. Sin líneas: está, pero no habla. */
  readonly lines?: readonly StoryLine[];
  /** Lo que dice si llevas algo (o pasó algo): la primera que se cumpla, una sola vez. */
  readonly answers?: readonly AdventureAnswer[];
  /** Lo que queda anotado al hablarle (una marca, como "hablaste con el niño"). */
  readonly sets?: string;
  /** Lo que gana el diario al hablarle. */
  readonly gives?: string;
  /** Da vueltas en ronda alrededor de este punto (los niños de la plaza). */
  readonly circles?: { readonly center: Vec2; readonly speed: number };
}

export interface AdventureAnswer {
  /** Una marca o una cosa del diario que hay que tener. */
  readonly needs: string;
  readonly lines: readonly StoryLine[];
  readonly sets?: string;
}

/** Algo que se recoge: queda en el diario. */
export interface AdventurePickup {
  /** La cosa del diario (ver `JOURNAL`). */
  readonly item: string;
  readonly pos: Vec2;
  /** Solo aparece si tienes esta marca (el trompo, si hablaste con el niño). */
  readonly needs?: string;
  /** Lo que pasa al recogerlo. */
  readonly lines?: readonly StoryLine[];
}

/** Algo que pasa una vez: al llegar a un lugar, o cuando se cumple una marca. */
export interface AdventureMoment {
  readonly id: string;
  /** Llegar a este círculo… */
  readonly at?: { readonly pos: Vec2; readonly radius: number };
  /** …o tener esta marca (`hebras` se marca sola al caer la última hebra). */
  readonly needs?: string;
  readonly lines: readonly StoryLine[];
  readonly gives?: string;
  readonly sets?: string;
  /** Una pista corta arriba, sin detener la zona (cómo se abre un velo). */
  readonly hint?: string;
}

/** Una grieta en el suelo: un rectángulo oscuro, con su centro y su tamaño en x y en z. */
export interface AdventureChasm {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

/** Un enemigo de la zona: por ahora un mago de la IA que solo sabe lo suyo. */
export interface AdventureFoe {
  readonly name: string;
  readonly pos: Vec2;
  /** Lo que sabe tejer. */
  readonly knows: Knowledge;
  /** Vida, si no es la de un mago. */
  readonly hp?: number;
  /**
   * Despierta cuando un ojo te ve (los de la galería). Sin esto pelea desde el principio.
   */
  readonly sleeps?: true;
}

/** Un ojo de piedra: si te ve (y no estás bajo el Velo), despierta a los que duermen. */
export interface AdventureWatcher {
  readonly pos: Vec2;
  readonly range: number;
}

export interface AdventureZone {
  readonly kind: 'zone';
  readonly id: string;
  readonly act: number;
  /** El nombre del lugar, en la pantalla al llegar. */
  readonly name: string;
  readonly arenaRadius: number;
  readonly map: MapLayout;
  readonly start: Vec2;
  /** Lo que sabes tejer aquí. */
  readonly knows: Knowledge;
  readonly npcs: readonly AdventureNpc[];
  readonly pickups: readonly AdventurePickup[];
  readonly moments: readonly AdventureMoment[];
  readonly foes: readonly AdventureFoe[];
  readonly watchers: readonly AdventureWatcher[];
  /** Las grietas que se ven en el suelo (solo dibujo: el paso lo cierran las rocas del borde). */
  readonly chasms?: readonly AdventureChasm[];
  /** Por dónde se sigue. Si hay enemigos despiertos, primero hay que vencerlos. */
  readonly exit: { readonly pos: Vec2; readonly radius: number; readonly needs?: string };
}

export type AdventureBeat = StoryScene | StoryFight | AdventureZone;

/** Lo que se guarda en el diario: se ve con su imagen, sin descripción. */
export interface JournalItem {
  readonly id: string;
  readonly name: string;
  /** `public/historia/objetos/<imagen>.webp`. */
  readonly image: string;
}

export const JOURNAL: readonly JournalItem[] = [
  { id: 'pan', name: 'El pan amarrado', image: 'pan' },
  { id: 'trompo-nino', name: 'Un trompo', image: 'trompo' },
  { id: 'cordon', name: 'El cordón de la hebra', image: 'cordon' },
  { id: 'cordon-viejo', name: 'El cordón viejo', image: 'cordon-viejo' },
  { id: 'trompo', name: 'El trompo', image: 'trompo' },
];

export function journalItem(id: string): JournalItem | undefined {
  return JOURNAL.find((item) => item.id === id);
}

// ---------- El prólogo de Umbra ----------

const VIOLET = '#9b7bd6';
const PALE = '#b9b2a4';
const GOLD = '#d8bf8a';
const WARM = '#c9a27a';

const say = (who: string, color: string, text: string, portrait?: string): StoryLine => ({
  style: 'say',
  who,
  color,
  text,
  ...(portrait ? { portrait } : {}),
});
const you = (text: string): StoryLine => say('Tú', VIOLET, text);
const madre = (text: string): StoryLine => say('Madre', WARM, text, 'madre');
const vieja = (text: string): StoryLine => say('Vieja', PALE, text, 'vieja');
const velado = (text: string): StoryLine => say('El Velado', VIOLET, text, 'velado');
const tell = (text: string): StoryLine => ({ style: 'tell', text });
/** Una ilustración que se mira, sin texto: sigue sola a los tres segundos. */
const art = (backdrop: string): StoryLine => ({ style: 'silence', text: '', backdrop });
/** Un video: se ve entero y sigue solo. */
const film = (video: string): StoryLine => ({ style: 'silence', text: '', video });

const UMBRA_1: Knowledge = { elements: ['umbra'], maxWeave: 1 };
const UMBRA_2: Knowledge = { elements: ['umbra'], maxWeave: 2 };

/** Las rocas del borde de la grieta: no se puede pasar (todavía). */
const ledge = (a: Vec2, b: Vec2): Obstacle[] => wall(a, b, 'rock');

/** Una casa de Ossel, mientras no llega su modelo: una ruina grande. */
const house = (x: number, z: number, radius = 2.2): Obstacle => ({ x, z, radius, kind: 'ruin' });

function layout(obstacles: Obstacle[], mechanisms: MechanismSpec[] = []): MapLayout {
  return {
    obstacles,
    camps: [],
    guardianLair: null,
    ...(mechanisms.length > 0 ? { mechanisms } : {}),
  };
}

/** La calle del borde: casas de un lado, la grieta del otro. */
function osselStreet(end: number): Obstacle[] {
  return [
    // La grieta, a lo largo de la calle.
    ...ledge({ x: -18, z: 7 }, { x: end, z: 7 }),
    // La fila de casas del otro lado.
    house(-15, -6),
    house(-9, -6.5),
    house(-3, -6),
    house(8, -6.5),
    ...(end > 14 ? [house(14, -6)] : []),
    // Los cerros que cierran la calle a los lados.
    ...ledge({ x: -18, z: -9 }, { x: -18, z: 7 }),
    ...ledge({ x: -18, z: -9 }, { x: end, z: -9 }),
    ...ledge({ x: end, z: -9 }, { x: end, z: 7 }),
  ];
}

/** Los seis niños de la ronda, girando alrededor del brasero apagado. */
function ronda(center: Vec2): AdventureNpc[] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2;
    return {
      id: `ronda-${i}`,
      name: 'Niño',
      figure: 'child',
      pos: { x: center.x + Math.sin(angle) * 1.7, z: center.z + Math.cos(angle) * 1.7 },
      circles: { center, speed: 0.35 },
    } satisfies AdventureNpc;
  });
}

const PLAZA: Vec2 = { x: 1, z: 1 };

const OSSEL: AdventureZone = {
  kind: 'zone',
  id: 'ossel',
  act: 0,
  name: 'Ossel',
  arenaRadius: 26,
  map: layout([...osselStreet(19), { x: PLAZA.x, z: PLAZA.z, radius: 0.5, kind: 'rock' }]),
  start: { x: -14, z: -3 },
  knows: UMBRA_1,
  npcs: [
    {
      id: 'madre',
      name: 'Madre',
      figure: 'adult',
      portrait: 'madre',
      pos: { x: -15, z: -3.6 },
    },
    ...ronda(PLAZA),
    {
      id: 'nina',
      name: 'Niña',
      figure: 'child',
      portrait: 'nina',
      pos: { x: 5, z: 5.2 },
      facing: 0,
      lines: [say('Niña', PALE, 'Me tocó salir. Así se juega.', 'nina')],
    },
    {
      id: 'nino',
      name: 'Niño',
      figure: 'child',
      portrait: 'nino',
      pos: { x: 10, z: 5.4 },
      lines: [
        say('Niño', PALE, 'Tiré mi trompo al hoyo.', 'nino'),
        say('Niño', PALE, 'Mi hermano dijo que abajo hay gente.', 'nino'),
      ],
      sets: 'nino',
      gives: 'trompo-nino',
    },
    {
      id: 'vieja',
      name: 'Vieja',
      figure: 'old',
      portrait: 'vieja',
      pos: { x: 15.5, z: 5 },
      facing: 0,
      lines: [
        art('u-vieja'),
        vieja('Mañana te vas.'),
        you('Al amanecer.'),
        vieja('Prefiero pensar que es alguien.'),
      ],
    },
  ],
  pickups: [],
  moments: [
    // Sales de casa con el pan que te amarró tu madre.
    { id: 'pan', at: { pos: { x: -14, z: -3 }, radius: 3 }, lines: [], gives: 'pan' },
    {
      id: 'ronda',
      at: { pos: PLAZA, radius: 6 },
      lines: [art('u-ronda')],
    },
  ],
  foes: [],
  watchers: [],
  chasms: [{ x: 0, z: 14, width: 44, depth: 13 }],
  // Al final de la calle, donde terminan las estacas: ahí cede el hilo.
  exit: { pos: { x: 16.5, z: 0 }, radius: 2.5 },
};

const HEBRA: AdventureFoe['knows'] = { elements: ['umbra'], maxWeave: 1 };
/** La vida de una hebra: cae con tres Drenajes (6 de daño cada uno). */
const HEBRA_HP = 15;

const CALLE_ROTA: AdventureZone = {
  kind: 'zone',
  id: 'calle-rota',
  act: 0,
  name: 'La calle rota',
  arenaRadius: 26,
  // El fondo de la calle se fue: ahora termina en un barranco.
  map: layout(osselStreet(11)),
  start: { x: -6, z: -1 },
  knows: UMBRA_1,
  npcs: [
    {
      id: 'madre',
      name: 'Madre',
      figure: 'adult',
      portrait: 'madre',
      pos: { x: -15, z: -3.6 },
    },
    {
      id: 'vieja',
      name: 'Vieja',
      figure: 'old',
      portrait: 'vieja',
      pos: { x: -2, z: -3.5 },
      answers: [
        {
          needs: 'cordon',
          lines: [vieja('Hace nueve inviernos.')],
        },
      ],
    },
  ],
  pickups: [],
  moments: [
    {
      id: 'tu',
      needs: 'hebras',
      lines: [art('u-hebra'), say('Hebra', VIOLET, 'Tú.'), art('u-cordon-pies')],
      gives: 'cordon',
    },
  ],
  foes: [
    { name: 'Hebra', pos: { x: 6, z: 2 }, knows: HEBRA, hp: HEBRA_HP },
    { name: 'Hebra', pos: { x: 8, z: -2 }, knows: HEBRA, hp: HEBRA_HP },
    { name: 'Hebra', pos: { x: 9, z: 3.5 }, knows: HEBRA, hp: HEBRA_HP },
  ],
  watchers: [],
  // La grieta de siempre y, al fondo, lo que se llevó la calle.
  chasms: [
    { x: 0, z: 14, width: 44, depth: 13 },
    { x: 17, z: 0, width: 12, depth: 20 },
  ],
  // En el borde nuevo espera alguien.
  exit: { pos: { x: 9.5, z: 0 }, radius: 2, needs: 'cordon' },
};

/** La bajada: escalones en zigzag, cerrados por velos. */
const BAJADA: AdventureZone = {
  kind: 'zone',
  id: 'bajada',
  act: 0,
  name: 'La grieta',
  arenaRadius: 22,
  map: layout(
    [
      // El pasillo: dos tramos unidos por una vuelta.
      ...ledge({ x: -16, z: -3 }, { x: 4, z: -3 }),
      ...ledge({ x: -16, z: 3 }, { x: -2, z: 3 }),
      ...ledge({ x: -16, z: -3 }, { x: -16, z: 3 }),
      ...ledge({ x: 4, z: -3 }, { x: 4, z: 12 }),
      ...ledge({ x: -2, z: 3 }, { x: -2, z: 12 }),
      ...ledge({ x: -2, z: 12 }, { x: 4, z: 12 }),
      // Los recovecos de los lados, detrás de su velo.
      ...ledge({ x: -10, z: -3 }, { x: -10, z: -8 }),
      ...ledge({ x: -6, z: -3 }, { x: -6, z: -8 }),
      ...ledge({ x: -10, z: -8 }, { x: -6, z: -8 }),
      ...ledge({ x: -2, z: 7 }, { x: -7, z: 7 }),
      ...ledge({ x: -2, z: 10 }, { x: -7, z: 10 }),
      ...ledge({ x: -7, z: 7 }, { x: -7, z: 10 }),
    ],
    [
      // El paso principal: dos velos.
      mechanism('veil', -5, 0),
      mechanism('veil', 1, 6),
      // Los recovecos.
      mechanism('veil', -8, -3.6),
      mechanism('veil', -2.6, 8.5),
    ],
  ),
  start: { x: -14, z: 0 },
  knows: UMBRA_1,
  npcs: [
    {
      id: 'velado',
      name: 'El Velado',
      figure: 'veiled',
      portrait: 'velado',
      pos: { x: 1, z: 10 },
    },
  ],
  pickups: [
    {
      item: 'cordon-viejo',
      pos: { x: -8, z: -6.5 },
      lines: [velado('Déjalo donde estaba.'), velado('No. Llévalo.')],
    },
    { item: 'trompo', pos: { x: -5.5, z: 8.5 }, needs: 'nino' },
  ],
  moments: [
    {
      id: 'velo',
      at: { pos: { x: -6.5, z: 0 }, radius: 2.5 },
      lines: [],
      hint: 'Umbra abre el velo',
    },
  ],
  foes: [],
  watchers: [],
  exit: { pos: { x: 1, z: 10.5 }, radius: 1.8 },
};

/** La galería de los ojos: se cruza bajo el Velo, entre los ojos que buscan. */
const OJOS: AdventureZone = {
  kind: 'zone',
  id: 'galeria',
  act: 0,
  name: 'Los ojos',
  arenaRadius: 22,
  map: layout([
    ...ledge({ x: -16, z: -2.5 }, { x: 16, z: -2.5 }),
    ...ledge({ x: -16, z: 2.5 }, { x: 16, z: 2.5 }),
    ...ledge({ x: -16, z: -2.5 }, { x: -16, z: 2.5 }),
    ...ledge({ x: 16, z: -2.5 }, { x: 16, z: 2.5 }),
  ]),
  start: { x: -14, z: 0 },
  knows: UMBRA_2,
  npcs: [],
  pickups: [],
  moments: [
    {
      id: 'velo',
      at: { pos: { x: -14, z: 0 }, radius: 3 },
      lines: [],
      hint: 'Bajo el Velo (Umbra, Umbra) los ojos no te ven',
    },
  ],
  foes: [
    { name: 'Hebra', pos: { x: -4, z: -1.5 }, knows: HEBRA, hp: HEBRA_HP, sleeps: true },
    { name: 'Hebra', pos: { x: 4, z: 1.5 }, knows: HEBRA, hp: HEBRA_HP, sleeps: true },
    { name: 'Hebra', pos: { x: 10, z: -1.5 }, knows: HEBRA, hp: HEBRA_HP, sleeps: true },
  ],
  watchers: [
    { pos: { x: -6, z: 2 }, range: 4 },
    { pos: { x: 0, z: -2 }, range: 4 },
    { pos: { x: 6, z: 2 }, range: 4 },
    { pos: { x: 11, z: -2 }, range: 4 },
  ],
  exit: { pos: { x: 14, z: 0 }, radius: 1.8 },
};

/** La prueba: tu sombra sabe lo mismo que tú. Ni un nudo más. */
const PRUEBA: StoryFight = {
  kind: 'fight',
  id: 'prueba',
  act: 0,
  number: 1,
  title: 'Tu sombra',
  mode: { kind: 'duel' },
  arena: 'plaza',
  botLevel: 'apprentice',
  omenId: null,
  allies: [],
  foes: [{ name: 'Tu sombra', school: 'umbra', master: false }],
  feud: false,
  foeGlyphs: 0,
  knows: UMBRA_2,
};

const scene = (id: string, lines: readonly StoryLine[]): StoryScene => ({
  kind: 'scene',
  id,
  act: 0,
  lines,
});

/** El prólogo de Umbra, «Tú»: de Ossel al camino del Crisol. */
export function umbraPrologue(): readonly AdventureBeat[] {
  return [
    scene('nudo', [
      film('u-nudo'),
      tell('Ysmar cuelga de cinco hilos.'),
      tell('Nadie recuerda quién los tejió.'),
    ]),
    scene('tarde', [
      art('u-cordones'),
      art('u-ossel'),
      art('u-pan'),
      { ...madre('Tú.'), backdrop: 'u-dos-dedos' },
      madre('Abajo… Afuera hace frío.'),
    ]),
    OSSEL,
    scene('hilo', [
      film('u-derrumbe'),
      { ...vieja('¡No! ¡Esos no!'), backdrop: 'u-borde' },
      say('Vecino', PALE, 'La tercera este año.'),
    ]),
    CALLE_ROTA,
    scene('velado', [
      art('u-velado-filo'),
      velado('El Crisol llama. Te elegí antes de que supieras caminar.'),
      velado('Te habló.'),
      you('Dijo «tú».'),
      velado('Entonces ya te conoce.'),
      velado('Bajamos.'),
      you('¿Conoces el camino?'),
      velado('Bajé una vez.'),
      art('u-despedida'),
    ]),
    BAJADA,
    scene('ojos', [
      art('u-ojos'),
      { ...velado('No hay tiempo para hacerlo bien. Hazlo igual.'), backdrop: 'u-manos' },
    ]),
    OJOS,
    scene('sombra', [art('u-sombra'), velado('Sabe lo mismo que tú. Ni un nudo más.')]),
    PRUEBA,
    scene('camino', [
      velado('Interesante.'),
      // Si traes el trompo, se lo das. Lo devolverá por la grieta.
      { ...art('u-trompo'), needs: 'trompo' },
      art('u-camino'),
      you('¿Qué pasa con los que pierden?'),
      velado('Guarda esa pregunta. La vas a necesitar.'),
      film('u-crisol'),
      say('Crisol', GOLD, 'Vengan. Tejan. Que el más fuerte reteje la Trama.'),
      { style: 'logo', text: 'Crisol de Ysmar' },
      { style: 'title', text: 'Acto 1', who: 'El llamado' },
    ]),
  ];
}

/** Si un paso de la aventura es una zona que se recorre. */
export function isAdventureZone(beat: AdventureBeat): beat is AdventureZone {
  return beat.kind === 'zone';
}
