/**
 * Banco de la Sala: una sala de "Libre" con celulares de mentira, para medir cuánta CPU gasta el
 * servidor por partida. Los celulares confirman los estados del canal que no espera como el juego
 * de verdad, se mueven y tejen al azar (siempre igual, para comparar una medición con otra).
 *
 *   pnpm --filter @crisol/server banco
 *
 * Variables: BANCO_SEGUNDOS (60), BANCO_JUGADORES (3). Con `BANCO_RTC=1` los estados y los toques
 * van por WebRTC de verdad (werift, como en Santiago) y cada celular corre en otro proceso
 * (`banco-celular.ts`): así la CPU medida es solo la de la Sala; `BANCO_FORMA=antes` los hace
 * hablar como antes del protocolo 26, para comparar. Para ver qué pesa:
 * `node --cpu-prof dist-sala/banco.mjs`.
 */
import { fork } from 'node:child_process';
import {
  DatagramStateDecoder,
  DEFAULT_ROOM_SETTINGS,
  encode,
  encodeDatagramAck,
  PROTOCOL_VERSION,
} from '@crisol/protocol';
import { type FastLink, type Peer, RoomHost } from '../src/roomHost';
import { fingerIntents, seeded } from './banco-dedo';
import { offerRtc, rtcLibrary } from './rtc';

const SECONDS = Number(process.env.BANCO_SEGUNDOS ?? 60);
const PLAYERS = Number(process.env.BANCO_JUGADORES ?? 3);
const RTC = process.env.BANCO_RTC === '1';
const BANCO_LEER = process.env.BANCO_LEER === '1';

/** El número de un cuadro del canal: va justo después del primer byte, en varint. */
function readSeq(data: Uint8Array): number {
  let value = 0;
  let shift = 0;
  for (let i = 1; i < data.length; i++) {
    const byte = data[i] ?? 0;
    value += (byte & 0x7f) * 2 ** shift;
    if (byte < 0x80) return value;
    shift += 7;
  }
  return 0;
}

class BenchPeer implements Peer {
  playerId: number | undefined = undefined;
  fast: FastLink | undefined;
  bytes = 0;
  states = 0;
  send(data: string | Uint8Array): void {
    if (typeof data !== 'string') this.bytes += data.byteLength;
  }
  close(): void {}
}

/** El canal en el mismo proceso: el celular lee el cuadro y lo confirma 25 ms después. */
function localLink(peer: BenchPeer, room: RoomHost): FastLink {
  const decoder = new DatagramStateDecoder();
  return {
    open: true,
    send: (data) => {
      peer.bytes += data.byteLength;
      peer.states++;
      // Sin leer el cuadro entero (eso lo paga el celular, no la Sala): basta su número.
      const seq = BANCO_LEER ? (decoder.decode(data)?.seq ?? 0) : readSeq(data);
      if (seq > 0) setTimeout(() => room.fastMessage(peer, encodeDatagramAck(seq)), 25);
    },
  };
}

const children: ReturnType<typeof fork>[] = [];

/** Un celular en otro proceso, unido por WebRTC. Vuelve cuando el canal abrió. */
async function remotePhone(peer: BenchPeer, room: RoomHost, index: number): Promise<void> {
  const child = fork(new URL('./banco-celular.mjs', import.meta.url), [String(index)]);
  children.push(child);
  await new Promise<void>((resolve, reject) => {
    offerRtc(peer, {
      opened: () => {
        room.fastOpened(peer);
        resolve();
      },
      message: (data) => room.fastMessage(peer, data),
    }).then((offer) => {
      if (!offer) return reject(new Error('No hubo oferta WebRTC'));
      child.on('message', (message) => {
        // La respuesta WebRTC, o (con `BANCO_FORMA=antes`) toques que irían por el WebSocket.
        if (typeof message === 'string') void offer.link.answer(message);
        else room.message(peer, JSON.stringify(message));
      });
      child.send(offer.sdp);
    }, reject);
  });
  // Lo que sale por el canal también se cuenta.
  const link = peer.fast;
  if (link) {
    const send = link.send.bind(link);
    link.send = (data) => {
      peer.bytes += data.byteLength;
      peer.states++;
      send(data);
    };
  }
}

async function main(): Promise<void> {
  const peers: BenchPeer[] = [];
  const room = new RoomHost({
    code: 'BNCO',
    peers: () => peers,
    report: (where, error) => console.log(where, error),
  });
  for (let i = 0; i < PLAYERS; i++) {
    const peer = new BenchPeer();
    peers.push(peer);
    room.message(
      peer,
      encode({ type: 'hello', protocol: PROTOCOL_VERSION, playerName: `B${i}` } as never),
    );
    if (RTC) await remotePhone(peer, room, i);
    else {
      peer.fast = localLink(peer, room);
      room.fastOpened(peer);
    }
  }
  const host = peers[0];
  if (!host) throw new Error('Sin jugadores');
  room.message(
    host,
    encode({
      type: 'settings',
      settings: { ...DEFAULT_ROOM_SETTINGS, mode: { kind: 'ffa', players: PLAYERS }, minutes: 5 },
    }),
  );
  room.message(host, encode({ type: 'begin' }));

  // Sin WebRTC, los toques se inyectan aquí (con WebRTC los manda cada celular por el canal).
  let step = 0;
  const random = seeded(12345);
  const dirs = peers.map(() => ({ x: 1, z: 0 }));
  const input = setInterval(() => {
    step++;
    peers.forEach((peer, i) => {
      if (!RTC) {
        const intents = fingerIntents(step, random, dirs[i] ?? { x: 1, z: 0 });
        room.fastMessage(
          peer,
          JSON.stringify({ type: 'intentsBatch', batches: [{ seq: step, intents }] }),
        );
      }
      // Al terminar la serie se pide la revancha, para que la sala siga jugando.
      if (step % 75 === 0) room.message(peer, encode({ type: 'rematch' }));
    });
  }, 1000 / 30);

  const started = process.cpuUsage();
  const t0 = performance.now();
  setTimeout(() => {
    clearInterval(input);
    room.stop();
    const used = process.cpuUsage(started);
    const wall = performance.now() - t0;
    const cpu = ((used.user + used.system) / 1000 / wall) * 100;
    const bytes = peers.reduce((sum, p) => sum + p.bytes, 0);
    const states = peers.reduce((sum, p) => sum + p.states, 0);
    console.log(
      JSON.stringify({
        jugadores: PLAYERS,
        webrtc: RTC ? rtcLibrary() : false,
        forma: process.env.BANCO_FORMA === 'antes' ? 'antes' : 'ahora',
        segundos: Math.round(wall / 1000),
        cpu: `${cpu.toFixed(1)}%`,
        kbPorCelularPorSegundo: (bytes / 1024 / PLAYERS / (wall / 1000)).toFixed(1),
        bytesPorEstado: Math.round(bytes / Math.max(1, states)),
      }),
    );
    for (const child of children) child.kill();
    process.exit(0);
  }, SECONDS * 1000);
}

void main();
