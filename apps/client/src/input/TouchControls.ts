import { ELEMENTS, SPELL_NAMES } from '@crisol/content';
import { type ElementId, type GameRules, isElementId, type Wizard } from '@crisol/core';
import type { HudPart } from '../game/Tutorial';
import { tap } from '../platform/haptics';
import { el } from '../ui/dom';
import { ABORT_ICON, CAST_ICON, DUEL_ICON, elementIcon, UNDO_ICON } from '../ui/icons';
import type { PlayerInput } from './PlayerInput';
import { TAP_MAX_MS, TAP_SLOP_PX } from './TapToLock';

/** Radio del joystick si todavía no se pudo medir en pantalla. */
const JOYSTICK_RADIUS = 56;
/** Bajo esta fracción del radio el dedo no mueve al mago: evita que tiemble al apoyar el pulgar. */
const DEAD_ZONE = 0.12;
const DRAG_THRESHOLD = 22;
/**
 * Mantener ✦ al menos este tiempo y arrastrar elige hasta dónde llega un hechizo de suelo. Un
 * toque o un arrastre rápido siguen como siempre (sobre el objetivo o lo más lejos), para no
 * frenar el combate.
 */
const HOLD_TO_PLACE_MS = 260;
/** Arrastre (en px) que lleva un hechizo de suelo hasta lo más lejos que alcanza. */
const FULL_REACH_DRAG = 120;
/**
 * ✦ sin tejido mira: la cámara sigue al dedo al instante, más sensible que arrastrar en la
 * pantalla porque el botón está en la esquina y hay poco lugar (100 px ≈ 85°).
 */
const LOOK_RADIANS_PER_PIXEL = 0.015;
/** Bajo este arrastre (px) sigue siendo un toque: tocar ✦ sin tejido te lleva a tu Sombra. */
const LOOK_SLOP_PX = 6;
/**
 * Si el dedo se queda corrido más allá de `LOOK_EDGE_PX` del punto de partida, la cámara sigue
 * girando sola, hasta `LOOK_EDGE_RATE` (radianes por segundo, ~170°) a `LOOK_EDGE_FULL_PX`:
 * así se da media vuelta sin levantar el pulgar.
 */
const LOOK_EDGE_PX = 50;
const LOOK_EDGE_FULL_PX = 110;
const LOOK_EDGE_RATE = 3;
/**
 * Un elemento recién tocado tarda un paso de simulación en aparecer en el tejido. Si ✦ se
 * arrastra en ese rato, se apunta (no se mira): así tejer rápido y apuntar nunca gira la cámara.
 */
const FRESH_WEAVE_MS = 250;
/**
 * Margen (px) alrededor del aspa de anular: el pulgar llega apurado y no tiene que caer justo
 * dentro del círculo.
 */
const ABORT_SLOP_PX = 18;
/** Lo que dura el destello de un botón cuando no hay un `pointerup` que lo apague. */
const PRESS_MS = 140;
const KEY_ELEMENTS = ['1', '2', '3', '4', '5'] as const;

/**
 * Controles en pantalla. Pulgar izquierdo: joystick que aparece donde tocas.
 * Pulgar derecho: arco de elementos para tejer y botón central para lanzar
 * (tocar apunta solo al rival, arrastrar elige la dirección; sin tejido, arrastrar mira),
 * Deshacer y el botón de duelo.
 * También acepta teclado para probar en computador (Q es el botón de duelo).
 */
export class TouchControls {
  private readonly elementButtons = new Map<ElementId, HTMLButtonElement>();
  /**
   * Con cuánto cansancio empezó cada elemento: un doble (Brasa → Brasa) lo cansa más que los 3 s de
   * siempre, y el anillo se vacía desde lleno igual.
   */
  private readonly fatigueStart = new Map<ElementId, number>();
  private readonly slots: HTMLElement[] = [];
  private readonly keys = new Set<string>();
  private readonly root: HTMLElement;
  private pad: HTMLElement | null = null;
  private castButton: HTMLButtonElement | null = null;
  private duelButton: HTMLButtonElement | null = null;
  private cancelButton: HTMLButtonElement | null = null;
  /** El aspa que aparece al apuntar con ✦: soltar el dedo encima no lanza nada. */
  private abortZone: HTMLElement | null = null;
  private slotRow: HTMLElement | null = null;
  private duelOn = false;
  /** El botón de duelo: fija al mejor puesto o pasa al siguiente rival (lo conecta main). */
  onDuelButton: () => void = () => {};
  /**
   * Un toque corto en la zona del joystick (sin arrastrar): la zona tapa la mitad izquierda de
   * la arena, así que el toque se pasa para fijar al rival que esté ahí (lo conecta main).
   */
  onTap: (screenX: number, screenY: number) => void = () => {};
  /** Se empezó a mirar con ✦ sin tejido: suelta el duelo, igual que arrastrar en la pantalla (lo conecta main). */
  onLookStart: () => void = () => {};
  /** Mirando con ✦: gira la cámara estos radianes, hacia el mismo lado que el dedo (lo conecta main). */
  onLook: (radians: number) => void = () => {};
  /** Si hay tejido listo para lanzar: decide si arrastrar ✦ apunta o mira. */
  private armed = false;
  /** Cuándo se tocó el último elemento (ver `FRESH_WEAVE_MS`). */
  private lastWeaveAt = Number.NEGATIVE_INFINITY;
  private lastWeaveKey = '';
  private lastHeld = '';
  /** Mientras está apagado (menú, pantalla final) no acepta teclas. */
  enabled = false;

  constructor(
    parent: HTMLElement,
    private readonly input: PlayerInput,
  ) {
    this.root = el('div', 'controls');
    parent.append(this.root);
    this.buildJoystick();
    this.buildWeavePad();
    this.bindKeyboard();
  }

  set visible(value: boolean) {
    this.root.hidden = !value;
    this.enabled = value;
    if (!value) {
      this.input.move = { right: 0, up: 0 };
      this.input.aimPreview = null;
      this.input.reachPreview = null;
      this.input.lookRate = 0;
      this.abortZone?.classList.remove('shown', 'over');
    }
  }

  /** Enciende el botón de duelo mientras la cámara está en duelo. */
  set dueling(value: boolean) {
    if (value === this.duelOn || !this.duelButton) return;
    this.duelOn = value;
    this.duelButton.classList.toggle('active', value);
    this.duelButton.setAttribute('aria-label', value ? 'Cambiar de rival' : 'Fijar un rival');
  }

  /**
   * El tutorial abre la barra de a poco: lo que no está en `parts` no se ve ni se puede tocar
   * (null: todo). Lo que recién aparece destella una vez; `glow` brilla mientras la orden lo
   * nombra.
   */
  reveal(parts: ReadonlySet<HudPart> | null, glow: HudPart | null = null): void {
    const nodes: [HudPart, HTMLElement | null][] = [
      ...[...this.elementButtons].map(([id, button]): [HudPart, HTMLElement] => [id, button]),
      ['cast', this.castButton],
      ['undo', this.cancelButton],
      ['duel', this.duelButton],
    ];
    for (const [part, node] of nodes) {
      if (!node) continue;
      const visible = parts === null || parts.has(part);
      const appeared = visible && node.classList.contains('concealed');
      node.classList.toggle('concealed', !visible);
      if (appeared) {
        node.classList.remove('appear');
        void node.offsetWidth;
        node.classList.add('appear');
      }
      node.classList.toggle('glow', visible && part === glow);
    }
    // Sin ✦ todavía, tampoco los espacios del tejido.
    this.slotRow?.classList.toggle('concealed', parts !== null && !parts.has('cast'));
  }

  /** Si ese elemento está a la vista (en el tutorial, los que todavía no aparecen no tejen). */
  private usable(element: ElementId): boolean {
    return !this.elementButtons.get(element)?.classList.contains('concealed');
  }

  /** Refleja el estado del mago: cansancio de cada elemento y tejido actual. */
  render(wizard: Wizard, rules: GameRules): void {
    if (this.castButton) {
      // Un hechizo copiado o robado sale en el próximo lanzamiento: se anuncia en el botón.
      const held = wizard.held ? SPELL_NAMES[wizard.held.spell] : '';
      if (held !== this.lastHeld) {
        this.lastHeld = held;
        this.castButton.dataset.held = held;
        this.castButton.classList.toggle('held', held !== '');
        this.pad?.classList.toggle('holding', held !== '');
      }
    }
    // Mal de ojo: un anillo violeta en los botones mientras dura.
    this.pad?.classList.toggle('hexed', wizard.statuses.hexed !== undefined);
    for (const [element, button] of this.elementButtons) {
      const left = wizard.fatigue[element];
      const start = this.fatigueStart.get(element) ?? 0;
      const total = left > start ? left : start;
      this.fatigueStart.set(element, left > 0 ? total : 0);
      const fatigue = left / Math.max(total, rules.weave.fatigueTicks);
      // De a 5%: el anillo de cansancio se ve igual y el botón no se repinta en cada cuadro.
      const value = (Math.ceil(fatigue * 20) / 20).toFixed(2);
      if (button.dataset.fatigue !== value) {
        button.dataset.fatigue = value;
        button.style.setProperty('--fatigue', value);
        button.classList.toggle('tired', fatigue > 0);
      }
    }
    // Solo el tejido sin lanzar arma ✦: mientras sale un conjuro, ✦ no lanza nada y puede mirar.
    this.armed = wizard.weave.length > 0;
    const weave = wizard.channel?.weave ?? wizard.weave;
    const key = weave.join('>') + (wizard.channel ? '*' : '');
    if (key !== this.lastWeaveKey) {
      this.lastWeaveKey = key;
      // Con algo tejido, la estrella de Lanzar se enciende: se sabe de un vistazo si hay conjuro.
      this.castButton?.classList.toggle('ready', weave.length > 0);
      this.slots.forEach((slot, i) => {
        const element = weave[i];
        if ((slot.dataset.element ?? '') !== (element ?? '')) {
          slot.dataset.element = element ?? '';
          slot.innerHTML = element ? elementIcon(element) : '';
        }
        slot.classList.toggle('channeling', Boolean(wizard.channel));
      });
    }
  }

  private buildJoystick(): void {
    const zone = el('div', 'joystick-zone');
    const base = el('div', 'joystick-base');
    const knob = el('div', 'joystick-knob');
    base.append(knob);
    zone.append(base);
    this.root.append(zone);

    let pointerId: number | null = null;
    let originX = 0;
    let originY = 0;
    let radius = JOYSTICK_RADIUS;
    let zoneLeft = 0;
    let zoneTop = 0;
    // Dónde y cuándo empezó el toque, y si el dedo ya se alejó: así se distingue un toque de caminar.
    let startX = 0;
    let startY = 0;
    let startAt = 0;
    let dragged = false;
    const placeBase = (): void => {
      base.style.left = `${originX - zoneLeft}px`;
      base.style.top = `${originY - zoneTop}px`;
    };

    zone.addEventListener('pointerdown', (event) => {
      if (pointerId !== null) return;
      event.preventDefault();
      pointerId = event.pointerId;
      zone.setPointerCapture(event.pointerId);
      const rect = zone.getBoundingClientRect();
      zoneLeft = rect.left;
      zoneTop = rect.top;
      // El tamaño cambia con la pantalla (ver --stick en el CSS).
      radius = base.offsetWidth / 2 || JOYSTICK_RADIUS;
      originX = event.clientX;
      originY = event.clientY;
      startX = event.clientX;
      startY = event.clientY;
      startAt = event.timeStamp;
      dragged = false;
      placeBase();
      base.classList.add('active');
    });
    zone.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointerId) return;
      if (Math.hypot(event.clientX - startX, event.clientY - startY) > TAP_SLOP_PX) dragged = true;
      let dx = event.clientX - originX;
      let dy = event.clientY - originY;
      const len = Math.hypot(dx, dy);
      if (len > radius) {
        // Si el dedo se pasa del borde, la base lo sigue: cambiar de dirección es inmediato.
        originX = event.clientX - (dx / len) * radius;
        originY = event.clientY - (dy / len) * radius;
        placeBase();
        dx = (dx / len) * radius;
        dy = (dy / len) * radius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const amount = Math.min(1, len / radius);
      const strength = amount < DEAD_ZONE ? 0 : (amount - DEAD_ZONE) / (1 - DEAD_ZONE);
      const scale = len > 0 ? strength / Math.min(len, radius) : 0;
      this.input.move = { right: dx * scale, up: -dy * scale };
    });
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      knob.style.transform = '';
      base.classList.remove('active');
      base.style.left = '';
      base.style.top = '';
      this.input.move = { right: 0, up: 0 };
      const tap =
        event.type === 'pointerup' &&
        !dragged &&
        Math.hypot(event.clientX - startX, event.clientY - startY) <= TAP_SLOP_PX &&
        event.timeStamp - startAt <= TAP_MAX_MS;
      if (tap) this.onTap(startX, startY);
    };
    zone.addEventListener('pointerup', release);
    zone.addEventListener('pointercancel', release);
  }

  private buildWeavePad(): void {
    const pad = el('div', 'weave-pad');
    this.pad = pad;
    pad.append(el('div', 'weave-arc'));
    ELEMENTS.forEach((element, index) => {
      const button = el('button', 'element-button');
      button.type = 'button';
      button.dataset.element = element.id;
      button.style.setProperty('--color', element.color);
      button.style.setProperty('--index', String(index));
      button.setAttribute('aria-label', `Tejer ${element.name}`);
      button.innerHTML = elementIcon(element.id);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.input.push({ type: 'weave', element: element.id });
        this.lastWeaveAt = performance.now();
        flash(button);
        tap(8);
      });
      this.elementButtons.set(element.id, button);
      pad.append(button);
    });

    const slotRow = el('div', 'weave-slots');
    this.slotRow = slotRow;
    for (let i = 0; i < 3; i++) {
      const slot = el('span', 'weave-slot');
      this.slots.push(slot);
      slotRow.append(slot);
    }

    // Solo se ve mientras se apunta; no recibe toques: el dedo sigue siendo de ✦.
    const abort = el('div', 'abort-zone');
    abort.setAttribute('aria-hidden', 'true');
    abort.innerHTML = ABORT_ICON;
    this.abortZone = abort;

    const cast = el('button', 'cast-button');
    cast.type = 'button';
    cast.setAttribute('aria-label', 'Lanzar el hechizo');
    cast.innerHTML = CAST_ICON;
    this.castButton = cast;
    this.bindCast(cast);

    const cancel = el('button', 'cancel-button');
    cancel.type = 'button';
    cancel.setAttribute('aria-label', 'Deshacer el tejido');
    cancel.innerHTML = UNDO_ICON;
    this.cancelButton = cancel;
    cancel.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.input.push({ type: 'cancel' });
      flash(cancel);
      tap(6);
    });

    const duel = el('button', 'duel-button');
    duel.type = 'button';
    duel.setAttribute('aria-label', 'Fijar un rival');
    duel.innerHTML = DUEL_ICON;
    duel.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      flash(duel);
      this.onDuelButton();
    });
    this.duelButton = duel;

    pad.append(slotRow, abort, cast, cancel, duel);
    this.root.append(pad);

    // Los colores de los espacios del tejido se leen de las variables de cada elemento.
    for (const element of ELEMENTS) {
      this.root.style.setProperty(`--color-${element.id}`, element.color);
    }
  }

  /**
   * ✦ con tejido: tocar apunta solo, arrastrar elige la dirección y mantener y arrastrar elige
   * hasta dónde cae un hechizo de suelo. ✦ sin tejido: tocar sigue lanzando (te lleva a tu
   * Sombra, si hay una) y arrastrar mira: tejer ya es la intención de lanzar, así que sin tejido
   * ✦ es de la cámara desde que se toca. El elemento tocado justo antes ya cuenta como tejido.
   * Al apuntar aparece un aspa arriba del arco: soltar el dedo encima no lanza nada y el tejido
   * queda listo para lanzarlo de nuevo (✕ lo deshace).
   */
  private bindCast(button: HTMLButtonElement): void {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let startTime = 0;
    /** Lo decide el toque: con tejido apunta; sin tejido, mira. */
    let mode: 'aim' | 'look' = 'aim';
    /** Si el dedo ya giró la cámara: entonces soltar no lanza nada. */
    let looked = false;
    /** Si el dedo está sobre el aspa de anular: soltar ahí no lanza. */
    let aborting = false;
    /** Centro y radio del aspa, medidos al tocar ✦ (no cambian mientras se arrastra). */
    let abortX = 0;
    let abortY = 0;
    let abortRadius = 0;
    const zone = this.abortZone;
    const overAbort = (event: PointerEvent): boolean =>
      abortRadius > 0 &&
      Math.hypot(event.clientX - abortX, event.clientY - abortY) <= abortRadius + ABORT_SLOP_PX;
    /** El alcance elegido, si se mantuvo lo suficiente y se arrastró. */
    const reachOf = (event: PointerEvent): number | null => {
      if (performance.now() - startTime < HOLD_TO_PLACE_MS) return null;
      const len = Math.hypot(event.clientX - startX, event.clientY - startY);
      if (len < DRAG_THRESHOLD) return null;
      return Math.min(1, (len - DRAG_THRESHOLD) / (FULL_REACH_DRAG - DRAG_THRESHOLD));
    };
    const dragOf = (event: PointerEvent) => {
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      const len = Math.hypot(dx, dy);
      return len < DRAG_THRESHOLD ? null : { right: dx / len, up: -dy / len };
    };
    /** Corrido lejos del punto de partida, la cámara sigue girando sola hacia ese lado. */
    const edgeRateOf = (event: PointerEvent): number => {
      const dx = event.clientX - startX;
      const past = (Math.abs(dx) - LOOK_EDGE_PX) / (LOOK_EDGE_FULL_PX - LOOK_EDGE_PX);
      return Math.sign(dx) * Math.min(1, Math.max(0, past)) * LOOK_EDGE_RATE;
    };
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      pointerId = event.pointerId;
      button.setPointerCapture(event.pointerId);
      startX = event.clientX;
      startY = event.clientY;
      lastX = event.clientX;
      startTime = performance.now();
      const armed = this.armed || startTime - this.lastWeaveAt < FRESH_WEAVE_MS;
      mode = armed ? 'aim' : 'look';
      looked = false;
      aborting = false;
      abortRadius = 0;
      if (mode === 'aim' && zone) {
        const rect = zone.getBoundingClientRect();
        abortX = rect.left + rect.width / 2;
        abortY = rect.top + rect.height / 2;
        abortRadius = rect.width / 2;
      }
      button.classList.add('pressed');
    });
    button.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointerId) return;
      if (mode === 'look') {
        if (!looked) {
          if (Math.abs(event.clientX - startX) <= LOOK_SLOP_PX) return;
          looked = true;
          // El giro parte desde donde se tocó: no se pierden los primeros píxeles.
          lastX = startX;
          this.onLookStart();
        }
        const dx = event.clientX - lastX;
        lastX = event.clientX;
        if (dx !== 0) this.onLook(dx * LOOK_RADIANS_PER_PIXEL);
        this.input.lookRate = edgeRateOf(event);
        return;
      }
      const aim = dragOf(event);
      // El aspa aparece recién al arrastrar: un toque rápido para lanzar no la hace destellar.
      if (aim) zone?.classList.add('shown');
      const over = aim !== null && overAbort(event);
      if (over !== aborting) {
        aborting = over;
        zone?.classList.toggle('over', over);
        button.classList.toggle('aborting', over);
        if (over) tap(10);
      }
      // Sobre el aspa no hay guía en el suelo: se ve que soltar ahí no lanza.
      this.input.aimPreview = over ? null : aim;
      this.input.reachPreview = over ? null : reachOf(event);
    });
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      button.classList.remove('pressed', 'aborting');
      zone?.classList.remove('shown', 'over');
      this.input.aimPreview = null;
      this.input.reachPreview = null;
      this.input.lookRate = 0;
      // Mirar no lanza nada al soltar.
      if (looked) return;
      // Soltar sobre el aspa anula el lanzamiento: el tejido sigue ahí.
      if (aborting) {
        aborting = false;
        return;
      }
      const cancelled = event.type === 'pointercancel';
      const aim = cancelled || mode === 'look' ? null : dragOf(event);
      const reach = cancelled || !aim ? null : reachOf(event);
      this.input.push(reach === null ? { type: 'cast', aim } : { type: 'cast', aim, reach });
      tap(15);
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
  }

  /** Mal de ojo: los botones de elementos cambian de lugar mientras dura. */
  private bindKeyboard(): void {
    window.addEventListener('keydown', (event) => {
      if (event.repeat || !this.enabled) return;
      const key = event.key.toLowerCase();
      this.keys.add(key);
      const slot = KEY_ELEMENTS.indexOf(key as (typeof KEY_ELEMENTS)[number]);
      const element = ELEMENTS[slot]?.id;
      if (slot >= 0 && element && isElementId(element)) {
        if (!this.usable(element)) return;
        this.input.push({ type: 'weave', element });
      } else if (key === ' ') {
        this.input.push({ type: 'cast', aim: null });
      } else if (key === 'x' || key === 'backspace') {
        this.input.push({ type: 'cancel' });
      } else if (key === 'q') {
        this.onDuelButton();
      }
      this.updateKeyboardMove();
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
      this.updateKeyboardMove();
    });
  }

  private updateKeyboardMove(): void {
    const has = (...names: string[]) => names.some((name) => this.keys.has(name));
    const right = Number(has('d', 'arrowright')) - Number(has('a', 'arrowleft'));
    const up = Number(has('w', 'arrowup')) - Number(has('s', 'arrowdown'));
    const len = Math.hypot(right, up) || 1;
    this.input.move = { right: right / len, up: up / len };
  }
}

/** Destello corto al tocar un botón: la respuesta se ve en el mismo cuadro. */
function flash(button: HTMLElement): void {
  button.classList.remove('pressed');
  void button.offsetWidth;
  button.classList.add('pressed');
  window.setTimeout(() => button.classList.remove('pressed'), PRESS_MS);
}
