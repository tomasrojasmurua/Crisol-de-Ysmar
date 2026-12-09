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

## Segunda vuelta: kit de piezas (espera los archivos de Tomás)

Los prompts están en los archivos del proyecto, `arena/prompts-arena.md`:

- **Kit de piezas de Meshy**: pilar roto, arco, brasero, muro, dos árboles, helechos y rocas.
  Reemplazan los cilindros y las pirámides. Una llamada de dibujo por tipo de pieza (instancias),
  textura a 512.

El mismo kit servirá para los escenarios del modo aventura que se está diseñando para la Historia.

## Vitrina de la arena

`apps/client/prueba-arena.html` (no entra al juego publicado) arma la escena con una partida de la
IA. Con `pnpm --filter @crisol/client dev` abierto, la página expone
`window.crisolArena.shot({ map, phase, view, quality })`: `map` es `plaza` o `jungla`; `phase` es
`hunt`, `convergence`, `final` o `sudden`; `view` es `jugador`, `lejos`, `alto` o `centro`. Dibuja
unos cuadros y devuelve las llamadas de dibujo y los triángulos del último. Así se revisa el
escenario con capturas a 844×390 sin jugar.
