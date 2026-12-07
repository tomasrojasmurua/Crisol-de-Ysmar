import { el, query, setStyle } from './dom';

/** Un mago en la pantalla de carga: su nombre, el color de su bando y si eres tú. */
export interface LoadingSeat {
  readonly name: string;
  readonly color: string;
  readonly me: boolean;
}

/** Lo que muestra la pantalla de carga de una partida. */
export interface LoadingInfo {
  /** Arriba, en chico: el modo ("Duelo 1 contra 1", "Historia · Combate 3"). */
  readonly kicker: string;
  /** El lugar, en grande ("La plaza del Crisol"). */
  readonly place: string;
  /** Plaza o jungla: elige la ilustración de fondo. */
  readonly map: 'plaza' | 'jungle';
  /** Los bandos, el tuyo primero. En todos contra todos, uno por mago. */
  readonly sides: readonly (readonly LoadingSeat[])[];
  /** El Presagio de la partida, si hay. */
  readonly omen: { readonly name: string; readonly description: string } | null;
  readonly tip: string;
}

/**
 * La ilustración de fondo de cada mapa. Mientras no lleguen las propias (ver
 * `docs/arte/carga.md`), las dos usan la del Crisol visto desde afuera de la Historia, que ya
 * está en el celular de quien jugó la Historia.
 */
const MAP_ART: Readonly<Record<LoadingInfo['map'], string>> = {
  plaza: '/historia/escenas/03-crisol-afuera.webp',
  jungle: '/historia/escenas/03-crisol-afuera.webp',
};

/**
 * La pantalla antes de cada partida: dónde se pelea, quiénes, el Presagio y un consejo, con una
 * barra que avanza de verdad mientras bajan los hechiceros y se preparan los efectos (ver
 * `game/MatchLoader.ts`). Tapa todo, también los botones: no hay nada que tocar todavía.
 */
export class MatchLoading {
  private readonly root: HTMLElement;
  private readonly art: HTMLElement;
  private readonly kicker: HTMLElement;
  private readonly place: HTMLElement;
  private readonly sides: HTMLElement;
  private readonly omen: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly fill: HTMLElement;
  private artUrl = '';
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'match-loading');
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    this.root.innerHTML = `
      <div class="ml-art"></div>
      <div class="ml-veil"></div>
      <div class="ml-main">
        <header class="ml-head">
          <span class="ml-kicker"></span>
          <h2 class="ml-place"></h2>
        </header>
        <div class="ml-sides"></div>
        <p class="ml-omen"></p>
      </div>
      <footer class="ml-foot">
        <p class="ml-tip"></p>
        <div class="ml-bar"><div class="ml-fill"></div></div>
      </footer>`;
    this.art = query(this.root, '.ml-art');
    this.kicker = query(this.root, '.ml-kicker');
    this.place = query(this.root, '.ml-place');
    this.sides = query(this.root, '.ml-sides');
    this.omen = query(this.root, '.ml-omen');
    this.tip = query(this.root, '.ml-tip');
    this.fill = query(this.root, '.ml-fill');
    parent.appendChild(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(info: LoadingInfo): void {
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.root.classList.remove('leaving');
    this.kicker.textContent = info.kicker;
    this.place.textContent = info.place;
    this.showArt(MAP_ART[info.map]);
    this.renderSides(info.sides);
    this.omen.hidden = info.omen === null;
    this.omen.replaceChildren();
    if (info.omen) {
      this.omen.append(
        el('span', 'ml-omen-label', 'Presagio'),
        el('strong', 'ml-omen-name', info.omen.name),
        el('span', 'ml-omen-text', info.omen.description),
      );
    }
    this.tip.replaceChildren(el('span', 'ml-tip-label', 'Consejo'), info.tip);
    this.progress(0);
    this.root.hidden = false;
    this.root.classList.remove('enter');
    void this.root.offsetWidth;
    this.root.classList.add('enter');
  }

  /** De 0 a 1. Nunca retrocede mientras está a la vista. */
  progress(value: number): void {
    setStyle(this.fill, 'transform', `scaleX(${Math.max(0, Math.min(1, value)).toFixed(3)})`);
  }

  /** Se desvanece y deja ver la partida. */
  hide(): void {
    if (this.root.hidden || this.hideTimer !== null) return;
    this.progress(1);
    this.root.classList.add('leaving');
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.root.hidden = true;
      this.root.classList.remove('leaving');
    }, LEAVE_MS);
  }

  /** Sin desvanecerse (al volver al menú a media carga). */
  hideNow(): void {
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.root.hidden = true;
    this.root.classList.remove('leaving');
  }

  private showArt(url: string): void {
    if (url === this.artUrl) return;
    this.artUrl = url;
    this.art.classList.remove('ready');
    const image = new Image();
    image.onload = () => {
      if (this.artUrl !== url) return;
      this.art.style.backgroundImage = `url("${url}")`;
      this.art.classList.add('ready');
    };
    image.src = url;
  }

  private renderSides(sides: readonly (readonly LoadingSeat[])[]): void {
    // Todos contra todos (o muchos bandos de uno): una sola fila de nombres. Si no, dos columnas.
    const free = sides.length > 2;
    this.sides.className = `ml-sides ${free ? 'free' : 'versus'}`;
    this.sides.replaceChildren();
    sides.forEach((side, i) => {
      if (i > 0 && !free) this.sides.append(el('span', 'ml-versus', 'contra'));
      const column = el('div', 'ml-side');
      for (const seat of side) {
        const name = el('span', `ml-name${seat.me ? ' me' : ''}`, seat.name);
        name.style.setProperty('--seat', seat.color);
        column.append(name);
      }
      this.sides.append(column);
    });
  }
}

/** Lo que tarda en desvanecerse (`.match-loading.leaving` en `styles.css`). */
const LEAVE_MS = 320;
