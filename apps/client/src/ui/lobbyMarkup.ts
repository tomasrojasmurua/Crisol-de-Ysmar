import type { PlayerInfo } from '@crisol/protocol';
import { ROOM_CODE_LENGTH } from '@crisol/protocol';
import { el } from './dom';
import { MENU_ICONS } from './menuIcons';

/**
 * La sala con amigos, con el mismo lenguaje del menú: texto suelto sobre el campamento, sin
 * cuadros. A la derecha de tu mago, el título; al elegir, "Crear sala" (la única placa) y el código
 * de un amigo; en la sala, el código para dictar, quiénes están y los ajustes. Abajo a la
 * izquierda, donde el menú tiene Perfil y Vestidor, van Volver, Salir y el Grimorio.
 */
export const LOBBY_HTML = `
  <div class="lobby-main">
    <h2 class="lobby-title" data-title-art>Con amigos</h2>
    <div class="lobby-choose">
      <p class="lobby-hint">Crea una sala e invita a tus amigos. El modo, el tiempo y las rondas se eligen adentro, a la vista de todos.</p>
      <button type="button" class="primary lobby-create"><span>Crear sala</span></button>
      <p class="lobby-or"><span>o entra con el código de un amigo</span></p>
      <div class="lobby-join">
        <input class="lobby-code-input" maxlength="${ROOM_CODE_LENGTH}" autocapitalize="characters"
          autocomplete="off" spellcheck="false" placeholder="CÓDIGO" aria-label="Código de la sala" />
        <button type="button" class="menu-entry lobby-join-button"><span>Unirme</span></button>
      </div>
      <p class="lobby-error" hidden></p>
    </div>
    <div class="lobby-waiting" hidden>
      <div class="lobby-invite">
        <div class="lobby-code-box">
          <p class="lobby-code-label">Código de sala</p>
          <p class="lobby-code"></p>
          <div class="lobby-invite-buttons">
            <a class="lobby-invite-link lobby-share" target="_blank" rel="noopener">${MENU_ICONS.friend}<span>WhatsApp</span></a>
            <button type="button" class="lobby-invite-link lobby-copy" aria-label="Copiar enlace">${MENU_ICONS.copy}<span class="lobby-copy-text">Copiar enlace</span></button>
          </div>
        </div>
        <p class="lobby-mode"></p>
        <ul class="lobby-roster"></ul>
      </div>
      <div class="lobby-people">
        <div class="lobby-settings"></div>
        <p class="lobby-status">Conectando…</p>
        <button type="button" class="primary lobby-begin" hidden><span>Empezar</span></button>
      </div>
    </div>
  </div>
  <nav class="lobby-links" aria-label="Sala">
    <button type="button" class="menu-link lobby-cancel">Volver</button>
    <button type="button" class="menu-link lobby-leave" aria-label="Salir de la sala">Salir</button>
    <button type="button" class="menu-link lobby-grimoire">Grimorio</button>
  </nav>`;

/** Una línea de la lista de la sala: el nudo (del color del equipo), el nombre y quién es. */
export function playerItem(
  player: PlayerInfo,
  me: number,
  hostId: number,
  teams: boolean,
): HTMLElement {
  const item = el('li', `lobby-player${player.id === me ? ' me' : ''}`);
  const tag = teams ? `Equipo ${player.team + 1}` : '';
  item.append(
    el('span', 'lobby-player-name', `${player.name}${player.id === me ? ' (tú)' : ''}`),
    el(
      'span',
      'lobby-player-tag',
      [tag, player.id === hostId ? 'Anfitrión' : '', player.connected ? '' : 'reconectando…']
        .filter(Boolean)
        .join(' · '),
    ),
  );
  item.classList.toggle('away', !player.connected);
  if (teams) item.dataset.team = String(player.team);
  return item;
}
