import { DEFAULT_LOOK, rulesForMode } from '@crisol/content';
import { createMatch, type Intent, type MatchState, modeSetup, stepMatch } from '@crisol/core';
import {
  DEFAULT_ROOM_SETTINGS,
  encode,
  type ServerMessage,
  StateEncoder,
  type StateFrame,
} from '@crisol/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type NetListener, NetMatch } from './NetMatch';

/** Un WebSocket de mentira: guarda lo enviado y deja simular lo que llega. */
class FakeSocket {
  static last: FakeSocket | null = null;
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  closedWith: number | null = null;
  binaryType = 'blob';
  /** Como la Sala: lo que cambió desde el último estado, en binario. */
  private readonly encoder = new StateEncoder();
  private readonly handlers = new Map<string, ((event: unknown) => void)[]>();
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  addEventListener(type: string, handler: (event: unknown) => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }
  send(text: string): void {
    this.sent.push(text);
  }
  close(code = 1000): void {
    this.closedWith = code;
  }
  emit(type: string, event: unknown = {}): void {
    for (const handler of this.handlers.get(type) ?? []) handler(event);
  }
  receive(message: ServerMessage | StateFrame): void {
    if ('type' in message) {
      this.emit('message', { data: encode(message) });
      return;
    }
    const bytes = this.encoder.encode(message);
    this.emit('message', { data: bytes.buffer });
  }
  /** Bytes que no calzan con nada: un estado roto. */
  receiveGarbage(): void {
    this.emit('message', { data: new Uint8Array([2, 99, 99]).buffer });
  }
}

const RULES = rulesForMode({ kind: 'duel' });
const listener = (): NetListener => ({
  players: () => {},
  start: () => {},
  problem: () => {},
  notice: () => {},
  stats: () => {},
});

/** Lo mínimo del navegador que usa la red: visibilidad, eventos de señal y almacenamiento. */
class FakeDocument extends EventTarget {
  hidden = false;
}
const storage = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value);
  },
};
let doc = new FakeDocument();
const human = { intentsFor: (): readonly Intent[] => [{ kind: 'move', x: 1, z: 0 }] };

function stateMessage(tick: number, ack = 0, hidden: number[] = []): StateFrame {
  const state = createMatch(modeSetup({ kind: 'duel' }, 1, 'out', RULES), RULES);
  state.tick = tick;
  return {
    hidden,
    best: null,
    ack,
    state,
    stage: { kind: 'playing' },
    wins: [0, 0],
    roundsPlayed: 0,
    seriesWinner: null,
    glyphs: {},
  };
}

describe('duelo en red: el celular', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket);
    doc = new FakeDocument();
    storage.clear();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('localStorage', fakeStorage);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function joined(): { net: NetMatch; socket: FakeSocket } {
    const look = DEFAULT_LOOK;
    const net = new NetMatch('K7QF', { name: 'Tomás', look, affinity: null }, human, listener());
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't' });
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    socket.receive(stateMessage(0));
    return { net, socket };
  }

  it('se presenta, muestra el primer estado en el acto y manda lo que tocas', () => {
    const { net, socket } = joined();
    expect(JSON.parse(socket.sent[0] ?? '{}').type).toBe('hello');
    expect(net.playerId).toBe(2);
    expect(net.state.wizards).toHaveLength(2);
    net.step();
    expect(socket.sent.some((m) => JSON.parse(m).type === 'intents')).toBe(true);
  });

  it('si vuelve y la Sala amaneció en la sala de espera, avisa que la partida se perdió', () => {
    const problems: [string, boolean][] = [];
    const net = new NetMatch('K7QF', { name: 'Tomás', look: DEFAULT_LOOK, affinity: null }, human, {
      ...listener(),
      problem: (reason, fatal) => problems.push([reason, fatal]),
    });
    let socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't', lobby: true });
    // Antes de jugar, la sala de espera es lo normal.
    expect(problems).toHaveLength(0);
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    socket.receive(stateMessage(0));
    // Se corta y vuelve: la Sala se reinició.
    vi.useFakeTimers();
    socket.emit('close', { code: 1006 });
    vi.advanceTimersByTime(2000);
    socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 1, token: 'u', lobby: true });
    vi.useRealTimers();
    expect(problems.at(-1)?.[1]).toBe(true);
    expect(net.playerId).toBe(2);
  });

  it('el mismo paso reenviado (entre rondas, en el resultado) no repite sus efectos ni sonidos', () => {
    const { net, socket } = joined();
    const frame = stateMessage(40);
    frame.state.events = [{ type: 'defeated', wizardId: 1 }];
    const last: StateFrame = {
      ...frame,
      stage: { kind: 'finished', rematch: [], seriesId: 1, stats: [], highlight: null },
    };
    // La Sala reenvía el último estado de a ratos mientras se ve el resultado.
    for (let i = 0; i < 6; i++) socket.receive(last);
    const seen = [];
    for (let i = 0; i < 12; i++) seen.push(...net.step());
    expect(seen.filter((e) => e.type === 'defeated')).toHaveLength(1);
  });

  it('guarda un colchón de dos pasos antes de mostrar y los muestra de a uno', () => {
    const { net, socket } = joined();
    socket.receive(stateMessage(1));
    net.step();
    expect(net.state.tick).toBe(0);
    socket.receive(stateMessage(2));
    net.step();
    expect(net.state.tick).toBe(1);
    net.step();
    expect(net.state.tick).toBe(2);
  });

  it('si el colchón se vacía, espera y lo agranda para la próxima', () => {
    const { net, socket } = joined();
    for (const tick of [1, 2]) socket.receive(stateMessage(tick));
    net.step();
    net.step();
    net.step(); // vacío: corte
    for (const tick of [3, 4]) socket.receive(stateMessage(tick));
    net.step();
    // Ahora el colchón busca 3: con 2 todavía espera.
    expect(net.state.tick).toBe(2);
    socket.receive(stateMessage(5));
    net.step();
    expect(net.state.tick).toBe(3);
  });

  it('si el colchón se vacía, los rivales siguen de largo y no vuelven a recorrer el último paso', () => {
    const { net, socket } = joined();
    socket.receive(movedRival(1, 0));
    socket.receive(movedRival(2, 0.2));
    net.step();
    net.step();
    expect(rivalPos(net).x).toBe(0.2);
    // Mitad del paso: va entre 0 y 0,2, como debe.
    expect(net.interpolated(1, rivalPos(net), 0.5).x).toBeCloseTo(0.1);
    net.step(); // vacío: sigue en la dirección que llevaba, sin volver atrás
    expect(net.interpolated(1, rivalPos(net), 0).x).toBeCloseTo(0.2);
    expect(net.interpolated(1, rivalPos(net), 0.5).x).toBeCloseTo(0.3);
    net.step();
    expect(net.interpolated(1, rivalPos(net), 0.5).x).toBeCloseTo(0.5);
    // Pasados 4 pasos frena de a poco, sin parar en seco.
    net.step();
    net.step();
    net.step();
    const braking = net.interpolated(1, rivalPos(net), 0.5).x;
    net.step();
    const slower = net.interpolated(1, rivalPos(net), 0.5).x - braking;
    expect(slower).toBeGreaterThan(0);
    expect(slower).toBeLessThan(0.2);
    // Más allá de 10 pasos (333 ms) ya no inventa: se queda donde llegó (7 pasos de camino).
    for (let i = 0; i < 10; i++) net.step();
    expect(net.interpolated(1, rivalPos(net), 0.5).x).toBeCloseTo(0.2 + 7 * 0.2);
  });

  it('al volver los estados tras seguir de largo, se corrige sin saltos ni pasos atrás', () => {
    const { net, socket } = joined();
    socket.receive(movedRival(1, 0));
    socket.receive(movedRival(2, 0.2));
    net.step();
    net.step();
    net.step(); // vacío: sigue de largo
    net.step();
    net.step();
    const drawn = net.interpolated(1, rivalPos(net), 1).x;
    // Vuelven los estados, uno por paso, con el rival a la misma velocidad.
    let tick = 2;
    const arrive = (): void => {
      tick++;
      socket.receive(movedRival(tick, tick * 0.2 - 0.2));
    };
    for (let i = 0; i < 3; i++) arrive();
    let last = drawn;
    for (let i = 0; i < 20; i++) {
      arrive();
      net.step();
      for (const alpha of [0, 0.5, 1]) {
        const x = net.interpolated(1, rivalPos(net), alpha).x;
        // Ni salto (más de un paso de golpe) ni marcha atrás.
        expect(x).toBeGreaterThanOrEqual(last - 1e-9);
        expect(x - last).toBeLessThan(0.25);
        last = x;
      }
    }
    // Terminada la corrección, va donde dice la Sala.
    expect(net.interpolated(1, rivalPos(net), 1).x).toBeCloseTo(rivalPos(net).x);
  });

  it('al volver tras seguir de largo, salta lo atrasado en vez de mostrarlo al doble', () => {
    const { net, socket } = joined();
    socket.receive(movedRival(1, 0));
    socket.receive(movedRival(2, 0.2));
    net.step();
    net.step();
    for (let i = 0; i < 6; i++) net.step(); // 200 ms sin nada: sigue de largo
    // Llega todo junto: lo atrasado y lo nuevo.
    for (let tick = 3; tick <= 10; tick++) socket.receive(movedRival(tick, tick * 0.2 - 0.2));
    const before = net.interpolated(1, rivalPos(net), 1).x;
    const events = net.step();
    // Queda con el colchón buscado (3) y sigue de a un paso; sin salto en el dibujo.
    expect(net.state.tick).toBe(8);
    expect(events).toEqual([]);
    const after = net.interpolated(1, rivalPos(net), 0).x;
    expect(Math.abs(after - before)).toBeLessThan(0.25);
    net.step();
    expect(net.state.tick).toBe(9);
  });

  it('tras un tirón, el colchón vuelve a achicarse a los 3 s si sobra', () => {
    const { net, socket } = joined();
    for (const tick of [1, 2]) socket.receive(stateMessage(tick));
    net.step();
    net.step();
    net.step(); // vacío: el colchón pasa a 3
    let tick = 2;
    // Llega uno por paso con 3 guardados: siempre sobra al menos uno.
    for (let i = 0; i < 3; i++) socket.receive(stateMessage(++tick));
    for (let i = 0; i < 91; i++) {
      socket.receive(stateMessage(++tick));
      net.step();
    }
    expect(tick - net.state.tick).toBe(2);
  });

  it('si la red tiene saltos que se repiten, el colchón no se achica para volver a vaciarse', () => {
    const { net, socket } = joined();
    const stalls = (): number => (net as unknown as { stalls: number }).stalls;
    let tick = 0;
    for (let i = 0; i < 2; i++) socket.receive(stateMessage(++tick));
    // Un minuto de red: cada 3,3 s un hueco corto (un estado tarde) y cada 8 s uno largo (dos).
    const late = (step: number): number => {
      if (step % 240 === 0 || step % 240 === 1) return 2;
      return step % 100 === 0 ? 1 : 0;
    };
    for (let step = 1; step <= 1800; step++) {
      // Lo atrasado llega junto con lo siguiente.
      while (tick < step + 1 - late(step)) socket.receive(stateMessage(++tick));
      net.step();
    }
    // Antes se achicaba tras 3 s con solo huecos cortos y el próximo largo lo vaciaba: una vez
    // cada 8 s. Ahora se queda con el colchón que aguanta los dos.
    expect(stalls()).toBeLessThanOrEqual(2);
  });

  it('un corte largo del wifi no agranda el colchón; un salto corto sí', () => {
    let clock = 1000;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    try {
      const { net, socket } = joined();
      const target = (): number => (net as unknown as { target: number }).target;
      let tick = 0;
      const arrive = (): void => socket.receive(stateMessage(++tick));
      arrive();
      arrive();
      const play = (steps: number, receiving: boolean): void => {
        for (let i = 0; i < steps; i++) {
          clock += 1000 / 30;
          if (receiving) arrive();
          net.step();
        }
      };
      play(30, true);
      // Medio segundo sin nada (un corte del wifi): se vacía, pero el colchón no crece.
      play(15, false);
      play(30, true);
      expect(target()).toBe(2);
      // Un salto corto (100 ms) sí lo agranda: para ese el colchón sirve.
      play(3, false);
      play(30, true);
      expect(target()).toBe(3);
    } finally {
      now.mockRestore();
    }
  });

  it('si llegan muchos de golpe, alcanza reproduciendo más rápido, sin saltos', () => {
    const { net, socket } = joined();
    // El rival camina 0,2 por paso; llegan 8 pasos juntos y después uno por paso.
    let tick = 0;
    const arrive = (): void => {
      tick++;
      socket.receive(movedRival(tick, tick * 0.2));
    };
    for (let i = 0; i < 8; i++) arrive();
    let last = net.interpolated(1, rivalPos(net), 1).x;
    let fastest = 0;
    for (let i = 0; i < 60; i++) {
      arrive();
      net.step();
      for (const alpha of [0.25, 0.5, 0.75, 1]) {
        const x = net.interpolated(1, rivalPos(net), alpha).x;
        fastest = Math.max(fastest, (x - last) / 0.25);
        // Nunca hacia atrás.
        expect(x).toBeGreaterThanOrEqual(last - 1e-9);
        last = x;
      }
    }
    // Más rápido que lo normal, pero nunca dos pasos de golpe (antes: 0,4 en un cuadro).
    expect(fastest).toBeGreaterThan(0.2);
    expect(fastest).toBeLessThanOrEqual(0.2 * 1.5 + 1e-9);
    // Y alcanzó: queda con el colchón de dos pasos.
    expect(tick - net.state.tick).toBeLessThanOrEqual(3);
  });

  it('reproduce parejo aunque los estados lleguen disparejos', () => {
    const { net, socket } = joined();
    let tick = 0;
    const arrive = (): void => {
      tick++;
      socket.receive(movedRival(tick, tick * 0.2));
    };
    arrive();
    arrive();
    // Red con vaivén: a veces llegan dos juntos y a veces ninguno, sin vaciar el colchón.
    const pattern = [2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 2, 0, 1];
    let last = net.interpolated(1, rivalPos(net), 1).x;
    let fastest = 0;
    for (let i = 0; i < 240; i++) {
      for (let k = 0; k < (pattern[i % pattern.length] ?? 1); k++) arrive();
      net.step();
      for (const alpha of [0.5, 1]) {
        const x = net.interpolated(1, rivalPos(net), alpha).x;
        if (i > 0) fastest = Math.max(fastest, (x - last) / 0.5);
        last = x;
      }
    }
    // Antes, cada vez que sobraba uno se mostraban dos pasos juntos (0,4 de golpe).
    expect(fastest).toBeLessThan(0.2 * 1.3);
  });

  it('si la Sala corrige a tu mago, se acomoda de a poco y no de un salto', () => {
    const { net, socket } = joined();
    socket.receive(stateMessage(1));
    socket.receive(stateMessage(2));
    for (let i = 0; i < 4; i++) net.step();
    const mine = (): { x: number; z: number } =>
      net.state.wizards.find((w) => w.id === 2)?.pos ?? { x: 0, z: 0 };
    const before = net.interpolated(2, mine(), 1);
    // La Sala dice que te empujaron 0,6 de lado (y todavía no jugó tus toques).
    const pushed = stateMessage(3);
    const me = pushed.state.wizards.find((w) => w.id === 2);
    if (me) me.pos = { x: me.pos.x, z: me.pos.z + 0.6 };
    socket.receive(pushed);
    net.step();
    const first = net.interpolated(2, mine(), 1);
    // Antes saltaba los 0,6 de una vez.
    expect(Math.abs(first.z - before.z)).toBeLessThan(0.25);
    for (let i = 0; i < 20; i++) {
      socket.receive(pushed);
      net.step();
    }
    // Al rato, va donde dice la Sala.
    expect(net.interpolated(2, mine(), 1).z - before.z).toBeCloseTo(0.6, 2);
  });

  it('predice tu mago: camina en el acto, antes de que conteste el servidor', () => {
    const { net } = joined();
    const server = net.state.wizards.find((w) => w.id === 2)?.pos ?? { x: 0, z: 0 };
    for (let i = 0; i < 5; i++) net.step();
    const shown = net.interpolated(2, server, 1);
    expect(shown.x).toBeGreaterThan(server.x + 0.5);
    // El rival sigue donde dice el servidor.
    const rival = net.state.wizards.find((w) => w.id === 1)?.pos ?? { x: 0, z: 0 };
    expect(net.interpolated(1, rival, 1)).toEqual(rival);
  });

  it('cuando el servidor confirma, deja de repetir lo ya jugado', () => {
    const { net, socket } = joined();
    for (let i = 0; i < 5; i++) net.step();
    const server = net.state.wizards.find((w) => w.id === 2)?.pos ?? { x: 0, z: 0 };
    const ahead = net.interpolated(2, server, 1).x - server.x;
    // Llega un estado que ya jugó los 5 toques, con el mago en el mismo lugar.
    socket.receive(stateMessage(1, 5));
    net.step();
    const now = net.interpolated(2, server, 1).x - server.x;
    expect(now).toBeLessThan(ahead);
    expect(now).toBeGreaterThan(0);
  });

  /**
   * Una Sala de verdad (el núcleo) que juega tus toques `delay` pasos después de que los tocas, y
   * cuánto se aleja la predicción de dónde terminará tu mago.
   */
  function predictionError(plan: Intent[][], delay: number, credit = 0): number[] {
    let next = 0;
    const finger = {
      intentsFor: (): readonly Intent[] => plan[next++] ?? [{ kind: 'move', x: 1, z: 0 }],
    };
    const net = new NetMatch(
      'K7QF',
      { name: 'T', look: DEFAULT_LOOK, affinity: null },
      finger,
      listener(),
    );
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't' });
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    const first = stateMessage(0);
    socket.receive(first);
    // Cómo queda la Sala después de jugar los primeros n toques.
    const after: MatchState[] = [structuredClone(first.state)];
    const errors: number[] = [];
    for (let n = 1; n <= plan.length + 4; n++) {
      net.step();
      const world = structuredClone(after[n - 1] as MatchState);
      stepMatch(world, new Map([[2, [...(plan[n - 1] ?? [{ kind: 'move', x: 1, z: 0 }])]]]), RULES);
      after.push(world);
      const predicted = (net as unknown as { predicted: { x: number; z: number } | null })
        .predicted;
      const truth = world.wizards.find((w) => w.id === 2)?.pos;
      if (predicted && truth && n > delay + 2) {
        errors.push(Math.hypot(predicted.x - truth.x, predicted.z - truth.z));
      }
      // La Sala va `delay` toques atrás; con `credit`, ya caminó esos pasos a cuenta.
      const played = Math.max(0, n - delay);
      const shown = after[Math.min(n, played + credit)] as MatchState;
      socket.receive({
        ...stateMessage(0, played),
        state: structuredClone(shown),
        ...(credit > 0 ? { credit: Math.min(credit, n - played) } : {}),
      });
    }
    net.close();
    return errors;
  }

  it('predice igual que la Sala también mientras canalizas: tu mago no se corrige al lanzar', () => {
    const walk: Intent = { kind: 'move', x: 1, z: 0.3 };
    const plan: Intent[][] = [
      [walk],
      [walk],
      [walk, { kind: 'weave', element: 'brasa' }],
      [walk, { kind: 'cast', dirX: 0, dirZ: 1 }],
      ...Array.from({ length: 14 }, () => [walk]),
    ];
    const errors = predictionError(plan, 3);
    expect(errors.length).toBeGreaterThan(10);
    // Antes, al tocar ✦ la predicción caminaba a paso normal y la Sala a paso de conjuro.
    expect(Math.max(...errors)).toBeLessThan(0.001);
  });

  it('si la Sala ya caminó a cuenta de toques que le llegaron tarde, no se caminan dos veces', () => {
    const plan: Intent[][] = Array.from({ length: 16 }, () => [{ kind: 'move', x: 1, z: 0 }]);
    const errors = predictionError(plan, 4, 2);
    expect(Math.max(...errors)).toBeLessThan(0.001);
  });

  it('tus proyectiles salen de tu mano y luego siguen su camino de verdad', () => {
    const { net, socket } = joined();
    for (let i = 0; i < 6; i++) net.step();
    const frame = stateMessage(1);
    const me = frame.state.wizards.find((w) => w.id === 2);
    if (!me) throw new Error('sin mago');
    const spell = {
      id: 900,
      kind: 'projectile',
      ownerId: 2,
      pos: { x: me.pos.x + 1, z: me.pos.z },
    } as unknown as MatchState['spells'][number];
    frame.state.spells.push(spell);
    for (let i = 0; i < 3; i++)
      socket.receive({ ...frame, state: { ...frame.state, tick: 1 + i } });
    // Hasta que aparece en lo que se muestra.
    let steps = 0;
    while (!net.state.spells.some((s) => s.id === 900) && steps++ < 10) net.step();
    const self = net.interpolated(2, me.pos, 0);
    const shot = net.interpolated(900, spell.pos, 0);
    // Sale a 1 m de tu mago dibujado, no de donde estaba en el estado que se muestra.
    expect(Math.hypot(shot.x - (self.x + 1), shot.z - self.z)).toBeLessThan(0.05);
    expect(self.x - me.pos.x).toBeGreaterThan(0.2);
    for (let i = 0; i < 12; i++) {
      socket.receive({ ...frame, state: { ...frame.state, tick: 10 + i } });
      net.step();
    }
    const end = net.interpolated(900, spell.pos, 1);
    expect(Math.hypot(end.x - spell.pos.x, end.z - spell.pos.z)).toBeLessThan(1e-9);
  });

  it('muestra tu tejido en el acto', () => {
    const tapping = { intentsFor: (): readonly Intent[] => [{ kind: 'weave', element: 'brasa' }] };
    const look = DEFAULT_LOOK;
    const net = new NetMatch('K7QF', { name: 'T', look, affinity: null }, tapping, listener());
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't' });
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    socket.receive(stateMessage(0));
    net.step();
    net.step();
    const me = net.state.wizards.find((w) => w.id === 2);
    if (!me) throw new Error('sin mago');
    expect(me.weave).toEqual([]);
    expect(net.present(me).weave).toEqual(['brasa', 'brasa']);
  });

  it('tu conjuro empieza a verse al tocar ✦, sin esperar a la Sala, y no retrocede', () => {
    const plan: Intent[][] = [
      [{ kind: 'weave', element: 'brasa' }],
      [{ kind: 'cast', dirX: 0, dirZ: 0 }],
    ];
    const tapping = { intentsFor: (): readonly Intent[] => plan.shift() ?? [] };
    const net = new NetMatch(
      'K7QF',
      { name: 'T', look: DEFAULT_LOOK, affinity: null },
      tapping,
      listener(),
    );
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't' });
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    socket.receive(stateMessage(0));
    net.step();
    net.step();
    const me = net.state.wizards.find((w) => w.id === 2);
    if (!me) throw new Error('sin mago');
    expect(me.channel).toBeNull();
    const first = net.present(me).channel;
    expect(first?.weave).toEqual(['brasa']);
    expect(net.present(me).weave).toEqual([]);
    // La Sala confirma el conjuro con más pasos por delante: lo que se ve no vuelve atrás.
    const confirmed = stateMessage(1, 2);
    const server = confirmed.state.wizards.find((w) => w.id === 2);
    if (!server) throw new Error('sin mago');
    server.channel = { ticksLeft: 99, weave: ['brasa'], aim: { x: 0, z: 0 } };
    socket.receive(confirmed);
    net.step();
    expect(net.present(me).channel?.ticksLeft).toBe(first?.ticksLeft);
  });

  it('los estados llegan en binario y con lo que cambió; el primero, completo', () => {
    const { net, socket } = joined();
    for (const tick of [1, 2, 3]) socket.receive(stateMessage(tick));
    net.step();
    net.step();
    expect(net.state.tick).toBe(2);
    expect(net.state.wizards).toHaveLength(2);
    expect(socket.binaryType).toBe('arraybuffer');
  });

  it('no dibuja a los rivales que la Sala dice que no ves', () => {
    const { net, socket } = joined();
    expect(net.isHidden(1)).toBe(false);
    for (const tick of [1, 2]) socket.receive(stateMessage(tick, 0, [1]));
    net.step();
    expect(net.isHidden(1)).toBe(true);
  });

  it('si un estado llega roto, cierra para reconectar y recibir uno completo', () => {
    const { socket } = joined();
    socket.receiveGarbage();
    expect(socket.closedWith).toBe(4003);
  });

  it('al salir de la app avisa a la Sala y al volver sigue desde el estado nuevo', () => {
    const { net, socket } = joined();
    for (const tick of [1, 2, 3]) socket.receive(stateMessage(tick));
    net.step();
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({ type: 'away', away: true });
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({ type: 'away', away: false });
    // Lo viejo se descarta: el próximo estado se muestra en el acto, sin esperar el colchón.
    socket.receive(stateMessage(40));
    expect(net.state.tick).toBe(40);
  });

  it('al volver tras un corte sigue la misma partida sin rearmarla', () => {
    let starts = 0;
    const counting = { ...listener(), start: () => starts++ };
    const net = new NetMatch(
      'K7QF',
      { name: 'T', look: DEFAULT_LOOK, affinity: null },
      human,
      counting,
    );
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    socket.receive({ type: 'welcome', roomCode: 'K7QF', playerId: 2, token: 't' });
    socket.receive({ type: 'start', omenId: 'x', players: [], settings: DEFAULT_ROOM_SETTINGS });
    socket.receive(stateMessage(0));
    expect(starts).toBe(1);
    socket.receive({
      type: 'start',
      omenId: 'x',
      players: [],
      settings: DEFAULT_ROOM_SETTINGS,
      resume: true,
    });
    socket.receive(stateMessage(90));
    expect(starts).toBe(1);
    expect(net.state.tick).toBe(90);
  });

  it('si un intento de conexión queda colgado sin señal, lo abandona y vuelve a intentar', () => {
    vi.useFakeTimers();
    const { socket } = joined();
    socket.emit('close', { code: 1006 });
    vi.advanceTimersByTime(2000);
    // El intento nuevo no contesta (túnel): ni abre ni se cierra.
    const hung = FakeSocket.last as FakeSocket;
    hung.readyState = 0;
    vi.advanceTimersByTime(8000);
    expect(hung.closedWith).not.toBeNull();
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.last).not.toBe(hung);
    vi.useRealTimers();
  });

  it('jugando, si en 3 s no llega nada con la app a la vista, reconecta sin esperar 6 s', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { net, socket } = joined();
    socket.receive(stateMessage(1));
    socket.receive(stateMessage(2));
    net.step();
    now += 2000;
    net.step();
    expect(socket.closedWith).toBeNull();
    now += 1500;
    net.step();
    expect(socket.closedWith).toBe(4004);
    net.close();
    vi.restoreAllMocks();
  });

  it('si un intento tarda, lanza otro al lado y se queda con el que abra primero', () => {
    vi.useFakeTimers();
    const { net, socket } = joined();
    socket.emit('close', { code: 1006 });
    vi.advanceTimersByTime(2000);
    const slow = FakeSocket.last as FakeSocket;
    slow.readyState = 0;
    vi.advanceTimersByTime(2500);
    // El primero sigue esperando, y hay otro al lado.
    const fresh = FakeSocket.last as FakeSocket;
    expect(fresh).not.toBe(slow);
    expect(slow.closedWith).toBeNull();
    fresh.readyState = 0;
    // Abre el primero (la señal volvió y llegó su reenvío): se queda ese y suelta el otro.
    slow.readyState = 1;
    slow.emit('open');
    expect(fresh.closedWith).not.toBeNull();
    expect(slow.sent.some((m) => m.includes('"hello"'))).toBe(true);
    expect(fresh.sent.some((m) => m.includes('"hello"'))).toBe(false);
    net.close();
    vi.useRealTimers();
  });

  it('si vuelve la señal con un intento colgado, intenta de nuevo en el acto', () => {
    vi.useFakeTimers();
    const { socket } = joined();
    socket.emit('close', { code: 1006 });
    vi.advanceTimersByTime(2000);
    const hung = FakeSocket.last as FakeSocket;
    hung.readyState = 0;
    window.dispatchEvent(new Event('online'));
    expect(FakeSocket.last).not.toBe(hung);
    vi.useRealTimers();
  });

  it('guarda el pase para volver aunque se cierre la pestaña', () => {
    joined();
    const saved = JSON.parse(storage.get('crisol.sala.K7QF') ?? '{}');
    expect(saved.token).toBe('t');
    new NetMatch('K7QF', { name: 'T', look: DEFAULT_LOOK, affinity: null }, human, listener());
    const again = FakeSocket.last as FakeSocket;
    again.emit('open');
    expect(JSON.parse(again.sent[0] ?? '{}').token).toBe('t');
  });

  it('toma los ajustes de la sala: modo, tiempo por ronda y rondas', () => {
    const net = new NetMatch(
      'K7QF',
      { name: 'T', look: DEFAULT_LOOK, affinity: null },
      human,
      listener(),
    );
    const socket = FakeSocket.last as FakeSocket;
    socket.emit('open');
    const settings = {
      ...DEFAULT_ROOM_SETTINGS,
      mode: { kind: 'ffa', players: 4 } as const,
      minutes: 5,
      bestOf: 5,
    };
    socket.receive({ type: 'players', players: [], settings, hostId: 1 });
    expect(net.options.mode).toEqual({ kind: 'ffa', players: 4 });
    expect(net.rules.round.durationTicks).toBe(5 * 60 * 30);
    expect(net.rules.round.roundsToWin).toBe(3);
    net.configure({ ...settings, omen: false });
    expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toMatchObject({ type: 'settings' });
  });
});

function movedRival(tick: number, x: number): StateFrame {
  const frame = stateMessage(tick);
  const rival = frame.state.wizards.find((w) => w.id === 1);
  if (rival) rival.pos = { x, z: 0 };
  return frame;
}

function rivalPos(net: NetMatch): { x: number; z: number } {
  return net.state.wizards.find((w) => w.id === 1)?.pos ?? { x: 0, z: 0 };
}
