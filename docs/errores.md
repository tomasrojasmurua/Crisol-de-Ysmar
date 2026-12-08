# Registro de errores

Para la prueba con amigos: si a alguien se le cae el juego, queda anotado qué pasó, en qué versión,
en qué celular y en qué sala y partida. Así "se me cayó" se convierte en algo que se puede arreglar.

## Qué se anota

| Tipo          | Cuándo                                                                                                                                                                                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error`       | Una excepción en el celular (`window.onerror`), o el navegador le quitó el dibujo a la página (WebGL perdido: pantalla negra con la interfaz viva) y si se lo devolvió. También un **congelón**: más de 1 s sin cuadros en plena partida (en red o contra la IA), con el trabajo del cuadro anterior, el hueco fuera del juego y lo nuevo en la tarjeta gráfica. |
| `promesa`     | Una promesa rechazada que nadie atendió (`unhandledrejection`).                                                                                                                                                                                                                                                                                                  |
| `red`         | Se cortó la conexión (código de cierre, segundos conectado, si la app estaba en segundo plano), se recuperó (tras cuántos segundos), no se pudo volver, estado ilegible, la sala se reinició o la Sala respondió un error.                                                                                                                                       |
| `sala`        | Una excepción dentro de la Sala (Durable Object), al procesar un mensaje o en un paso.                                                                                                                                                                                                                                                                           |
| `rendimiento` | No es un error: al terminar cada partida en red, el ping (típico, peor 5% y máximo), cuánto tarda en volver confirmado un toque, el colchón, los cortes y el informe de cuadros por segundo y una línea de la partida (magos, rondas, resultado). Sirve para saber de dónde viene el lag sin pedir capturas.                                                     |
| `opinion`     | No es un error: al final de cada partida en red se pregunta "¿Cómo se jugó?" (Fluida, Con tirones, Muy trabada) y, si quieren, "¿Qué mejorarías?". Va con el ping de ese celular. `pnpm errores` lo muestra aparte, en "Qué dijeron los jugadores", y el rendimiento de cada partida en su propia tabla.                                                         |

| `servidor` | No es un error: al terminar cada serie, cómo anduvo la Sala (`apps/server/src/roomPerf.ts`): cuántas veces se atrasó su reloj y cuánto, pasos perdidos, trabajo por vuelta, la carga de la máquina (en Santiago, también lo peor de los últimos 10 minutos y la CPU "robada" por Google, que delata si la e2-micro se quedó sin ráfaga, la CPU de la máquina entera y la pausa más larga para ordenar la memoria), el peor atraso de cada 10 s y la vuelta más lenta: cuándo fue, cuánto se llevó el núcleo, la IA y armar los estados, y qué había en la arena. Lo manda la Sala, no un celular. |

**Caja negra** (`apps/client/src/platform/BlackBox.ts`): el informe de `rendimiento` sale al
terminar la serie, así que antes se perdía justo cuando más importa: si Safari cerraba la pestaña
por memoria, si el celular se colgaba o si alguien cerraba el juego a la mitad. Ahora, cada 10 s
de partida en red, el celular guarda ese mismo informe. Si alguien sale a la mitad, sale al tiro;
si la página murió, sale al abrir el juego de nuevo. Su primera línea, `Corte:`, dice cómo
terminó: "la página se cayó a la vista, sin cerrarse" (una caída: alerta), "se cerró o recargó, o
el sistema la descartó fuera de la app" o "salió a mitad de partida" (alerta). En Chrome para
Android el informe trae además la memoria de JavaScript (`Memoria JS: al empezar→al final (máx.)`).

Además, el resumen de `rendimiento` de cada celular trae una **línea de tiempo cada 10 s** de red
(peor ping, veces que se vació el colchón y silencios de la Sala) y de cuadros (fps, tirones y
conjuros en pantalla), los tirones por momento de la partida (Caza, Muerte súbita, Entre rondas…)
y según cuántos conjuros había, y en Chrome para Android por dónde se conecta (wifi o datos
móviles, y si cambió en plena partida) y la batería al empezar y al terminar, y a qué ritmo iba la pantalla (por ejemplo "120 Hz el 70% · 60 Hz el 30%": un celular de 120 Hz que ahorra batería baja a 60 a ratos). `pnpm errores` junta
las líneas de tiempo de cada sala, la de la Sala y la de cada celular: si todos se trabaron en el
mismo tramo fue la Sala o una red compartida; si fue uno solo, su conexión o su celular.

Cada informe lleva: versión del juego (`v79 · abc1234`), celular y navegador resumidos
(`Android 13 · SM-A145M · Chrome 131 · 8 núcleos · 4 GB`), pantalla, código de sala, partida
(`red #2 · free4 · ronda 3`), un número al azar por visita (agrupa los informes de una misma vez que
se abrió el juego) y segundos desde que se abrió la página.

De la conexión, el servidor anota solo **la compañía** por la que llegó el informe (columna
`network`, la da Cloudflare: "Entel PCS…", "VTR…"). Dice si eran datos móviles o el internet de la
casa, y si varios jugaban en la misma red, también en iPhone, que no lo dice por sí mismo.

**Sin datos personales:** ni el nombre del jugador, ni la IP, ni el texto completo del navegador,
ni nada de lo guardado en el celular. Los informes se borran solos a los 30 días.

Para no inundar la base: el mismo problema se manda una vez cada 30 s, hay un tope de 40 informes
por visita y salen juntos cada 3 s (o al cerrar o esconder la página, con `sendBeacon`).

## Cómo leerlos

- **Desde GitHub (también en el celular):** Actions → **Leer errores** → Run workflow. Se puede
  elegir cuántas horas hacia atrás y una sala. El resultado queda en el resumen de la ejecución: un
  resumen agrupado por problema, los últimos 60 informes en hora de Chile y las pilas de error.
- **Desde un computador:** `pnpm errores` (opciones `--horas 6`, `--sala ABCD`), con
  `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en el entorno.

- **Alertas de fluidez:** arriba de todo va "Alertas de fluidez", con cada partida o Sala que se
  salió de lo normal (tirones, jalones, algo compilado o bajado en plena pelea, nitidez que cambia
  mucho, canal rápido cerrado, colchón vaciado, silencios largos, reloj de la Sala atrasado). Los
  umbrales están en `scripts/alertas.mjs`. `pnpm errores --alertas` muestra solo eso. El flujo
  **Vigilar la fluidez** lo revisa solo cada mañana y abre un aviso (issue, llega por correo) si
  hubo alguna.

Las pilas vienen del código compilado; los mapas (`*.js.map`) se publican junto al juego, así que se
pueden traducir a archivo y línea del código fuente.

## Piezas

| Pieza                                                  | Qué hace                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| `packages/protocol/src/errorReport.ts`                 | Forma del informe, limpieza y topes, resumen del celular.         |
| `apps/client/src/platform/ErrorReporter.ts`            | Escucha errores, junta, filtra y manda los informes.              |
| `apps/client/src/net/NetMatch.ts`                      | Anota los cortes y reconexiones (`reportProblem('red', …)`).      |
| `apps/server/src/errorLog.ts`                          | `POST /api/errors`, guarda en D1 y anota los errores de la Sala.  |
| `apps/server/wrangler.jsonc`                           | Enlace `ERRORS` a la base `crisol-errores` (se crea al publicar). |
| `scripts/errores.mjs`, `.github/workflows/errores.yml` | Leer el registro.                                                 |

La tabla `reports` se crea sola la primera vez que llega un informe. Si el enlace a D1 no existe
(desarrollo local o pruebas), el servidor responde igual y no guarda nada.
