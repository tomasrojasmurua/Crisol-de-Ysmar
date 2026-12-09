/**
 * Prueba de pantalla negra: abre `prueba-pantalla.html` en un Chromium sin ventana (con la
 * tarjeta gráfica de software, como un celular sin trucos) y falla si algún cuadro de la partida,
 * de la Caza a la muerte súbita, quedó negro. Ver `src/prueba/pantalla.ts`.
 *
 * Uso: `pnpm --filter @crisol/client prueba:pantalla`. Busca Chrome en CHROME (una ruta), si no
 * el Chromium de Playwright.
 */
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

/**
 * Un cuadro con más de esta parte en negro absoluto es la pantalla negra. Uno sano tiene menos
 * de un 15% (el cielo de noche); la pantalla negra del 8 de diciembre, el 100%.
 */
const MAX_BLACK = 0.6;
/** Ni casi sin luz (en 0 a 255): en la muerte súbita, con todo oscurecido, va por 11. */
const MIN_LIGHT = 4;
const TIMEOUT_MS = 240_000;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadChromium() {
  const require = createRequire(import.meta.url);
  for (const name of ['playwright-core', 'playwright']) {
    try {
      return require(name).chromium;
    } catch {
      // Se prueba el siguiente.
    }
  }
  throw new Error('Falta Playwright: instala playwright-core o corre donde ya esté.');
}

const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 0, host: '127.0.0.1' },
});
await server.listen();
const address = server.httpServer?.address();
const port = typeof address === 'object' && address ? address.port : 5173;

const chromium = loadChromium();
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = false;
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/prueba-pantalla.html`);
  await page.waitForFunction(() => window.crisolPrueba?.done === true, null, {
    timeout: TIMEOUT_MS,
    polling: 500,
  });
  const result = await page.evaluate(() => window.crisolPrueba);
  if (result.error) throw new Error(`La página falló: ${result.error}`);
  if (errors.length > 0) throw new Error(`Errores en la página:\n${errors.join('\n')}`);
  const frames = result.frames;
  if (frames.length === 0) throw new Error('No se midió ningún cuadro.');
  const dark = frames.filter((frame) => frame.black > MAX_BLACK || frame.mean < MIN_LIGHT);
  for (const frame of frames) {
    const mark = dark.includes(frame) ? '✗' : '·';
    console.log(
      `${mark} ${frame.label.padEnd(36)} luz ${frame.mean.toFixed(1).padStart(5)}  negro ${(frame.black * 100).toFixed(0).padStart(3)}%`,
    );
  }
  if (dark.length > 0) {
    failed = true;
    console.error(`\nPantalla negra en ${dark.length} de ${frames.length} cuadros.`);
  } else {
    console.log(`\nSin pantalla negra en ${frames.length} cuadros, de la Caza a la muerte súbita.`);
  }
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
