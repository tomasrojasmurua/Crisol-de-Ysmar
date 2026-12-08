import { masterTutorial } from '@crisol/content';
import type { GameEvent } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { ExamCoach, START_DELAY } from './examCoach';

const lines = masterTutorial('brasa').exam;
const sudden = { type: 'phase', phase: 'sudden' } as GameEvent;

describe('el maestro en el examen', () => {
  it('dice cada cosa una sola vez, cuando pasa por primera vez', () => {
    const coach = new ExamCoach(lines);
    expect(coach.onStep([], 'intermission')).toBeNull();
    // Pasado el anuncio grande de la ronda, no encima de él.
    for (let i = 1; i < START_DELAY; i++) expect(coach.onStep([], 'playing')).toBeNull();
    expect(coach.onStep([], 'playing')).toBe(lines.start);
    expect(coach.onStep([], 'playing')).toBeNull();
    expect(coach.onFrame('playing')).toBeNull();
    expect(coach.onFrame('choosing')).toBe(lines.glyph);
    expect(coach.onFrame('choosing')).toBeNull();
    expect(coach.onStep([sudden], 'playing')).toBe(lines.sudden);
    expect(coach.onStep([sudden], 'playing')).toBeNull();
  });
});
