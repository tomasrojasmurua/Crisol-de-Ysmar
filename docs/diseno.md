# Diseño del juego

El documento de diseño original está copiado en
[traspaso/referencia/diseno-original.md](traspaso/referencia/diseno-original.md), y el de cada hechizo
en [traspaso/referencia/rediseno-hechizos.md](traspaso/referencia/rediseno-hechizos.md). Lo que sigue
es lo vigente.

## Decisiones clave

- **Pilares:** la magia se construye, descubrir es progresar, duelos con estrategia.
- **Plataforma:** juego web que se abre desde un enlace de WhatsApp, celular **solo en horizontal**
  (en vertical una pantalla pide girarlo; en Android se fija la orientación y se pasa a pantalla
  completa al entrar a jugar). Ninguna pieza del HUD puede quedar encima de un botón.
- **Cámara:** tercera persona sobre el hombro con fijación de objetivo (elegida en el Hito 1 frente a la vista 3/4).
  Sin nada fijado no gira sola; se gira arrastrando el dedo por la pantalla o, sin tejido, corriendo
  ✦ de lado como una palanca (gira mientras se mantenga). Tocar a un rival o una bestia (o el
  botón de duelo, el de las cuatro esquinas) entra en **duelo** (también se puede tocar una invocación rival): la cámara lo mantiene siempre al
  frente, el joystick pasa a rodearlo y un anillo brillante lo marca en el suelo. El botón pasa al siguiente
  rival de izquierda a derecha; mirar a mano (con el dedo o con ✦) suelta el duelo. Se fija hasta
  20 m, pero una vez fijado aguanta hasta 30 m, para poder retroceder y tomar distancia. Se
  termina solo si el blanco cae, se esconde o pasa de 30 m.
  Gira hacia el rival solo si está a menos de 18 m; si no, conserva su dirección.
- **Mapa:** el 1v1 se juega solo en la plaza (17 m de radio, sin jungla ni bestias), para que el
  duelo empiece de inmediato. De 2v2 en adelante, el mapa completo de 40 m de radio: una plaza
  de piedra al centro (donde cierra la Convergencia), una jungla alrededor con senderos y diez campamentos de bestias, dos por elemento, en espejo para
  que ningún lado tenga ventaja. Los árboles, rocas y ruinas tapan el paso, los conjuros y la vista:
  a un rival en la jungla solo lo ves si alguien de tu equipo lo tiene cerca y a la vista.
- **Campamentos:** dos bestias cada uno; un campamento vacío se vuelve a poblar a los 45 segundos
  (si sigue dentro de la zona). El **Guardián del Crisol** (despierta en la plaza a los 40 s de
  Caza y da una Esencia de cada elemento) está en pausa hasta probar con gente.
- **Invocaciones y bestias:** las invocaciones atacan a la bestia que persigue a su dueño o a un
  aliado (o que pelea domada por un rival); a las tranquilas no las tocan. La bestia que golpea el
  Guardián de musgo lo persigue a él. Si una invocación mata una bestia, la Esencia es de su dueño.
- **Elementos:** Brasa, Tormenta, Marea, Raíz y Umbra, en un pentágono: cada uno combina con sus
  vecinos y choca con los dos de enfrente.
- **Tejido:** de 1 a 3 elementos, el orden importa, 155 conjuros base. Cada tejido es un hechizo
  propio con su efecto y su visual: 5 básicos, 25 de 2 elementos y los 125 Grandes hechizos de 3,
  completos desde la cuarta tanda (daño, control, movilidad y terreno en la primera; invocaciones,
  apoyo, refuerzo y estados en la segunda; mapa vivo, información, sigilo y transformaciones en la
  tercera; y terreno, detonadores, tiempo, copias, contrahechizos y represalias en la cuarta).
  Algunos Grandes hechizos guardan un hechizo ajeno (Reflejo, Hurto): sale en el próximo
  lanzamiento, tejas lo que tejas.
  El tejido es visible para el rival y ninguno sale en menos de 0,17 s, para que se alcance a ver aunque haya lag. Cada elemento tiene su propia fatiga y el hechizo no tiene descanso propio: cada elemento descansa según cuántas veces va en el tejido, 3 s si va una vez, 4,5 s si va dos y 6 s si va tres (Brasa → Brasa → Brasa).
- **Jungla viva:** el Incendio forestal quema árboles y el Brote de árbol los planta; los cambios
  duran hasta el fin de la ronda.
- **Partida:** mejor de 3 rondas sin reloj (Caza, Convergencia y Duelo final, un minuto cada una, y
  luego muerte súbita: la zona se cierra del todo y su daño sube hasta que alguien cae). Modos 1v1,
  2v2, 3v3 y todos contra todos hasta 6. Al morir quedas fuera de la ronda y miras a quienes siguen
  (las 3 Vidas son opcionales de 2v2 en adelante, apagadas por defecto; el Espectro se eliminó en
  noviembre de 2026). Hay un **modo entrenamiento** contra un muñeco, con un
  panel que muestra lo que estás tejiendo y qué hace. El Grimorio muestra solo lo descubierto y, al
  tocar un conjuro, qué hace.
- **Recordar las recetas** (los amigos hacían un hechizo y después no lo podían repetir):
  - **Lo que tejes:** en partida, abajo al centro y solo en tu pantalla, el nombre del hechizo que
    vas a lanzar, para corregir con ✕ antes de lanzar. Si todavía no lo descubres cambia al color
    de la Trama y dice "Nuevo", sin nombre: el nombre se gana lanzándolo.
  - **Tu tríada** (reemplazó al bolsillo y después al plan de Ataque, Defensa y Remate): **tres
    casillas sin rol**, cada una con un hechizo o una seguidilla que ya conoces. Con tantos
    hechizos, tres no alcanzan para cubrir roles: la idea es llevar tres que se lleven bien entre
    sí y sostengan un estilo. Se guardan tres tríadas y se elige cuál llevar, en la primera cinta
    del Grimorio ("Tu tríada"); solo ahí se elige qué va en cada casilla (las páginas de hechizos
    y seguidillas no traen botones para ponerlo, para no cargar de texto la explicación). Al
    elegir, todo lo que conoces con un filtro por tipo (los cinco usos y Seguidillas). En partida,
    bajo tu vida, se ve la receta de cada uno: es solo un recordatorio, se teje igual con los
    botones. La primera vez, la tríada 1 se arma con lo del linaje (un golpe, Paso y el combo del
    linaje), y quien tenía bolsillo lo ve pasar, en orden (`game/BattlePlan.ts`, `crisol.planes`;
    las casillas se guardan con sus nombres de antes). Sin cambios en la red. **El estilo**
    (`triadStyle` en `game/planNotes.ts`): el libro lo lee en lo que llevas y lo escribe bajo el
    nombre ("Tu estilo: Atar y castigar", "Golpear y moverse"…), según para qué sirve cada hechizo
    y cada paso de tus seguidillas. **El libro lee tu tríada** (`game/planNotes.ts`): hasta tres
    notas de una línea, de la más urgente a la menos: casillas libres, lo que le falta a la
    tríada entera (nada que dañe ni frene, o nada que te mueva, te cubra ni te cure), dos
    hechizos que piden el mismo elemento (tras uno, el otro espera su descanso; salvo que juntos
    sean una seguidilla) y una sinergia (un par que es seguidilla o reacción, o un hechizo que es
    el primer paso de tu seguidilla). Si no hay nada que arreglar dice "Tríada lista". Tocar una
    nota abre la casilla que la arregla; la sinergia que no descubriste se insinúa sin nombrarla.
    **El libro propone** (`game/planAdvice.ts`), una cosa a la vez: un hechizo que conoces y hace
    el mismo trabajo que uno de tu tríada (mismo uso y misma clase en el campo según la prueba de
    `probeSpell`: proyectil, carga, muro…), primero los que nunca lanzaste; si repites mucho uno
    (15 lanzamientos o más), uno del mismo uso que nunca lanzaste. Nunca propone **lo que acabas
    de sacar** de tu tríada (recuerda los últimos 6, `out` en `crisol.planes`): así no hay ida y
    vuelta entre Chispa y Bola ígnea. Dice la diferencia concreta y lo que cuesta (daño, alcance,
    cuánto tarda, cuánto descansa, qué elemento nuevo cansa), nunca "mejor". "Probar en lugar de
    Chispa" lo pone a prueba para la próxima partida (el entrenamiento no cuenta) y después el
    libro pregunta "¿Te lo quedas?" ("Me lo quedo" o vuelve lo de antes). "No, gracias" la
    descarta para siempre (`crisol.propuestas`). Una propuesta sin leer o una pregunta pendiente
    ponen una gota de lacre en la cinta. Una seguidilla que ya conoces y no está en tu tríada se
    propone si te queda una casilla libre ("Llevarla"); las de equipo no, porque piden un aliado.
    El maestro de tu aldea que aconseja después de cada partida va por partes (ver abajo).
  - **Lo que el maestro ve de una partida** (`game/MatchReading.ts`, parte 2): mientras juegas
    contra la IA o en red (no en Entrenamiento), se anota solo lo tuyo, sin tocar la partida ni la
    red. **Cómo te ganaron:** el daño según la clase de hechizo que te pegó (proyectil,
    invocación, zona, carga…, la misma prueba que "Cómo responderle"), el que vino de rivales que
    no veías (niebla, árboles en medio, Velo) o que estaban escondidos justo antes, el que te
    hicieron desde más lejos de lo que alcanza lo tuyo, el de proyectiles en los primeros 45 s de
    cada ronda (cuando cubrirse tras algo sólido rinde más) y el tiempo con dos o más invocaciones
    rivales a 8 m o menos. **Cómo jugaste:** el tiempo en pelea (un rival visto a 14 m o menos) y
    de ese, cuánto pegado a un árbol, roca o ruina y cuánto con toda tu tríada esperando a que
    descanse su elemento; el daño de proyectiles que recibiste teniendo con qué moverte listo;
    los golpes que te atajó un escudo; los hechizos que lanzaste con el rival fuera de alcance; y
    los campamentos que cayeron por tu equipo y por el rival. **La memoria del maestro**
    (`game/MentorMemory.ts`, `crisol.maestro`): las últimas 5 partidas con su resultado. La clase
    de hechizo con más de un tercio del daño es lo que te ganó; si se repite en 2 derrotas, es un
    patrón. Guarda también el último consejo (vale hasta la próxima partida).
  - **El maestro te aconseja** (`game/mentorAdvice.ts`, parte 3): tras cada partida (no en
    Entrenamiento ni en el Linaje), el maestro de tu aldea da **un solo consejo**, firmado con su
    nombre. En el resultado reemplaza a la lección ("Tu maestro te aconseja · Usa Paso cuando veas
    venir el proyectil"); tocarlo abre su página en "Tu tríada" (grupo "Tu maestro"), donde te habla:
    una frase según cómo terminó ("No está mal para un aprendiz, pero…"), **Lo que vi** (con
    números de la partida), **Recomendación** y **Qué hacer** (con la receta de lo que
    nombra si la sabes, pintada con los signos de los botones y nunca con el nombre del elemento; los nombres de hechizos y seguidillas van entre comillas, “Paso”, para que se lean como hechizos), más "Probarlo en mi tríada" cuando propone un cambio. Dos clases por
    ahora: **usa lo que llevas** (tu tríada sirve pero no la aprovechaste; no la cambia: moverte
    contra los proyectiles que podías esquivar, con lo de tu tríada que te mueve o con Paso, que se
    teje aunque no esté en ella, y su receta solo si ya la sabes; cubrirte
    tras árboles o rocas los primeros 45 s, buscar al que no veías o se escondía, el alcance,
    esperar a que descanse un elemento que toda tu tríada comparte, ganarle los campamentos; y,
    con los números de tu partida, ponerte escudo si perdiste el intercambio sin usar ninguno,
    no gastarlo al aire si la mayoría no atajó nada, no defender de más si los escudos fueron
    un tercio de lo que lanzaste, meter más daño si hiciste menos de 60% del que recibiste, no
    repetir siempre el mismo hechizo si fue la mitad de lo que lanzaste, e **innovar tus
    seguidillas** si casi todas fueron la misma o es la de siempre en tus últimas partidas) y
    **sinergia** (un hechizo que conoces forma seguidilla con uno de tu tríada; va en la casilla
    libre o en lugar del que menos usaste, nunca del que forma el par; si no la descubriste, se
    insinúa sin nombrarla). Si perdiste o empataste va primero lo que llevas; si ganaste,
    cambiar la seguidilla de siempre y después la sinergia. Con poco daño recibido no dice nada, no repite el consejo anterior si tiene otro y
    nunca propone lo que acabas de sacar. Las partes 4 (responder a la estrategia que te gana una
    y otra vez, y una tríada nueva) usarán la memoria.
  - **Huellas de seguidillas** (`game/ComboLog.ts`): una seguidilla aparece en el Grimorio con
    **2 aciertos** en partidas (`needed` del catálogo). Con el primero deja una **huella**: en
    partida se lee "Huella · 1 de 2" sobre el rival, sin el nombre (en Entrenamiento solo
    "Huella", porque no cuenta), y en la pestaña de Combos va primero, bajo "Huellas", con **los
    pasos que hiciste**, para repetirlos (y Probar frente al muñeco). Sin pistas: el libro te dice
    lo que hiciste, no te lo esconde. Con el segundo acierto se celebra con su nombre y recién ahí
    se puede llevar en tu tríada.
  - **Qué es una seguidilla:** dos hechizos seguidos que se ayudan, donde el segundo no repite
    ningún elemento del primero. Mientras descansan los elementos del primero, rematas con los que
    te quedan, sin esperar. Las reacciones (por estado) y las de equipo quedan aparte. Lo exige
    una prueba (`combos.test.ts`); en las de 3 pasos, cada paso respecto del anterior.
  - **Sin premio por encadenar:** una seguidilla no da daño extra ni estados más largos por
    hacerla a tiempo (hubo un premio así y se sacó). Lo que gana es el efecto de los hechizos:
    el dormido no ve el aviso, el congelado no esquiva, el golpe que despierta pega 50% más. Así
    ninguna combinación queda en desventaja por no estar en el catálogo.
  - **Cada seguidilla es una idea con varias formas** (`forms` y `comboForms` en
    `packages/content/src/combos.ts`): "dormido + golpe directo" se hace con Pesadilla y Rayo en
    cadena, Bola ígnea, Rayo guiado o Estampida. Cualquier par que haga lo mismo cuenta como la
    misma idea, así ninguna combinación equivalente queda fuera. El Grimorio dice "Formas: 2 de 5",
    lista las que hiciste con los elementos que cada una deja libres (para planear el escudo o la
    curación que sigue) y, en partida, una forma nueva avisa "· forma nueva". Una forma nunca está
    en dos ideas, y todas se prueban en la simulación (`ComboDetector.test.ts`). Las seguidillas que
    pasaron a ser forma de otra idea dejan sus aciertos en ella (`formerIds`).
  - **Remates contra un estado** (`finishers` en las reglas): algunos remates que no son de
    Brasa pura pegan más contra un estado, para que no todas las seguidillas fuertes terminen en
    fuego. Solo contra estados livianos (ciego o silenciado ya son desventaja de sobra), y cada
    uno multiplica algo distinto: daño, curación o control. Hoy: la Estampida de espinas pega 50%
    más al congelado (Hielo y espinas), la Marea de almas cura el doble por cada rival que arde
    (Alma que arde), la Manada de raíces enraíza el doble al mojado (Barro) y la Tempestad pega
    30% más al que arde (Tormenta de brasas).
  - **Planta carnívora:** se traga también al que pasa por su boca deslizándose o empujado (Pista
    de hielo, Chorro); solo se salva quien va por el aire.
  - **La partida te devuelve al libro** (`game/matchLesson.ts`): si el maestro no tiene consejo,
    el resultado trae una sola lección, primera en "Para tu Grimorio" (reemplaza a "Te derribó"). En orden: **lo que más te
    dolió** (un hechizo rival con más de un tercio del daño que recibiste; abre su página con
    "Cómo responderle" y, si no lo descubriste, sin su tejido), **algo de tu tríada que no
    usaste** ("No usaste Paso"), **el estado que más te duró** (8 s o más; abre su página con
    "Cómo salir") y, si no, **lo que te salió bien** ("Chispa salió 9 veces"). Sin resultado (te saliste antes) o en
    Entrenamiento no hay lección.
  - **Cambiar de tríada entre rondas:** en la pantalla del Glifo, "Tu tríada: 1 · 2" (las que
    tienen algo puesto); en la pausa de 4 s, si sigues en pie, "Tríada 1 ⇄" bajo tu vida se toca
    para pasar a la siguiente. La tríada es del celular: cambiarla no va por la red.
  - **La receta de dos elementos** (`packages/content/src/recipes.ts`): el primer elemento dice de
    qué está hecho y el segundo, qué hace. Brasa golpea, Tormenta te mueve, Marea protege o
    estorba, Raíz se queda en el campo y Umbra engaña o maldice. El Grimorio muestra siempre los
    cinco de cada pestaña con lo que hacen (los no descubiertos sin nombre) y, en partida, un
    hechizo nuevo de dos elementos dice "Nuevo · Te mueve". En los Grandes el tercero es sorpresa.
- **El Grimorio como guía entre partidas** (leer qué hace cada hechizo y pensar la próxima es
  parte de lo que da ganas de otra partida; el juego lo pone delante en vez de esperar a que el
  jugador se acuerde de abrirlo):
  - **Para tu Grimorio**, en el resultado: el hechizo que te derribó (aunque no lo conozcas: su
    ficha lo dice y no se guarda hasta lanzarlo), lo que descubriste y los combos que
    aparecieron. Cada tarjeta abre su página encima del resultado. El avance de un combo oculto
    no se muestra: antes de desbloquearlo no aparece nada de él.
  - **Páginas nuevas:** lo descubierto queda marcado "Nuevo" (en el botón del menú, su pestaña y
    su tarjeta) hasta abrir su ficha; los combos, hasta abrir la pestaña. Quien ya jugaba parte
    con todo leído (`game/GrimoireSeen.ts`).
  - **La primera vez**, arriba del libro, una guía corta de para qué sirve y del bolsillo. El
    tutorial termina con un botón al Grimorio, en la pestaña de combos donde quedó el regalo.
  - **En Pausa**, contra la IA y en Entrenamiento (en red no: la partida sigue).
  - **Probar**, en cada ficha y en cada combo (salvo los de equipo): lleva a Práctica libre con eso
    a la vista en lugar del bolsillo, rotulado "Probando", sin cambiar el bolsillo guardado. Al
    salir de esa práctica (Salir, o Salir al menú desde la Pausa) se vuelve al Grimorio en la
    misma pestaña y la misma página, no al menú: así se prueba una cosa tras otra.
  - **Filtro por para qué sirve** (Daño, Control, Cura, Apoyo, Movimiento) en cada pestaña de
    elemento. Filtrado se ve solo lo descubierto, sin contar lo que falta: no adelanta para qué
    sirve un hechizo que no tienes.
  - **Tocar un paso de un combo** abre la ficha de ese hechizo. Si no lo descubres (lo pone un
    aliado, por ejemplo), la ficha muestra solo la receta, sin nombre.
  - **Para leer mientras esperas:** un botón en la sala de espera, el resultado siempre trae una
    entrada al libro (aunque no haya nada nuevo) y, al caer, un libro junto a las flechas de a
    quién miras. Se cierra solo al empezar la partida o la ronda siguiente.
- **PvE primero:** hechiceros de la IA con las mismas reglas que un jugador.
- **Dificultades de la IA:** Iniciado, Aprendiz, Adepto, Duelista y Maestro
  (`packages/content/src/bots.ts`), en escalera: cada nivel le gana cerca de 3 de cada 4 al de
  abajo (`pnpm escalera`) y el Maestro es el rival final. Desde el Aprendiz son el cerebro del
  Maestro con desventajas. Cambian
  qué tan rápido piensan, la puntería, cuánto esquivan proyectiles y avisos en el suelo, si se
  corren al ver un Gran hechizo, cuánto se repiten y cuánto recuerdan dónde estabas si los ciegan
  (ninguna se queda quieta). Se eligen en el menú (Adepto por defecto) y en la sala; el Entrenamiento, el examen y la
  Historia usan rivales suaves (su Aprendiz es el Iniciado).
  Cada mago de la IA juega cada partida con un **estilo** (`botStyles.ts`: Incendiario, Veloz,
  Mareante, Arraigado, Sombrío, Arcano, Guardián o Cazador) que le da más gusto por ciertos
  hechizos; se cansa un poco de lo que ya usó en la partida; desde el Adepto, de las opciones
  que prueban antes de lanzar, sacan una a la suerte de entre las que casi nunca quedan arriba
  (y la usan solo si les resulta); y esquivan mejor el proyectil que el rival ya les repitió
  varias veces. `pnpm --filter @crisol/balance variedad` mide cuántos hechizos distintos usan.
- **Bestias neutrales** dan Esencia (los familiares quedan para después de probar con gente). **Glifos** entre rondas y
  **Presagios** por partida.
- **Afinidad:** el elemento elegido se cansa 25% más lento y sus opuestos 15% más rápido. (Ya no
  transforma la apariencia: los hechiceros son modelos de Meshy y solo cambian de color de ropa.)
- **Progresión:** variedad, no poder. Grimorio, maestría, desafíos y rivalidades entre amigos.
- **Arte:** fantasía oscura estilizada; la magia es lo único con color intenso.
- **Audio:** cada elemento es una nota y un tejido suena como un acorde.
- **Mundo:** Ysmar, sostenido por la Trama de cinco hilos; los vencedores del Crisol la retejen. Todo el lore está en [lore.md](lore.md).

## Lectura del combate

- **El tejido flota sobre la cabeza** en tres huecos, de izquierda a derecha en el orden tejido y
  siempre de frente a la cámara. Los huecos vacíos dicen cuánto falta. Al canalizar, los orbes se
  juntan y crecen hasta que el hechizo sale.
- **Silueta de familia en el suelo** mientras se canaliza (y medio segundo después), con el color
  del primer elemento: cuña (ataque), anillos (zona), flechas (movimiento), pentágono (invocación)
  y columna (aura). Las familias viven en `packages/content/src/families.ts`.
- **Para qué sirve cada hechizo**, en un ícono y una palabra junto al nombre: Daño (espada),
  Control (cadena), Cura (cruz), Apoyo (escudo) y Movimiento (doble flecha). Sale al descubrirlo,
  en el Grimorio y en la ficha del entrenamiento. Viven en `packages/content/src/intents.ts`.
- **Señales de estado sobre el mago**, que se entienden sin leer (`render/statusIcons.ts` y
  `render/StatusSigns.ts`): estrellas que giran si está aturdido, "Z" que suben si duerme, raíces
  en los pies, un sello cruzado si está silenciado, una nube oscura si está ciego, espirales si
  va lento, gotas si está empapado, llamas en los hombros, una calavera si está maldito, flechas
  hacia abajo si está débil y una mira roja si está expuesto. Los refuerzos también se ven, para
  saber qué robarle: burbuja si está protegido, flechas que suben si está fortalecido, rayas de
  velocidad y cruces verdes si se regenera. Congelado ya se ve en su bloque de hielo. Las señales
  son glifos del mismo lenguaje que los de los elementos en los botones (trazo de 2,5 en un
  cuadro de 32, puntas redondas, un color) y llevan el color de la magia que las causa, que es lo
  único saturado del juego; sobre el mago brillan con un halo, como la magia en la arena. Pocos
  sprites que comparten material.
- **Jugadas que piden leer al rival** (`game/PlayReader.ts`): desarmar un proyectil, interrumpir
  un tejido, salir a tiempo de un control, atajar con el Cortocircuito y robar con el Sifón. **Se
  cuentan, pero no se avisan en partida**: se probaron avisos sobre el blanco (diciembre de 2026)
  y Tomás los descartó por ser demasiados. Quedan para el resultado y los logros.
- **Tus estados bajo tu vida:** los mismos dibujos, hasta 5, del más grave al que ayuda, con un
  arco que se vacía según lo que queda (carmesí si te perjudica, verde agua si te ayuda), en
  casillas de vidrio ahumado con borde de bronce, como el medallón de tu ficha.
- **Anillo de bando en el suelo** bajo todo conjuro que queda en el campo (zonas, avisos redondos,
  tornados, campos e invocaciones): verde agua si es tuyo o de tu equipo, carmesí y latiendo si
  es de un rival (en todos contra todos, todo lo ajeno es rival). El Señuelo, el Gemelo y el
  Espejismo no llevan, para no delatarse. Es una malla fina por conjuro, sin luces ni partículas.
- **Reacciones entre estados** (`packages/content/src/rules.ts`, `interactions.combos`): un golpe
  cuyo tejido empieza con un elemento, sobre un estado de otro, provoca algo extra. Sale una por
  golpe y su nombre flota sobre el blanco. También están en el Grimorio, pestaña Reacciones.

| Reacción      | Golpe de | Sobre      | Efecto                                   |
| ------------- | -------- | ---------- | ---------------------------------------- |
| Conducción    | Tormenta | Empapado   | +20% y aturde 0,6 s; seca el agua        |
| Quiebre       | Tormenta | Congelado  | +50% y rompe el hielo                    |
| Leña          | Brasa    | Enraizado  | +25% y quema 3 s                         |
| Vapor         | Marea    | Quemándose | +20%, apaga el fuego y quita escudos 3 s |
| Brasa maldita | Umbra    | Quemándose | +20% y el fuego se vuelve maldición      |
| Lodazal       | Raíz     | Empapado   | Enraíza 1 s; seca el agua                |

### Nada cansa al rival

Con el libro libre, lo que más pesa en un duelo es tener elementos descansados (medido en
diciembre de 2026: un Maestro con los 155 hechizos le gana a cualquier set de linaje 98% a 100%).
Por eso **ningún hechizo toca el descanso de los elementos del rival**, ni lo cancela después de
que lo pagó: lo que le das son respuestas. Los cinco que lo hacían se rehicieron, con el mismo
tejido:

| Tejido                   | Hechizo        | Qué hace                                                                                    | Responde a                      |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------- | ------------------------------- |
| Raíz → Umbra → Raíz      | Zarzal sombrío | Zona de 6 m por 6 s: el rival que termina un Gran hechizo adentro queda enraizado 1,5 s.    | Pelear a puros Grandes          |
| Tormenta → Brasa → Umbra | Estampido      | 15 a 6 m; por 3 s esos rivales no pueden fijarte y lo que te lancen sale hacia donde miran. | Lo que se fija y no se esquiva  |
| Marea → Tormenta → Brasa | Sifón          | Dardo de 8 que roba una Esencia o, si no hay, el mejor refuerzo del rival.                  | Armarse de refuerzos            |
| Tormenta → Brasa → Raíz  | Cortocircuito  | 1 s en guardia: el hechizo rival que te golpea no hace nada y aturde 1 s a quien lo lanzó.  | Atacar sin leer al rival        |
| Marea → Umbra → Umbra    | Marea negra    | Las invocaciones rivales a 8 m pelean para ti 5 s y después vuelven a su dueño.             | Llenar el campo de invocaciones |

La regla para el balance del libro libre: una estrategia puede dominar mientras el juego tenga
con qué ganarle.

### Choque de tejidos

Lo único que se desarma son **proyectiles** rivales en el aire (Chispa, Bola de fuego, Ceguera,
Llama negra, Cometa negro, Ácido, Sifón). Lo que cae del cielo, como el Meteoro, se esquiva
moviéndose. Los desarma cualquier hechizo tuyo cuyo **primer elemento sea opuesto** al suyo en el
pentágono y que lo **toque**: otro proyectil, o el área de un cono o una explosión al lanzarse
(un Chorro hacia la Chispa que viene). Un cono o una explosión alcanza también al proyectil
que va a pasar por su área en los próximos 0,2 s (`clash.lookaheadTicks`): la Chispa vuela tan
rápido que sin esto habría que acertar a una ventana de dos cuadros. Iguales o vecinos se cruzan
sin chocar.

- Mismo número de elementos: se deshacen. Con más elementos, el tuyo gana; con menos, el
  proyectil sigue debilitado, más chico, con el daño rebajado en tu proporción (1 contra 2: queda
  la mitad; 1 contra 3: dos tercios; 2 contra 3: un tercio).
- Se apunta a mano (arrastrando ✦): es una mecánica avanzada. Para que sea posible en el celular,
  chocan con medio metro más de margen que el que tienen para pegarle a un mago
  (`interactions.clash.margin`). No es una reacción ni cuenta para el Grimorio.

## El final de la partida, en tres pasos

Tras la repetición, el resultado se ve por pasos (`ui/ResultScreen.ts`, `data-step`), uno a la vez
y a pantalla completa:

1. **El veredicto:** Victoria, Derrota o Empate, el marcador y la frase de tu maestro, firmada.
   Pasa solo a los 3,5 s (si se ve: no mientras pasa la repetición) o al tocar.
2. **La partida:** pestañas para compararla con los demás y conversarla. **Resumen** (la jugada
   de la partida y el cuadro de cada mago), **Daño** (una línea por mago con el daño que llevaba
   hecho en el tiempo, las rondas marcadas y un punto en cada derribo; tocar o arrastrar muestra
   cuánto llevaba cada uno en ese segundo), **Vida** (recibido, recuperado con curas y robo de
   vida, y golpes que atajó un escudo), **Bestias** (una línea de tiempo por mago con el signo de
   cada bestia que remató; el Guardián más grande; con anillo, las robadas: otro bando la golpeó
   en los últimos 5 s) y **Hechizos** (los 4 más usados de cada uno, con cuántas veces, y sus
   reacciones). **Ingenio** (va segunda): tejidos rivales que cortó con un control ("Cortes"),
   segundos atando rivales, reacciones y hechizos distintos ("Variedad"). Bajo el nombre de cada
   mago, sus **sellos de partida** en bronce, que ven todos: Lector (más cortes), Alquimista (más
   reacciones), Tejedor (más variedad), Ancla (más control) y Cazador (más bestias); cada uno a
   quien tuvo la cifra más alta, si llegó al mínimo (`packages/content/src/seals.ts`). Al pie de
   tu cuadro, tu **récord personal** si superaste tu mejor marca de daño, derribos, variedad o
   reacciones. Lo cuenta `game/MatchStory.ts` mirando a todos los magos, sin tocar la partida
   ni la red. "Seguir" lleva al último paso. En Entrenamiento no hay este paso.
3. **Lo que sigue:** el consejo de tu maestro al frente, en grande ("Tu maestro te aconseja", con su retrato y su nombre debajo, el
   consejo, qué hacer con la receta en signos y "Ver en el Grimorio"); sin consejo, la lección.
   Al lado, lo nuevo para tu Grimorio, Revancha, Menú y "Ver la partida" (vuelve al paso 2).
   Sobre lo del Grimorio, **lo que avanzó**: hasta 3 logros que subieron con la partida, primero
   los que cambiaron de nivel ("¡Subió a Bronce!") y después los más cerca del siguiente ("34 de
   75 para Plata").

## Logros con niveles (16 de diciembre)

Cada logro sube por siete niveles: **Madera, Hierro, Bronce, Plata, Oro, Platino y Diamante**
(Tomás eligió Hierro y no Acero, que sonaba más valioso que el bronce). Son 19, en cinco grupos:
Explorar (Grimorio, Grandes hechizos, Combos: Diamante al completar el libro), Dominar
(Alquimista, Encadenador, Lector, Ancla), Estilo y maestría (Muchos caminos y una maestría por
elemento: victorias con ese elemento como el más tejido), Ganar (Victorias, Racha, Escalera de la
IA) y Compañía (En red, Sostén, Cazador). Las cifras están en
`packages/content/src/achievements.ts`.

- No se guardan aparte: se calculan siempre con tu historial y tu Grimorio
  (`apps/client/src/game/Achievements.ts`), así que lo ya jugado cuenta desde el primer día y un
  respaldo los trae solos. Lo nuevo (combos acertados, choques ganados, tejidos cortados, control,
  aliados levantados, victorias por elemento, nivel de IA vencido) parte de cero.
- Las victorias contra la IA Iniciado o Aprendiz suben "Victorias" solo hasta Bronce.
- Oro, Platino y Diamante son los niveles que abrirán aspectos del Vestidor
  (`ACHIEVEMENT_ASPECTS`, vacío hasta que estén hechos). Los hechiceros siguen con sus metas.
- Se ven en el Perfil, con el enlace **Logros** (abajo a la izquierda): cada logro con su
  insignia (un escudo del metal del nivel), su barra y lo que falta.
  La lista se desliza con el dedo. **Tocar un logro abre su ficha** en el mismo lugar: cómo se
  avanza (`howTo` en el contenido), cuánto llevas, lo que falta para el nivel que sigue y los siete
  niveles en fila con lo que pide cada uno. Volver regresa a la lista donde ibas.
- El Perfil suma **Tu estilo** (qué parte de lo que lanzas va a Daño, Control, Cura, Apoyo y
  Movimiento, con una frase como la de la tríada: "Atar y castigar") y **Últimas partidas** (las
  10 últimas: resultado, modo, tu hechizo más lanzado y tu sello).

En red, si otro pide revancha mientras miras los pasos 1 o 2, arriba aparece un aviso discreto; la
pregunta "¿Cómo se jugó?" espera al paso 3.

## La mejor jugada

Al terminar cada ronda, bajo el aviso de quién la ganó, sale **la jugada de la ronda**; en la
pantalla final, sobre los cuadros de cada mago, **la jugada de la partida**. Dicen quién, con qué
hechizos (los últimos antes del último golpe) y qué logró: daño, derribos, a cuántos rivales,
reacciones, cuánto duró y si cerró la ronda.

- **Qué es una jugada:** una ráfaga de golpes de un mago a magos rivales, sin pausas de más de 2 s y
  de a lo más 5 s. El daño que gotea (quemaduras, zonas) suma pero no la alarga.
- **Cómo se elige:** 1 punto por punto de daño, 60 por derribo, 20 por cada rival alcanzado además
  del primero, 12 por reacción y 25 si su derribo cerró la ronda. En empate, la que pasó antes.
  Los números están en `packages/content/src/highlights.ts`; la cuenta, en
  `packages/core/src/match/highlights.ts`.
- **En red la elige la Sala** y la manda con la pausa y con el resultado: todos ven la misma.
- **Repetición:** al terminar la partida, la jugada de la partida se repite sola (unos 5 a 8 s, la
  cámara sobre el hombro de quien la hizo, con Saltar); después aparece el resultado, con un botón
  para verla de nuevo. Si tu celular no alcanzó a guardarla (estabas fuera de la app), se repite el
  desenlace: los últimos 5 s. Las rondas muestran solo su tarjeta: repetirlas alargaría la pausa
  de todos. Cómo se guarda sin costo, en `docs/arquitectura.md`, "Repetición".

## Linajes

Uno por elemento, con nombre simple: "Linaje de Brasa", "Linaje de Tormenta", etc.
(`packages/content/src/schools.ts`). El jugador elige uno para siempre al crear su hechicero, justo
antes del tutorial. El linaje solo destaca 4 hechizos de partida (y Paso) y fija la Afinidad
inicial, que después se puede cambiar en el Vestidor; no bloquea nada. El Grimorio abre en la
pestaña del elemento del linaje con la sección "Linaje de X" arriba.

Cada set cubre lo que pide un duelo: daño, defensa, control y escape (Paso lo tienen todos), cada
linaje a su manera. La regla de balance: Maestros que solo tejen su set, con la Afinidad en su
elemento, ganan entre 45% y 55% contra los otros cuatro linajes (`pnpm escuelas`). El Maestro es la
vara porque juega cada set lo mejor que sabemos. Hoy, con 400 duelos por cruce: Brasa ≈ 54%,
Tormenta ≈ 45%, Marea ≈ 55%, Raíz ≈ 46%, Umbra ≈ 49%. Quedan contras marcadas (Brasa y Marea le
ganan ~70% a Umbra, Umbra le gana ~70% a Tormenta). En manos menos hábiles (`pnpm escuelas 400 1000
adept`) Marea y Brasa rinden más y Tormenta menos: son más fáciles de jugar. Si se toca un set, la
Afinidad o el balance de uno de sus hechizos, hay que volver a medir.

Para cada hechizo de 2 elementos, `pnpm valor` mide cuánto suma: un Duelista con los cinco básicos
y ese hechizo contra otro con los básicos y la Bola ígnea (con `ninguno`, contra solo los básicos).
Sirve para ver los que rinden muy por encima o por debajo de lo que descansan. Los de defensa,
escape y engaño (Velo, Señuelo, Ceguera, Ataúd helado) salen bajos porque la IA no sabe sacarles
todo: para esos manda el informe de uso real.

| Linaje   | Hechizos                                                          | Combo que enseña |
| -------- | ----------------------------------------------------------------- | ---------------- |
| Brasa    | Bola ígnea, Obsidiana, Cometa, Lluvia de fuego                    | Coraza encima    |
| Tormenta | Rayo en cadena, Ventisca, Pararrayos, Tempestad                   | Poste mojado     |
| Marea    | Géiser, Pararrayos, Era de hielo, Ahogo                           | Quiebre          |
| Raíz     | Estampida de espinas, Liana, Guardián de musgo, Catapulta de raíz | Amarre           |
| Umbra    | Drenaje, Ceguera, Velo, Señuelo                                   | Hilo tenso       |

El combo de linaje se arma con los 4 hechizos del linaje y los cinco básicos: como los 4 llevan
el elemento del linaje, el remate sale de un básico de otro elemento para no repetir.

## Historia

El modo arcade para un jugador: escenas de texto entre combates contra la IA, armadas para tu
Linaje (`packages/content/src/story.ts`; las tablas por aldea y por maestro, en `storyText.ts`).
El guion completo y aprobado está en el documento de la Historia; el código lo copia tal cual.
Quién te toca sale del pentágono: el aprendiz que vuelve es de tu primer Linaje rival, Arel del
primer aliado, y en el acto 2 pasan los maestros de tus dos aliados y tus dos rivales, más la
cuenta pendiente de Vesk y Madre Musgo (los dos rivales se buscan entre ellos: `focus` del bot).

- Las escenas avanzan de a una línea por toque, sin partida corriendo detrás. Lo ya visto se puede
  saltar. Antes de cada combate hay una tarjeta con el modo, la IA y las continuaciones.
- 3 continuaciones por acto: perder gasta una y reintenta el mismo combate; sin ninguna, se vuelve
  al inicio del acto. Al ganar, "Seguir" lleva a la escena de después.
- El avance vive en `crisol.historia` (viaja en el respaldo).
- Las ilustraciones (óleo en claroscuro) van de fondo en las escenas y los retratos junto a
  quien habla: `public/historia/escenas` y `retratos`, en webp de menos de 150 KB. Se piden recién
  al ver la escena, así que quien no abre la Historia nunca las descarga. Los originales están
  en los archivos del proyecto (`historia/arte`).
- El arte manda: cada ilustración nueva entra sola, sin texto, por un par de segundos (un toque
  la adelanta). Encima de una ilustración el diálogo es una franja baja de dos líneas y el
  retrato va chico junto al nombre; el retrato grande solo aparece sobre negro.
- Las ilustraciones se mueven: la cámara se acerca, se aleja o recorre de lado muy lento, y
  encima flotan brasas, polvo o motas de la Trama según la escena (`BACKDROP_MOTION` en
  `StoryScreen.ts`). Es solo CSS (transform y opacidad), no pesa nada, y con "reducir
  movimiento" en el celular queda quieto.
- Por partes: ya están el preludio y los actos 1 y 2 (combates 1 a 9). Faltan el acto 3, el
  Guardián como jefe, los gólems, el mapa del corazón y los finales (con sus imágenes).

### La aventura (en construcción)

La Historia se está rehaciendo como un juego de aventura: zonas unidas por un campamento,
misiones, puzzles con magia, mazmorras y jefes, y un mago que aprende de a poco (primero su
elemento y tejidos cortos; los aliados le enseñan los suyos, a los maestros rivales se los gana y
al final aprende a tejer de 3). El diseño acordado con Tomás está en el documento "Ysmar: la
aventura". Lo que ya existe en el núcleo: los mecanismos que la magia mueve
(`content/world.ts`) y el límite de lo que sabe tejer cada mago.

## Tutorial

Lo guía **el maestro de tu aldea** (Vesk, Iskel, Dorn, Madre Musgo o el Velado), con su retrato
de la Historia y su forma de hablar. Las órdenes son iguales para todos (la claridad primero); el
maestro pone la personalidad: te recibe, abre y cierra cada lección, te felicita de vez en cuando
y te da la pista cuando te trabas. Sus frases están en `packages/content/src/masterTutorial.ts`
(por ahora solo texto; las voces vendrán después). Su cara va recortada y centrada en los círculos
(`public/historia/caras`) y la bienvenida usa su cuadro entero, con su vela, de fondo y
moviéndose lento como las ilustraciones de la Historia (`public/historia/maestros`); los dos
salen de los originales en los archivos del proyecto.

En Entrenamiento, por capítulos que se pueden repetir (`apps/client/src/game/Tutorial.ts`),
armados para el linaje del jugador:

1. **Tu maestro:** una escena con su cuadro de fondo y la franja de diálogo de la Historia (su nombre, sin otra cara), tres
   líneas que avanzan con un toque: quién es, qué es el Crisol y cómo se gana (2 rondas).
2. **Moverse**, 3. **La cámara** (mirar y fijar; girar a mano suelta), 4. **Tu elemento** (su
   básico, deshacer y el descanso), 5. **Tejer** (los hechizos del linaje y su Gran hechizo),
   6. **Tu tríada** (la franja bajo tu vida brilla y se lanza un hechizo leyendo su receta ahí, sin
   que la guía la repita), 7. **Esquivar** con Paso, 8. **Apuntar**, 9. **Tu combo** (se entrega
   al Grimorio y va a la última casilla de tu primera tríada) y 10. el **Examen**: "Al Crisol" deja
   el muñeco y entra a tu primera partida de verdad, un duelo al mejor de 3 en la plaza contra un
   Aprendiz del linaje siguiente que solo teje su set (con su Afinidad y sin Presagio), con su
   pantalla de carga, sus rondas, sus Glifos y el resultado con el consejo de tu maestro. El
   maestro habla arriba al centro la primera vez que pasa cada cosa (al empezar, al elegir Glifo
   y en la muerte súbita; `game/examCoach.ts`). Si pierdes, su frase te anima y Revancha lo
   repite; el tutorial queda hecho al ganarla.

Al volver al menú tras ganar el examen, **el maestro recorre el campamento** (`ui/CampTour.ts`,
una sola vez, `crisol.tutorial.recorrido`): Entrar al Crisol con sus modos y dificultad, Partida
rápida, Con amigos, Historia, Grimorio (y su cinta Tu tríada), Entrenamiento y tu hechicero
(Perfil y Vestidor). Lo demás se oscurece y no se toca; lo nombrado queda en un marco dorado y
la franja del maestro va del lado contrario (arriba si abajo lo pisaría). Termina con Entrar al
Crisol iluminado y su despedida. La primera vez, el Vestidor muestra solo nombre y aspecto (la
Afinidad la fija el linaje) y una línea con lo que viene después.

"Más técnicas" (varios rivales: saltar con el botón de duelo y soltar; choque y meteoro; estados
y reacciones) quedan como capítulos opcionales. La primera vez parte del principio; después se
elige el capítulo. Tu primera tríada se arma con lo del linaje apenas lo eliges.

La barra de botones se abre de a poco: al empezar solo hay movimiento y cámara; cada elemento,
✦ y deshacer aparecen con un destello en el paso que los usa, y el botón del que habla la guía
brilla. La tríada aparece recién en su lección (antes mostraría recetas con botones que todavía
no están) y el detalle de lo que tejes de Entrenamiento no se ve mientras la guía habla. Cada
nombre de elemento en la guía lleva su ícono. En entrenamiento y tutorial siempre se ven números
de daño; en partidas son una opción de Pausa.

**A prueba de novatos.** En los pasos de gesto (caminar, girar la cámara, tocar al muñeco,
arrastrar ✦, mantenerlo y arrastrar) un dedo de luz lo dibuja en su lugar hasta que lo logras: la
mitad izquierda, el centro, sobre el muñeco o sobre ✦. La guía no tiene "Saltar capítulo" (se
tocaba sin querer); para dejar el tutorial está Salir, y al volver se elige el capítulo. El aviso
de "Tu celular va a 30 cuadros" espera a que termine el tutorial.

Los pasos que se hacen jugando piden hechizos y combos concretos (los del linaje), no "cualquiera", para no adelantar el resto del Grimorio. La guía va
arriba al centro y casi siempre recogida en una línea: el retrato chico del maestro, la orden
corta, los signos y la cuenta. Cada paso nuevo aparece desplegado con lo que dice el maestro (en
cursiva) y la explicación, y se recoge solo al empezar a jugar; tocar la línea la despliega. Los
pasos de solo leer quedan desplegados con su botón Siguiente. Lo que dice el maestro al cumplir
un paso sale un momento bajo la guía. En "Varios rivales" aparece un segundo muñeco junto al
primero que se va al terminar el capítulo (fuera de esa parte está caído, escondido y en su propio
equipo, así nada lo apunta). En "Esquivar" el muñeco muestra la Brasa medio segundo antes de
soltar la Chispa y la lanza a donde estás, sin adelantarse: así se esquiva caminando, como se
enseña.

## Vestidor

Todo es cosmético salvo la Afinidad. Las piezas viven en `packages/content/src/appearance.ts` y se
arman en `apps/client/src/render/wizard/` (una función por tipo de pieza; al final las mallas se
juntan por material para gastar pocas llamadas de dibujo).

En pantalla hay tres pestañas (Mago, Aspecto y Ropa) y cada ajuste es **una sola fila con un
desplegable** (`ui/Dropdown.ts`) y flechas ‹ › para probar alternativas una por una; la lista abierta
cubre el panel, nunca al mago. El panel ocupa la altura completa a la derecha y no cambia de tamaño,
y la cámara encuadra al mago entero en la franja libre de la izquierda según la proporción de la
pantalla. La sala de amigos usa los mismos desplegables para sus ajustes (un solo "Modo" con los
siete modos), así ningún menú obliga a deslizar en un celular horizontal.

| Pieza   | Opciones                                                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linaje  | Humano, orejas largas, lagarto, lobo, zorro, cuervo, carnero, sapo, calavera, autómata                                                                |
| Ropa    | Túnica, hábito de monje, vestido de bruja, manto de secta, pieles de chamán, coraza, harapos, cuello alto, Errante y pieles de chamán (3D, en prueba) |
| Cabeza  | Capucha honda, capucha abierta, sombrero, sombrero torcido, diadema, gorro de cresta, turbante, corona de hueso, yelmo, tocado de plumas, nada        |
| Rostro  | Nada, barba larga, bigote, máscara de hueso, velo, runas pintadas, vendas                                                                             |
| Capa    | Sin capa, corta, larga, raída                                                                                                                         |
| Foco    | Báculo, cetro, orbe, grimorio, linterna, hoz, cuenco, varita                                                                                          |
| Colores | 12 de ropa, 8 de adornos y metal, 14 de piel, escamas o pelaje                                                                                        |

- **Combinaciones:** la barba solo crece en humanos, orejas largas y carneros; el bigote, en los dos
  primeros. Con capucha honda la cara queda en sombra y solo asoman el hocico, el pico, los cuernos,
  la máscara de hueso o la barba.
- **Arquetipos:** 13 hechiceros armados de una vez (bruja del pantano, monje de la cumbre, sectario
  del abismo, mago lagarto, brujo lobo, chamán carnero, nigromante, autómata errante, cuervo
  vidente, zorro peregrino, sapo alquimista, tejedora de la Trama y el clásico) y un botón Al azar.
- Los perfiles guardados antes conservan su aspecto: las piezas nuevas toman el valor de siempre.
- **Errante (3D, en prueba):** el primer hechicero hecho con Meshy, con esqueleto y animaciones
  (quieto, caminar, correr, tejer, tres gestos de soltar, golpe y caída). Lo arma
  `scripts/mago-3d.py` desde el GLB de Meshy y lo mueve `render/wizard/SkinnedWizard.ts`.
  Presupuesto: ~4.100 triángulos, una malla, una textura de 1024, 50 huesos y 730 kB.
- **Ropas 3D:** cada Ropa 3D es un hechicero completo de Meshy, en una sola malla (con su foco y
  su sombrero si los lleva), que comparte el esqueleto y las animaciones del Errante
  (`mago-3d.py --esqueleto errante.glb` le pasa la piel si Meshy no la trae). Del Vestidor solo
  toman el color de la ropa. Probamos pegar accesorios aparte (sombrero y báculo) y se veían mal:
  se descartó.
- **Galería en prueba (17):** Errante, Pieles de chamán, Lagarto de las ciénagas, Polilla de la
  vela, Elfa del ocaso, El que sueña bajo el agua, Profeta del signo pálido, Hijo de la estrella
  caída, Micelio, Sapo alquimista, Aprendiz de las brasas, Vidente del farol y, desde el 16 de
  diciembre, Herrero de la forja honda, Peregrino cuervo, Caminante del sombrero vino, Archivista
  de los mil ojos y Anciano del musgo (al Caminante se le sacó la pipa y se le tiñó el sombrero
  para que no recordara a un mago conocido). Se elige una terna
  inicial y el resto se quita. Al abrir el juego solo bajan el Errante y el tuyo; los demás
  (~420 kB cada uno) cuando se eligen en el Vestidor o aparecen en partida.
- **Hechiceros que se ganan (9 de diciembre):** se parte con el Errante y cada uno de los otros 16
  se abre con un logro (`packages/content/src/unlocks.ts`, contado en
  `apps/client/src/game/OutfitUnlocks.ts`): terminar el tutorial, ganar la primera partida,
  descubrir hechizos, combos o Grandes hechizos, derrotar bestias, jugar en red, terminar los actos 1
  y 2 de la Historia, ganar 3 seguidas, provocar reacciones y ganarle a la IA Maestro. No todos piden
  ganar, para que quien pierde más también se lleve algo. En el Vestidor se ven todos: los que
  faltan, con candado y su meta con lo que llevas ("Descubre 25 hechizos · 18/25"), y al mirarlos
  el mago aparece en silueta. El aviso sale bajo el título del resultado y como sello en el enlace
  del Vestidor. Los colores siguen libres. Quien jugaba antes se queda con el hechicero que lleva y
  con todo lo que su historial ya cumple. La IA y los demás jugadores pueden llevar cualquiera.
- **Al pasarles la piel:** las mangas anchas que cuelgan junto a la cadera copian solo de los
  brazos (si no, se estiraban como alas al alzarlos) y se quitan los triángulos que Meshy funde
  entre la mano y la túnica. La cabeza y las manos nunca toman el color de la ropa, aunque su piel
  sea gris o pálida.
- **Bestias 3D (en prueba):** una por elemento, diseñadas con Tomás para que cada una tenga su
  silueta y un solo rasgo que manda: Wyvern de fragua (brasa, pecho de horno), Corcel de los
  vientos (tormenta, crin de relámpago), El que sube de la fosa (marea, corona de tentáculos),
  Guardián de piedra y musgo (raíz, árbol en la espalda) y El sin forma (umbra, un ojo entre
  pliegues, flota y siempre mira a la cámara). Las arma `scripts/bestia-3d.py` desde el GLB de
  Meshy sin esqueleto: cada vértice guarda su miembro (pata o ala) y desde dónde gira, y el
  sombreador las mueve (`render/BeastModel.ts`). Una malla y una llamada de dibujo por bestia, de
  cerca y de lejos; ~2.700 triángulos, textura de 512 y mapa de brillo de 256, ~200 kB. Bajan en
  el menú; si una no llegó, esa ronda usa la bestia de piezas. El Guardián es la misma, más grande.
