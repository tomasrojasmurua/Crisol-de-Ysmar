import type { StoryBeast } from '../game/MatchStory';
import { el } from './dom';
import { weaveGlyphs, weaveOrbs } from './GrimoireBook';
import type { ResultPlayer, ResultTimeline } from './ResultScreen';

/**
 * Las pestañas de "La partida", después del veredicto: la misma partida vista desde varios lados,
 * para comparar con los demás y conversarla (quién pegó más y cuándo, quién se curó, quién se
 * llevó las bestias, con qué jugó cada uno). Cada una es un dibujo armado con el DOM; los colores
 * son los de cada mago, y el texto va siempre en tinta, al lado de la marca de color.
 */
export type MatchTab = 'summary' | 'wits' | 'damage' | 'life' | 'beasts' | 'spells';

export const MATCH_TABS: readonly { readonly id: MatchTab; readonly label: string }[] = [
  { id: 'summary', label: 'Resumen' },
  { id: 'wits', label: 'Ingenio' },
  { id: 'damage', label: 'Daño' },
  { id: 'life', label: 'Vida' },
  { id: 'beasts', label: 'Bestias' },
  { id: 'spells', label: 'Hechizos' },
];

/** Daño con miles separados por punto, como se lee en Chile. */
export const formatNumber = (value: number): string => Math.round(value).toLocaleString('es-CL');

/** "3:05". */
const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

const nameOf = (player: ResultPlayer): string => (player.own ? 'Tú' : player.name);

/** El nombre con su marca de color: la identidad nunca va solo en el color. */
function who(player: ResultPlayer): HTMLElement {
  const row = el('span', `result-tab-who${player.own ? ' own' : ''}`);
  row.style.setProperty('--team', player.color);
  row.append(el('span', 'result-tab-swatch'), el('span', 'result-tab-name', nameOf(player)));
  return row;
}

/** El encabezado de cada pestaña: su nombre labrado y, en cursiva, cómo leerla. */
function head(title: string, note: string): HTMLElement {
  const header = el('header', 'result-tab-head');
  header.append(el('h3', 'result-tab-title', title), el('p', 'result-tab-note', note));
  return header;
}

/** Las marcas de cada ronda sobre un eje de tiempo (dentro de un contenedor con posición). */
function roundMarks(timeline: ResultTimeline, labeled = true): HTMLElement[] {
  const span = Math.max(1, timeline.duration);
  return timeline.rounds.map((t, i) => {
    const mark = el('span', 'result-tab-round');
    mark.style.left = `${(t / span) * 100}%`;
    if (labeled) mark.append(el('span', 'result-tab-round-label', `R${i + 2}`));
    return mark;
  });
}

/**
 * Daño en el tiempo: una línea por mago con el daño que llevaba hecho, las rondas marcadas y un
 * punto donde derribó a alguien. Tocar o arrastrar sobre el gráfico muestra cuánto llevaba cada
 * uno en ese momento: así se reconstruye la partida ("ahí te alcancé").
 */
export function damageTab(players: readonly ResultPlayer[], timeline: ResultTimeline): HTMLElement {
  const box = el('div', 'result-tab result-tab-damage');
  const span = Math.max(1, timeline.duration);
  const top = Math.max(1, ...players.map((p) => p.story?.dealt ?? p.damage));
  const plot = el('div', 'result-chart');
  const W = 600;
  const H = 200;
  const x = (seconds: number) => (Math.min(seconds, span) / span) * W;
  const y = (value: number) => H - (value / top) * H;
  /** Dónde está cada línea en un segundo dado (para el detalle al tocar y los derribos). */
  const at = (player: ResultPlayer, seconds: number): number => {
    const points = player.story?.damage ?? [0, player.damage];
    const last = points.length - 1;
    const timeOf = (i: number): number => (i === last ? span : i * timeline.sample);
    // Entre dos puntos, la línea es recta: se lee igual que se dibuja.
    for (let i = 1; i <= last; i++) {
      const t0 = timeOf(i - 1);
      const t1 = timeOf(i);
      if (seconds > t1 && i < last) continue;
      const share = t1 > t0 ? Math.min(1, Math.max(0, (seconds - t0) / (t1 - t0))) : 1;
      const a = points[i - 1] ?? 0;
      return a + ((points[i] ?? a) - a) * share;
    }
    return points[0] ?? 0;
  };
  const pathOf = (player: ResultPlayer): string => {
    const points = player.story?.damage ?? [0, player.damage];
    return points
      .map((value, i) => {
        // El último punto es el final de la partida, aunque no caiga justo en una muestra.
        const t = i === points.length - 1 ? span : i * timeline.sample;
        return `${i === 0 ? 'M' : 'L'}${x(t).toFixed(1)} ${y(value).toFixed(1)}`;
      })
      .join(' ');
  };
  // Tu línea va encima y con un velo de su color debajo: es la que se busca primero.
  const ordered = [...players].sort((a, b) => Number(a.own) - Number(b.own));
  const own = players.find((p) => p.own);
  const veil = own
    ? `<defs><linearGradient id="result-veil" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="${own.color}" stop-opacity="0.28"/>` +
      `<stop offset="1" stop-color="${own.color}" stop-opacity="0"/></linearGradient></defs>` +
      `<path class="result-chart-veil" d="${pathOf(own)} L${W} ${H} L0 ${H} Z" fill="url(#result-veil)"/>`
    : '';
  const grid = [0.25, 0.5, 0.75]
    .map((f) => `<path class="result-chart-grid" d="M0 ${(H * f).toFixed(1)} H${W}"/>`)
    .join('');
  const lines = ordered
    .map(
      (player) =>
        `<path class="result-chart-line${player.own ? ' own' : ''}" d="${pathOf(player)}" stroke="${player.color}"/>`,
    )
    .join('');
  plot.innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    `${grid}<path class="result-chart-base" d="M0 ${H} H${W}"/>${veil}${lines}</svg>`;
  for (const mark of roundMarks(timeline)) plot.append(mark);
  for (const player of players) {
    for (const t of player.story?.knockouts ?? []) {
      const dot = el('span', 'result-chart-ko');
      dot.style.setProperty('--team', player.color);
      dot.style.left = `${(Math.min(t, span) / span) * 100}%`;
      dot.style.top = `${(y(at(player, t)) / H) * 100}%`;
      plot.append(dot);
    }
  }
  plot.append(
    el('span', 'result-chart-max', formatNumber(top)),
    el('span', 'result-chart-mid', formatNumber(top / 2)),
    el('span', 'result-chart-start', '0:00'),
    el('span', 'result-chart-end', clock(span)),
  );
  // El detalle al tocar: una línea vertical y lo que llevaba cada uno en ese segundo.
  const cursor = el('span', 'result-chart-cursor');
  const tip = el('div', 'result-chart-tip');
  cursor.hidden = true;
  tip.hidden = true;
  plot.append(cursor, tip);
  const point = (event: PointerEvent): void => {
    const rect = plot.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const seconds = share * span;
    cursor.hidden = false;
    tip.hidden = false;
    cursor.style.left = `${share * 100}%`;
    tip.classList.toggle('left', share > 0.5);
    tip.style.left = `${share * 100}%`;
    tip.replaceChildren(
      el('strong', '', clock(seconds)),
      ...[...players]
        .sort((a, b) => at(b, seconds) - at(a, seconds))
        .map((player) => {
          const row = el('span', 'result-chart-tip-row');
          row.append(
            who(player),
            el('span', 'result-chart-tip-value', formatNumber(at(player, seconds))),
          );
          return row;
        }),
    );
  };
  plot.addEventListener('pointerdown', (event) => {
    plot.setPointerCapture(event.pointerId);
    point(event);
  });
  plot.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || plot.hasPointerCapture(event.pointerId)) point(event);
  });
  const hide = (): void => {
    cursor.hidden = true;
    tip.hidden = true;
  };
  plot.addEventListener('pointerup', hide);
  plot.addEventListener('pointercancel', hide);
  plot.addEventListener('pointerleave', hide);
  // La leyenda, con el total de cada uno: hecho y recibido.
  const legend = el('ul', 'result-chart-legend');
  const best = Math.max(...players.map((p) => p.damage));
  for (const player of [...players].sort((a, b) => b.damage - a.damage)) {
    const item = el('li', best > 0 && player.damage === best ? 'best' : '');
    const numbers = el('span', 'result-chart-legend-numbers');
    numbers.append(
      el('strong', '', formatNumber(player.damage)),
      el('span', '', `recibió ${formatNumber(player.taken ?? player.story?.taken ?? 0)}`),
    );
    item.append(who(player), numbers);
    legend.append(item);
  }
  const chart = el('div', 'result-chart-wrap');
  chart.append(plot);
  const body = el('div', 'result-tab-body');
  body.append(chart, legend);
  box.append(head('Daño en el tiempo', 'Lo que llevaba hecho cada uno · toca el gráfico'), body);
  return box;
}

/**
 * Vida: lo que recibió cada uno, lo que recuperó (curas y robo de vida) y los golpes que le
 * atajó un escudo. Barras por cifra, comparables entre todos.
 */
export function lifeTab(players: readonly ResultPlayer[]): HTMLElement {
  const box = el('div', 'result-tab result-tab-life');
  const columns: { label: string; value: (p: ResultPlayer) => number; count?: boolean }[] = [
    { label: 'Recibido', value: (p) => p.taken ?? p.story?.taken ?? 0 },
    { label: 'Recuperado', value: (p) => p.story?.healed ?? 0 },
    { label: 'Atajados', value: (p) => p.story?.saves ?? 0, count: true },
  ];
  const table = el('div', 'result-bars');
  table.style.setProperty('--columns', String(columns.length));
  table.append(el('span', ''));
  for (const column of columns) table.append(el('span', 'result-bars-head', column.label));
  const tops = columns.map((c) => Math.max(1, ...players.map(c.value)));
  const bests = columns.map((c) => Math.max(...players.map(c.value)));
  for (const player of players) {
    table.append(who(player));
    columns.forEach((column, i) => {
      const value = column.value(player);
      // La mejor cifra de cada columna brilla en oro, como en el Resumen (recibir menos no es
      // "mejor", así que Recibido no destaca a nadie).
      const best = i > 0 && value > 0 && value === bests[i];
      const cell = el('span', `result-bars-cell${best ? ' best' : ''}`);
      const bar = el('span', 'result-bars-bar');
      bar.style.setProperty('--team', player.color);
      bar.style.width = `${(value / (tops[i] ?? 1)) * 100}%`;
      cell.append(bar, el('span', 'result-bars-value', formatNumber(value)));
      table.append(cell);
    });
  }
  box.append(
    head('Vida', 'Recuperado: curas y robo de vida · Atajados: golpes que paró un escudo'),
    table,
  );
  return box;
}

/**
 * Ingenio: lo que pide leer la pelea, no apretar más botones. Tejidos rivales cortados con un
 * control, segundos atando rivales, reacciones provocadas y hechizos distintos. La mejor cifra
 * de cada columna brilla en oro, como en el Resumen.
 */
export function witsTab(players: readonly ResultPlayer[]): HTMLElement {
  const box = el('div', 'result-tab result-tab-life result-tab-wits');
  const columns: { label: string; value: (p: ResultPlayer) => number; unit?: string }[] = [
    { label: 'Cortes', value: (p) => p.story?.interrupts ?? 0 },
    { label: 'Control', value: (p) => p.story?.control ?? 0, unit: ' s' },
    { label: 'Reacciones', value: (p) => p.reactions ?? 0 },
    { label: 'Variedad', value: (p) => p.variety ?? 0 },
  ];
  const table = el('div', 'result-bars');
  table.style.setProperty('--columns', String(columns.length));
  table.append(el('span', ''));
  for (const column of columns) table.append(el('span', 'result-bars-head', column.label));
  const tops = columns.map((c) => Math.max(1, ...players.map(c.value)));
  for (const player of players) {
    table.append(who(player));
    columns.forEach((column, i) => {
      const value = column.value(player);
      const top = tops[i] ?? 1;
      const best = value > 0 && value === top && players.length > 1;
      const cell = el('span', `result-bars-cell${best ? ' best' : ''}`);
      const bar = el('span', 'result-bars-bar');
      bar.style.setProperty('--team', player.color);
      bar.style.width = `${(value / top) * 100}%`;
      cell.append(
        bar,
        el('span', 'result-bars-value', `${formatNumber(value)}${column.unit ?? ''}`),
      );
      table.append(cell);
    });
  }
  box.append(
    head(
      'Ingenio',
      'Cortes: tejidos rivales que cortaste · Control: segundos atando rivales · Variedad: hechizos distintos',
    ),
    table,
  );
  return box;
}

/** Una bestia en la línea de tiempo: el signo de su elemento, más grande si fue el Guardián. */
function beastMark(beast: StoryBeast, span: number): HTMLElement {
  const mark = weaveGlyphs([beast.element], 'result-beast');
  mark.classList.toggle('guardian', beast.guardian);
  mark.classList.toggle('stolen', beast.stolen);
  mark.style.left = `${(Math.min(beast.t, span) / span) * 100}%`;
  mark.title = `${clock(beast.t)}${beast.guardian ? ' · Guardián' : ''}${beast.stolen ? ' · robada' : ''}`;
  return mark;
}

/**
 * Bestias: cuándo remató cada uno a qué bestia, en una línea de tiempo por mago (el signo es su
 * elemento; el Guardián va más grande; con anillo, las que le robó a otro bando).
 */
export function beastsTab(players: readonly ResultPlayer[], timeline: ResultTimeline): HTMLElement {
  const box = el('div', 'result-tab result-tab-beasts');
  const span = Math.max(1, timeline.duration);
  const lanes = el('div', 'result-lanes');
  players.forEach((player, row) => {
    const beasts = player.story?.beasts ?? [];
    const track = el('span', 'result-lane-track');
    // El nombre de la ronda solo en la primera línea: en las demás basta la marca.
    for (const mark of roundMarks(timeline, row === 0)) track.append(mark);
    for (const beast of beasts) track.append(beastMark(beast, span));
    const stolen = beasts.filter((b) => b.stolen).length;
    const total = el('span', 'result-lane-total');
    total.append(
      el('strong', '', String(player.beasts ?? beasts.length)),
      ...(stolen > 0 ? [el('span', '', ` · ${stolen} robada${stolen > 1 ? 's' : ''}`)] : []),
    );
    lanes.append(who(player), track, total);
  });
  const axis = el('div', 'result-lanes-axis');
  axis.append(el('span', '', '0:00'), el('span', '', clock(span)));
  lanes.append(el('span', ''), axis, el('span', ''));
  box.append(
    head('Bestias', 'Cada signo, una bestia rematada · grande: el Guardián · con anillo: robada'),
    lanes,
  );
  return box;
}

/** Hechizos: con qué jugó cada uno (sus más usados, con cuántas veces) y sus reacciones. */
export function spellsTab(players: readonly ResultPlayer[]): HTMLElement {
  const box = el('div', 'result-tab result-tab-spells');
  const rows = el('div', 'result-spells');
  for (const player of players) {
    const list = el('span', 'result-spells-list');
    for (const spell of player.spells ?? []) {
      const item = el('span', 'result-spells-item');
      item.append(
        weaveOrbs(spell.weave),
        el('span', 'result-spells-name', spell.name),
        el('span', 'result-spells-count', `×${spell.count}`),
      );
      list.append(item);
    }
    if (!player.spells?.length) list.append(el('span', 'result-spells-none', 'Sin hechizos'));
    const totals = el('span', 'result-spells-totals');
    totals.append(
      el('strong', '', String(player.casts)),
      el('span', '', ` lanzados · ${player.reactions ?? 0} reacciones`),
    );
    rows.append(who(player), list, totals);
  }
  box.append(head('Hechizos', 'Los más usados de cada uno, y sus reacciones'), rows);
  return box;
}
