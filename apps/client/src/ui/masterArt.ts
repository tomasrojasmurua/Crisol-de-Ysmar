/**
 * El arte de los maestros fuera de la Historia: la cara recortada y centrada para los círculos
 * (`public/historia/caras`, 160 px) y el cuadro entero con su vela para la bienvenida del
 * tutorial (`public/historia/maestros`). Salen de los originales de `historia/arte/retratos` en
 * los archivos del proyecto. Se piden recién al verlos.
 */
export const masterFace = (portrait: string): string => `/historia/caras/${portrait}.webp`;

export const masterPainting = (portrait: string): string => `/historia/maestros/${portrait}.webp`;
