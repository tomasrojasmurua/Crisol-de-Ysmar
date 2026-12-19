/**
 * Capturas de la vitrina de los hechizos (`prueba-hechizos.html`): abre Chromium sin ventana y
 * guarda una imagen por hechizo y cuadro en la carpeta que se pida.
 *
 * Uso: `node prueba/hechizos.mjs <carpeta> [hechizo:cuadro,cuadro:vista:estilo …]`
 * Ejemplo: `node prueba/hechizos.mjs /tmp/h fireball:4,10:lado:pintado meteor:20,40:jugador`
 * Animaciones de prueba: `FLIPBOOKS='{"meteoro":{"url":"/…","cols":6,…}}' node prueba/…`
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [out = 'capturas-hechizos', ...requests] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 0, host: '127.0.0.1' },
});
await server.listen();
const address = server.httpServer?.address();
const port = typeof address === 'object' && address ? address.port : 5173;
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (error) => console.error('pageerror', error.message));
  await page.goto(`http://127.0.0.1:${port}/prueba-hechizos.html`);
  await page.waitForFunction(() => window.crisolHechizos?.ready === true, null, {
    timeout: 180_000,
  });
  for (const request of requests) {
    const [spell, frameList = '6', view = 'jugador', style = 'antes', quality = 'alta'] =
      request.split(':');
    // "6,9,12" o un tramo "0-40" (todos los cuadros entre los dos).
    const frames = frameList.includes('-')
      ? (() => {
          const [from, to] = frameList.split('-').map(Number);
          return Array.from({ length: to - from + 1 }, (_, i) => from + i);
        })()
      : frameList.split(',').map(Number);
    const images = await page.evaluate((options) => window.crisolHechizos.shot(options), {
      spell,
      frames,
      view,
      quality,
      style,
      flipbooks: process.env.FLIPBOOKS ? JSON.parse(process.env.FLIPBOOKS) : undefined,
    });
    images.forEach((data, index) => {
      const file = join(out, `${spell}-${view}-${style}-${frames[index]}.jpg`);
      writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      console.log(file);
    });
  }
} finally {
  await browser.close();
  await server.close();
}
