/**
 * Prueba de pantalla negra (no entra al juego publicado). En la prueba con amigos del 8 de
 * diciembre, a un celular en calidad Alta se le puso la pantalla negra justo al cerrarse el
 * Crisol: un sombreador daba NaN y el resplandor lo esparcía por todo el cuadro.
 *
 * Esta página arma la escena de verdad en Alta (sombras, resplandor y suavizado), deja a la IA
 * jugar una partida libre en la jungla y cierra la zona de punta a punta (Caza, Convergencia,
 * Duelo final y muerte súbita) con la cámara adentro, en el borde y afuera. En cada cuadro mide
 * cuánta pantalla quedó negra. La lee `prueba/pantalla.mjs` en `window.crisolPrueba`.
 */
import { GAME_RULES, OUTFITS, ROBE_COLORS } from '@crisol/content';
import { BotController, type Vec2, zoneRadiusAt } from '@crisol/core';
import * as THREE from 'three';
import { LocalMatch, PLAYER_ID } from '../game/LocalMatch';
import { GameScene } from '../render/GameScene';
import { WizardView } from '../render/WizardView';

/** Lo que mide cada cuadro: luz promedio (0 a 255) y qué parte quedó negra del todo. */
export interface FrameSample {
  readonly label: string;
  readonly mean: number;
  readonly black: number;
}

export interface ScreenTestResult {
  done: boolean;
  error: string | null;
  frames: FrameSample[];
}

const result: ScreenTestResult = { done: false, error: null, frames: [] };
(window as Window & { crisolPrueba?: ScreenTestResult }).crisolPrueba = result;

const TEAM_COLORS = ['#f2c14e', '#5aa9e6', '#e85d75', '#7bd389'];
const STEP_SECONDS = 1 / 30;

async function run(): Promise<void> {
  const rules = GAME_RULES;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const view = new GameScene(canvas, rules, PLAYER_ID);
  view.useRules(rules);
  view.applyQuality('alta');
  await view.warmUp(true);

  const match = new LocalMatch(
    { mode: { kind: 'ffa', players: 4 }, deathRule: 'out', affinity: null, botLevel: 'master' },
    rules,
    new BotController(11, rules),
    20261208,
  );
  const wizards = new Map<number, WizardView>();
  for (const wizard of match.state.wizards) {
    const look = {
      teamColor: TEAM_COLORS[(wizard.id - 1) % TEAM_COLORS.length] ?? '#ffffff',
      isPlayer: wizard.id === PLAYER_ID,
      robe: ROBE_COLORS[wizard.id % ROBE_COLORS.length]?.color ?? '#808080',
      outfit: OUTFITS[wizard.id % OUTFITS.length]?.id ?? '',
    };
    view.wizardLooks.set(wizard.id, look);
    const wizardView = new WizardView(look, rules);
    view.scene.add(wizardView.group);
    wizards.set(wizard.id, wizardView);
  }
  // Un sombreador que da NaN a propósito, como el velo en el iPhone: el resplandor no debe
  // desparramarlo. Cada celular falla distinto; esta mancha falla igual en todos.
  const stain = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 12, 8),
    new THREE.ShaderMaterial({
      uniforms: { uOne: { value: 1 } },
      vertexShader:
        'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform float uOne; void main() { gl_FragColor = vec4(vec3(sqrt(-uOne)), 1.0); }',
    }),
  );
  view.scene.add(stain);
  await view.warmUp(true);

  const gl = view.renderer.getContext();
  let time = 0;
  /** Dibuja un cuadro con la zona en `radius` y la cámara siguiendo a `focus`. */
  const frame = (radius: number, focus: Vec2 | null, label: string | null): void => {
    match.step();
    time += STEP_SECONDS;
    const state = match.state;
    for (const wizard of state.wizards) {
      wizards
        .get(wizard.id)
        ?.update(wizard, wizard.pos.x, wizard.pos.z, time, STEP_SECONDS, rules, false);
    }
    view.spells.sync(state.spells, {
      positionOf: (spell) => ('pos' in spell ? spell.pos : { x: 0, z: 0 }),
      viewerTeam: match.player.team,
      time,
      delta: STEP_SECONDS,
      wizard: (id) => state.wizards.find((w) => w.id === id),
      wizardPos: (id) => state.wizards.find((w) => w.id === id)?.pos,
    });
    view.zone.update(radius, time);
    view.creatures.sync(
      state,
      () => '#ffffff',
      time,
      STEP_SECONDS,
      view.camera.position,
      (_, pos) => pos,
    );
    const at = focus ?? match.player.pos;
    stain.position.set(at.x + 1.5, 1.2, at.z);
    view.rig.update(at, null, STEP_SECONDS);
    view.follow(at);
    view.render(time, STEP_SECONDS, STEP_SECONDS, at);
    if (label) result.frames.push({ label, ...measure(gl) });
  };

  // Que la escena se asiente (sombras, texturas, partículas) antes de medir.
  for (let i = 0; i < 20; i++) frame(rules.arenaRadius, null, null);

  const { huntEndTick, convergenceEndTick, durationTicks, suddenDeath } = rules.round;
  const end = durationTicks + suddenDeath.shrinkTicks;
  const checkpoints = 48;
  for (let i = 0; i <= checkpoints; i++) {
    const tick = Math.round((end * i) / checkpoints);
    const radius = zoneRadiusAt(tick, rules);
    const phase =
      tick < huntEndTick
        ? 'Caza'
        : tick < convergenceEndTick
          ? 'Convergencia'
          : tick < durationTicks
            ? 'Duelo final'
            : 'Muerte súbita';
    const seconds = Math.round(tick / 30);
    // La cámara con el mago, en el borde de la zona y recién afuera (donde estaba el amigo).
    frame(radius, null, `${phase} ${seconds} s, con el mago`);
    frame(radius, { x: radius * 0.95, z: 0 }, `${phase} ${seconds} s, en el borde`);
    frame(radius, { x: 0, z: -(radius + 3) }, `${phase} ${seconds} s, afuera`);
  }
}

/** Lee el cuadro recién dibujado (antes de que el navegador lo muestre y lo borre). */
function measure(gl: WebGLRenderingContext | WebGL2RenderingContext): {
  mean: number;
  black: number;
} {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const pixels = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let sum = 0;
  let black = 0;
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4 * 7) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (r < 3 && g < 3 && b < 3) black++;
    count++;
  }
  return { mean: sum / count, black: black / count };
}

run().then(
  () => {
    result.done = true;
  },
  (error: unknown) => {
    result.error =
      error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    result.done = true;
  },
);
