import { writeFileSync } from 'node:fs';
import { GAME_RULES, SPELL_NAMES } from '@crisol/content';
import {
  createMatch,
  type GameRules,
  type Intent,
  type MatchState,
  SPELL_IDS,
  SPELL_WEAVES,
  type SpellId,
  stepMatch,
} from '@crisol/core';

const RULES: GameRules = {
  ...GAME_RULES,
  map: { obstacles: [], camps: [], guardianLair: null },
  beasts: { ...GAME_RULES.beasts, count: 0 },
  shrines: { ...GAME_RULES.shrines, count: 0 },
};
const TICKS = 30 * 8;

type Mode = 'still' | 'strafe' | 'flee';

function probe(id: SpellId, mode: Mode, dist: number) {
  const state: MatchState = createMatch(
    {
      seed: 7,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 } },
        { team: 0, spawn: { x: -2, z: -1 } },
        { team: 1, spawn: { x: 0, z: dist } },
        { team: 1, spawn: { x: 2.5, z: dist + 1.5 } },
      ],
    },
    RULES,
  );
  const [me, ally, r1, r2] = state.wizards;
  ally.hp = ally.maxHp * 0.5;
  me.hp = me.maxHp * 0.8;
  const weave = SPELL_WEAVES[id];
  const castIntents: Intent[] = [
    ...weave.map((element): Intent => ({ kind: 'weave', element })),
    { kind: 'cast', dirX: 0, dirZ: 1 },
  ];
  let rivalDmg = 0;
  let firstDmgTick = -1;
  let selfDmg = 0;
  let selfHeal = 0;
  let allyHeal = 0;
  let maxShield = 0;
  let maxSpells = 0;
  const rivalStatuses = new Map<string, number>();
  const selfStatuses = new Map<string, number>();
  let hp = state.wizards.map((w) => w.hp);
  const start = { ...me.pos };
  let maxMove = 0;
  let r1Moved = 0;
  const r1start = { ...r1.pos };
  let combos: string[] = [];
  for (let t = 0; t < TICKS; t++) {
    const intents = new Map<number, Intent[]>();
    intents.set(me.id, t === 0 ? castIntents : []);
    if (mode !== 'still' && t > 0) {
      const mv: Intent = mode === 'strafe' ? { kind: 'move', x: t % 60 < 30 ? 1 : -1, z: 0 } : { kind: 'move', x: 0, z: 1 };
      intents.set(r1.id, [mv]);
      intents.set(r2.id, [mv]);
    }
    stepMatch(state, intents, RULES);
    for (const e of state.events) if (e.type === 'combo') combos.push(e.combo);
    state.wizards.forEach((w, i) => {
      const d = w.hp - (hp[i] ?? 0);
      if (w.team === 1 && d < 0) {
        rivalDmg += -d;
        if (firstDmgTick < 0) firstDmgTick = t;
      }
      if (w === me) d < 0 ? (selfDmg += -d) : (selfHeal += d);
      if (w === ally && d > 0) allyHeal += d;
    });
    hp = state.wizards.map((w) => w.hp);
    for (const w of [r1, r2]) for (const k of Object.keys(w.statuses)) rivalStatuses.set(k, (rivalStatuses.get(k) ?? 0) + 1);
    for (const k of Object.keys(me.statuses)) selfStatuses.set(k, (selfStatuses.get(k) ?? 0) + 1);
    maxShield = Math.max(maxShield, me.shield, ally.shield);
    maxSpells = Math.max(maxSpells, state.spells.length);
    maxMove = Math.max(maxMove, Math.hypot(me.pos.x - start.x, me.pos.z - start.z));
    r1Moved = Math.max(r1Moved, Math.hypot(r1.pos.x - r1start.x, r1.pos.z - r1start.z));
  }
  const fmt = (m: Map<string, number>) => [...m].map(([k, v]) => `${k}:${(v / 30).toFixed(1)}`).join(' ');
  return {
    rivalDmg: Math.round(rivalDmg),
    firstDmg: firstDmgTick < 0 ? null : +(firstDmgTick / 30).toFixed(2),
    selfDmg: Math.round(selfDmg),
    selfHeal: Math.round(selfHeal),
    allyHeal: Math.round(allyHeal),
    shield: Math.round(maxShield),
    entities: maxSpells,
    moved: +maxMove.toFixed(1),
    rivalSt: fmt(rivalStatuses),
    selfSt: fmt(selfStatuses),
    combos: [...new Set(combos)].join(','),
    rivalAlive: r1.hp > 0,
    fat: Object.fromEntries(Object.entries(me.fatigue).filter(([, v]) => v > 0)),
  };
}

const out: Record<string, unknown> = {};
for (const id of SPELL_IDS) {
  out[id] = {
    name: SPELL_NAMES[id],
    weave: SPELL_WEAVES[id].join('>'),
    still5: probe(id, 'still', 5),
    strafe5: probe(id, 'strafe', 5),
    still9: probe(id, 'still', 9),
    still2: probe(id, 'still', 2.5),
  };
}
writeFileSync(process.argv[2] ?? '/tmp/probe.json', JSON.stringify(out, null, 1));
console.log('ok', Object.keys(out).length);
