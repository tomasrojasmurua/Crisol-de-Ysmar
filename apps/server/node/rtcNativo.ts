/**
 * El canal que no espera con libdatachannel (`node-datachannel`): el mismo WebRTC que `werift`,
 * pero hecho en C++. En la e2-micro, werift (todo en JavaScript: cifrado DTLS, SCTP y su suma de
 * control por cada paquete) era la mitad de la CPU de una sala. Se carga al vuelo: si la máquina
 * no tiene el módulo nativo (ver `scripts/sala/instalar.sh`), `rtc.ts` sigue con werift.
 *
 * Diferencia con werift: libdatachannel no sabe anunciar otra IP; en Google Cloud la máquina solo
 * ve la interna, así que a cada candidato de la oferta se le suma uno igual con la IP pública.
 */
import { createRequire as requireFrom } from 'node:module';
import type * as NodeDataChannel from 'node-datachannel';
import type { FastLink, Peer } from '../src/roomHost';
import { announcePublic } from '../src/sdp';
import type { FastHandlers } from './rtc';

type Native = typeof NodeDataChannel;

let loaded: Native | null | undefined;

/** El módulo nativo, o null si esta máquina no lo tiene (o `SALA_RTC_NATIVO=0`). */
export function nativeRtc(): Native | null {
  if (loaded !== undefined) return loaded;
  if (process.env.SALA_RTC_NATIVO === '0') {
    loaded = null;
    return loaded;
  }
  try {
    // Con `require` y no `import`: el archivo armado con esbuild no lo incluye y, si falta, no se cae.
    loaded = requireFrom(import.meta.url)('node-datachannel') as Native;
    loaded.initLogger('Error', () => {});
  } catch {
    loaded = null;
  }
  return loaded;
}

export class NativeRtcLink implements FastLink {
  private channel: NodeDataChannel.DataChannel | null = null;
  private closed = false;
  private readonly timeout: ReturnType<typeof setTimeout>;

  private constructor(
    private readonly pc: NodeDataChannel.PeerConnection,
    private readonly peer: Peer,
    openTimeoutMs: number,
  ) {
    this.timeout = setTimeout(() => {
      if (!this.open) this.close();
    }, openTimeoutMs);
    this.timeout.unref?.();
  }

  static async offer(
    native: Native,
    peer: Peer,
    handlers: FastHandlers,
    options: {
      readonly ports: readonly [number, number];
      readonly ip: string | null;
      readonly openTimeoutMs: number;
      readonly testLoss: number;
      readonly maxBuffered: number;
    },
  ): Promise<{ link: NativeRtcLink; sdp: string } | null> {
    const pc = new native.PeerConnection('sala', {
      iceServers: [],
      portRangeBegin: options.ports[0],
      portRangeEnd: options.ports[1],
    });
    const link = new NativeRtcLink(pc, peer, options.openTimeoutMs);
    link.testLoss = options.testLoss;
    link.maxBuffered = options.maxBuffered;
    try {
      const gathered = new Promise<void>((resolve) => {
        pc.onGatheringStateChange((state) => {
          if (state === 'complete') resolve();
        });
        setTimeout(resolve, 3000).unref?.();
      });
      pc.onStateChange((state) => {
        if (state === 'failed' || state === 'closed') link.close();
      });
      const channel = pc.createDataChannel('estados', { unordered: true, maxRetransmits: 0 });
      channel.onOpen(() => {
        if (link.closed) return;
        link.channel = channel;
        peer.fast = link;
        handlers.opened();
      });
      channel.onClosed(() => link.close());
      channel.onMessage((data) => {
        if (link.closed) return;
        if (typeof data === 'string') handlers.message(data);
        else handlers.message(new Uint8Array(data as ArrayBuffer));
      });
      // Se espera a tener todos los candidatos: así va una sola oferta, sin ir y venir.
      await gathered;
      const sdp = pc.localDescription()?.sdp;
      if (!sdp || link.closed) {
        link.close();
        return null;
      }
      return { link, sdp: announcePublic(sdp, options.ip) };
    } catch (error) {
      link.close();
      throw error;
    }
  }

  private testLoss = 0;
  private maxBuffered = 32 * 1024;

  get open(): boolean {
    return !this.closed && this.channel?.isOpen() === true;
  }

  async answer(sdp: string): Promise<void> {
    if (this.closed) return;
    this.pc.setRemoteDescription(sdp, 'answer');
  }

  send(data: Uint8Array): void {
    const channel = this.channel;
    if (!channel || !this.open) return;
    // Si la red no da abasto, mejor saltarse un estado que atrasar todos.
    if (channel.bufferedAmount() > this.maxBuffered) return;
    if (this.testLoss > 0 && Math.random() < this.testLoss) return;
    channel.sendMessageBinary(data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timeout);
    if (this.peer.fast === this) this.peer.fast = undefined;
    try {
      this.channel?.close();
      this.pc.close();
    } catch {
      // Ya estaba cerrado.
    }
  }
}
