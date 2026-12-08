import type { AudioEngine } from './AudioEngine';
import type { SoundBank } from './SoundBank';
import { CRISOL_SCALE } from './voices';

/** Qué pide la música: la portada, cada fase de la ronda o nada. */
export type MusicMood = 'menu' | 'hunt' | 'convergence' | 'final' | 'silent';

interface MoodSettings {
  readonly bpm: number;
  /** Brillo del bordón (Hz del pasa bajos). */
  readonly drone: number;
  /** Probabilidad de una nota punteada en cada corchea. */
  readonly pluck: number;
  /** Latido grave en cada pulso. */
  readonly pulse: boolean;
  /** Golpecito de ruido a contratiempo. */
  readonly tick: boolean;
  /** Notas más altas de la escala que puede usar. */
  readonly reach: number;
}

const MOODS: Readonly<Record<Exclude<MusicMood, 'silent'>, MoodSettings>> = {
  menu: { bpm: 56, drone: 320, pluck: 0.16, pulse: false, tick: false, reach: 7 },
  hunt: { bpm: 72, drone: 420, pluck: 0.24, pulse: false, tick: false, reach: 9 },
  convergence: { bpm: 84, drone: 620, pluck: 0.3, pulse: true, tick: false, reach: 10 },
  final: { bpm: 108, drone: 950, pluck: 0.38, pulse: true, tick: true, reach: 11 },
};

const LOOKAHEAD_S = 0.25;
const SCHEDULE_MS = 60;
/**
 * Las pistas se decodifican a 24 kHz: 90 s en estéreo ocupan unos 17 MB en vez de 34 MB, y para
 * una música de fondo bajo los efectos no se nota.
 */
const TRACK_RATE = 24000;
/** Fundido de entrada de una pista (s) y constante de tiempo del de salida. */
const TRACK_FADE_IN = 1.5;
const TRACK_FADE_OUT = 0.5;

/**
 * Música generada en vivo con la escala del Crisol: un bordón grave, notas punteadas al azar
 * y, desde la Convergencia, un latido que se acelera en el Duelo final. Si llega una pista de
 * ElevenLabs para el ánimo (`music.hunt`…), suena esa en bucle en su lugar.
 *
 * La pista se decodifica a un búfer y suena con un `AudioBufferSourceNode`, que corre en el hilo
 * de audio. Antes salía de un `<audio>` conectado al contexto (`createMediaElementSource`): en
 * Safari del iPhone ese puente se queda sin datos cuando la página se exige (partidas de 3, la
 * pantalla que se recupera) y la música se trababa o repetía un pedacito.
 */
export class Music {
  private mood: MusicMood = 'silent';
  private drone: { osc: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private track: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** Los mp3 sin decodificar (1,2 MB cada uno): así un cambio de fase no espera a la red. */
  private readonly files = new Map<string, Promise<ArrayBuffer | null>>();
  /** Solo la última pista decodificada queda en memoria. */
  private decoded: { url: string; buffer: AudioBuffer } | null = null;
  /** Sube con cada cambio de ánimo: una decodificación que llega tarde no pisa a la nueva. */
  private request = 0;
  private nextBeat = 0;
  private beat = 0;
  private timer: number | null = null;

  constructor(
    private readonly engine: AudioEngine,
    private readonly bank: SoundBank,
  ) {
    engine.onReady(() => {
      this.prefetch();
      const wanted = this.mood;
      this.mood = 'silent';
      this.set(wanted);
    });
    // Si la pista llega después de que empezó la música generada, se cambia a la pista.
    bank.onManifest(() => {
      if (this.engine.ctx) this.prefetch();
      const wanted = this.mood;
      if (wanted === 'silent' || this.track || !bank.url(`music.${wanted}`)) return;
      this.mood = 'silent';
      this.set(wanted);
    });
  }

  set(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    const ctx = this.engine.ctx;
    if (!ctx) return;
    this.request++;
    this.stopTrack(ctx);
    if (mood === 'silent') {
      this.stopDrone(ctx);
      this.stopScheduler();
      return;
    }
    const url = this.bank.url(`music.${mood}`);
    if (url) {
      this.stopDrone(ctx);
      this.stopScheduler();
      this.startTrack(ctx, url);
      return;
    }
    this.startGenerated(ctx, mood);
  }

  private startGenerated(ctx: AudioContext, mood: Exclude<MusicMood, 'silent'>): void {
    this.startDrone(ctx, MOODS[mood].drone);
    if (this.timer === null) {
      this.nextBeat = ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), SCHEDULE_MS);
    }
  }

  private schedule(): void {
    const ctx = this.engine.ctx;
    if (!ctx || this.mood === 'silent' || document.hidden) return;
    const settings = MOODS[this.mood];
    const eighth = 30 / settings.bpm;
    // Si la pestaña estuvo dormida, no se ponen al día todas las notas perdidas.
    if (this.nextBeat < ctx.currentTime - 0.5) this.nextBeat = ctx.currentTime + 0.05;
    while (this.nextBeat < ctx.currentTime + LOOKAHEAD_S) {
      const t = this.nextBeat;
      const onBeat = this.beat % 2 === 0;
      if (settings.pulse && onBeat) this.pulse(ctx, t, this.beat % 8 === 0 ? 0.5 : 0.32);
      if (settings.tick && !onBeat) this.tick(ctx, t);
      if (Math.random() < settings.pluck) {
        const index = Math.floor(Math.random() * settings.reach);
        const freq = CRISOL_SCALE[index] ?? 220;
        this.pluck(ctx, t, freq * 2, onBeat ? 0.09 : 0.06);
      }
      // Cada ocho pulsos, una nota larga y grave que ancla la armonía.
      if (this.beat % 16 === 0)
        this.pluck(ctx, t, CRISOL_SCALE[Math.random() < 0.5 ? 0 : 3] ?? 110, 0.1, 3);
      this.beat++;
      this.nextBeat += eighth;
    }
  }

  private pluck(ctx: AudioContext, t: number, freq: number, level: number, length = 1.2): void {
    const dest = this.engine.music;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 6, t);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.2, t + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(filter).connect(env).connect(dest);
    const reverb = this.engine.reverb;
    if (reverb) {
      const send = ctx.createGain();
      send.gain.value = 1.2;
      env.connect(send).connect(reverb);
    }
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  private pulse(ctx: AudioContext, t: number, level: number): void {
    const dest = this.engine.music;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(env).connect(dest);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  private tick(ctx: AudioContext, t: number): void {
    const dest = this.engine.music;
    const buffer = this.engine.noiseBuffer;
    if (!dest || !buffer) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6000;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.06, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    source.connect(filter).connect(env).connect(dest);
    source.start(t, Math.random());
    source.stop(t + 0.06);
  }

  private startDrone(ctx: AudioContext, brightness: number): void {
    const dest = this.engine.music;
    if (!dest) return;
    if (this.drone) {
      this.drone.filter.frequency.setTargetAtTime(brightness, ctx.currentTime, 1.5);
      return;
    }
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.value = brightness;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 3);
    filter.connect(gain).connect(dest);
    // Un pulso lento en el filtro para que el bordón respire.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 120;
    lfo.connect(depth).connect(filter.frequency);
    lfo.start();
    const osc = [55, 55.3, 82.41].map((freq) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.connect(filter);
      o.start();
      return o;
    });
    osc.push(lfo);
    this.drone = { osc, filter, gain };
  }

  private stopDrone(ctx: AudioContext): void {
    const drone = this.drone;
    if (!drone) return;
    this.drone = null;
    drone.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.6);
    for (const o of drone.osc) o.stop(ctx.currentTime + 3);
  }

  /** Baja de antemano los mp3 de todas las fases (sin decodificarlos). */
  private prefetch(): void {
    for (const mood of ['menu', 'hunt', 'convergence', 'final'] as const) {
      const url = this.bank.url(`music.${mood}`);
      if (url) void this.file(url);
    }
  }

  private file(url: string): Promise<ArrayBuffer | null> {
    let file = this.files.get(url);
    if (!file) {
      file = fetch(url)
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null);
      this.files.set(url, file);
      // Si falló la red, el próximo intento vuelve a pedirlo.
      void file.then((data) => {
        if (!data) this.files.delete(url);
      });
    }
    return file;
  }

  private async decode(url: string): Promise<AudioBuffer | null> {
    if (this.decoded?.url === url) return this.decoded.buffer;
    const data = await this.file(url);
    if (!data) return null;
    // `decodeAudioData` entrega el búfer a la frecuencia del contexto: uno fuera de línea a
    // TRACK_RATE lo deja a la mitad del tamaño. El búfer suena igual en el contexto principal.
    let decoder: BaseAudioContext | null = null;
    try {
      decoder = new OfflineAudioContext(2, 1, TRACK_RATE);
    } catch {
      decoder = this.engine.ctx;
    }
    if (!decoder) return null;
    try {
      // `slice`: decodificar se queda con el ArrayBuffer y hay que guardar el mp3 para después.
      const buffer = await decoder.decodeAudioData(data.slice(0));
      this.decoded = { url, buffer };
      return buffer;
    } catch {
      return null;
    }
  }

  private startTrack(ctx: AudioContext, url: string): void {
    const request = this.request;
    void this.decode(url).then((buffer) => {
      const mood = this.mood;
      if (request !== this.request || mood === 'silent') return;
      const dest = this.engine.music;
      if (!buffer || !dest) {
        // El archivo no cargó: vuelve la música generada.
        this.startGenerated(ctx, mood);
        return;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const [loopStart, loopEnd] = loopBounds(buffer);
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(1, now + TRACK_FADE_IN);
      source.connect(gain).connect(dest);
      source.addEventListener('ended', () => gain.disconnect());
      source.start(now, loopStart);
      this.track = { source, gain };
    });
  }

  private stopTrack(ctx: AudioContext): void {
    const track = this.track;
    if (!track) return;
    this.track = null;
    const now = ctx.currentTime;
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setTargetAtTime(0.0001, now, TRACK_FADE_OUT);
    track.source.stop(now + TRACK_FADE_OUT * 5);
  }

  private stopScheduler(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }
}

/**
 * Dónde empieza y termina el sonido de verdad: el mp3 puede traer unas milésimas de silencio del
 * codificador al principio o al final, y en el bucle se oirían como un saltito.
 */
function loopBounds(buffer: AudioBuffer): [number, number] {
  const data = buffer.getChannelData(0);
  const edge = Math.min(data.length, Math.floor(buffer.sampleRate * 0.2));
  let first = 0;
  while (first < edge && Math.abs(data[first] ?? 0) < 1e-4) first++;
  let last = data.length - 1;
  while (last > data.length - edge && Math.abs(data[last] ?? 0) < 1e-4) last--;
  if (first >= edge || last <= data.length - edge) return [0, buffer.duration];
  return [first / buffer.sampleRate, (last + 1) / buffer.sampleRate];
}
