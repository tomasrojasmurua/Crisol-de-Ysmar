/**
 * Las hojas del Grimorio. La lista corre en columnas, dos por pliego (la hoja izquierda y la
 * derecha del libro abierto), y se avanza de a pliego: arrastrando con el dedo hacia un lado o
 * tocando las flechas de las esquinas. No hay desplazamiento vertical: se lee como un libro.
 */
export class BookPages {
  private spread = 0;
  private dragStart: {
    readonly x: number;
    readonly left: number;
    readonly pointer: number;
  } | null = null;
  private dragged = false;

  constructor(
    private readonly list: HTMLElement,
    private readonly prev: HTMLButtonElement,
    private readonly next: HTMLButtonElement,
    private readonly numbers: readonly [HTMLElement, HTMLElement],
  ) {
    prev.addEventListener('click', () => this.go(this.spread - 1));
    next.addEventListener('click', () => this.go(this.spread + 1));
    list.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.dragStart = { x: event.clientX, left: list.scrollLeft, pointer: event.pointerId };
      this.dragged = false;
    });
    list.addEventListener('pointermove', (event) => {
      const start = this.dragStart;
      if (!start || start.pointer !== event.pointerId) return;
      const dx = event.clientX - start.x;
      if (!this.dragged && Math.abs(dx) < 10) return;
      this.dragged = true;
      list.scrollLeft = start.left - dx;
    });
    const release = (event: PointerEvent): void => {
      const start = this.dragStart;
      if (!start || start.pointer !== event.pointerId) return;
      this.dragStart = null;
      if (!this.dragged) return;
      const dx = event.clientX - start.x;
      const turn = dx < -40 ? 1 : dx > 40 ? -1 : 0;
      this.go(this.spread + turn);
    };
    list.addEventListener('pointerup', release);
    list.addEventListener('pointercancel', release);
    // Un arrastre no es un toque: que no abra la ficha del hechizo donde se soltó el dedo.
    list.addEventListener(
      'click',
      (event) => {
        if (!this.dragged) return;
        this.dragged = false;
        event.stopPropagation();
        event.preventDefault();
      },
      true,
    );
    new ResizeObserver(() => this.go(this.spread, false)).observe(list);
  }

  /** Vuelve a la primera hoja (al cambiar de pestaña). */
  reset(): void {
    this.go(0, false);
  }

  /** Se queda en la hoja que estaba (al redibujar por dentro, como al marcar el bolsillo). */
  keep(): void {
    this.go(this.spread, false);
  }

  /** Lo que avanza un pliego: el ancho de las dos hojas más el lomo. */
  private get step(): number {
    const gap = Number.parseFloat(getComputedStyle(this.list).columnGap) || 0;
    return this.list.clientWidth + gap;
  }

  private get count(): number {
    const step = this.step;
    if (step <= 0) return 1;
    return Math.max(1, Math.ceil((this.list.scrollWidth - 2) / step));
  }

  private go(spread: number, smooth = true): void {
    const count = this.count;
    this.spread = Math.min(Math.max(spread, 0), count - 1);
    const left = this.spread * this.step;
    if (smooth) this.list.scrollTo({ left, behavior: 'smooth' });
    else this.list.scrollLeft = left;
    this.prev.disabled = this.spread === 0;
    this.next.disabled = this.spread >= count - 1;
    this.prev.parentElement?.classList.toggle('single', count === 1);
    const [leftNumber, rightNumber] = this.numbers;
    leftNumber.textContent = String(this.spread * 2 + 1);
    rightNumber.textContent = String(this.spread * 2 + 2);
  }
}
