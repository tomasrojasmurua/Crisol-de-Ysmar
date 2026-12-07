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
export type MatchTab = 'summary' | 'damage' | 'life' | 'beasts' | 'spells';

export const MATCH_TABS: readonly { readonly id: MatchTab; readonly label: string }[] = [
  { id: 'summary', label: 'Resumen' },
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
  const lines = players
    .map((player) => {
      const points = player.story?.damage ?? [0, player.damage];
      const path = points
        .map((value, i) => {
          // El último punto es el final de la partida, aunque no caiga justo en una muestra.
          const t = i === points.length - 1 ? span : i * timeline.sample;
          return `${i === 0 ? 'M' : 'L'}${x(t).toFixed(1)} ${y(value).toFixed(1)}`;
        })
        .join(' ');
      return `<path d="${path}" stroke="${player.color}" class="${player.own ? 'own' : ''}"/>`;
    })
    .join('');
  plot.innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path class="result-chart-base" d="M0 ${H} H${W}"/>${lines}</svg>`;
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
  for (const player of [...players].sort((a, b) => b.damage - a.damage)) {
    const item = el('li', '');
    const numbers = el('span', 'result-chart-legend-numbers');
    numbers.append(
      el('strong', '', formatNumber(player.damage)),
      el('span', '', ` · recibió ${formatNumber(player.taken ?? player.story?.taken ?? 0)}`),
    );
    item.append(who(player), numbers);
    legend.append(item);
  }
  const hint = el('p', 'result-tab-hint', 'Daño hecho a lo largo de la partida · toca el gráfico');
  const chart = el('div', 'result-chart-wrap');
  chart.append(plot, hint);
  box.append(chart, legend);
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
  for (const player of players) {
    table.append(who(player));
    columns.forEach((column, i) => {
      const value = column.value(player);
      const cell = el('span', 'result-bars-cell');
      const bar = el('span', 'result-bars-bar');
      bar.style.setProperty('--team', player.color);
      bar.style.width = `${(value / (tops[i] ?? 1)) * 100}%`;
      cell.append(bar, el('span', 'result-bars-value', formatNumber(value)));
      table.append(cell);
    });
  }
  box.append(
    table,
    el(
      'p',
      'result-tab-hint',
      'Recuperado: curas y robo de vida · Atajados: golpes que paró un escudo',
    ),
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
    lanes,
    el(
      'p',
      'result-tab-hint',
      'Cada signo es una bestia rematada · grande: el Guardián · con anillo: robada a otro bando',
    ),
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
      el('span', '', ` lanzados · ${player.reactions ?? 0} reacc.`),
    );
    rows.append(who(player), list, totals);
  }
  box.append(rows);
  return box;
}
