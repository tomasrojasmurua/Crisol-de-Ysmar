import { type LoadingTip, type StoryFight, tipsFor } from '@crisol/content';
import type { GameMode } from '@crisol/core';
import type { WizardBadge } from '../ui/Hud';
import { modeLabel } from '../ui/lobbySettings';
import type { LoadingInfo, LoadingSeat } from '../ui/MatchLoading';

/** Cómo se llama cada mapa en la pantalla de carga. */
const PLACE_NAMES: Readonly<Record<LoadingInfo['map'], string>> = {
  plaza: 'La plaza del Crisol',
  jungle: 'La jungla del Crisol',
};

/** De dónde viene la partida: contra la IA, la Historia o una sala en red. */
export type LoadingOrigin =
  | { readonly kind: 'ai' }
  | { readonly kind: 'story'; readonly fight: StoryFight }
  | { readonly kind: 'room'; readonly quick: boolean };

export interface LoadingCast {
  readonly mode: GameMode;
  readonly map: LoadingInfo['map'];
  readonly playerId: number;
  readonly wizards: readonly { readonly id: number; readonly team: number }[];
  readonly badges: ReadonlyMap<number, WizardBadge>;
  readonly omen: { readonly name: string; readonly description: string } | null;
  readonly origin: LoadingOrigin;
}

/** Lo que muestra la pantalla de carga de esa partida (el consejo se elige con `random`). */
export function loadingInfo(cast: LoadingCast, tip: string): LoadingInfo {
  const place = PLACE_NAMES[cast.map];
  const { origin } = cast;
  const kicker =
    origin.kind === 'story'
      ? `Historia · Combate ${origin.fight.number} · ${place}`
      : origin.kind === 'room'
        ? `${origin.quick ? 'Partida rápida' : 'Con amigos'} · ${modeLabel(cast.mode)}`
        : modeLabel(cast.mode);
  return {
    kicker,
    place: origin.kind === 'story' ? origin.fight.title : place,
    map: cast.map,
    sides: sidesOf(cast),
    omen: cast.omen,
    tip,
  };
}

/** Los bandos: el tuyo primero y tú al frente de él; los demás en el orden de la partida. */
function sidesOf(cast: LoadingCast): LoadingSeat[][] {
  const me = cast.wizards.find((w) => w.id === cast.playerId);
  const teams = new Map<number, LoadingSeat[]>();
  if (me) teams.set(me.team, []);
  const ordered = me ? [me, ...cast.wizards.filter((w) => w !== me)] : cast.wizards;
  for (const wizard of ordered) {
    const badge = cast.badges.get(wizard.id);
    const side = teams.get(wizard.team) ?? [];
    side.push({
      name: badge?.name ?? 'Hechicero',
      color: badge?.color ?? '#e8d7a8',
      me: wizard.id === cast.playerId,
    });
    teams.set(wizard.team, side);
  }
  return [...teams.values()];
}

/**
 * Elige un consejo que sirva en ese mapa, sin repetir el anterior (`last`, su texto). `random`
 * da un número entre 0 y 1.
 */
export function pickTip(jungle: boolean, last: string, random: () => number): string {
  const tips: readonly LoadingTip[] = tipsFor(jungle);
  const fresh = tips.filter((tip) => tip.text !== last);
  const pool = fresh.length > 0 ? fresh : tips;
  return pool[Math.floor(random() * pool.length)]?.text ?? '';
}
