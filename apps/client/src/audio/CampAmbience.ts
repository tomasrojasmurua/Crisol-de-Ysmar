import type { ElementId } from '@crisol/core';
import type { AudioEngine } from './AudioEngine';
import { CampSoundscape } from './campSoundscape';

/** Volumen del campamento: de fondo, por debajo de la música. */
const LEVEL = 0.55;
/** Cada cuánto se programan los detalles y con cuánta anticipación (s). */
const TICK_MS = 150;
const LOOKAHEAD_S = 0.4;

/**
 * El sonido de fondo del campamento del menú. Entra y sale con un fundido, cambia si cambias de
 * Linaje y calla en partida. Va por el canal de efectos: con la música apagada se sigue oyendo.
 */
export class CampAmbience {
  private wanted: ElementId | null = null;
  private playing: { scape: CampSoundscape; out: GainNode; timer: number } | null = null;

  constructor(private readonly engine: AudioEngine) {
    engine.onReady(() => this.apply());
  }

  set(school: ElementId | null): void {
    if (school === this.wanted) return;
    this.wanted = school;
    this.apply();
  }

  /** Cayó un relámpago en la pintura: el trueno llega un momento después. */
  thunder(): void {
    const ctx = this.engine.ctx;
    const scape = this.playing?.scape;
    if (!ctx || scape?.school !== 'tormenta') return;
    scape.thunder(ctx.currentTime + 0.7 + Math.random() * 1.3);
  }

  private apply(): void {
    const ctx = this.engine.ctx;
    const dest = this.engine.sfx;
    const noise = this.engine.noiseBuffer;
    if (!ctx || !dest || !noise) return;
    if ((this.playing?.scape.school ?? null) === this.wanted) return;
    const now = ctx.currentTime;
    if (this.playing) {
      const { scape, out, timer } = this.playing;
      window.clearInterval(timer);
      out.gain.setTargetAtTime(0, now, 0.4);
      scape.stop(now + 2.5);
      window.setTimeout(() => out.disconnect(), 3000);
      this.playing = null;
    }
    const school = this.wanted;
    if (!school) return;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.setTargetAtTime(LEVEL, now, 0.9);
    out.connect(dest);
    const scape = new CampSoundscape(ctx, out, noise, school);
    scape.advance(now + LOOKAHEAD_S);
    const timer = window.setInterval(() => {
      if (!document.hidden) scape.advance(ctx.currentTime + LOOKAHEAD_S);
    }, TICK_MS);
    this.playing = { scape, out, timer };
  }
}
