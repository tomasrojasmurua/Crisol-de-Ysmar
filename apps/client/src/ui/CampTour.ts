import { ELEMENTS, masterTutorial } from '@crisol/content';
import type { ElementId } from '@crisol/core';
import { el, query } from './dom';
import { masterFace } from './masterArt';

/** Un alto del recorrido: qué se ilumina del menú y qué se dice de eso. */
interface TourStop {
  /** Lo que se ilumina (un selector dentro del menú); sin él, no se ilumina nada. */
  readonly target?: string;
  readonly title: string;
  readonly text: string;
}

/** Lo que muestra el recorrido, en orden: de jugar ya a lo que se hace después. */
const STOPS: readonly TourStop[] = [
  {
    target: '.menu-center',
    title: 'Entrar al Crisol',
    text: 'Una partida contra la IA. Arriba eliges el modo (Duelo, Equipos o Todos contra todos) y abajo, qué tan difícil.',
  },
  {
    target: '.menu-quick',
    title: 'Partida rápida',
    text: 'Una partida con gente de verdad, sin esperar a nadie: los puestos libres los llena la IA.',
  },
  {
    target: '.menu-friend',
    title: 'Con amigos',
    text: 'Crea una sala y manda el enlace por WhatsApp, o entra con el código de un amigo.',
  },
  {
    target: '.menu-story',
    title: 'Historia',
    text: 'Tu viaje al Crisol, escena por escena y combate por combate.',
  },
  {
    target: '.menu-book',
    title: 'Grimorio',
    text: 'Cada hechizo que descubres queda aquí con su receta. En la cinta "Tu tríada" eliges los tres que llevas a pelear.',
  },
  {
    target: '.menu-training',
    title: 'Entrenamiento',
    text: 'El muñeco, para practicar cuando quieras. Ahí también repites cualquier lección.',
  },
  {
    target: '.menu-nameplate',
    title: 'Tu hechicero',
    text: 'Toca tu nombre para ver tu Perfil y tu código de respaldo. En Vestidor cambias tu aspecto.',
  },
];

/** Cuánto aire queda alrededor de lo que se ilumina, en píxeles. */
const SPOT_PAD = 6;

/**
 * El recorrido del campamento: tras ganar el examen del tutorial, el maestro de tu aldea muestra
 * el menú botón por botón. Lo demás se oscurece y no se toca (solo "Siguiente" responde, para que
 * nadie se pierda a medias); lo que se nombra queda iluminado en un marco dorado. La franja del
 * maestro va del lado contrario a lo iluminado, para no taparlo. Termina con "Entrar al Crisol"
 * iluminado y su frase de despedida.
 */
export class CampTour {
  private readonly root: HTMLElement;
  private readonly spot: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly face: HTMLImageElement;
  private readonly name: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly count: HTMLElement;
  private readonly next: HTMLButtonElement;
  private stops: TourStop[] = [];
  private index = 0;
  private onDone: () => void = () => {};

  constructor(
    parent: HTMLElement,
    /** Dónde buscar lo que se ilumina: el menú. */
    private readonly menuRoot: () => HTMLElement,
  ) {
    this.root = el('div', 'camp-tour');
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="camp-tour-spot" aria-hidden="true"></div>
      <section class="camp-tour-strip" role="dialog" aria-live="polite">
        <img class="camp-tour-face" alt="" />
        <div class="camp-tour-body">
          <p class="camp-tour-head"><strong class="camp-tour-name"></strong><span class="camp-tour-count"></span></p>
          <h3 class="camp-tour-title"></h3>
          <p class="camp-tour-text"></p>
        </div>
        <button type="button" class="primary camp-tour-next"><span>Siguiente</span></button>
      </section>`;
    parent.append(this.root);
    this.spot = query(this.root, '.camp-tour-spot');
    this.strip = query(this.root, '.camp-tour-strip');
    this.face = query(this.root, '.camp-tour-face');
    this.name = query(this.root, '.camp-tour-name');
    this.title = query(this.root, '.camp-tour-title');
    this.text = query(this.root, '.camp-tour-text');
    this.count = query(this.root, '.camp-tour-count');
    this.next = query(this.root, '.camp-tour-next');
    this.next.addEventListener('click', () => this.advance());
    // Si cambia el tamaño (girar el celular), el marco se vuelve a poner donde va.
    window.addEventListener('resize', () => {
      if (!this.root.hidden) this.render();
    });
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  /** Empieza el recorrido con el maestro de este Linaje; `onDone` al terminarlo. */
  start(element: ElementId, onDone: () => void): void {
    const master = masterTutorial(element);
    this.onDone = onDone;
    this.root.style.setProperty(
      '--master',
      ELEMENTS.find((e) => e.id === element)?.color ?? '#d8bf8a',
    );
    this.face.src = masterFace(master.portrait);
    this.name.textContent = master.shortName;
    // Lo que el menú no muestra (la Historia antes de tiempo) no se nombra.
    const shown = STOPS.filter((stop) => {
      const target = stop.target ? this.menuRoot().querySelector<HTMLElement>(stop.target) : null;
      return target !== null && !target.hidden && target.getClientRects().length > 0;
    });
    this.stops = [
      { title: 'Tu campamento', text: master.tour.intro },
      ...shown,
      { target: '.menu-play', title: '¡Al Crisol!', text: master.tour.end },
    ];
    this.index = 0;
    this.root.hidden = false;
    this.render();
  }

  private advance(): void {
    this.index++;
    if (this.index >= this.stops.length) {
      this.root.hidden = true;
      this.onDone();
      return;
    }
    this.render();
  }

  private render(): void {
    const stop = this.stops[this.index];
    if (!stop) return;
    const last = this.index === this.stops.length - 1;
    this.title.textContent = stop.title;
    this.text.textContent = stop.text;
    this.count.textContent =
      this.index > 0 && !last ? `${this.index} de ${this.stops.length - 2}` : '';
    this.next.replaceChildren(el('span', '', last ? 'Entendido' : 'Siguiente'));
    this.strip.classList.remove('in');
    void this.strip.offsetWidth;
    this.strip.classList.add('in');
    const target = stop.target ? this.menuRoot().querySelector<HTMLElement>(stop.target) : null;
    const rect = target?.getBoundingClientRect();
    const host = this.root.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      // Sin nada que iluminar: todo oscuro y el maestro al centro.
      this.spot.classList.add('none');
      this.strip.dataset.side = 'center';
      this.strip.dataset.v = 'bottom';
      return;
    }
    this.spot.classList.remove('none');
    const left = rect.left - host.left - SPOT_PAD;
    const top = rect.top - host.top - SPOT_PAD;
    this.spot.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    this.spot.style.width = `${Math.round(rect.width + SPOT_PAD * 2)}px`;
    this.spot.style.height = `${Math.round(rect.height + SPOT_PAD * 2)}px`;
    // La franja va del lado contrario a lo iluminado.
    const center = rect.left + rect.width / 2 - host.left;
    this.strip.dataset.side = center > host.width / 2 ? 'left' : 'right';
    // En pantallas angostas, si abajo pisaría lo iluminado, la franja sube.
    this.strip.dataset.v = 'bottom';
    const strip = this.strip.getBoundingClientRect();
    const overlaps =
      strip.left < rect.right &&
      strip.right > rect.left &&
      strip.top < rect.bottom &&
      strip.bottom > rect.top;
    if (overlaps) this.strip.dataset.v = 'top';
  }
}
