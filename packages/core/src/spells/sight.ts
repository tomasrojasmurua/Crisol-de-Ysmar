import { lineBlocked } from '../match/obstacles';
import type { MatchState } from '../match/state';
import { add, distanceToSegment, scale, segmentsCross, type Vec2 } from '../math/vec2';
import type { GameRules } from '../rules';

/**
 * Los muros son muros (regla 7 del combate): un muro de hechizo corta la línea igual que un
 * árbol. Así los hechizos instantáneos (Rayo en cadena, Drenaje, Intercambio…) no pasan a través
 * y una explosión no alcanza a quien está detrás. El Muro de hielo solo tapa a los rivales de
 * quien lo levantó; la Muralla de raíces, a todos.
 */
export function wallBetween(state: MatchState, a: Vec2, b: Vec2, team: number): boolean {
  for (const wall of state.spells) {
    if (wall.kind !== 'wall' || wall.ticksLeft <= 0) continue;
    if (!wall.solid && wall.team === team) continue;
    const half = scale(wall.along, wall.halfLength);
    if (segmentsCross(a, b, add(wall.center, scale(half, -1)), add(wall.center, half))) {
      return true;
    }
  }
  return false;
}

/** El Humo de hoguera rival corta la línea de los hechizos instantáneos que lo cruzan. */
export function smokeBetween(state: MatchState, a: Vec2, b: Vec2, team: number): boolean {
  for (const smoke of state.spells) {
    if (smoke.kind !== 'field' || smoke.mode !== 'smoke' || smoke.team === team) continue;
    if (distanceToSegment(smoke.pos, a, b) < smoke.radius) return true;
  }
  return false;
}

/**
 * Si algo tapa la línea entre a y b para un hechizo del equipo `team`: árboles, rocas, muros o
 * el humo rival.
 */
export function sightBlocked(
  state: MatchState,
  a: Vec2,
  b: Vec2,
  team: number,
  rules: GameRules,
): boolean {
  return (
    lineBlocked(a, b, rules.map.obstacles) ||
    wallBetween(state, a, b, team) ||
    smokeBetween(state, a, b, team)
  );
}
