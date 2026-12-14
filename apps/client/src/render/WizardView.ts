import {
  type ElementId,
  type GameRules,
  PLACED_SPELLS,
  type StatusId,
  spellOf,
  type Wizard,
} from '@crisol/core';
import * as THREE from 'three';
import { CastSigil } from './CastSigil';
import { disposeTree, shared } from './dispose';
import { freezeFor, impact } from './impact';
import { elementColor, glow } from './palette';
import { turnToward } from './turn';
import { WeaveHalo } from './WeaveHalo';
import { createOccludedSilhouette } from './wizard/occluded';
import type { WizardLighting } from './wizard/rim';
import { type CastGesture, preloadSkinnedWizard, SkinnedWizard } from './wizard/SkinnedWizard';

const REVIVE_SEGMENTS = 48;

export interface WizardLook {
  /** Color del bando: anillo y contorno del mago. */
  readonly teamColor: string;
  readonly isPlayer: boolean;
  /** Color de la ropa, en hexadecimal. */
  readonly robe: string;
  /** El hechicero de Meshy (ver `content/appearance.ts`). */
  readonly outfit: string;
}

/**
 * En partida: el contorno con el color del bando y una luz propia suave de frente. Tomás eligió
 * la "luz suave" entre tres pruebas (7 de diciembre): con 1,1 el mago se veía lavado, fuera del
 * tono oscuro de la arena; sin ella, en la arena oscura no se le veían la cara ni los pliegues.
 */
const MATCH_LIGHTING: WizardLighting = { rim: 0.75, fill: 0.6 };
/**
 * En el Vestidor y la tarjeta del menú el mago está cerca y bien iluminado (luces de estudio): con
 * el contorno de partida se veía lavado, casi blanco aunque la túnica fuera oscura, y con 0,3
 * todavía parecía que el mago emanaba un brillo amarillo. Sin luz propia: ya la tiene.
 */
export const PORTRAIT_LIGHTING: WizardLighting = { rim: 0.12, fill: 0 };

/** Con Velo y demás sigilos, los tuyos te ven como humo: un solo material para todos los magos. */
let ghostMaterial: THREE.MeshStandardMaterial | null = null;

function ghost(): THREE.MeshStandardMaterial {
  ghostMaterial ??= new THREE.MeshStandardMaterial({
    color: '#9fb4ff',
    emissive: new THREE.Color('#6d7fd6'),
    emissiveIntensity: 0.8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  return ghostMaterial;
}

/**
 * Un mago en pantalla: su hechicero de Meshy (ver `wizard/SkinnedWizard.ts`), anillo de bando,
 * orbes del tejido y señales de estado.
 */
export class WizardView {
  /**
   * Hacia dónde mira la cámara (ángulo en el suelo), para que el tejido sobre la cabeza quede
   * de frente. Lo fija el bucle de dibujo una vez por cuadro.
   */
  static viewYaw = 0;
  /** Dónde está la cámara: los magos lejanos se animan con menos detalle. */
  static readonly viewFrom = new THREE.Vector3();
  readonly group = new THREE.Group();
  /** Todo lo que se mueve con el cuerpo; el anillo del suelo queda fuera. */
  private readonly body = new THREE.Group();
  private readonly halo = new WeaveHalo();
  private readonly sigil = new CastSigil();
  private readonly rootRing: THREE.Mesh;
  private readonly curseRing: THREE.Mesh;
  private readonly frost: THREE.Mesh;
  /** Ataúd helado: un bloque de hielo alrededor del mago. */
  private readonly iceBlock: THREE.Mesh;
  /** Un anillo por cada estado de la cuarta tanda. */
  private readonly marks: {
    readonly mesh: THREE.Mesh;
    readonly status: StatusId;
    readonly spin: number;
  }[] = [];
  private readonly teamRing: THREE.Mesh;
  private readonly reviveRing: THREE.Mesh;
  private readonly grave: THREE.Mesh;
  private readonly teamColor: THREE.Color;
  private lastHp = -1;
  private flash = 0;
  /** Impacto nuevo: lo que queda del congelado del golpe grande, en segundos. */
  private freeze = 0;
  /** Impacto nuevo: el temblor del cuerpo tras un golpe grande (de 1 a 0). */
  private tremble = 0;
  private lastX = 0;
  private lastZ = 0;
  /** Hacia dónde mira el cuerpo, girando suave (ver `turnToward`). */
  private yaw = Number.NaN;
  private wasChanneling = false;
  /** El tejido que se estaba canalizando: al soltarlo decide el gesto. */
  private channelWeave: readonly ElementId[] = [];
  /**
   * El hechicero de Meshy. `null` solo si el modelo todavía no bajó: se vuelve a intentar en
   * cada cuadro y aparece apenas llega (mientras tanto se ve el anillo y el tejido).
   */
  private skinned: SkinnedWizard | null = null;
  /**
   * Su silueta de color cuando lo tapa un árbol o un muro (ver `wizard/occluded.ts`). Solo en
   * partida: el Vestidor y el menú no la llevan.
   */
  private occluded: THREE.SkinnedMesh | null = null;
  /**
   * Cuánto se ve esa silueta (de 0 a 1): entera para tu mago, tu rival fijado y los que están
   * cerca; apagada para los lejanos (ver `occludedStrength` en `content`). La fija la partida.
   */
  occludedReach = 1;
  /** Segundos desde que cayó: se ve su caída antes de dejar solo la marca. */
  private fallenFor = 0;
  private ghostly = false;
  /** El Gemelo sombrío: el mismo hechicero, oscurecido y con brillo de Umbra. */
  private shadowDouble = false;
  /** El Vestidor muestra en silueta a los hechiceros que todavía no tienes. */
  private silhouette = false;
  /** El anillo de equipo en el suelo; el retrato del menú lo apaga (ahí va una sombra). */
  showRing = true;
  /**
   * Es tu propio mago: un golpe que recibes no lo congela, para que lo que manejas con el
   * pulgar nunca se vea detenido.
   */
  local = false;

  constructor(
    private readonly look: WizardLook,
    rules: GameRules,
    private readonly lighting = MATCH_LIGHTING,
  ) {
    this.teamColor = new THREE.Color(look.teamColor);
    const radius = rules.wizard.radius;
    this.group.add(this.body);
    this.attachModel();

    this.teamRing = new THREE.Mesh(
      new THREE.RingGeometry(radius + 0.12, radius + 0.26, 40),
      new THREE.MeshBasicMaterial({
        color: glow(this.teamColor, look.isPlayer ? 1.05 : 0.95),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.teamRing.rotation.x = -Math.PI / 2;
    this.teamRing.position.y = 0.03;
    this.group.add(this.teamRing);

    this.reviveRing = new THREE.Mesh(
      new THREE.RingGeometry(
        radius + 0.45,
        radius + 0.65,
        REVIVE_SEGMENTS,
        1,
        Math.PI / 2,
        Math.PI * 2,
      ),
      new THREE.MeshBasicMaterial({
        color: glow(new THREE.Color('#9effc8'), 1.8),
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    );
    this.reviveRing.rotation.x = -Math.PI / 2;
    this.reviveRing.position.y = 0.05;
    this.reviveRing.visible = false;
    this.group.add(this.reviveRing);

    this.grave = new THREE.Mesh(
      new THREE.RingGeometry(0.2, radius + 0.3, 6),
      new THREE.MeshBasicMaterial({
        color: this.teamColor.clone().multiplyScalar(0.5),
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    this.grave.rotation.x = -Math.PI / 2;
    this.grave.position.y = 0.04;
    this.grave.visible = false;
    this.group.add(this.grave);

    this.rootRing = statusRing(radius + 0.45, glow(elementColor('raiz'), 1.6), 0.08);
    this.curseRing = statusRing(radius * 0.7, glow(elementColor('umbra'), 1.8), 2.55);
    this.frost = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 16, 12),
      new THREE.MeshBasicMaterial({
        color: elementColor('marea'),
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.frost.scale.set(1, 1.6, 1);
    this.frost.position.y = 1.05;
    this.frost.visible = false;
    this.group.add(this.rootRing, this.curseRing, this.frost);

    this.iceBlock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.85, 2.3, 6),
      new THREE.MeshStandardMaterial({
        color: '#bfe6ff',
        emissive: new THREE.Color('#2f7dff'),
        emissiveIntensity: 0.45,
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.55,
        flatShading: true,
        depthWrite: false,
      }),
    );
    this.iceBlock.position.y = 1.1;
    this.iceBlock.visible = false;
    this.group.add(this.iceBlock);

    for (const mark of STATUS_MARKS) {
      const mesh = statusRing(
        radius * mark.size + 0.2,
        glow(new THREE.Color(mark.color), 1.8),
        mark.height,
      );
      this.marks.push({ mesh, status: mark.status, spin: mark.spin });
      this.group.add(mesh);
    }
    // Cortocircuito armado: un anillo tenue en el suelo marca hasta dónde alcanza.
    const reach = statusRing(
      rules.spells.shortCircuit.range,
      glow(new THREE.Color('#9fd8ff'), 0.9),
      0.06,
    );
    this.marks.push({ mesh: reach, status: 'primed', spin: 0.3 });
    this.group.add(reach);

    this.group.add(this.halo.group, this.sigil.group);
  }

  /** Coloca al mago y muestra su tejido, que todos pueden leer. */
  update(
    wizard: Wizard,
    x: number,
    z: number,
    timeSeconds: number,
    deltaSeconds: number,
    rules: GameRules,
    /** Con Velo y lejos de tu equipo: no se dibuja. */
    hidden = false,
  ): void {
    this.group.visible = !hidden;
    this.group.position.set(x, 0, z);
    const speed = deltaSeconds > 0 ? Math.hypot(x - this.lastX, z - this.lastZ) / deltaSeconds : 0;
    this.lastX = x;
    this.lastZ = z;
    this.yaw = turnToward(this.yaw, Math.atan2(wizard.facing.x, wizard.facing.z), deltaSeconds);
    this.body.rotation.y = this.yaw;
    if (!this.skinned) this.attachModel();
    else if (this.skinned.standIn && this.skinned.ownModelReady(this.look.outfit)) {
      this.swapModel();
    }
    const skinned = this.skinned;

    const alive = wizard.hp > 0;
    const fallen = wizard.fallen;
    // Con Velo, los tuyos te ven como una sombra translúcida.
    // También dentro del Bosque maldito o con la Sombra prestada.
    const st = wizard.statuses;
    this.setGhostly(
      st.veiled !== undefined || st.shrouded !== undefined || st.shadowed !== undefined,
    );
    // Lejos de tu mago la silueta ni se dibuja (sin gasto de la tarjeta gráfica).
    if (this.occluded) this.occluded.visible = !this.ghostly && this.occludedReach > 0;
    this.fallenFor = alive ? 0 : this.fallenFor + deltaSeconds;
    // Cae con su animación antes de desaparecer.
    this.body.visible = alive || this.fallenFor < FALL_SECONDS;
    this.grave.visible = !alive;
    this.teamRing.visible = alive && this.showRing;
    if (this.grave.visible) {
      this.grave.rotation.z = timeSeconds * 0.4;
    }

    // Revivir: el anillo verde se completa a medida que el aliado lo levanta.
    const revive = fallen ? fallen.reviveProgress / rules.death.revive.ticks : 0;
    this.reviveRing.visible = revive > 0;
    if (revive > 0) {
      this.reviveRing.geometry.setDrawRange(0, Math.ceil(revive * REVIVE_SEGMENTS) * 6);
    }

    const moving = Math.min(1, speed / rules.wizard.moveSpeed);
    let float = 0;
    // Por los aires: un arco de subida y caída mientras dura el Géiser.
    const airborne = st.airborne;
    if (airborne) {
      const t = 1 - airborne.ticks / rules.statuses.airborne.ticks;
      float += Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 1.6;
    }
    // Raíces profundas: hundido en el suelo hasta las rodillas.
    if (st.deepRooted) float -= 0.35;
    this.body.position.y = float;
    this.body.position.x = 0;
    this.body.position.z = 0;
    // Dormido, se inclina hacia adelante; en Surf y como pantera, va casi echado.
    this.body.rotation.x = st.asleep ? 0.45 : st.surfing || st.panther ? 0.7 : 0;
    // La pantera es baja y larga.
    if (st.panther) this.body.scale.set(1.15, 0.65, 1.3);
    else this.body.scale.set(1, 1, 1);

    const channel = wizard.channel;
    const total = rules.weave.castTicksByLength[(channel?.weave.length ?? 1) - 1] ?? 1;
    const progress = channel ? 1 - channel.ticksLeft / total : 0;
    // Al soltar el conjuro, el gesto que le corresponde.
    if (this.wasChanneling && !channel && alive) {
      skinned?.release(castGesture(this.channelWeave));
    }
    this.wasChanneling = channel !== null;
    if (channel) this.channelWeave = channel.weave;

    const weave: readonly ElementId[] = channel ? channel.weave : wizard.weave;
    this.halo.update(weave, progress, channel !== null, alive, timeSeconds, WizardView.viewYaw);
    const aim =
      channel && (channel.aim.x !== 0 || channel.aim.z !== 0) ? channel.aim : wizard.facing;
    this.sigil.update(
      channel && alive ? channel.weave : null,
      progress,
      aim,
      timeSeconds,
      deltaSeconds,
    );

    // Golpe recibido: un destello breve en la ropa y, si fue un golpe de verdad, se encoge.
    const drop = this.lastHp >= 0 ? this.lastHp - wizard.hp : 0;
    if (drop > 0.9) this.flash = 1;
    // El goteo (quemadura, zonas) solo destella.
    if (drop >= 3 && alive) skinned?.hit();
    // Impacto nuevo: en un golpe grande, el cuerpo del golpeado queda quieto un instante (solo
    // su pose: su posición sigue a la partida, así que no se atrasa ni salta) y tiembla.
    if (impact.on && alive && !this.local) {
      const hold = freezeFor(drop);
      if (hold > 0) {
        this.freeze = Math.max(this.freeze, hold);
        this.tremble = 1;
        this.flash = 1.6;
      }
    }
    this.lastHp = wizard.hp;
    this.flash = Math.max(0, this.flash - deltaSeconds * 6);
    if (this.tremble > 0) {
      // Un temblor de lado a lado que se apaga en un quinto de segundo.
      const side = Math.sin(timeSeconds * 95) * 0.06 * this.tremble;
      this.body.position.x = side * Math.cos(this.yaw);
      this.body.position.z = -side * Math.sin(this.yaw);
      this.tremble = Math.max(0, this.tremble - deltaSeconds * 5);
    }
    if (skinned) this.tint(skinned.material.emissive, wizard, timeSeconds);

    this.frost.visible = (st.slow !== undefined || st.soaked !== undefined) && alive;
    this.rootRing.visible = (st.root !== undefined || st.deepRooted !== undefined) && alive;
    this.rootRing.rotation.z = -timeSeconds;
    this.curseRing.visible = st.curse !== undefined && alive;
    this.curseRing.rotation.z = timeSeconds * 2;
    // El Ataúd helado y la Era de hielo dejan al mago dentro de un bloque.
    // Dentro de la Planta carnívora (una quietud que le puso otro) no se ve.
    const stasis = st.stasis;
    const swallowed = stasis !== undefined && stasis.sourceId !== wizard.id;
    if (swallowed) this.body.visible = false;
    this.iceBlock.visible =
      ((stasis !== undefined && !swallowed) || st.frozen !== undefined) && alive;
    this.iceBlock.rotation.y = timeSeconds * 0.3;
    for (const mark of this.marks) {
      mark.mesh.visible = st[mark.status] !== undefined && alive;
      if (mark.mesh.visible) mark.mesh.rotation.z = timeSeconds * mark.spin;
    }

    if (skinned && this.body.visible && this.group.visible) {
      const distance = WizardView.viewFrom.distanceTo(this.group.position);
      // Congelado: la animación no avanza mientras dura (50 a 80 ms).
      const frozen = this.freeze > 0;
      this.freeze = Math.max(0, this.freeze - deltaSeconds);
      skinned.update(
        frozen ? 0 : deltaSeconds,
        { moving, channeling: channel !== null, alive },
        distance,
      );
    }
  }

  /**
   * Lo vuelve el Gemelo sombrío: su mismo modelo, textura y túnica, pero en sombra. Antes se
   * dibujaba como el humo del Velo, que tapaba la ropa y los accesorios.
   */
  makeShadowDouble(): void {
    this.shadowDouble = true;
    if (this.skinned) this.skinned.material.color.copy(SHADOW_DOUBLE);
  }

  /** En silueta: casi negro, solo se lee la forma (un hechicero que todavía no tienes). */
  makeSilhouette(): void {
    this.silhouette = true;
    if (this.skinned) this.skinned.material.color.copy(SILHOUETTE);
  }

  /** Suelta un hechizo sin haberlo tejido (el Gemelo sombrío al disparar). */
  throwCast(gesture: CastGesture = 'soltar'): void {
    this.skinned?.release(gesture);
  }

  dispose(): void {
    this.skinned?.dispose();
    this.group.removeFromParent();
    disposeTree(this.group);
  }

  /** Si ya tiene puesto el hechicero de Meshy (si no, se ve solo su anillo). */
  get hasModel(): boolean {
    return this.skinned !== null;
  }

  /** Arma el hechicero de Meshy si ya bajó (si no, se reintenta en el próximo cuadro). */
  private attachModel(): void {
    this.skinned = SkinnedWizard.create(this.look, this.teamColor, this.lighting);
    if (!this.skinned) {
      // Si la descarga falló, se reintenta (cada pocos segundos, no en cada cuadro).
      void preloadSkinnedWizard([this.look.outfit]);
      return;
    }
    this.body.add(this.skinned.root);
    this.occluded =
      this.lighting === MATCH_LIGHTING
        ? createOccludedSilhouette(this.skinned.mesh, this.teamColor, () => this.occludedReach)
        : null;
    if (this.shadowDouble) this.skinned.material.color.copy(SHADOW_DOUBLE);
    if (this.silhouette) this.skinned.material.color.copy(SILHOUETTE);
    // Si estaba con Velo antes de que llegara el modelo, que también se vea como humo.
    if (this.ghostly) {
      this.ghostly = false;
      this.setGhostly(true);
    }
  }

  /** Cambia el Errante provisorio por el hechicero elegido, que acaba de bajar. */
  private swapModel(): void {
    const old = this.skinned;
    if (!old) return;
    old.root.removeFromParent();
    old.dispose();
    old.material.dispose();
    this.skinned = null;
    this.occluded = null;
    // `attachModel` vuelve a poner el Velo si lo tenía.
    this.attachModel();
  }

  /** El brillo de la ropa: golpes, quemadura, maldición, magma, pantera y tiempo detenido. */
  private tint(emissive: THREE.Color, wizard: Wizard, timeSeconds: number): void {
    const st = wizard.statuses;
    emissive.setRGB(this.flash * 0.9, this.flash * 0.8, this.flash * 0.75);
    if (st.burn) {
      emissive.add(TMP.copy(BRASA).multiplyScalar(0.1 + 0.06 * Math.sin(timeSeconds * 20)));
    }
    if (st.curse) emissive.add(TMP.copy(UMBRA).multiplyScalar(0.06));
    // Forma de magma: la ropa brilla como roca fundida.
    if (st.magma)
      emissive.add(TMP.copy(MAGMA).multiplyScalar(0.18 + 0.06 * Math.sin(timeSeconds * 6)));
    if (st.panther) emissive.add(TMP.copy(UMBRA).multiplyScalar(0.08));
    // Detenido en el tiempo: la ropa queda pálida, sin color.
    if (st.halted) emissive.add(TMP.copy(HALTED).multiplyScalar(0.35));
    if (this.shadowDouble) {
      emissive.add(TMP.copy(UMBRA).multiplyScalar(0.05 + 0.02 * Math.sin(timeSeconds * 3)));
    }
  }

  /** Con Velo y demás sigilos, los tuyos te ven como humo translúcido. */
  private setGhostly(ghostly: boolean): void {
    if (ghostly === this.ghostly) return;
    this.ghostly = ghostly;
    const skinned = this.skinned;
    if (!skinned) return;
    skinned.mesh.material = ghostly ? ghost() : skinned.material;
    skinned.mesh.castShadow = !ghostly;
    // El sigilo manda: con Velo, en el Bosque maldito o con Sombra prestada no hay silueta que
    // delate al mago detrás de un árbol (y si está lejos, ni siquiera se dibuja).
    if (this.occluded) this.occluded.visible = !ghostly;
  }
}

/** Colores del brillo de la ropa, armados una vez (antes se creaban en cada cuadro). */
const TMP = new THREE.Color();
const BRASA = elementColor('brasa');
const UMBRA = elementColor('umbra');
const MAGMA = new THREE.Color('#ff5a1f');
const HALTED = new THREE.Color('#9aa6c0');
/** El Gemelo sombrío multiplica su textura por esto: se reconoce la ropa, pero en sombra. */
const SHADOW_DOUBLE = new THREE.Color('#77708c');
/** La silueta del Vestidor: la textura casi apagada; el contorno de luz dibuja la forma. */
const SILHOUETTE = new THREE.Color('#050508');

/** Lo que dura en pantalla la caída del mago antes de quedar solo la marca en el suelo. */
const FALL_SECONDS = 2.6;

/**
 * Cómo suelta cada hechizo: los que caen en un punto del suelo, con un golpe hacia
 * abajo; los demás Grandes hechizos, con los brazos al cielo; el resto, con un empujón al frente.
 */
function castGesture(weave: readonly ElementId[]): CastGesture {
  const spell = spellOf(weave);
  if (spell && PLACED_SPELLS.has(spell)) return 'suelo';
  return weave.length === 3 ? 'alzar' : 'soltar';
}

/**
 * Los estados de la cuarta tanda: un anillo de su color, a su altura y con su giro, para leerlos
 * de lejos sin carteles. Los de arriba de la cabeza son de control; los de los pies, de zonas.
 */
const STATUS_MARKS: readonly {
  readonly status: StatusId;
  readonly color: string;
  readonly height: number;
  readonly size: number;
  readonly spin: number;
}[] = [
  { status: 'stunned', color: '#ffe066', height: 2.45, size: 0.45, spin: 6 },
  { status: 'halted', color: '#f2f6ff', height: 1.1, size: 1.25, spin: 0 },
  { status: 'untouchable', color: '#d8c8ff', height: 1.0, size: 1.15, spin: 3 },
  { status: 'thorny', color: '#7fd65a', height: 0.5, size: 1.1, spin: -1.5 },
  { status: 'emberSeed', color: '#ff8a3a', height: 1.5, size: 0.35, spin: 2 },
  { status: 'oath', color: '#f0d9a0', height: 1.9, size: 0.7, spin: 0.5 },
  { status: 'rotting', color: '#8a9a3a', height: 0.3, size: 0.9, spin: 1 },
  { status: 'muted', color: '#5a3a7a', height: 2.2, size: 0.5, spin: -2 },
  { status: 'attracting', color: '#e9f6ff', height: 1.2, size: 1.4, spin: 5 },
  { status: 'mirroring', color: '#5fe0ff', height: 1.2, size: 1.3, spin: -3 },
  { status: 'wailing', color: '#4a2a6a', height: 1.2, size: 1.6, spin: 1 },
  { status: 'depth', color: '#2a6aa0', height: 0.15, size: 1.2, spin: 0.8 },
  { status: 'rebirth', color: '#9effc8', height: 0.15, size: 1.3, spin: -0.8 },
  { status: 'vengeful', color: '#c0203a', height: 2.0, size: 0.6, spin: 1.5 },
  { status: 'ashHunger', color: '#ff6a2a', height: 2.0, size: 0.6, spin: -1.5 },
  { status: 'hexed', color: '#b05aff', height: 2.3, size: 0.4, spin: 4 },
  { status: 'forgetful', color: '#9aa0b8', height: 2.3, size: 0.5, spin: -1 },
  { status: 'robbed', color: '#3a1f55', height: 1.6, size: 0.8, spin: 2 },
  { status: 'scalded', color: '#ffd0b0', height: 1.0, size: 1.0, spin: 2 },
  { status: 'grafted', color: '#6fe8a0', height: 0.9, size: 0.95, spin: 1 },
  { status: 'tapped', color: '#3fa86a', height: 0.9, size: 0.85, spin: -1 },
  { status: 'creeping', color: '#8a6a3a', height: 0.1, size: 0.9, spin: -0.5 },
  { status: 'forged', color: '#ffb347', height: 1.3, size: 0.5, spin: 3 },
  { status: 'overcharged', color: '#e9f6ff', height: 1.3, size: 0.55, spin: -4 },
  { status: 'echoing', color: '#ff7a3a', height: 1.4, size: 0.6, spin: 2.5 },
  { status: 'propelled', color: '#ff9a4a', height: 0.2, size: 0.8, spin: 4 },
  { status: 'dewy', color: '#9effc8', height: 1.8, size: 0.6, spin: 1 },
  { status: 'harvesting', color: '#7a5aa0', height: 0.15, size: 1.0, spin: 1 },
  { status: 'steering', color: '#e9f6ff', height: 1.6, size: 0.55, spin: 6 },
  { status: 'primed', color: '#9fd8ff', height: 1.5, size: 0.75, spin: -6 },
  { status: 'staticCharge', color: '#c8e8ff', height: 1.0, size: 1.2, spin: 7 },
  { status: 'grounded', color: '#5f8fc8', height: 0.1, size: 0.8, spin: 0 },
  { status: 'withered', color: '#6b4a2a', height: 0.1, size: 0.85, spin: 0 },
  { status: 'kindled', color: '#ffb060', height: 0.1, size: 0.75, spin: 0 },
];

/**
 * Los anillos de estado de todos los magos (y señuelos) comparten su malla por tamaño: armar
 * los doce de cada mago al aparecer era parte del tirón al empezar la partida.
 */
const RING_GEOMETRIES = new Map<number, THREE.TorusGeometry>();

function statusRing(radius: number, color: THREE.Color, height: number): THREE.Mesh {
  let geometry = RING_GEOMETRIES.get(radius);
  if (!geometry) {
    geometry = shared(new THREE.TorusGeometry(radius, 0.04, 6, 32));
    RING_GEOMETRIES.set(radius, geometry);
  }
  const ring = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = height;
  ring.visible = false;
  return ring;
}
