# Un solo estilo para todo el juego

Revisión del 15 de diciembre de 2026, a pedido de Tomás: "que todo se sienta un solo juego". Los
modelos de la partida (el kit v2 de la arena, las bestias y los magos de Meshy) ya fijaron cómo se
ve Ysmar. Varias piezas hechas antes, sobre todo las ilustraciones de ChatGPT, vienen de otro
estilo y se notan al pasar del menú a la partida.

Capturas (en los archivos del proyecto, carpeta `estilo/`):

- `referencia-estilo.png`: el estilo al que hay que llegar (plaza, jungla, kit, bestias, mago).
- `auditoria-desentona.png`: las piezas que hoy desentonan, numeradas como la tabla de abajo.
- `magos-vs-arena.png`: los magos de hoy al lado del kit de la arena.

## El estilo de Ysmar, en seis reglas

1. **3D estilizado pintado a mano.** Formas gruesas y simples, cantos biselados y redondeados,
   pinceladas suaves. Nada fotográfico, nada de arrugas finas, poros ni ruido de detalle.
2. **Materiales de siempre:** piedra gris parda gastada, parches de musgo oliva, bronce viejo y
   oro apagado en los remates, madera oscura, tela mate.
3. **Luz de noche de luna:** sombras azul violeta frías y charcos de luz ámbar de braseros y
   faroles. Sombras suaves, nunca negro puro.
4. **La magia es lo único saturado:** naranja brasa, azul pálido tormenta, azul verdoso marea,
   verde raíz y violeta umbra. Todo lo demás, apagado.
5. **Siluetas que se leen de lejos**, vistas de tres cuartos desde arriba, como la cámara.
6. **Original:** nada que se parezca a otro juego o franquicia.

## Lo que ya calza (no se toca)

- Arena: kit v2, suelos pintados, relieve y luz horneada.
- Bestias 3D.
- Estelas, marcas y chispas de los hechizos (pintadas en tres tonos, se ven bien sobre el kit).
- Botones del HUD con los glifos de los elementos, minimapa y barras.
- Letras Alegreya SC y Alegreya, y las piezas de metal arcano de los cuadros (`marco`, `boton`,
  `separador`): el bronce viejo es el mismo de los remates del kit.

## Lo que desentona

| #   | Pieza                                                                              | Dónde                                    | Por qué choca                                                                                                                                                                                                               | Prioridad |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 0   | Los 12 magos de Meshy (Errante y las demás Ropas)                                  | Menú, Vestidor, Perfil, partida          | Cuerpo de proporción real, caras humanas detalladas, manos finas y ropa casi negra con desgarros finos. El kit es grueso y redondeado: se ven como de otro juego, sobre todo en el menú y el Vestidor, donde salen grandes. | Alta      |
| 1   | Fondos del menú (5 campamentos y sus telas)                                        | Menú, Perfil, Con amigos                 | Ilustración muy detallada, con brillos de neón y otra paleta. El mago 3D queda pegado encima, como recortado de otro juego.                                                                                                 | Alta      |
| 2   | Pantallas de carga (`plaza`, `jungla`, `arranque`)                                 | Antes de cada partida y al abrir         | Óleo oscuro y ruinoso: la plaza pintada no se parece a la plaza real que aparece dos segundos después.                                                                                                                      | Alta      |
| 3   | Historia: ~47 escenas, 12 retratos, 5 maestros, 5 caras, 4 objetos y 3 videos      | Historia, consejos del maestro           | Óleo en claroscuro casi realista: caras viejas con arrugas y poros, manos detalladas. Es otro juego.                                                                                                                        | Alta      |
| 4   | Grimorio: libro, cintas de las pestañas y cintas de uso                            | Grimorio                                 | Pergamino y tela casi fotográficos. Los sellos de los elementos están más cerca, pero con relieve fino.                                                                                                                     | Media     |
| 5   | Títulos (Perfil, Vestidor, Grimorio, Pausa, Victoria…) y el logo                   | Arriba de cada pantalla                  | Oro brillante y biselado tipo letrero; el logo es otro dibujo. Ninguno usa el bronce apagado del kit.                                                                                                                       | Media     |
| 6   | Ícono de la app                                                                    | Pantalla de inicio del celular, WhatsApp | Esferas de vidrio brillantes y rayos de neón: no se parece a nada de lo que se ve al entrar.                                                                                                                                | Media     |
| 7   | Invocaciones y Grandes invocaciones (árbol, gólem, glaciar, hongo, planta, tótem…) | Partida                                  | Hechas con figuras geométricas simples por código (cubos y conos de un color). Al lado del kit de Meshy se ven como de prueba.                                                                                              | Media     |
| 8   | Muñeco del entrenamiento, santuarios y llamas de los braseros de elementos         | Entrenamiento y partida                  | Mismo caso: figuras simples. Menos visibles que las invocaciones.                                                                                                                                                           | Baja      |

## Plan

El orden sigue lo que el jugador ve primero. Todo es arte: no cambia reglas, red ni Sala, así que
no sube `PROTOCOL_VERSION` y respeta el congelamiento de contenido de "Listo para los 5".

**Fase 0 · Los magos.** Van primero porque todo lo demás sale de ellos: el menú, el Vestidor y
los maestros de la Historia. Primero el Errante nuevo (hecho) y después las otras 11 Ropas sobre
su cuerpo. Se publican los 12 juntos: comparten esqueleto y animaciones. Proporciones de
unas 5,5 cabezas (cabeza, manos y pies más grandes), cara simple pintada, ropa de pliegues gruesos
en gris ceniza claro (el juego la tiñe). Mantener la A-pose para que `scripts/mago-3d.py` siga
funcionando igual (rig de Meshy en el Errante y las demás toman su esqueleto). Las bestias ya
calzan y no se tocan. Al cambiar el tamaño de la cabeza, revisar el encuadre del menú y del
Vestidor y que la silueta de los magos tapados (#269) siga bien.

**Fase 1 · La entrada (menú, carga y arranque).** 5 campamentos, sus telas recortadas, 2 cargas y
el arranque. Es lo primero que ven los amigos y lo que más choca con el mago 3D. Al cambiar cada
campamento hay que volver a medir las luces de `ui/camp/scenes.ts` y recortar las telas.
Mejor aún para la carga: en vez de pintarla, **sacar la imagen del juego mismo** con la vitrina
de la arena (`prueba-arena.html`, vista `alto`) y retocarla. Así es la plaza real, a costo cero.

**Fase 2 · Marca e interfaz.** Ícono, logo y los 10 títulos (un solo prompt de letras en bronce
viejo, para que todos salgan iguales), y el Grimorio (libro, 7 cintas de pestaña, 5 cintas de uso,
5 sellos).

**Fase 3 · Historia.** La más grande. Primero los personajes (retratos, maestros y caras), porque
fijan cómo se ven las escenas. Recomendado: **los maestros salen de sus modelos 3D**
(`ARCHETYPES` en `content/appearance.ts` ya los arma): se posan en el Vestidor, se fotografían y
ChatGPT solo pinta encima la luz y el fondo. Así el maestro de la Historia es el mismo que se ve en
la partida. Después las escenas, por acto (preludio, acto 1, acto 2, prólogo de Umbra), y al final
los 3 videos.

**Fase 4 · Partida.** Las invocaciones a Meshy, como las bestias (2.000 triángulos, sin
esqueleto, partes separadas para moverlas por código). Antes de cada una, medir llamadas de dibujo
en la vitrina: la fluidez en Android de gama media manda. Luego muñeco, santuarios y llamas.

## Cómo generar con ChatGPT

1. Abre un chat nuevo por pieza. **Adjunta `estilo/referencia-estilo.png`** (de los archivos del
   proyecto) en cada pedido: es lo que más ayuda a que ChatGPT copie el estilo.
2. Pega la **guía de estilo** y después el prompt de la pieza, en el mismo mensaje.
3. Genera 2 o 3 versiones y elige la que más se parezca a la referencia, no la más espectacular.
   Si sale con mucho detalle, pide: `Simpler: bigger shapes, fewer details, softer brush strokes.`
4. Tráela con el nombre que dice el prompt.

### Guía de estilo (va antes de cada prompt)

```text
Use the attached image only as the art style reference: match its hand-painted stylized 3D look, its chunky simplified shapes with soft beveled edges, its broad soft brush strokes, its muted palette (weathered grey-brown stone, olive-green moss patches, old bronze and dull gold trim, dark wood, matte cloth) and its level of detail. Lighting: night under a cool blue-violet moon, with warm amber pools of light from braziers and lanterns, soft shadows, never pure black. The only saturated colors are the five elemental magics: ember orange, pale storm blue, tide teal-blue, root green and shadow violet. No photorealism, no fine wrinkles or pores, no noisy detail, no neon glow. Original world, not based on any existing game or franchise. No text, no logos, no UI, no frames.
```

### Fase 0 · Los magos

**El Errante ya está hecho** (`estilo/magos-nuevos/01-errante-frente.png` y su modelo de Meshy con
Rig). Fija el estilo y el cuerpo de todos los demás. Lo que aprendimos con Micelio:

- ChatGPT cambia el cuerpo sin avisar (al acortar las mangas, Micelio quedó 25 cm más bajo). Por
  eso cada pedido lleva la **plantilla del cuerpo** (`estilo/plantilla-cuerpo.png`: el Errante en
  gris, de frente) y se revisa **antes** de gastar créditos en Meshy.
- Las mangas anchas o en punta se estiran como velas al alzar los brazos: **mangas como las del
  Errante o más cortas, y nada que cuelgue de los brazos**.
- La cabeza puede ser más grande o alta (sombrero, cresta, antenas): el script la deja rígida.

**Paso a paso, un chat nuevo por personaje:**

1. Adjunta, en este orden: `estilo/referencia-personajes.jpg`, `estilo/plantilla-cuerpo.png`,
   `estilo/magos-nuevos/01-errante-frente.png` y la foto de hoy del personaje
   (`estilo/magos-hoy/NN-nombre-frente.jpg`).
2. Pega el **bloque base** y, en el mismo mensaje, la línea de **identidad** del personaje.
3. Manda la imagen que salga al hilo **antes de ir a Meshy**. La pongo sobre la plantilla
   (`scripts/mago-chequeo.py`, gratis) y digo "a Meshy" o qué corregir.
4. Meshy: Smart Topology, Tris 4000, Textura 2K, A-Pose, Privado, **sin Rig**. Descarga el GLB.
5. Lo preparo con `scripts/mago-3d.py --esqueleto` (el Errante nuevo) y `--alto` (el que da el
   chequeo con la imagen aprobada) y lo pruebo con las 9 animaciones antes de darlo por bueno.
   Meshy abre los brazos a su propia A-pose y a veces achica el cuerpo: por eso el tamaño sale
   del alto de la imagen y el script gira los brazos del esqueleto hasta las manos del modelo.

**Bloque base** (igual para todos):

```text
I'm attaching four images. Image 1: art style reference. Image 2: a grey body template, the exact body, height, proportions and A-pose that every character must have. Image 3: a finished character in the final style and level of stylization. Image 4: the character to redesign.

Redesign the character of image 4 in the style of images 1 and 3, dressed over the exact body of image 2: same height from the feet to the shoulders, same shoulder width, same arm length, same hand size, same A-pose angle and the feet in the same place. Only the head may be bigger or taller; hats, crests and antennae go above the head. Keep his identity: the details listed below.

Rules: sleeves no longer and no wider than those of image 3, nothing hanging from the arms; hands open, empty and separated from the body; robe hem and sleeve ends clean and solid, not torn, frayed or ragged, no loose strips or tatters; nothing below the knees except the robe and the boots; belt items small and tight to the body; no tail, no wings, no cape. Robe in light desaturated ash grey; skin, leather, fur and accessories in their own colors. Smooth hand-painted shading, not faceted, not low-poly. Front view with the same framing as image 2, plain white background, no text.
```

**Identidad** (pegar debajo del bloque base):

- **02 · Pieles de chamán:** `Keep: young man with messy brown hair and a stern face, a thick fur mantle over both shoulders (short, not below the chest), cloth wraps on the forearms, a knotted rope belt with a small bone charm.`
- **03 · Lagarto de las ciénagas:** `Keep: lizard head with a short blunt snout, olive-green mottled scales, a low crest of small spines, a belt of knotted reeds with a small clay gourd, wrapped shins and bare clawed feet.`
- **04 · Polilla de la vela:** `Keep: moth head with soft pale pink fuzz, two feathery antennae and big dark eyes, pink-tipped clawed hands, a leather bandolier with small glass jars, faint reddish stains on the robe.`
- **05 · Elfa del ocaso:** `Keep: elf woman with long straight pale hair, pointed ears and pale skin, a front panel embroidered with a climbing vine, a crescent moon belt buckle, dark wraps on the wrists.`
- **06 · El que sueña bajo el agua:** `Keep: head of a deep-sea creature with a smooth dark teal dome and short tentacles over the mouth, dark clawed hands, a robe stained dark green like seaweed with a pale shell trim at the hem, a small glass lantern tight on the belt.`
- **07 · Profeta del signo pálido:** `Keep: a deep hood over a pale smooth mask with a spiral symbol, a short layered ochre scarf over the shoulders (not below the chest), scroll cases tight on the belt, long thin pale fingers.`
- **08 · Hijo de la estrella caída:** `Keep: smooth grey-violet skin, large dark almond eyes, a small glowing violet star mark on the forehead, a robe embroidered with thin constellation lines and a star on the chest, a small violet crystal on the belt.`
- **09 · Micelio:** `Keep: a big red mushroom cap with pale spots, pale gills under the cap, small black bead eyes on a pale stem face, moss on the shoulders, little spotted cloth sacks and a leather pouch on the belt, a mushroom emblem on the front panel.`
- **10 · Sapo alquimista:** `Keep: wide toad head with heavy-lidded eyes and brass goggles pushed up on top, a short scarf, a leather bandolier with small colored potion vials, a round glass flask tight on the belt, a leather pouch.`
- **11 · Aprendiz de las brasas:** `Keep: a deep hood with the face lost in darkness and two small glowing ember eyes, two crossed leather straps on the chest, a leather pouch, dark leather gloves.`
- **12 · Vidente del farol:** `Keep: pale moth-like head with two short feathery antennae and big dark eyes, a cream ruff around the neck, a small lantern tight on the hip, wrapped shins.`

Si una imagen sale con el cuerpo distinto, en el mismo chat:
`Keep everything, but match the body of image 2 exactly: feet, shoulders and hands at the same height.`
Si sale facetada o muy realista: `Match the level of stylization of image 3 exactly.`

### Fase 1 · Campamentos del menú

Formato horizontal 16:9. Tráelos como `brasa.png`, `tormenta.png`, `marea.png`, `raiz.png`,
`umbra.png`. Pega antes este bloque común y luego el del Linaje:

```text
Wide landscape background for the main menu of a mobile game, seen from slightly above like a game camera, in the same stylized 3D world as the reference. In the far distance on the horizon, the Crucible: a colossal round arena of chunky grey-brown stone with bronze trim, with five thin threads of elemental light rising from it. The camp sits in the foreground on the left and right edges. The center of the image must be calm, simple and darker, because a logo and menu buttons go on top; leave the lower-left quarter open ground, because a 3D character stands there. Keep everything important away from the top and bottom edges: the image will be cropped to 16:9. No characters.
```

- **Brasa · Cenizal:** `A war camp of a volcanic people on a black basalt plateau: chunky iron braziers with glowing embers, a big anvil, tents of soot-stained red leather with rounded shapes, banners with a simple flame sigil, a faraway river of lava. Warm orange light against charcoal stone.`
- **Tormenta · Velgar:** `A camp of a mountain people on a windswept granite ledge: light tents tied with thick ropes, long cloth ribbons, wind chimes, wooden poles with copper lightning rods, a storm with soft pale-blue lightning in the clouds. Cold white and pale blue light.`
- **Marea · Hondamar:** `A camp of a sea people on a frozen shore: a chunky wooden pier with ice, small boats stuck in the ice, candles in glass jars, rounded stone stelae with carved marks, a calm dark sea with low mist. Teal and deep blue light.`
- **Raíz · Anvel:** `A camp of a forest people among huge trees with chunky roots like the reference trees: tents woven from branches and moss, lanterns made of glowing seeds, big ferns and mushrooms, a communal fire. Soft green and warm amber light.`
- **Umbra · Ossel:** `A hidden camp at the edge of a ravine: dark hooded tents with rounded shapes, torn black cloth veils on poles, chunky stone stairs going down into violet mist, a few small violet lights in the dark. Mostly cool violet shadow, a few warm lantern pools.`

Telas recortadas (Tormenta y Umbra), fondo transparente:

```text
Only the cloth, isolated on a transparent background: [two long torn ribbons, one dark blue and one off-white / a torn violet-black veil], in the same hand-painted stylized look, simple folds, soft broad brush strokes, no fine fabric texture.
```

### Fase 1 · Pantallas de carga y arranque

Primero probamos sacarlas del juego (vitrina de la arena). Si no convencen, con ChatGPT, formato
horizontal, adjuntando también una captura de la vitrina (`plaza` o `jungla`, vista `alto`):

```text
Wide landscape loading-screen background, painted over the second attached image (a screenshot of the real arena) and keeping its layout, in the style of the first attached image. Make it more atmospheric: soft moonlight, low mist, warm brazier light, a slightly blurred foreground. The center must stay calm and darker for a title and names on top; keep the bottom fifth dark. No characters.
```

`arranque.png` (tiene que pesar menos de 50 KB, así que muy simple):

```text
Almost empty dark background: far away on a low horizon, the chunky round silhouette of the Crucible in grey-brown stone with tiny bronze highlights, five thin threads of elemental light rising and fading into a deep blue-violet night sky. Huge empty area in the center and top for a logo. Very low detail.
```

### Fase 2 · Ícono, logo y títulos

Ícono (`icono.png`, cuadrado 1024):

```text
Square app icon. In the center, a chunky round stone medallion in weathered grey-brown stone with an old bronze rim, carved with a five-pointed knot; five small rounded gems around it in ember orange, pale storm blue, tide teal-blue, root green and shadow violet, glowing softly. Simple, bold, readable at small size, deep blue-violet background with a soft vignette. Same hand-painted stylized 3D look as the reference.
```

Títulos (uno por pantalla, mismo chat para que salgan iguales; fondo transparente):

```text
A game screen title that reads exactly "[PALABRA]", in elegant Roman capital letters like the Cinzel typeface, made of old bronze with a dull gold top edge, chunky and slightly beveled, hand-painted stylized like the bronze trims in the reference. Soft, not shiny; no glow, no sparkles, no chrome. Wide image, transparent background.
```

Palabras: CRISOL DE YSMAR (logo, en dos líneas), PERFIL, VESTIDOR, GRIMORIO, HISTORIA,
ENTRENAMIENTO, PAUSA, PARTIDA RÁPIDA, CON AMIGOS, VICTORIA, DERROTA. Revisa letra por letra: si
una sale mal escrita, pide solo esa otra vez.

### Fase 2 · Grimorio

```text
An open old book seen from straight above, flat and front-facing, filling the image: thick soft pages in warm parchment, a dark leather cover with old bronze corner caps. Hand-painted stylized like the reference: big simple shapes, soft brush strokes, no fine paper fibers, no realistic stains. Blank pages, no writing. Wide image.
```

Cintas (una por color: brasa, tormenta, marea, raíz, umbra, dorado para combos, rojo para plan),
fondo transparente:

```text
A single vertical cloth bookmark ribbon hanging down with a forked end, [color] cloth with a thin old bronze clasp at the top, hand-painted stylized, simple folds, no fine fabric texture. Tall narrow image, transparent background.
```

### Fase 3 · Historia

Maestros: en vez de pintarlos de cero, saco una foto de cada uno con su modelo 3D y tú la adjuntas
junto a la referencia:

```text
Paint over the second attached image (a 3D render of this character) to make a portrait for a story scene, keeping the character's face, clothes and colors exactly. Add a warm candle-lit background in the same hand-painted stylized 3D look as the first attached image: soft brush strokes, chunky shapes, no realistic wrinkles. Upper body, three-quarter view. Portrait format.
```

Escenas: mismo bloque de guía de estilo, con la descripción de cada escena que ya está en
`docs/lore.md` y en el guion de cada acto. Para que los personajes no cambien de una escena a
otra, adjunta también el retrato nuevo del personaje que aparece.

### Fase 4 · Invocaciones para Meshy

Mismo proceso que las bestias (`graficos/bestias-3d/prompts-bestias.md` en los archivos del
proyecto): diseño en ChatGPT con la referencia, luego el bloque "Para Meshy" (pose neutra, fondo
blanco) y Meshy con Smart Topology, 2.000 triángulos, textura 2K, sin esqueleto. Orden según cuánto
se ven: Guardián de musgo, Árbol ancestral, Gólem de magma, Glaciar vivo, Planta carnívora, Hongo
gigante, Pararrayos, Muñeco vudú, Centinela; después muñeco del entrenamiento y santuario.
