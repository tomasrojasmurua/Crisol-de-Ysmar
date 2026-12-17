import { TIERS } from '@crisol/content';
import { type AchievementState, nextLine } from '../game/Achievements';
import { el } from './dom';

/**
 * La insignia de un nivel: un escudo de seis lados con una gema al centro, del material del nivel
 * (`public/ui/sello-<nivel>.webp`, hechos con ChatGPT). Sin nivel, el de madera en gris.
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
  const image = document.createElement('img');
  image.src = `/ui/sello-${(data ?? TIERS[0])?.id ?? 'wood'}.webp`;
  image.alt = '';
  image.decoding = 'async';
  medal.append(image);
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
