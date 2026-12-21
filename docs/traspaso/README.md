# Traspaso del proyecto Crisol de Ysmar

Este documento junta todo lo que una cuenta de Claude necesita para seguir el proyecto sin volver
a preguntar. **Estado al 22 de noviembre de 2026, con `main` al día hasta el PR #178 (protocolo 24).**
Reemplaza a los traspasos del 9 y del 12 de noviembre.

**Si eres Claude y estás empezando:** lee este archivo entero, luego `CLAUDE.md`,
`CONTRIBUTING.md`, `docs/diseno.md` y `docs/arquitectura.md`. Lo que se decidió en otras cuentas de
Claude está copiado en [`referencia/`](referencia/); no hace falta abrir los originales.

## En una frase

Duelo de hechiceros para celular, jugado en el navegador desde un enlace de WhatsApp, donde la magia
se **teje** en tiempo real combinando cinco elementos. Se juega completo contra la IA y en red con
amigos (de 1v1 a todos contra todos de 6) en
[crisol-de-ysmar.pages.dev](https://crisol-de-ysmar.pages.dev).

## Quién es Tomás y cómo trabaja

- **Tomás Rojas** (GitHub `tomasrojasmurua`) es el dueño y quien decide. Escribe en español de Chile,
  con mensajes cortos. Juega con un grupo de amigos en Chile; el juego es para ellos. Explícale
  los cambios en lenguaje simple, sin jerga de código.
- **Un PR por frente, y Claude lo fusiona apenas el CI está en verde.** Ya no hace falta esperar su
  "merge" (eso era antes). Al terminar, cuéntale qué cambió con enlace al PR y en pocas líneas.
  **Excepción:** si el PR sube `PROTOCOL_VERSION` o toca la Sala, pregúntale antes si hay alguien
  jugando, porque al publicarse los celulares abiertos deben recargar. Él responde "fusiona" o
  "fusiona el N, no hay nadie jugando".
- Cuando algo requiere que él haga un paso (Google Cloud, Cloudflare, traer un archivo), dale la
  línea exacta para pegar y dónde pegarla (por ejemplo, Cloud Shell con el ícono `>_`).
- Le gusta conversar el diseño antes de construir: **opciones con una recomendación y preguntas
  numeradas al final.** Responde por número ("1. Si 2. No, prefiero…"). "Si", "Me parece" o
  "Confirmo" significan seguir con lo propuesto.
- Lo que está claro, hazlo sin preguntar; pregunta solo lo que cambia el resultado. Si decides algo
  por tu cuenta, díselo en una línea al final.
- Quiere un juego "indie de nivel mundial", con identidad y lore propios, y un código muy ordenado.
- Juega en **iPhone**. Varios amigos tienen **Android de gama media**, y uno con mala conexión suele
  crear la sala.
- Tiene **ChatGPT** (imágenes y texto), **Meshy** (3D), **Mixamo** (animaciones) y **ElevenLabs**
  (efectos, música y voz). Claude le escribe los prompts exactos y él trae los archivos. En diseño de
  interfaz deja a criterio de Claude diseñar directo o pedir mockups a ChatGPT, pero quiere que se le
  avise cuando ChatGPT pueda ayudar.
- Prioridad declarada: **la fluidez del multijugador**. Hoy el foco es llegar bien revisado a una
  prueba con unos 5 amigos (ver "Lo que sigue").

## Reglas fijas del proyecto

1. **100% original.** Se inspira en Magic: The Gathering, Smite, LoL y MOBAs, pero no se usan nombres,
   cartas, criaturas, mundos ni arte de otros juegos. Todo nombre es inventado para Ysmar.
2. **Idioma.** Textos del juego, comentarios y documentación en español; identificadores en inglés.
   Los nombres propios del juego (`brasa`, `umbra`) se mantienen.
3. **El núcleo es puro.** `packages/core` no importa nada externo, no usa `Math.random`, `Date` ni DOM.
   El azar viene de `SeededRng` y el tiempo de los pasos de simulación (30 por segundo).
4. **Los datos mandan.** Todo número de balance va en `packages/content`, nunca en código.
5. **Antes de proponer un cambio, `pnpm check`** (Biome, mapa de dependencias, tipos y Vitest).
6. Todo entra por PR a `main`, que siempre se puede jugar. La plantilla está en
   `.github/pull_request_template.md`.
7. **Si cambia la forma del estado, de los eventos o de los ajustes de sala, sube
   `PROTOCOL_VERSION`** en `packages/protocol/src/messages.ts` (va en 24). Cliente y Sala deben
   coincidir; quien tenga el juego abierto debe recargar.
8. **Celular en horizontal y nada tapa los botones.** Toda pieza nueva de interfaz se revisa a
   844×390 (iPhone) y en pantallas más angostas.

## Decisiones de diseño tomadas

| Tema              | Decisión                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pilares           | La magia se construye, descubrir es progresar, duelos con estrategia (atacar y defender).                                                                                                                                                                                                                                                               |
| Plataforma        | Juego web sin instalar, **solo en horizontal**. Se entra por un enlace de WhatsApp.                                                                                                                                                                                                                                                                     |
| Cámara            | Tercera persona sobre el hombro. **No gira sola.** Tocar a un rival, una bestia o una invocación rival entra en **duelo**: la cámara lo mantiene al frente y un anillo lo marca en el suelo (sin esquinas). Mirar a mano suelta el duelo, que aguanta hasta 30 m (se fija hasta 20); un botón con símbolo pasa al siguiente rival. Sin modos de prueba. |
| Controles         | Pulgar izquierdo mueve; pulgar derecho toca hasta 3 elementos y ✦ lanza; ✕ deshace. Arrastrar ✦ elige dirección (sin tejido, ✦ corrido de lado gira la cámara); mantener ✦ y arrastrar elige dónde cae un hechizo de suelo; soltar sobre el aspa ✕ que aparece al apuntar anula el lanzamiento (el tejido queda). En PC: WASD, 1-5, espacio, X.                                                                                               |
| Elementos         | Brasa, Tormenta, Marea, Raíz y Umbra en un pentágono: vecinos combinan, opuestos chocan (Brasa ↔ Marea y Raíz; Umbra ↔ Tormenta y Marea…).                                                                                                                                                                                                              |
| Tejido            | 1 a 3 elementos, el orden importa: 155 hechizos (5 básicos, 25 de dos, 125 Grandes). Visible para el rival. Fatiga por elemento (3 s), sin maná. Nada sale en menos de 0,17 s.                                                                                                                                                                          |
| Partida           | Mejor de 3 rondas **sin reloj**: Caza, Convergencia y Duelo final (un minuto cada una) y después **muerte súbita** (la zona se cierra del todo en 20 s y quema cada vez más). Gana el último en pie.                                                                                                                                                    |
| Al caer           | Quedas fuera de la ronda y miras a quien siga. **El Espectro se eliminó.** **Vidas** (3 por ronda) es opcional, apagada por defecto y no existe en 1v1 (el mejor de 3 ya es la segunda oportunidad).                                                                                                                                                    |
| Modos             | 1v1 (en la plaza de 17 m, sin jungla), 2v2, 3v3 y todos contra todos de 4 y 6 (mapa de 40 m con jungla). Puestos vacíos los llena la IA. Para un jugador: **Historia** (ver `docs/diseno.md`, "Historia").                                                                                                                                              |
| IA                | Mismas reglas que un jugador. **Iniciado / Aprendiz / Adepto / Duelista / Maestro**, en escalera de ~75% por escalón (`pnpm escalera`). Menú contra la IA: se elige (Adepto por defecto). Sala: se elige para los bots que llenan puestos. Entrenamiento, examen e Historia: rivales suaves (Iniciado).                                                 |
| Invocaciones      | Ven con ojos propios: la ceguera de su dueño no las afecta (el Velo del rival sí). Tienen vida, atajan proyectiles y se pueden fijar tocándolas.                                                                                                                                                                                                        |
| Choque de tejidos | Ver `docs/diseno.md`. Solo se desarman **proyectiles**; el Meteoro se esquiva. Los desarma un hechizo tuyo de elemento opuesto que los toque, **solo a mano**. Empate se anulan; el más fuerte sigue debilitado. No es reacción.                                                                                                                        |
| Combos            | Sección del Grimorio. Guía, no recompensa: sin efecto extra. 90 (6 reacciones + 84 seguidillas, ~150 formas). Detalle en [referencia/combos-grimorio.md](referencia/combos-grimorio.md).                                                                                                                                                                |
| Tutorial          | Por linaje: 10 u 11 capítulos con la barra de botones que se abre de a poco; enseña los 4 hechizos del linaje y su combo (que entrega). "Más técnicas" (choque, meteoro, reacciones) quedan como capítulos opcionales en Entrenamiento.                                                                                                                 |
| Diagnóstico       | FPS y datos de conexión **nunca visibles por defecto**: solo se encienden desde Pausa y vuelven a apagarse al reabrir.                                                                                                                                                                                                                                  |
| Linajes           | Uno por elemento ("Linaje de X"), elegido para siempre al crear el hechicero, antes del tutorial. Solo destaca 4 hechizos de partida y fija la Afinidad inicial; no bloquea nada. Sets medidos con `pnpm escuelas`: cada uno gana 45–55% contra los otros con solo su set. Lista en `packages/content/src/schools.ts`.                                  |
| Grimorio          | No dice qué hechizo contrarresta cada estado, ni etiqueta combos "para varios rivales": descubrirlo es mérito del jugador.                                                                                                                                                                                                                              |
| Variedad          | Esencia de bestias, santuarios, Glifos entre rondas (1 de 3, 4 si perdiste), un Presagio por partida. Guardián del Crisol en pausa.                                                                                                                                                                                                                     |
| Afinidad          | Un elemento descansa 25% más rápido y sus dos opuestos 15% más lento; ya no cambia la apariencia.                                                                                                                                                                                                                                                       |
| Progresión        | Variedad, no poder: Grimorio, combos, maestría, desafíos y rivalidades (estas tres últimas no existen aún).                                                                                                                                                                                                                                             |
| Perfiles          | **Con cuenta** (usuario y contraseña, desde diciembre de 2026): sin sesión no se juega; el progreso vive en D1 y baja a cualquier celular. El código de 12 letras quedó para recuperar la contraseña ([cuentas.md](../cuentas.md)).                                                                                                                     |
| Multijugador      | Salas privadas entre amigos en Chile. Servidor con autoridad (Durable Object "Sala", `locationHint: 'sam'`), predicción local, estado binario por diferencias, reconexión de 60 s con la IA a cargo.                                                                                                                                                    |
| Arte              | Fantasía oscura estilizada; la magia es lo único con color intenso. **Dirección C: metal arcano y vidrio ahumado.** El mockup de ChatGPT (arena oscura con velas, cristales violeta, HUD de metal) es la meta.                                                                                                                                          |
| Orden del arte    | Primero HUD (hecho), luego ambiente de la arena (empezado), al final personajes. Le tienta el 3D con Meshy/Mixamo solo si no afecta la fluidez en red.                                                                                                                                                                                                  |
| Audio             | Sintetizado en código por ahora (cada elemento es una nota, el tejido un acorde). Se reemplazará con ElevenLabs.                                                                                                                                                                                                                                        |
| Lore              | Ysmar y la Trama; el Crisol es el nudo de los hilos y nadie sabe por qué se aflojan. Cinco Linajes con aldea, lema y rivales. Ver [lore.md](../lore.md).                                                                                                                                                                                                |

## Estado actual

| Área                                        | Estado                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Tejido, combate, estados y reacciones       | Listo. 155 hechizos propios, 6 reacciones, choque de tejidos.                                            |
| Partida y modos                             | Listo contra la IA y en red: sin reloj, muerte súbita, Vidas opcional.                                   |
| Multijugador                                | En red de 2 a 6, predicción local, rivales ocultos, reconexión, quien llega tarde toma un mago de la IA. |
| IA                                          | Tres dificultades; ciega no se congela; esquiva proyectiles y avisos de suelo; lee Grandes hechizos.     |
| Combos y Grimorio                           | 90 combos, cada seguidilla con sus formas; desbloqueo por aciertos; Mis combos.                          |
| Tutorial y Entrenamiento                    | Linajes, tutorial por linaje, números de daño; práctica libre sin cansancio.                             |
| Interfaz                                    | HUD, menú, sala, Glifos, resultado, Grimorio y Pausa en metal arcano.                                    |
| Gráficas                                    | Geometría por código más ilustraciones de ChatGPT: suelos, estelas, sellos, marcas, chispas (#164–#173). |
| Historia                                    | Preludio y actos 1 y 2 (combates 1 a 9) con arte; faltan acto 3, Guardián jefe, mapa y finales.          |
| Red                                         | Sala en Santiago (Google Cloud) con respaldo en Cloudflare; canal WebRTC por UDP desde el #178.          |
| Telemetría                                  | Errores, rendimiento, opinión y servidor en D1 (`pnpm errores` o Actions → "Leer errores").              |
| Audio                                       | Archivos de ElevenLabs con respaldo sintetizado ([docs/audio.md](../audio.md)).                          |
| Guardián, familiares, maestría, rivalidades | Guardián en pausa (los bots no logran vencerlo); el resto no existe.                                     |

Simulador (`pnpm balance`, 200 duelos de Duelistas): sur 47% / norte 53%, unos 34 s por serie al
mejor de 3. Cruces: Maestro le gana a Duelista 76%, Duelista a Aprendiz 76% y Maestro a Aprendiz 96%.
Hay 476 pruebas. (Cifras del 12 de noviembre; desde entonces se rebalanceó en #146, #152 y #154:
vuelve a correr `pnpm balance` y `pnpm escuelas` para tener las de hoy.)

Para la IA hay cuatro simuladores más: `pnpm escalera` (cuánto le gana cada dificultad a la de
abajo; meta 75%), `pnpm repertorio` (qué hechizos nunca lanza un Maestro de
pruebas que prueba todo), `pnpm seguidillas` (cuánto le rinde al Maestro preparar seguidillas,
contra uno igual que no las conoce) y `pnpm sinergias` (cuánto daño extra da cada seguidilla del
Grimorio frente a lanzar sus dos hechizos sueltos).

### Historia de PRs

| PR              | Qué trajo                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| #1–#20          | Monorepo y publicación, duelo contra la IA, modos, bestias, Vestidor, Grimorio, los 155 hechizos.                     |
| #21–#32         | Red: 1v1, predicción, estado binario, celular robusto, salas de 2 a 6 y sus ajustes.                                  |
| #33–#45         | Interfaz y arena según el mockup (metal arcano), Pausa con ajustes, rendimiento.                                      |
| #46–#57         | Cámara de duelo, apuntado automático, prueba con amigos, `main.ts` dividido en 4, diagnóstico oculto.                 |
| #58–#59         | Glifos, resultado y Grimorio de vidrio y bronce.                                                                      |
| #60–#67         | Combos: catálogo, detector, tutorial con 3 combos, Apuntar (mantener y arrastrar ✦).                                  |
| #68–#70         | Botón "Jugar con amigos", círculo rúnico, red: llegar tarde y aviso de Sala reiniciada.                               |
| #71             | Invocaciones con ojos propios (la ceguera del dueño no las toca).                                                     |
| #72             | Se elimina el Espectro.                                                                                               |
| #73             | Ronda sin reloj y muerte súbita.                                                                                      |
| #74             | Vidas opcional, fuera del 1v1.                                                                                        |
| #75             | Fijar invocaciones rivales tocándolas.                                                                                |
| #76             | IA: no se congela, esquiva avisos de suelo, tres dificultades.                                                        |
| #77             | Choque de tejidos.                                                                                                    |
| #78             | Tutorial completo de 12 capítulos; el choque intercepta lo que viene en camino.                                       |
| #87             | Tutorial: guía en una línea, segundo muñeco, arreglos de cámara, esquivar y tejidos.                                  |
| #88             | Linajes, tutorial por linaje con barra progresiva, números de daño; la Afinidad entra al simulador.                   |
| #79–#86         | Registro de errores en D1, "Agregar a inicio" en iPhone, 6 celulares con mala señal, prompts de ElevenLabs.           |
| #89–#98         | Tutorial más claro, fijar sobre el joystick, logo nuevo, resumen de red y colchón más fino.                           |
| #99–#100        | **Servidor de salas en Santiago** (Google Cloud).                                                                     |
| #101–#109       | Prueba con 4, todos contra todos desde 3, rendimiento y memoria gráfica, recetas y bolsillo de 3 hechizos.            |
| #110–#124       | Lore de Ysmar y Linajes, maestros, menú como campamento, efectos y música de ElevenLabs, letras propias, ícono nuevo. |
| #125–#128       | Perfil respaldado con código, partida rápida pública de 4, carga medida y respaldo en Cloudflare.                     |
| #129–#137       | Android de gama media y Galaxy A: menos trabajo gráfico, interfaz sin repintar, tope de 60 en 120 Hz.                 |
| #138, #144      | Informe de partida mucho más rico (compañía de internet, Sala, líneas de tiempo, ritmo de pantalla).                  |
| #139–#158       | Receta de dos elementos, mejor jugada y repetición, ver a otros al caer, balance, opinión al final.                   |
| #147–#153, #163 | Modo **Historia** (preludio, actos 1 y 2) con ilustraciones y retratos; se quitó el Camino (#148).                    |
| #159–#162       | A35 sin tirones a 120 Hz, ícono de inicio que se recarga solo, limpieza, Sala con 35% menos CPU.                      |
| #164–#173       | Visuales: jungla, bestias depredadoras, magos con brazos, efectos y suelos ilustrados.                                |
| #168, #170      | Cámara: el duelo aguanta hasta 30 m; ✦ sin tejido gira la cámara.                                                     |
| #171, #174–#177 | Tirones: sombreadores y texturas preparados en el menú, perfil fluido en Samsung Internet, menos llamadas de dibujo.  |
| #178            | **Canal que no espera:** estados por WebRTC/UDP en Santiago (protocolo 24).                                           |

## Lo que sigue: frente "Listo para los 5"

Tomás quiere hacer una **prueba en red con unos 5 amigos** (2 o 3 con Android de gama media, uno con
mala conexión que suele crear la sala) y llegar con una versión tan revisada que el feedback sea
"acá podría ser mejor" y no "se cayó", "no se puede jugar" o "no me pude reconectar". **Aceptó
congelar contenido nuevo** y afinar lo que hay. Propuesta de entregas (confirmar el orden con él):

1. **Registro remoto de errores. Hecho:** errores, promesas rechazadas, cortes de red y excepciones
   de la Sala se guardan en D1 (`crisol-errores`) con versión, celular, sala y partida, sin datos
   personales. Se leen con el flujo "Leer errores" de GitHub o `pnpm errores`
   ([docs/errores.md](../errores.md)).
2. **Que el progreso no se pierda en iPhone.** Hecho (a): en iPhone, bajo Sonido, una tarjeta
   discreta invita a "Agregar a inicio" (`ui/HomeScreenInvite.ts`). Mientras su explicación está
   abierta, la dirección lleva el progreso empacado (`#traer=…`) y el ícono nuevo lo desempaca al
   abrirse (`platform/homeScreen.ts`), porque Safari y el ícono no comparten almacenamiento. Por eso
   el manifiesto no tiene `start_url`. Falta probarlo en un iPhone real. Pendiente para después de
   la prueba (b): el perfil en D1 con código de respaldo.
3. **Prueba de estrés de la red con 6.** Hecho: `apps/client/red/celulares.test.ts` corre 6
   celulares sin pantalla con el código de red real contra `pnpm dev:server` (ver
   `docs/arquitectura.md`, "Prueba de estrés"). Encontró y se arregló: tras perder la señal un
   celular podía quedar colgado más de un minuto sin volver; al empezar cada ronda la IA tomaba
   a todos un instante (con avisos falsos de "se fue"); si quien creó la sala quedaba colgado
   nadie podía empezar; y la revancha esperaba a quien estaba en WhatsApp.
4. **Rendimiento en Android de gama media. Hecho** (medido en Chrome sin pantalla con el
   procesador 4 veces más lento, sin celular): las bestias eran el 60% de lo que se dibujaba y
   ahora funden sus piezas quietas (y de lejos también las patas); las transparencias de dos caras
   se dibujaban dos veces; las etiquetas obligaban a recalcular el diseño dos veces por cuadro; la
   resolución adaptativa no bajaba bajo 10 fps y tardaba ~10 s en llegar a ir fluida. Resultado
   en 3v3: de ~480 a ~300 llamadas de dibujo y 25% menos trabajo del procesador por cuadro.
   Detalle en `docs/arquitectura.md`, "Presupuestos de rendimiento". Falta confirmarlo en un
   Android real con el informe de la partida.
   Segunda vuelta, con la telemetría de la prueba (A34 y A35 lentos más de la mitad del tiempo
   aun en Liviana, frenados por la tarjeta gráfica): los sombreadores de los 155 hechizos se
   compilan en el menú (ya no hay tirones al lanzar algo por primera vez), suelo y árboles con
   material mate (22% menos trabajo gráfico en Liviana) y el toque de color dentro de la pasada
   final. Falta ver el informe de la próxima partida en esos dos Samsung.
   Tercera vuelta (los A35 seguían lentos la mitad del tiempo): la interfaz HTML se recalculaba
   y repintaba entera en cada cuadro (textos y barras reescritos aunque no cambiaran), 7,6 ms por
   cuadro con el procesador 4 veces más lento; ahora 2,6. El informe agrega una línea "Tirones":
   cuántos cuadros de más de 50 ms hubo y, en Chrome, si la página estaba ocupada (código, estilo
   y diseño) o si frenó la tarjeta gráfica. Esa línea dice qué atacar si siguen lentos.
   Cuarta vuelta (prueba de 3 personas del 17 de noviembre, sala J463): el iPhone y el S25 iban
   parejos a 60, pero el A35 tenía ~25 tirones por minuto y a ratos iba a 120 cuadros porque el
   tope de 60 calculaba mal el ritmo de su pantalla de 120 Hz (arreglado en
   `render/FrameLimiter.ts`). En los tres celulares el colchón de red se vació 60 a 115 veces por
   partida y en cada espera los rivales volvían a recorrer su último paso ("caminaba de a
   jalones"); ahora se quedan quietos. El informe agrega los silencios de la Sala para saber si
   los vacíos vienen de la Sala o de la red.
   Después, a pedido de Tomás (que no quiere preguntarle a cada amigo cómo se conectó), el
   registro anota la compañía de internet de cada informe (sin IP), la Sala manda su propio
   informe por serie (`servidor`: atrasos de su reloj) y cada celular trae líneas de tiempo cada
   10 s, tirones por momento y por conjuros en pantalla, y en Android wifi o datos y batería.
   `pnpm errores` junta las líneas de tiempo de cada sala (ver [errores.md](../errores.md)).
5. **Revisión en celular real** de lo nuevo: la elección de linaje y el tutorial por linaje, el tutorial (sobre todo "Mirar" con la cámara y
   mantener y arrastrar ✦), la fila de IA en el menú, el choque de tejidos (si el margen de 0,5 m y la
   intercepción de 0,2 s se sienten justos) y la muerte súbita.
6. **Lista para la prueba. Hecho:** la revisión del punto 5 como lista para el iPhone y el mensaje
   de WhatsApp para los amigos están en [docs/prueba-con-amigos.md](../prueba-con-amigos.md).

### Dónde quedó el frente al 22 de noviembre

- La última prueba real fue de 3 personas (iPhone de Tomás con Entel, un S25 y un Galaxy A35). Lo
  que más se notó: tirones en el A35 (ya atacados en #159, #175–#177) y silencios de red en datos
  móviles, que llevaron al canal WebRTC del #178.
- **El #178 ya está publicado y la regla de firewall `crisol-rtc` ya está creada.** Santiago corre
  protocolo 24. **Falta lo primero que hay que hacer en la cuenta nueva:** que Tomás juegue una
  partida en red desde el celular (recargando antes) y leer en la telemetría la línea "Canal
  rápido" de cada celular: si abrió, cuánto tardó y qué parte de los estados llegó por ahí.
- Si con varias salas a la vez la Sala se atrasa (informe `servidor`: CPU "robada"), agrandar la
  máquina a **e2-small** ([carga.md](../carga.md), sección 3). Verifica con Tomás qué tamaño tiene
  hoy antes de asumirlo.
- PR abierto viejo: **#108** ("Registro: rendimiento y opinión también contra la IA"). Revisar si
  sigue teniendo sentido o cerrarlo.

Tomás también aceptó, para después de la prueba: decidir con datos si las rondas son cortas (en el
simulador una serie dura ~34 s; a él en 1v1 se le sintió bien).

## Cosas pendientes o en pausa (no olvidarlas)

- **Canal que no espera (WebRTC, protocolo 24):** los estados van por UDP en Santiago para que una
  pérdida en la red móvil no frene todo. Necesita la regla de firewall `crisol-rtc` (UDP
  40000-40199, ver [servidor-santiago.md](../servidor-santiago.md)); sin ella todo sigue por
  WebSocket. Revisar en el resumen de red de cada celular la línea "Canal rápido".

- **Camino del Linaje** se quitó: la Historia es el modo para un jugador. Su avance guardado
  (`crisol.camino`) se borra al abrir el juego.
- **Guardián del Crisol** en pausa (`FEATURES.guardian`); los bots no logran vencerlo.
- **Antes de una demo pública: red sin servidor pagado.** Tomás quiere que la primera demo no
  dependa de pagar servidores. Idea conversada el 7 de diciembre: el celular de quien crea la
  partida hace de Sala (corre la misma simulación) y los demás se conectan directo por WebRTC,
  con un servicio mínimo de presentación en el plan gratis de Cloudflare. En el mismo wifi
  funciona casi siempre; con datos móviles a veces hace falta un intermediario (revisar uno con
  tramo gratis). Quien crea la sala debe tener el mejor celular, y si se va, la partida termina.
  **No hacerlo todavía:** el foco es la partida misma. Revisarlo antes de lanzar la demo.
- **Impacto al pegar (en prueba, PR de diciembre):** congelado de 50 a 80 ms de la pose del
  golpeado en golpes de 25 o más (nunca tu mago, nunca la simulación), chispas hacia el lado del
  golpe, números con peso (cada golpe por separado; casi transparentes si caen sobre un botón)
  y capas graves en el sonido. Vibración en Android solo al recibir un golpe fuerte o al caer,
  nunca dos en menos de 2 s, con interruptor "Vibración" en Pausa (`platform/haptics.ts`).
  Números de daño prendidos por defecto en partidas. Se compara con "Impacto nuevo" en Pausa
  (`render/impact.ts`). Cuando Tomás decida, quitar ese interruptor. Se probó y se quitó una
  "Ráfaga" en vivo (golpes seguidos con total y récord): Tomás quiere repensarla después de
  jugar más con los números.
- **Familiares, maestría por elemento, desafíos, rivalidades, hechizos secretos, lore dentro del
  juego:** no existen. Esperan a después de la prueba con amigos.
- **Historia, acto 3:** faltan el acto 3, el Guardián como jefe, los gólems, el mapa del corazón y
  los finales (las ilustraciones `corazon.png` y las escenas 12 a 20 ya existen en los archivos del
  proyecto, `historia/arte`).
- **Audio:** faltan el narrador opcional y los efectos sin archivo ([audio-voces.md](../audio-voces.md)).
- **Personajes 3D** (Meshy + Mixamo): tercer paso del orden de arte, sin empezar.
- **Apuntar:** a la guía visual de los hechizos de dirección le ha faltado cariño (lo dijo Tomás).
- **IA:** el Maestro todavía no hace choques de tejidos ni combos del catálogo; podría ser el
  siguiente escalón.
- **Golpes de cono** (Zarpa…) no apuntan a invocaciones fijadas; solo proyectiles, explosiones y
  hechizos de suelo les pegan.
- Preguntas abiertas de antes: si los efectos que cambian la pantalla del rival (Ceguera, Eclipse,
  Mal de ojo, Ilusión de tejido) se quedan; si 40 m de radio se sienten bien con pocos jugadores.

## Dónde vive cada cosa

```text
packages/core/src/       Reglas puras (no depende de nada)
  sim/                   Bucle de pasos fijos, azar con semilla
  weaving/               Tejido y fatiga por elemento
  spells/                cast.ts, catalog.ts, payload.ts, clash.ts (choque de tejidos), update.ts
  spells/kit/            Un archivo por familia (brasa.ts…umbra.ts, great*.ts) y sus pruebas
  combat/                Vida, daño y estados (toda curación pasa por healWizard)
  match/                 step.ts, round.ts (fases, zona, muerte súbita, caídas, revivir),
                         queries.ts (visión, objetivo automático), beasts.ts, shrines.ts,
                         obstacles.ts, series.ts, modes.ts, state.ts
  ai/                    bot.ts (BotController, BotProfile, BotLevel), spellPlans.ts, navigation.ts
  controllers/           Intenciones y la interfaz común (dedo, IA, red)
packages/content/src/    Números y tablas: spells.ts, rules.ts, bots.ts (dificultades), combos.ts,
                         features.ts (piezas en pausa), glyphs.ts, affinity.ts, map.ts,
                         grimoire.ts (nombres), appearance.ts, names.ts
packages/protocol/src/   messages.ts (PROTOCOL_VERSION), settings.ts (ajustes de sala), stateCodec.ts
apps/client/src/
  main.ts                Arma todo y conecta pantallas, partida y entrenamiento
  game/                  LocalMatch, TrainingMatch (muñeco y examen), Tutorial (+ TutorialProgress),
                         ComboDetector, ComboLog, MatchFlow, MatchRenderer, Grimoire, Profile
  net/                   NetMatch (predicción), LagSimulator, openRoom
  render/                Escena, magos, hechizos, invocaciones, arena/, postprocesado, calidad adaptativa
  ui/                    Hud, Menu, Lobby, PauseMenu, GrimoireBook, TutorialCard, TrainingChooser,
                         ComboCallouts, WorldLabels, Minimap, Wardrobe, UiObstacles…
  input/ camera/         Controles táctiles, TapToLock, lockTargets, CameraDrag, CameraRig
  audio/                 Sintetizador, música y banco de sonidos
apps/server/src/         Worker de entrada y Durable Object "Sala" (duel.ts); red/ tiene la simulación
apps/balance/            Simulador bot contra bot (`pnpm balance`), con cruces de dificultades
scripts/check-dependencies.mjs   Hace cumplir el mapa de dependencias
docs/                    diseno.md, arquitectura.md, audio.md, publicacion.md, decisiones/, traspaso/
```

Al agregar o cambiar un hechizo: efecto en `spells/kit/`, números en `content/spells.ts`, nombre
en `content/grimoire.ts`, visual en `apps/client/src/render/`, uso por los bots en
`ai/spellPlans.ts`, pruebas junto al archivo, y `pnpm balance` buscando 45-55% por lado.

## Infraestructura

| Pieza                   | Dónde                                                                              | Notas                                                                                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Juego web               | Cloudflare Pages, [crisol-de-ysmar.pages.dev](https://crisol-de-ysmar.pages.dev)   | Se publica solo al fusionar a `main`.                                                                                                                                                                                       |
| Salas de respaldo y API | Cloudflare Workers + Durable Objects                                               | `apps/server`, `wrangler.jsonc`.                                                                                                                                                                                            |
| Registro (telemetría)   | Cloudflare D1, base `crisol-errores`                                               | Informes `error`, `promesa`, `red`, `sala`, `rendimiento`, `opinion`, `servidor`. Se borran a los 30 días. [errores.md](../errores.md).                                                                                     |
| Respaldo de perfiles    | Cloudflare D1                                                                      | Código de 12 letras. [respaldo.md](../respaldo.md).                                                                                                                                                                         |
| Sala de Santiago        | Google Cloud, VM `crisol-sala`, zona `southamerica-west1-b`, IP fija `crisol-sala` | Node + Caddy (HTTPS por sslip.io). Se actualiza sola desde la versión `sala` de GitHub Releases cuando no hay nadie. `SANTIAGO_URL` en `apps/client/src/net/serverUrl.ts`. [servidor-santiago.md](../servidor-santiago.md). |
| Firewall                | Reglas `crisol-web` (TCP 80/443) y `crisol-rtc` (UDP 40000-40199)                  | Las dos creadas.                                                                                                                                                                                                            |
| Capacidad               | [carga.md](../carga.md)                                                            | e2-micro aguanta ~2 salas; e2-small 5 a 6. Llena, las salas nuevas van a Cloudflare.                                                                                                                                        |

La cuenta de Google Cloud y la de Cloudflare son de Tomás: Claude no entra directo; le pasa los
comandos para Cloud Shell. Los secretos de Cloudflare ya están en GitHub (Actions), así que leer la
telemetría con el flujo **Leer errores** funciona desde cualquier cuenta con acceso al repositorio.

## Lo aprendido de los celulares

- **Galaxy A34 y A35** (Mali, 120 Hz): los que más sufren. Frenaba la tarjeta gráfica y, sobre todo,
  la interfaz HTML repintada en cada cuadro. Arreglos clave: tope de 60 bien calculado en 120 Hz,
  sombreadores y texturas preparados en el menú (`ShaderWarmup`, `earlyUpload`), piezas fundidas,
  nada de `texture.clone()`. Detalle en `docs/arquitectura.md`, "Presupuestos de rendimiento".
- **Samsung Internet se presenta como Linux de escritorio:** el perfil fluido se decide por el
  nombre de la tarjeta gráfica (`platform/gpuTier.ts`), nunca por el navegador. En Chrome para
  Android el informe trae además wifi/datos y batería.
- **iPhone con Entel (datos móviles):** el colchón de red se vaciaba decenas de veces por partida
  por pérdidas de paquetes en TCP. Por eso los rivales "siguen de largo" al vaciarse el colchón y
  por eso el canal WebRTC. En Modo de bajo consumo el iPhone va a 30 y eso no debe contar como lento.
- **Medir sin celular:** Chrome sin pantalla con el procesador 4× más lento ≈ Galaxy A35. Revisar
  siempre la interfaz a 844×390 (y 667×375).
- **Leer la telemetría antes de adivinar:** `pnpm errores --horas 6 --sala ABCD` junta líneas de
  tiempo de todos los celulares y de la Sala; si todos se trabaron a la vez fue la Sala o la red.

## Arte y audio: cómo se hacen

- **Un solo estilo:** el de los modelos de la partida (kit v2, bestias, magos de Meshy). Qué
  desentona hoy, el plan por fases y la guía para ChatGPT están en
  [docs/arte/estilo-unico.md](../arte/estilo-unico.md).
- **Imágenes:** Claude escribe los prompts en inglés; Tomás los pide a ChatGPT y sube los PNG. Guía
  de estilo (pegar al inicio de cada pedido): cel-shaded, formas grandes, tres tonos, fondo negro
  puro, chispas en gris para teñirlas en el juego. Luego `estilizar.py` deja los tres tonos parejos y
  `armar-atlas*.py` arma los atlas que usa el juego. Los prompts y scripts están en los archivos del
  proyecto (`graficos/`), copiados en el paquete de traspaso. Ilustraciones de la Historia: óleo en
  claroscuro, originales en `historia/arte`, en el juego como webp de menos de 150 KB.
- **Audio:** ya hay unos 50 mp3 de ElevenLabs en `apps/client/public/audio` (música por fase,
  notas, golpes); lo que no tiene archivo suena sintetizado. Para cambiar un sonido basta poner el
  archivo con su clave en `manifest.json` ([audio.md](../audio.md)). Prompts en
  `docs/audio-elevenlabs.md`; voces del narrador (pendientes) en `docs/audio-voces.md`.
- **3D (Meshy + Mixamo):** sin empezar; solo si no afecta la fluidez en red.

## Publicación y accesos

- GitHub Actions corre `pnpm check` en cada PR y publica en Cloudflare al fusionar a `main` (juego
  en Pages y servidor en Workers). Los secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` ya
  están en el repositorio. Ver `docs/publicacion.md`.
- **La cuenta de Claude necesita acceso de escritura al repositorio en GitHub** (conectar GitHub con
  el usuario `tomasrojasmurua` basta).
- En las sesiones de Claude en la nube, la API GraphQL de GitHub puede estar bloqueada: abrir y
  fusionar PRs con la API REST funciona (`gh api repos/tomasrojasmurua/crisol-de-ysmar/pulls …` y
  `gh api -X PUT …/pulls/N/merge -f merge_method=squash`).
- Para revisar la interfaz sin celular: `pnpm --filter @crisol/client build`, servir con
  `vite preview` y sacar capturas a 844×390 con Chrome sin pantalla (puppeteer-core).

## Documentos de referencia

| Archivo                                                                    | Qué es                                                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [prompt-inicial.md](prompt-inicial.md)                                     | El mensaje para pegar al empezar en otra cuenta.                                        |
| [accesos.md](accesos.md)                                                   | Cómo darle a la cuenta nueva el repositorio, los archivos del proyecto y los servicios. |
| [referencia/combos-grimorio.md](referencia/combos-grimorio.md)             | Combos: decisiones, cómo se detectan, reglas que dan forma al catálogo, lista completa. |
| [referencia/ui-glifos.md](referencia/ui-glifos.md)                         | Los glifos SVG aprobados de los 5 elementos (dirección C).                              |
| [referencia/diseno-original.md](referencia/diseno-original.md)             | Documento de diseño original (Hito 0). Parte quedó superada; `docs/diseno.md` manda.    |
| [referencia/arquitectura-original.md](referencia/arquitectura-original.md) | Plan de arquitectura del código e hitos.                                                |
| [referencia/estado-y-brechas.md](referencia/estado-y-brechas.md)           | Diagnóstico tras el PR #9 (histórico: el multijugador ya existe).                       |
| [referencia/rediseno-hechizos.md](referencia/rediseno-hechizos.md)         | Los 155 hechizos uno por uno y el plan por tandas.                                      |
| [tanda-4.md](tanda-4.md)                                                   | La cuarta tanda de Grandes hechizos y sus adaptaciones.                                 |
