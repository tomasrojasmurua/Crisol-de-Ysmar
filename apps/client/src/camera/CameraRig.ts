import type { Vec2 } from '@crisol/core';
import * as THREE from 'three';

/** Distancia detrás del mago, altura y cuánto mira por delante, en metros. */
const BACK = 7.2;
const HEIGHT = 7.2;
const AHEAD = 4;
/** Al mirar a otro mago (si caíste), más lejos que esto su blanco no gira la cámara. */
const FACE_TARGET_RANGE = 18;
const MANUAL_HOLD_SECONDS = 4;
/** Al mirar a otro mago: lo más rápido que gira sola (radianes por segundo, ~115°). */
const TURN_SPEED = 2;
/** Al mirar a otro mago: mientras su blanco quede dentro de este ángulo (~20°), no se mueve. */
const DEADBAND = 0.35;
/** Al mirar a otro mago: al girar, se detiene cuando el blanco queda casi al centro. */
const SETTLED = 0.05;
/**
 * En duelo, qué tan firme sigue la cámara al rival: cada segundo recorre casi todo lo que le
 * falta (ritmo de una curva exponencial). Alto para que no se escape; no infinito para que no
 * dé tirones cuando el rival salta o se teletransporta.
 */
const DUEL_RATE = 10;
/** En duelo, lo más rápido que gira (radianes por segundo, ~400°): un rival a la espalda tarda medio segundo. */
const DUEL_MAX_SPEED = 7;
/** En el cierre de una ronda la cámara gira más despacio que en duelo: se ve el giro. */
const FINALE_RATE = 4;
/** En duelo, pegado al rival el ángulo salta de lado a lado: más cerca que esto no se gira. */
const DUEL_MIN_DISTANCE = 1.2;
/** Qué tan rápido la cámara alcanza su lugar: en duelo más firme, para que el rival no se corra. */
const FOLLOW_RATE = 6;
const DUEL_FOLLOW_RATE = 10;
/**
 * Mientras el jugador gira a mano, la cámara llega casi en el acto: con el ritmo de siempre
 * quedaba un sexto de segundo atrás del dedo y el giro se sentía retrasado.
 */
const MANUAL_FOLLOW_RATE = 22;
/** Cuánto dura ese ritmo rápido después del último giro a mano, en segundos. */
const MANUAL_FOLLOW_SECONDS = 0.25;
const ORIGIN = new THREE.Vector2(0, 0);

/**
 * Repetición: la cámara mira el intercambio de costado, con quien lanza y su blanco a la vista.
 * Cuánto se corre de la línea entre los dos (radianes, ~50°): de frente uno tapa al otro; de
 * costado del todo se pierde quién está más cerca.
 */
const EXCHANGE_SIDE = 0.87;
/** Cuánto mira hacia abajo (radianes, ~34°). */
const EXCHANGE_PITCH = 0.6;
/** La distancia más corta y la más larga al centro del intercambio, en metros. */
const EXCHANGE_MIN_DISTANCE = 9;
const EXCHANGE_MAX_DISTANCE = 42;
const EXCHANGE_DISTANCE_STEP = 0.5;
/** Más cerca que esto no hay intercambio que mostrar: se mira sobre el hombro. */
const EXCHANGE_MIN_GAP = 1;
/**
 * Dónde tienen que quedar los dos magos (de los pies a la cabeza) en la pantalla, de -1 a 1:
 * abajo está la tarjeta de la jugada y arriba el rótulo, así que la franja útil va algo alta.
 */
const EXCHANGE_SAFE_X = 0.78;
const EXCHANGE_SAFE_BOTTOM = -0.42;
const EXCHANGE_SAFE_TOP = 0.72;
/**
 * Para que el intercambio quede algo arriba del centro (sobre la tarjeta), la cámara apunta un
 * poco por debajo de él: esta fracción de la distancia, en metros hacia abajo.
 */
const EXCHANGE_LIFT = 0.09;
/** Alto de un mago, para que entre la cabeza y no solo los pies. */
const WIZARD_HEIGHT = 2;
/** Qué tan rápido se acomoda: suave, para que un cambio de blanco no dé un tirón. */
const EXCHANGE_FOLLOW_RATE = 3;

/** Lo que sigue la cámara este cuadro. */
export interface CameraFocus {
  readonly id: number;
  readonly pos: Vec2;
  /**
   * `duel`: lo fijaste tú y la cámara lo mantiene siempre al frente, sin margen.
   * `watch`: caíste y miras a otro mago; la cámara solo se acomoda cuando su blanco se aleja
   * del centro.
   * `finale`: terminó la ronda y la cámara se vuelve, sin apuro, hacia el que cayó.
   */
  readonly kind: 'duel' | 'watch' | 'finale';
}

/** Lleva un ángulo a (-π, π]. */
function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * Cámara sobre el hombro, detrás del mago y con movimiento suave. En el Hito 1 se comparó con
 * una vista 3/4 y se eligió esta.
 *
 * Sin nada fijado no gira sola: se queda donde está o donde la deja el dedo. Al tocar un rival
 * o una bestia entra en duelo: lo mantiene siempre al frente y el joystick pasa a moverte
 * alrededor de él. Arrastrar el dedo para mirar suelta el duelo (eso lo decide quien llama).
 */
export class CameraRig {
  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private initialized = false;
  private heading: THREE.Vector2 | null = null;
  /** Segundos que la cámara respeta el giro que hizo el jugador antes de volver a centrar. */
  private manualHold = 0;
  /** Segundos que quedan de seguimiento rápido tras girar a mano. */
  private manualFollow = 0;
  /** Lo que se está siguiendo, para notar cuando cambia. */
  private focusId: number | null = null;
  private turning = false;
  /** Si este cuadro hay duelo: cambia cómo se lee el joystick. */
  private dueling = false;
  /**
   * Sin duelo, el "adelante" del joystick mientras el dedo no lo suelta: si la cámara gira en
   * ese rato, el mago sigue yendo hacia donde iba.
   */
  private moveBasis: THREE.Vector2 | null = null;
  /** Repetición: de qué lado del intercambio está la cámara (1 o -1), para no saltar al otro. */
  private exchangeSide = 0;
  /** Para probar el encuadre de la repetición sin mover la cámara de verdad. */
  private probe: THREE.PerspectiveCamera | null = null;
  private readonly probePoint = new THREE.Vector3();

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  /** Vista del menú: la cámara gira despacio alrededor del Crisol. */
  orbit(timeSeconds: number, deltaSeconds: number): void {
    const angle = timeSeconds * 0.06;
    this.desiredPosition.set(Math.cos(angle) * 26, 9, Math.sin(angle) * 26);
    this.desiredLook.set(0, 1.5, 0);
    this.blendTowards(deltaSeconds, 2);
  }

  /** `shake` de 0 a 1 sacude la cámara al recibir un golpe fuerte. */
  update(player: Vec2, focus: CameraFocus | null, deltaSeconds: number, shake = 0): void {
    if (!this.heading) {
      // Al empezar la ronda se mira hacia la plaza.
      this.heading = new THREE.Vector2(-player.x, -player.z);
      if (this.heading.lengthSq() < 1e-4) this.heading.set(0, 1);
      this.heading.normalize();
    }
    this.manualHold = Math.max(0, this.manualHold - deltaSeconds);
    const turningByHand = this.manualFollow > 0;
    this.manualFollow = Math.max(0, this.manualFollow - deltaSeconds);
    const focusId = focus?.id ?? null;
    if (focusId !== this.focusId) {
      this.focusId = focusId;
      this.turning = false;
    }
    this.dueling = focus?.kind === 'duel';
    if (focus?.kind === 'duel') {
      this.faceDuel(player, focus.pos, deltaSeconds, DUEL_RATE);
    } else if (focus?.kind === 'finale') {
      this.faceDuel(player, focus.pos, deltaSeconds, FINALE_RATE);
    } else if (focus?.kind === 'watch' && this.manualHold === 0) {
      this.faceWatched(player, focus.pos, deltaSeconds);
    } else {
      this.turning = false;
    }
    const dir = this.heading;
    this.desiredPosition.set(player.x - dir.x * BACK, HEIGHT, player.z - dir.y * BACK);
    this.desiredLook.set(player.x + dir.x * AHEAD, 1.2, player.z + dir.y * AHEAD);

    const rate = turningByHand ? MANUAL_FOLLOW_RATE : this.dueling ? DUEL_FOLLOW_RATE : FOLLOW_RATE;
    this.blendTowards(deltaSeconds, rate);
    if (shake > 0) {
      const amount = shake * shake * 0.18;
      this.camera.position.x += (Math.random() - 0.5) * amount;
      this.camera.position.y += (Math.random() - 0.5) * amount;
    }
  }

  /**
   * Repetición: encuadra a quien lanza y a su blanco a la vez, mirando el intercambio de costado
   * y desde arriba, lo bastante lejos para que los dos queden enteros sobre la tarjeta de la
   * jugada. Sin blanco (o pegados) vuelve a la cámara sobre el hombro.
   */
  frameExchange(caster: Vec2, target: Vec2 | null, deltaSeconds: number): void {
    const gap = target ? Math.hypot(target.x - caster.x, target.z - caster.z) : 0;
    if (!target || gap < EXCHANGE_MIN_GAP) {
      this.exchangeSide = 0;
      this.update(caster, null, deltaSeconds);
      return;
    }
    const along = { x: (target.x - caster.x) / gap, z: (target.z - caster.z) / gap };
    const center = { x: (caster.x + target.x) / 2, z: (caster.z + target.z) / 2 };
    if (this.exchangeSide === 0) {
      // El lado más cerca de donde ya está la cámara: así no cruza la arena al empezar.
      const toCamera = {
        x: this.camera.position.x - center.x,
        z: this.camera.position.z - center.z,
      };
      const cross = along.x * toCamera.z - along.z * toCamera.x;
      this.exchangeSide = this.initialized && cross < 0 ? -1 : 1;
    }
    // La cámara queda detrás de quien lanza, corrida hacia un costado de la línea.
    const angle = this.exchangeSide * EXCHANGE_SIDE;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const view = { x: along.x * cos - along.z * sin, z: along.x * sin + along.z * cos };
    const look = new THREE.Vector3(center.x, WIZARD_HEIGHT / 2, center.z);
    const aim = new THREE.Vector3();
    const probe = this.probeCamera();
    let distance = EXCHANGE_MIN_DISTANCE;
    for (; distance < EXCHANGE_MAX_DISTANCE; distance += EXCHANGE_DISTANCE_STEP) {
      this.placeExchange(probe.position, look, view, distance);
      probe.lookAt(aim.copy(look).setY(look.y - EXCHANGE_LIFT * distance));
      probe.updateMatrixWorld();
      if (this.fits(probe, caster) && this.fits(probe, target)) break;
    }
    this.placeExchange(this.desiredPosition, look, view, distance);
    this.desiredLook.copy(look).setY(look.y - EXCHANGE_LIFT * distance);
    this.heading = new THREE.Vector2(view.x, view.z);
    this.dueling = false;
    this.blendTowards(deltaSeconds, EXCHANGE_FOLLOW_RATE);
  }

  private placeExchange(
    out: THREE.Vector3,
    look: THREE.Vector3,
    view: { x: number; z: number },
    distance: number,
  ): void {
    const flat = Math.cos(EXCHANGE_PITCH) * distance;
    out.set(
      look.x - view.x * flat,
      look.y + Math.sin(EXCHANGE_PITCH) * distance,
      look.z - view.z * flat,
    );
  }

  private probeCamera(): THREE.PerspectiveCamera {
    if (!this.probe) this.probe = this.camera.clone();
    this.probe.fov = this.camera.fov;
    this.probe.aspect = this.camera.aspect;
    this.probe.updateProjectionMatrix();
    return this.probe;
  }

  /** Si un mago (pies y cabeza) entra en la franja útil de la pantalla. */
  private fits(probe: THREE.PerspectiveCamera, at: Vec2): boolean {
    for (const height of [0, WIZARD_HEIGHT]) {
      const p = this.probePoint.set(at.x, height, at.z).project(probe);
      if (Math.abs(p.x) > EXCHANGE_SAFE_X) return false;
      if (p.y < EXCHANGE_SAFE_BOTTOM || p.y > EXCHANGE_SAFE_TOP) return false;
    }
    return true;
  }

  /** Duelo: el rival siempre al frente, sin margen y sin esperar (en el cierre, con calma). */
  private faceDuel(player: Vec2, target: Vec2, deltaSeconds: number, rate: number): void {
    const heading = this.heading;
    if (!heading) return;
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    if (Math.hypot(dx, dz) < DUEL_MIN_DISTANCE) return;
    const offset = wrapAngle(Math.atan2(dz, dx) - Math.atan2(heading.y, heading.x));
    const eased = offset * (1 - Math.exp(-rate * deltaSeconds));
    const limit = DUEL_MAX_SPEED * deltaSeconds;
    heading.rotateAround(ORIGIN, Math.max(-limit, Math.min(limit, eased)));
  }

  /** Mirando a otro mago: se acomoda solo cuando su blanco se aleja del centro. */
  private faceWatched(player: Vec2, target: Vec2, deltaSeconds: number): void {
    const heading = this.heading;
    if (!heading) return;
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= 1e-2 || distance >= FACE_TARGET_RANGE) return;
    const offset = wrapAngle(Math.atan2(dz, dx) - Math.atan2(heading.y, heading.x));
    if (Math.abs(offset) > DEADBAND) this.turning = true;
    if (!this.turning) return;
    const step = Math.sign(offset) * Math.min(Math.abs(offset), TURN_SPEED * deltaSeconds);
    heading.rotateAround(ORIGIN, step);
    if (Math.abs(offset - step) < SETTLED) this.turning = false;
  }

  /** Gira la cámara alrededor del mago; por un rato no se acomoda sola. */
  rotate(radians: number): void {
    if (!this.heading) return;
    this.heading.rotateAround(ORIGIN, radians);
    // Girar con el dedo sí cambia el "adelante" del joystick: es lo que el jugador quiere.
    this.moveBasis?.rotateAround(ORIGIN, radians);
    this.manualHold = MANUAL_HOLD_SECONDS;
    this.manualFollow = MANUAL_FOLLOW_SECONDS;
    this.turning = false;
  }

  /** Salta sin transición a la próxima posición, por ejemplo al empezar una ronda. */
  snap(): void {
    this.initialized = false;
    this.heading = null;
    this.manualHold = 0;
    this.manualFollow = 0;
    this.focusId = null;
    this.turning = false;
    this.dueling = false;
    this.moveBasis = null;
    this.exchangeSide = 0;
  }

  private blendTowards(deltaSeconds: number, rate: number): void {
    const blend = this.initialized ? 1 - Math.exp(-deltaSeconds * rate) : 1;
    this.initialized = true;
    this.camera.position.lerp(this.desiredPosition, blend);
    this.look.lerp(this.desiredLook, blend);
    this.camera.lookAt(this.look);
  }

  /** Hacia dónde mira la cámara, sobre el suelo. */
  forward(): Vec2 {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const len = Math.hypot(forward.x, forward.z) || 1;
    return { x: forward.x / len, z: forward.z / len };
  }

  /**
   * Como `screenToGround`, pero para el joystick de movimiento.
   * - Sin duelo: mientras no se suelte, "arriba" sigue siendo el adelante que había al tocarlo,
   *   aunque la cámara gire.
   * - En duelo: se lee contra la cámara de este cuadro, que siempre mira al rival. Así arriba
   *   te acerca, abajo te aleja y los lados te hacen rodearlo sin que se escape del centro.
   */
  moveToGround(right: number, up: number): Vec2 {
    if (right === 0 && up === 0) {
      this.moveBasis = null;
      return { x: 0, z: 0 };
    }
    if (this.dueling) {
      this.moveBasis = null;
      return this.screenToGround(right, up);
    }
    if (!this.moveBasis) {
      const f = this.forward();
      this.moveBasis = new THREE.Vector2(f.x, f.z);
    }
    const f = { x: this.moveBasis.x, z: this.moveBasis.y };
    const r = { x: -f.z, z: f.x };
    return { x: r.x * right + f.x * up, z: r.z * right + f.z * up };
  }

  /**
   * Convierte una dirección de pantalla (derecha, arriba) a una dirección en el suelo,
   * según hacia dónde mira la cámara. Así "arriba" en el joystick siempre es "hacia adelante".
   */
  screenToGround(right: number, up: number): Vec2 {
    const f = this.forward();
    // A la derecha de la cámara, mirando hacia adelante.
    const r = { x: -f.z, z: f.x };
    return { x: r.x * right + f.x * up, z: r.z * right + f.z * up };
  }
}
