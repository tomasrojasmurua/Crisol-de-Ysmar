/**
 * Un celular de mentira para el banco de la Sala (`banco.ts`), en su propio proceso: contesta la
 * oferta WebRTC, lee cada estado y manda los toques 30 veces por segundo, como el juego.
 * `BANCO_FORMA=antes` lo hace como antes del protocolo 26 (confirmación aparte por cada estado y
 * toques también por el WebSocket), para comparar.
 */
import { DatagramStateDecoder, encodeDatagramAck } from '@crisol/protocol';
import { RTCPeerConnection } from 'werift';
import { fingerIntents, seeded } from './banco-dedo';

const index = Number(process.argv[2] ?? 0);
const before = process.env.BANCO_FORMA === 'antes';
const random = seeded(1000 + index);
const decoder = new DatagramStateDecoder();

process.once('message', async (offer) => {
  const pc = new RTCPeerConnection({ iceServers: [], iceUseIpv6: false });
  pc.onDataChannel.subscribe((channel) => {
    let ack = 0;
    let acked = 0;
    channel.onMessage.subscribe((data) => {
      if (typeof data === 'string') return;
      const frame = decoder.decode(new Uint8Array(data));
      if (!frame) return;
      if (before) channel.send(Buffer.from(encodeDatagramAck(frame.seq)));
      else ack = Math.max(ack, frame.seq);
    });
    let step = 0;
    const dir = { x: 1, z: 0 };
    setInterval(() => {
      if (channel.readyState !== 'open') return;
      step++;
      const intents = fingerIntents(step, random, dir);
      const batches = [{ seq: step, intents }];
      if (before) {
        channel.send(JSON.stringify({ type: 'intentsBatch', batches }));
        process.send?.({ type: 'intents', seq: step, intents });
        return;
      }
      const message = { type: 'intentsBatch', batches, ...(ack > acked ? { ack } : {}) };
      acked = ack;
      channel.send(JSON.stringify(message));
    }, 1000 / 30);
  });
  await pc.setRemoteDescription({ type: 'offer', sdp: String(offer) });
  await pc.setLocalDescription(await pc.createAnswer());
  while (pc.iceGatheringState !== 'complete') await new Promise((r) => setTimeout(r, 20));
  process.send?.(pc.localDescription?.sdp ?? '');
});
