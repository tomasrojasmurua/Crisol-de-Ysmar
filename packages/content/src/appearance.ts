/** Una opción del Vestidor: todas son cosméticas, ninguna cambia el poder. */
export interface LookOption {
  readonly id: string;
  readonly name: string;
  /** Color en hexadecimal, cuando la opción es un color. */
  readonly color?: string;
}

/** Colores de la ropa: apagados, para que la magia sea lo único intenso. */
export const ROBE_COLORS: readonly LookOption[] = [
  { id: 'ceniza', name: 'Ceniza', color: '#3d3833' },
  { id: 'noche', name: 'Noche', color: '#252a40' },
  { id: 'vino', name: 'Vino', color: '#47222b' },
  { id: 'musgo', name: 'Musgo', color: '#2c3a29' },
  { id: 'hueso', name: 'Hueso', color: '#7a7264' },
  { id: 'oxido', name: 'Óxido', color: '#55331f' },
  { id: 'azafran', name: 'Azafrán', color: '#9a5a1c' },
  { id: 'carbon', name: 'Carbón', color: '#171719' },
  { id: 'lino', name: 'Lino', color: '#a39a86' },
  { id: 'pantano', name: 'Pantano', color: '#3a4128' },
  { id: 'abismo', name: 'Abismo', color: '#1d1530' },
  { id: 'sangre', name: 'Sangre seca', color: '#5a1a1a' },
];

/**
 * Los hechiceros: cada uno es un modelo completo hecho en Meshy, con el esqueleto y las
 * animaciones del Errante (ver `apps/client/src/render/wizard/SkinnedWizard.ts`). Para sumar
 * uno, se agrega aquí y su archivo en `SkinnedWizard.ts`.
 */
export const OUTFITS: readonly LookOption[] = [
  { id: 'errante', name: 'Errante' },
  { id: 'chaman-3d', name: 'Pieles de chamán' },
  { id: 'lagarto', name: 'Lagarto de las ciénagas' },
  { id: 'polilla', name: 'Polilla de la vela' },
  { id: 'elfa', name: 'Elfa del ocaso' },
  { id: 'abisal', name: 'El que sueña bajo el agua' },
  { id: 'profeta', name: 'Profeta del signo pálido' },
  { id: 'estelar', name: 'Hijo de la estrella caída' },
  { id: 'micelio', name: 'Micelio' },
  { id: 'sapo', name: 'Sapo alquimista' },
  { id: 'brasas', name: 'Aprendiz de las brasas' },
  { id: 'farolero', name: 'Vidente del farol' },
  { id: 'herrero', name: 'Herrero de la forja honda' },
  { id: 'cuervo', name: 'Peregrino cuervo' },
  { id: 'sombrero', name: 'Caminante del sombrero vino' },
  { id: 'archivista', name: 'Archivista de los mil ojos' },
  { id: 'anciano', name: 'Anciano del musgo' },
];

/** Lo que elige el jugador: el hechicero y el color de su ropa. */
export interface LookIds {
  readonly robe: string;
  readonly outfit: string;
}

export const DEFAULT_LOOK: LookIds = {
  robe: 'ceniza',
  outfit: 'errante',
};

/** Las opciones de cada pieza, para validar y para elegir al azar. */
export const LOOK_OPTIONS: Readonly<Record<keyof LookIds, readonly LookOption[]>> = {
  robe: ROBE_COLORS,
  outfit: OUTFITS,
};

/**
 * Las Ropas de antes, armadas en código, y el hechicero de Meshy que las reemplaza. Lo que no
 * está aquí (túnica, hábito, harapos...) pasa al Errante.
 */
const RETIRED_OUTFITS: Readonly<Record<string, string>> = {
  chaman: 'chaman-3d',
};

/**
 * Deja un aspecto válido: cada pieza existe. Lo que no, vuelve al valor por defecto. Sirve para
 * lo guardado en el celular (también los perfiles de antes, con rostro, sombrero y capa) y para
 * lo que llega por la red.
 */
export function cleanLook(raw: unknown): LookIds {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (key: keyof LookIds, value: unknown): string =>
    LOOK_OPTIONS[key].some((o) => o.id === value) ? (value as string) : DEFAULT_LOOK[key];
  const outfit =
    typeof source.outfit === 'string' ? (RETIRED_OUTFITS[source.outfit] ?? source.outfit) : null;
  return { robe: pick('robe', source.robe), outfit: pick('outfit', outfit) };
}

/** Un aspecto al azar (para la IA y el botón "Al azar"). */
export function randomLook(rng: { int(min: number, max: number): number }): LookIds {
  const any = (options: readonly LookOption[]): string =>
    options[rng.int(0, options.length - 1)]?.id ?? '';
  return { robe: any(ROBE_COLORS), outfit: any(OUTFITS) };
}

/** Hechiceros armados de una vez: el aspecto de los maestros de la Historia. */
export interface Archetype {
  readonly id: string;
  readonly name: string;
  readonly look: LookIds;
}

export const ARCHETYPES: readonly Archetype[] = [
  { id: 'lagarto', name: 'Salamandra', look: { robe: 'vino', outfit: 'errante' } },
  { id: 'monje', name: 'Monje de la cumbre', look: { robe: 'azafran', outfit: 'chaman-3d' } },
  { id: 'nigromante', name: 'Nigromante', look: { robe: 'noche', outfit: 'errante' } },
  { id: 'bruja', name: 'Bruja del pantano', look: { robe: 'pantano', outfit: 'chaman-3d' } },
  { id: 'sectario', name: 'Sectario del abismo', look: { robe: 'abismo', outfit: 'errante' } },
];
