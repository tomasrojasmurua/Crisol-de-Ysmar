import type { AudioEngine } from '../audio/AudioEngine';
import { batterySaver, saveBatterySaver } from '../platform/batterySaver';
import { haptics, saveHaptics } from '../platform/haptics';
import { impact, saveImpact } from '../render/impact';
import { el, query } from './dom';
import { MENU_ICONS } from './menuIcons';
import { applyTitleArt } from './titleArt';

type SoundChoice = 'all' | 'effects' | 'off';
const SOUND_CHOICES: readonly { id: SoundChoice; label: string; icon: string }[] = [
  { id: 'all', label: 'Música y efectos', icon: MENU_ICONS.soundAll },
  { id: 'effects', label: 'Solo efectos', icon: MENU_ICONS.soundEffects },
  { id: 'off', label: 'Silencio', icon: MENU_ICONS.soundOff },
];

/**
 * Pausa: un botón chico arriba a la derecha y una ventana con Continuar, ajustes (sonido y
 * datos de rendimiento), el Grimorio (fuera de línea) y volver al menú. Contra la IA la partida se detiene de verdad; en
 * red sigue corriendo (el servidor no espera a nadie) y la ventana lo avisa.
 */
export class PauseMenu {
  private readonly button: HTMLButtonElement;
  private readonly overlay: HTMLElement;
  private readonly onlineNote: HTMLElement;
  private readonly diagnosticsToggle: HTMLInputElement;
  private readonly lightToggle: HTMLInputElement;
  private readonly damageToggle: HTMLInputElement;
  private readonly grimoireButton: HTMLElement;
  private online = false;

  constructor(
    parent: HTMLElement,
    private readonly audio: AudioEngine,
    private readonly handlers: {
      readonly onPause: (paused: boolean) => void;
      readonly onMenu: () => void;
      /** Abrir el Grimorio encima de la Pausa (contra la IA y en Entrenamiento). */
      readonly onGrimoire: () => void;
      readonly onDiagnostics: (on: boolean) => void;
      readonly onLightGraphics: (on: boolean) => void;
      readonly onDamageNumbers: (on: boolean) => void;
    },
    diagnostics: boolean,
    lightGraphics: boolean,
    damageNumbers: boolean,
  ) {
    this.button = el('button', 'pause-button') as HTMLButtonElement;
    this.button.type = 'button';
    this.button.setAttribute('aria-label', 'Pausa');
    this.button.innerHTML = MENU_ICONS.pause;
    this.button.hidden = true;
    this.button.addEventListener('click', () => this.open());

    this.overlay = el('div', 'pause');
    this.overlay.hidden = true;
    // Como el menú: texto suelto sobre la partida a oscuras, sin cuadro. Debajo del título, dos
    // columnas parejas separadas por un hilo: los ajustes, cada uno con su nudo y su aclaración
    // debajo; y Grimorio y Salir colgando de su hilo, con Continuar, la única placa, al pie.
    this.overlay.innerHTML = `
      <div class="pause-panel">
        <h2 class="pause-title" data-title-art>Pausa</h2>
        <p class="pause-note" hidden>En línea la partida sigue mientras estás aquí.</p>
        <div class="pause-body">
          <div class="pause-settings">
            <div class="pause-sound-line">
              <span class="pause-label">Sonido</span>
              <div class="pause-sound"></div>
              <span class="pause-sound-name"></span>
            </div>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-damage" />
              <span>Números de daño <small>El daño que haces; en el entrenamiento, siempre</small></span>
            </label>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-impact" />
              <span>Impacto nuevo <small>Prueba: golpes con más peso, para comparar</small></span>
            </label>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-haptics" />
              <span>Vibración <small>Botones y golpes fuertes (solo Android)</small></span>
            </label>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-light" />
              <span>Gráficos livianos <small>Más fluido: sin sombras, resplandor ni estelas</small></span>
            </label>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-saver" />
              <span>Ahorro de batería <small>Partida a 30 cuadros: calienta menos el celular</small></span>
            </label>
            <label class="pause-toggle">
              <input type="checkbox" class="pause-diagnostics" />
              <span>Datos de rendimiento <small>Muestra los FPS y la conexión</small></span>
            </label>
          </div>
          <nav class="pause-actions" aria-label="Pausa">
            <button type="button" class="menu-entry pause-grimoire"><span>Grimorio</span></button>
            <button type="button" class="menu-entry pause-menu"><span>Salir al menú</span></button>
            <button type="button" class="primary pause-resume"><span>Continuar</span></button>
          </nav>
        </div>
      </div>`;
    applyTitleArt(this.overlay);
    parent.append(this.button, this.overlay);
    this.onlineNote = query(this.overlay, '.pause-note');
    this.grimoireButton = query(this.overlay, '.pause-grimoire');
    this.grimoireButton.addEventListener('click', () => this.handlers.onGrimoire());
    this.diagnosticsToggle = query(this.overlay, '.pause-diagnostics') as HTMLInputElement;
    this.diagnosticsToggle.checked = diagnostics;
    this.lightToggle = query(this.overlay, '.pause-light') as HTMLInputElement;
    this.lightToggle.checked = lightGraphics;
    this.damageToggle = query(this.overlay, '.pause-damage') as HTMLInputElement;
    this.damageToggle.checked = damageNumbers;
    // Impacto nuevo (prueba): se guarda y vale desde el próximo golpe, sin reiniciar nada.
    const impactToggle = query(this.overlay, '.pause-impact') as HTMLInputElement;
    impactToggle.checked = impact.on;
    impactToggle.addEventListener('change', () => saveImpact(impactToggle.checked));
    const saverToggle = query(this.overlay, '.pause-saver') as HTMLInputElement;
    saverToggle.checked = batterySaver.on;
    saverToggle.addEventListener('change', () => saveBatterySaver(saverToggle.checked));
    const hapticsToggle = query(this.overlay, '.pause-haptics') as HTMLInputElement;
    hapticsToggle.checked = haptics.on;
    hapticsToggle.addEventListener('change', () => saveHaptics(hapticsToggle.checked));
    this.damageToggle.addEventListener('change', () =>
      this.handlers.onDamageNumbers(this.damageToggle.checked),
    );
    this.lightToggle.addEventListener('change', () =>
      this.handlers.onLightGraphics(this.lightToggle.checked),
    );
    this.diagnosticsToggle.addEventListener('change', () =>
      this.handlers.onDiagnostics(this.diagnosticsToggle.checked),
    );

    const sound = query(this.overlay, '.pause-sound');
    for (const choice of SOUND_CHOICES) {
      const option = el('button', 'pause-sound-option');
      option.type = 'button';
      option.dataset.id = choice.id;
      option.setAttribute('aria-label', choice.label);
      option.title = choice.label;
      option.innerHTML = choice.icon;
      option.addEventListener('click', () => {
        this.audio.muted = choice.id === 'off';
        if (choice.id !== 'off') this.audio.musicOn = choice.id === 'all';
        this.refreshSound();
      });
      sound.append(option);
    }
    query(this.overlay, '.pause-resume').addEventListener('click', () => this.close());
    query(this.overlay, '.pause-menu').addEventListener('click', () => {
      this.close();
      this.handlers.onMenu();
    });
  }

  /** Visible durante una partida; `online` dice si la pausa detiene o no el juego. */
  /** Refleja un cambio de calidad que no hizo el jugador (el paso solo a Gráficos livianos). */
  setLightGraphics(on: boolean): void {
    this.lightToggle.checked = on;
  }

  setAvailable(available: boolean, online: boolean): void {
    this.button.hidden = !available;
    this.online = online;
    if (!available && this.isOpen) this.close();
  }

  set training(value: boolean) {
    this.button.classList.toggle('training', value);
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  open(): void {
    if (this.isOpen || this.button.hidden) return;
    this.onlineNote.hidden = !this.online;
    // En línea la partida sigue: leer el Grimorio ahí sería quedar quieto frente a un rival.
    this.grimoireButton.hidden = this.online;
    this.refreshSound();
    this.overlay.hidden = false;
    this.handlers.onPause(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.overlay.hidden = true;
    this.handlers.onPause(false);
  }

  private refreshSound(): void {
    const current: SoundChoice = this.audio.muted ? 'off' : this.audio.musicOn ? 'all' : 'effects';
    for (const option of this.overlay.querySelectorAll<HTMLElement>('.pause-sound-option')) {
      option.classList.toggle('selected', option.dataset.id === current);
    }
    query(this.overlay, '.pause-sound-name').textContent =
      SOUND_CHOICES.find((choice) => choice.id === current)?.label ?? '';
  }
}
