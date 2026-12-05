import type { CampCloth } from './scenes';

/**
 * La pintura limpia con sus telas recortadas pegadas encima, quietas, como una imagen nueva
 * (una dirección `blob:`). El retrato 3D la usa de fondo: así, en la ventana del mago, el velo
 * sigue ahí. Cerca del amarre la tela casi no se mueve, por eso no se nota que ahí esté quieta.
 * Devuelve null si no hay telas recortadas o algo no carga (el retrato usa la pintura limpia).
 */
export async function paintingWithCloth(
  painting: HTMLImageElement,
  cloth: readonly CampCloth[],
): Promise<string | null> {
  const cut = cloth.filter((piece) => piece.image);
  if (cut.length === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = painting.naturalWidth;
  canvas.height = painting.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) return null;
  try {
    const images = await Promise.all(cut.map((piece) => load(`/campamento/${piece.image}`)));
    context.drawImage(painting, 0, 0);
    cut.forEach((piece, index) => {
      const image = images[index];
      if (!image) return;
      const { width, height } = canvas;
      context.drawImage(
        image,
        (piece.x / 100) * width,
        (piece.y / 100) * height,
        (piece.w / 100) * width,
        (piece.h / 100) * height,
      );
    });
  } catch {
    return null;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp'));
  return blob ? URL.createObjectURL(blob) : null;
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}
