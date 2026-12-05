/**
 * Títulos dibujados: cada pantalla lleva su nombre en letra labrada, de la familia del logo, con
 * un hilo de la Trama que pasa entre las letras y se anuda al final. El texto sigue en la página
 * (escondido a la vista) para lectores de pantalla y por si la imagen no carga: entonces vuelve la
 * letra de siempre.
 */

/** Ancho de cada imagen a 144 px de alto (para reservar el lugar antes de que cargue). */
const TITLE_ART: Readonly<Record<string, { readonly file: string; readonly width: number }>> = {
  'Con amigos': { file: 'con-amigos', width: 746 },
  'Partida rápida': { file: 'partida-rapida', width: 870 },
  Grimorio: { file: 'grimorio', width: 723 },
  Pausa: { file: 'pausa', width: 575 },
  Victoria: { file: 'victoria', width: 724 },
  Derrota: { file: 'derrota', width: 714 },
  Perfil: { file: 'perfil', width: 608 },
  Vestidor: { file: 'vestidor', width: 811 },
  Entrenamiento: { file: 'entrenamiento', width: 1044 },
  Historia: { file: 'historia', width: 691 },
};

const ART_HEIGHT = 144;

function artUrl(file: string): string {
  return `/titulos/${file}.webp`;
}

/** La imagen de un título y su proporción (ancho / alto), o null si no tiene dibujo. */
export function titleArtImage(
  text: string,
): { readonly src: string; readonly ratio: number } | null {
  const art = TITLE_ART[text];
  return art ? { src: artUrl(art.file), ratio: art.width / ART_HEIGHT } : null;
}

/** Si ese título tiene letra dibujada. */
export function hasTitleArt(text: string): boolean {
  return text in TITLE_ART;
}

/**
 * Escribe el título: la imagen labrada si existe, o el texto con la letra de siempre (por ejemplo
 * "Empate"). Se puede llamar de nuevo con otro texto (la sala cambia entre Con amigos y Partida
 * rápida; el resultado entre Victoria y Derrota).
 */
export function setTitle(heading: HTMLElement, text: string): void {
  if (heading.dataset.title === text) return;
  heading.dataset.title = text;
  const art = TITLE_ART[text];
  heading.classList.toggle('title-art', art !== undefined);
  if (!art) {
    heading.textContent = text;
    return;
  }
  const label = document.createElement('span');
  label.className = 'title-art-text';
  label.textContent = text;
  const image = document.createElement('img');
  image.className = 'title-art-image';
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.width = art.width;
  image.height = ART_HEIGHT;
  image.decoding = 'async';
  image.draggable = false;
  image.src = artUrl(art.file);
  image.addEventListener('error', () => {
    if (heading.dataset.title !== text) return;
    heading.classList.remove('title-art');
    heading.textContent = text;
  });
  heading.replaceChildren(label, image);
}

/** Pone la letra dibujada en todos los títulos de la página marcados con `data-title-art`. */
export function applyTitleArt(root: ParentNode): void {
  for (const heading of root.querySelectorAll<HTMLElement>('[data-title-art]')) {
    setTitle(heading, heading.textContent?.trim() ?? '');
  }
}

/**
 * Trae los títulos al caché del navegador cuando el juego ya está quieto, para que una pantalla
 * no se abra con el título en blanco.
 */
export function preloadTitleArt(): void {
  const load = () => {
    for (const { file } of Object.values(TITLE_ART)) {
      const image = new Image();
      image.decoding = 'async';
      image.src = artUrl(file);
    }
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(load);
  else setTimeout(load, 1500);
}
