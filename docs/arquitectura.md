# Arquitectura del código

El plan original está copiado en
[traspaso/referencia/arquitectura-original.md](traspaso/referencia/arquitectura-original.md).

## Mapa de dependencias

```text
apps/client   apps/server   apps/balance
      \             |             /
       packages/content   packages/protocol
                 \             /
                  packages/core   (no depende de nadie)
```

`scripts/check-dependencies.mjs` falla si un archivo importa algo fuera de lo permitido.

## Principios

1. **Núcleo determinista:** 30 pasos por segundo, azar con semilla, sin reloj.
2. **Todo mago recibe intenciones** de un controlador intercambiable: dedo, IA o red.
3. **Los datos mandan:** balancear es editar tablas en `packages/content`.
4. **Cada tejido es un hechizo propio:** su efecto vive en `packages/core/src/spells/kit` y sus números en `packages/content`.
5. **Dibujar no es simular:** el render interpola entre pasos para verse a 60 cuadros por segundo.

## La partida en el núcleo

- `match/step.ts` avanza una ronda; `match/round.ts` tiene las fases, la zona, las caídas,
  los revividos y quién gana la ronda.
- `match/beasts.ts` mueve a las bestias neutrales y reparte Esencia; `match/shrines.ts` maneja
  los santuarios de la Convergencia.
- `mods.ts` combina los modificadores de Glifos y Presagios (`combineMods`) en un `WizardMods` por
  mago; `spells/payload.ts` los aplica al lanzar junto con la Esencia y el estado potenciado.
- La Afinidad viaja en `WizardSetup.affinity` (para dibujarla) y su efecto entra como otro cambio de
  `mods` con `affinityPatch`; los multiplicadores viven en `content/affinity.ts`.
- El mapa vive en `content/map.ts` (se arma con semilla fija) y llega al núcleo como
  `rules.map`. `match/obstacles.ts` empuja a los magos fuera de los obstáculos, corta proyectiles
  y revisa la línea de visión; `ai/navigation.ts` le da a los bots caminos con A* sobre una grilla.
- **Aventura (la Historia, en construcción):** `match/mechanisms.ts` mueve los mecanismos de
  los mapas que los traen (`MapLayout.mechanisms`): enredaderas, braseros, cristales, puentes y
  velos que se activan con un hechizo que lleva sus elementos (un proyectil o una explosión que
  los toca, o un mago que lanza a su lado), y puertas que se abren con otros. Mientras cortan el
  paso entran como obstáculos en `liveRules`. `weaving/knowledge.ts` limita qué elementos y qué
  largo de tejido sabe un mago (`WizardSetup.knows`); los bots lo respetan. Las piezas y sus
  números viven en `content/world.ts`, junto con `wall` (un muro de tramos redondos). En las
  partidas normales nada de esto existe: el estado no lleva `mechanisms` ni `knows`, así que
  la red no cambia.
- `match/series.ts` lleva el mejor de 3 y `match/modes.ts` arma duelo, equipos y todos contra todos.
- En el cliente, `render/arena/JungleView.ts` dibuja la jungla con mallas instanciadas (lo que
  queda entre la cámara y tu mago se transparenta), `ui/Minimap.ts` muestra el mapa y
  `content/src/sight.ts` decide qué rivales se ven (lo usan el celular y la Sala).
- En el cliente, `game/LocalMatch.ts` encadena rondas con bots, ofrece Glifos entre rondas y sortea el Presagio y las Afinidades de los bots; la red del Hito 2 reemplazará
  solo a los controladores.

## Red (desde el Hito 2)

La Sala corre el núcleo y es la única verdad. Corre en el servidor de salas de Santiago (Node) o,
si no está configurado, en un Durable Object de Cloudflare, que Cloudflare crea en el este de
Norteamérica aunque se le pida Sudamérica (ver `docs/servidor-santiago.md`). Los celulares
envían intenciones numeradas cada 33 ms y reciben el estado en cada paso (30 por segundo): en
binario y solo con lo que cambió. El celular guarda dos pasos de colchón (crece con los tirones y se
achica cuando sobra) y dibuja interpolando entre ellos. Tu conjuro en curso se predice desde que
tocas ✦.

- `apps/server/src/duel.ts` (`DuelHost`, puro y con pruebas) lleva la partida de cualquier modo
  con Glifos; `roomHost.ts` (`RoomHost`) conecta los sockets y el reloj sin saber dónde corre;
  `room.ts` (Cloudflare) y `node/main.ts` (Santiago) solo le pasan sus sockets. En el cliente,
  `net/NetMatch.ts` cumple la misma interfaz que `LocalMatch` (`game/MatchView.ts`), así que el
  dibujo y el HUD no cambian. Si alguien se corta, la IA juega por él y puede volver en 60 s con su
  token (guardado en la pestaña).
- Predicción: tu mago se mueve en el acto. El servidor dice en cada estado hasta qué mensaje
  tuyo ya jugó (`ack`); el celular parte de tu mago en el estado más nuevo y repite encima lo que
  falta con `walkTarget`, la misma función con que camina el núcleo. Tu tejido también se ve al
  tocar. Los demás se ven un poco en el pasado, interpolados. El colchón se adapta a la red.
  La predicción camina igual que la Sala también canalizando (más lento, `channelMoveMultiplier`):
  cada toque se juega en el orden de la Sala (toques, conjuro, caminata). Antes caminaba siempre
  con el conjuro del último estado, y al tocar ✦ y al salir el hechizo tu mago se corregía unos
  20 cm, unas 45 veces por minuto también sin lag.
- **Tus proyectiles salen de tu mano** (`anchorLaunches` en `NetMatch`): la Sala los lanza desde
  tu mago en el estado que se muestra, que va atrás del predicho (el colchón más la ida y vuelta).
  Al aparecer se dibujan corridos esa diferencia y se acomodan a su camino en 8 pasos. Antes
  salían de 0,5 a 2 m detrás de tu mago con 80 a 200 ms de lag.
- **Un mensaje de toques por paso** (`takeInputs` en `duel.ts`): la Sala juega los toques como
  los jugó el celular, uno por paso; si la red trae dos juntos, el segundo espera al paso
  siguiente (más de 2 esperando se juntan, para no atrasar). Antes se jugaban todos juntos: el
  mago caminaba un paso donde el celular había caminado dos, y tu mago daba saltitos atrás y
  adelante cada vez que la red se trababa. Mientras la IA juega por alguien, lo que llega se
  descarta.
  **Una caminata por toque:** si en un paso no llegó el toque (la red lo atrasó), la Sala camina
  igual en la última dirección y lo anota "a cuenta" (`credit` en el estado, protocolo 37, hasta
  medio segundo); cuando llega, juega sus toques sin volver a caminar por él, y el celular no
  repite al predecir los toques ya caminados a cuenta. Si se juntan más de 2, los pasos de los que
  se juegan juntos se caminan igual antes del paso (`walkAhead`, con `walkTarget` del núcleo).
  Antes la Sala quedaba un paso adelante tras cada atraso y uno atrás al juntar.
- **Corrección suave de tu mago** (`smoothSelf` en `NetMatch`): si la Sala te pone en otro lado
  (un empujón, un choque, un toque que llegó tarde), la diferencia se absorbe en unos pasos (la
  mitad en ~70 ms) en vez de verse de golpe; más de 3 m (un salto de verdad) se ve de una vez.
- **Reproducción sin saltos** (`playbackRate` y `lead` en `NetMatch`): cuando sobran estados en
  el colchón, el paso de más ya no se muestra de golpe (dos estados en un cuadro): se reparte
  reproduciendo un 12% más rápido (25% o 50% si llegó mucho junto) hasta que el dibujo vuelve a
  calzar con un estado. Cada paso parte donde terminó el dibujo del anterior. Las animaciones usan
  su propio reloj (`displayTick`), parejo y que nunca retrocede (antes, con el colchón vacío,
  retrocedían un paso en cada cuadro de espera). En una simulación con la red del iPhone con datos
  móviles: de 22 saltos de los rivales en 2 minutos a ninguno, y tu mago de 837 saltitos a 35.
- Estado en binario y por diferencias (`packages/protocol/src/stateCodec.ts`): cada conexión tiene
  un codificador en la Sala y un decodificador en el celular. El primer cuadro va completo y los
  siguientes solo con lo que cambió respecto del anterior (el WebSocket entrega en orden y sin
  perder). Las listas con `id` se comparan por id; los decimales viajan a milésimas; los textos
  repetidos, por su número en una tabla. En un duelo entre bots: unos 6 KB por paso en JSON contra
  ~220 B de promedio y < 700 B de máximo. Si un estado no se puede leer, el celular reconecta y
  recibe uno completo. El resto de los mensajes (sala, Glifos, ping) siguen en JSON.
- **Canal que no espera** (solo Santiago, desde el protocolo 24): por el WebSocket (TCP), un
  paquete perdido en la red móvil detiene todo lo que viene detrás hasta reenviarse (silencios de
  200 ms a más de 1 s, varias veces por minuto en la prueba del 21 de noviembre). Al conectar, el
  celular dice `fast` en el `hello`; la Sala (`node/rtc.ts`: libdatachannel nativo si la máquina
  lo tiene, `node/rtcNativo.ts`; si no, werift) le ofrece un canal de
  datos WebRTC sin reenvíos ni orden (`rtcOffer` / `rtcAnswer` por el WebSocket, sin STUN: la Sala
  anuncia su IP pública). Por él van los estados (`datagramCodec.ts`): cada uno como diferencia con
  el último que el celular **confirmó**, los textos con su número hasta que se confirman, y los
  eventos de los no confirmados repetidos en cada uno. El celular confirma el último estado leído
  una vez por paso, dentro del mismo paquete de los toques (`ack` en `intentsBatch`, protocolo
  26; solo, si ese paso no hubo toques), y muestra cada paso una vez (`frameKey`: ronda y paso) aunque llegue por los dos canales o
  desordenado, arma los pasos que faltan a medio camino (`net/fillGap.ts`) y no repite eventos.
  Con estados llegando por el canal (hace menos de 250 ms), los toques van solo por él: los dos
  anteriores y todo lo que no sea caminar que siga sin confirmar. Si no, van también por el
  WebSocket, cada número una vez y en orden; la Sala usa cada número una vez. Así cada celular le
  manda a la Sala un paquete por paso y no tres (cada paquete cuesta CPU en la Sala y en Caddy). Si el celular deja de confirmar 300 ms, los estados van también por el
  WebSocket hasta que vuelva. Si el canal no abre (UDP bloqueado), todo sigue por el WebSocket
  como antes. El resumen de red dice cuánto tardó en abrir y qué parte de los estados llegó por
  él. Prueba en Chromium con 15% de estados perdidos: `apps/client/red/canal.test.ts`.
- Rivales ocultos: si no ves a un rival (Velo, Bosque maldito, Sombra prestada o tu Ceguera), la
  Sala no manda dónde está ni qué teje (`DuelHost.frameFor`): llega quieto donde lo viste por
  última vez y en la lista `hidden`, y no se dibuja ni sale en el mapa. La lógica de visión vive en
  `packages/content/src/sight.ts`, compartida por celular y Sala.
- Medir: `?lag=150&perdida=5` en la dirección simula 150 ms de ida y vuelta y un 5% de mensajes
  atrasados (`net/LagSimulator.ts`). El indicador de red muestra ping, colchón, cortes, kB/s y el
  estado más grande del último rato.
- Cómo se siente (no corre en CI): `apps/client/red/sensacion.test.ts` juega con 3 celulares
  sin pantalla y la red pedida (`LAG`, `PERDIDA`) y cuenta, cuadro a cuadro y con el mismo
  `interpolated` del dibujo, las correcciones y retrocesos de tu mago, los tirones de los rivales
  y a qué distancia de tu mano salen tus proyectiles (`sensacion.ts`). Con `SENSACION_DETALLE=1`
  anota cada corrección con lo que decía la Sala. Sirve para comparar antes y después de un
  cambio en la misma máquina.
- Prueba de estrés (no corre en CI; necesita `pnpm dev:server`):
  - `apps/server/red/simulacion.test.ts`: 6 clientes simples contra la Sala, con lag y cortes.
  - `apps/client/red/celulares.test.ts`: 6 celulares sin pantalla, cada uno en su proceso con el
    código de red real (`NetMatch`), simulan una noche con amigos: quien crea la sala con 750 ms y
    15% de pérdida, túneles, WhatsApp con la conexión cortada por iOS, recargas y señal
    intermitente. Falla si alguno no vuelve a jugar su mago en 12 s tras cada problema. (Hasta el
    protocolo 37 estos celulares jugaban sin el lag ni la pérdida pedidos: `entorno.ts` se
    importaba después de `NetMatch`, que lee `?lag=` al cargarse.)
- Celular robusto:
  - **App de fondo:** al ocultarse la pestaña el celular manda `away`; la IA juega por ti y la Sala
    deja de mandarte el estado (ahorra batería y datos). Al volver, se descarta lo viejo y llega
    un estado completo. Antes, tu mago seguía caminando en la última dirección.
  - **Silencio:** jugando, si un jugador conectado no manda nada en 2 s (túnel, cambio de wifi a
    4G), la IA lo cubre hasta que vuelva a hablar. Los demás ven el aviso.
  - **Conexión colgada:** si con la app a la vista no llega nada en 6 s (3 s jugando, cuando la
    Sala manda 30 estados por segundo), el celular corta y reconecta; el primer intento va en el
    acto. Si un intento no contesta en 2,5 s se lanza otro al lado sin soltar el anterior y se
    queda el que abra primero: un intento que salió sin señal queda esperando aunque vuelva. Un intento de conexión que no contesta en 8 s se abandona y se repite (sin señal,
    el celular puede dejarlo colgado más de un minuto). Con el evento `online` reintenta en el
    acto, también si había un intento colgado.
  - **Sala de espera:** manda quien llegó primero entre los que siguen respondiendo (cualquier
    mensaje, también el ping). Si de quien manda no llega nada en 20 s, manda el siguiente; al
    volver recupera el mando.
  - **Rondas y revancha:** al empezar cada ronda se cuenta el silencio desde cero (antes todos
    parecían callados y la IA los tomaba un instante). Quien está fuera de la app no frena la
    revancha.
  - **Volver:** el pase para recuperar tu mago dura 3 horas en `localStorage`, así sirve aunque
    el sistema cierre la pestaña o entres de nuevo por el enlace. Al volver a la misma partida
    (`start` con `resume`), se sigue sin rearmar la escena. Se reintenta por 5 minutos.
- Salas de 2 a 6 y sus ajustes (`packages/protocol/src/settings.ts`): en la sala de espera, quien
  la creó elige el modo (duelo, 2v2, 3v3, libre de 4 o de 6), los minutos por ronda (2 a 5), las
  rondas (a 1, mejor de 3 o de 5) y si hay Glifos y Presagio; todos lo ven al instante (mensaje
  `settings`, que vuelve en `players`). `rulesForRoom` (content) estira o acorta las tres fases y
  el despertar del Guardián en proporción. Un modo con menos puestos que la gente que ya está no
  se acepta; si cambia el modo, los puestos se reparten de nuevo por orden de llegada y a quien
  cambió de número se le manda otro `welcome`. En equipos los puestos se alternan (1, 4, 2, 5…).
  Nada empieza solo: quien creó la sala toca "Empezar" y la IA ocupa los puestos libres. Con la
  partida empezada no entra nadie nuevo (sí vuelve quien se cortó, con su pase).

## Repetición de la mejor jugada

Al terminar la partida se repite la mejor jugada (ver `docs/diseno.md`, "La mejor jugada"). No
se vuelve a simular nada: se recorren estados guardados con el mismo dibujo de siempre.

- `game/ReplayRecorder.ts` guarda los últimos 330 pasos (11 s). En red solo guarda la referencia
  del estado que llegó: el decodificador arma cada estado nuevo sobre el anterior y comparte lo
  que no cambió, y nadie lo modifica después, así que no copia nada. Contra la IA la simulación
  cambia el estado en su lugar y `snapshotState` hace una copia liviana por paso (0,1 ms con el
  procesador 4 veces más lento; `structuredClone` entero costaba 0,5 ms por las bestias).
- Cada `StateFrame` lleva `best`, la mejor jugada de la partida hasta ahora según la Sala. Cuando
  cambia, el celular aparta sus pasos (1,5 s antes del primer golpe a 1,5 s después del último);
  la jugada se cierra 2 s después de su último golpe, así que todo sigue en lo guardado. Si no
  están (estabas fuera de la app), se repiten los últimos 5 s de la partida.
- `game/ReplayView.ts` es un `MatchView` que avanza un paso guardado por paso de reloj; "tu" mago
  es quien hizo la jugada, así la cámara va sobre su hombro. En red, a quien la Sala no te
  mostraba tampoco se lo ve en la repetición.

## Sonido

`apps/client/src/audio` sintetiza todo en vivo con Web Audio y escucha los mismos eventos que los
efectos. Cada sonido tiene una clave que puede reemplazarse por un archivo (ver [audio.md](audio.md)).

## Presupuestos de rendimiento

| Presupuesto                   | Límite    |
| ----------------------------- | --------- |
| Llamadas de dibujo por cuadro | < 150     |
| Triángulos en pantalla        | < 150.000 |
| Descarga inicial              | < 5 MB    |
| Paso de simulación (6 magos)  | < 2 ms    |
| Memoria de texturas           | < 128 MB  |

Medido en noviembre de 2026 (PR de rendimiento en Android): en 3v3 y en todos contra todos de 6
se dibujan unas 300 llamadas por cuadro con calidad Alta (antes casi 500), así que el presupuesto
de 150 todavía no se cumple; lo que más pesa ahora son los magos (15 a 23 piezas cada uno) y las
sombras. Reglas que lo sostienen:

- **Transparente y de dos caras lleva `forceSinglePass: true`.** Si no, three.js lo dibuja dos
  veces y recalcula su programa en cada pasada.
- **Las piezas quietas que comparten material se funden** en una sola malla
  (`mergeGeometries`), como en las bestias y el bastón de los magos. Las bestias lejanas
  (más de 26 m) además funden las patas.
- **La interfaz HTML se toca solo si algo cambió** (`setText`, `setHidden`, `setStyle` y
  `barWidth` en `ui/dom.ts`). Reasignar el mismo texto o el mismo `hidden` en cada cuadro obligaba
  a recalcular estilo, diseño y pintura de la página entera: medido con el procesador 4 veces más
  lento (más o menos un Galaxy A35), de 7,6 a 2,6 ms por cuadro, tiempo que el informe mostraba
  como "espera" y parecía de la tarjeta gráfica. Lo que se mueve en cada cuadro va en su propia
  capa (`will-change: transform`), las etiquetas de bestias tranquilas se esconden en vez de
  moverse invisibles y el minimapa se redibuja a 30 por segundo.
- **Nada lee `window.innerWidth` ni mide el DOM en cada cuadro**: después de mover etiquetas eso
  obliga a recalcular el diseño. El tamaño de la ventana está en `ui/viewport.ts`.
- **Calor y batería:** tope de 60 cuadros por segundo en partida (30 con Ahorro de batería) y 30
  en menús, pausa y resultado (`render/FrameLimiter.ts`). El ritmo de la pantalla es el hueco que deja por debajo
  al 40% de los huecos del último segundo, y se cuentan los cuadros de pantalla que pasaron, no
  las llamadas: con el promedio, en 120 Hz bastaba que algunos cuadros tardaran más de 8 ms para
  que se dibujara en cada llamada (el Galaxy A35 iba entre 60 y 120, disparejo y con el doble de
  trabajo); con el más corto, una sola llamada atrasada de Safari hacía creer que el iPhone era de
  150 Hz y se saltaban cuadros sueltos (jalones de 33 ms, hasta el 7 de diciembre). Nunca se salta
  una llamada que llega cuando el cuadro ya tocaba. En celulares la nitidez llega hasta 1,5 píxeles por punto,
  no 2. Las animaciones de interfaz que corren sin parar mueven `scale`, `opacity` o `transform`,
  nunca una sombra difusa (eso repinta la pantalla en cada cuadro).
- La resolución adaptativa (`render/AdaptiveResolution.ts`) baja un escalón bajo ~53 cuadros por
  segundo, de a dos bajo 30, y también actúa bajo 10; si bajar no ayuda, vuelve atrás. Un cuadro
  largo cuenta como mucho 40 ms en el promedio: unos tirones sueltos no bajan la nitidez (cada
  cambio rearma la imagen y es otro tirón).
- **Cada copia de un hechicero libera su esqueleto** (`SkinnedWizard.dispose`): cada uno tiene
  una textura de huesos en la tarjeta y quedaban 6 por partida de 6, de partida en partida.
- **Alarmas de fluidez.** El informe de cada partida cuenta los jalones (cuadros saltados que no
  llegan a 50 ms) y lo que apareció en plena pelea pasado el arranque (sombreadores, texturas,
  hechiceros). `scripts/alertas.mjs` marca lo que se sale de lo normal; `pnpm errores` lo pone
  arriba de todo y el flujo **Vigilar la fluidez** abre un aviso cada mañana si hubo algo, además
  de probar el canal rápido de Santiago. Si hay un tirón cada 3 s o menos durante un minuto, la
  calidad pasa sola a Liviana aunque el promedio sea bueno (`AutoQuality`).
- **Ningún hechicero de Meshy baja en plena pelea.** Al abrir bajan el Errante y el tuyo; los
  demás, de a uno y en los ratos libres fuera de partida (`preloadEveryWizard`), y en la sala de
  espera los de quienes están en ella. Su textura se sube a la tarjeta al bajar, no en el primer
  cuadro en que aparece. Antes, en un todos contra todos de 6 bajaban 3 a 5 en los primeros
  segundos y cada uno cambiaba de golpe el Errante provisorio y subía 1024 × 1024 en ese cuadro.
- **Los cuerpos giran suave** (`render/turn.ts`): magos y bestias se acercan a donde mira el
  estado (la mitad en ~25 ms) en vez de girar de golpe 30 veces por segundo.
- **Celular frenado a 30** (Modo de bajo consumo del iPhone): `render/ScreenCap.ts` lo detecta
  en los menús (la pantalla llama cada 33 ms aunque el juego casi no trabaje). Con el freno, 30
  cuadros por segundo cuentan como ir a tope: la resolución y la calidad automáticas no bajan por
  eso, se avisa una vez en partida y el informe de rendimiento lo anota.
- **Si el colchón de red se vacía, los rivales siguen de largo** (`NetMatch.hold` y `coast`),
  como en los juegos en línea grandes: magos, bestias y proyectiles siguen en la dirección que
  llevaban 133 ms (4 pasos) a la misma velocidad, luego frenan parejo y se detienen a los 333 ms
  (`coastDistance`). Al volver los estados, lo atrasado se salta hasta el colchón buscado (sus
  efectos y sonidos sí se juntan): los rivales ya se dibujaron más o menos ahí, y lo que quede de
  diferencia se absorbe en unos pasos, nunca hacia atrás. Antes todo se congelaba en cada hipo
  de la red (83 veces en un iPhone con datos móviles el 21 de noviembre); después paraban en seco
  a los 200 ms y al volver se recorría lo atrasado al doble de rápido (se veían acelerones). El
  informe de red anota los silencios de la Sala (más de 100 ms sin estado jugando y el más largo).
- **Lo que se repite se arma una vez.** Cada tipo de bestia se arma una sola vez y las demás se
  copian compartiendo sus mallas (`BeastView`, `TEMPLATES`); los anillos de estado de los magos
  comparten la suya por tamaño. Antes cada ronda armaba unas 20 bestias de golpe y era un tirón
  en cada cambio de ronda. En el juego publicado three.js no revisa los sombreadores al usarlos
  (`checkShaderErrors`, solo en desarrollo): cada revisión esperaba a la tarjeta gráfica.
- **Perfil fluido por tarjeta gráfica** (`platform/gpuTier.ts`): con Mali, PowerVR o Adreno
  500/600 se parte en Liviana, nitidez 1, la mitad de chispas y **sin tope de 60** (en el A35 a
  120 Hz, dibujar uno de cada dos cuadros daba 60 a 90 tirones por minuto los primeros 20 s, hasta
  que `CapGuard` lo quitaba). Si aun así no llega a ~53 cuadros por segundo, la resolución puede
  bajar de 1 hasta 0,75 (la interfaz es HTML y sigue nítida): el A34 pasaba la cuarta parte de la
  partida bajo 50. Se mira solo el nombre de la
  tarjeta: Samsung Internet se presenta como Linux de escritorio.
- **Los eventos de un paso se muestran una sola vez.** Entre rondas y en el resultado la Sala
  reenvía el estado quieto de a ratos: la Sala vacía sus eventos y `NetMatch` ignora los de un
  paso que ya mostró (antes el golpe final y sus sonidos se repetían detrás del resultado).
- **Ningún sombreador se compila en plena pelea** (`render/ShaderWarmup.ts`). En el menú, en los
  ratos libres, se lanzan los 155 hechizos en una partida de mentira, se arman sus vistas y
  efectos fuera de la escena y se compilan sin bloquear (`compileAsync`); queda una pieza por
  sombreador para sostenerlos. Medido en la jungla: de 6 a 12 compilaciones en los primeros 45 s
  de partida (cada una, un tirón en un Android de gama media) a ninguna.
- **Compilado no basta: cada muestra se dibuja una vez** (`prime` en `render/ShaderWarmup.ts`).
  Safari termina el sombreador recién en su primer dibujo (y la tarjeta arma ahí el resto del
  estado de dibujo), igual que Chrome sin compilación en paralelo: un hechizo "preparado" trababa
  igual el cuadro en que aparecía (en el iPhone, un cuadro de 7 s en Entrenamiento el 22 de
  diciembre; en la prueba con Chromium, de 3 a 18 s el primer Géiser, Ataúd de hielo, Muralla,
  Velo o Ventisca, y después 2 a 6 ms). Cada muestra se dibuja en un solo píxel del destino real,
  con las luces de la partida (una capa propia que las luces también tienen) y en el mapa de
  sombras: en el menú, de a una por rato libre y solo con calidad Alta (sin resplandor se
  dibujaría en la pantalla); lo que falte, detrás de la pantalla de carga y al cambiar la calidad.
  El sello pintado del tejido (`CastSigil`) también tiene su muestra: era el único sombreador que
  todavía aparecía con el primer tejido.
- **La magia que va y viene se recicla, no se arma** (`paintedBolt.ts`, `paintedFx.ts`,
  `paintedLightning.ts`). three.js revisa cada material nuevo en el cuadro en que aparece, aunque
  su sombreador ya esté compilado: en una pelea de 6 con el procesador 4 veces más lento eran
  unos 7 materiales nuevos por cuadro (cada estallido son 16 y cada proyectil 5). Los estallidos,
  los proyectiles pintados y los rayos terminados vuelven a una reserva y el siguiente los reusa;
  los tubos de un rayo se reescriben donde están en cada salto en vez de armarse de nuevo. Al
  cargar la partida (`GameScene.primeSpells`) se dejan listos 4 estallidos y 3 proyectiles por
  elemento, ya revisados por three.js. Medido en la misma pelea: de unos 400 materiales y
  geometrías nuevos cada 10 s a unos 30.
- **Cada partida empieza tapada por la pantalla de carga** (`game/MatchLoader.ts`,
  `ui/MatchLoading.ts`). Muestra el lugar, quiénes pelean, el Presagio y un consejo, y mientras
  tanto baja los hechiceros de Meshy de todos los magos y compila la escena ya armada (mapa,
  magos, bestias y santuarios) sin dibujarla; después la dibuja dos cuadros detrás de la pantalla
  y recién ahí la deja ver. Contra la IA la partida espera quieta (al menos 1,5 s y hasta que todo
  esté listo, con un tope de 20 s por si algo no baja); en red la Sala arma la partida y la deja
  quieta (etapa `loading`) hasta que cada celular avisa que terminó (`loaded`) o pasan 15 s
  (`LOADING_TICKS`), y empieza a la vez para todos; quien se cortó o salió de la app no frena a
  los demás. Esos cuadros no cuentan para la resolución adaptativa ni para el informe de la
  partida.
- **Al abrir, la pantalla de arranque** (`index.html` y `platform/BootScreen.ts`): logo y una
  barra que avanza sola mientras baja el código y después con lo que de verdad falta para ver el
  menú completo (letras, pintura del campamento y tu hechicero). No agrega espera: se va a los
  2,2 s de llegado el código aunque algo falte.
- **Una textura que se repite distinto que su atlas vive siempre** (`primeFlow` en
  `render/vfxTextures.ts`). three.js guarda en la tarjeta una copia por cada forma de repetir una
  imagen y la borra al liberar la última vista que la usa. Las estelas que corren por el Huracán,
  la Ola, el Volcán y la Granada solar se repiten a lo largo: cada uno volvía a subir 512 × 640 y
  sus mipmaps al aparecer (medido: una subida por lanzamiento). Ahora una vista fija se sube en el
  menú y ninguna se vuelve a subir en la partida. Lo mismo las texturas dibujadas en código de los
  efectos (destello, onda, columna): se suben al crearse, no con el primer golpe.
- **La preparación compila para donde se dibuja de verdad** (`compileFor` en
  `render/ShaderWarmup.ts`). Con calidad Alta la escena va a la textura del resplandor (color lineal
  y sin tono) y no a la pantalla: compilar para la pantalla daba otros sombreadores y cada hechizo
  nuevo igual compilaba el suyo en plena pelea. Medido en el 1v1 con Alta: de 14 compilaciones en
  los primeros 40 s de partida a 2 (en el primer cuadro). La preparación también arma un mago por
  cada pieza del Vestidor y cada Afinidad, uno con Velo, las bestias, un santuario, la marca del
  duelo y la guía, y muestra todo lo escondido (anillos de estado, hielo, tumba).
- **Nunca `texture.clone()` de three.js en una textura ya subida**: marca la imagen compartida
  como cambiada y la tarjeta la recibe entera otra vez (los atlas de 1152 × 768 de sellos y marcas,
  15 a 30 ms en un celular, cada vez que un mago tejía un elemento por primera vez). Se usa
  `textureView` (`render/vfxTextures.ts`) y las casillas de los atlas se arman una sola vez. Las
  imágenes de efectos se suben apenas bajan, en el menú (`render/earlyUpload.ts`).
- **Los bordes de la arena se arman una vez por mapa y se guardan** (`ArenaView.setLayout`):
  rearmarlos liberaba materiales y sombreadores, y la primera partida desde el menú compilaba unos
  diez en su primer cuadro.
- **Sin chispas vivas, las partículas no se suben ni se dibujan**; el color se sube solo al nacer
  una.
- **No cambiar cuántas luces hay en escena**: eso recompila todos los materiales. La linterna se
  apaga con la intensidad, no escondiéndola. Al cambiar la calidad (las sombras sí cambian) se
  recompila sin bloquear y mientras tanto queda el último cuadro a la vista (hasta 3 s).
- **Lo quieto y áspero del escenario usa `matte()`** (`render/arena/matte.ts`, material de solo
  luz difusa): con aspereza de 0,85 a 1 el brillo del material realista casi no se ve, pero se
  pagaba en cada píxel del suelo y los árboles. Medido con la tarjeta gráfica por software a 1,5
  píxeles por punto: 22 a 24% menos trabajo por cuadro en Liviana y 12 a 14% en Alta.
- **Al abrir, nada se sube de golpe** (`render/earlyUpload.ts`). Las imágenes de efectos, escenario
  y hechiceros hacen fila y suben a la tarjeta de a una por rato libre, desde 2,5 s después de
  abrir; lo que quede lo sube la pantalla de carga antes de la pelea (`flushEarlyUploads`). Antes
  subían apenas bajaban: con el procesador 4 veces más lento, unos 3 s seguidos en que el menú
  recién aparecido no respondía. Con campamento, la arena 3D tampoco se dibuja mientras la
  pintura carga (`Menu.campComing`): se dibujaba tapada y subía todas sus texturas en ese
  momento. La preparación del Vestidor espera 8 s (antes 1,5, justo al aparecer el menú).
- **El menú no mide la página en cada cuadro.** El recuadro del retrato se guarda (se mide solo
  mientras el menú entra), el lienzo de partículas sabe su tamaño por un observador y el retrato
  usa el tamaño guardado del lienzo: cada lectura obligaba a recalcular estilo y diseño.
- **El menú reposa** (`ui/MenuRest.ts`): tras 30 s sin tocar la pantalla fuera de partida (y fuera
  del Vestidor) se pausan las animaciones del campamento y del menú, se detienen las partículas y
  no se dibuja nada; el primer toque, girar o volver a la app lo despierta. Medido con Chrome sin
  pantalla: el hilo principal pasa de ~53% a ~3% ocupado. Antes el menú abierto calentaba el
  celular aunque nadie lo mirara.
- **Sombras a medio ritmo** (`GameScene.render`): a 60 cuadros el mapa de sombras de la luna se
  rearma uno de cada dos (ese pase vuelve a dibujar todo lo que proyecta sombra). Con cuadros de
  más de 25 ms se rearma en cada uno, para que no se despeguen de los pies.
- **Ahorro de batería** (Pausa, `platform/batterySaver.ts`): la partida va a 30 cuadros. Ir a 30
  con el ahorro cuenta como ir a tope: no baja la nitidez ni pasa a Liviana por eso.
- **El resplandor no se vuelve a pegar sobre la escena** (`MergedBloom` en
  `render/postprocessing.ts`): queda en su textura a media resolución y lo suma la pasada final,
  que igual lee cada píxel. Antes era una pasada más de pantalla completa que escribía en la
  textura de la escena (la del suavizado de bordes, 4 muestras por píxel en Alta) y la volvía a
  resolver. Comprobado cuadro contra cuadro: la imagen difiere a lo más en 1/255.
- **La preparación de hechizos nunca corre en plena pelea** (`ShaderWarmup.hurry`): si se entra a
  una partida antes de que termine (unos 20 s en un celular lento), lo que falta se hace detrás
  de la pantalla de carga. Antes seguía de a poco durante la partida y compilaba ahí.
- **Una sola pasada de pantalla completa al final**: el toque de color (viñeta, sombras violeta,
  contraste) va dentro de la pasada de tono y sRGB. Separado costaba otro 12% del cuadro en Alta.

## Hitos

0. Cimientos: repositorio, pruebas y publicación.
1. El tejido se siente bien: un mago contra un bot, local, dos cámaras.
2. Jugar con amigos: Sala, enlace de WhatsApp, predicción y reconexión.
3. La partida completa: rondas, bestias, Glifos, Presagios y modos.
4. Identidad del jugador: perfiles, Vestidor, Afinidad, Grimorio y rivalidades.
5. Se ve y suena como Ysmar: arte y audio.
6. Balance y pulido: simulador bot contra bot.

## Lo que se guarda en el celular

`localStorage` guarda el perfil (`crisol.perfil`: nombre, aspecto y Afinidad; `cleanLook` completa lo que falte), el Grimorio
(`crisol.grimorio`: las claves de los tejidos ya lanzados) y la última elección del menú
(`crisol.menu`). Si el navegador no deja guardar, el juego sigue igual y solo se pierde al cerrar.
