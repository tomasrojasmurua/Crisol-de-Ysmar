import { BOT_PROFILES, COMBOS, rulesForMode, SPELL_NAMES } from '@crisol/content';
import {
  BotController,
  type ChainLink,
  createMatch,
  duelSetup,
  ELEMENT_IDS,
  type Intent,
  type MatchState,
  SPELL_WEAVES,
  type SpellId,
  stepMatch,
  TICK_RATE,
} from '@crisol/core';

/**
 * Cuánto rinde cada seguidilla del Grimorio (`rules.chains`): saca fotos de duelos reales
 * entre Maestros y, desde cada una, prueba lanzar los dos hechizos seguidos, cada uno solo y
 * ninguno. La sinergia es el daño de la seguidilla menos lo que harían los dos por separado:
 * si es cercana a 0, rematar no rinde más que lanzarlos sueltos. También cuenta en cuántas el
 * remate pegó a tiempo (y se llevó el premio). Mide daño en 6 s contra un Duelista; las
 * seguidillas de control o de escape valen por otra cosa.
 * Uso: pnpm sinergias [duelos] [semilla inicial]
 */
const duels = Number(process.argv[2] ?? 12);
const firstSeed = Number(process.argv[3] ?? 500);
const RULES = rulesForMode({ kind: 'duel' });
/** Cada cuánto se saca una foto del duelo: 4 s. */
const SNAPSHOT_EVERY = TICK_RATE * 4;
/**
 * Cuánto se juega cada prueba: 6 s, para que alcancen a pegar los dos aunque el remate espere
 * a que descanse un elemento que se repite.
 */
const TRIAL_TICKS = TICK_RATE * 6;
/** Pausa entre el primer hechizo y el remate: lo que tarda en pensar el Maestro. */
const THINK_TICKS = 8;
/** Pasos entre toque y toque. */
const TAP_TICKS = 2;

const snapshots: MatchState[] = [];
for (let k = 0; k < duels; k++) {
  const seed = firstSeed + k;
  const state: MatchState = createMatch(duelSetup(seed, RULES), RULES);
  const bots = new Map(
    state.wizards.map((w) => [
      w.id,
      new BotController(seed * 31 + w.id, RULES, BOT_PROFILES.master),
    ]),
  );
  while (state.winnerTeam === null && state.tick < TICK_RATE * 120) {
    const intents = new Map(
      state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
    );
    stepMatch(state, intents, RULES);
    if (state.tick % SNAPSHOT_EVERY !== 0) continue;
    const [me, foe] = state.wizards;
    if (!me || !foe || me.hp <= 0 || foe.hp <= 0 || me.channel) continue;
    if (Math.hypot(me.pos.x - foe.pos.x, me.pos.z - foe.pos.z) < 10) {
      snapshots.push(structuredClone(state));
    }
  }
}

/**
 * Juega una prueba desde la foto: el primer mago lanza `first` (si hay) y, después de pensar,
 * `second`; sin `first`, lanza `second` en el paso `secondAt`. Da el daño hecho y en qué paso
 * empezó a tejer el segundo.
 */
function trial(
  snapshot: MatchState,
  first: SpellId | null,
  second: SpellId | null,
  secondAt: number,
): { readonly dealt: number; readonly secondStart: number; readonly rewarded: boolean } {
  const state = structuredClone(snapshot);
  const me = state.wizards[0];
  const foe = state.wizards[1];
  if (!me || !foe) return { dealt: 0, secondStart: 0, rewarded: false };
  for (const e of ELEMENT_IDS) me.fatigue[e] = 0;
  me.weave = [];
  const rival = new BotController(77, RULES, BOT_PROFILES.duelist);
  const queue: (SpellId | 'think')[] = [];
  if (first) queue.push(first);
  if (first && second) queue.push('think');
  if (second) queue.push(second);
  const steps: { readonly intent: Intent | null; readonly second: boolean }[] = [];
  for (const item of queue) {
    if (item === 'think') {
      for (let i = 0; i < THINK_TICKS; i++) steps.push({ intent: null, second: false });
      continue;
    }
    const isSecond = item === second && (first === null || steps.length > 0);
    for (const element of SPELL_WEAVES[item]) {
      steps.push({ intent: { kind: 'weave', element }, second: isSecond });
    }
    steps.push({ intent: { kind: 'cast', dirX: 0, dirZ: 0 }, second: isSecond });
  }
  const start = foe.hp;
  let wait = first ? 0 : secondAt;
  let secondStart = -1;
  let rewarded = false;
  for (let t = 0; t < TRIAL_TICKS && state.winnerTeam === null; t++) {
    const mine: Intent[] = [{ kind: 'move', x: 0, z: 0 }];
    const woven = me.weave.length;
    let step: (typeof steps)[number] | undefined;
    if (wait > 0) wait--;
    else if (!me.channel && steps.length > 0) {
      step = steps.shift();
      if (step?.intent?.kind === 'cast') {
        const dx = foe.pos.x - me.pos.x;
        const dz = foe.pos.z - me.pos.z;
        const len = Math.hypot(dx, dz) || 1;
        mine.push({ kind: 'cast', dirX: dx / len, dirZ: dz / len });
      } else if (step?.intent) mine.push(step.intent);
      wait = step?.intent ? TAP_TICKS : 0;
    }
    stepMatch(
      state,
      new Map([
        [me.id, mine],
        [foe.id, rival.intentsFor(state, foe)],
      ]),
      RULES,
    );
    // Si no pudo tejer (el elemento descansa, o está quieto en el Ataúd), lo intenta de nuevo.
    if (step?.intent?.kind === 'weave' && me.weave.length === woven) {
      steps.unshift(step);
      wait = 0;
    } else if (step?.second && secondStart < 0) secondStart = t;
    if (state.events.some((e) => e.type === 'finisher' && e.sourceId === me.id)) rewarded = true;
  }
  return {
    dealt: start - Math.max(0, foe.hp),
    secondStart: Math.max(0, secondStart),
    rewarded,
  };
}

interface Row {
  readonly name: string;
  readonly synergy: number;
  readonly together: number;
  readonly alone: number;
  readonly landed: number;
}
const rows: Row[] = [];
let skipped = 0;
const COMBO_NAMES = new Map(COMBOS.map((c) => [c.id, c.name]));
for (const [from, links] of Object.entries(RULES.chains.links) as [
  SpellId,
  readonly ChainLink[],
][]) {
  for (const { to, level, combo } of links) {
    // Las de "cualquiera de un elemento" no se miden (hoy no hay ninguna fuera de las reacciones).
    if ((ELEMENT_IDS as readonly string[]).includes(to)) {
      skipped++;
      continue;
    }
    const finisher = to as SpellId;
    let synergy = 0;
    let together = 0;
    let alone = 0;
    let landed = 0;
    for (const snapshot of snapshots) {
      const both = trial(snapshot, from, finisher, 0);
      if (both.rewarded) landed++;
      const none = trial(snapshot, null, null, 0).dealt;
      const a = trial(snapshot, from, null, 0).dealt;
      const b = trial(snapshot, null, finisher, both.secondStart).dealt;
      synergy += both.dealt - a - b + none;
      together += both.dealt - none;
      alone += b - none;
    }
    const n = Math.max(1, snapshots.length);
    rows.push({
      name: `${'★'.repeat(level)} ${COMBO_NAMES.get(combo) ?? combo}: ${SPELL_NAMES[from]} > ${SPELL_NAMES[finisher]}`,
      synergy: synergy / n,
      together: together / n,
      alone: alone / n,
      landed: landed / n,
    });
  }
}

rows.sort((a, b) => b.synergy - a.synergy);
console.log(`Sinergia de ${rows.length} seguidillas en ${snapshots.length} fotos de duelo`);
console.log(
  '(daño extra de lanzarlas seguidas frente a sueltas; seguidas y remate solo, en vida; en cuántas el remate pegó con premio)',
);
for (const row of rows) {
  console.log(
    `  ${row.name.padEnd(62)} ${row.synergy.toFixed(1).padStart(6)}   seguidas ${row.together.toFixed(1).padStart(5)}   remate solo ${row.alone.toFixed(1).padStart(5)}   pega ${Math.round(row.landed * 100)}%`.padStart(
      3,
    ),
  );
}
const paying = rows.filter((r) => r.synergy >= 2).length;
console.log(`Rinden al menos 2 de vida extra: ${paying} de ${rows.length}.`);
if (skipped > 0) console.log(`Sin medir (cualquiera de un elemento): ${skipped}.`);
