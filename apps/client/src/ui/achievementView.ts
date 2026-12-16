import { TIERS } from '@crisol/content';
import { type AchievementState, nextLine } from '../game/Achievements';
import { el } from './dom';

/**
 * La insignia de un nivel: un escudo de seis lados con una gema al centro, del metal del nivel.
 * Mismo trazo que los íconos del HUD (caja de 32, trazo 2.5, puntas redondas). Sin nivel, el
 * contorno apagado.
 */
export function tierMedal(tier: number, className = 'tier-medal'): HTMLElement {
  const medal = el('span', className);
  const data = TIERS[tier];
  medal.classList.toggle('locked', !data);
  if (data) {
    medal.style.setProperty('--tier', data.color);
    medal.title = data.name;
  }
  medal.setAttribute('aria-hidden', 'true');
  medal.innerHTML = `<svg viewBox="0 0 32 32"><path class="tier-rim" d="M16 3 27 9.5v13L16 29 5 22.5v-13Z"/>${
    data ? '<path class="tier-gem" d="M16 10l5 6-5 6-5-6Z"/>' : ''
  }</svg>`;
  return medal;
}

/** El nombre del nivel alcanzado ("Bronce"), o "Sin nivel". */
export const tierName = (tier: number): string => TIERS[tier]?.name ?? 'Sin nivel';

/** Una fila del resultado: el logro que avanzó, con su insignia y lo que falta. */
export function progressItem(state: AchievementState, rose: boolean): HTMLElement {
  const item = el('li', 'result-progress');
  item.classList.toggle('rose', rose);
  const text = el('span', 'result-progress-text');
  text.append(
    el('strong', '', state.achievement.name),
    el('span', '', rose ? `¡Subió a ${tierName(state.tier)}!` : nextLine(state)),
  );
  item.append(tierMedal(state.tier), text);
  return item;
}
