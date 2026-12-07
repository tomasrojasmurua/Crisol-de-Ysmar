/**
 * Girar al mago del Vestidor con el dedo: se arrastra a los lados y, al soltar, sigue girando
 * y se frena de a poco. Mientras nadie lo toca, el Vestidor lo mece solo.
 */
export class Turntable {
  /** Radianes por píxel arrastrado. */
  private static readonly PER_PIXEL = 0.012;
  /** Cuánto se frena al soltar (por segundo): unos 2 o 3 segundos de giro tras un tirón. */
  private static readonly FRICTION = 1.6;
  /** Un tirón muy fuerte no lo deja dando vueltas como trompo. */
  private static readonly MAX_SPEED = 14;

  /** Ya lo tocaron desde que se abrió el Vestidor: deja de mecerse solo. */
  touched = false;
  private dragging: number | null = null;
  private lastX = 0;
  private lastTime = 0;
  /** Radianes por segundo. */
  private speed = 0;
  /** Lo arrastrado desde el último cuadro. */
  private pending = 0;

  constructor(area: HTMLElement) {
    area.addEventListener('pointerdown', (event) => {
      if (this.dragging !== null) return;
      this.dragging = event.pointerId;
      this.touched = true;
      this.speed = 0;
      this.lastX = event.clientX;
      this.lastTime = event.timeStamp;
      area.setPointerCapture(event.pointerId);
    });
    area.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.dragging) return;
      const turn = (event.clientX - this.lastX) * Turntable.PER_PIXEL;
      const seconds = Math.max((event.timeStamp - this.lastTime) / 1000, 0.008);
      this.pending += turn;
      // La velocidad con que se suelta: el promedio de los últimos movimientos.
      const now = Math.max(-Turntable.MAX_SPEED, Math.min(Turntable.MAX_SPEED, turn / seconds));
      this.speed = this.speed * 0.5 + now * 0.5;
      this.lastX = event.clientX;
      this.lastTime = event.timeStamp;
    });
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== this.dragging) return;
      this.dragging = null;
      // Si se quedó quieto antes de soltar, no sale disparado.
      if (event.timeStamp - this.lastTime > 120) this.speed = 0;
    };
    area.addEventListener('pointerup', release);
    area.addEventListener('pointercancel', release);
  }

  /** Vuelve a mecerse solo (al abrir el Vestidor). */
  reset(): void {
    this.touched = false;
    this.dragging = null;
    this.speed = 0;
    this.pending = 0;
  }

  /** Cuánto girar en este cuadro. */
  step(deltaSeconds: number): number {
    let turn = this.pending;
    this.pending = 0;
    if (this.dragging === null) {
      turn += this.speed * deltaSeconds;
      this.speed *= Math.exp(-Turntable.FRICTION * deltaSeconds);
      if (Math.abs(this.speed) < 0.02) this.speed = 0;
    }
    return turn;
  }
}
