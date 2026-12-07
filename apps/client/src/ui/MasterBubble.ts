import { ELEMENTS, masterTutorial } from '@crisol/content';
import type { ElementId } from '@crisol/core';
import { el } from './dom';
import { masterFace } from './masterArt';

/** Cuánto queda a la vista lo que dice el maestro en una partida. */
const SHOW_MS = 4800;

/**
 * El maestro te habla en plena partida (solo en el examen del tutorial): su retrato chico, su
 * nombre y una línea, arriba al centro por unos segundos. No se toca ni tapa botones: queda
 * bajo la línea de arriba, entre tu vida y la de tu rival.
 */
export class MasterBubble {
  private readonly root: HTMLElement;
  private readonly face: HTMLImageElement;
  private readonly name: HTMLElement;
  private readonly line: HTMLElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root = el('aside', 'master-bubble');
    this.root.hidden = true;
    this.root.setAttribute('aria-live', 'polite');
    this.face = el('img', 'master-bubble-face') as HTMLImageElement;
    this.face.alt = '';
    const text = el('p', 'master-bubble-text');
    this.name = el('strong', 'master-bubble-name');
    this.line = el('span', 'master-bubble-line');
    text.append(this.name, this.line);
    this.root.append(this.face, text);
    parent.append(this.root);
  }

  /** Lo dice el maestro de este Linaje. */
  say(element: ElementId, line: string): void {
    const master = masterTutorial(element);
    const url = masterFace(master.portrait);
    if (this.face.getAttribute('src') !== url) this.face.src = url;
    this.root.style.setProperty(
      '--master',
      ELEMENTS.find((e) => e.id === element)?.color ?? '#d8bf8a',
    );
    this.name.textContent = master.shortName;
    this.line.textContent = line;
    this.root.hidden = false;
    this.root.classList.remove('in');
    void this.root.offsetWidth;
    this.root.classList.add('in');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), SHOW_MS);
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.root.hidden = true;
  }
}
