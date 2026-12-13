/**
 * Vitrina de la arena (no entra al juego publicado): arma la escena de verdad con una partida de
 * la IA y deja que `prueba/arena.mjs` saque capturas desde varias cámaras y en cada fase de la
 * ronda, y cuente las llamadas de dibujo. Sirve para revisar el escenario sin jugar.
 *
 * Se maneja con `window.crisolArena.shot({ map, phase, view, quality })`, que dibuja unos
 * cuadros y devuelve las llamadas de dibujo y los triángulos del último.
 */
import { DUEL_RULES, GAME_RULES, OUTFITS, occludedStrength, ROBE_COLORS } from '@crisol/content';
import { BotController, type RoundPhase } from '@crisol/core';
import { LocalMatch, type MatchOptions, PLAYER_ID } from '../game/LocalMatch';
import type { QualityName } from '../game/MatchPerfLog';
import { GameScene } from '../render/GameScene';
import { WizardView } from '../render/WizardView';

export interface ArenaShot {
  readonly map: 'plaza' | 'jungla';
  readonly phase: RoundPhase;
  /**
   * jugador: la cámara de la partida; lejos: a ras de suelo mirando el horizonte; alto: desde
   * arriba; centro: desde el borde del mapa mirando hacia la plaza; tapado: un rival detrás de
   * un árbol (o un pilar en la plaza), para ver su silueta de color.
   */
  readonly view: 'jugador' | 'lejos' | 'alto' | 'centro' | 'tapado' | 'bajo-arbol';
  readonly quality: QualityName;
  /** En falso, sin la silueta de los magos tapados (para comparar el antes y el después). */
  readonly occluded?: boolean;
}

const TEAM_COLORS = ['#f2c14e', '#5aa9e6', '#e85d75', '#7bd389'];
const STEP_SECONDS = 1 / 30;

async function setup() {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const view = new GameScene(canvas, GAME_RULES, PLAYER_ID);
  const matches = new Map<string, { match: LocalMatch; wizards: Map<number, WizardView> }>();
  let time = 0;

  const matchFor = (map: ArenaShot['map']) => {
    const known = matches.get(map);
    if (known) return known;
    const rules = map === 'plaza' ? DUEL_RULES : GAME_RULES;
    const options: MatchOptions = {
      mode: map === 'plaza' ? { kind: 'duel' } : { kind: 'teams', size: 2 },
      deathRule: 'out',
      affinity: null,
      botLevel: 'duelist',
    };
    const match = new LocalMatch(options, rules, new BotController(7, rules), 20261209);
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
    const entry = { match, wizards };
    matches.set(map, entry);
    return entry;
  };

  const shot = async (options: ArenaShot) => {
    const rules = options.map === 'plaza' ? DUEL_RULES : GAME_RULES;
    const { match, wizards } = matchFor(options.map);
    for (const [key, other] of matches) {
      for (const w of other.wizards.values()) w.group.visible = key === options.map;
    }
    view.scene.traverse((object) => {
      if (object.name === 'silueta-tapado') object.visible = options.occluded !== false;
    });
    view.useRules(rules);
    view.applyQuality(options.quality);
    await view.warmUp(true);
    view.arena.setPhase(options.phase, true);
    // Unos pasos para que la IA se mueva un poco y la escena se asiente.
    for (let i = 0; i < 45; i++) {
      match.step();
      time += STEP_SECONDS;
      const state = match.state;
      const hide = options.view === 'tapado' ? hidingSpot(rules) : null;
      const hiding = state.wizards.find((w) => w.team !== match.player.team);
      const under = options.view === 'bajo-arbol' ? underTree(rules) : null;
      for (const wizard of state.wizards) {
        const at =
          under && wizard.id === PLAYER_ID
            ? under
            : hide && wizard.id === PLAYER_ID
              ? hide.player
              : hide && wizard === hiding
                ? hide.rival
                : wizard.pos;
        const wizardView = wizards.get(wizard.id);
        if (!wizardView) continue;
        // Como en partida: la silueta de los tapados solo de cerca (y siempre la tuya).
        const me = hide ? hide.player : match.player.pos;
        wizardView.occludedReach = occludedStrength(
          Math.hypot(at.x - me.x, at.z - me.z),
          wizard.id === PLAYER_ID || wizard === hiding,
        );
        wizardView.update(wizard, at.x, at.z, time, STEP_SECONDS, rules, false);
      }
      view.zone.update(rules.arenaRadius, time);
      view.creatures.sync(
        state,
        () => '#ffffff',
        time,
        STEP_SECONDS,
        view.camera.position,
        (_, pos) => pos,
      );
      const at = under ?? match.player.pos;
      view.rig.update(at, null, STEP_SECONDS);
      if (options.view === 'lejos') {
        view.camera.position.set(at.x, 1.6, at.z + 4);
        view.camera.lookAt(at.x, 6, at.z - 30);
      } else if (options.view === 'centro') {
        view.camera.position.set(2, 2.2, rules.arenaRadius - 3);
        view.camera.lookAt(0, 9, 0);
      } else if (hide) {
        view.camera.position.set(hide.camera.x, 3.4, hide.camera.z);
        view.camera.lookAt(hide.rival.x, 1.1, hide.rival.z);
      } else if (options.view === 'alto') {
        view.camera.position.set(0, 34, rules.arenaRadius + 6);
        view.camera.lookAt(0, 0, 0);
      }
      view.follow(at);
      view.renderer.info.reset();
      view.render(time, STEP_SECONDS, STEP_SECONDS, at);
    }
    const info = view.renderer.info.render;
    // Triángulos por pieza (lo visible, sin contar si queda fuera de cuadro): dónde se va el gasto.
    const pieces: Record<string, number> = {};
    view.scene.traverseVisible((object) => {
      const mesh = object as {
        isMesh?: boolean;
        geometry?: {
          index: { count: number } | null;
          attributes: { position?: { count: number } };
        };
        count?: number;
        name: string;
        type: string;
      };
      if (!mesh.isMesh || !mesh.geometry) return;
      const per = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position?.count ?? 0) / 3;
      const key = mesh.name || mesh.type;
      pieces[key] = (pieces[key] ?? 0) + Math.round(per * (mesh.count ?? 1));
    });
    const top = Object.entries(pieces)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
    return { calls: info.calls, triangles: info.triangles, top };
  };

  // Que bajen las piezas de Meshy (ver `render/arena/props.ts`) antes de la primera captura.
  await new Promise((resolve) => setTimeout(resolve, 4000));
  (window as Window & { crisolArena?: unknown }).crisolArena = { shot, ready: true };
}

/**
 * Dónde se esconde el rival en la vista "tapado": detrás del obstáculo más cercano al centro,
 * con el jugador y la cámara del otro lado.
 */
function hidingSpot(rules: typeof GAME_RULES) {
  const obstacles = rules.map.obstacles.filter((o) => o.kind !== 'rock');
  const pool = obstacles.length > 0 ? obstacles : rules.map.obstacles;
  const o = [...pool].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  if (!o) return null;
  const length = Math.hypot(o.x, o.z) || 1;
  // De el obstáculo hacia el centro (o hacia +z si está justo en el centro).
  const dx = length > 0.01 ? -o.x / length : 0;
  const dz = length > 0.01 ? -o.z / length : 1;
  const side = { x: -dz, z: dx };
  return {
    rival: {
      x: o.x - dx * (o.radius + 0.7) + side.x * 0.25,
      z: o.z - dz * (o.radius + 0.7) + side.z * 0.25,
    },
    player: {
      x: o.x + dx * (o.radius + 3.5) - side.x * 1.2,
      z: o.z + dz * (o.radius + 3.5) - side.z * 1.2,
    },
    camera: { x: o.x + dx * (o.radius + 7.5), z: o.z + dz * (o.radius + 7.5) },
  };
}

/** Justo detrás del árbol más cercano al centro, visto desde la cámara: la copa tapa al jugador. */
function underTree(rules: typeof GAME_RULES) {
  const trees = rules.map.obstacles.filter((o) => o.kind === 'tree');
  const o = [...trees].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  return o ? { x: o.x, z: o.z - o.radius - 0.6 } : null;
}

setup().catch((error: unknown) => {
  (window as Window & { crisolArenaError?: string }).crisolArenaError = String(error);
});
