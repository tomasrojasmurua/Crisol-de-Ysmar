import type { ElementId } from '@crisol/core';
import { MASTER_STORIES } from './storyText';

/** Las lecciones del tutorial que el maestro abre y cierra con una frase suya. */
export const TUTORIAL_LESSONS = [
  'moverse',
  'camara',
  'elemento',
  'tejer',
  'triada',
  'esquivar',
  'apuntar',
  'combos',
  'examen',
] as const;
export type TutorialLesson = (typeof TUTORIAL_LESSONS)[number];

/** Lo que dice el maestro al abrir una lección y al terminarla. */
export interface LessonLines {
  readonly open: string;
  readonly close: string;
}

/**
 * El tutorial en la voz del maestro de tu aldea. Las órdenes del tutorial son las mismas para
 * todos (la claridad primero, en `apps/client/src/game/Tutorial.ts`); el maestro pone la
 * personalidad: te recibe, abre y cierra cada lección, te felicita y te da una mano cuando te
 * trabas. El tono de cada uno está en `docs/lore.md` y en `masters.ts`.
 */
export interface MasterTutorial {
  /** Su retrato (`public/historia/retratos/<retrato>.webp`), el mismo de la Historia. */
  readonly portrait: string;
  /** Cómo se lo nombra en la guía: "Vesk", "Madre Musgo". */
  readonly shortName: string;
  /**
   * La bienvenida, una línea por toque: quién es, qué es el Crisol y la meta (la última dice
   * siempre cómo se gana).
   */
  readonly intro: readonly [string, string, string];
  readonly lessons: Readonly<Record<TutorialLesson, LessonLines>>;
  /** Al cumplir un paso jugando, una de cada dos veces. */
  readonly cheers: readonly string[];
  /** Antes de la pista, cuando llevas rato trabado. */
  readonly stuck: string;
  /** En el examen, tu primera partida de verdad: lo que dice en cada momento nuevo. */
  readonly exam: ExamLines;
  /** El recorrido del campamento (el menú) tras ganar el examen: cómo lo abre y cómo lo cierra. */
  readonly tour: { readonly intro: string; readonly end: string };
}

/** Lo que el maestro dice durante el examen, la primera vez que pasa cada cosa. */
export interface ExamLines {
  /** Al empezar: tres rondas, gana dos. */
  readonly start: string;
  /** La primera vez que eliges un Glifo entre rondas. */
  readonly glyph: string;
  /** Cuando empieza la muerte súbita. */
  readonly sudden: string;
  /** Si perdiste el examen: se repite sin castigo. */
  readonly retry: string;
}

const TUTORIALS: Readonly<Record<ElementId, Omit<MasterTutorial, 'portrait'>>> = {
  brasa: {
    shortName: 'Vesk',
    intro: [
      'Soy Vesk, maestra de Cenizal. No repito las cosas: mira bien.',
      'El Crisol llama a las aldeas. Vas a pelear en él por la nuestra.',
      'Deja al rival sin vida y ganas la ronda. Gana 2 rondas y el duelo es tuyo.',
    ],
    lessons: {
      moverse: {
        open: 'Primero, camina. Un mago quieto es un mago quemado.',
        close: 'Bien. Ahora no te quedes nunca quieto.',
      },
      camara: {
        open: 'Mira a tu alrededor. Después elige a quién quemar.',
        close: 'Marcado. Tus hechizos ya saben adónde ir.',
      },
      elemento: {
        open: 'Esto es Brasa. Tu fuego. Úsalo.',
        close: 'El botón se cansa. Tú no.',
      },
      tejer: {
        open: 'Un elemento solo es una chispa. Juntos, son un incendio.',
        close: 'Eso ya parece magia. Casi.',
      },
      triada: {
        open: 'Nadie recuerda todas las recetas. Para eso está tu tríada.',
        close: 'Léela cuando dudes. Dudar es lo que mata.',
      },
      esquivar: {
        open: 'Ahora te atacan. Si te pegan, es culpa tuya.',
        close: 'Esquivaste. Que no se te suba.',
      },
      apuntar: {
        open: 'El rival no siempre está donde lo marcaste. Apunta tú.',
        close: 'Sabes apuntar. Ahora pega.',
      },
      combos: {
        open: 'Dos hechizos que se ayudan pegan más que dos sueltos.',
        close: 'Ese combo es de Cenizal. Ahora es tuyo. Cuídalo.',
      },
      examen: {
        open: 'Basta de muñecos. Un aprendiz de verdad, que esquiva y pega.',
        close: 'Ganaste. No esperes que te felicite dos veces.',
      },
    },
    cheers: ['Bien.', 'Eso.', 'Más rápido la próxima.'],
    stuck: '¿Todavía? Mira bien:',
    exam: {
      start: 'Tres rondas. Gana dos. Y no lo dejes respirar.',
      glyph: 'Un Glifo te dura toda la partida. Elige uno que te haga arder.',
      sudden: 'La zona se cierra y quema. Pelea o quémate.',
      retry: 'Perdiste. Bien: ahora sabes cuánto pesa. Otra vez.',
    },
    tour: {
      intro: 'Este es el campamento. Te muestro dónde está todo. Una vez.',
      end: 'Ya sabes lo que hay. Ahora entra al Crisol y gana.',
    },
  },
  tormenta: {
    shortName: 'Iskel',
    intro: [
      'Soy el hermano Iskel, de Velgar. Si me buscas, ya me fui.',
      'El Crisol llama a las aldeas. Te tocó ir por la nuestra. Felicidades.',
      'Deja al rival sin vida y ganas la ronda. Gana 2 rondas y el duelo es tuyo.',
    ],
    lessons: {
      moverse: {
        open: 'Lo más importante primero: moverse. Lo demás es adorno.',
        close: '¡Eso! Ya eres medio tormenta.',
      },
      camara: {
        open: 'Mira hacia todos lados. El rival nunca está donde crees.',
        close: 'Marcado. Ahora tus hechizos lo persiguen por ti.',
      },
      elemento: {
        open: 'Tormenta: el viento que nadie atrapa. Pruébalo.',
        close: 'Se cansó el botón. Tú sigue moviéndote.',
      },
      tejer: {
        open: 'Un elemento es una nota. Dos o tres, una canción.',
        close: 'Ja. Ya suenas a Velgar.',
      },
      triada: {
        open: 'Yo tampoco me acuerdo de las recetas. Por eso las llevo escritas.',
        close: '¿Ves? Memoria de papel. Nunca falla.',
      },
      esquivar: {
        open: 'Ahora el muñeco devuelve. Lo bueno: tú te mueves y él no.',
        close: 'Ni te tocó. Así me gusta.',
      },
      apuntar: {
        open: 'A veces conviene lanzar adonde el rival va a estar.',
        close: 'Bien apuntado. El viento te hace caso.',
      },
      combos: {
        open: 'Dos hechizos seguidos que se ayudan: eso es un combo.',
        close: 'Ese es el combo de Velgar. Úsalo con cariño.',
      },
      examen: {
        open: 'Se acabaron los muñecos. Este aprendiz se mueve casi como tú.',
        close: '¡Ganaste! Yo sabía. Bueno, casi.',
      },
    },
    cheers: ['¡Eso!', 'Ja, bien.', 'Rápido. Me gusta.'],
    stuck: 'Tranquilo, a todos nos pasa. Mira:',
    exam: {
      start: 'Tres rondas, gana dos. Muévete y que no te alcance.',
      glyph: 'Elige un Glifo. Te acompaña toda la partida, como yo.',
      sudden: 'El círculo se cierra y quema. Ve al centro, rápido.',
      retry: 'Perdiste, ¿y qué? Nadie se queda quieto. Revancha.',
    },
    tour: {
      intro: 'Bienvenido al campamento. Un paseo rápido, que me aburro.',
      end: 'Eso es todo. El Crisol te espera. Yo ya me fui.',
    },
  },
  marea: {
    shortName: 'Dorn',
    intro: [
      'Soy Dorn. Guardo los nombres de Hondamar, también los de quienes cayeron.',
      'El Crisol llama a las aldeas. Ya escribí tu nombre entre quienes van.',
      'Deja al rival sin vida y ganas la ronda. Gana 2 rondas y el duelo es tuyo.',
    ],
    lessons: {
      moverse: {
        open: 'El agua nunca se queda quieta. Tú tampoco.',
        close: 'Bien. Así se avanza, como la marea.',
      },
      camara: {
        open: 'Antes de golpear, mira. Después elige.',
        close: 'Lo marcaste. El agua ya conoce su cauce.',
      },
      elemento: {
        open: 'Esto es Marea. Fría y paciente, como nuestra costa.',
        close: 'El botón descansa. El mar también tiene sus pausas.',
      },
      tejer: {
        open: 'El orden importa al tejer. También al recordar.',
        close: 'Lo anoto: ya sabes tejer.',
      },
      triada: {
        open: 'Yo escribo para no olvidar. Tu tríada hace lo mismo por ti.',
        close: 'Ahí está, escrito. Nunca lo vas a perder.',
      },
      esquivar: {
        open: 'Ahora el muñeco ataca. No quiero escribir tu nombre tan pronto.',
        close: 'Sigues en pie. Bien.',
      },
      apuntar: {
        open: 'El agua llega adonde la mandas. Mándala.',
        close: 'Justo donde querías. Bien.',
      },
      combos: {
        open: 'Dos hechizos que se ayudan valen más que dos solos.',
        close: 'Ese combo es de Hondamar. Ya es parte de tu nombre.',
      },
      examen: {
        open: 'Ahora un aprendiz de verdad. También tiene un nombre que defender.',
        close: 'Anotado: ganaste tu primer duelo.',
      },
    },
    cheers: ['Bien.', 'Anotado.', 'Así.'],
    stuck: 'Con calma. Mira otra vez:',
    exam: {
      start: 'Tres rondas. Gana dos. Lee cada cosa que teje.',
      glyph: 'Elige un Glifo. Dura hasta el final de la partida.',
      sudden: 'La zona se cierra y quema. El que espere afuera, cae.',
      retry: 'Lo anoto como lección, no como derrota. Otra vez.',
    },
    tour: {
      intro: 'Este es el campamento. Recuerda dónde está cada cosa.',
      end: 'Ya lo sabes todo. Ve, y vuelve con tu nombre.',
    },
  },
  raiz: {
    shortName: 'Madre Musgo',
    intro: [
      'Soy Madre Musgo, de Anvel. Siéntate, mijo, que te voy a enseñar.',
      'El Crisol llama a las aldeas, y esta vez te toca ir por nosotros.',
      'Deja al rival sin vida y ganas la ronda. Gana 2 rondas y el duelo es tuyo.',
    ],
    lessons: {
      moverse: {
        open: 'Primero los pies, mijo. Camina un poco.',
        close: 'Muy bien. Ya caminas como grande.',
      },
      camara: {
        open: 'Mira bien a tu alrededor antes de pelear.',
        close: 'Eso, lo marcaste. Ahora no se te escapa.',
      },
      elemento: {
        open: 'Esto es Raíz, mijo. Te cura y te sostiene.',
        close: 'El botón se cansa, como todos. Déjalo descansar.',
      },
      tejer: {
        open: 'Lo que crece junto es más fuerte. Junta elementos.',
        close: '¡Mira lo que hiciste! Qué orgullo.',
      },
      triada: {
        open: 'Yo anoto las recetas en la cocina. Tú las llevas aquí.',
        close: '¿Ves qué fácil? Nunca vas a cocinar a ciegas.',
      },
      esquivar: {
        open: 'Ahora el muñeco te ataca. Muévete, que no quiero curarte.',
        close: 'Ni un rasguño. Así me gusta.',
      },
      apuntar: {
        open: 'A veces hay que poner las cosas justo donde van.',
        close: 'Justo ahí. Qué buena mano.',
      },
      combos: {
        open: 'Dos hechizos que se ayudan, como hermanos. Eso es un combo.',
        close: 'Ese combo es de Anvel. Ahora es tuyo, mijo.',
      },
      examen: {
        open: 'Ahora un aprendiz de verdad. Cuidado, pero sin miedo.',
        close: '¡Ganaste! Ven, que te doy un abrazo.',
      },
    },
    cheers: ['Muy bien, mijo.', 'Eso es.', '¡Bien!'],
    stuck: 'No te apures, mijo. Mira:',
    exam: {
      start: 'Tres rondas, mijo. Gana dos y te hago un queque.',
      glyph: 'Elige un Glifo. Te dura toda la partida, escoge con calma.',
      sudden: 'La zona se cierra y quema, mijo. No te quedes en el borde.',
      retry: 'No pasa nada, mijo. Se aprende cayendo. Otra vez.',
    },
    tour: {
      intro: 'Este es el campamento, mijo. Te muestro la casa.',
      end: 'Ya conoces la casa. Ahora ve, y abrígate.',
    },
  },
  umbra: {
    shortName: 'El Velado',
    intro: [
      'No necesitas mi nombre. Soy quien te enseña en Ossel.',
      'El Crisol llama a las aldeas. Irás por la nuestra. Ya lo sabía.',
      'Deja al rival sin vida y ganas la ronda. Gana 2 rondas y el duelo es tuyo.',
    ],
    lessons: {
      moverse: {
        open: 'Primero, muévete. Una sombra quieta es solo una mancha.',
        close: 'Bien. Casi no se oyeron tus pasos.',
      },
      camara: {
        open: 'Observa. Quien mira primero, gana.',
        close: 'Marcado. Él todavía no lo sabe.',
      },
      elemento: {
        open: 'Esto es Umbra. Lo que no se ve, no se esquiva.',
        close: 'El botón descansa. Usa ese rato para pensar.',
      },
      tejer: {
        open: 'El rival ve lo que tejes. Que vea poco.',
        close: 'Bien. Casi nadie lo vio venir.',
      },
      triada: {
        open: 'Tus recetas, a la vista solo para ti. Nadie más las ve.',
        close: 'Ya sabes leerla. Que no te vean dudar.',
      },
      esquivar: {
        open: 'Ahora te atacan. Lo que teje sobre su cabeza te avisa.',
        close: 'No te tocó. Ni lo notó.',
      },
      apuntar: {
        open: 'No siempre hay que ir directo. A veces el lado es mejor.',
        close: 'Exacto donde querías. Interesante.',
      },
      combos: {
        open: 'Dos hechizos que se ayudan. Uno abre, el otro cierra.',
        close: 'Ese combo es de Ossel. No lo muestres mucho.',
      },
      examen: {
        open: 'Ahora un aprendiz de verdad. Él también te observa.',
        close: 'Ganaste. Lo vi todo. Él no vio nada.',
      },
    },
    cheers: ['Bien.', 'Silencioso. Bien.', 'Interesante.'],
    stuck: 'Te observo. Mira otra vez:',
    exam: {
      start: 'Tres rondas. Gana dos. Que no sepa qué viene.',
      glyph: 'Elige un Glifo. Te dura toda la partida. Nadie sabrá cuál.',
      sudden: 'La zona se cierra y quema. Ahora no hay dónde esconderse.',
      retry: 'Perdiste. Él cree que ya te conoce. Demuéstrale que no.',
    },
    tour: {
      intro: 'El campamento. Te muestro lo que todos ven. Lo demás, después.',
      end: 'Eso es lo que hay a la vista. Ve al Crisol.',
    },
  },
};

/** El tutorial en la voz del maestro de un Linaje. */
export function masterTutorial(element: ElementId): MasterTutorial {
  return { ...TUTORIALS[element], portrait: MASTER_STORIES[element].portrait };
}
