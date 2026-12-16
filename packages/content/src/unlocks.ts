import { DEFAULT_LOOK } from './appearance';

/**
 * Lo que hay que hacer para ganarse un hechicero del Vestidor. Cada meta se cuenta con lo que el
 * juego ya guarda (historial, Grimorio, combos, Historia), salvo las victorias contra la IA
 * Maestro, que se anotan aparte.
 */
export type UnlockGoal =
  /** El de partida: lo tiene todo el mundo. */
  | { readonly kind: 'start' }
  /** Terminar el tutorial de tu linaje (el examen con tu maestro). */
  | { readonly kind: 'tutorial' }
  | { readonly kind: 'wins'; readonly count: number }
  /** Hechizos del Grimorio, de cualquier tamaño. */
  | { readonly kind: 'spells'; readonly count: number }
  /** Grandes hechizos (de tres elementos) del Grimorio. */
  | { readonly kind: 'greatSpells'; readonly count: number }
  | { readonly kind: 'combos'; readonly count: number }
  /** Bestias rematadas, sumando todas las partidas. */
  | { readonly kind: 'beasts'; readonly count: number }
  /** Partidas terminadas en red (con amigos o Partida rápida). */
  | { readonly kind: 'online'; readonly count: number }
  /** Terminar ese acto de la Historia. */
  | { readonly kind: 'storyAct'; readonly act: number }
  /** Victorias seguidas (cuenta la mejor racha). */
  | { readonly kind: 'streak'; readonly count: number }
  /** Reacciones entre estados provocadas, sumando todas las partidas. */
  | { readonly kind: 'reactions'; readonly count: number }
  /** Partidas ganadas contra la IA Maestro. */
  | { readonly kind: 'masterWins'; readonly count: number };

export interface OutfitUnlock {
  /** El hechicero (ver `OUTFITS`). */
  readonly outfit: string;
  readonly goal: UnlockGoal;
}

/**
 * Qué abre cada hechicero, de lo más fácil a lo más difícil. Los primeros salen en la primera
 * sesión, los del medio en una semana de jugar con amigos y los últimos cuestan de verdad. Cada
 * meta va con su hechicero (el Micelio con las bestias, la Polilla con los combos que se
 * encienden) y no todas piden ganar, para que quien pierde más también se lleve algo.
 */
export const OUTFIT_UNLOCKS: readonly OutfitUnlock[] = [
  { outfit: DEFAULT_LOOK.outfit, goal: { kind: 'start' } },
  { outfit: 'chaman-3d', goal: { kind: 'tutorial' } },
  { outfit: 'brasas', goal: { kind: 'wins', count: 1 } },
  { outfit: 'herrero', goal: { kind: 'wins', count: 10 } },
  { outfit: 'sapo', goal: { kind: 'spells', count: 25 } },
  { outfit: 'micelio', goal: { kind: 'beasts', count: 20 } },
  { outfit: 'polilla', goal: { kind: 'combos', count: 10 } },
  { outfit: 'lagarto', goal: { kind: 'online', count: 10 } },
  { outfit: 'sombrero', goal: { kind: 'combos', count: 30 } },
  { outfit: 'cuervo', goal: { kind: 'online', count: 30 } },
  { outfit: 'farolero', goal: { kind: 'storyAct', act: 1 } },
  { outfit: 'archivista', goal: { kind: 'spells', count: 60 } },
  { outfit: 'anciano', goal: { kind: 'storyAct', act: 2 } },
  { outfit: 'elfa', goal: { kind: 'streak', count: 3 } },
  { outfit: 'abisal', goal: { kind: 'reactions', count: 30 } },
  { outfit: 'profeta', goal: { kind: 'greatSpells', count: 20 } },
  { outfit: 'estelar', goal: { kind: 'masterWins', count: 1 } },
];
