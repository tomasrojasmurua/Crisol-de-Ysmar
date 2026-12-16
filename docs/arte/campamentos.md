# Fondos del menú: los campamentos de los Linajes

Un fondo ilustrado por Linaje para el menú: el campamento de tu Linaje a las puertas del Crisol
(ver [lore.md](../lore.md)). Se generan con ChatGPT y el juego los usa apenas existe el archivo;
mientras no exista, el menú muestra el Crisol 3D de siempre.

> Desde diciembre de 2026 los cinco campamentos van con el estilo único del juego (el del kit 3D
> de la partida). El prompt vigente está en [estilo-unico.md](estilo-unico.md); la guía y los
> prompts de abajo son los de la primera versión y quedan como historia.

## Cómo generarlos

1. En ChatGPT, pide la imagen **en formato horizontal (apaisado)**. Copia primero la guía de
   estilo y después el prompt del Linaje, en el mismo mensaje.
2. Genera 2 o 3 versiones y quédate con la que tenga **el centro más tranquilo**: el menú pone
   el logo, los botones y las tarjetas encima, así que lo interesante tiene que estar en el
   horizonte y en los bordes de arriba y abajo.
3. Tráelas como `brasa.png`, `tormenta.png`, `marea.png`, `raiz.png` y `umbra.png`. Yo las
   recorto a 16:9, las paso a `.webp` livianas (unos 200 KB) y las dejo en
   `apps/client/public/campamento/`.

Las de mayor impacto primero: la de tu Linaje y la del Linaje que más juegan tus amigos.

## Guía de estilo (va antes de cada prompt)

```text
Wide landscape background illustration for the main menu of a mobile dark fantasy game. Stylized painterly dark fantasy, muted desaturated colors (stone, ash, fog), dramatic low-key lighting; the only intense colors are magical lights. Night scene. In the far distance on the horizon, a colossal ancient circular stone arena carved with faintly glowing runes, the Crucible, with five threads of light rising from it into the sky. The middle of the image must be calm, dark and low in detail, because menu buttons will be placed on top of it; put the interesting details near the horizon line and along the left and right edges. No characters in the foreground, no text, no logos, no UI, no frames. Original world, not based on any existing game or franchise.
```

## Un prompt por Linaje

**Brasa · Cenizal** (`brasa.png`)

```text
The war camp of a volcanic people at the edge of a black basalt plateau. Iron braziers full of glowing embers, forge anvils, tents of soot-stained red leather, banners with a flame sigil, rivers of cooling lava far away, embers drifting in the air. Warm orange and deep red light against charcoal stone.
```

**Tormenta · Velgar** (`tormenta.png`)

```text
The camp of a free mountain people on a high windswept cliff ledge. Long cloth banners and ribbons whipped by the wind, light tents anchored with ropes to the rock, wind chimes, metal lightning rods on poles, a storm swirling in the clouds with silent pale-blue lightning. Cold white and electric blue light against grey granite.
```

**Marea · Hondamar** (`marea.png`)

```text
The camp of a melancholic sea people on a frozen shore. An old wooden pier coated in ice, small boats trapped in frozen water, rows of candles in glass jars along the shore, stone stelae engraved with countless names, mist over a dark calm sea. Teal and deep blue light, cold and quiet.
```

**Raíz · el bosque de Anvel** (`raiz.png`)

```text
The camp of a forest people among colossal ancient trees with enormous roots. Tents woven from branches and moss, hanging lanterns made of glowing seeds, mushrooms and ferns, a communal fire, roots arching like bridges. Soft green and warm amber light in a humid, protective forest.
```

**Umbra · la grieta de Ossel** (`umbra.png`)

```text
The hidden camp of a secretive people at the lip of a bottomless ravine. Dark hooded tents half lost in violet mist, veils of black cloth floating in the air, narrow stone stairs descending into darkness, a few eyes of faint light watching from the abyss. Deep violet and cold purple light, almost everything in shadow.
```

## Cómo los usa el juego

`Menu.ts` pide `campamento/<elemento>.webp` según tu Linaje. Si carga, tapa el Crisol 3D con la
ilustración, salvo una ventana donde se dibuja tu mago (el lienzo 3D sigue detrás). Encima va el
velo oscuro del menú y el resplandor del color de tu Linaje, así que la imagen puede ser un poco
más clara de lo que se verá.

## El campamento vivo

La pintura no queda quieta: `ui/camp/CampLife.ts` le da vida sin imágenes nuevas.

- **Cámara que respira**: la pintura se acerca y se aleja muy despacio (34 s por vuelta).
- **Luces**: fogatas, faroles, lava y ojos que parpadean, ubicados en `ui/camp/scenes.ts` en % de
  la pintura (16:9). Si se cambia una pintura, hay que volver a medir esos puntos.
- **Telas**: banderas y velas cortadas en franjas de la misma pintura; cada franja se mece con un
  poco de retraso, así la onda corre desde el amarre hasta la punta.
  Esto solo sirve para banderas rectas, que llenan su rectángulo. Una tela rasgada o en diagonal
  tendría que ir **recortada aparte** con fondo transparente (`CampCloth.image`) sobre una
  pintura limpia sin ella; las pinturas actuales no tienen ninguna, solo banderas rectas.
- **Los cinco hilos del Crisol** vibran, pasa niebla, y en Tormenta caen relámpagos.
- **Partículas** en un lienzo 2D chico (media resolución, 30 cuadros por segundo): brasas en
  Brasa, lluvia en Tormenta, nieve en Marea, luciérnagas en Raíz y motas en Umbra.
- Detrás del mago se dibuja el mismo pedazo de la pintura (`MenuPortrait`), así queda parado en
  el campamento sin un óvalo oscuro alrededor.
- **El mago con la luz de su aldea** (`render/campLight.ts`): el cielo, la luz principal (fogata,
  faroles, luna) y el contraluz del color de la magia de la aldea. En Brasa y Raíz la luz titila
  como fuego; en Tormenta, cada relámpago de la pintura aclara al mago. Lleva una sombra suave en
  el suelo en vez del anillo de equipo.
- **Sonido de fondo** (`audio/campSoundscape.ts` y `audio/campSounds.ts`), hecho con ruido
  filtrado y osciladores, sin archivos: fogata que cruje y lava en Brasa; viento, lluvia y el
  trueno de cada relámpago en Tormenta; olas y hielo en Marea; hojas, grillos, pájaros y una
  fogata chica en Raíz; un bordón grave y susurros en Umbra. Va por el canal de efectos, debajo
  de la música, y calla fuera del menú.
- **Botones que suenan a tu Linaje**: las opciones del menú tocan la nota de tu Linaje, y
  "Entrar al Crisol" el acorde de los cinco hilos.

Todo se detiene cuando el menú se esconde. En calidad Liviana no respira la cámara ni pasa la
niebla, y hay la mitad de partículas. Con "reducir movimiento" en el sistema queda la pintura con
sus luces quietas.

## El menú encima

Sin cuadros: el arte manda. Arriba a la izquierda el logo; a la izquierda tu mago con su nombre,
su afinidad, Perfil y Vestidor; a la derecha la lista de entradas (Partida rápida, Con amigos,
Historia, Grimorio, Entrenamiento) como texto suelto con un nudo de hilo; abajo a la derecha los
modos, la IA y un solo botón grande, "Entrar al Crisol". Sonido y respaldo son íconos chicos
arriba a la derecha. Sin bajadas ni contadores: el Grimorio solo avisa cuando hay páginas nuevas
y la Historia brilla cuando hay un capítulo por empezar.

## La sala con amigos, encima del campamento

La sala no tapa el menú con un cuadro: el menú queda detrás (`Menu.showBehind`), con el
campamento, su sonido y tu mago, y lo demás (logo, lista, modos) se apaga suave. A la derecha del
mago va la sala en el mismo idioma: el título con su separador, texto suelto y una sola placa.

- **Al elegir**: "Crear sala" en placa; debajo, entre dos hilos, el código de un amigo escrito
  sobre un hilo y "Unirme" colgando de su nudo.
- **Esperando**: a la izquierda el código grande (para dictarlo), WhatsApp y Copiar enlace, el
  modo y quiénes están, cada uno con un nudo del color de su equipo (el tuyo encendido). A la
  derecha los ajustes, uno por línea con el valor y su flecha, y "Empezar" abajo, al alcance del
  pulgar. Cuántos puestos ocupa la IA va en la línea de arriba, no en la placa.
- **Partida rápida**: una sola columna al centro, con quién llegó y la cuenta regresiva.
- Abajo a la izquierda, donde el menú tiene Perfil y Vestidor: Volver, o Salir y Grimorio.

## Entradas y toques

- **Al llegar al menú** desde otra pantalla (o al abrir el juego) el logo aparece, la lista entra
  de a una opción y abajo sube el modo. La sala entra igual. Solo opacidad y `transform`, para que
  no le cueste al celular; con "reducir movimiento" no hay animación.
- **Botones que se hunden**: las placas se achican y bajan un pelo al tocarlas, y las entradas se
  corren y encienden su nudo. En iPhone hace falta escuchar `touchstart` para que se vea.
- **Vibración**: un toque corto al tocar cualquier botón de los menús (más firme en las placas).
  Solo en Android: el iPhone no deja vibrar desde una página.

## Las demás pantallas, en el mismo idioma

- **Perfil**: como la sala, encima del menú con tu mago a la izquierda. Las cuatro cifras
  sueltas separadas por hilos, y el combate, favoritos y victorias como líneas de texto.
- **Pausa**: la partida a oscuras detrás y texto suelto encima. Los ajustes se marcan con un nudo
  (lleno y encendido cuando están activos), Grimorio y Salir cuelgan de su hilo como las opciones
  del menú, y Continuar es la única placa.
- **Resultado**: "Menú" pasa a texto suelto junto a la placa de Revancha; las columnas de cada
  jugador y el acceso al Grimorio pierden la caja y quedan con un hilo del color del equipo.
- **Vestidor**: tu mago grande a la izquierda; a la derecha, sin cuadro, las pestañas como los
  modos del menú (hilo y nudo en la elegida), los ajustes como texto con su flecha y "Listo" como
  placa.

## Títulos dibujados

Los títulos de pantalla (Con amigos, Partida rápida, Grimorio, Pausa, Victoria, Derrota, Perfil,
Vestidor y Entrenamiento) son letra labrada de la familia del logo, con un hilo de la Trama que
pasa entre las letras y se anuda al final. Están en `public/titulos/` (WebP de 144 px de alto) y
los pone `ui/titleArt.ts`: el texto queda escondido en la página para lectores de pantalla y, si
la imagen no carga, vuelve la letra de siempre. "Empate" no tiene dibujo y se escribe con letra.
Para sumar un título: pedir la imagen con el mismo prompt (ver
`/mnt/project-files/identidad/prompts-grimorio-y-titulos.md` en el proyecto), recortarla al
borde de su brillo, bajarla a 144 px de alto y agregarla a `TITLE_ART`.

## El Grimorio, el libro de los nombres

El Grimorio no sigue la forma del menú: es el libro que el maestro abre en la Historia (escena 7),
donde los nombres se borran. Ocupa la pantalla abierto sobre la mesa (`public/grimorio/libro.webp`)
y lo pinta `src/grimoire-book.css`, que se carga después de `styles.css`.

- **Un libro, no una pantalla.** La hoja izquierda es la lista de nombres del elemento (Tu linaje,
  Básico, Dos elementos, Grandes hechizos; en combos, Reacciones, Seguidillas y Mis combos). La
  derecha es la página del que tocaste, escrita en la misma hoja: su tejido, el nombre, para qué
  sirve, qué hace, sus datos en una línea y la nota del maestro al margen. No hay fichas encima ni
  índice aparte: tocas un nombre y se lee al lado. Al abrir una pestaña, la página
  muestra lo nuevo, o si no lo primero de la lista.
- **Un compendio por elemento.** Cada cinta de elemento junta todo lo que existe de ese elemento,
  con un índice escrito arriba de la hoja (Idea · Linaje · Básico · Dos elementos · Grandes ·
  Estados · Reacciones). El índice queda fijo mientras la lista corre debajo y marca la parte en
  que vas; tocar una palabra lleva la lista a esa sección. **La idea**
  dice qué es el elemento, cómo se juega y cómo se le gana; cabe en la hoja a 844×390 y, si no
  cabe, la página se baja con el dedo (`* { touch-action: none }` lo bloqueaba). **Estados** lista lo que sus hechizos
  dejan en los rivales; cada página dice qué hace el estado, qué hechizos lo dejan (tocarlos abre
  su página; los que faltan solo se cuentan) y si otro elemento encima reacciona. **Reacciones**
  muestra las que tocan a este elemento, ya descubiertas; las demás se cuentan para no arruinar
  el descubrimiento; por eso la pestaña de Combos ya no las repite y guarda solo las Seguidillas
  y Mis combos. Los textos viven en `packages/content/src/compendium.ts`, con una prueba
  que revisa que cada estado exista en las reglas y que cada hechizo sea de su elemento.
- **Cómo responderle y cómo salir.** La página de cada hechizo dice cómo responderle cuando te
  lo lanzan (esquivar de lado, salir del círculo, desarmarlo con un elemento opuesto…) y qué
  estados deja; la de cada estado dice qué te deja hacer y cuáles de tus hechizos te sacan o te
  curan. Nada de eso se escribe a mano: el libro prueba cada hechizo con las reglas reales
  (`probeSpell` en el núcleo: un campo vacío, 2 s simulados, con el estado encima si se pide) y
  de lo que pasó elige la frase (`ui/grimoireAnswers.ts`, textos en `compendium.ts`). Si cambia
  un hechizo, el libro no miente.
- **Solo lo que sirve.** Cada renglón lleva el tejido, el nombre y, en una columna al margen
  derecho, para qué sirve. Lo nuevo lleva una estrella de lacre y su nombre se escribe al abrir.
  El total del libro, los conteos por grupo, la guía de la primera vez y el bolsillo como sección
  se quitaron. Lo que va en tu tríada se elige solo en la pestaña Tu tríada (la página de un
  hechizo ya no trae "A tu plan: Ataque · Defensa · Remate", que cargaba la explicación) y se
  marca en el renglón.
- **Tu tríada.** La primera cinta, de cuero rojo (`cinta-plan.webp`, la de combos teñida), con
  el marcador de tela. Arriba, Tríada 1 · Tríada 2 · Tríada 3 (el subrayado es la que llevas);
  abajo, "Tus tres casillas", sin nombres de rol. Tocar una escribe a la derecha todo lo tuyo,
  con un filtro por tipo, y "En lugar de Chispa" como título si ya tenía algo. En la página de
  la tríada, bajo su nombre, **"Tu estilo: …"**, y **"El libro lee tu tríada"**: hasta tres
  notas de una línea al margen, con una raya de la tinta de la cinta (casillas libres, lo que le
  falta a la tríada, dos que se cansan entre sí, una sinergia). Las que se arreglan llevan "›" y
  abren la casilla; "Tríada lista" va en verde y la sinergia que no descubriste, en cursiva y sin
  nombrarla. Debajo, **"El libro propone"** (o "El libro pregunta" tras probar algo): una nota
  con raya de lacre y dos palabras subrayadas para decidir. Mientras algo está a prueba, la nota
  va con raya punteada y en cursiva. Al final, "Lo que llevas": cada uno se toca para leerlo.
- **Marcadores de uso.** Por el borde izquierdo del libro asoman cinco cintas de tela teñida,
  metidas entre las hojas, con el signo de para qué sirve (Daño, Control, Cura, Apoyo,
  Movimiento), sin palabras. Hacen juego con las cintas de los elementos arriba. Tocar una la saca
  un poco más y filtra la lista: quedan juntos solo los hechizos que sirven para eso, en su grupo,
  y la página del primero se escribe a la derecha. Antes solo se apagaban los demás, y había que
  bajar buscando los encendidos. Se probaron un filtro con palabras y conteos (demasiado texto) y sellos al pie de la
  hoja (se leían como botones). Las cintas son pintadas (`uso-dano.webp`, `uso-control.webp`,
  `uso-cura.webp`, `uso-apoyo.webp`, `uso-movimiento.webp`): tela lisa con el corte en V a la
  izquierda, recortada de una lámina con fondo y guardada a 96 px de alto (se ven a 32). El signo
  va encima en SVG, no pintado, para que siga nítido y cambie con el resto de los íconos. Las que
  no sirven en esa pestaña se apagan; la elegida sale y se aclara.
- **Tinta de la hoja.** Todo lo escrito va en IM Fell English (OFL, en `public/fonts/`) y se
  multiplica con el pergamino (`mix-blend-mode: multiply`): la fibra y las manchas del papel se ven
  a través de las letras. Los signos van en el pigmento de su elemento mezclado con tinta, sin
  brillo. Al tocar un nombre, la página aparece de arriba abajo (solo
  opacidad y un desliz corto). Las acciones son palabras subrayadas, no botones. Se probó un
  filtro SVG de tinta corrida y recortes con clip-path: en iPhone se volvían a pintar en cada
  cuadro y la página quedaba a medio escribir.
- **Colores sobre papel.** Cada elemento y cada uso tiene su tinta más honda que el color de la
  interfaz (`PAPER_INK` en `ui/GrimoireBook.ts`, `--ink-intent` en el CSS): el celeste de Tormenta
  y el verde de Raíz se perdían en el pergamino. Los rótulos mezclan ese pigmento con tinta negra,
  y los signos de uso van con trazo grueso (el escudo de Apoyo casi no se veía).
- **Combos en tinta.** El renglón muestra el primer elemento de cada paso en chico; la página,
  cada paso en la tinta de su elemento con su nombre debajo ("Chispa", "Cualquiera de Umbra"),
  sin los brillos de la interfaz. Tocar un hechizo abre su página.
- **Lo que falta.** Se cuenta con un nombre borrado al lado (`nombres-borrados.webp`). En Dos
  elementos se ven los cinco tejidos: los que faltan muestran qué hace el segundo elemento, sin
  nombre.
- **Cintas y sellos.** Son los únicos objetos sobre el papel. Cada pestaña es una cinta que cuelga
  del borde (`cinta-*.webp`) con el sello de cera de su elemento (`sello-*.webp`); la de combos es
  dorada. La abierta baja un poco más y algo nuevo en otra cinta se marca con una gota de lacre.
- **Contraste.** El pergamino va desaturado y un poco más claro que la foto.
- **Lo que se probó antes.** Pasar hojas de lado (un título quedaba en una hoja y sus hechizos en
  la otra) y un índice con filtro y ficha encima (mucho texto, y la ficha flotaba sobre el libro).

## Entrada con título

La Historia se abre con su título labrado como portada: aparece grande al centro sobre un velo,
se escribe de izquierda a derecha con un destello y se desvanece antes de la primera escena
(`ui/titleEntrance.ts`). Las demás pantallas abren con su propia transición, sin portada. Pasa una
vez por visita, un toque la salta y con "reducir movimiento" no se muestra.

Elegir linaje, Entrenamiento, Tu respaldo y Agregar a inicio dejaron el marco: texto suelto sobre
un velo, columnas separadas por hilos y el nudo en lo elegido.
