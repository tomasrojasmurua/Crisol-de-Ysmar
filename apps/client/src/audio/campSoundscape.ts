import type { ElementId } from '@crisol/core';
import { BEDS, type Bed, DETAILS } from './campSounds';

/**
 * El sonido de fondo de cada campamento, armado solo con ruido filtrado y osciladores (no pesa
 * nada): la fogata que cruje en Brasa, viento y lluvia en Tormenta, olas en Marea, hojas, grillos
 * y pájaros en Raíz, y un bordón con susurros en Umbra. Los lechos suenan de corrido y los
 * detalles (chasquidos, grillos, olas) se programan de a poco con `advance`.
 */
export class CampSoundscape {
  private readonly sources: AudioScheduledSourceNode[] = [];
  /** Cuándo toca el próximo detalle de cada tipo (en segundos del contexto). */
  private readonly next = new Map<string, number>();

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
    readonly school: ElementId,
  ) {
    for (const bed of BEDS[school]) this.bed(bed);
    // Umbra: Mi muy grave, un batido apenas desafinado y su quinta.
    if (school === 'umbra') {
      this.drone(82.4, 0.05);
      this.drone(82.9, 0.04);
      this.drone(123.5, 0.025);
    }
  }

  /** Programa los detalles que caen antes de `until`. */
  advance(until: number): void {
    const now = this.ctx.currentTime;
    for (const detail of DETAILS[this.school]) {
      let at = this.next.get(detail.name) ?? now + Math.random() * detail.every;
      // Si la pestaña estuvo dormida, no se tocan de golpe todos los atrasados.
      if (at < now - 0.5) at = now + Math.random() * detail.every;
      while (at < until) {
        detail.play(this, at);
        at += detail.every * (0.4 + Math.random() * 1.2);
      }
      this.next.set(detail.name, at);
    }
  }

  stop(at: number): void {
    for (const source of this.sources) source.stop(at);
  }

  /** Un trueno lejano: un retumbo grave que crece y se va apagando. */
  thunder(at: number): void {
    const length = 3.5 + Math.random() * 2;
    const { gain } = this.burst(at, length, 'lowpass', 160, 0.7, 0.9);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.9, at + 0.12);
    gain.gain.setTargetAtTime(0.5, at + 0.3, 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  }

  /** Ruido que suena de corrido, con su filtro que se mueve y su volumen que respira. */
  private bed(bed: Bed): void {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = bed.type;
    filter.frequency.value = bed.freq;
    filter.Q.value = bed.q ?? 0.7;
    const gain = ctx.createGain();
    gain.gain.value = bed.level;
    source.connect(filter).connect(gain).connect(this.out);
    source.start(ctx.currentTime, Math.random() * this.noise.duration);
    this.sources.push(source);
    if (bed.sweep) this.lfo(bed.sweep.rate, bed.sweep.depth, filter.frequency);
    if (bed.swell) this.lfo(bed.swell.rate, bed.level * bed.swell.depth, gain.gain);
  }

  private lfo(rate: number, depth: number, param: AudioParam): void {
    // Dos senos que no calzan: el movimiento no se repite a simple oído.
    for (const [factor, share] of [
      [1, 0.65],
      [2.73, 0.35],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = rate * factor * (0.9 + Math.random() * 0.2);
      const amount = this.ctx.createGain();
      amount.gain.value = depth * share;
      osc.connect(amount).connect(param);
      osc.start();
      this.sources.push(osc);
    }
  }

  /** Un pedazo de ruido filtrado que empieza en `at`. Devuelve su volumen para darle forma. */
  burst(
    at: number,
    length: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    level: number,
  ): { gain: GainNode; filter: BiquadFilterNode } {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    // El ruido dura 2 s: los sonidos largos (olas, truenos) lo repiten sin que se note.
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(this.out);
    source.start(at, Math.random() * this.noise.duration);
    source.stop(at + length + 0.05);
    return { gain, filter };
  }

  /** Una nota de seno corta (grillos, pájaros), con su barrido de tono. */
  tone(at: number, from: number, to: number, length: number, level: number): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.01, length / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(this.out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  /** Un tono grave que suena de corrido (el bordón de Umbra). */
  drone(freq: number, level: number): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(filter).connect(gain).connect(this.out);
    osc.start();
    this.sources.push(osc);
    this.lfo(0.05, level * 0.5, gain.gain);
  }
}
