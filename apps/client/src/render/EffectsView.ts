import type { ElementId, GameEvent, MatchState, SpellId, Vec2, Wizard } from '@crisol/core';
import * as THREE from 'three';
import { hitBuzz } from '../platform/haptics';
import { createGlowTexture } from './arena/textures';
import { uploadEarly } from './earlyUpload';
import {
  createColumnFadeTexture,
  createColumnTexture,
  createShockwaveTexture,
} from './effectTextures';
import { ELEMENT_IMPACT, ELEMENT_SHAPE } from './elementParticles';
import { fourthBlink } from './FourthSpellEffects';
import { greatBlink, lineStrike } from './GreatSpellEffects';
import { IMPACT_HEAVY, IMPACT_MEDIUM, impact, impactWeight } from './impact';
import type { Particles } from './Particles';
import { PaintedFx } from './paintedFx';
import { paintedStyle } from './paintedMagic';
import { elementColor, elementOfForm, formColor, glow } from './palette';
import {
  blinked,
  chainLightning,
  shadowStepped,
  spellBurst,
  spellReleased,
  summonGone,
  vine,
  zap,
} from './SpellEffects';
import { type GreatArt, greatTexture, type MarkName, markTexture } from './vfxTextures';

interface Timed {
  readonly mesh: THREE.Mesh;
  age: number;
  duration: number;
}

const HIT_HEIGHT = 1.2;
/** Desde cuánto daño un golpe tuyo sacude la cámara. */
const HEAVY_HIT = 10;
const SOUL_COLOR = new THREE.Color('#a9b8ff');
const LIFE_COLOR = new THREE.Color('#9effc8');
const ZONE_COLOR = new THREE.Color('#b49cff');
const SHRINE_COLOR = new THREE.Color('#f0d9a0');
const COMBO_COLOR = new THREE.Color('#fff4d6');
/** Cuánto sacude cada Gran hechizo con la magia pintada (a cualquier distancia que se vea). */
const GREAT_SHAKE: Partial<Record<SpellId, number>> = {
  meteor: 0.9,
  iceAge: 0.5,
  cauldron: 0.5,
  abyss: 0.4,
  tempest: 0.3,
  fireRain: 0.12,
  tidalWave: 0.3,
};
/** Explosiones que sacuden la cámara si te pillan cerca. */
const SHAKERS: ReadonlySet<SpellId> = new Set([
  'fireball',
  'geyser',
  'obsidian',
  'ignite',
  'wisp',
  'meteor',
  'cauldron',
  'iceAge',
  'rootCatapult',
  'eruption',
  'solarGrenade',
  'pollen',
  'emberSeed',
]);

const WHITE = new THREE.Color('#ffffff');
/** El destello del golpe grande: blanco cálido y muy brillante. */
const IMPACT_WHITE = glow(new THREE.Color('#fff3e0'), 2.4);
/** Las marcas vienen con luz de día: se apagan hacia la noche (la escarcha, que es clara, más). */
const MARK_TINT: Readonly<Record<MarkName, string>> = {
  ceniza: '#7a7480',
  escarcha: '#6e7a92',
  charco: '#a0a6b8',
  rayo: '#8a8898',
  raices: '#8a8898',
  sombra: '#a8a0c0',
};
/** Marcas en el suelo a la vez, como máximo. */
const MAX_SCORCHES = 10;

/**
 * Lo que dura un instante: estallidos, ondas, rayos de la marca y columnas al revivir.
 * Las mallas se reutilizan para no crear objetos en plena pelea.
 */
export class EffectsView {
  private readonly rings: Timed[] = [];
  private readonly beams: Timed[] = [];
  private readonly columns: Timed[] = [];
  /** Destellos de impacto: un sprite de luz que se abre y se apaga en un instante. */
  private readonly flashes: {
    sprite: THREE.Sprite;
    age: number;
    duration: number;
    size: number;
  }[] = [];
  private readonly flashTexture = createGlowTexture();
  /** Onda de choque: un borde encendido que se difumina hacia adentro (ver la textura). */
  private readonly ringGeometry = new THREE.RingGeometry(0.55, 1, 48);
  private readonly ringTexture = createShockwaveTexture();
  /** Hebras que suben por las columnas, y el degradado que las apaga hacia arriba. */
  private readonly columnTexture = createColumnTexture();
  private readonly columnFade = createColumnFadeTexture();
  /**
   * Marcas en el suelo que dejan las explosiones: pocas y recicladas (la más vieja se reusa),
   * se apagan solas en unos segundos.
   */
  private readonly scorches: Timed[] = [];
  private readonly scorchGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly scorchMaterial = new THREE.MeshBasicMaterial({
    map: markTexture('ceniza'),
    // Sin luz propia: se oscurece para no verse más clara que las losas.
    color: '#7a7480',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
  /**
   * Las imágenes de los Grandes hechizos que aparecen un momento (cristales de hielo, la lanza,
   * la pesadilla): sprites aditivos reciclados, cada uno con su imagen del atlas.
   */
  private readonly arts: {
    sprite: THREE.Sprite;
    age: number;
    duration: number;
    size: number;
    rise: number;
  }[] = [];
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly columnGeometry = new THREE.CylinderGeometry(0.7, 0.7, 6, 24, 1, true);
  /** Sacudida de cámara pendiente, de 0 a 1. */
  shake = 0;
  /**
   * En red, tu destello de lanzar sale al tocar ✦ (`castFlash`) y no cuando llega el estado de
   * la Sala, que va atrasado.
   */
  ownCastShown = false;

  /**
   * Impacto nuevo: un abanico de chispas que sale del golpeado hacia atrás (en la dirección en
   * que venía el golpe), más largo y denso cuanto más daño. En un golpe grande, además, un
   * destello blanco que dura un parpadeo. Sin `from` (no se sabe de dónde vino), sale parejo.
   */
  private impactSparks(at: Vec2, from: Vec2 | undefined, color: THREE.Color, amount: number): void {
    const weight = impactWeight(amount);
    let dx = from ? at.x - from.x : 0;
    let dz = from ? at.z - from.z : 0;
    const length = Math.hypot(dx, dz);
    if (length > 0.01) {
      dx /= length;
      dz /= length;
    }
    const count = 8 + Math.round(weight * 10);
    const speed = 7 + weight * 7;
    const tint = glow(color, 2);
    for (let i = 0; i < count; i++) {
      // Un cono de unos 70 grados hacia atrás del golpeado (o en cualquier dirección).
      const angle =
        length > 0.01
          ? Math.atan2(dz, dx) + (Math.random() - 0.5) * 1.2
          : Math.random() * Math.PI * 2;
      const pace = speed * (0.55 + Math.random() * 0.45);
      this.particles.emit({
        x: at.x,
        y: HIT_HEIGHT,
        z: at.z,
        vx: Math.cos(angle) * pace,
        vy: 1.5 + Math.random() * 3,
        vz: Math.sin(angle) * pace,
        color: tint,
        life: 0.28 + weight * 0.14,
        size: 0.35 + weight * 0.25,
        gravity: 9,
        shape: 'spark',
      });
    }
    if (amount >= IMPACT_HEAVY) {
      this.flash(at.x, HIT_HEIGHT, at.z, IMPACT_WHITE, 2.4 + weight * 1.6, 0.09);
    }
  }

  /** El destello de empezar un conjuro, sobre el mago. */
  castFlash(pos: Vec2, weave: readonly ElementId[]): void {
    const first = weave[0];
    if (!first) return;
    this.particles.burst(
      pos.x,
      1.4,
      pos.z,
      glow(elementColor(first), 1.6),
      6 + weave.length * 4,
      2,
      0.3,
      ELEMENT_SHAPE[first],
    );
  }

  /** Rayos y estallidos de la magia pintada (prueba). */
  readonly painted: PaintedFx;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly particles: Particles,
    /** El mago de este celular: en red puede ser el 1 o el 2. */
    public playerId: number,
  ) {
    this.painted = new PaintedFx(scene);
    this.beamGeometry = new THREE.CylinderGeometry(0.05, 0.05, 1, 6, 1, true);
    this.beamGeometry.translate(0, 0.5, 0);
    this.beamGeometry.rotateX(Math.PI / 2);
    this.ringGeometry.rotateX(-Math.PI / 2);
    // Dibujadas en código, listas desde ya: se suben ahora y no con el primer golpe de la partida.
    for (const texture of [
      this.flashTexture,
      this.ringTexture,
      this.columnTexture,
      this.columnFade,
    ]) {
      uploadEarly(texture);
    }
  }

  /** `placeOf` dice dónde estaba una bestia o un santuario, aunque ya no exista. */
  onEvents(
    events: readonly GameEvent[],
    state: MatchState,
    placeOf: (id: number) => Vec2 | undefined,
  ): void {
    const byId = (id: number): Wizard | undefined => state.wizards.find((w) => w.id === id);
    /** A quién golpeaste en este paso: si cae en el mismo paso, lo derribaste tú. */
    const struck = new Set<number>();
    for (const event of events) {
      switch (event.type) {
        case 'cast': {
          if (this.ownCastShown && event.wizardId === this.playerId) break;
          const caster = byId(event.wizardId);
          // Tejido mudo: el conjuro del rival sale sin destello.
          const muted = caster?.statuses.disguised && event.wizardId !== this.playerId;
          if (caster && !muted) this.castFlash(caster.pos, event.weave);
          break;
        }
        case 'release': {
          const caster = byId(event.wizardId);
          if (caster) spellReleased(this, this.particles, event.spell, caster);
          break;
        }
        case 'burst':
          spellBurst(this, this.particles, event);
          if (SHAKERS.has(event.spell)) {
            const player = byId(this.playerId);
            if (player && Math.hypot(player.pos.x - event.pos.x, player.pos.z - event.pos.z) < 8) {
              this.shake = Math.min(1, this.shake + 0.35);
            }
          }
          // Pintados, los Grandes sacuden a todos los que los ven, más fuerte cuanto más cerca.
          if (paintedStyle.on && GREAT_SHAKE[event.spell]) {
            const player = byId(this.playerId);
            const far = player
              ? Math.hypot(player.pos.x - event.pos.x, player.pos.z - event.pos.z)
              : 10;
            const near = Math.max(0, 1 - far / 22);
            this.shake = Math.min(
              1,
              this.shake + (GREAT_SHAKE[event.spell] ?? 0) * (0.35 + near * 0.65),
            );
          }
          break;
        case 'chain':
          chainLightning(this, this.particles, event.points);
          break;
        case 'line':
          lineStrike(this, this.particles, event);
          this.shakeNear(byId(this.playerId), event.from, 6);
          if (paintedStyle.on) this.shake = Math.min(1, this.shake + 0.5);
          break;
        case 'blink':
          if (greatBlink(this, this.particles, event.spell, event.from, event.to)) break;
          if (fourthBlink(this, this.particles, event.spell, event.from, event.to)) break;
          if (event.spell === 'shadowStep')
            shadowStepped(this, this.particles, event.from, event.to);
          else blinked(this, this.particles, event.from, event.to);
          break;
        case 'zap': {
          // El hilo de sombra del Muñeco vudú y el rayo del Pararrayos salen de donde están.
          const source = state.spells.find(
            (s) =>
              s.kind === 'summon' &&
              (s.summon === 'voodooDoll' || s.summon === 'lightningRod') &&
              s.pos.x === event.from.x &&
              s.pos.z === event.from.z,
          );
          const from =
            source?.kind === 'summon' &&
            (source.summon === 'voodooDoll' || source.summon === 'lightningRod')
              ? source.summon
              : null;
          zap(this, this.particles, event.from, event.to, from);
          break;
        }
        case 'vine': {
          const caster = byId(event.wizardId);
          if (caster) vine(this, this.particles, caster.pos, event.to, event.hit);
          break;
        }
        case 'summonGone':
          summonGone(this.particles, event.summon, event.pos);
          break;
        case 'hit': {
          const target = byId(event.targetId);
          if (!target) break;
          if (event.form === 'zone') {
            if (Math.random() < 0.15) {
              this.particles.burst(
                target.pos.x,
                0.8,
                target.pos.z,
                glow(ZONE_COLOR, 1.4),
                2,
                1.5,
                0.3,
              );
            }
            break;
          }
          // Los daños por segundo (quemadura, maldición) no generan estallido.
          if (event.amount < 1) break;
          const color = event.form === 'beast' ? ZONE_COLOR : formColor(event.form);
          // Rayas que salen disparadas y, entre ellas, la chispa propia del elemento.
          this.particles.burst(
            target.pos.x,
            HIT_HEIGHT,
            target.pos.z,
            glow(color, 1.8),
            12,
            6,
            0.5,
            'spark',
          );
          this.particles.burst(
            target.pos.x,
            HIT_HEIGHT,
            target.pos.z,
            glow(color, 1.6),
            8,
            3,
            0.55,
            event.form === 'beast' ? 'star' : ELEMENT_SHAPE[elementOfForm(event.form)],
          );
          // El estallido dibujado: un destello de puntas y la marca del elemento (rayo,
          // salpicadura, espinas, sombra o llama), quietos donde pegó.
          this.particles.emit({
            x: target.pos.x,
            y: HIT_HEIGHT,
            z: target.pos.z,
            color: glow(color, 1.5),
            life: 0.24,
            size: 1 + Math.min(1.2, event.amount / 25),
            shape: 'star',
          });
          if (event.form !== 'beast') {
            this.particles.emit({
              x: target.pos.x,
              y: HIT_HEIGHT,
              z: target.pos.z,
              color: glow(color, 1.3),
              life: 0.4,
              size: 1.3 + Math.min(0.8, event.amount / 30),
              shape: ELEMENT_IMPACT[elementOfForm(event.form)],
            });
          }
          // Impacto nuevo: chispas que siguen de largo hacia el lado del golpe.
          if (impact.on && event.amount >= IMPACT_MEDIUM && event.form !== 'beast') {
            const from = byId(event.sourceId)?.pos ?? summonPos(state, event.sourceId);
            this.impactSparks(target.pos, from, color, event.amount);
          }
          // Destello y onda en el suelo: el golpe se siente, más fuerte cuanto más daño.
          this.flash(
            target.pos.x,
            HIT_HEIGHT,
            target.pos.z,
            color,
            1.4 + Math.min(1.6, event.amount / 18),
            0.18,
          );
          this.ring(target.pos.x, target.pos.z, color, 1.3, 0.28);
          // Sin haz desde el mago en los golpes de Umbra: la familia ya no dice cómo llega el
          // golpe, y los dardos del Gemelo sombrío (o de cualquier invocación) dibujaban un
          // rayo morado desde su dueño hasta el blanco.
          if (event.form === 'leap') {
            this.ring(target.pos.x, target.pos.z, color, 3, 0.45);
          }
          // Impacto nuevo: en Android, la mano siente los golpes fuertes que recibes (los que
          // das ya los dicen el sonido y las chispas).
          if (impact.on && event.targetId === this.playerId && event.amount >= IMPACT_HEAVY) {
            hitBuzz(35);
          }
          if (event.targetId === this.playerId) {
            this.shake = Math.min(1, this.shake + Math.min(0.6, event.amount / 30));
          } else if (event.sourceId === this.playerId) {
            struck.add(event.targetId);
            // Tu golpe fuerte también se siente, pero menos que uno recibido.
            if (event.amount >= HEAVY_HIT) {
              this.shake = Math.min(1, this.shake + Math.min(0.25, event.amount / 120));
            }
          }
          break;
        }
        case 'combo': {
          // Reacción entre estados: un destello blanco y un anillo que se abre.
          const target = byId(event.targetId);
          if (!target) break;
          this.particles.burst(
            target.pos.x,
            HIT_HEIGHT,
            target.pos.z,
            glow(COMBO_COLOR, 2.2),
            26,
            6,
            0.5,
          );
          this.ring(target.pos.x, target.pos.z, COMBO_COLOR, 2.2, 0.4);
          break;
        }
        case 'clash': {
          // Choque de tejidos: un estallido de los dos colores que se encontraron.
          const [a, b] = event.elements;
          for (const element of [a, b]) {
            this.particles.burst(
              event.pos.x,
              1.3,
              event.pos.z,
              glow(elementColor(element), 2.4),
              18,
              5,
              0.45,
            );
          }
          this.ring(event.pos.x, event.pos.z, COMBO_COLOR, 1.6, 0.35);
          break;
        }
        case 'blocked':
          this.particles.burst(
            event.pos.x,
            1.3,
            event.pos.z,
            glow(elementColor('marea'), 1.8),
            16,
            4,
            0.4,
          );
          break;
        case 'fizzle': {
          const caster = byId(event.wizardId);
          if (caster)
            this.particles.burst(
              caster.pos.x,
              1.4,
              caster.pos.z,
              new THREE.Color('#6b6670'),
              8,
              1.2,
              0.3,
            );
          break;
        }
        case 'defeated': {
          const fallen = byId(event.wizardId);
          if (!fallen) break;
          this.particles.burst(fallen.pos.x, 1, fallen.pos.z, glow(SOUL_COLOR, 1.3), 40, 4, 0.6);
          this.ring(fallen.pos.x, fallen.pos.z, SOUL_COLOR, 4, 0.7);
          if (event.wizardId === this.playerId) {
            this.shake = 1;
            if (impact.on) hitBuzz(60);
          } else if (struck.has(event.wizardId)) {
            // Lo derribaste tú: un remate que se nota, con destello y onda grande.
            this.shake = Math.min(1, this.shake + 0.45);
            this.flash(fallen.pos.x, HIT_HEIGHT, fallen.pos.z, SOUL_COLOR, 3.2, 0.3);
            this.ring(fallen.pos.x, fallen.pos.z, COMBO_COLOR, 6, 0.55);
          }
          break;
        }
        case 'respawned':
        case 'revived': {
          const wizard = byId(event.wizardId);
          if (!wizard) break;
          this.column(wizard.pos.x, wizard.pos.z, LIFE_COLOR, 0.9);
          this.particles.burst(wizard.pos.x, 0.3, wizard.pos.z, glow(LIFE_COLOR, 1.6), 24, 3, 0.4);
          break;
        }
        case 'beastHit': {
          const beast = state.beasts.find((b) => b.id === event.beastId);
          if (beast) {
            this.particles.burst(
              beast.pos.x,
              0.8,
              beast.pos.z,
              glow(elementColor(beast.element), 1.6),
              12,
              4,
              0.4,
            );
          }
          break;
        }
        case 'beastSlain': {
          const place = placeOf(event.beastId);
          if (!place) break;
          const color = elementColor(event.element);
          this.particles.burst(place.x, 0.8, place.z, glow(color, 1.8), 36, 5, 0.5);
          this.ring(place.x, place.z, color, 2.5, 0.5);
          // La Esencia vuela hacia quien la cazó.
          const killer = event.killerId === null ? undefined : byId(event.killerId);
          if (killer) this.stream(place, killer.pos, color);
          break;
        }
        case 'markBeast': {
          const caster = byId(event.wizardId);
          const place = placeOf(event.beastId);
          if (caster && place) this.beam(caster.pos, place, elementColor('umbra'), 0.35);
          break;
        }
        case 'shrineClaimed': {
          const place = placeOf(event.shrineId);
          if (!place) break;
          this.column(place.x, place.z, SHRINE_COLOR, 1.2);
          this.ring(place.x, place.z, SHRINE_COLOR, 4, 0.7);
          this.particles.burst(place.x, 1, place.z, glow(SHRINE_COLOR, 1.6), 40, 5, 0.45);
          break;
        }
        case 'shrinesAppear':
        case 'phase':
          break;
      }
    }
  }

  /** Un chorro de partículas de un punto a otro, que llega en medio segundo. */
  private stream(from: Vec2, to: Vec2, color: THREE.Color): void {
    const time = 0.55;
    for (let i = 0; i < 26; i++) {
      const jitter = () => (Math.random() - 0.5) * 1.2;
      this.particles.emit({
        x: from.x + jitter() * 0.3,
        y: 1,
        z: from.z + jitter() * 0.3,
        vx: (to.x - from.x) / time + jitter(),
        vy: 0.6 + Math.random(),
        vz: (to.z - from.z) / time + jitter(),
        color: glow(color, 1.8),
        life: time,
        size: 0.35,
      });
    }
  }

  /** Partículas continuas de un mago según sus estados: llamas si se quema, huellas si lo rastrean… */
  aura(wizard: Wizard, x: number, z: number, deltaSeconds: number): void {
    const chance = deltaSeconds * 30;
    if (wizard.statuses.burn && Math.random() < chance) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.6,
        y: 0.4 + Math.random() * 1.2,
        z: z + (Math.random() - 0.5) * 0.6,
        vy: 1.4,
        color: glow(elementColor('brasa'), 1.5),
        life: 0.5,
        size: 0.35,
        gravity: 1,
      });
    }
    if (wizard.statuses.regen && Math.random() < chance * 0.3) {
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.6,
        y: 0.3 + Math.random() * 1.4,
        z: z + Math.sin(angle) * 0.6,
        vx: -Math.sin(angle) * 1.2,
        vy: 0.4,
        vz: Math.cos(angle) * 1.2,
        color: glow(elementColor('raiz'), 1.4),
        life: 0.7,
        size: 0.3,
      });
    }
    if (wizard.statuses.veiled && Math.random() < chance * 0.3) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.6,
        y: 0.3 + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 0.6,
        vy: 0.5,
        color: elementColor('umbra').clone().multiplyScalar(0.5),
        life: 0.9,
        size: 0.45,
      });
    }
    if (wizard.statuses.silenced && Math.random() < chance * 0.4) {
      // Chispas violetas que giran sobre la cabeza: no puede tejer.
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.35,
        y: 2.3,
        z: z + Math.sin(angle) * 0.35,
        vx: -Math.sin(angle) * 1.5,
        vz: Math.cos(angle) * 1.5,
        color: glow(elementColor('umbra'), 2),
        life: 0.35,
        size: 0.22,
      });
    }
    if (wizard.statuses.weak && Math.random() < chance * 0.3) {
      // Esporas que se le pegan y caen.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.7,
        y: 1.6 + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.7,
        vy: -0.6,
        color: glow(Math.random() < 0.5 ? elementColor('raiz') : elementColor('umbra'), 0.9),
        life: 0.9,
        size: 0.35,
      });
    }
    if (wizard.statuses.blind && Math.random() < chance * 0.5) {
      // Niebla negra en la cabeza.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.4,
        y: 1.8 + Math.random() * 0.3,
        z: z + (Math.random() - 0.5) * 0.4,
        vy: 0.2,
        color: elementColor('umbra').clone().multiplyScalar(0.6),
        life: 0.8,
        size: 0.7,
      });
    }
    if (wizard.statuses.haste && Math.random() < chance * 0.5) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.5,
        y: 0.15,
        z: z + (Math.random() - 0.5) * 0.5,
        vy: 0.6,
        color: glow(elementColor('marea'), 1.3),
        life: 0.35,
        size: 0.25,
      });
    }
    if (wizard.statuses.asleep && Math.random() < chance * 0.15) {
      // Burbujas violetas que suben despacio: está dormido.
      this.particles.emit({
        x: x + 0.2,
        y: 2.2,
        z,
        vx: 0.3,
        vy: 0.7,
        color: glow(elementColor('umbra'), 1.6),
        life: 1.2,
        size: 0.35,
      });
    }
    if (wizard.statuses.phased && Math.random() < chance * 0.5) {
      // Se deshace en humo y chispas al caminar a través de todo.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.7,
        y: 0.3 + Math.random() * 1.6,
        z: z + (Math.random() - 0.5) * 0.7,
        vy: 0.3,
        color:
          Math.random() < 0.7
            ? elementColor('umbra').clone().multiplyScalar(0.7)
            : glow(elementColor('tormenta'), 1.2),
        life: 0.6,
        size: 0.45,
      });
    }
    if (wizard.statuses.soaked && Math.random() < chance * 0.4) {
      // Gotas que le caen encima.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.6,
        y: 2,
        z: z + (Math.random() - 0.5) * 0.6,
        vy: -2,
        color: glow(elementColor('marea'), 1.4),
        life: 0.5,
        size: 0.22,
        gravity: -6,
      });
    }
    const st = wizard.statuses;
    if (st.quickened && Math.random() < chance * 0.4) {
      // Chispas doradas que giran rápido en las manos: teje más rápido.
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.5,
        y: 1.2,
        z: z + Math.sin(angle) * 0.5,
        vx: -Math.sin(angle) * 3,
        vy: 0.8,
        vz: Math.cos(angle) * 3,
        color: glow(elementColor('brasa'), 1.8),
        life: 0.3,
        size: 0.2,
      });
    }
    if (st.sluggish && Math.random() < chance * 0.3) {
      // Vaho gris pegado a las manos: teje más lento.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.8,
        y: 1 + Math.random() * 0.4,
        z: z + (Math.random() - 0.5) * 0.8,
        vy: 0.1,
        color: new THREE.Color('#8a8fa0').multiplyScalar(0.6),
        life: 1,
        size: 0.6,
      });
    }
    if (st.warded && Math.random() < chance * 0.3) {
      // Destellos claros que suben: no le entra nada dañino.
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.6,
        y: 0.2,
        z: z + Math.sin(angle) * 0.6,
        vy: 2,
        color: glow(new THREE.Color('#dff6ff'), 1.4),
        life: 0.7,
        size: 0.25,
      });
    }
    if (st.exposed && Math.random() < chance * 0.4) {
      // Gotas de ácido verde que le chorrean: recibe más daño.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.6,
        y: 1.2 + Math.random() * 0.8,
        z: z + (Math.random() - 0.5) * 0.6,
        vy: -0.5,
        color: glow(new THREE.Color('#9be22d'), 1.4),
        life: 0.6,
        size: 0.22,
        gravity: -4,
      });
    }
    if (st.combusting && Math.random() < chance * 0.3) {
      // Brasas que le salen del pecho: tejer le quema.
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.3,
        y: 1.3,
        z: z + (Math.random() - 0.5) * 0.3,
        vx: (Math.random() - 0.5) * 1.5,
        vy: 1.2,
        vz: (Math.random() - 0.5) * 1.5,
        color: glow(Math.random() < 0.5 ? elementColor('brasa') : elementColor('umbra'), 1.8),
        life: 0.4,
        size: 0.25,
      });
    }
    if (st.plague && Math.random() < chance * 0.5) {
      // Una nube verdosa y sucia que lo rodea: contagia.
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.7,
        y: 0.4 + Math.random() * 1.4,
        z: z + Math.sin(angle) * 0.7,
        vy: 0.2,
        color: new THREE.Color('#6f8a2a').multiplyScalar(0.8),
        life: 1,
        size: 0.55,
      });
    }
    if (st.linked && Math.random() < chance * 0.25) {
      // Hilos de vida rojos que suben en espiral.
      const angle = (performance.now() / 150) % (Math.PI * 2);
      this.particles.emit({
        x: x + Math.cos(angle) * 0.55,
        y: 0.4 + Math.random() * 1.4,
        z: z + Math.sin(angle) * 0.55,
        vy: 0.8,
        color: glow(new THREE.Color('#ff5a6a'), 1.6),
        life: 0.6,
        size: 0.22,
      });
    }
    if (st.magma && Math.random() < chance * 0.25) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.7,
        y: 0.3 + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 0.7,
        vy: 1.2,
        color: glow(Math.random() < 0.5 ? elementColor('brasa') : new THREE.Color('#ff5a1f'), 1.6),
        life: 0.5,
        size: 0.35,
        gravity: 1,
      });
    }
    if (st.surfing && Math.random() < chance) {
      // Una ola que lo lleva: espuma y agua alrededor de los pies.
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.7,
        y: 0.2 + Math.random() * 0.6,
        z: z + Math.sin(angle) * 0.7,
        vx: Math.cos(angle) * 1.5,
        vy: 1.5,
        vz: Math.sin(angle) * 1.5,
        color: glow(Math.random() < 0.4 ? new THREE.Color('#e6f4ff') : elementColor('marea'), 1.4),
        life: 0.5,
        size: 0.4,
        gravity: 5,
      });
    }
    if (st.deepRooted && Math.random() < chance * 0.25) {
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.9,
        y: 0.05,
        z: z + Math.sin(angle) * 0.9,
        vy: 0.4,
        color: glow(elementColor('raiz'), 1.2),
        life: 0.8,
        size: 0.3,
      });
    }
    if (st.panther && Math.random() < chance * 0.6) {
      this.particles.emit({
        x: x + (Math.random() - 0.5) * 0.8,
        y: 0.3 + Math.random() * 0.8,
        z: z + (Math.random() - 0.5) * 0.8,
        vy: 0.3,
        color: elementColor('umbra').clone().multiplyScalar(0.7),
        life: 0.6,
        size: 0.5,
      });
    }
    if (st.hunting && Math.random() < chance * 0.3) {
      this.particles.emit({
        x,
        y: 2.3,
        z,
        vx: (Math.random() - 0.5) * 2,
        vz: (Math.random() - 0.5) * 2,
        color: glow(elementColor('tormenta'), 1.6),
        life: 0.4,
        size: 0.2,
      });
    }
    if (st.tracked && Math.random() < chance * 0.2) {
      // Huellas de luz que deja al caminar.
      this.particles.emit({
        x,
        y: 0.05,
        z,
        color: glow(elementColor('raiz'), 1.4),
        life: 1.5,
        size: 0.3,
      });
    }
  }

  update(deltaSeconds: number): void {
    this.shake = Math.max(0, this.shake - deltaSeconds * 3);
    this.painted.update(deltaSeconds);
    for (const flash of this.flashes) {
      if (!flash.sprite.visible) continue;
      flash.age += deltaSeconds;
      const t = flash.age / flash.duration;
      if (t >= 1) {
        flash.sprite.visible = false;
        continue;
      }
      // Se abre rápido y se apaga suave.
      flash.sprite.scale.setScalar(flash.size * (0.5 + 0.5 * Math.sqrt(t)));
      flash.sprite.material.opacity = (1 - t) * (1 - t);
    }
    for (const art of this.arts) {
      if (!art.sprite.visible) continue;
      art.age += deltaSeconds;
      const t = art.age / art.duration;
      if (t >= 1) {
        art.sprite.visible = false;
        continue;
      }
      // Brota rápido, se queda y se apaga en el último tercio.
      const grow = Math.min(1, t * 6);
      art.sprite.scale.set(art.size * (0.7 + 0.3 * grow), art.size * grow, 1);
      art.sprite.position.y += art.rise * deltaSeconds;
      art.sprite.material.opacity = t < 0.66 ? grow : (1 - t) / 0.34;
    }
    for (const ring of this.rings) {
      if (!advance(ring, deltaSeconds)) continue;
      const t = ring.age / ring.duration;
      const size = (ring.mesh.userData.size as number) * (0.2 + t * 0.8);
      ring.mesh.scale.setScalar(size);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }
    for (const beam of this.beams) {
      if (!advance(beam, deltaSeconds)) continue;
      const t = beam.age / beam.duration;
      (beam.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      const width = beam.mesh.userData.thread ? 0.5 : 1 + (1 - t) * 2;
      beam.mesh.scale.x = width;
      beam.mesh.scale.y = width;
    }
    for (const scorch of this.scorches) {
      if (!advance(scorch, deltaSeconds)) continue;
      const t = scorch.age / scorch.duration;
      // Queda firme y se apaga en el último tercio.
      (scorch.mesh.material as THREE.MeshBasicMaterial).opacity = t < 0.66 ? 1 : (1 - t) / 0.34;
    }
    // Las hebras de las columnas suben.
    this.columnTexture.offset.y -= deltaSeconds * 1.6;
    for (const column of this.columns) {
      if (!advance(column, deltaSeconds)) continue;
      const t = column.age / column.duration;
      (column.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.7;
      const width = ((column.mesh.userData.width as number | undefined) ?? 1) * (1 - t * 0.6);
      column.mesh.scale.set(width, 1, width);
    }
  }

  /** Sacude la cámara si el jugador está cerca de un golpe. */
  private shakeNear(player: Wizard | undefined, pos: Vec2, reach: number): void {
    if (player && Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) < reach) {
      this.shake = Math.min(1, this.shake + 0.35);
    }
  }

  flash(x: number, y: number, z: number, color: THREE.Color, size: number, duration: number): void {
    let flash = this.flashes.find((f) => !f.sprite.visible);
    if (!flash) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flashTexture,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
        }),
      );
      this.scene.add(sprite);
      flash = { sprite, age: 0, duration, size };
      this.flashes.push(flash);
    }
    flash.age = 0;
    flash.duration = duration;
    flash.size = size;
    flash.sprite.visible = true;
    flash.sprite.position.set(x, y, z);
    // El centro casi blanco y el borde del color del elemento.
    // Con la magia pintada (prueba) el destello es un toque: el golpe lo cuenta el estallido.
    flash.sprite.material.color.copy(
      paintedStyle.on ? glow(color, 0.5) : glow(color.clone().lerp(WHITE, 0.35), 2.6),
    );
  }

  /**
   * La imagen de un Gran hechizo, un momento: brota desde `center` (0,5 / 0 es apoyada en el
   * suelo) y se apaga sola. `rise` la hace subir (metros por segundo).
   */
  art(
    art: GreatArt,
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    size: number,
    duration: number,
    center: readonly [number, number] = [0.5, 0.5],
    rise = 0,
  ): void {
    let item = this.arts.find((a) => !a.sprite.visible);
    if (!item) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
        }),
      );
      this.scene.add(sprite);
      item = { sprite, age: 0, duration, size, rise };
      this.arts.push(item);
    }
    item.age = 0;
    item.duration = duration;
    item.size = size;
    item.rise = rise;
    item.sprite.visible = true;
    item.sprite.position.set(x, y, z);
    item.sprite.center.set(center[0], center[1]);
    item.sprite.scale.set(size, 0.01, 1);
    item.sprite.material.map = greatTexture(art);
    item.sprite.material.color.copy(glow(color, 1.6));
  }

  /** Una marca en el suelo (quemada, helada, mojada...), de `size` metros de ancho. */
  scorch(x: number, z: number, size: number, duration = 4, mark: MarkName = 'ceniza'): void {
    let item = this.scorches.find((s) => !s.mesh.visible);
    if (!item) {
      if (this.scorches.length < MAX_SCORCHES) {
        const mesh = new THREE.Mesh(this.scorchGeometry, this.scorchMaterial.clone());
        mesh.renderOrder = 1;
        this.scene.add(mesh);
        item = { mesh, age: 0, duration };
        this.scorches.push(item);
      } else {
        item = this.scorches.reduce((a, b) => (a.age > b.age ? a : b));
      }
    }
    item.age = 0;
    item.duration = duration;
    item.mesh.visible = true;
    item.mesh.position.set(x, 0.035, z);
    item.mesh.rotation.y = Math.random() * Math.PI * 2;
    item.mesh.scale.set(size, 1, size);
    const material = item.mesh.material as THREE.MeshBasicMaterial;
    const map = markTexture(mark);
    if (material.map !== map) material.map = map;
    // La ceniza se apaga hacia la noche; las demás ya vienen oscuras.
    material.color.set(MARK_TINT[mark]);
  }

  ring(x: number, z: number, color: THREE.Color, size: number, duration: number): void {
    const ring = this.take(this.rings, this.ringGeometry, duration, this.ringTexture);
    ring.mesh.position.set(x, 0.06, z);
    ring.mesh.userData.size = size;
    // Pintada (prueba), la onda es un toque de luz en el suelo, no un aro de neón.
    (ring.mesh.material as THREE.MeshBasicMaterial).color.copy(
      glow(color, paintedStyle.on ? 0.55 : 1.8),
    );
  }

  beam(
    from: { x: number; z: number },
    to: { x: number; z: number },
    color: THREE.Color,
    duration: number,
    /** Altura de donde sale: la mano de un mago o la punta de un tótem. */
    fromHeight = 1.5,
    /** Fino y tenue: un hilo que no se enciende con el resplandor. */
    thread = false,
  ): void {
    const beam = this.take(this.beams, this.beamGeometry, duration);
    beam.mesh.userData.thread = thread;
    const start = new THREE.Vector3(from.x, fromHeight, from.z);
    const end = new THREE.Vector3(to.x, HIT_HEIGHT, to.z);
    beam.mesh.position.copy(start);
    beam.mesh.lookAt(end);
    beam.mesh.scale.set(1, 1, start.distanceTo(end));
    (beam.mesh.material as THREE.MeshBasicMaterial).color.copy(
      glow(color, thread ? 0.5 : paintedStyle.on ? 0.8 : 2.5),
    );
  }

  column(x: number, z: number, color: THREE.Color, duration: number, width = 1): void {
    const column = this.take(this.columns, this.columnGeometry, duration, this.columnTexture);
    column.mesh.position.set(x, 3, z);
    column.mesh.userData.width = width;
    (column.mesh.material as THREE.MeshBasicMaterial).color.copy(glow(color, 1.5));
  }

  private take(
    pool: Timed[],
    geometry: THREE.BufferGeometry,
    duration: number,
    map: THREE.Texture | null = null,
  ): Timed {
    let item = pool.find((p) => !p.mesh.visible);
    if (!item) {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          map,
          alphaMap: map === this.columnTexture ? this.columnFade : null,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          forceSinglePass: true,
        }),
      );
      this.scene.add(mesh);
      item = { mesh, age: 0, duration };
      pool.push(item);
    }
    item.age = 0;
    item.duration = duration;
    item.mesh.visible = true;
    item.mesh.scale.setScalar(1);
    return item;
  }
}

/** Avanza un efecto; devuelve false si ya terminó o no está en uso. */
/** Dónde está una invocación (para saber de dónde vino su golpe). */
function summonPos(state: MatchState, id: number): Vec2 | undefined {
  for (const spell of state.spells)
    if (spell.kind === 'summon' && spell.id === id) return spell.pos;
  return undefined;
}

function advance(item: Timed, deltaSeconds: number): boolean {
  if (!item.mesh.visible) return false;
  item.age += deltaSeconds;
  if (item.age >= item.duration) {
    item.mesh.visible = false;
    return false;
  }
  return true;
}
