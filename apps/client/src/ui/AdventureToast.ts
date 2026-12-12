import { el } from './dom';

/** Cuánto se queda a la vista. */
const SHOW_MS = 2600;

/**
 * Un aviso breve arriba al centro, en una zona de la aventura: el nombre del lugar al llegar, o
 * lo que entró al diario, con su imagen. No tapa los botones (que van en las esquinas de abajo)
 * y no se toca: se va solo.
 */
export class AdventureToast {
  private readonly root: HTMLElement;
  private readonly image: HTMLImageElement;
  private readonly text: HTMLElement;
  private timer = 0;
  private queue: { readonly text: string; readonly image?: string }[] = [];

  constructor(parent: HTMLElement) {
    this.root = el('div', 'adventure-toast');
    this.root.hidden = true;
    this.image = el('img', 'adventure-toast-image');
    this.image.alt = '';
    this.text = el('span', 'adventure-toast-text');
    this.root.append(this.image, this.text);
    parent.append(this.root);
  }

  /** El nombre de un lugar, o una cosa del diario con su imagen (`/historia/objetos/`). */
  show(text: string, image?: string): void {
    this.queue.push(image ? { text, image } : { text });
    if (this.root.hidden) this.next();
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.queue = [];
    this.root.hidden = true;
  }

  private next(): void {
    const item = this.queue.shift();
    if (!item) {
      this.root.hidden = true;
      return;
    }
    this.text.textContent = item.text;
    this.image.hidden = !item.image;
    if (item.image) this.image.src = `/historia/objetos/${item.image}.webp`;
    this.root.hidden = false;
    this.root.classList.remove('shown');
    void this.root.offsetWidth;
    this.root.classList.add('shown');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.next(), SHOW_MS);
  }
}
