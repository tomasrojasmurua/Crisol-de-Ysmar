import type { BotLevel, BotProfile } from '@crisol/core';
import { BOT_CHAINS } from './botChains';
import { BOT_COMBOS } from './botCombos';
import { BOT_STYLES } from './botStyles';

// Maestro: nuestra mejor IA. Rápido, certero, casi siempre esquiva y se corre al ver un Gran
// hechizo; prueba sus 4 mejores opciones (2 veces cada una) y sabe las seguidillas del Grimorio.
// Las otras dificultades son este mismo cerebro con desventajas (ver `handicapped`).
const MASTER: BotProfile = {
  reactionTicks: [8, 18],
  aimError: 0.06,
  preferredDistance: 7.5,
  dodgeProjectiles: 0.9,
  dodgeStrikes: 0.95,
  readWeave: 0.85,
  repeatPenalty: 0.3,
  improvise: 0.04,
  memoryTicks: 150,
  // Un toque cada 0,1 s y 0,17 s para reaccionar: lo mejor que hace una persona.
  tapTicks: 3,
  dodgeDelayTicks: 5,
  patience: 0.8,
  // Prueba sus 4 mejores opciones: así gana por pensar mejor, no por tocar más rápido.
  lookahead: 4,
  combos: BOT_COMBOS,
  // Cada partida juega con un estilo (fuego, sombra, Grandes…), se cansa un poco de lo que ya
  // usó, de sus pruebas una es sorpresa, y esquiva mejor lo que le repites.
  styles: BOT_STYLES,
  wear: 0.9,
  explore: 1,
  readHabits: 0.08,
  // Sabe preparar las seguidillas del Grimorio: prueba abrir una y rematarla.
  chains: BOT_CHAINS,
  // Prueba cada opción 2 veces y compara el promedio: menos engañado por un esquive con suerte.
  // Le gana 56% al Maestro de una prueba (1.200 duelos); cuesta el doble al pensar.
  samples: 2,
};

/** Lo que cambia de una dificultad a otra: sus manos y cuánto piensa, no lo que sabe. */
type Handicap = Pick<
  BotProfile,
  | 'reactionTicks'
  | 'aimError'
  | 'dodgeProjectiles'
  | 'dodgeStrikes'
  | 'readWeave'
  | 'tapTicks'
  | 'dodgeDelayTicks'
  | 'memoryTicks'
  | 'readHabits'
  | 'samples'
  | 'lookahead'
  | 'improvise'
> &
  Partial<Pick<BotProfile, 'repeatPenalty' | 'patience' | 'preferredDistance' | 'chains'>>;

/** El Maestro con desventajas: reacciona más lento, apunta y esquiva peor y piensa menos. */
function handicapped(handicap: Handicap): BotProfile {
  return { ...MASTER, ...handicap };
}

// Iniciado: el rival de quien recién aprende. Piensa lento, apunta con error, esquiva poco, no
// lee los Grandes hechizos y no prueba opciones antes de lanzar. Es también el rival suave del
// Entrenamiento, la Historia y la aventura.
const NOVICE: BotProfile = {
  reactionTicks: [28, 52],
  aimError: 0.3,
  preferredDistance: 7,
  dodgeProjectiles: 0.25,
  dodgeStrikes: 0.3,
  readWeave: 0,
  repeatPenalty: 0.7,
  improvise: 0.25,
  memoryTicks: 30,
  // Toca un elemento cada 0,2 s y tarda 0,4 s en reaccionar a lo que viene.
  tapTicks: 6,
  dodgeDelayTicks: 12,
  patience: 0.3,
  // También juega con un estilo, para que cada partida se sienta distinta.
  styles: BOT_STYLES,
};

/**
 * Las cinco dificultades del menú y la sala, de la más suave a la más fuerte. Juegan con las
 * mismas reglas que una persona; desde el Aprendiz, con el cerebro del Maestro. Cambia qué tan
 * rápido reaccionan, qué tan bien apuntan, cuánto esquivan y leen al rival, y cuánto piensan antes
 * de lanzar. Escalera calibrada con `pnpm escalera` (200 duelos por cruce): cada nivel le gana
 * cerca de 3 de cada 4 al de abajo (Maestro a Duelista 74%, Duelista a Adepto 76%, Adepto a
 * Aprendiz 79%, Aprendiz a Iniciado 80%).
 */
export const BOT_PROFILES: Readonly<Record<BotLevel, BotProfile>> = {
  novice: NOVICE,
  // Aprendiz: reacciona en 0,8 a 1,5 s, esquiva un tercio, lanza sin probar opciones ni preparar
  // seguidillas y se repite más.
  apprentice: handicapped({
    reactionTicks: [24, 46],
    aimError: 0.26,
    dodgeProjectiles: 0.35,
    dodgeStrikes: 0.4,
    readWeave: 0.1,
    tapTicks: 5,
    dodgeDelayTicks: 11,
    memoryTicks: 45,
    readHabits: 0.05,
    samples: 1,
    lookahead: 1,
    improvise: 0.2,
    repeatPenalty: 0.5,
    patience: 0.5,
    preferredDistance: 7,
    // No sabe las seguidillas del Grimorio.
    chains: {},
  }),
  // Adepto: reacciona en 0,7 a 1,3 s, apunta con error, esquiva la mitad y prueba 2 opciones.
  adept: handicapped({
    reactionTicks: [20, 40],
    aimError: 0.22,
    dodgeProjectiles: 0.45,
    dodgeStrikes: 0.5,
    readWeave: 0.2,
    tapTicks: 5,
    dodgeDelayTicks: 10,
    memoryTicks: 60,
    readHabits: 0.1,
    samples: 1,
    lookahead: 2,
    improvise: 0.15,
  }),
  // Duelista: las manos de una persona atenta (un toque cada 0,13 s, 0,27 s para reaccionar) y
  // una sola prueba por opción.
  duelist: handicapped({
    reactionTicks: [14, 32],
    aimError: 0.14,
    dodgeProjectiles: 0.7,
    dodgeStrikes: 0.75,
    readWeave: 0.4,
    tapTicks: 4,
    dodgeDelayTicks: 8,
    memoryTicks: 90,
    readHabits: 0.15,
    samples: 1,
    lookahead: 4,
    improvise: 0.04,
  }),
  master: MASTER,
};

/**
 * Los rivales de quien está aprendiendo: el Entrenamiento, el examen, la Historia y la aventura.
 * Más suaves que la escalera del menú: su Aprendiz es el Iniciado y su Duelista, el de antes.
 */
export const LEARNING_BOT_PROFILES: Readonly<Record<BotLevel, BotProfile>> = {
  ...BOT_PROFILES,
  apprentice: NOVICE,
  // Duelista: el rival de siempre, sin quedarse quieto ciego y saliendo de los avisos.
  duelist: {
    reactionTicks: [14, 32],
    aimError: 0.14,
    preferredDistance: 7,
    dodgeProjectiles: 0.7,
    dodgeStrikes: 0.75,
    readWeave: 0.4,
    repeatPenalty: 0.45,
    improvise: 0.1,
    memoryTicks: 90,
    tapTicks: 4,
    dodgeDelayTicks: 8,
    patience: 0.6,
    // Antes de elegir prueba sus 2 mejores opciones jugando 1,5 s hacia adelante.
    lookahead: 2,
    combos: BOT_COMBOS,
    styles: BOT_STYLES,
    wear: 0.9,
    explore: 1,
    readHabits: 0.15,
  },
};

/**
 * Curiosidad del Maestro de pruebas (`pnpm repertorio`): con más de media vida prueba lo que
 * todavía no usó en la partida. Juega peor, pero recorre todo el repertorio y así muestra qué
 * hechizos nunca encuentran su momento. El Maestro del juego no la usa.
 */
export const EXPLORER_CURIOSITY = 20;

/** Cómo se llama cada dificultad en el menú y en la sala. */
export const BOT_LEVEL_NAMES: Readonly<Record<BotLevel, string>> = {
  novice: 'Iniciado',
  apprentice: 'Aprendiz',
  adept: 'Adepto',
  duelist: 'Duelista',
  master: 'Maestro',
};
