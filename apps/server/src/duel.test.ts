import type { MatchState } from '@crisol/core';
import type { MatchLog } from '@crisol/protocol';
import { describe, expect, it } from 'vitest';
import {
  CHOOSE_TICKS,
  DuelHost,
  HOST_SILENT_TICKS,
  INTERMISSION_TICKS,
  LOADING_TICKS,
  LOBBY_GRACE_TICKS,
  MAX_CREDIT,
  QUICK_START_TICKS,
  SILENT_TICKS,
} from './duel';

/** Una Sala que juega al tiro al empezar (la espera de la carga tiene sus propias pruebas). */
function host(): DuelHost {
  let n = 0;
  const duel = new DuelHost(7, () => `token-${++n}`);
  duel.loadingTicks = 0;
  return duel;
}

/** Juega pasos hasta que la condición se cumpla (o se acaben los pasos). */
function until(duel: DuelHost, done: () => boolean, max = 30 * 600): void {
  for (let i = 0; i < max && !done(); i++) duel.tick();
}

describe('Sala de duelo 1v1', () => {
  it('espera a que quien creó la sala empiece', () => {
    const duel = host();
    expect(duel.join({ name: 'Tomás' })?.playerId).toBe(1);
    expect(duel.inLobby).toBe(true);
    expect(duel.state).toBeNull();
    expect(duel.join({ name: 'Amigo' })?.playerId).toBe(2);
    expect(duel.inLobby).toBe(true);
    expect(duel.begin(2)).toBe(false);
    expect(duel.begin(1)).toBe(true);
    expect(duel.inLobby).toBe(false);
    expect(duel.state?.wizards).toHaveLength(2);
    expect(duel.players.map((p) => p.team)).toEqual([0, 1]);
  });

  it('si llega un tercero, la sala crece de 1 vs 1 a 2 vs 2, y así hasta 6', () => {
    const duel = host();
    for (const name of ['A', 'B', 'C']) expect(duel.join({ name })).not.toBeNull();
    expect(duel.gameMode).toEqual({ kind: 'teams', size: 2 });
    expect(duel.takeMoved().size).toBeGreaterThan(0);
    for (const name of ['D', 'E', 'F']) expect(duel.join({ name })).not.toBeNull();
    expect(duel.gameMode).toEqual({ kind: 'teams', size: 3 });
    expect(duel.join({ name: 'G' })).toBeNull();
    expect(duel.joinError).toBe('La sala está llena');
  });

  it('las intenciones de cada jugador mueven a su mago', () => {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    const start = duel.state?.wizards[0]?.pos;
    for (let i = 0; i < 10; i++) {
      duel.intents(1, [{ kind: 'move', x: 1, z: 0 }]);
      duel.tick();
    }
    expect(duel.state?.wizards[0]?.pos.x).toBeGreaterThan((start?.x ?? 0) + 1);
  });

  it('ignora intenciones mal formadas', () => {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    const bad = [
      { kind: 'move', x: 50, z: 0 },
      { kind: 'teleport' },
      { kind: 'weave', element: 'fuego' },
    ];
    duel.intents(1, bad as never);
    const before = duel.state?.wizards[0]?.pos;
    duel.tick();
    expect(duel.state?.wizards[0]?.pos).toEqual(before);
  });

  it('si alguien se va, la IA juega por él y puede volver con su token', () => {
    const duel = host();
    duel.join({ name: 'A' });
    const second = duel.join({ name: 'B' });
    duel.begin(1);
    duel.leave(2);
    expect(duel.connectedCount).toBe(1);
    expect(duel.players[1]?.connected).toBe(false);
    until(duel, () => (duel.state?.tick ?? 0) > 60, 61);
    const back = duel.join({ name: 'B', token: second?.token });
    expect(back?.playerId).toBe(2);
    expect(duel.connectedCount).toBe(2);
  });

  it('en la sala de espera, quien se corta guarda su lugar un minuto y luego lo libera', () => {
    const duel = host();
    const first = duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.leave(1);
    expect(duel.players).toHaveLength(2);
    expect(duel.hostId).toBe(2);
    // Vuelve con su pase al mismo lugar (sin mandar: ahora manda B).
    expect(duel.join({ name: 'A', token: first?.token })?.playerId).toBe(1);
    duel.leave(1);
    until(duel, () => false, LOBBY_GRACE_TICKS + 1);
    expect(duel.players.map((p) => p.name)).toEqual(['B']);
  });

  it('sin su pase (otro navegador), vuelve a su mago por el nombre', () => {
    const duel = host();
    duel.join({ name: 'Tomás' });
    duel.join({ name: 'Amigo' });
    duel.begin(1);
    duel.leave(2);
    expect(duel.join({ name: 'Otro' })).toBeNull();
    const back = duel.join({ name: 'Amigo' });
    expect(back?.playerId).toBe(2);
    expect(duel.players.find((p) => p.id === 2)?.connected).toBe(true);
  });

  it('juega una partida entera con Glifos entre rondas y revancha', () => {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    // Los dos se desconectan: la IA juega todo y elige los Glifos.
    duel.leave(1);
    duel.leave(2);
    until(duel, () => duel.stageFor(1).kind === 'intermission');
    expect(duel.seriesInfo().roundsPlayed).toBe(1);
    // La mejor jugada de la ronda la elige la Sala: los dos ven la misma.
    const pause = duel.stageFor(1);
    if (pause.kind !== 'intermission') throw new Error('Debía haber pausa');
    expect(pause.highlight).not.toBeNull();
    expect(pause.highlight?.round).toBe(1);
    expect(duel.stageFor(2)).toMatchObject({ highlight: pause.highlight });
    // Cada estado lleva la mejor de la partida hasta ahora: con ella cada celular guarda su repetición.
    expect(duel.frameFor(2, structuredClone(duel.state as MatchState)).best).toEqual(
      pause.highlight,
    );
    until(duel, () => duel.stageFor(1).kind !== 'intermission', INTERMISSION_TICKS + 1);
    until(duel, () => duel.stageFor(1).kind === 'playing', CHOOSE_TICKS + 1);
    expect(duel.seriesInfo().glyphs[1]).toHaveLength(1);
    until(duel, () => duel.stageFor(1).kind === 'finished', 30 * 60 * 30);
    expect(duel.seriesInfo().seriesWinner).not.toBeNull();
    // El resumen del final: una fila por mago, con lo que hizo en toda la serie.
    const finished = duel.stageFor(1);
    if (finished.kind !== 'finished') throw new Error('Debía terminar');
    expect(finished.stats.map((row) => row.id)).toEqual([1, 2]);
    expect(finished.stats.reduce((sum, row) => sum + row.casts, 0)).toBeGreaterThan(0);
    expect(finished.stats.reduce((sum, row) => sum + row.falls, 0)).toBeGreaterThan(0);
    // Y la mejor de la partida, al menos tan buena como la de la primera ronda.
    expect(finished.highlight?.score).toBeGreaterThanOrEqual(pause.highlight?.score ?? 0);
    expect(duel.stageFor(2)).toMatchObject({ highlight: finished.highlight });
    duel.join({ name: 'A', token: 'token-1' });
    duel.rematch(1);
    expect(duel.stageFor(1).kind).toBe('playing');
    expect(duel.seriesInfo().roundsPlayed).toBe(0);
  });

  it('cada jugador ve solo sus opciones de Glifo y elige una', () => {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    // Se fuerza el fin de la primera ronda.
    const loser = duel.state?.wizards[1];
    if (loser) loser.hp = 0;
    until(duel, () => duel.stageFor(1).kind === 'choosing', INTERMISSION_TICKS + 30);
    const stage = duel.stageFor(1);
    if (stage.kind !== 'choosing') throw new Error('sin elección');
    expect(stage.options.length).toBeGreaterThanOrEqual(3);
    // El celular recibe el tiempo que queda para mostrar la cuenta antes del Glifo al azar.
    expect(stage.ticksLeft).toBeGreaterThan(0);
    expect(stage.ticksLeft).toBeLessThanOrEqual(CHOOSE_TICKS);
    duel.chooseGlyph(1, stage.options[0] ?? '');
    expect(duel.stageFor(1)).toMatchObject({ kind: 'choosing', chosen: true });
    const other = duel.stageFor(2);
    if (other.kind !== 'choosing') throw new Error('sin elección');
    duel.chooseGlyph(2, other.options[0] ?? '');
    expect(duel.stageFor(1).kind).toBe('playing');
    expect(duel.seriesInfo().roundsPlayed).toBe(1);
  });
});

describe('Sala de duelo: celular de fondo y sin señal', () => {
  function playing(): DuelHost {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    return duel;
  }

  it('si sales de la app, la IA juega por ti y no te llega el estado', () => {
    const duel = playing();
    expect(duel.setAway(1, true)).toBe(true);
    expect(duel.setAway(1, true)).toBe(false);
    expect(duel.wantsState(1)).toBe(false);
    expect(duel.wantsState(2)).toBe(true);
    expect(duel.players[0]?.away).toBe(true);
    // Lo que llegue mientras tanto no mueve al mago: lo controla la IA.
    // (La ronda puede partir en cualquier punto del borde: se mira lo que mueve al mago, no
    // hacia dónde fue.)
    for (let i = 0; i < 30; i++) {
      duel.intents(1, [{ kind: 'move', x: 1, z: 0 }]);
      duel.tick();
    }
    expect(duel.state?.wizards[0]?.moveInput).not.toEqual({ x: 1, z: 0 });
    duel.setAway(1, false);
    expect(duel.players[0]?.away).toBe(false);
    expect(duel.wantsState(1)).toBe(true);
  });

  it('si te quedas callado más de 2 s jugando, la IA te cubre hasta que vuelvas a hablar', () => {
    const duel = playing();
    duel.intents(1, [{ kind: 'move', x: 1, z: 0 }]);
    for (let i = 0; i < SILENT_TICKS + 2; i++) {
      duel.intents(2, []);
      duel.tick();
    }
    expect(duel.players[0]?.away).toBe(true);
    expect(duel.players[1]?.away).toBe(false);
    expect(duel.awayKey).toBe('10');
    duel.intents(1, []);
    expect(duel.players[0]?.away).toBe(false);
  });

  it('al volver con el pase, vuelve presente', () => {
    const duel = playing();
    duel.setAway(1, true);
    duel.leave(1);
    const again = duel.join({ name: 'A', token: 'token-1' });
    expect(again?.playerId).toBe(1);
    expect(duel.players[0]).toMatchObject({ connected: true, away: false });
  });
});

describe('Sala: los toques, uno por paso', () => {
  function playing(): DuelHost {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    return duel;
  }

  it('si la red trae dos mensajes juntos, juega uno en cada paso (como los jugó el celular)', () => {
    const duel = playing();
    const x = (): number => duel.state?.wizards[0]?.pos.x ?? 0;
    duel.intents(1, [{ kind: 'move', x: 1, z: 0 }], 1);
    duel.tick();
    const oneStep = x();
    duel.intents(1, [{ kind: 'move', x: 1, z: 0 }], 2);
    duel.intents(1, [{ kind: 'move', x: -1, z: 0 }], 3);
    duel.tick();
    // Jugó el 2 (sigue hacia +x), no el 3.
    expect(duel.ackOf(1)).toBe(2);
    expect(x()).toBeGreaterThan(oneStep);
    duel.tick();
    expect(duel.ackOf(1)).toBe(3);
    expect(duel.state?.wizards[0]?.moveInput).toEqual({ x: -1, z: 0 });
  });

  it('si se juntan muchos, juega los atrasados juntos para no atrasar tus toques', () => {
    const duel = playing();
    for (let seq = 1; seq <= 6; seq++) duel.intents(1, [{ kind: 'move', x: 1, z: 0 }], seq);
    duel.tick();
    // Quedan a lo más 2 esperando.
    expect(duel.ackOf(1)).toBe(4);
    duel.tick();
    duel.tick();
    expect(duel.ackOf(1)).toBe(6);
  });
});

describe('Sala: tu mago camina una vez por cada toque, aunque la red los atrase o junte', () => {
  function playing(): DuelHost {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    return duel;
  }
  const move = [{ kind: 'move', x: 1, z: 0 }] as const;
  const frame = (duel: DuelHost) => duel.frameFor(1, structuredClone(duel.state as MatchState));

  it('si un toque llega tarde, camina a cuenta y al llegar no camina de nuevo por él', () => {
    const duel = playing();
    const x = (): number => duel.state?.wizards[0]?.pos.x ?? 0;
    const start = x();
    duel.intents(1, [...move], 1);
    duel.tick();
    const step = x() - start;
    expect(step).toBeGreaterThan(0);
    // El 2 no llegó a tiempo: se sigue en la misma dirección, anotado a cuenta.
    duel.tick();
    expect(duel.ackOf(1)).toBe(1);
    expect(duel.creditOf(1)).toBe(1);
    expect(frame(duel).credit).toBe(1);
    duel.intents(1, [...move], 2);
    duel.intents(1, [...move], 3);
    duel.tick();
    expect(duel.ackOf(1)).toBe(3);
    expect(duel.creditOf(1)).toBe(0);
    expect(frame(duel).credit).toBeUndefined();
    // Tres toques, tres pasos (antes: tres pasos y uno más guardado para después).
    expect(x() - start).toBeCloseTo(3 * step, 6);
  });

  it('si se juntan muchos, los juega juntos pero camina todos sus pasos', () => {
    const duel = playing();
    const x = (): number => duel.state?.wizards[0]?.pos.x ?? 0;
    const start = x();
    duel.intents(1, [...move], 1);
    duel.tick();
    const step = x() - start;
    for (let seq = 2; seq <= 7; seq++) duel.intents(1, [...move], seq);
    duel.tick();
    expect(duel.ackOf(1)).toBe(5);
    duel.tick();
    duel.tick();
    expect(duel.ackOf(1)).toBe(7);
    expect(x() - start).toBeCloseTo(7 * step, 6);
  });

  it('a cuenta camina a lo más medio segundo', () => {
    const duel = playing();
    duel.intents(1, [...move], 1);
    for (let i = 0; i < 40; i++) duel.tick();
    expect(duel.creditOf(1)).toBe(MAX_CREDIT);
  });
});

describe('Salas de más de dos y ajustes', () => {
  function room(): DuelHost {
    const duel = host();
    duel.join({ name: 'Ana' });
    return duel;
  }
  const teams2 = { mode: { kind: 'teams', size: 2 } };

  it('solo quien creó la sala cambia los ajustes, y a la vista de todos', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    expect(duel.configure(2, teams2)).toBeNull();
    expect(duel.configure(1, { ...teams2, minutes: 5, bestOf: 1, glyphs: false })).not.toBeNull();
    expect(duel.settings).toMatchObject({ minutes: 5, bestOf: 1, glyphs: false, omen: true });
    expect(duel.gameMode).toEqual({ kind: 'teams', size: 2 });
    expect(duel.rules.round.durationTicks).toBe(5 * 60 * 30);
    expect(duel.rules.round.roundsToWin).toBe(1);
  });

  it('al cambiar el modo reparte los puestos de nuevo y avisa quién cambió', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    expect(duel.players.map((p) => p.id)).toEqual([1, 2]);
    // No se puede pasar a duelo con tres personas... pero sí a 2 contra 2.
    duel.configure(1, { mode: { kind: 'ffa', players: 4 } });
    duel.join({ name: 'Caro' });
    expect(duel.configure(1, { mode: { kind: 'duel' } })).toBeNull();
    const moved = duel.configure(1, teams2);
    expect(moved).toEqual(
      new Map([
        [2, 3],
        [3, 2],
      ]),
    );
    expect(duel.players.map((p) => [p.name, p.team])).toEqual([
      ['Ana', 0],
      ['Caro', 0],
      ['Beto', 1],
    ]);
  });

  it('todos contra todos de 3 crece de a uno si llegan más amigos', () => {
    const duel = room();
    expect(duel.configure(1, { mode: { kind: 'ffa', players: 3 } })).not.toBeNull();
    duel.join({ name: 'Beto' });
    duel.join({ name: 'Caro' });
    expect(duel.gameMode).toEqual({ kind: 'ffa', players: 3 });
    expect(duel.join({ name: 'Dani' })).not.toBeNull();
    expect(duel.gameMode).toEqual({ kind: 'ffa', players: 4 });
    expect(duel.join({ name: 'Eli' })).not.toBeNull();
    expect(duel.gameMode).toEqual({ kind: 'ffa', players: 5 });
    expect(duel.players.map((p) => p.team)).toEqual([0, 1, 2, 3, 4]);
  });

  it('en equipos reparte a los amigos entre los dos bandos', () => {
    const duel = room();
    duel.configure(1, teams2);
    duel.join({ name: 'Beto' });
    duel.join({ name: 'Caro' });
    duel.join({ name: 'Dani' });
    expect(duel.players.map((p) => p.team)).toEqual([0, 0, 1, 1]);
    // Un quinto: la sala crece a 3 contra 3.
    expect(duel.join({ name: 'Eli' })).not.toBeNull();
    expect(duel.gameMode).toEqual({ kind: 'teams', size: 3 });
  });

  it('al empezar, la IA ocupa los puestos libres', () => {
    const duel = room();
    duel.configure(1, { mode: { kind: 'ffa', players: 4 } });
    duel.join({ name: 'Beto' });
    expect(duel.begin(1)).toBe(true);
    expect(duel.players).toHaveLength(4);
    expect(duel.players.filter((p) => p.bot)).toHaveLength(2);
    expect(new Set(duel.players.map((p) => p.team)).size).toBe(4);
    expect(duel.seriesInfo().wins).toHaveLength(4);
    for (let i = 0; i < 30; i++) duel.tick();
    expect(duel.state?.tick).toBeGreaterThan(20);
  });

  it('con la partida empezada no cambian los ajustes, y quien llega tarde toma un mago de la IA', () => {
    const duel = room();
    duel.begin(1);
    expect(duel.configure(1, teams2)).toBeNull();
    // En el 1 vs 1 de room() el puesto 2 es de la IA: el que llega tarde lo toma.
    const late = duel.join({ name: 'Tarde' });
    expect(late?.playerId).toBe(2);
    const seat = duel.players.find((p) => p.id === 2);
    expect(seat).toMatchObject({ name: 'Tarde', bot: false, connected: true });
    // Ya no quedan magos de la IA: el siguiente no entra.
    expect(duel.join({ name: 'Otro' })).toBeNull();
    expect(duel.joinError).toBe('La partida ya empezó y no quedan lugares');
  });

  it('quien llega tarde juega con el mago que tomó y puede pedir la revancha', () => {
    const duel = room();
    duel.begin(1);
    for (let i = 0; i < 10; i++) duel.tick();
    const late = duel.join({ name: 'Tarde' });
    expect(late).not.toBeNull();
    // Sus toques mueven a ese mago (ya no lo maneja la IA).
    const before = duel.state?.wizards.find((w) => w.id === 2)?.pos.x ?? 0;
    for (let i = 0; i < 20; i++) {
      duel.intents(2, [{ kind: 'move', x: 1, z: 0 }], i + 1);
      duel.tick();
    }
    const after = duel.state?.wizards.find((w) => w.id === 2)?.pos.x ?? 0;
    expect(after).toBeGreaterThan(before);
  });

  it('si se va quien creó la sala antes de empezar, manda el siguiente', () => {
    const duel = room();
    duel.configure(1, { mode: { kind: 'teams', size: 3 } });
    duel.join({ name: 'Beto' });
    duel.leave(1);
    expect(duel.hostId).toBe(4);
    expect(duel.begin(4)).toBe(true);
  });

  it('si quien manda en la sala de espera no responde, manda el siguiente hasta que vuelva', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    // Ana se fue a WhatsApp a mandar el enlace: no llega ni su ping. Beto sigue ahí.
    for (let i = 0; i <= HOST_SILENT_TICKS; i++) {
      duel.heard(2);
      duel.tick();
    }
    expect(duel.hostId).toBe(2);
    // Vuelve: recupera el mando.
    duel.heard(1);
    duel.tick();
    expect(duel.hostId).toBe(1);
    expect(duel.begin(1)).toBe(true);
  });

  it('al empezar cada ronda nadie parece callado (la IA no toma a nadie por error)', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    duel.configure(1, { minutes: 1, glyphs: false });
    duel.begin(1);
    // Primera ronda: nadie toca nada, así la IA juega y la ronda termina sola.
    until(duel, () => duel.stageFor(1).kind === 'intermission', 30 * 60 * 5);
    until(duel, () => duel.stageFor(1).kind === 'playing', INTERMISSION_TICKS + 1);
    expect(duel.players.map((p) => p.away)).toEqual([false, false]);
  });

  it('la revancha no espera a quien está fuera de la app', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    duel.configure(1, { minutes: 1, bestOf: 1, glyphs: false });
    duel.begin(1);
    until(duel, () => duel.stageFor(1).kind === 'finished', 30 * 60 * 5);
    duel.setAway(2, true);
    duel.rematch(1);
    expect(duel.stageFor(1).kind).toBe('playing');
  });

  it('si quien faltaba sale de la app después, la revancha empieza sola', () => {
    const duel = room();
    duel.join({ name: 'Beto' });
    duel.configure(1, { minutes: 1, bestOf: 1, glyphs: false });
    duel.begin(1);
    until(duel, () => duel.stageFor(1).kind === 'finished', 30 * 60 * 5);
    duel.rematch(1);
    expect(duel.stageFor(1).kind).toBe('finished');
    duel.setAway(2, true);
    duel.tick();
    expect(duel.stageFor(1).kind).toBe('playing');
  });

  it('entre rondas no reenvía los eventos del último paso (se verían y oirían de nuevo)', () => {
    const duel = host();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    duel.leave(1);
    duel.leave(2);
    until(duel, () => duel.stageFor(1).kind === 'intermission');
    // El paso que cerró la ronda trae su caída: ese estado se manda una vez con sus eventos.
    expect(duel.state?.events.some((e) => e.type === 'defeated')).toBe(true);
    duel.tick();
    expect(duel.state?.events).toEqual([]);
  });

  it('sin Presagio ni Glifos, a 1 ronda corta: se juega hasta el final', () => {
    const duel = room();
    duel.configure(1, { ...teams2, minutes: 2, bestOf: 1, glyphs: false, omen: false });
    duel.begin(1);
    duel.leave(1);
    expect(duel.omenId).toBe('ninguno');
    for (let i = 0; i < 30 * 60 * 10 && duel.stageFor(1).kind !== 'finished'; i++) duel.tick();
    expect(duel.stageFor(1).kind).toBe('finished');
    expect(duel.seriesInfo().roundsPlayed).toBeGreaterThanOrEqual(1);
  });

  it('al terminar, entrega el registro de la serie con quién jugó en persona', () => {
    const duel = room();
    duel.configure(1, { minutes: 2, bestOf: 1, glyphs: false, omen: false });
    const logs: MatchLog[] = [];
    duel.onMatchLog = (log) => logs.push(log);
    duel.begin(1);
    duel.tick();
    duel.leave(1);
    for (let i = 0; i < 30 * 60 * 10 && duel.stageFor(1).kind !== 'finished'; i++) duel.tick();
    expect(logs).toHaveLength(1);
    const log = logs[0] as MatchLog;
    expect(log).toMatchObject({ format: 1, source: 'red', mode: 'duel' });
    expect(log.wizards.map((w) => w.human)).toEqual([true, false]);
    expect(log.rounds[0]?.casts.length).toBeGreaterThan(0);
  });

  it('a mejor de 3 sin Glifos, entre rondas no se elige nada', () => {
    const duel = room();
    duel.configure(1, { minutes: 2, glyphs: false });
    duel.begin(1);
    duel.leave(1);
    const kinds = new Set<string>();
    for (let i = 0; i < 30 * 60 * 20 && duel.stageFor(1).kind !== 'finished'; i++) {
      duel.tick();
      kinds.add(duel.stageFor(1).kind);
    }
    expect(kinds.has('choosing')).toBe(false);
    expect(kinds.has('intermission')).toBe(true);
  });
});

describe('Partida rápida', () => {
  it('queda pública con ajustes fijos y nadie los cambia', () => {
    const duel = host();
    expect(duel.join({ name: 'Ana', quick: true })?.playerId).toBe(1);
    expect(duel.quick).toBe(true);
    expect(duel.gameMode).toEqual({ kind: 'ffa', players: 4 });
    expect(duel.configure(1, { ...duel.settings, mode: { kind: 'duel' } })).toBeNull();
    expect(duel.quickOpening).toBe('lobby');
  });

  it('una sala de amigos no se vuelve pública porque alguien entre por Partida rápida', () => {
    const duel = host();
    duel.join({ name: 'Tomás' });
    duel.join({ name: 'Ana', quick: true });
    expect(duel.quick).toBe(false);
    expect(duel.quickOpening).toBeNull();
  });

  it('empieza sola a los 10 s y la IA llena los puestos', () => {
    const duel = host();
    duel.join({ name: 'Ana', quick: true });
    expect(duel.quickStartsIn).toBe(10_000);
    for (let i = 0; i < QUICK_START_TICKS - 1; i++) duel.tick();
    expect(duel.inLobby).toBe(true);
    duel.join({ name: 'Beto', quick: true });
    duel.tick();
    expect(duel.inLobby).toBe(false);
    expect(duel.startedNew).toBe(true);
    expect(duel.players.filter((p) => p.bot)).toHaveLength(2);
    // En la primera ronda, quien llega toma un mago de la IA.
    expect(duel.quickOpening).toBe('late');
    expect(duel.join({ name: 'Caro', quick: true })?.playerId).toBe(3);
    expect(duel.players.filter((p) => p.bot)).toHaveLength(1);
  });

  it('con 4 personas empieza al tiro y no crece', () => {
    const duel = host();
    for (const name of ['A1', 'B2', 'C3', 'D4']) duel.join({ name, quick: true });
    expect(duel.quickOpening).toBeNull();
    duel.tick();
    expect(duel.inLobby).toBe(false);
    expect(duel.gameMode).toEqual({ kind: 'ffa', players: 4 });
  });

  it('si se van todos, la cuenta parte de cero con el próximo', () => {
    const duel = host();
    duel.join({ name: 'Ana', quick: true });
    for (let i = 0; i < 30; i++) duel.tick();
    duel.leave(1);
    for (let i = 0; i < QUICK_START_TICKS; i++) duel.tick();
    expect(duel.inLobby).toBe(true);
    expect(duel.join({ name: 'Beto', quick: true })?.playerId).toBe(1);
    expect(duel.players).toHaveLength(1);
    expect(duel.quickStartsIn).toBe(10_000);
  });
});

describe('Sala: todos terminan de cargar antes de partir', () => {
  function loadingHost(): DuelHost {
    let n = 0;
    return new DuelHost(7, () => `token-${++n}`);
  }

  it('la partida queda quieta hasta que los dos celulares terminan de cargar', () => {
    const duel = loadingHost();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    expect(duel.stageFor(1).kind).toBe('loading');
    const start = duel.state?.wizards[0]?.pos;
    for (let i = 0; i < 30; i++) {
      duel.intents(1, [{ kind: 'move', x: 1, z: 0 }]);
      duel.tick();
    }
    // Lo que se tocó detrás de la pantalla de carga no mueve a nadie ni queda guardado.
    expect(duel.state?.wizards[0]?.pos).toEqual(start);
    expect(duel.state?.tick).toBe(0);
    duel.loaded(1);
    expect(duel.stageFor(1).kind).toBe('loading');
    duel.loaded(2);
    expect(duel.stageFor(1).kind).toBe('playing');
    duel.tick();
    expect(duel.state?.wizards[0]?.pos).toEqual(start);
    expect(duel.players.every((p) => !p.away)).toBe(true);
  });

  it('quien se cortó o salió de la app no frena a los demás', () => {
    const duel = loadingHost();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.join({ name: 'C' });
    duel.begin(1);
    duel.leave(2);
    duel.setAway(3, true);
    duel.loaded(1);
    expect(duel.stageFor(1).kind).toBe('playing');
  });

  it('si alguien nunca avisa, empieza igual al cumplirse el tope', () => {
    const duel = loadingHost();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    duel.loaded(1);
    for (let i = 0; i < LOADING_TICKS - 1; i++) duel.tick();
    expect(duel.stageFor(1).kind).toBe('loading');
    duel.tick();
    expect(duel.stageFor(1).kind).toBe('playing');
  });

  it('la revancha también espera la carga', () => {
    const duel = loadingHost();
    duel.join({ name: 'A' });
    duel.join({ name: 'B' });
    duel.begin(1);
    duel.loaded(1);
    duel.loaded(2);
    until(duel, () => duel.stageFor(1).kind === 'finished');
    duel.rematch(1);
    duel.rematch(2);
    expect(duel.stageFor(1).kind).toBe('loading');
  });
});
