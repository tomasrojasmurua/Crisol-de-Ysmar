# La arena profesional (Fase A)

Meta: que la partida se vea a la altura del menú y de las pantallas de carga, sin tocar reglas, red
ni Sala. Se hace en dos vueltas.

## Primera vuelta: luz y vida (hecha, solo código)

- **Ánimo por fase** (`render/arena/mood.ts`): el cielo, la luz del cielo y del suelo, la luna, la
  niebla y el tinte de las sombras cambian con la fase de la ronda. Caza: noche fría bajo la luna.
  Convergencia: la Trama tiñe todo de violeta. Duelo final: más oscuro. Muerte súbita: el Crisol
  arde (medios tonos más cálidos, cielo granate). El paso dura unos segundos y no recompila nada.
  En el entrenamiento siempre es de noche fría.
- **Contraluz**: una luz fría rasante del lado opuesto a la cámara despega a los magos del fondo.
  Siempre encendida (apagarla recompilaría sombreadores); en el Vestidor queda en 0.
- **Luciérnagas y motas** (`Motes.ts`): luciérnagas entre los árboles y motas violeta sobre la
  plaza. Se mueven en la tarjeta gráfica; una sola llamada de dibujo.
- **Escalones de piedra** en el borde de la plaza, donde las losas dan paso a la tierra.

Costo medido en la vitrina (Chrome sin pantalla, calidad Alta): unas 3 llamadas de dibujo más por
cuadro y unos 2.600 triángulos más.

**Lo que no se hace, y por qué:** la cámara de la partida mira hacia abajo, así que el cielo y el
horizonte casi no aparecen. Se probaron cinco hilos de luz subiendo del centro del Crisol (PR #265)
y se quitaron porque en una partida real no se veían; tampoco se hará el telón pintado de 360°. El
esfuerzo va a lo que la cámara muestra: el suelo, las piezas y la luz. Si un día el modo aventura
de la Historia tiene una cámara más baja, se puede retomar (el código está en el historial de git).

## Segunda vuelta: kit de piezas de Meshy (hecha)

Los diseños y los prompts están en los archivos del proyecto (`arena/`). Las 11 piezas viven en
`apps/client/src/assets/arena/` y se preparan con `scripts/pieza-3d.py` (ver su encabezado; usa
Pillow, numpy y `fast-simplification`):

- **Plaza**: arcos y pilares rotos alternados, braseros y un muro bajo armado con tres modelos
  (`muro`, `muro-b`, `muro-c`) elegidos por posición, girados y teñidos para que no se repitan.
- **Jungla**: dos árboles (`arbol-jungla`, `arbol-torcido`), dos rocas, el pilar roto para las
  ruinas y 60 arbustos fuera de los caminos. De los árboles se usa solo el tronco de Meshy (más
  angosto); la copa es propia, unas masas redondeadas con un degradé de verdes. La de Meshy era
  una lámina plana y muy ancha que, repetida, llenaba la pantalla.
- Cada pieza es un `InstancedMesh` (una llamada por tipo). Los árboles van en 4 tajadas para que
  la cámara descarte las que no ve. Material Lambert, textura 512, nace con un mapa de 1×1 para
  que el shader ya esté compilado al llegar el modelo; las primitivas de antes quedan como
  respaldo hasta que carga.
- Costo medido en la vitrina (jungla, vista de jugador): Alta 199 llamadas y 149k triángulos
  (antes 182 y 53k); Liviana 157 y 132k (antes 142 y 57k). Plaza: 57 llamadas y 62k.
  Si un celular sufre, lo primero es bajar `tris` en `PIEZAS` o las masas de las copas.

## Vitrina de la arena

`apps/client/prueba-arena.html` (no entra al juego publicado) arma la escena con una partida de la
IA. Con `pnpm --filter @crisol/client dev` abierto, la página expone
`window.crisolArena.shot({ map, phase, view, quality })`: `map` es `plaza` o `jungla`; `phase` es
`hunt`, `convergence`, `final` o `sudden`; `view` es `jugador`, `lejos`, `alto` o `centro`. Dibuja
unos cuadros y devuelve las llamadas de dibujo y los triángulos del último. Así se revisa el
escenario con capturas a 844×390 sin jugar.

## Suelos pintados

La tierra de la jungla, el musgo, las losas de los senderos y el detalle de la piedra de la plaza son imágenes pintadas en el
estilo del kit (prompts en `arena/prompts-arena.md`, "Los suelos"). `scripts/suelo.py` las deja sin
costuras, a 1024 y en WebP, y ajusta su brillo; la piedra queda en gris medio porque se multiplica
sobre las losas dibujadas en código, que van en el gris pardo cálido de los modelos.

Los senderos no son mallas: `paintGround` los pinta en el sombreado del suelo con borde irregular,
sombra en el canto y labio de musgo, y adentro pone `sendero.webp` (una baldosa cada 4,5 m).

## Relieve y luz horneada (arena v2, noche)

Primer paso de la ficha de nivel aprobada ("La arena del Crisol", noche de luna). Un solo mapa de
alturas lo usan Blender y el juego:

- `scripts/arena-mapa.ts` escribe el mapa de la jungla en JSON y `scripts/arena-relieve.py` arma
  `assets/suelos/relieve.png` (512 px, 112 × 112 m). La regla: el juego calcula todo sobre un
  plano, así que **donde se camina el suelo solo baja unos centímetros** (senderos −6 cm, vaguadas
  −3 cm) y los magos, las bestias y las marcas no se hunden ni flotan. El relieve fuerte va donde
  nadie pisa: montículos bajo árboles (0,45 m), rocas y ruinas, y cerros de 1,5 a 5 m detrás del
  muro. La plaza y los campamentos quedan planos.
- `terrain.ts` arma la malla del suelo: celdas de 2,5 m en el cuadrado con relieve y celdas grandes
  afuera (unos 4 mil triángulos más que el plano, y la misma llamada de dibujo).
- `scripts/arena-maqueta.py` hornea en Cycles las sombras suaves de árboles y ruinas y los charcos
  de los braseros (sin la luna: esa sigue viva en el juego) y `scripts/arena-luz.py` la normaliza a
  `assets/suelos/luz.webp` (1024 px, 37 KB). El suelo y la plaza la multiplican en el sombreado,
  un poco más marcada (×1,7) porque de noche la diferencia se perdía.
- Solo en la jungla: el 1v1 y las zonas de la aventura quedan planos y sin luz horneada, sin
  recompilar nada. La red no cambia.

Medido en la vitrina (jungla, vista del jugador, Alta): 197 llamadas igual que antes y 150,7 mil
triángulos (eran 146,7). Descarga: +220 KB.

## Kit v2, parte 1: árboles, helechos y hojarasca

Los diseños y modelos del kit v2 están en los archivos del proyecto (`arena/v2/conceptos` y
`arena/v2/glb`); la maqueta los prueba con `KIT2=<carpeta de los GLB> python arena-maqueta.py`.

- **Árboles** (`arbol-jungla-2`, `arbol-torcido-2`): ahora con la copa de Meshy (racimos de hojas,
  ya no una lámina), un 25% más chica que en el modelo para que se vea el suelo entre los árboles.
  El retorcido, que trae su losa, va solo alrededor de la plaza; en la jungla, el grande.
- **Helechos** (`helechos`) reemplazan al arbusto.
- Simplificados a unos 300 triángulos por árbol y 120 por mata, con **un color liso por cara**
  (`"plano"` en `scripts/pieza-3d.py`): al simplificar tanto, las esquinas de un triángulo caían en
  islas distintas de la textura de Meshy y salían rayas. Con caras planas queda como el resto de la
  jungla y la textura baja a 5 KB.
- **Hojarasca** (`suelos/hojarasca.webp`) bajo los árboles: cuánta hay va en el azul de
  `relieve.png` (de `arena-relieve.py`), y el suelo la mezcla sobre la tierra antes de los senderos.
  Solo en la jungla.

Medido en la vitrina (jungla, vista del jugador, Alta): 197 llamadas y 150,5 mil triángulos, igual
que antes.

## Kit v2, parte 2: plaza y faroles

- **Plaza pintada** (`suelos/plaza.webp`, una sola imagen redonda): `paintPlaza` pone la imagen
  entera en el centro (9 m de radio) y afuera dos bandas que repiten su anillo exterior alrededor
  del centro (1 y 2 vueltas), así las losas quedan de ~1,5 m y del mismo dibujo hasta el borde.
  Reemplaza a las losas dibujadas en un lienzo de 2048 al arrancar (`createFloorTexture`) y al
  detalle de piedra encima.
- **Faroles** (`farol`, 500 triángulos) en las 6 ruinas chicas de la plaza, mirando al centro; las
  de afuera siguen con el pilar roto. Mismos triángulos que antes (6 pilares de 500).

## Kit v2, parte 3: borde y campamentos

- **Muralla caída** (`muralla`, 260 triángulos) entra en la mezcla de tramos del muro.
- **Acantilados** (`acantilado`, 180 triángulos, 24 en una sola malla) en los cerros detrás del
  muro, mirando al centro; se apoyan en el relieve apenas baja (`terrainHeights`). Solo en la
  jungla, donde reemplazan a las siluetas de ruinas lejanas (que siguen en el 1v1).
- **Altar** (`altar`, 160 triángulos) al centro de cada campamento, aplastado a un estrado de
  12 cm para que las bestias no se hundan, y **ofrendas** (`ofrendas`, 250) justo afuera del
  círculo, entre dos piedras.
- Para compensar, la jungla lleva 45 matas de helechos (eran 60).

Medido en la vitrina (jungla, vista del jugador, Alta): 202 llamadas (eran 197) y 157,7 mil
triángulos (eran 150,5). En Liviana, 158 llamadas (eran 154).

## Piezas horneadas (kit v2)

Las piezas del kit v2 (salvo los helechos) ya no se simplifican con `pieza-3d.py`. Ahora se
hornean con `scripts/pieza-horneada.py` (Blender como módulo, `pip install bpy`): se arma una
malla liviana nueva con sus propias coordenadas de textura y se le hornea encima, desde el modelo
de Meshy, el color, la sombra de contacto (multiplicada en el color) y un mapa normal. Con los
mismos ~300 triángulos se ve casi como en la maqueta. Las copas de los árboles se funden antes en
una masa cerrada (vóxeles), porque son cientos de hojas sueltas, y las hojas vuelven en la
textura y el relieve.

`propMesh` les pone el mapa normal a las piezas de `BAKED` (`props.ts`); el material nace con uno
plano para no recompilar.

Medido en la vitrina (jungla, vista del jugador, Alta): 202 llamadas (igual) y 167,7 mil
triángulos (eran 157,7: los árboles pasan de 300 a 380). Cada pieza pesa ~100 KB (era ~50).

## Luz final: exposición y gradación

Para acercar el juego a la maqueta de Blender sin dibujar nada más, solo se movieron números de
la luz y del pase final (`GRADE` en `postprocessing.ts`), que ya existían:

- Exposición 1,3 → 1,7 (ACES; AgX se probó y quedaba gris).
- Luna 2,4 → 3,4 y luz del cielo 1,7 → 1,0: más luz que dibuja forma y sombra, menos luz plana.
- Ánimos: la luna de la Caza es casi blanca y las sombras tiran menos a violeta; la Convergencia
  y el Duelo final conservan su violeta, pero más suave.
- Gradación: lo iluminado se calienta hacia el dorado, +15 % de saturación, contraste 1,08 y
  viñeta más suave (0,62).

Costo: cero. Mismas llamadas (202 en Alta, ~160 en Liviana) y mismos triángulos; el pase final
ya corría y solo cambian sus cuentas.

## Ver al mago bajo los árboles

Antes, lo que tapaba al jugador se tramaba con puntos al azar (82 % fuera) en una franja de
mundo alrededor de la línea cámara–jugador: se veía como estática y el mago quedaba detrás de un
velo. Ahora se abre un círculo limpio en la pantalla alrededor del mago (mismo tamaño esté cerca
o lejos el árbol), solo con lo que está delante de él: adentro no queda nada y el borde se trama
con un patrón ordenado de 4×4. Las sombras no cambian. Costo: cero (mismo sombreador, unas
cuentas más por vértice). Para revisarlo: vista `bajo-arbol` en `prueba-arena.html`.

## Fuego de braseros y faroles

Las llamas de los braseros eran diez sprites redondos (diez llamadas) que se leían como bolas de
luz. Ahora `fireLight.ts` dibuja todos los fuegos de una vez: cada uno es una llama hecha con
ruido que sube (lenguas en la punta, centro más claro abajo, color del elemento en el borde),
más un halo suave. Los faroles del kit v2 se encienden igual: una llamita cálida en la cámara
de piedra, su halo y un charco de luz en las losas. Ninguna luz real nueva: las dos luces de
brasero siguen siendo las únicas.

Medido (jungla, vista del jugador, Alta): 196 llamadas (eran 204) y los mismos triángulos.
