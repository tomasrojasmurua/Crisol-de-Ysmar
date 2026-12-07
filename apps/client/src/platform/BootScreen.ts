/**
 * La pantalla de arranque: el logo y una barra, desde el primer instante (está en `index.html`,
 * con sus estilos ahí mismo). Mientras baja el código la barra avanza sola hasta un tercio; desde
 * que el código llega, avanza con lo que de verdad falta para que el menú se vea completo: las
 * letras, la pintura del campamento y tu hechicero.
 *
 * No agrega espera: todo eso ya se pedía al abrir. Antes el menú salía a medio armar (sin pintura
 * ni mago, que aparecían después) y sus primeros cuadros traían tirones de compilar. Si algo se
 * atrasa (mala señal), la pantalla se va igual a los `MAX_WAIT_MS` y lo que falte llega como antes.
 */

/** Lo más que espera desde que llegó el código. */
const MAX_WAIT_MS = 2200;
/** Lo que avanzó la barra sola mientras bajaba el código (`.boot-fill.code` en `index.html`). */
const CODE_SHARE = 0.34;
/** Lo que tarda en desvanecerse (`.boot.gone`). */
const FADE_MS = 400;

interface Task {
  readonly label: string;
  readonly weight: number;
  done: boolean;
}

export class BootScreen {
  private readonly root = document.getElementById('boot');
  private readonly fill = this.root?.querySelector<HTMLElement>('.boot-fill') ?? null;
  private readonly step = this.root?.querySelector<HTMLElement>('.boot-step') ?? null;
  private readonly tasks: Task[] = [];
  private readonly waits: Promise<unknown>[] = [];
  private readonly started = performance.now();

  /** Algo que el menú necesita para verse completo; `label` se lee mientras falta. */
  track(label: string, weight: number, work: Promise<unknown>): void {
    if (!this.root) return;
    const task: Task = { label, weight, done: false };
    this.tasks.push(task);
    const settle = (): void => {
      task.done = true;
      this.render();
    };
    this.waits.push(work.then(settle, settle));
    this.render();
  }

  /**
   * Cuando todo llegó (o se acabó la espera) y el menú ya se dibujó dos veces, se desvanece.
   * `revealed` corre en ese momento (la entrada animada del menú se ve recién ahí).
   */
  finish(revealed: () => void): void {
    const root = this.root;
    if (!root) {
      revealed();
      return;
    }
    const left = Math.max(0, this.started + MAX_WAIT_MS - performance.now());
    const timeout = new Promise((resolve) => setTimeout(resolve, left));
    void Promise.race([Promise.all(this.waits), timeout]).then(() => {
      this.show(1);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          root.classList.add('gone');
          revealed();
          setTimeout(() => root.remove(), FADE_MS);
        }),
      );
    });
  }

  private render(): void {
    const total = this.tasks.reduce((sum, task) => sum + task.weight, 0);
    const done = this.tasks.reduce((sum, task) => sum + (task.done ? task.weight : 0), 0);
    this.show(total > 0 ? done / total : 0);
    const pending = this.tasks.find((task) => !task.done);
    if (this.step && pending) this.step.textContent = pending.label;
  }

  private show(ratio: number): void {
    if (!this.fill) return;
    this.fill.style.transition = 'transform 0.5s cubic-bezier(0.2, 0.7, 0.3, 1)';
    this.fill.style.transform = `scaleX(${(CODE_SHARE + (1 - CODE_SHARE) * ratio).toFixed(3)})`;
  }
}
