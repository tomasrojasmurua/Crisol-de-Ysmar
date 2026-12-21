import type { ElementId } from '@crisol/core';
import { el } from '../dom';
import { CampParticles } from './CampParticles';
import { CAMP_SCENES, type CampCloth, type CampScene } from './scenes';
import { paintingWithCloth } from './withCloth';

/** Franjas por tela: más franjas, ondas más suaves (y más capas para el celular). */
const STRIPS = 12;
/** Alto de la pintura en cqw cuando ocupa todo el ancho (16:9). */
const STAGE_HEIGHT_CQW = 56.25;
/** Cuánto se atrasa la onda de la punta respecto del amarre (en vueltas). */
const WAVE_LAG = 0.3;
/** El relámpago de la pintura empieza a aclarar al 78% de su vuelta de 11 s (ver styles.css). */
const FLASH_AFTER_MS = 8580;

/**
 * El campamento vivo: la pintura de tu Linaje con la cámara que respira, fuegos que titilan,
 * banderas que ondean, los hilos del Crisol que vibran, niebla que pasa y partículas. Todo va
 * con animaciones del navegador (solo transformaciones y opacidad) y un lienzo 2D chico, sin
 * imágenes nuevas. Con "reducir movimiento" queda la pintura con sus luces quietas.
 */
export class CampLife {
  private readonly stage = el('div', 'camp-stage');
  private particles: CampParticles | null = null;
  private running = false;
  /** Quieto tras un rato sin tocar la pantalla (ver `ui/MenuRest.ts`). */
  private resting = false;
  private light = false;
  private url = '';
  /** La pintura con sus telas recortadas, para el fondo del retrato (ver `paintingWithCloth`). */
  private portraitUrl: string | null = null;
  private current: ElementId | null = null;
  private flashAt = -Infinity;
  private flashTimer = 0;
  /** Avisa qué campamento suena (o null: silencio), para el sonido de fondo. */
  onSound: ((school: ElementId | null) => void) | null = null;
  /** Avisa cuando cae un relámpago, para el trueno. */
  onThunder: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {
    this.stage.setAttribute('aria-hidden', 'true');
    host.append(this.stage);
  }

  /** Arma el campamento de `school` sobre la pintura ya cargada (`painting`). */
  show(school: ElementId, painting: HTMLImageElement): void {
    const scene = CAMP_SCENES[school];
    const url = painting.getAttribute('src') ?? '';
    if (this.portraitUrl) URL.revokeObjectURL(this.portraitUrl);
    this.portraitUrl = null;
    void paintingWithCloth(painting, scene.cloth).then((composed) => {
      if (composed && this.current === school) this.portraitUrl = composed;
      else if (composed) URL.revokeObjectURL(composed);
    });
    this.particles?.stop();
    this.stage.replaceChildren();
    this.url = url;
    this.current = school;
    clearTimeout(this.flashTimer);
    this.stage.style.setProperty('--camp-image', `url("${url}")`);
    this.stage.dataset.school = school;
    this.stage.append(...mist(scene), ...threads(scene), ...glows(scene));
    for (const cloth of scene.cloth) this.stage.append(clothPiece(cloth));
    if (scene.water) this.stage.append(water(scene.water));
    if (scene.lightning) this.stage.append(this.lightning());
    this.particles = new CampParticles(scene);
    this.particles.light = this.light;
    this.stage.append(this.particles.canvas);
    if (!this.running) return;
    this.onSound?.(school);
    this.start();
  }

  /** El Linaje del campamento a la vista, o null si no hay. */
  get school(): ElementId | null {
    return this.current;
  }

  /** La pintura y dónde está dibujada ahora (con la cámara que respira), para el retrato 3D. */
  get backdrop(): CampBackdrop | null {
    if (!this.url || !this.current) return null;
    const area = this.stage.getBoundingClientRect();
    const flash = flashAt((performance.now() - this.flashAt) / 1000);
    return { url: this.portraitUrl ?? this.url, area, school: this.current, flash };
  }

  /** Liviana (celulares modestos): menos partículas y sin cámara que respira. */
  setLight(value: boolean): void {
    this.light = value;
    this.host.classList.toggle('camp-light', value);
    if (this.particles) this.particles.light = value;
  }

  /** Se mueve solo mientras el menú está a la vista. */
  setRunning(value: boolean): void {
    if (value !== this.running) this.onSound?.(value ? this.current : null);
    this.running = value;
    if (value) this.start();
    else this.particles?.stop();
  }

  /** En reposo las partículas se detienen (las animaciones las pausa la hoja de estilos). */
  setResting(value: boolean): void {
    if (value === this.resting) return;
    this.resting = value;
    if (value) this.particles?.stop();
    else if (this.running) this.start();
  }

  /**
   * El destello del cielo. Cada vuelta de su animación programa el momento del relámpago, así el
   * mago se aclara y el trueno suena justo con lo que se ve (y nunca con el menú escondido).
   */
  private lightning(): HTMLElement {
    const node = el('div', 'camp-lightning');
    const arm = () => {
      clearTimeout(this.flashTimer);
      this.flashTimer = window.setTimeout(() => {
        if (!this.running || this.resting) return;
        this.flashAt = performance.now();
        this.onThunder?.();
      }, FLASH_AFTER_MS);
    };
    node.addEventListener('animationstart', arm);
    node.addEventListener('animationiteration', arm);
    return node;
  }

  private start(): void {
    if (this.resting) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.particles?.start();
  }
}

export interface CampBackdrop {
  readonly url: string;
  readonly area: DOMRect;
  readonly school: ElementId;
  readonly flash: number;
}

/** Cuánto aclara el relámpago `t` segundos después de empezar: un destello y un rebote. */
function flashAt(t: number): number {
  if (t < 0 || t > 0.7) return 0;
  const pulse = (peak: number, width: number) => Math.max(0, 1 - Math.abs(t - peak) / width);
  return Math.max(pulse(0.11, 0.12), 0.6 * pulse(0.44, 0.2));
}

/** Un elemento ubicado en % de la pintura. */
function placed(className: string, x: number, y: number, w: number, h: number): HTMLElement {
  const node = el('div', className);
  node.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%`;
  return node;
}

function glows(scene: CampScene): HTMLElement[] {
  return scene.glows.map((glow) => {
    const node = placed(
      `camp-glow ${glow.kind}`,
      glow.x - glow.w / 2,
      glow.y - glow.h / 2,
      glow.w,
      glow.h,
    );
    node.style.setProperty('--glow', glow.color);
    node.style.animationDelay = `-${glow.delay ?? 0}s`;
    if (glow.kind === 'blink') node.append(el('span', 'camp-lid'));
    return node;
  });
}

/** Los cinco hilos del Crisol: cada uno vibra a su ritmo. */
function threads(scene: CampScene): HTMLElement[] {
  return scene.threads.map((x, index) => {
    const top = scene.threadsTop ?? 0;
    const node = placed('camp-thread', x - 0.6, top, 1.2, scene.threadsBottom - top);
    node.style.setProperty('--thread', THREAD_COLORS[index] ?? '#fff');
    node.style.animationDelay = `-${index * 0.7}s`;
    node.style.animationDuration = `${2.6 + index * 0.35}s`;
    return node;
  });
}

/** Rojo, celeste, azul, verde y violeta: el orden en que los pinta cada campamento. */
const THREAD_COLORS = ['#ff6a2b', '#8fd3ff', '#2f7dff', '#5fd068', '#a35cff'];

function mist(scene: CampScene): HTMLElement[] {
  return scene.mist.map((band, index) => {
    const node = placed('camp-mist', -20, band.y, 140, band.h);
    node.style.setProperty('--mist', band.color);
    node.style.animationDuration = `${38 + index * 17}s`;
    node.style.animationDirection = index % 2 ? 'alternate-reverse' : 'alternate';
    return node;
  });
}

function water(area: NonNullable<CampScene['water']>): HTMLElement {
  const node = placed('camp-water', area.x, area.y, area.w, area.h);
  node.append(el('span', 'camp-water-glints'));
  return node;
}

/**
 * Una tela cortada en franjas de la misma pintura. Cada franja muestra su pedazo exacto de la
 * imagen y se mece con un retraso, de modo que la onda baja (o corre) desde el amarre.
 */
function clothPiece(cloth: CampCloth): HTMLElement {
  const group = el('div', `camp-cloth pin-${cloth.pin}${cloth.image ? ' cut' : ''}`);
  const vertical = cloth.pin === 'top';
  // La amplitud en la punta (en cqw), que crece desde el amarre.
  const swayAt = (t: number) => cloth.sway * (cloth.pin === 'right' ? 1 - t : t) ** 1.3;
  // El largo de cada franja en cqw, para inclinarla según cuánto más se mueve su borde de abajo.
  const length = vertical ? ((cloth.h / STRIPS) * STAGE_HEIGHT_CQW) / 100 : cloth.w / STRIPS;
  for (let i = 0; i < STRIPS; i++) {
    const start = i / STRIPS;
    const end = (i + 1) / STRIPS;
    const reach = cloth.pin === 'right' ? 1 - (start + end) / 2 : (start + end) / 2;
    // Un pelo más larga que su franja, para que no se vean rendijas al moverse.
    const x = vertical ? cloth.x : cloth.x + cloth.w * start;
    const y = vertical ? cloth.y + cloth.h * start : cloth.y;
    const w = vertical ? cloth.w : cloth.w / STRIPS + 0.2;
    const h = vertical ? cloth.h / STRIPS + 0.3 : cloth.h;
    const strip = placed('camp-strip', x, y, w, h);
    if (cloth.image) {
      // La tela recortada ocupa justo su rectángulo: cada franja muestra su pedazo.
      strip.style.backgroundImage = `url("/campamento/${cloth.image}")`;
      strip.style.backgroundSize = `${(cloth.w / w) * 100}% ${(cloth.h / h) * 100}%`;
      strip.style.backgroundPosition = `${percent(x - cloth.x, w, cloth.w)}% ${percent(y - cloth.y, h, cloth.h)}%`;
    } else {
      strip.style.backgroundSize = `${(100 / w) * 100}% ${(100 / h) * 100}%`;
      strip.style.backgroundPosition = `${percent(x, w)}% ${percent(y, h)}%`;
    }
    const sway = (swayAt(start) + swayAt(end)) / 2;
    const tilt = (Math.atan((swayAt(end) - swayAt(start)) / length) * 180) / Math.PI;
    strip.style.setProperty('--sway', `${sway.toFixed(3)}cqw`);
    strip.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);
    strip.style.animationDuration = `${cloth.period}s`;
    strip.style.animationDelay = `-${(reach * cloth.period * WAVE_LAG).toFixed(2)}s`;
    group.append(strip);
  }
  return group;
}

/**
 * La posición de fondo (en %) que muestra justo el pedazo que empieza en `start` (de largo
 * `size`) dentro de una imagen de largo `total` (todo en la misma unidad).
 */
function percent(start: number, size: number, total = 100): number {
  return size >= total ? 0 : (start / (total - size)) * 100;
}
