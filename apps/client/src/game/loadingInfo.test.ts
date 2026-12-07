import { LOADING_TIPS } from '@crisol/content';
import { describe, expect, it } from 'vitest';
import { type LoadingCast, loadingInfo, pickTip } from './loadingInfo';

function cast(over: Partial<LoadingCast> = {}): LoadingCast {
  return {
    mode: { kind: 'teams', size: 2 },
    map: 'jungle',
    playerId: 3,
    wizards: [
      { id: 1, team: 1 },
      { id: 2, team: 1 },
      { id: 3, team: 0 },
      { id: 4, team: 0 },
    ],
    badges: new Map([
      [1, { name: 'Ilvar', color: '#f00' }],
      [2, { name: 'Ashka', color: '#f00' }],
      [3, { name: 'Tomás', color: '#ff0' }],
      [4, { name: 'Orsk', color: '#0f0' }],
    ]),
    omen: null,
    origin: { kind: 'ai' },
    ...over,
  };
}

describe('loadingInfo', () => {
  it('pone tu bando primero y a ti al frente', () => {
    const info = loadingInfo(cast(), 'consejo');
    expect(info.sides.map((side) => side.map((seat) => seat.name))).toEqual([
      ['Tomás', 'Orsk'],
      ['Ilvar', 'Ashka'],
    ]);
    expect(info.sides[0]?.[0]?.me).toBe(true);
    expect(info.place).toBe('La jungla del Crisol');
    expect(info.kicker).toBe('2 contra 2');
  });

  it('en todos contra todos deja un bando por mago', () => {
    const info = loadingInfo(
      cast({
        mode: { kind: 'ffa', players: 4 },
        wizards: [
          { id: 1, team: 1 },
          { id: 2, team: 2 },
          { id: 3, team: 3 },
          { id: 4, team: 4 },
        ],
      }),
      'consejo',
    );
    expect(info.sides).toHaveLength(4);
    expect(info.sides[0]?.[0]?.name).toBe('Tomás');
  });

  it('en una sala dice si es con amigos o partida rápida', () => {
    const duel = { mode: { kind: 'duel' } as const, map: 'plaza' as const };
    expect(loadingInfo(cast({ ...duel, origin: { kind: 'room', quick: false } }), '').kicker).toBe(
      'Con amigos · Duelo 1 contra 1',
    );
    expect(loadingInfo(cast({ ...duel, origin: { kind: 'room', quick: true } }), '').place).toBe(
      'La plaza del Crisol',
    );
  });
});

describe('pickTip', () => {
  it('en la plaza no habla de bestias ni santuarios', () => {
    const plazaTips = new Set<string>();
    for (let i = 0; i < 40; i++) plazaTips.add(pickTip(false, '', () => i / 40));
    const jungleOnly = LOADING_TIPS.filter((tip) => tip.jungle).map((tip) => tip.text);
    for (const text of jungleOnly) expect(plazaTips.has(text)).toBe(false);
  });

  it('no repite el consejo anterior', () => {
    const first = pickTip(true, '', () => 0);
    expect(pickTip(true, first, () => 0)).not.toBe(first);
  });
});
