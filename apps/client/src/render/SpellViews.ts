import type { ElementId, GameRules, SpellEntity, Summon, Wizard } from '@crisol/core';
import * as THREE from 'three';
import { createGlowTexture } from './arena/textures';
import { disposeTree, shared } from './dispose';
import { ELEMENT_SHAPE, trailMotion } from './elementParticles';
import { createField, createGuidedBolt, updateField, updateGuidedBolt } from './FourthSpellViews';
import {
  createDrown,
  createFireRain,
  createMangrove,
  createPortal,
  createPyre,
  createStrike,
  createSweeper,
  createThornRing,
  createTrap,
  updateDrown,
  updateFireRain,
  updateMangrove,
  updatePortal,
  updatePyre,
  updateStrike,
  updateSweeper,
  updateThornRing,
  updateTrap,
} from './GreatSpellViews';
import { createGrownTree, updateGrownTree } from './JungleSpellViews';
import type { Particles } from './Particles';
import {
  createPaintedBolt,
  createPaintedBurst,
  releasePaintedBolt,
  releasePaintedBurst,
  updatePaintedBolt,
  updatePaintedBurst,
} from './paintedBolt';
import { createPaintedFireRain, isPaintedFireRain, updatePaintedFireRain } from './paintedFireRain';
import { paintedSpriteMaterial, paintedStyle } from './paintedMagic';
import { createPaintedTempest, isPaintedTempest, updatePaintedTempest } from './paintedTempest';
import { elementColor, elementOfForm, formColor, glow } from './palette';
import {
  createRootWall,
  createTether,
  createZone,
  updateRootWall,
  updateTether,
  updateZone,
} from './SpellExtras';
import {
  createAreaZone,
  createCurrent,
  createIceWall,
  createObsidian,
  updateAreaZone,
  updateCurrent,
  updateIceWall,
  updateObsidian,
} from './SpellScenery';
import { createSummon, updateSummon } from './SummonViews';
import {
  createAura,
  createBubble,
  createStream,
  updateAura,
  updateBubble,
  updateStream,
} from './SupportViews';
import { TeamRings } from './TeamRings';
import { Trails } from './Trails';
import { projectileHead, TRAIL_ORDER } from './vfxTextures';
import type { WizardView } from './WizardView';

type Position = { x: number; z: number };

const ORIGIN: Position = { x: 0, z: 0 };

/** Los proyectiles de sombra: su núcleo es oscuro, y la luz sumada no puede oscurecer. */
const DARK_CORES = new Set(['blinding', 'blackFlame', 'darkComet']);
const WHITE = new THREE.Color('#ffffff');

/** El Señuelo, el Gemelo sombrío y las copias del Espejismo se dibujan como su mago. */
function isDouble(summon: Summon): boolean {
  return summon.summon === 'decoy' || summon.summon === 'shadowTwin' || summon.summon === 'mirage';
}

/** Lo que las vistas de hechizos necesitan saber del mundo en este cuadro. */
export interface SpellWorld {
  /** Posición interpolada de un proyectil o una invocación. */
  readonly positionOf: (spell: SpellEntity) => Position;
  readonly time: number;
  readonly delta: number;
  readonly wizard: (id: number) => Wizard | undefined;
  /** Posición interpolada de un mago. */
  readonly wizardPos: (id: number) => Position | undefined;
  /** El equipo de quien mira: lo escondido del rival (la Mandrágora) no se dibuja. */
  readonly viewerTeam?: number;
  /**
   * Cuánto se ve la silueta de un Señuelo o un Gemelo tapado por un árbol (de 0 a 1): la misma
   * regla que la de los magos, para que una copia lejana no se vea a través de la jungla.
   */
  readonly occludedReach?: (id: number, pos: Position) => number;
}

/** Cómo sigue una vista después de que su conjuro terminó (ver `SpellViews.lingering`). */
type Linger = (delta: number, time: number) => boolean;

/** Arma la vista de un Señuelo: un mago igual a quien lo lanzó. */
export type DecoyFactory = (ownerId: number) => WizardView | null;

/**
 * Dibuja los conjuros que existen en el mundo. Crea una vista al aparecer un conjuro
 * y la quita cuando el núcleo lo elimina; no decide nada del juego.
 */
export class SpellViews {
  private readonly views = new Map<number, THREE.Object3D>();
  private readonly coreGeometry = shared(new THREE.IcosahedronGeometry(1, 2));
  private readonly sparkGeometry = shared(new THREE.SphereGeometry(0.08, 8, 6));
  private readonly glowTexture = shared(createGlowTexture());
  private readonly decoys = new Map<number, WizardView>();
  /** La espera del Gemelo sombrío en el último cuadro: si sube, acaba de disparar. */
  private readonly twinCooldowns = new Map<number, number>();
  private readonly trails: Trails;
  /** Estallidos pintados que siguen después de que su proyectil se fue. */
  private bursts: THREE.Object3D[] = [];
  /**
   * Vistas que siguen un rato después de que el núcleo quitó su conjuro (la ola que revienta y
   * deja el suelo mojado): cada una trae en `userData.linger` cómo avanzar; falso al terminar.
   */
  private lingering: { view: THREE.Object3D; step: Linger }[] = [];
  private readonly teamRings: TeamRings;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly rules: GameRules,
    private readonly particles: Particles,
    private readonly makeDecoy: DecoyFactory = () => null,
  ) {
    this.trails = new Trails(scene);
    this.teamRings = new TeamRings(scene);
  }

  /** Conjuros dibujados ahora (para el informe de rendimiento). */
  get count(): number {
    return this.views.size;
  }

  set trailsEnabled(value: boolean) {
    this.trails.enabled = value;
  }

  sync(spells: readonly SpellEntity[], world: SpellWorld): void {
    const alive = new Set<number>();
    const viewerTeam = world.viewerTeam;
    this.teamRings.begin(world.time);
    for (const spell of spells) {
      alive.add(spell.id);
      let view = this.views.get(spell.id);
      if (!view) {
        view = this.create(spell);
        this.views.set(spell.id, view);
        this.scene.add(view);
      }
      this.update(view, spell, world);
      if (viewerTeam !== undefined) {
        const moves = spell.kind === 'sweeper' || spell.kind === 'summon';
        const place = moves ? world.positionOf(spell) : ORIGIN;
        this.teamRings.mark(spell, place, viewerTeam, view.visible);
      }
    }
    this.teamRings.end();
    for (const [id, view] of this.views) {
      if (!alive.has(id)) {
        const decoy = this.decoys.get(id);
        const linger = view.userData.linger as Linger | undefined;
        if (decoy) decoy.dispose();
        else if (linger) this.lingering.push({ view, step: linger });
        else {
          if (view.userData.bolt) this.burstAt(view);
          this.remove(view);
        }
        this.views.delete(id);
        this.decoys.delete(id);
        this.twinCooldowns.delete(id);
      }
    }
    this.trails.update(world.delta);
    this.lingering = this.lingering.filter(({ view, step }) => {
      if (step(world.delta, world.time)) return true;
      this.remove(view);
      return false;
    });
    this.bursts = this.bursts.filter((burst) => {
      if (updatePaintedBurst(burst, world.delta, world.time)) return true;
      // Vuelve a la reserva para el próximo golpe (ver `releasePaintedBurst`).
      releasePaintedBurst(burst);
      return false;
    });
  }

  /** El estallido pintado donde terminó un proyectil pintado. */
  /** Quita una vista y la libera; el proyectil pintado vuelve a su reserva. */
  private remove(view: THREE.Object3D): void {
    const bolt = view.userData.bolt as THREE.Object3D | undefined;
    if (bolt) releasePaintedBolt(bolt);
    view.removeFromParent();
    disposeTree(view);
  }

  private burstAt(view: THREE.Object3D): void {
    const element = (view.userData.boltElement as ElementId | undefined) ?? 'brasa';
    const burst = createPaintedBurst(element, (view.userData.boltSize as number) ?? 0.4);
    burst.position.copy(view.position);
    this.scene.add(burst);
    this.bursts.push(burst);
    // Brasas que saltan y caen con su peso, y se apagan en el suelo.
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 2.5 + Math.random() * 3;
      this.particles.emit({
        x: view.position.x,
        y: view.position.y,
        z: view.position.z,
        vx: Math.cos(angle) * speed,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(angle) * speed,
        color: glow(elementColor(element), 1.1),
        life: 0.5 + Math.random() * 0.4,
        size: 0.14 + Math.random() * 0.1,
        gravity: -14,
      });
    }
  }

  private create(spell: SpellEntity): THREE.Object3D {
    switch (spell.kind) {
      case 'projectile':
        return this.createProjectile(spell, formColor(spell.payload.form));
      case 'wall':
        if (spell.passable) return createMangrove(spell);
        return spell.solid ? createRootWall(spell) : createIceWall(spell);
      case 'zone':
        return spell.effect === 'burn'
          ? createZone(spell)
          : createAreaZone(
              spell as typeof spell & { effect: Exclude<typeof spell.effect, 'burn'> },
            );
      case 'current':
        return createCurrent(spell);
      case 'strike':
        return createStrike(spell);
      case 'sweeper':
        return createSweeper(spell);
      case 'pyre':
        return createPyre();
      case 'drown':
        return createDrown();
      case 'fireRain':
        return paintedStyle.on
          ? createPaintedFireRain(this.rules.spells.fireRain.radius)
          : createFireRain(this.rules.spells.fireRain.radius);
      case 'portal':
        return createPortal(spell);
      case 'thornRing':
        return createThornRing(spell);
      case 'trap':
        return createTrap(spell);
      case 'tempest':
        // Pintada, una nube de tormenta sigue al mago; si no, los destellos se dibujan al saltar.
        return paintedStyle.on ? createPaintedTempest() : new THREE.Group();
      case 'tether':
        return createTether();
      case 'obsidian':
        return createObsidian();
      case 'stream':
        return createStream(this.rules.spells.splash.range);
      case 'summon':
        return isDouble(spell) ? this.createDecoy(spell) : createSummon(spell);
      case 'thornRush':
        // Los brotes se dibujan como estallidos, a medida que salen.
        return new THREE.Group();
      case 'bubble':
        return createBubble();
      case 'aura':
        return createAura(spell);
      case 'grownTree':
        return createGrownTree(spell);
      case 'field':
        return createField(spell);
      case 'guidedBolt':
        return createGuidedBolt();
      case 'bond':
        return createTether();
      case 'stepper':
      case 'echo':
      case 'deferred':
      case 'boon':
        // Se ven en sus efectos: los saltos, el segundo hechizo, los golpes.
        return new THREE.Group();
    }
  }

  private createDecoy(decoy: Summon): THREE.Object3D {
    const view = this.makeDecoy(decoy.ownerId);
    if (!view) return new THREE.Group();
    if (decoy.summon === 'shadowTwin') {
      view.makeShadowDouble();
      this.twinCooldowns.set(decoy.id, decoy.cooldown);
    }
    this.decoys.set(decoy.id, view);
    return view.group;
  }

  private createProjectile(
    spell: SpellEntity & { kind: 'projectile' },
    baseColor: THREE.Color,
  ): THREE.Object3D {
    let color = baseColor;
    const group = new THREE.Group();
    const size = spell.radius;
    // La Ceguera es una bola de sombra, no de luz.
    if (spell.payload.spell === 'blinding') color = new THREE.Color('#3a1f55');
    // La Llama negra arde en negro y violeta; el Cometa negro, en sombra con borde de fuego.
    if (spell.payload.spell === 'blackFlame') color = new THREE.Color('#5a1f7a');
    if (spell.payload.spell === 'darkComet') color = new THREE.Color('#7a3a2a');
    if (paintedStyle.on) {
      // Prueba: la magia con cuerpo, cola de lenguas y estallido (ver `paintedBolt.ts`). Las
      // bolas de sombra (Ceguera, Llama negra, Cometa negro) son de Umbra.
      const element = DARK_CORES.has(spell.payload.spell)
        ? 'umbra'
        : elementOfForm(spell.payload.form);
      // Lo rápido (la Chispa) se estira como un cometa; lo lento queda redondo.
      const speed = Math.hypot(spell.velocity.x, spell.velocity.z);
      const bolt = createPaintedBolt(element, size, {
        stretch: Math.min(2.2, Math.max(1, speed / 9)),
      });
      group.add(bolt);
      group.userData.bolt = bolt;
      group.userData.boltSize = size;
      group.userData.boltElement = element;
    } else if (DARK_CORES.has(spell.payload.spell)) {
      const core = new THREE.Mesh(
        this.coreGeometry,
        new THREE.MeshBasicMaterial({ color: glow(color, 3) }),
      );
      core.scale.setScalar(size * 0.8);
      group.add(core);
    } else {
      // La cabeza propia del elemento (bola de fuego, esfera de agua, rayo, semilla o sombra),
      // casi blanca y fundida con su color: la magia brilla, no es una bola.
      const element = elementOfForm(spell.payload.form);
      const core = new THREE.Sprite(
        paintedStyle.on
          ? paintedSpriteMaterial(projectileHead(element), element)
          : new THREE.SpriteMaterial({
              map: projectileHead(element),
              color: glow(color.clone().lerp(WHITE, 0.55), 2.6),
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              transparent: true,
            }),
      );
      core.scale.setScalar(size * 2.6);
      core.userData.pulse = true;
      group.add(core);
    }
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: paintedStyle.on ? glow(color, 0.45) : glow(color, 1.5),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    // Pintada, la magia se lee por su forma: el halo es un toque, no una bola de luz.
    halo.scale.setScalar(size * (paintedStyle.on ? 3.6 : 6));
    if (group.userData.bolt) halo.material.color.multiplyScalar(0.6);
    group.add(halo);
    // Cada modificador deja una chispa de su color girando alrededor del proyectil.
    spell.payload.weave.slice(1).forEach((element, i) => {
      const spark = new THREE.Mesh(
        this.sparkGeometry,
        new THREE.MeshBasicMaterial({ color: glow(elementColor(element), 3) }),
      );
      spark.userData.phase = i * Math.PI;
      spark.userData.element = element;
      group.add(spark);
    });
    group.userData.color = color;
    return group;
  }

  private update(view: THREE.Object3D, spell: SpellEntity, world: SpellWorld): void {
    const { time, particles } = { time: world.time, particles: this.particles };
    switch (spell.kind) {
      case 'zone':
        if (spell.effect === 'burn') updateZone(view, spell, time, particles);
        else updateAreaZone(view, spell, time, particles);
        return;
      case 'current':
        updateCurrent(view, spell, time, particles);
        return;
      case 'strike':
        updateStrike(view, spell, time, particles);
        return;
      case 'sweeper':
        updateSweeper(view, spell, world.positionOf(spell), time, world.delta, particles);
        return;
      case 'pyre':
        updatePyre(
          view,
          spell,
          this.rules.spells.soulPyre.delayTicks,
          world.wizardPos(spell.targetId),
          time,
          particles,
        );
        return;
      case 'drown':
        updateDrown(
          view,
          spell,
          world.wizardPos(spell.ownerId),
          world.wizardPos(spell.targetId),
          time,
          particles,
        );
        return;
      case 'fireRain':
        if (isPaintedFireRain(view)) {
          updatePaintedFireRain(
            view,
            spell,
            world.wizardPos(spell.ownerId),
            time,
            world.delta,
            particles,
          );
        } else updateFireRain(view, spell, world.wizardPos(spell.ownerId), time, particles);
        return;
      case 'portal':
        updatePortal(view, spell, time, particles);
        return;
      case 'thornRing':
        updateThornRing(view, spell, particles);
        return;
      case 'trap':
        updateTrap(view, spell, time);
        return;
      case 'tempest':
        if (isPaintedTempest(view)) {
          updatePaintedTempest(
            view,
            world.wizardPos(spell.ownerId),
            spell.jumpsLeft,
            time,
            world.delta,
            particles,
          );
        }
        return;
      case 'tether':
        updateTether(
          view,
          world.wizardPos(spell.ownerId),
          world.wizardPos(spell.targetId),
          time,
          particles,
        );
        return;
      case 'thornRush':
        // Nada que mover: cada brote es un estallido.
        return;
      case 'wall':
        if (spell.passable) updateMangrove(view, spell);
        else if (spell.solid) updateRootWall(view, spell, particles);
        else updateIceWall(view, spell, particles);
        return;
      case 'obsidian':
        updateObsidian(
          view,
          world.wizard(spell.ownerId),
          world.wizardPos(spell.ownerId),
          this.rules,
          time,
          particles,
        );
        return;
      case 'stream':
        updateStream(view, spell, world.wizardPos(spell.ownerId), this.rules, particles, time);
        return;
      case 'summon':
        if (isDouble(spell)) this.updateDecoy(spell, world);
        else updateSummon(view, spell, world.positionOf(spell), time, particles);
        return;
      case 'projectile':
        this.updateProjectile(view, spell, world.positionOf(spell), time);
        return;
      case 'bubble':
        updateBubble(
          view,
          spell,
          world.wizard(spell.targetId),
          world.wizardPos(spell.targetId),
          time,
        );
        return;
      case 'aura':
        updateAura(view, spell, world.wizardPos(spell.ownerId), time, particles);
        return;
      case 'grownTree':
        updateGrownTree(view, spell, particles);
        return;
      case 'field':
        updateField(view, spell, time, particles, world.viewerTeam);
        return;
      case 'guidedBolt':
        updateGuidedBolt(view, spell, world.positionOf(spell), time, particles);
        return;
      case 'bond':
        updateTether(view, world.wizardPos(spell.aId), world.wizardPos(spell.bId), time, particles);
        return;
      case 'stepper':
      case 'echo':
      case 'deferred':
      case 'boon':
        return;
    }
  }

  /**
   * El Señuelo, el Gemelo sombrío y las copias del Espejismo se dibujan con el mismo hechicero de
   * Meshy que su dueño (ropa, túnica y bando), sin estados ni tejido. El Gemelo, en sombra, y al
   * disparar suelta el dardo con el mismo gesto que un mago.
   */
  private updateDecoy(decoy: Summon, world: SpellWorld): void {
    const view = this.decoys.get(decoy.id);
    const owner = world.wizard(decoy.ownerId);
    if (!view || !owner) return;
    const pos = world.positionOf(decoy);
    const double: Wizard = {
      ...owner,
      pos,
      facing: decoy.facing,
      hp: owner.maxHp,
      statuses: {},
      weave: [],
      channel: null,
      leap: null,
      fallen: null,
      // Las copias del Espejismo caminan solo cuando camina su mago.
      moveInput: decoy.summon === 'mirage' ? owner.moveInput : decoy.facing,
    };
    view.occludedReach = world.occludedReach?.(decoy.id, pos) ?? 1;
    view.update(double, pos.x, pos.z, world.time, world.delta, this.rules);
    // La espera vuelve a llenarse justo al disparar (ver `updateShadowTwin` en el núcleo).
    const before = this.twinCooldowns.get(decoy.id);
    if (before !== undefined) {
      if (decoy.cooldown > before) view.throwCast('soltar');
      this.twinCooldowns.set(decoy.id, decoy.cooldown);
    }
  }

  private updateProjectile(
    view: THREE.Object3D,
    spell: SpellEntity & { kind: 'projectile' },
    pos: Position,
    timeSeconds: number,
  ): void {
    view.position.set(pos.x, 1.3, pos.z);
    // Debilitado por un choque de tejidos: se ve más chico.
    view.scale.setScalar(0.45 + 0.55 * (spell.power ?? 1));
    const color = view.userData.color as THREE.Color;
    // Estela de cinta del color del conjuro; la de Tormenta tiembla como un rayo.
    const element = elementOfForm(spell.payload.form);
    this.trails.track(
      spell.id,
      pos.x,
      1.3,
      pos.z,
      paintedStyle.on ? glow(color, 0.7) : glow(color, 1.6),
      Math.max(0.14, spell.radius * 0.9),
      element === 'tormenta',
      TRAIL_ORDER.indexOf(DARK_CORES.has(spell.payload.spell) ? 'umbra' : element),
    );
    // Estela con la chispa propia del elemento: el fuego deja lenguas que apuntan hacia
    // atrás, el agua gotea, el rayo chisporrotea, la raíz suelta hojas y la sombra humo.
    const dark = DARK_CORES.has(spell.payload.spell);
    const shape = dark ? 'smoke' : ELEMENT_SHAPE[element];
    const speed = Math.hypot(spell.velocity.x, spell.velocity.z) || 1;
    // Pintada, la estela sale repartida por todo el tramo recorrido desde el cuadro anterior:
    // una cola seguida y no una fila de puntos (lo que vuela rápido avanza más de medio metro
    // por cuadro).
    const last = view.userData.lastPos as Position | undefined;
    view.userData.lastPos = { x: pos.x, z: pos.z };
    const gap =
      paintedStyle.on && last ? Math.min(1.5, Math.hypot(pos.x - last.x, pos.z - last.z)) : 0;
    const count = paintedStyle.on ? 2 + Math.round(gap * 3) : 2;
    for (let i = 0; i < count; i++) {
      const motion = trailMotion(dark ? 'umbra' : element);
      // Las lenguas de fuego salen hacia atrás para que se orienten como la cola de un cometa.
      const back = element === 'brasa' && !dark ? 2.2 : 0;
      const behind = gap > 0 ? Math.random() * gap : 0;
      this.particles.emit({
        x: pos.x - (spell.velocity.x / speed) * behind + (Math.random() - 0.5) * 0.2,
        y: 1.3 + (Math.random() - 0.5) * 0.2,
        z: pos.z - (spell.velocity.z / speed) * behind + (Math.random() - 0.5) * 0.2,
        vx: motion.vx - (spell.velocity.x / speed) * back,
        vy: motion.vy,
        vz: motion.vz - (spell.velocity.z / speed) * back,
        gravity: motion.gravity,
        color: dark ? glow(color, 2.5) : glow(color, paintedStyle.on ? 0.6 : 1.5),
        life: motion.life,
        size: motion.size * Math.max(0.8, spell.radius * 2.2),
        shape,
      });
    }
    view.children.forEach((child) => {
      if (child.userData.pulse) {
        // El centro late rápido, como una llama.
        const beat =
          1 + 0.12 * Math.sin(timeSeconds * 31 + spell.id) + 0.06 * Math.sin(timeSeconds * 53);
        child.scale.setScalar(spell.radius * (paintedStyle.on ? 3.2 : 2.6) * beat);
        ((child as THREE.Sprite).material as THREE.SpriteMaterial).rotation = timeSeconds * 4;
        return;
      }
      const phase = child.userData.phase as number | undefined;
      if (phase === undefined) return;
      const angle = timeSeconds * 18 + phase;
      child.position.set(Math.cos(angle) * 0.45, Math.sin(angle) * 0.45, 0);
    });
    view.rotation.y = Math.atan2(spell.velocity.x, spell.velocity.z);
    const bolt = view.userData.bolt as THREE.Object3D | undefined;
    if (bolt) updatePaintedBolt(bolt, timeSeconds);
  }
}
