import { el } from './dom';

/**
 * Cuando el celular le quita el dibujo a la página y no lo devuelve (Safari en iPhone, sin
 * memoria gráfica): la partida sigue y se oye, pero la arena queda negra. Este aviso lo explica
 * y ofrece recargar; en línea, al recargar vuelves a tu sala (ver `roomToRejoin`).
 */
export class LostDrawing {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = el('section', 'lost-drawing');
    this.root.hidden = true;
    this.root.setAttribute('role', 'alertdialog');
    this.root.setAttribute('aria-label', 'Se perdió la imagen');
    const card = el('div', 'lost-drawing-card');
    const title = el('h2', 'lost-drawing-title', 'Se perdió la imagen');
    const text = el(
      'p',
      'lost-drawing-text',
      'Tu celular se quedó sin memoria para dibujar la arena. Recarga para volver a verla: en una sala con amigos, vuelves a la misma partida.',
    );
    const reload = el('button', 'primary lost-drawing-reload') as HTMLButtonElement;
    reload.type = 'button';
    reload.append(el('span', '', 'Recargar'));
    reload.addEventListener('click', () => location.reload());
    card.append(title, text, reload);
    this.root.append(card);
    parent.append(this.root);
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }
}
