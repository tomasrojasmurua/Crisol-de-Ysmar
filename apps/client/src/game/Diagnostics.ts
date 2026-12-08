import type * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import { DeviceWatch } from '../platform/DeviceWatch';
import { reportProblem } from '../platform/ErrorReporter';
import {
  countSkinnedFrame,
  resetSkinnedPeak,
  skinnedPeak,
  skinnedWizardsLoaded,
} from '../render/wizard/SkinnedWizard';
import { FpsMeter } from '../ui/FpsMeter';
import { type FrameWork, MatchPerfLog, type QualityName, type SceneLoad } from './MatchPerfLog';

/** Lo que usa este archivo de `PerformanceLongAnimationFrameTiming` (Chrome 123 o más nuevo). */
interface LongFrameEntry extends PerformanceEntry {
  readonly styleAndLayoutStart: number;
  readonly scripts: readonly { readonly duration: number }[];
}

/** Lo que Chrome dice de la memoria de JavaScript (`performance.memory`); Safari no lo tiene. */
interface HeapInfo {
  readonly usedJSHeapSize: number;
  readonly jsHeapSizeLimit: number;
}
/** Cada cuánto se mira la memoria de JavaScript (leerla no cuesta, pero no hace falta más). */
const HEAP_EVERY_MS = 2000;

/** Un cuadro que llega después de esto (ms) es un congelón: el juego se detuvo a la vista. */
const FREEZE_MS = 1000;
/** Tope de congelones anotados por partida, para no inundar el registro si el celular se arrastra. */
const MAX_FREEZES = 4;

/** Lo que había en el último cuadro de partida, para comparar con el que llega tras un congelón. */
interface FrameSnapshot {
  readonly at: number;
  readonly jsMs: number;
  readonly simMs: number;
  readonly programs: number;
  readonly textures: number;
  readonly geometries: number;
  readonly models: number;
}

/**
 * Los datos de rendimiento: el medidor de FPS, los datos de la conexión y el informe de la
 * partida. Solo se ven si se activan en Pausa; el informe se arma siempre (es barato).
 */
export class Diagnostics {
  private readonly fpsMeter: FpsMeter;
  private readonly perfLog = new MatchPerfLog();
  /** Conexión y batería del celular (solo Chrome en Android las dice). */
  private readonly device = new DeviceWatch();
  private readonly netBadge: HTMLElement;
  private online = false;
  private audioCutsSeen = 0;
  private frameStart = 0;
  /** Cuándo terminó el último cuadro de partida: los cuadros largos del menú no cuentan. */
  private lastMatchFrameAt = Number.NEGATIVE_INFINITY;
  /** Cuándo empezó el cuadro anterior (de partida o no) y cuánto tardó en llegar este. */
  private lastBeginAt = Number.NEGATIVE_INFINITY;
  private gapMs = 0;
  /**
   * Cuánto estuvo escondida la página desde el cuadro anterior: ese tiempo no es congelón. Si el
   * juego estaba trabado, los avisos de esconderse y volver llegan juntos al destrabarse y no
   * descuentan nada, que es lo justo: el congelón fue todo el hueco.
   */
  private hiddenAt: number | null = null;
  private hiddenMs = 0;
  private wentAway = false;
  private awayInGap = false;
  private lastMatchFrame: FrameSnapshot | null = null;
  private freezes = 0;
  private quality: QualityName = 'alta';
  /** Memoria de JavaScript en la partida (MB): al empezar, la última y la mayor. Solo Chrome. */
  private heap: { first: number; last: number; max: number; limit: number } | null = null;
  private heapAt = Number.NEGATIVE_INFINITY;

  constructor(
    parent: HTMLElement,
    private readonly audio: AudioEngine,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.fpsMeter = new FpsMeter(parent);
    this.netBadge = document.createElement('div');
    this.netBadge.className = 'net-badge';
    this.netBadge.hidden = true;
    parent.append(this.netBadge);
    this.watchLongFrames();
    document.addEventListener('visibilitychange', () => {
      const now = performance.now();
      if (document.hidden) {
        this.hiddenAt = now;
        this.wentAway = true;
      } else if (this.hiddenAt !== null) {
        this.hiddenMs += now - this.hiddenAt;
        this.hiddenAt = null;
      }
    });
  }

  /**
   * Chrome avisa cada cuadro de más de 50 ms en que la página estuvo ocupada, y en qué: así el
   * informe distingue un tirón del juego (código, estilo y diseño) de uno de la tarjeta gráfica.
   */
  private watchLongFrames(): void {
    if (!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return;
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as LongFrameEntry[]) {
          if (entry.startTime - this.lastMatchFrameAt > 500) continue;
          const end = entry.startTime + entry.duration;
          const layoutMs = entry.styleAndLayoutStart > 0 ? end - entry.styleAndLayoutStart : 0;
          const scriptMs = (entry.scripts ?? []).reduce((sum, script) => sum + script.duration, 0);
          this.perfLog.pageHitch({ durationMs: entry.duration, scriptMs, layoutMs });
        }
      }).observe({ type: 'long-animation-frame' });
    } catch {
      // Sin este dato el informe dice igual cuántos tirones hubo.
    }
  }

  get enabled(): boolean {
    return this.fpsMeter.enabled;
  }

  set enabled(on: boolean) {
    this.fpsMeter.enabled = on;
    this.netBadge.hidden = !(on && this.online);
  }

  /** En red se muestran también los datos de la conexión (si los datos están activados). */
  set net(online: boolean) {
    this.online = online;
    this.netBadge.hidden = !(online && this.fpsMeter.enabled);
  }

  netStats(text: string): void {
    this.netBadge.textContent = text;
  }

  /** `screenCapped`: el celular frena la pantalla a 30 cuadros (ver render/ScreenCap.ts). */
  matchStarted(pixelRatio: number, quality: QualityName, screenCapped = false): void {
    this.perfLog.start(pixelRatio, quality, screenCapped);
    resetSkinnedPeak();
    this.device.start();
    this.audioCutsSeen = this.audio.interruptions;
    this.quality = quality;
    this.lastMatchFrame = null;
    this.freezes = 0;
    this.heap = null;
    this.heapAt = Number.NEGATIVE_INFINITY;
  }

  /**
   * La memoria de JavaScript (solo Chrome la dice): si crece toda la partida, algo no se libera
   * y el celular termina frenándose o cerrando la pestaña.
   */
  private sampleHeap(now: number): void {
    if (now - this.heapAt < HEAP_EVERY_MS) return;
    this.heapAt = now;
    const memory = (performance as Performance & { memory?: HeapInfo }).memory;
    if (!memory?.usedJSHeapSize) return;
    const used = Math.round(memory.usedJSHeapSize / 1e6);
    const limit = Math.round(memory.jsHeapSizeLimit / 1e6);
    if (!this.heap) this.heap = { first: used, last: used, max: used, limit };
    else {
      this.heap.last = used;
      this.heap.max = Math.max(this.heap.max, used);
    }
  }

  /** Empieza un cuadro: se mide desde aquí. */
  beginFrame(frameMs: number): void {
    const now = performance.now();
    this.gapMs = now - this.lastBeginAt - this.hiddenMs;
    this.awayInGap = this.wentAway;
    this.hiddenMs = 0;
    this.wentAway = false;
    this.lastBeginAt = now;
    this.frameStart = now;
    this.renderer.info.reset();
    this.fpsMeter.sample(frameMs);
  }

  /** Un cuadro de juego terminado (no se llama en pausa ni con el resultado a la vista). */
  /** `expectedMs`: cuánto debía durar según la pantalla y el tope (ver render/FrameLimiter.ts). */
  matchFrame(
    frameMs: number,
    simMs: number,
    load?: SceneLoad,
    moment?: string,
    expectedMs = 0,
  ): void {
    const info = this.renderer.info;
    const work: FrameWork = {
      simMs,
      jsMs: performance.now() - this.frameStart,
      calls: info.render.calls,
      triangles: info.render.triangles,
      spells: load?.spells,
      particles: load?.particles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length,
      models: skinnedWizardsLoaded(),
      expectedMs,
    };
    this.perfLog.frame(frameMs, work, moment);
    this.sampleHeap(this.frameStart);
    countSkinnedFrame();
    if (this.gapMs >= FREEZE_MS) this.reportFreeze(work, load, moment);
    this.lastMatchFrameAt = performance.now();
    this.lastMatchFrame = {
      at: this.lastMatchFrameAt,
      jsMs: work.jsMs,
      simMs,
      programs: work.programs ?? 0,
      textures: work.textures ?? 0,
      geometries: work.geometries ?? 0,
      models: work.models ?? 0,
    };
    while (this.audioCutsSeen < this.audio.interruptions) {
      this.audioCutsSeen += 1;
      this.perfLog.audioCut();
    }
  }

  /**
   * El juego estuvo más de un segundo sin dar un cuadro con la página a la vista. Va al registro
   * también contra la IA (el informe de la partida solo sale en red), con lo que sirve para saber
   * quién lo trabó: el cuadro anterior (nuestro código), el hueco entre cuadros (el navegador, la
   * tarjeta gráfica o la memoria) o algo nuevo en la tarjeta gráfica (sombreadores, texturas).
   */
  private reportFreeze(work: FrameWork, load: SceneLoad | undefined, moment?: string): void {
    if (this.freezes >= MAX_FREEZES) return;
    this.freezes += 1;
    const prev = this.lastMatchFrame;
    // El cuadro anterior fue de partida si terminó después de que empezó el anterior a este.
    const prevIsMatch = prev !== null && prev.at >= this.lastBeginAt - this.gapMs;
    const ms = (value: number): string => `${Math.round(value)} ms`;
    const delta = (now: number | undefined, before: number): string => {
      const change = (now ?? 0) - before;
      return change > 0 ? `+${change}` : `${change}`;
    };
    const lines = [
      `Hueco de ${(this.gapMs / 1000).toFixed(1)} s sin cuadros · ${moment ?? 'partida'}${this.awayInGap ? ' · salió a otra app en medio' : ''}`,
      prev && prevIsMatch
        ? `Cuadro anterior: ${ms(prev.jsMs)} de JavaScript (simulación ${ms(prev.simMs)}) · después, ${ms(this.frameStart - prev.at)} fuera del juego`
        : 'Cuadro anterior: fuera de la partida (pausa o carga)',
      `Este cuadro: ${ms(work.jsMs)} de JavaScript (simulación ${ms(work.simMs)}) · ${work.calls} dibujos`,
      prev && prevIsMatch
        ? `Cambios en la tarjeta: sombreadores ${delta(work.programs, prev.programs)} · texturas ${delta(work.textures, prev.textures)} · geometrías ${delta(work.geometries, prev.geometries)} · Errantes ${delta(work.models, prev.models)}`
        : `En la tarjeta: ${work.programs ?? 0} sombreadores · ${work.textures ?? 0} texturas · ${work.geometries ?? 0} geometrías`,
      `En pantalla: ${load?.spells ?? 0} conjuros · ${load?.particles ?? 0} partículas · gráficos ${this.quality}`,
      `Sonido: ${this.audio.playing ? 'andando' : 'cortado'}`,
    ];
    reportProblem('error', 'Congelón: el juego se detuvo más de 1 s a la vista', lines.join('\n'));
  }

  /** El ritmo de la pantalla en este cuadro (ms entre llamadas, ver render/FrameLimiter.ts). */
  screenRate(intervalMs: number): void {
    this.perfLog.screenRate(intervalMs);
  }

  /** Se quitó el tope de 60 porque con él había tirones (ver render/FrameLimiter.ts). */
  capReleased(): void {
    this.perfLog.capReleased();
  }

  resolutionChanged(pixelRatio: number): void {
    this.perfLog.resolutionChanged(pixelRatio);
  }

  qualityChanged(quality: QualityName): void {
    this.quality = quality;
    this.perfLog.qualityChanged(quality);
  }

  /** El informe de la partida aunque los datos estén apagados (para el registro remoto). */
  fullReport(): string[] {
    const lines = this.perfLog.summary(this.audio.playing);
    // La línea de tiempo va al final: es la más larga y la que menos importa si se corta.
    // Cuántos Errantes de Meshy hubo a la vez: para comparar cuadros con y sin ellos.
    const errantes = skinnedPeak();
    const heap = this.heap;
    const extra = [
      ...(heap
        ? [`Memoria JS: ${heap.first}→${heap.last} MB (máx. ${heap.max} de ${heap.limit})`]
        : []),
      ...this.device.lines(),
      ...(errantes > 0 ? [`Errantes 3D a la vez: ${errantes}`] : []),
    ];
    const last = lines.at(-1);
    if (last?.startsWith('Cada 10 s')) return [...lines.slice(0, -1), ...extra, last];
    return [...lines, ...extra];
  }

  /** El informe de la partida, si los datos están activados (si no, nada). */
  report(): string[] {
    return this.enabled ? this.perfLog.summary(this.audio.playing) : [];
  }
}
