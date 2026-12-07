# Pantallas de carga: fondos ilustrados

Antes de cada partida sale una pantalla con el lugar, quiénes pelean, el Presagio y un consejo
(ver `apps/client/src/ui/MatchLoading.ts`). Lleva de fondo una ilustración del mapa
(`apps/client/public/carga/plaza.webp` y `jungla.webp`), y la pantalla de arranque al abrir el
juego lleva `arranque.webp` (5 KB, para que salga al instante). Las generó Tomás con ChatGPT el 7
de diciembre de 2026 con los prompts de abajo.

## Cómo generarlas

1. En ChatGPT, pide la imagen **en formato horizontal (apaisado)**. Pega primero la guía de estilo
   y después el prompt, en el mismo mensaje. Si puedes, adjunta `03-crisol-afuera.png` y agrega
   `Match the painting style, palette and lighting of the attached image.`
2. Genera 2 o 3 versiones y quédate con la que tenga **el centro más tranquilo y oscuro**: encima
   van el nombre del lugar, los nombres de los magos y el consejo abajo.
3. Tráelas como `plaza.png` y `jungla.png` (y `arranque.png` si la haces). Las recorto a 16:9, las
   paso a `.webp` de unos 120 KB y las dejo en `apps/client/public/carga/`.

Todo debe ser original: si aparece algo que se parezca a otro juego (un logo, un símbolo conocido,
un personaje), descártala.

## Guía de estilo (va antes de cada prompt)

```text
Wide landscape background illustration for the loading screen of a mobile dark fantasy game. Stylized painterly dark fantasy, like a moody oil painting with visible brushwork; muted desaturated colors (stone, ash, fog), dramatic low-key lighting at night; the only intense colors are magical lights. The center of the image must be calm, dark and low in detail, because a title, player names and a line of text will be placed on top of it; put the interesting details along the top horizon and the left and right edges, and keep the bottom fifth dark. No characters, no creatures in the foreground, no text, no logos, no UI, no frames. Original world, not based on any existing game or franchise.
```

## Prompts

**1. La plaza del Crisol** (`plaza.png`, duelos 1 contra 1)

```text
Inside the Crucible: a vast circular arena of ancient cracked flagstones laid in concentric rings, seen from a high three-quarter view. Broken stone pillars and ruined arches ring the edge, with ten iron braziers burning low around the border. Faint glowing runes are carved into the floor in a wide circle. High above, five thin threads of colored light (ember orange, storm blue, tide teal, root green, shadow violet) descend from a stormy night sky and meet over the far edge of the arena. Thin mist on the stones, deep shadows in the middle.
```

**2. La jungla del Crisol** (`jungla.png`, equipos y todos contra todos)

```text
The overgrown jungle that surrounds the Crucible, at night. Colossal dark trees with enormous roots, hanging vines and giant ferns frame the left and right edges. Between them, a dim clearing with mossy ruined stone paths and a few fallen pillars swallowed by roots. In the distance, through gaps in the canopy, the ruined circular walls of the Crucible rise against the sky, with five thin threads of colored light (ember orange, storm blue, tide teal, root green, shadow violet) going up from its center. Fireflies like tiny embers, low fog between the trunks, faint cold moonlight.
```

**3. Opcional: el arranque** (`arranque.png`, detrás del logo al abrir el juego)

Solo si queda muy liviana (menos de 50 KB): esa pantalla tiene que salir al instante.

```text
An almost black, very simple background: the silhouette of the ruined circular walls of the Crucible far away on a dark horizon, seen from below, with five thin threads of colored light (ember orange, storm blue, tide teal, root green, shadow violet) rising from it and fading into a starless night sky. Huge empty dark area in the center and top for a logo. Extremely low detail, soft and quiet, mostly deep violet-black.
```
