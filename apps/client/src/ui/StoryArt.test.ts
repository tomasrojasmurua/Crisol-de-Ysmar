import {
  type AdventureBeat,
  JOURNAL,
  type StoryLine,
  storyFor,
  umbraPrologue,
} from '@crisol/content';
import { ELEMENT_IDS } from '@crisol/core';
import { describe, expect, it } from 'vitest';

/** Los nombres (sin extensión) de los webp que hay en una carpeta de `public/historia`. */
function namesIn(files: Record<string, unknown>): Set<string> {
  return new Set(Object.keys(files).map((path) => path.replace(/^.*\//, '').replace('.webp', '')));
}

const backdrops = namesIn(import.meta.glob('../../public/historia/escenas/*.webp'));
const portraits = namesIn(import.meta.glob('../../public/historia/retratos/*.webp'));
const objects = namesIn(import.meta.glob('../../public/historia/objetos/*.webp'));
const videos = new Set(
  Object.keys(import.meta.glob('../../public/historia/videos/*.mp4')).map((path) =>
    path.replace(/^.*\//, '').replace('.mp4', ''),
  ),
);

/** Todas las líneas de la aventura: las de las escenas y las que se dicen en las zonas. */
function adventureLines(beats: readonly AdventureBeat[]): StoryLine[] {
  const lines: StoryLine[] = [];
  for (const beat of beats) {
    if (beat.kind === 'scene') lines.push(...beat.lines);
    if (beat.kind !== 'zone') continue;
    for (const npc of beat.npcs) {
      lines.push(...(npc.lines ?? []));
      for (const answer of npc.answers ?? []) lines.push(...answer.lines);
    }
    for (const pickup of beat.pickups) lines.push(...(pickup.lines ?? []));
    for (const moment of beat.moments) lines.push(...moment.lines);
  }
  return lines;
}

describe('Arte de la Historia', () => {
  it('cada ilustración y cada retrato que pide el guion existe, para los cinco Linajes', () => {
    for (const school of ELEMENT_IDS) {
      for (const beat of storyFor(school)) {
        if (beat.kind !== 'scene') continue;
        for (const line of beat.lines) {
          if (line.backdrop)
            expect(backdrops, `${school}: ${line.backdrop}`).toContain(line.backdrop);
          if (line.portrait)
            expect(portraits, `${school}: ${line.portrait}`).toContain(line.portrait);
        }
      }
    }
  });

  it('la aventura tiene todas sus ilustraciones, retratos, videos y objetos', () => {
    const beats = umbraPrologue();
    for (const line of adventureLines(beats)) {
      if (line.backdrop) expect(backdrops, line.backdrop).toContain(line.backdrop);
      if (line.portrait) expect(portraits, line.portrait).toContain(line.portrait);
      if (line.video) expect(videos, line.video).toContain(line.video);
    }
    for (const beat of beats) {
      if (beat.kind !== 'zone') continue;
      for (const npc of beat.npcs)
        if (npc.portrait) expect(portraits, npc.portrait).toContain(npc.portrait);
    }
    for (const item of JOURNAL) expect(objects, item.id).toContain(item.image);
  });
});
