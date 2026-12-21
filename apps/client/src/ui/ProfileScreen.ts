import {
  ACHIEVEMENT_GROUPS,
  ELEMENTS,
  INTENT_NAMES,
  SEALS,
  spellName,
  TIERS,
} from '@crisol/content';
import { SPELL_WEAVES } from '@crisol/core';
import {
  type AchievementCounts,
  type AchievementState,
  achievementStates,
  nextLine,
} from '../game/Achievements';
import {
  type HistoryEntry,
  MODE_GROUPS,
  type ModeGroup,
  type PlayerRecord,
  topElement,
  topSpells,
} from '../game/PlayerStats';
import type { Profile } from '../game/Profile';
import { playStyle, STYLE_INTENTS } from '../game/playStyle';
import { tierMedal, tierName } from './achievementView';
import { el, query } from './dom';
import { replayEntrance } from './entrance';
import { weaveOrbs } from './GrimoireBook';
import { elementIcon } from './icons';
import { intentIcon } from './intentTag';
import { applyTitleArt } from './titleArt';

const MODE_NAMES: Record<ModeGroup, string> = {
  duel: 'Duelo',
  teams: 'Equipos',
  ffa: 'Todos contra todos',
};

/** Más cortos, para la lista de últimas partidas. */
const MODE_SHORT: Record<ModeGroup, string> = { duel: 'Duelo', teams: 'Equipos', ffa: 'Todos' };

const formatNumber = (value: number): string => Math.round(value).toLocaleString('es-CL');

/** "3 de 5" o "—" si no hay partidas. */
const winsOf = (wins: number, played: number): string =>
  played === 0 ? '—' : `${wins} de ${played}`;

/**
 * Tu perfil: lo que llevas jugado desde que creaste a tu hechicero. Se abre desde tu mago en el
 * menú y, como la sala con amigos, va encima del menú sin cuadro: tu mago y el campamento quedan
 * a la izquierda, y a la derecha las cuatro cifras grandes, el combate, tus favoritos y cómo te va
 * en cada modo.
 */
export class ProfileScreen {
  private readonly root: HTMLElement;
  private readonly lineage: HTMLElement;
  private readonly tiles: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly combat: HTMLElement;
  private readonly favorites: HTMLElement;
  private readonly modes: HTMLElement;
  private readonly style: HTMLElement;
  private readonly history: HTMLElement;
  private readonly main: HTMLElement;
  private readonly achievements: HTMLElement;
  /** La ficha de un logro: se abre al tocarlo y reemplaza a la lista en el mismo lugar. */
  private readonly detail: HTMLElement;
  /** Dónde ibas en la lista, para volver al mismo lugar al cerrar la ficha. */
  private listScroll = 0;
  private readonly toggle: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    /** Al abrir y cerrar: el menú queda detrás mientras está abierto. */
    private readonly onToggle: (open: boolean) => void = () => {},
  ) {
    this.root = el('div', 'profile-sheet');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Tu perfil');
    this.root.innerHTML = `
      <div class="profile-main">
        <h2 class="profile-heading" data-title-art>Perfil</h2>
        <p class="profile-lineage"></p>
        <div class="profile-tiles"></div>
        <p class="profile-empty" hidden>Juega una partida contra la IA o con amigos y aquí verás tu historial.</p>
        <div class="profile-columns">
          <section class="profile-block">
            <h3>En combate</h3>
            <dl class="profile-list profile-combat"></dl>
          </section>
          <section class="profile-block">
            <h3>Tus favoritos</h3>
            <ol class="profile-favorites"></ol>
            <h3>Victorias por modo</h3>
            <dl class="profile-list profile-modes"></dl>
          </section>
        </div>
        <div class="profile-columns">
          <section class="profile-block">
            <h3>Tu estilo</h3>
            <div class="profile-style"></div>
          </section>
          <section class="profile-block">
            <h3>Últimas partidas</h3>
            <ol class="profile-history"></ol>
          </section>
        </div>
      </div>
      <div class="profile-main profile-achievements" hidden>
        <h2 class="profile-heading">Logros</h2>
        <p class="profile-lineage profile-achievements-note"></p>
        <p class="profile-achievements-tip">Toca un logro para ver cómo subirlo</p>
        <div class="profile-achievement-groups"></div>
      </div>
      <div class="profile-main achievement-detail" hidden></div>
      <nav class="profile-links" aria-label="Perfil">
        <button type="button" class="menu-link profile-toggle">Logros</button>
        <button type="button" class="menu-link profile-close">Volver</button>
      </nav>`;
    applyTitleArt(this.root);
    parent.append(this.root);
    this.lineage = query(this.root, '.profile-lineage');
    this.tiles = query(this.root, '.profile-tiles');
    this.empty = query(this.root, '.profile-empty');
    this.combat = query(this.root, '.profile-combat');
    this.favorites = query(this.root, '.profile-favorites');
    this.modes = query(this.root, '.profile-modes');
    this.style = query(this.root, '.profile-style');
    this.history = query(this.root, '.profile-history');
    this.main = query(this.root, '.profile-main');
    this.achievements = query(this.root, '.profile-achievements');
    this.detail = query(this.root, '.achievement-detail');
    this.toggle = query(this.root, '.profile-toggle');
    this.toggle.addEventListener('click', () => this.showAchievements(this.main.hidden !== true));
    query(this.root, '.profile-close').addEventListener('click', () => {
      // Volver deshace un paso: de la ficha a la lista de logros, y de los logros al perfil.
      if (this.detail.hidden !== true) this.closeDetail();
      else if (this.achievements.hidden !== true) this.showAchievements(false);
      else this.close();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(profile: Profile, record: PlayerRecord, counts: AchievementCounts): void {
    const school = ELEMENTS.find((e) => e.id === profile.school);
    this.lineage.textContent = school ? `Linaje de ${school.name}` : '';
    this.lineage.hidden = !school;
    if (school) this.root.style.setProperty('--linaje', school.color);

    const losses = record.played - record.wins - record.draws;
    const rate = record.played === 0 ? '—' : `${Math.round((record.wins / record.played) * 100)}%`;
    this.tiles.replaceChildren(
      tile('Partidas', formatNumber(record.played)),
      tile('Victorias', formatNumber(record.wins), `${formatNumber(losses)} derrotas`),
      tile('% de victorias', rate),
      tile('Mejor racha', formatNumber(record.bestStreak), `Ahora: ${record.streak}`),
    );
    this.empty.hidden = record.played > 0;

    fillList(this.combat, [
      ['Daño hecho', formatNumber(record.damage)],
      ['Derribos', formatNumber(record.knockouts)],
      ['Caídas', formatNumber(record.falls)],
      ['Hechizos lanzados', formatNumber(record.casts)],
      ['Reacciones', formatNumber(record.reactions)],
      ['Bestias', formatNumber(record.beasts)],
      ['Más daño en una partida', formatNumber(record.bestDamage)],
      ['Más derribos en una partida', formatNumber(record.bestKnockouts)],
    ]);

    const top = topSpells(record, 3);
    if (top.length === 0) {
      this.favorites.replaceChildren(el('li', 'profile-favorite-none', 'Aún no lanzas hechizos'));
    } else {
      this.favorites.replaceChildren(
        ...top.map(({ spell, count }) => {
          const weave = SPELL_WEAVES[spell];
          const item = el('li', 'profile-favorite');
          item.append(
            weaveOrbs(weave),
            el('span', 'profile-favorite-name', spellName(weave)),
            el('span', 'profile-favorite-count', `×${formatNumber(count)}`),
          );
          return item;
        }),
      );
      const element = topElement(record.spells);
      const data = ELEMENTS.find((e) => e.id === element);
      if (element && data) {
        const item = el('li', 'profile-favorite profile-favorite-element');
        const icon = el('span', 'profile-element-icon');
        icon.innerHTML = elementIcon(element);
        icon.style.setProperty('--icon-color', data.color);
        item.append(icon, el('span', 'profile-favorite-name', `Elemento: ${data.name}`));
        this.favorites.append(item);
      }
    }

    fillList(this.modes, [
      ...MODE_GROUPS.map((mode): [string, string] => [
        MODE_NAMES[mode],
        winsOf(record.byMode[mode].wins, record.byMode[mode].played),
      ]),
      ['En red', winsOf(record.online.wins, record.online.played)],
    ]);
    this.renderStyle(record);
    this.renderHistory(record.history);
    this.renderAchievements(counts);
    this.showAchievements(false);
    this.root.hidden = false;
    replayEntrance(this.root);
    this.onToggle(true);
  }

  private showAchievements(on: boolean): void {
    this.main.hidden = on;
    this.achievements.hidden = !on;
    this.detail.hidden = true;
    this.achievements.scrollTop = 0;
    this.toggle.textContent = on ? 'Perfil' : 'Logros';
    replayEntrance(this.root);
  }

  /** Abre la ficha de un logro: cómo se avanza, cuánto llevas y lo que pide cada nivel. */
  private openDetail(state: AchievementState): void {
    this.listScroll = this.achievements.scrollTop;
    this.detail.replaceChildren(...achievementDetail(state));
    this.achievements.hidden = true;
    this.detail.hidden = false;
    this.detail.scrollTop = 0;
    replayEntrance(this.root);
  }

  private closeDetail(): void {
    this.detail.hidden = true;
    this.achievements.hidden = false;
    this.achievements.scrollTop = this.listScroll;
  }

  /** Qué parte de tus lanzamientos va a cada uso, con la frase de tu estilo. */
  private renderStyle(record: PlayerRecord): void {
    const style = playStyle(record.spells);
    if (!style) {
      this.style.replaceChildren(el('p', 'profile-favorite-none', 'Aún no lanzas hechizos'));
      return;
    }
    const bars = el('ul', 'profile-style-bars');
    for (const intent of STYLE_INTENTS) {
      const share = style.shares[intent];
      const row = el('li', `profile-style-bar intent-${intent}`);
      const icon = el('span', 'profile-style-icon');
      icon.innerHTML = intentIcon(intent);
      const track = el('span', 'profile-style-track');
      const fill = el('span', 'profile-style-fill');
      fill.style.width = `${Math.round(share * 100)}%`;
      track.append(fill);
      row.append(
        icon,
        el('span', 'profile-style-name', INTENT_NAMES[intent]),
        track,
        el('span', 'profile-style-share', `${Math.round(share * 100)}%`),
      );
      bars.append(row);
    }
    this.style.replaceChildren(el('p', 'profile-style-phrase', style.phrase), bars);
  }

  /** Tus últimas partidas, la más nueva primero: resultado, modo, tu sello y tu hechizo. */
  private renderHistory(history: readonly HistoryEntry[]): void {
    if (history.length === 0) {
      this.history.replaceChildren(el('li', 'profile-favorite-none', 'Aún no hay partidas'));
      return;
    }
    this.history.replaceChildren(
      ...[...history].reverse().map((entry) => {
        const item = el('li', `profile-match ${entry.outcome}`);
        const mark = entry.outcome === 'win' ? 'V' : entry.outcome === 'loss' ? 'D' : 'E';
        const weave = entry.spell ? SPELL_WEAVES[entry.spell] : null;
        const seal = SEALS.find((s) => s.id === entry.seal);
        item.append(
          el('span', 'profile-match-mark', mark),
          el(
            'span',
            'profile-match-mode',
            `${MODE_SHORT[entry.mode]}${entry.online ? ' · red' : ''}`,
          ),
          weave ? weaveOrbs(weave) : el('span', 'weave-orbs'),
          el('span', 'profile-match-spell', weave ? spellName(weave) : '—'),
        );
        if (seal) item.append(el('span', 'hud-result-seal', seal.name));
        item.title = { win: 'Victoria', loss: 'Derrota', draw: 'Empate' }[entry.outcome];
        return item;
      }),
    );
  }

  /** La página de logros: cada grupo con sus insignias, el nivel y lo que falta para el próximo. */
  private renderAchievements(counts: AchievementCounts): void {
    const states = achievementStates(counts);
    const ranked = states.filter((s) => s.tier >= 0).length;
    const high = states.filter((s) => s.tier >= 4).length;
    query(this.achievements, '.profile-achievements-note').textContent =
      `${ranked} de ${states.length} con nivel · ${high} en Oro o más`;
    query(this.achievements, '.profile-achievement-groups').replaceChildren(
      ...ACHIEVEMENT_GROUPS.map((group) => {
        const block = el('section', 'profile-achievement-group');
        block.append(el('h3', '', group.name));
        const grid = el('ul', 'profile-achievement-grid');
        grid.append(
          ...states
            .filter((s) => s.achievement.group === group.id)
            .map((s) => achievementCard(s, () => this.openDetail(s))),
        );
        block.append(grid);
        return block;
      }),
    );
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.onToggle(false);
  }
}

/** El color del elemento en las maestrías (el nombre del logro va de ese color). */
function masteryColor(state: AchievementState): string | undefined {
  const counter = state.achievement.counter;
  return counter.startsWith('mastery.')
    ? ELEMENTS.find((e) => `mastery.${e.id}` === counter)?.color
    : undefined;
}

/** Un logro de la lista; tocarlo abre su ficha. */
function achievementCard(state: AchievementState, onOpen: () => void): HTMLElement {
  const item = el('li', 'profile-achievement-item');
  const card = el('button', 'profile-achievement');
  card.type = 'button';
  card.classList.toggle('locked', state.tier < 0);
  card.setAttribute(
    'aria-label',
    `${state.achievement.name}: ${tierName(state.tier)}. Ver cómo avanzar`,
  );
  card.addEventListener('click', onOpen);
  const color = masteryColor(state);
  if (color) card.style.setProperty('--element', color);
  const text = el('div', 'profile-achievement-text');
  const head = el('div', 'profile-achievement-head');
  head.append(
    el('strong', '', state.achievement.name),
    el('span', 'profile-achievement-tier', tierName(state.tier)),
  );
  const next = state.next;
  const floor = state.achievement.steps[state.tier] ?? 0;
  const part = next ? (state.value - floor) / Math.max(1, next.need - floor) : 1;
  const track = el('span', 'profile-achievement-track');
  const fill = el('span', 'profile-achievement-fill');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, part)) * 100)}%`;
  if (next) track.style.setProperty('--next', next.tier.color);
  track.append(fill);
  text.append(head, track, el('span', 'profile-achievement-next', nextLine(state)));
  card.append(tierMedal(state.tier), text);
  item.append(card);
  return item;
}

/** Lo que llevas, dicho con el logro: "Reacciones entre estados: 42". */
function currentLine(state: AchievementState): string {
  const { achievement, value, tier } = state;
  if (achievement.labels) {
    const done = achievement.labels[tier];
    return done ? `Lo último que lograste: ${done}` : 'Aún no subes el primer escalón';
  }
  return `${achievement.hint}: ${formatNumber(value)}`;
}

/** La ficha de un logro: título, cómo se avanza, cuánto llevas y los siete niveles. */
function achievementDetail(state: AchievementState): HTMLElement[] {
  const { achievement, tier, next, value } = state;
  const title = el('h2', 'profile-heading', achievement.name);
  const color = masteryColor(state);
  const group = ACHIEVEMENT_GROUPS.find((g) => g.id === achievement.group)?.name ?? '';
  const lineage = el('p', 'profile-lineage', `${group} · ${tierName(tier)}`);

  const summary = el('div', 'achievement-detail-summary');
  if (color) summary.style.setProperty('--element', color);
  const text = el('div', 'achievement-detail-text');
  text.append(
    el('p', 'achievement-detail-how', achievement.howTo),
    el('p', 'achievement-detail-now', currentLine(state)),
  );
  if (next) {
    const label = achievement.labels?.[tier + 1];
    const missing = next.need - value;
    text.append(
      el(
        'p',
        'achievement-detail-next',
        label
          ? `Para ${next.tier.name}: ${label}`
          : `Te faltan ${formatNumber(missing)} para ${next.tier.name}`,
      ),
    );
  } else {
    text.append(el('p', 'achievement-detail-next', '¡Completo! Llegaste a Diamante'));
  }
  summary.append(tierMedal(tier, 'tier-medal achievement-detail-medal'), text);

  // Los siete niveles en fila: los alcanzados encendidos y el que sigue marcado.
  const ladder = el('ol', 'achievement-detail-tiers');
  ladder.setAttribute('aria-label', 'Lo que pide cada nivel');
  TIERS.forEach((data, i) => {
    const step = el('li', 'achievement-detail-tier');
    step.classList.toggle('reached', i <= tier);
    step.classList.toggle('next', i === tier + 1);
    step.style.setProperty('--tier', data.color);
    const need = achievement.labels?.[i] ?? formatNumber(achievement.steps[i] ?? 0);
    step.append(
      tierMedal(i <= tier ? i : -1),
      el('strong', '', data.name),
      el('span', 'achievement-detail-need', need),
    );
    ladder.append(step);
  });

  return [title, lineage, summary, ladder];
}

function tile(label: string, value: string, note = ''): HTMLElement {
  const box = el('div', 'profile-tile');
  box.append(el('strong', 'profile-tile-value', value), el('span', 'profile-tile-label', label));
  if (note) box.append(el('span', 'profile-tile-note', note));
  return box;
}

function fillList(list: HTMLElement, rows: readonly (readonly [string, string])[]): void {
  list.replaceChildren(
    ...rows.map(([label, value]) => {
      const row = el('div', 'profile-row');
      row.append(el('dt', '', label), el('dd', '', value));
      return row;
    }),
  );
}
