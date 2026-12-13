import { GAME_RULES } from '@crisol/content';
import { createMatch, type GameRules, type Intent, type MatchState, stepMatch, type ElementId } from '@crisol/core';
const RULES: GameRules = { ...GAME_RULES, map: { obstacles: [], camps: [], guardianLair: null }, beasts: { ...GAME_RULES.beasts, count: 0 }, shrines: { ...GAME_RULES.shrines, count: 0 } };
const W = (els: ElementId[], dx = 0, dz = 1): Intent[] => [...els.map((e): Intent => ({ kind: 'weave', element: e })), { kind: 'cast', dirX: dx, dirZ: dz }];
function run(name: string, dist: number, script: Record<number, [number, Intent[]][]>, ticks = 240, report?: (s: MatchState) => string) {
  const s = createMatch({ seed: 3, deathRule: 'out', wizards: [{ team: 0, spawn: { x: 0, z: 0 } }, { team: 1, spawn: { x: 0, z: dist } }] }, RULES);
  const [a, b] = s.wizards; const log: string[] = [];
  for (let t = 0; t < ticks; t++) {
    const im = new Map<number, Intent[]>();
    for (const [who, intents] of script[t] ?? []) im.set(s.wizards[who].id, intents);
    stepMatch(s, im, RULES);
    for (const e of s.events) {
      if (e.type === 'hit' && e.amount >= 1) log.push(`${(t/30).toFixed(2)}s golpe ${e.sourceId}->${e.targetId} ${e.amount.toFixed(0)}`);
      if (e.type === 'clash') log.push(`${(t/30).toFixed(2)}s CHOQUE`);
      if (e.type === 'summonGone') log.push(`${(t/30).toFixed(2)}s cae invocación ${e.summon}`);
      if (e.type === 'combo') log.push(`${(t/30).toFixed(2)}s reacción ${e.combo}`);
      if (e.type === 'cast') log.push(`${(t/30).toFixed(2)}s lanza ${e.wizardId} ${e.weave.join('>')}`);
    }
    if (report && t % 30 === 0) log.push(`${t/30}s ${report(s)}`);
  }
  console.log(`\n## ${name}\nA hp ${a.hp.toFixed(0)} · B hp ${b.hp.toFixed(0)}\n` + log.slice(0, 40).join('\n'));
}
const back = { x: 0, z: -1 };
// A: B lanza Bola ígnea a A; A responde con Maremoto hacia B.
run('Maremoto contra Bola ígnea', 12, { 0: [[1, W(['brasa', 'brasa'], 0, -1)]], 3: [[0, W(['marea', 'marea', 'tormenta'])]] }, 120);
run('Ola de Corriente/Salpicón? Chispa de Marea no existe: Géiser? -> Muro de hielo contra Bola', 12, { 0: [[1, W(['brasa', 'brasa'], 0, -1)]], 3: [[0, W(['marea', 'marea'])]] }, 120);
// B: B invoca Guardián de musgo; A le tira Bola ígnea.
run('Bola ígnea contra Guardián de musgo', 8, { 0: [[1, W(['raiz', 'marea'], 0, -1)]], 40: [[0, W(['brasa', 'brasa'])]] }, 200, (s) => s.spells.filter((x) => x.kind === 'summon').map((x: any) => `${x.summon}:${x.hp}`).join(','));
run('Bola ígnea contra Pararrayos', 8, { 0: [[1, W(['tormenta', 'raiz'], 0, -1)]], 40: [[0, W(['brasa', 'brasa'])]] }, 200, (s) => s.spells.filter((x) => x.kind === 'summon').map((x: any) => `${x.summon}:${x.hp}`).join(','));
run('Chispa contra Pararrayos', 8, { 0: [[1, W(['tormenta', 'raiz'], 0, -1)]], 40: [[0, W(['brasa'])]] }, 200, (s) => s.spells.filter((x) => x.kind === 'summon').map((x: any) => `${x.summon}:${x.hp}`).join(','));
// D: B lanza Lluvia de fuego; A lo silencia con Paso sombrío y se mueve.
const mv: Intent[] = [{ kind: 'move', x: 1, z: 0 }];
const scr: Record<number, [number, Intent[]][]> = { 0: [[1, W(['brasa', 'brasa', 'tormenta'], 0, -1)]], 25: [[0, W(['tormenta', 'umbra'])]] };
for (let t = 40; t < 200; t += 5) scr[t] = [[0, mv]];
run('Lluvia de fuego: ¿la corta silenciar al mago?', 5, scr, 200, (s) => `B estados ${Object.keys(s.wizards[1].statuses).join(',')} lluvia=${s.spells.some((x) => x.kind === 'fireRain')}`);
// E: Drenaje de B sobre A; A aturde a B con Conducción? usa Paso sombrío.
run('Drenaje: ¿lo corta silenciar al que drena?', 5, { 0: [[1, W(['umbra', 'brasa'], 0, -1)]], 15: [[0, W(['tormenta', 'umbra'])]] }, 120, (s) => `tether=${s.spells.some((x) => x.kind === 'tether')}`);
// F: Ceguera sobre A, A lanza Purificación ciego.
run('Ciego: ¿puede Purificarse?', 6, { 0: [[1, W(['umbra', 'marea'], 0, -1)]], 30: [[0, W(['marea', 'raiz', 'marea'])]] }, 90, (s) => `A ${Object.keys(s.wizards[0].statuses).join(',')}`);
// G: Brasa maldita: Chispa y luego Zarpa: ¿cuánto dura la maldición?
run('Brasa maldita', 5, { 0: [[0, W(['brasa'])]], 20: [[0, W(['umbra'])]] }, 200, (s) => `B ${Object.keys(s.wizards[1].statuses).join(',')}`);
