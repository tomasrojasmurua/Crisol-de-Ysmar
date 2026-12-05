/**
 * Los ajustes de la sala con amigos: cada uno es una fila de texto con su desplegable. Solo quien
 * creó la sala los cambia; los demás los ven igual.
 */
import { BOT_LEVEL_NAMES } from '@crisol/content';
import { BOT_LEVELS, type GameMode, playerCount } from '@crisol/core';
import {
  BEST_OF,
  livesAllowed,
  ROOM_MODES,
  ROUND_MINUTES,
  type RoomSettings,
  sameMode,
} from '@crisol/protocol';

/** Cómo se llama un modo en la sala de espera. */
export function modeLabel(mode: GameMode): string {
  switch (mode.kind) {
    case 'duel':
      return 'Duelo 1 contra 1';
    case 'teams':
      return `${mode.size} contra ${mode.size}`;
    case 'ffa':
      return 'Todos contra todos';
  }
}

/** Nombre corto de un modo, para los botones de la sala. */
function modeChip(mode: GameMode): string {
  switch (mode.kind) {
    case 'duel':
      return '1 vs 1';
    case 'teams':
      return `${mode.size} vs ${mode.size}`;
    case 'ffa':
      return `Libre de ${mode.players}`;
  }
}

/** Un ajuste de la sala: su título y sus alternativas, que van en un desplegable. */
export interface SettingRow {
  readonly title: string;
  readonly options: readonly {
    readonly label: string;
    readonly pick: (s: RoomSettings) => RoomSettings;
    readonly chosen: (s: RoomSettings) => boolean;
    /** Si no se puede elegir con la gente que ya está (un modo con menos puestos). */
    readonly fits?: (people: number) => boolean;
  }[];
  /** Si el ajuste se muestra con estos ajustes y esta gente (las Vidas no salen en el 1v1). */
  readonly shown?: (s: RoomSettings, people: number) => boolean;
}

export const SETTING_ROWS: readonly SettingRow[] = [
  {
    // Un solo desplegable para todos los modos: el todos contra todos ya dice cuántos magos.
    title: 'Modo',
    options: ROOM_MODES.map((mode) => ({
      label: modeChip(mode),
      pick: (s: RoomSettings) => ({ ...s, mode, lives: s.lives && livesAllowed(mode) }),
      chosen: (s: RoomSettings) => sameMode(s.mode, mode),
      fits: (people: number) => playerCount(mode) >= people,
    })),
  },
  {
    title: 'La zona se cierra en',
    options: ROUND_MINUTES.map((minutes) => ({
      label: `${minutes} min`,
      pick: (s) => ({ ...s, minutes }),
      chosen: (s) => s.minutes === minutes,
    })),
  },
  {
    title: 'Rondas',
    options: BEST_OF.map((bestOf) => ({
      label: bestOf === 1 ? 'A 1' : `Mejor de ${bestOf}`,
      pick: (s) => ({ ...s, bestOf }),
      chosen: (s) => s.bestOf === bestOf,
    })),
  },
  {
    title: 'Glifos',
    options: [true, false].map((glyphs) => ({
      label: glyphs ? 'Sí' : 'No',
      pick: (s) => ({ ...s, glyphs }),
      chosen: (s) => s.glyphs === glyphs,
    })),
  },
  {
    title: 'Presagio',
    options: [true, false].map((omen) => ({
      label: omen ? 'Sí' : 'No',
      pick: (s) => ({ ...s, omen }),
      chosen: (s) => s.omen === omen,
    })),
  },
  {
    title: 'Al caer',
    options: [false, true].map((lives) => ({
      label: lives ? '3 vidas' : 'Fuera',
      pick: (s) => ({ ...s, lives }),
      chosen: (s) => s.lives === lives,
    })),
    shown: (s) => livesAllowed(s.mode),
  },
  {
    title: 'IA en puestos libres',
    options: BOT_LEVELS.map((botLevel) => ({
      label: BOT_LEVEL_NAMES[botLevel],
      pick: (s) => ({ ...s, botLevel }),
      chosen: (s) => s.botLevel === botLevel,
    })),
    // Con la sala llena no hay puestos para la IA: la fila sobra.
    shown: (s, people) => playerCount(s.mode) > people,
  },
];
