/**
 * Consejos de la pantalla de carga antes de cada partida. Una línea cada uno, en la voz del
 * juego (ver docs/lore.md, "Tono"): cortos, útiles y sin números, que cambian con el balance.
 * Los que dicen `jungle` solo salen en el mapa grande: en la plaza del 1v1 no hay bestias ni
 * santuarios.
 */
export interface LoadingTip {
  readonly text: string;
  /** Solo en la jungla (los mapas de equipos y de todos contra todos). */
  readonly jungle?: true;
}

export const LOADING_TIPS: readonly LoadingTip[] = [
  { text: 'El orden importa: Brasa y Tormenta no es lo mismo que Tormenta y Brasa.' },
  { text: 'Tu rival ve lo que tejes. Tú también ves lo suyo: léelo antes de que lo suelte.' },
  {
    text: 'Cada elemento descansa un rato después de usarlo. Alterna y nunca te quedas sin magia.',
  },
  { text: 'Toca a un rival para entrar en duelo: la cámara lo mantiene al frente.' },
  { text: 'Mantén ✦ y arrastra para elegir dónde cae un hechizo de suelo.' },
  { text: '✕ deshace lo que estás tejiendo. Equivocarse a tiempo también es técnica.' },
  { text: 'Un hechizo tuyo de elemento opuesto desarma el proyectil que viene hacia ti.' },
  { text: 'Los vecinos del pentágono combinan; los opuestos chocan.' },
  { text: 'El Meteoro no se desarma: se esquiva. Mira el aviso en el suelo y sal de ahí.' },
  {
    text: 'Desde la Convergencia la zona se cierra. Pelear en el borde es pelear contra el Crisol.',
  },
  { text: 'En la muerte súbita la zona quema cada vez más: no esperes a que el otro caiga solo.' },
  { text: 'Entre rondas eliges un Glifo. Si perdiste la ronda, eliges entre uno más.' },
  { text: 'Tu Afinidad descansa más rápido; sus dos opuestos, más lento.' },
  { text: 'Bajo tu vida va tu Tríada: tres recetas a la vista para no tener que recordarlas.' },
  { text: 'El Presagio cambia la partida para todos por igual: lo ves arriba, bajo la ronda.' },
  { text: 'El Grimorio guarda cada hechizo que descubres. Probarlos ahí no cuesta nada.' },
  {
    text: 'Las bestias dejan Esencia: tu magia de su elemento pega más fuerte esa ronda.',
    jungle: true,
  },
  { text: 'Los santuarios aparecen en la Convergencia: curan y refuerzan tu magia.', jungle: true },
  {
    text: 'Entre los árboles de la jungla nadie te ve el nombre. Úsalo para emboscar.',
    jungle: true,
  },
];

/** Los consejos que sirven en ese mapa. */
export function tipsFor(jungle: boolean): readonly LoadingTip[] {
  return jungle ? LOADING_TIPS : LOADING_TIPS.filter((tip) => !tip.jungle);
}
