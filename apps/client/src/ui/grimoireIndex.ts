import { el } from './dom';

/**
 * El índice de la hoja izquierda del Grimorio: un renglón por cada grupo de la hoja derecha
 * (Tu linaje, Básico, Dos elementos, Grandes hechizos; en combos, Reacciones, Seguidillas y Mis
 * combos) con cuántos llevas. Tocar uno lleva la hoja derecha hasta ese grupo, y el renglón del
 * grupo que estás leyendo queda marcado mientras la recorres.
 */
export function buildBookIndex(list: HTMLElement): HTMLElement {
  const toc = el('nav', 'grimoire-toc');
  toc.setAttribute('aria-label', 'Índice');
  const entries: { readonly section: HTMLElement; readonly item: HTMLElement }[] = [];
  for (const section of list.querySelectorAll<HTMLElement>(':scope > .grimoire-group')) {
    const title = section.querySelector('.grimoire-group-title');
    if (!title) continue;
    const item = el('button', 'grimoire-toc-item');
    item.type = 'button';
    item.append(
      el('span', 'grimoire-toc-name', title.firstChild?.textContent?.trim() ?? ''),
      el('span', 'grimoire-toc-leader'),
      el(
        'span',
        'grimoire-toc-count',
        title.querySelector('.grimoire-group-count')?.textContent ?? '',
      ),
    );
    item.classList.toggle('fresh', section.querySelector('.fresh') !== null);
    item.addEventListener('click', () =>
      list.scrollTo({ top: Math.max(0, section.offsetTop - 2), behavior: 'smooth' }),
    );
    entries.push({ section, item });
    toc.append(item);
  }

  const mark = (): void => {
    const bottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 2;
    let current = entries[0];
    for (const entry of entries) {
      if (entry.section.offsetTop - 16 <= list.scrollTop) current = entry;
    }
    if (bottom && list.scrollTop > 0) current = entries[entries.length - 1];
    for (const entry of entries) entry.item.classList.toggle('current', entry === current);
  };
  // Una sola escucha por hoja: cada dibujo del Grimorio reemplaza la anterior.
  list.onscroll = mark;
  requestAnimationFrame(mark);
  return toc;
}
