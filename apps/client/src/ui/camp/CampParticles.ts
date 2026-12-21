import type { CampScene, ParticleKind } from './scenes';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** Las grandes llevan un halo: parecen más cerca. */
  near: boolean;
  seed: number;
}

/** Cuadros por segundo de las partículas: a 30 ya se ven fluidas y cuestan la mitad. */
const FRAME_MS = 1000 / 30;

/**
 * Brasas, lluvia, nieve, luciérnagas o motas: un lienzo 2D chico encima de la pintura, a media
 * resolución (a un tercio en Liviana) y a 30 cuadros por segundo. Se detiene cuando el menú se
 * esconde, así no gasta nada en plena partida.
 */
export class CampParticles {
  readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D | null;
  private readonly particles: Particle[] = [];
  private frame = 0;
  private last = 0;
  private scale = 0.5;
  private budget = 1;
  /**
   * Lo que mide el lienzo en la página, guardado: leer `clientWidth` en cada cuadro obligaba a
   * recalcular el diseño (el campamento cambia de estilo en cada cuadro). Lo avisa un observador.
   */
  private box = { width: 0, height: 0 };

  constructor(private readonly scene: CampScene) {
    this.canvas.className = 'camp-particles';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.context = this.canvas.getContext('2d');
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver((entries) => {
        const size = entries[0]?.contentRect;
        if (size) this.box = { width: size.width, height: size.height };
      }).observe(this.canvas);
    }
  }

  /** Liviana: un tercio de resolución y la mitad de partículas. */
  set light(value: boolean) {
    this.scale = value ? 0.34 : 0.5;
    this.budget = value ? 0.5 : 1;
  }

  start(): void {
    if (this.frame || !this.context) return;
    const tick = (time: number) => {
      this.frame = requestAnimationFrame(tick);
      if (time - this.last < FRAME_MS) return;
      const step = Math.min(0.1, (time - this.last) / 1000);
      this.last = time;
      this.draw(step);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private draw(step: number): void {
    const context = this.context;
    if (!context) return;
    if (this.box.width === 0 && typeof ResizeObserver === 'undefined') {
      this.box = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    }
    const width = Math.round(this.box.width * this.scale);
    const height = Math.round(this.box.height * this.scale);
    if (width < 2 || height < 2) return;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const kind = this.scene.particles.kind;
    const wanted = Math.round(this.scene.particles.count * this.budget);
    // Van naciendo de a poco, para que no aparezcan todas juntas al abrir el menú.
    for (let i = 0; i < 3 && this.particles.length < wanted; i++) this.particles.push(this.spawn());
    context.clearRect(0, 0, width, height);
    const unit = height / 390;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.age += step;
      if (p.age > p.life || p.y < -0.05 || p.y > 1.05) {
        this.particles.splice(i, 1);
        continue;
      }
      move(kind, p, step);
      paint(context, kind, p, width, height, unit);
    }
  }

  private spawn(): Particle {
    const kind = this.scene.particles.kind;
    const sources = this.scene.particles.from;
    const source = sources?.[Math.floor(Math.random() * sources.length)];
    const near = Math.random() < 0.12;
    const base: Particle = {
      x: Math.random(),
      y: Math.random(),
      vx: 0,
      vy: 0,
      age: 0,
      life: 4,
      size: 1,
      near,
      seed: Math.random() * 100,
    };
    if (source) {
      base.x = (source[0] + (Math.random() - 0.5) * source[2]) / 100;
      base.y = source[1] / 100;
    }
    switch (kind) {
      case 'embers':
        base.vx = (Math.random() - 0.35) * 0.02;
        base.vy = -(0.05 + Math.random() * 0.09) * (near ? 1.5 : 1);
        base.life = 2 + Math.random() * 3.5;
        base.size = near ? 1.3 + Math.random() * 0.6 : 0.6 + Math.random() * 0.7;
        break;
      case 'rain':
        base.y = -0.02 - Math.random() * 0.2;
        base.vx = -0.12;
        base.vy = 1 + Math.random() * 0.4;
        base.life = 2;
        base.size = near ? 1.4 : 0.8;
        break;
      case 'snow':
        base.y = -0.02 - Math.random() * 0.3;
        base.vx = (Math.random() - 0.5) * 0.02;
        base.vy = (0.03 + Math.random() * 0.04) * (near ? 1.8 : 1);
        base.life = 40;
        base.size = near ? 2.2 + Math.random() : 0.8 + Math.random() * 0.8;
        break;
      case 'fireflies':
        base.y = 0.3 + Math.random() * 0.65;
        base.life = 5 + Math.random() * 6;
        base.size = near ? 2 : 1.2;
        break;
      case 'motes':
        base.y = 0.4 + Math.random() * 0.6;
        base.vy = -(0.01 + Math.random() * 0.02);
        base.life = 6 + Math.random() * 6;
        base.size = near ? 2.2 : 1;
        break;
    }
    return base;
  }
}

function move(kind: ParticleKind, p: Particle, step: number): void {
  const wobble = Math.sin(p.age * 2.4 + p.seed);
  switch (kind) {
    case 'embers':
      p.x += (p.vx + wobble * 0.012) * step;
      p.y += p.vy * step;
      p.vy *= 1 - 0.12 * step;
      break;
    case 'rain':
      p.x += p.vx * step;
      p.y += p.vy * step;
      break;
    case 'snow':
      p.x += (p.vx + wobble * 0.01) * step;
      p.y += p.vy * step;
      break;
    case 'fireflies':
      p.x += Math.sin(p.age * 0.7 + p.seed) * 0.012 * step;
      p.y += Math.cos(p.age * 0.9 + p.seed * 1.3) * 0.01 * step;
      break;
    case 'motes':
      p.x += wobble * 0.006 * step;
      p.y += p.vy * step;
      break;
  }
}

/** Cuánto se ve según su edad: aparece y se apaga suave. */
function fade(p: Particle): number {
  const t = p.age / p.life;
  return Math.min(1, t * 5) * Math.min(1, (1 - t) * 3);
}

function paint(
  context: CanvasRenderingContext2D,
  kind: ParticleKind,
  p: Particle,
  width: number,
  height: number,
  unit: number,
): void {
  const x = p.x * width;
  const y = p.y * height;
  const size = p.size * unit * 1.6;
  let alpha = fade(p);
  if (kind === 'rain') {
    context.strokeStyle = `rgba(190, 215, 255, ${0.28 * alpha})`;
    context.lineWidth = Math.max(0.5, size * 0.5);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + p.vx * 18 * unit, y + 18 * unit * (p.near ? 1.4 : 1));
    context.stroke();
    return;
  }
  if (kind === 'fireflies') alpha *= 0.35 + 0.65 * Math.max(0, Math.sin(p.age * 2.2 + p.seed));
  const [core, halo] = COLORS[kind];
  if (p.near || kind === 'fireflies') {
    context.fillStyle = `rgba(${halo}, ${0.12 * alpha})`;
    context.beginPath();
    context.arc(x, y, size * 2.6, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = `rgba(${core}, ${alpha})`;
  context.beginPath();
  context.arc(x, y, size, 0, Math.PI * 2);
  context.fill();
}

/** Color del centro y del halo de cada partícula. */
const COLORS: Readonly<Record<Exclude<ParticleKind, 'rain'>, readonly [string, string]>> = {
  embers: ['255, 168, 80', '255, 96, 24'],
  snow: ['235, 244, 255', '200, 225, 255'],
  fireflies: ['226, 255, 150', '170, 255, 110'],
  motes: ['214, 160, 255', '160, 90, 255'],
};
