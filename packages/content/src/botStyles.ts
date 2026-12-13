import { type BotStyle, type ElementId, SPELL_IDS, SPELL_WEAVES, type SpellId } from '@crisol/core';
import { SPELL_INTENTS, type SpellIntent } from './intents';

/**
 * Los estilos de juego de la IA. Cada mago de la IA elige uno al empezar la partida y le da más
 * gusto por sus hechizos: así un Duelista a veces juega de fuego y otras de sombra, y las
 * pruebas de balance ven mucho más que los mismos cinco hechizos. Sigue eligiendo según la
 * situación (y probando antes en Duelista y Maestro): el estilo solo inclina la balanza.
 */
interface StyleRecipe {
  readonly name: string;
  /** Su elemento: los hechizos que empiezan con él pesan `LEAD`, y los que lo llevan, `TOUCH`. */
  readonly element?: ElementId;
  /** Lo que más le gusta hacer, con cuánto más lo prefiere. */
  readonly intents?: Readonly<Partial<Record<SpellIntent, number>>>;
  /** Los Grandes hechizos (tres elementos), con cuánto más los prefiere. */
  readonly great?: number;
}

/** Un hechizo que empieza con el elemento del estilo. */
const LEAD = 1.8;
/** Un hechizo que lo lleva en otro lugar. */
const TOUCH = 1.3;

const RECIPES: readonly StyleRecipe[] = [
  { name: 'Incendiario', element: 'brasa', intents: { damage: 1.3 } },
  { name: 'Veloz', element: 'tormenta', intents: { movement: 1.4 } },
  { name: 'Mareante', element: 'marea', intents: { control: 1.3 } },
  { name: 'Arraigado', element: 'raiz', intents: { heal: 1.3, support: 1.3 } },
  { name: 'Sombrío', element: 'umbra', intents: { control: 1.3 } },
  { name: 'Arcano', great: 1.8 },
  { name: 'Guardián', intents: { support: 1.8, heal: 1.5 } },
  { name: 'Cazador', intents: { damage: 1.5, control: 1.3 } },
];

function build(recipe: StyleRecipe): BotStyle {
  const likes: Partial<Record<SpellId, number>> = {};
  for (const id of SPELL_IDS) {
    const weave = SPELL_WEAVES[id];
    let like = recipe.intents?.[SPELL_INTENTS[id]] ?? 1;
    if (recipe.element && weave[0] === recipe.element) like *= LEAD;
    else if (recipe.element && weave.includes(recipe.element)) like *= TOUCH;
    if (recipe.great && weave.length === 3) like *= recipe.great;
    if (like !== 1) likes[id] = Math.round(like * 100) / 100;
  }
  return { name: recipe.name, likes };
}

export const BOT_STYLES: readonly BotStyle[] = RECIPES.map(build);
