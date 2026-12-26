/**
 * Cómo se siente la partida en red, medido: unos celulares sin pantalla, con el código de red
 * real del juego y la red que se pida, juegan una sala de todos contra todos (la IA completa) y
 * cada uno cuenta, cuadro a cuadro, retrocesos y tirones de los magos y cómo salen sus hechizos
 * (ver `sensacion.ts`). Sin cortes ni salidas a WhatsApp: eso lo prueba `celulares.test.ts`.
 * No corre en CI: se lanza con una Sala local (`pnpm dev:server` o `pnpm --filter
 * @crisol/server sala`):
 *
 *   SALA=http://127.0.0.1:8080 pnpm exec vitest run --config apps/client/red/vitest.config.ts sensacion
 *
 * Variables: LAG (ms de ida y vuelta, 80), PERDIDA (%, 3), JUGADORES (3), SEGUNDOS (90) y
 * REPORTE (archivo donde dejar el resultado en JSON). Sirve para comparar un cambio con otro en
 * la misma máquina: los números cambian un poco de una corrida a otra.
 */
import { type ChildProcess, fork } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { expect, test } from 'vitest';
import type { PhoneCommand, PhoneStatus } from './celular';

const BASE = process.env.SALA ?? '';
const LAG = Number(process.env.LAG ?? 80);
const LOSS = Number(process.env.PERDIDA ?? 3);
const PLAYERS = Number(process.env.JUGADORES ?? 3);
const SECONDS = Number(process.env.SEGUNDOS ?? 90);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : (sorted[Math.floor(sorted.length / 2)] ?? 0);
}

const round = (value: number, digits = 1) => Number(value.toFixed(digits));

test.skipIf(!BASE)(
  'cómo se ven los magos y los hechizos en red',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'crisol-sensacion-'));
    process.env.VITE_SERVER_URL = BASE;
    await build({
      configFile: false,
      logLevel: 'warn',
      root: join(import.meta.dirname, '..'),
      build: {
        ssr: join(import.meta.dirname, 'celular.ts'),
        outDir: dir,
        target: 'node22',
        minify: false,
        rollupOptions: { output: { entryFileNames: 'celular.mjs' } },
      },
      ssr: { noExternal: true },
    });
    const bundle = join(dir, 'celular.mjs');
    const created = await fetch(`${BASE}/api/rooms`, { method: 'POST' });
    const { roomCode } = (await created.json()) as { roomCode: string };

    const phones = Array.from({ length: PLAYERS }, (_, i) => {
      const phone: { name: string; child: ChildProcess; status: PhoneStatus | null } = {
        name: `Amigo${i + 1}`,
        child: fork(bundle, [], {
          env: {
            ...process.env,
            NOMBRE: `Amigo${i + 1}`,
            CODIGO: roomCode,
            ALMACEN: join(dir, `almacen${i + 1}.json`),
            DIRECCION: `?lag=${LAG}&perdida=${LOSS}`,
            SENSACION: '1',
          },
          stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        }),
        status: null,
      };
      phone.child.on('message', (m) => {
        phone.status = (m as { status: PhoneStatus }).status;
      });
      return phone;
    });
    const tell = (child: ChildProcess, command: PhoneCommand) => child.send(command);
    const host = phones[0];
    if (!host) throw new Error('sin celulares');
    await sleep(3000);
    tell(host.child, {
      cmd: 'settings',
      settings: {
        mode: { kind: 'ffa', players: Math.max(4, PLAYERS) },
        minutes: 1,
        bestOf: 3,
        glyphs: true,
        omen: false,
        lives: true,
        botLevel: 'duelist',
      },
    });
    await sleep(2000);
    for (let tries = 0; tries < 10 && !phones.every((p) => p.status?.started); tries++) {
      const boss = phones.find((p) => p.status?.playerId === p.status?.hostId) ?? host;
      tell(boss.child, { cmd: 'begin' });
      await sleep(3000);
    }
    await sleep(SECONDS * 1000);

    const rows = phones.map((p) => {
      const feel = p.status?.feel;
      const minutes = (feel?.seconds ?? 0) / 60 || 1;
      const rivalMinutes = (feel?.rivalSeconds ?? 0) / 60 || 1;
      return {
        celular: p.name,
        segundos: round(feel?.seconds ?? 0, 0),
        retrocesosPorMin: round((feel?.selfBackward ?? 0) / minutes),
        retrocesosGrandesPorMin: round((feel?.selfBackwardBig ?? 0) / minutes),
        correccionesPorMin: round((feel?.corrections.length ?? 0) / minutes),
        correccionM: round(median(feel?.corrections ?? []), 2),
        tironesTuyosPorMin: round((feel?.selfHitches ?? 0) / minutes),
        tironesRivalPorMin: round((feel?.rivalHitches ?? 0) / rivalMinutes),
        hechizos: feel?.spellDelayMs.length ?? 0,
        salidaMs: round(median(feel?.spellDelayMs ?? []), 0),
        desfaseM: round(median(feel?.spellGapM ?? []), 2),
        cortes: p.status?.stalls,
      };
    });
    console.table(rows);
    if (process.env.REPORTE) writeFileSync(process.env.REPORTE, JSON.stringify(rows, null, 1));
    for (const p of phones) p.child.kill();
    rmSync(dir, { recursive: true, force: true });
    expect(rows.every((r) => r.segundos > 10)).toBe(true);
  },
  900_000,
);
